import {
    CompileError,
    CompileErrorResult,
    LatexCompiler,
    LatexErrorPayload,
    Segment,
} from '../../model/domain.ts';
import type { Translations } from '../dictionaries';

/**
 * GH-316: подсказки к частым ошибкам LaTeX. Новички, часто с телефона и с
 * кодом из чата с ИИ, получают ошибки, по тексту которых не понять, что
 * чинить, пересобирают без изменений и уходят со сломанным PDF. Случай
 * узнаём по тексту ошибки сервера и по коду LaTeX-сегментов. Тексты ошибок
 * сняты с сервера сборки 03.12.2026
 */
export type LatexHintKind =
    | 'bracket_after_line_break'
    | 'tikz_package_missing'
    | 'text_after_end_document'
    | 'foreach_in_axis'
    | 'asbuk_counter'
    | 'unclosed_environment'
    | 'cyrillic_index'
    | 'non_breaking_spaces'
    | 'text_before_begin_document'
    | 'package_without_preamble'
    | 'preamble_in_body';

/** Что умеет починить кнопка подсказки */
export type LatexHintFix =
    | 'escape_bracket'
    | 'add_tikz'
    | 'add_asbuk_counter'
    | 'wrap_cyrillic_index'
    | 'replace_nbsp';

export interface LatexHint {
    kind: LatexHintKind;
    fix?: LatexHintFix;
    /** Номер сегмента в списке, с единицы, как в панели ошибок */
    segment?: number;
    /** Строка в сегменте, с единицы */
    line?: number;
    environment?: string;
    count?: number;
}

/** Сегмент LaTeX и его номер в программе */
interface LatexSource {
    index: number;
    /** Код без комментариев, смещения те же, что у текста сегмента */
    text: string;
    /** Начала строк: номер строки ищется делением пополам, а не разрезанием текста */
    lineStarts: number[];
}

const NBSP = /[\u00A0\u202F\u2007]/g;

/** Где в строке начинается комментарий: % после нечётного числа обратных косых не комментарий */
function commentStart(line: string): number {
    for (let at = line.indexOf('%'); at >= 0; at = line.indexOf('%', at + 1)) {
        let slashes = 0;
        for (let back = at - 1; back >= 0 && line[back] === '\\'; back--) {
            slashes++;
        }
        if (slashes % 2 === 0) {
            return at;
        }
    }
    return -1;
}

/**
 * Код сегмента без комментариев. Комментарий заменяется пробелами той же
 * длины: строки и смещения совпадают с исходным текстом, и правку, найденную
 * в коде, можно класть прямо в текст
 */
export function latexCode(text: string): string {
    return text
        .split('\n')
        .map((line) => {
            const at = commentStart(line);
            return at < 0 ? line : line.slice(0, at).padEnd(line.length, ' ');
        })
        .join('\n');
}

function lineStartsOf(text: string): number[] {
    const starts = [0];
    for (
        let at = text.indexOf('\n');
        at >= 0;
        at = text.indexOf('\n', at + 1)
    ) {
        starts.push(at + 1);
    }
    return starts;
}

/** Номер строки с единицы по смещению */
function lineAt(source: LatexSource, offset: number): number {
    let low = 0;
    let high = source.lineStarts.length - 1;
    while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (source.lineStarts[middle] <= offset) {
            low = middle;
        } else {
            high = middle - 1;
        }
    }
    return low + 1;
}

const sourceOf = (index: number, text: string): LatexSource => {
    const code = latexCode(text);
    return { index, text: code, lineStarts: lineStartsOf(code) };
};

function latexSources(segments: Segment[]): LatexSource[] {
    return segments
        .map((segment, index) => ({ segment, index }))
        .filter(({ segment }) => segment.type === 'latex')
        .map(({ segment, index }) => sourceOf(index, segment.text));
}

const placeOf = (source: LatexSource, offset: number) => ({
    segment: source.index + 1,
    line: lineAt(source, offset),
});

/** Тексты ошибок LaTeX из сегментов: ошибки в файлах TeX Live подсказок не дают */
function latexMessages(errors: CompileErrorResult[]): string[] {
    return errors
        .filter((error) => error.code === CompileError.LATEX_ERROR)
        .map(
            (error) =>
                (error.payload as unknown as Partial<LatexErrorPayload>)
                    .latexErrorMessage ?? ''
        );
}

const globalOf = (pattern: RegExp) =>
    new RegExp(
        pattern.source,
        pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
    );

/** Первое место в коде по шаблону: сегмент и строка */
function firstMatch(
    sources: LatexSource[],
    pattern: RegExp
): { segment: number; line: number } | null {
    for (const source of sources) {
        const found = globalOf(pattern).exec(source.text);
        if (found) {
            return placeOf(source, found.index);
        }
    }
    return null;
}

/**
 * Величина отступа после \\: число с единицей (дробную часть пишут и через
 * запятую, TeX её понимает) или длина-команда вроде 0.5\baselineskip
 */
const DIMENSION =
    /^\s*[-+]?(\d+([.,]\d*)?|[.,]\d+)\s*(pt|mm|cm|in|ex|em|bp|pc|dd|cc|sp|mu|px)\s*$|^\s*[-+]?([\d.,]*)\s*\\[a-zA-Z@]+\s*$/;

/** \\ и сразу [ не с величиной: LaTeX читает скобку как отступ. Пробелы и перенос строки между ними он пропускает */
const BRACKET_AFTER_BREAK = /\\\\(\s*)\[([^\]\n]*)\]/g;

/** В определении команды \\ стоит перед параметром: [ может прийти в аргументе */
const BREAK_BEFORE_PARAMETER = /\\\\\s*#\d/;

/**
 * Найденные \\ это перенос строки, только если перед ними чётное число
 * обратных косых: \\\[ это \\ и начало формулы \[, а не перенос
 */
function isLineBreakAt(code: string, index: number): boolean {
    let slashes = 0;
    for (let back = index - 1; back >= 0 && code[back] === '\\'; back--) {
        slashes++;
    }
    return slashes % 2 === 0;
}

/** Переносы \\, за которыми скобка читается как отступ: смещения самих \\ */
function bracketsAfterBreak(code: string): number[] {
    return Array.from(code.matchAll(BRACKET_AFTER_BREAK))
        .filter(
            (match) =>
                isLineBreakAt(code, match.index) && !DIMENSION.test(match[2])
        )
        .map((match) => match.index);
}

function bracketAfterBreak(sources: LatexSource[]) {
    for (const source of sources) {
        const [first] = bracketsAfterBreak(source.text);
        if (first !== undefined) {
            return { ...placeOf(source, first), literal: true };
        }
    }
    const inMacro = firstMatch(sources, BREAK_BEFORE_PARAMETER);
    return inMacro ? { ...inMacro, literal: false } : null;
}

/** Вставки в текст по смещениям, с конца, чтобы смещения не сдвигались */
function insertAt(
    text: string,
    inserts: { at: number; text: string }[]
): string {
    return [...inserts]
        .sort((a, b) => b.at - a.at)
        .reduce(
            (result, insert) =>
                `${result.slice(0, insert.at)}${insert.text}${result.slice(insert.at)}`,
            text
        );
}

/** Исправление: \\[ без величины становится \\{}[, в том числе когда [ на следующей строке */
export function escapeBracketsAfterBreak(text: string): string {
    return insertAt(
        text,
        bracketsAfterBreak(latexCode(text)).map((at) => ({
            at: at + 2,
            text: '{}',
        }))
    );
}

const TIKZ_USED =
    /\\begin\s*\{tikzpicture\}|\\tikz\b|\\usetikzlibrary\b|\\(draw|filldraw|node)\b/;
/** Пакеты и классы, которые подключают TikZ сами */
const TIKZ_LOADED =
    /\\(usepackage|RequirePackage)\s*(\[[^\]]*\])?\s*\{[^}]*\b(tikz|pgfplots|circuitikz|tikz-cd|pgf|tkz-[a-z]+|chemfig|pgfgantt|forest|smartdiagram|tikzpeople)\b[^}]*\}|\\documentclass\s*\[[^\]]*\btikz\b[^\]]*\]/;

const ASBUK = /\\(asbuk|Asbuk)\*/;
const ASBUK_DEFINED = /\\AddEnumerateCounter\s*\{\\(asbuk|Asbuk)\}/;

/** Кириллица сразу за _ или ^: под pdfLaTeX буква это несколько байтов, и индекс ломается */
const CYRILLIC_INDEX = /([_^])\s*([А-Яа-яЁё]+)/g;

const MATH_ENVIRONMENT =
    /^\\begin\s*\{((?:equation|align|gather|multline|eqnarray|math|displaymath|flalign|alignat)\*?)\}/;

/**
 * Где в коде формулы: $…$, $$…$$, \(…\), \[…\] и окружения формул. Индекс
 * имеет смысл только там: _ в имени файла или метке трогать нельзя
 */
function mathRanges(code: string): [number, number][] {
    const ranges: [number, number][] = [];
    let at = 0;
    while (at < code.length) {
        if (code[at] === '\\') {
            const next = code[at + 1];
            if (next === '(' || next === '[') {
                const close = next === '(' ? '\\)' : '\\]';
                const end = code.indexOf(close, at + 2);
                const stop = end < 0 ? code.length : end + 2;
                ranges.push([at, stop]);
                at = stop;
                continue;
            }
            const environment = MATH_ENVIRONMENT.exec(code.slice(at, at + 40));
            if (environment) {
                const close = `\\end{${environment[1]}}`;
                const end = code.indexOf(close, at + environment[0].length);
                const stop = end < 0 ? code.length : end + close.length;
                ranges.push([at, stop]);
                at = stop;
                continue;
            }
            // \\, \$, \_ и прочее: пара целиком, формулу она не открывает
            at += 2;
            continue;
        }
        if (code[at] === '$') {
            const display = code[at + 1] === '$';
            let end = at + (display ? 2 : 1);
            while (end < code.length) {
                if (code[end] === '\\') {
                    end += 2;
                    continue;
                }
                if (code[end] === '$' && (!display || code[end + 1] === '$')) {
                    break;
                }
                end++;
            }
            const stop = Math.min(code.length, end + (display ? 2 : 1));
            ranges.push([at, stop]);
            at = stop;
            continue;
        }
        at++;
    }
    return ranges;
}

/** Индексы с кириллицей внутри формул */
function cyrillicIndexes(code: string): RegExpMatchArray[] {
    const ranges = mathRanges(code);
    return Array.from(code.matchAll(CYRILLIC_INDEX)).filter((match) =>
        ranges.some(([from, to]) => match.index >= from && match.index < to)
    );
}

/**
 * Исправление: x_в в формуле становится x_{\text{в}}. Без amsmath \text нет,
 * тогда \textrm: в формуле он тоже ставит текст
 */
export function wrapCyrillicIndexes(text: string, command = '\\text'): string {
    const matches = cyrillicIndexes(latexCode(text));
    let result = text;
    for (const match of [...matches].reverse()) {
        const [whole, mark, letters] = match;
        const at = match.index ?? 0;
        result = `${result.slice(0, at)}${mark}{${command}{${letters}}}${result.slice(at + whole.length)}`;
    }
    return result;
}

/** Исправление: неразрывные пробелы из вставки становятся обычными */
export const replaceNonBreakingSpaces = (text: string): string =>
    text.replace(NBSP, ' ');

/** Окружения, внутри которых \begin и \end это текст, а не разметка */
const VERBATIM = new Set([
    'verbatim',
    'verbatim*',
    'Verbatim',
    'lstlisting',
    'minted',
    'comment',
]);

const ENVIRONMENT_TOKEN = /\\(begin|end)\s*\{([^}]+)\}/g;

/** Первое окружение, которое открыто и не закрыто: в каком сегменте и на какой строке */
function unclosedEnvironment(
    sources: LatexSource[]
): { environment: string; segment: number; line: number } | null {
    const open: { environment: string; segment: number; line: number }[] = [];
    let unclosed: (typeof open)[number] | null = null;
    let verbatim: string | null = null;
    for (const source of sources) {
        for (const token of source.text.matchAll(ENVIRONMENT_TOKEN)) {
            const [, kind, name] = token;
            const environment = name.trim();
            if (verbatim) {
                if (kind === 'end' && environment === verbatim) {
                    verbatim = null;
                    open.pop();
                }
                continue;
            }
            if (kind === 'begin') {
                open.push({ environment, ...placeOf(source, token.index) });
                if (VERBATIM.has(environment)) {
                    verbatim = environment;
                }
                continue;
            }
            const at = open
                .map((entry) => entry.environment)
                .lastIndexOf(environment);
            // лишний \end без пары не про незакрытое окружение
            if (at < 0) {
                continue;
            }
            // \end закрыл внешнее окружение: всё, что открыто внутри, осталось без \end
            if (at < open.length - 1 && !unclosed) {
                unclosed = open[at + 1];
            }
            open.length = at;
        }
    }
    // без \end{document} документ закроет сервер или карточка концовки
    const left = open.filter((entry) => entry.environment !== 'document');
    return unclosed ?? left[0] ?? null;
}

/** \begin{axis} ... \end{axis} с \foreach и \pgfmathsetmacro внутри */
const AXIS_BLOCK = /\\begin\s*\{axis\}([\s\S]*?)\\end\s*\{axis\}/g;

function foreachInAxis(sources: LatexSource[]) {
    for (const source of sources) {
        for (const block of source.text.matchAll(AXIS_BLOCK)) {
            if (
                /\\foreach\b/.test(block[1]) &&
                /\\pgfmath(setmacro|parse|truncatemacro)\b/.test(block[1])
            ) {
                return placeOf(source, block.index);
            }
        }
    }
    return null;
}

/** Есть ли что-то, кроме пробелов, после первого \end{document} */
function textAfterEndDocument(sources: LatexSource[]) {
    let end: { segment: number; line: number } | null = null;
    for (const source of sources) {
        let rest = source.text;
        if (!end) {
            const found = /\\end\s*\{document\}/.exec(source.text);
            if (!found) {
                continue;
            }
            end = placeOf(source, found.index);
            rest = source.text.slice(found.index + found[0].length);
        }
        if (rest.trim()) {
            return end;
        }
    }
    return null;
}

/** Где в коде стоит преамбула после начала документа: второй \documentclass или \usepackage */
function preambleAfterBegin(sources: LatexSource[]) {
    let begun = false;
    for (const source of sources) {
        const tokens =
            /\\begin\s*\{document\}|\\documentclass\b|\\usepackage\b/g;
        for (const token of source.text.matchAll(tokens)) {
            if (token[0].startsWith('\\begin')) {
                begun = true;
                continue;
            }
            if (begun) {
                return placeOf(source, token.index);
            }
        }
    }
    return null;
}

const has = (messages: string[], pattern: RegExp) =>
    messages.some((message) => pattern.test(message));

/** Есть ли у документа своя преамбула: тогда пакеты добавляются перед \begin{document} */
export const hasOwnPreamble = (segments: Segment[]): boolean =>
    latexSources(segments).some((source) =>
        /\\begin\s*\{document\}/.test(source.text)
    );

/** Есть ли \text: в автоматической преамбуле сервера amsmath есть, в своей смотрим пакеты */
export const providesTextCommand = (segments: Segment[]): boolean =>
    !hasOwnPreamble(segments) ||
    latexSources(segments).some((source) =>
        /\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*\b(amsmath|mathtools|amstext)\b[^}]*\}/.test(
            source.text
        )
    );

/**
 * Подсказки к коду и ошибкам последней сборки. Порядок важен: сначала то, что
 * объясняет больше ошибок, ведь одна причина даёт их десятки
 */
export function detectLatexHints({
    segments,
    errors,
    compiler,
}: {
    segments: Segment[];
    errors: CompileErrorResult[];
    compiler?: LatexCompiler;
}): LatexHint[] {
    const sources = latexSources(segments);
    if (sources.length === 0) {
        return [];
    }
    const messages = latexMessages(errors);
    const failed = messages.length > 0;
    const hints: LatexHint[] = [];

    if (has(messages, /\\usepackage before \\documentclass/)) {
        hints.push({ kind: 'package_without_preamble' });
    } else if (has(messages, /Missing \\begin\{document\}/)) {
        hints.push({ kind: 'text_before_begin_document' });
    }

    if (has(messages, /Can be used only in preamble/)) {
        const place = preambleAfterBegin(sources);
        hints.push({ kind: 'preamble_in_body', ...(place ?? {}) });
    }

    const tikzUsed = sources.some((source) => TIKZ_USED.test(source.text));
    const tikzLoaded = sources.some((source) => TIKZ_LOADED.test(source.text));
    if (
        tikzUsed &&
        !tikzLoaded &&
        has(
            messages,
            /Undefined control sequence|Environment tikzpicture undefined/
        )
    ) {
        hints.push({
            kind: 'tikz_package_missing',
            fix: 'add_tikz',
            ...(firstMatch(sources, TIKZ_USED) ?? {}),
        });
    }

    if (has(messages, /Illegal unit of measure|Package calc Error/)) {
        const place = bracketAfterBreak(sources);
        if (place) {
            hints.push({
                kind: 'bracket_after_line_break',
                segment: place.segment,
                line: place.line,
                ...(place.literal ? { fix: 'escape_bracket' as const } : {}),
            });
        }
    }

    if (failed) {
        const place = foreachInAxis(sources);
        if (place) {
            hints.push({ kind: 'foreach_in_axis', ...place });
        }
    }

    if (
        has(messages, /You can't use `\\relax' after \\the/) &&
        sources.some((source) => ASBUK.test(source.text)) &&
        !sources.some((source) => ASBUK_DEFINED.test(source.text))
    ) {
        hints.push({
            kind: 'asbuk_counter',
            ...(hasOwnPreamble(segments)
                ? { fix: 'add_asbuk_counter' as const }
                : {}),
            ...(firstMatch(sources, ASBUK) ?? {}),
        });
    }

    if (compiler !== 'xelatex' && has(messages, /Missing [{}] inserted/)) {
        for (const source of sources) {
            const [first] = cyrillicIndexes(source.text);
            if (first) {
                hints.push({
                    kind: 'cyrillic_index',
                    fix: 'wrap_cyrillic_index',
                    ...placeOf(source, first.index ?? 0),
                });
                break;
            }
        }
    }

    const nbspCount = segments
        .filter((segment) => segment.type === 'latex')
        .reduce(
            (sum, segment) => sum + (segment.text.match(NBSP)?.length ?? 0),
            0
        );
    if (failed && nbspCount > 0) {
        hints.push({
            kind: 'non_breaking_spaces',
            fix: 'replace_nbsp',
            count: nbspCount,
            ...(firstMatch(sources, NBSP) ?? {}),
        });
    }

    if (failed) {
        const unclosed = unclosedEnvironment(sources);
        if (unclosed) {
            hints.push({ kind: 'unclosed_environment', ...unclosed });
        }
    }

    // сборка проходит без ошибок, а второй документ молча пропадает
    const lost = textAfterEndDocument(sources);
    if (lost) {
        hints.push({ kind: 'text_after_end_document', ...lost });
    }

    return hints;
}

/** Строка, которую добавляют в преамбулу кнопки подсказок */
export const TIKZ_PACKAGE_LINE = '\\usepackage{tikz}';

export function asbukCounterLines(segments: Segment[]): string {
    const used = new Set(
        latexSources(segments).flatMap((source) =>
            Array.from(source.text.matchAll(/\\(asbuk|Asbuk)\*/g), (m) => m[1])
        )
    );
    const lines = ['\\makeatletter'];
    if (used.has('asbuk')) {
        lines.push('\\AddEnumerateCounter{\\asbuk}{\\@asbuk}{б}');
    }
    if (used.has('Asbuk')) {
        lines.push('\\AddEnumerateCounter{\\Asbuk}{\\@Asbuk}{Б}');
    }
    lines.push('\\makeatother');
    return lines.join('\n');
}

/**
 * Вставляет строки прямо перед \begin{document} того сегмента, где он стоит.
 * null, если своей преамбулы нет
 */
export function insertBeforeBeginDocument(
    segments: Segment[],
    lines: string
): { index: number; text: string } | null {
    for (const [index, segment] of segments.entries()) {
        if (segment.type !== 'latex') {
            continue;
        }
        // у кода без комментариев те же смещения, что у текста
        const found = /\\begin\s*\{document\}/.exec(latexCode(segment.text));
        if (!found) {
            continue;
        }
        return {
            index,
            text: insertAt(segment.text, [
                { at: found.index, text: `${lines}\n` },
            ]),
        };
    }
    return null;
}

/** Текст подсказки: место в коде подставляется, если оно известно */
export function describeLatexHint(
    hint: LatexHint,
    texts: Translations['latex_hints']
): string {
    const place =
        hint.segment != null && hint.line != null
            ? texts.place
                  .replace('{segment}', String(hint.segment))
                  .replace('{line}', String(hint.line))
            : '';
    const text = place
        ? texts[hint.kind].replace('{place}', place)
        : texts[hint.kind].replace(/\s*\(\{place\}\)|（\{place\}）/, '');
    return text
        .split('{environment}')
        .join(hint.environment ?? '')
        .replace('{count}', String(hint.count ?? ''));
}
