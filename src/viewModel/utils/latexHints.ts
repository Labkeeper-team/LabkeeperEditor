import {
    CompileError,
    CompileErrorResult,
    LatexCompiler,
    LatexErrorPayload,
    Segment,
} from '../../model/domain.ts';
import type { Translations } from '../dictionaries';
import { requiresXelatex } from './compileErrors.ts';
import { markdownSignAt } from './latexPaste.ts';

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
    | 'preamble_in_body'
    // GH-336
    | 'command_already_defined'
    | 'amssymb_conflict'
    | 'math_in_macro'
    | 'math_command_in_text'
    // GH-328
    | 'cyrillic_without_t2a'
    | 'unicode_character'
    | 'double_superscript'
    | 'listing_unicode'
    | 'file_not_found'
    | 'unknown_environment'
    | 'font_without_cyrillic'
    // GH-313
    | 'back_to_pdflatex'
    | 'polyglossia_with_pdflatex'
    // GH-340
    | 'rule_outside_table'
    | 'centering_in_table'
    | 'unbalanced_braces'
    | 'package_missing'
    // GH-342
    | 'truncated_code'
    // GH-349
    | 'cyrillic_label'
    // GH-343
    | 'full_document_input'
    | 'empty_document'
    // GH-375
    | 'unclosed_math'
    | 'unescaped_underscore'
    | 'blank_line_in_math'
    | 'table_colors_package'
    // GH-379
    | 'input_parentheses'
    | 'tag_outside_display'
    | 'babel_luatex_options'
    | 'truncated_document'
    // GH-384
    | 'tikz_library_missing'
    // GH-387
    | 'macro_parameter_without_arguments'
    | 'tikz_circle_command'
    | 'tikz_missing_semicolon'
    | 'command_typo'
    | 'unsupported_font_size'
    // GH-389
    | 'combining_mark'
    | 'missing_glyph'
    // GH-396
    | 'command_package_missing'
    | 'local_file_path'
    | 'program_code_in_latex'
    // GH-397
    | 'percent_comment'
    | 'straight_quotes_russian'
    | 'macro_missing_arguments'
    // GH-424
    | 'blank_line_in_setup'
    | 'unclosed_display_math'
    | 'missing_documentclass'
    // GH-408
    | 'preamble_below_text'
    | 'unknown_command_in_preamble'
    | 'line_break_without_line'
    // GH-416
    | 'tag_in_inner_environment'
    // GH-382
    | 'inputenc_not_utf8'
    // GH-415
    | 'nested_display_math'
    | 'display_math_in_formula'
    | 'two_documentclass'
    | 'text_before_item'
    | 'list_without_items'
    | 'numero_command'
    | 'ampersand_in_text'
    | 'script_outside_math'
    | 'tikz_empty_coordinate'
    | 'tikz_missing_point'
    // GH-428
    | 'included_end_document'
    // GH-432
    | 'digit_in_command_name'
    // GH-433
    | 'too_many_columns'
    | 'frame_needs_fragile'
    | 'math_dollar_in_macro'
    | 'dvips_option'
    | 'display_math_in_box'
    | 'missing_begin_document'
    // GH-438
    | 'image_input'
    // GH-458
    | 'function_in_script'
    | 'extra_brace_in_math'
    | 'code_line_break'
    | 'empty_check_in_table'
    // GH-462
    | 'bibliography_style_missing'
    | 'nested_frame'
    | 'stress_mark'
    // GH-457
    | 'straight_quotes_in_code'
    // GH-459
    | 'file_in_folder'
    // GH-406
    | 'markdown_in_latex'
    | 'truncated_start';

/** Что умеет починить кнопка подсказки */
export type LatexHintFix =
    | 'escape_bracket'
    | 'add_tikz'
    | 'add_asbuk_counter'
    | 'wrap_cyrillic_index'
    | 'replace_nbsp'
    | 'renewcommand'
    | 'remove_amssymb'
    | 'ensuremath'
    | 'add_cyrillic_encoding'
    | 'replace_unicode'
    | 'fix_double_superscript'
    | 'fix_listings'
    | 'open_files'
    | 'rename_environment'
    | 'set_cyrillic_fonts'
    | 'use_pdflatex'
    | 'replace_polyglossia'
    // GH-340
    | 'close_environment'
    | 'replace_file_name'
    | 'add_arraybackslash'
    | 'add_package'
    // GH-349
    | 'use_asbuk'
    // GH-343: открыть файл проекта, над ним полоса с подключением и переносом
    | 'open_file'
    // GH-375
    | 'escape_underscore'
    | 'remove_blank_lines_in_math'
    | 'add_xcolor_table'
    // GH-379
    | 'input_braces'
    | 'remove_babel_luatex_options'
    // GH-384
    | 'add_tikz_library'
    // GH-387
    | 'add_macro_arguments'
    | 'replace_command_typos'
    | 'use_ext_class'
    // GH-397
    | 'escape_percent'
    | 'replace_straight_quotes'
    // GH-424
    | 'remove_blank_lines_in_setup'
    | 'close_display_math'
    | 'add_documentclass'
    // GH-408
    | 'move_text_below_header'
    | 'move_preamble_up'
    | 'remove_line_break'
    // GH-416
    | 'move_tag_out'
    // GH-382
    | 'use_utf8'
    // GH-415
    | 'remove_outer_math'
    | 'replace_numero'
    | 'escape_ampersand'
    | 'wrap_scripts'
    // GH-433
    | 'add_fragile'
    | 'dollars_to_ensuremath'
    | 'remove_dvips'
    | 'fbox_to_boxed'
    // GH-438
    | 'input_to_includegraphics'
    // GH-458
    | 'brace_scripts'
    | 'escape_code_escapes'
    | 'replace_empty_check'
    // GH-462
    | 'add_bibliography_style'
    // GH-457
    | 'replace_code_quotes'
    // GH-406: сегмент становится Markdown-сегментом
    | 'make_markdown';

export interface LatexHint {
    kind: LatexHintKind;
    fix?: LatexHintFix;
    /** Номер сегмента в списке, с единицы, как в панели ошибок */
    segment?: number;
    /** Строка в сегменте, с единицы */
    line?: number;
    environment?: string;
    count?: number;
    /** Команда, о которой подсказка, с обратной косой: \cdot */
    command?: string;
    /** Свои макросы, которые чинит кнопка, без обратной косой */
    commands?: string[];
    /** Символы, которых нет в шрифте или кодировке */
    chars?: string[];
    /** GH-364: из них те, что кнопка не знает и оставляет: их меняют сами */
    unknownChars?: string[];
    /** Файл, которого нет в проекте */
    file?: string;
    /** Похожее известное окружение вместо неизвестного */
    suggestion?: string;
    /** Шрифты без кириллицы: основной, без засечек, моноширинный */
    fonts?: FontFamily[];
    /** GH-340: пакет, который нужно подключить */
    package?: string;
    /** Строки, которые правит кнопка: только там, где TeX нашёл ошибку (GH-375, GH-424, GH-408) */
    lines?: { segment: number; line: number }[];
    /** GH-387: опечатки в именах команд и их замены, без обратной косой */
    replacements?: { from: string; to: string }[];
    /** GH-397: сколько аргументов передано в вызове макроса */
    passed?: number;
    /** GH-416: преамбула написана под pdfLaTeX, и совет собрать XeLaTeX был бы вредным */
    writtenForPdflatex?: boolean;
    /** GH-435: символы стоят на разных строках, а место названо только первое */
    severalPlaces?: boolean;
    /** GH-462: последняя строка цела, а \end{document} нет ни в одном сегменте */
    withoutDocumentEnd?: boolean;
}

/** GH-328: семейство шрифта, у которого нет кириллицы */
export type FontFamily = 'main' | 'sans' | 'mono';

/** Сегмент LaTeX и его номер в программе */
interface LatexSource {
    index: number;
    /** Код без комментариев, смещения те же, что у текста сегмента */
    text: string;
    /** Текст сегмента как есть: строка-комментарий в коде уже из пробелов */
    raw: string;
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

/** Пробелы вместо куска строки: смещения остаются прежними */
const blank = (text: string, from: number, to: number) =>
    `${text.slice(0, from)}${' '.repeat(to - from)}${text.slice(to)}`;

/**
 * GH-362: \verb|…|, \verb*|…|, \lstinline[…]|…|, \lstinline{…} и
 * \mintinline{язык}|…|: между разделителями текст, а не команды. GH-442:
 * разделителем бывает и @
 */
const INLINE_VERB =
    /\\(?:verb\*?|lstinline(?:\s*\[[^\]]*\])?|mintinline(?:\s*\[[^\]]*\])?\s*\{[^}]*\})(?![A-Za-z*])([^A-Za-z\s[*])/g;

function withoutInlineVerb(line: string): string {
    let result = line;
    for (const match of line.matchAll(INLINE_VERB)) {
        // \\verb это перенос строки и слово verb
        if (!isLineBreakAt(line, match.index)) {
            continue;
        }
        // у \verb скобка это просто разделитель, у \lstinline и \mintinline группа
        const braced = match[1] === '{' && !match[0].startsWith('\\verb');
        const from = match.index + match[0].length;
        const to = braced
            ? groupEnd(line, from - 1)
            : line.indexOf(match[1], from);
        if (to > from) {
            result = blank(result, from, to);
        }
    }
    return result;
}

/** GH-362: тела verbatim и похожих окружений; \begin и \end остаются, по ним считают окружения */
const VERBATIM_BODY =
    /(\\begin\s*\{(verbatim\*?|Verbatim|lstlisting|minted|comment)\}(?:\[[^\]\n]*\])?)([\s\S]*?)(\\end\s*\{\2\})/g;

function withoutVerbatimBodies(code: string): string {
    let result = code;
    for (const match of code.matchAll(VERBATIM_BODY)) {
        const from = match.index + match[1].length;
        const body = match[3];
        result =
            result.slice(0, from) +
            body.replace(/[^\n]/g, ' ') +
            result.slice(from + body.length);
    }
    return result;
}

/**
 * Код сегмента без комментариев. Комментарий заменяется пробелами той же
 * длины: строки и смещения совпадают с исходным текстом, и правку, найденную
 * в коде, можно класть прямо в текст. GH-362: так же гаснут \verb|…| и тела
 * verbatim: \verb|\end{document}| не конец документа, а % внутри не комментарий
 */
export function latexCode(text: string): string {
    return withoutVerbatimBodies(
        text
            .split('\n')
            .map((line) => {
                const code = withoutInlineVerb(line);
                const at = commentStart(code);
                return at < 0
                    ? code
                    : code.slice(0, at).padEnd(line.length, ' ');
            })
            .join('\n')
    );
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
    return { index, text: code, raw: text, lineStarts: lineStartsOf(code) };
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

interface CodePlace {
    segment: number;
    line: number;
}

/**
 * Где в сегментах TeX нашёл ошибки с таким текстом, по порядку лога. Сервер
 * считает строки сегмента с нуля, подсказки с единицы. Ошибки в файлах
 * проекта и без места не в счёт
 */
function errorPlaces(
    errors: CompileErrorResult[],
    pattern: RegExp
): CodePlace[] {
    return errors.flatMap((error) => {
        const { segmentId, line, latexFile } = error.payload;
        const message =
            (error.payload as unknown as Partial<LatexErrorPayload>)
                .latexErrorMessage ?? '';
        return error.code !== CompileError.LATEX_ERROR ||
            latexFile ||
            segmentId == null ||
            line == null ||
            !Number.isFinite(+line) ||
            !pattern.test(message)
            ? []
            : [{ segment: segmentId, line: +line + 1 }];
    });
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
    /^\\begin\s*\{((?:equation|align|gather|multline|eqnarray|math|displaymath|flalign|alignat|xalignat|xxalignat|dmath|dseries|dgroup|darray|IEEEeqnarray|IEEEeqnarraybox|empheq)\*?)\}/;

/**
 * Где в коде формулы: $…$, $$…$$, \(…\), \[…\] и окружения формул. Индекс
 * имеет смысл только там: _ в имени файла или метке трогать нельзя
 */
function mathRanges(code: string): [number, number][] {
    return scanMath(code).ranges;
}

/** Пустая строка, \begin{…} или \end{…}: дальше формула со знаком $ не идёт */
const MATH_STOP = /^(?:\n[ \t]*\n|\\(?:begin|end)\s*\{([^}]*)\})/;

/** Окружения, которые стоят внутри формулы: $\begin{pmatrix}…\end{pmatrix}$ законна */
const MATH_INNER_ENVIRONMENTS = new Set([
    'array',
    'subarray',
    'matrix',
    'pmatrix',
    'bmatrix',
    'Bmatrix',
    'vmatrix',
    'Vmatrix',
    'smallmatrix',
    'cases',
    'dcases',
    'rcases',
    'aligned',
    'alignedat',
    'gathered',
    'split',
    'multlined',
    'CD',
]);

/** Кончается ли формула со знаком $ здесь: на окружении формулы она идёт дальше */
function stopsMath(slice: string): boolean {
    const stop = MATH_STOP.exec(slice);
    if (!stop) {
        return false;
    }
    const environment = stop[1]?.trim().replace(/\*$/, '');
    return (
        environment === undefined || !MATH_INNER_ENVIRONMENTS.has(environment)
    );
}

/**
 * Лежит ли точка в одном из диапазонов. Диапазоны сливаются и ищутся
 * делением пополам: подсказки пересчитываются на каждую правку, и перебор
 * всех диапазонов на каждый символ большого документа тормозил набор
 */
function rangeTest(
    ranges: [number, number][]
): (at: number, strict?: boolean) => boolean {
    const merged: [number, number][] = [];
    for (const [from, to] of [...ranges].sort((a, b) => a[0] - b[0])) {
        const last = merged[merged.length - 1];
        if (last && from < last[1]) {
            last[1] = Math.max(last[1], to);
        } else {
            merged.push([from, to]);
        }
    }
    return (at, strict = false) => {
        let low = 0;
        let high = merged.length - 1;
        while (low <= high) {
            const middle = (low + high) >> 1;
            const [from, to] = merged[middle];
            if (at < from) {
                high = middle - 1;
            } else if (at >= to) {
                low = middle + 1;
            } else {
                return !strict || at > from;
            }
        }
        return false;
    };
}

/** Команды текста: кириллица в их аргументе печатается текстовым шрифтом и в формуле */
const TEXT_IN_MATH =
    /\\(?:text|textrm|textit|textbf|textsf|texttt|textup|textnormal|mbox|hbox)\s*\{/g;
const TEXT_GROUP = new RegExp(TEXT_IN_MATH.source, 'y');

/**
 * GH-441: конец группы \text{…} внутри формулы, если в ней стоят свои $…$: они
 * открывают новые формулы, а не закрывают внешнюю. null, если группы тут нет
 * или её $ не сходятся: тогда ошибку ищет обычный разбор
 */
function textWithFormulasEnd(code: string, at: number): number | null {
    TEXT_GROUP.lastIndex = at;
    const opened = TEXT_GROUP.exec(code);
    if (!opened) {
        return null;
    }
    const open = at + opened[0].length - 1;
    const close = groupEnd(code, open);
    const body = close < 0 ? '' : code.slice(open + 1, close);
    return body.includes('$') &&
        !/\n[ \t]*\n/.test(body) &&
        scanMath(body).unclosed.length === 0
        ? close + 1
        : null;
}

/** Слово, которого в формуле не бывает: русское или длинное латинское, не команда */
const PROSE_WORD = /[А-Яа-яЁё]{2,}|(?:^|[^\\A-Za-z])[A-Za-z]{4,}/;

/**
 * GH-458: $ x+1, пустая строка и ниже $. Формула закрыта, а рвёт её пустая
 * строка. Конец такой формулы или null, если между знаками обычный текст: тогда
 * первый $ и правда не закрыт. from: за открывающим знаком, stop: где
 * формула оборвалась
 */
function tornMathEnd(code: string, from: number, stop: number): number | null {
    if (!/^\n[ \t]*\n/.test(code.slice(stop, stop + 80))) {
        return null;
    }
    const sign = code.slice(0, from).endsWith('$$') ? '$$' : '$';
    for (let at = stop; at < code.length; at++) {
        if (code[at] === '\\') {
            if (/^\\(?:begin|end|[[\]()])/.test(code.slice(at, at + 7))) {
                return null;
            }
            at++;
            continue;
        }
        if (code[at] === '$') {
            const body = code
                .slice(from, at)
                .replace(
                    /\\(?:text[a-z]*|mbox|operatorname)\s*\{[^{}]*\}/g,
                    ''
                );
            return code.startsWith(sign, at) && !PROSE_WORD.test(body)
                ? at + sign.length
                : null;
        }
    }
    return null;
}

/**
 * GH-375: формулы и знаки $, которые не закрылись. TeX заканчивает формулу
 * на пустой строке и на границе окружения с ошибкой. Раньше поиск пары шёл
 * дальше, один незакрытый $ переворачивал все формулы ниже, и подсказка
 * советовала обернуть в $…$ уже правильную формулу. GH-432: в таблице формула
 * не выходит за ячейку, её границы & и \\
 */
function scanMath(code: string): {
    ranges: [number, number][];
    unclosed: number[];
    /** GH-458: формулы $…$, которые разорвала пустая строка */
    torn: [number, number][];
} {
    const unclosed: number[] = [];
    const torn: [number, number][] = [];
    const ranges: [number, number][] = [];
    const inTable = rangeTest(tableRanges(code));
    let at = 0;
    while (at < code.length) {
        if (code[at] === '\\') {
            const next = code[at + 1];
            if (next === '(' || next === '[') {
                const close = next === '(' ? '\\)' : '\\]';
                const end = code.indexOf(close, at + 2);
                // GH-424: незакрытая \[ кончается со своей формулой, а не с документом
                const stop =
                    next === '[' && !closesNext(code, at + 2)
                        ? displayMathEnd(code, code, at + 2)
                        : end < 0
                          ? code.length
                          : end + 2;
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
            const inCell = !display && inTable(at);
            // скобки и cases, pmatrix, открытые в самой формуле: & и \\ в них свои
            let depth = 0;
            let end = at + (display ? 2 : 1);
            let closed = false;
            while (end < code.length) {
                const rest = code.slice(end, end + 40);
                if (
                    stopsMath(rest) ||
                    (inCell && depth <= 0 && /^(?:&|\\\\)/.test(rest))
                ) {
                    break;
                }
                if (code[end] === '\\') {
                    const afterText = textWithFormulasEnd(code, end);
                    if (afterText !== null) {
                        end = afterText;
                        continue;
                    }
                    depth += /^\\begin\s*\{/.test(rest)
                        ? 1
                        : /^\\end\s*\{/.test(rest)
                          ? -1
                          : 0;
                    end += 2;
                    continue;
                }
                depth += code[end] === '{' ? 1 : code[end] === '}' ? -1 : 0;
                if (code[end] === '$' && (!display || code[end + 1] === '$')) {
                    closed = true;
                    break;
                }
                end++;
            }
            if (!closed) {
                const tornEnd = tornMathEnd(code, at + (display ? 2 : 1), end);
                if (tornEnd !== null) {
                    torn.push([at, tornEnd]);
                    ranges.push([at, tornEnd]);
                    at = tornEnd;
                    continue;
                }
                unclosed.push(at);
                ranges.push([at, Math.min(end, code.length)]);
                at = end;
                continue;
            }
            const stop = Math.min(code.length, end + (display ? 2 : 1));
            ranges.push([at, stop]);
            at = stop;
            continue;
        }
        at++;
    }
    return { ranges, unclosed, torn };
}

/** \\ и скобка: \\[2pt] это перенос строки с отступом, а не начало формулы */
const DISPLAY_BRACKET = /\\(?:\\|([[\]]))/g;

/** \[ и \] по порядку */
const displayBrackets = (code: string): { at: number; opens: boolean }[] =>
    Array.from(code.matchAll(DISPLAY_BRACKET)).flatMap((match) =>
        match[1] ? [{ at: match.index, opens: match[1] === '[' }] : []
    );

/** Закрыта ли формула, открытая \[ прямо перед from: дальше сначала идёт \] */
function closesNext(code: string, from: number): boolean {
    const bracket = new RegExp(DISPLAY_BRACKET);
    bracket.lastIndex = from;
    for (let match = bracket.exec(code); match; match = bracket.exec(code)) {
        if (match[1]) {
            return match[1] === ']';
        }
    }
    return false;
}

/** Заголовок или пункт списка: внутри формулы их не бывает */
const AFTER_FORMULA =
    /^\\(?:(?:sub)*section|chapter|part|(?:sub)?paragraph|item|caption|label\s*\{(?:sec|fig|tab):)(?![A-Za-z@])/;

/**
 * GH-424: где кончается формула, у которой нет \]: у пустой строки, границы
 * чужого окружения, заголовка или следующей \[. Пробелы и переносы в конце к
 * ней не относятся. Строка из одного комментария пустой не считается
 */
function displayMathEnd(code: string, raw: string, from: number): number {
    let at = from;
    while (at < code.length && /\s/.test(code[at])) {
        at++;
    }
    while (at < code.length) {
        const rest = code.slice(at, at + 60);
        const blankLine = /^\n[ \t]*\n/.exec(rest)?.[0].length ?? 0;
        if (
            blankLine
                ? raw.slice(at, at + blankLine).trim() === ''
                : stopsMath(rest) || AFTER_FORMULA.test(rest)
        ) {
            break;
        }
        if (code[at] === '\\') {
            if (code[at + 1] === '[') {
                break;
            }
            at += 2;
            continue;
        }
        at++;
    }
    const formula = code.slice(from, Math.min(at, code.length));
    return from + formula.trimEnd().length;
}

/**
 * GH-424: \[ без своей \]. Формула может закрываться в другом сегменте,
 * поэтому смотрим все подряд. Скобки в определениях макросов не в счёт
 */
function unclosedBrackets(sources: LatexSource[]): CodePlace[] {
    const brackets = sources.flatMap((source) => {
        const defined = rangeTest(
            Array.from(
                source.text.matchAll(DEFINITION),
                (match): [number, number] => [
                    match.index,
                    definitionEnd(source.text, match.index + match[0].length),
                ]
            )
        );
        return displayBrackets(source.text)
            .filter(({ at }) => !defined(at))
            .map((bracket) => ({ ...bracket, source }));
    });
    return brackets
        .filter(
            (bracket, index) =>
                bracket.opens && brackets[index + 1]?.opens !== false
        )
        .map(({ source, at }) => placeOf(source, at));
}

/** Исправление GH-424: \] в конец формул, которые открыты на этих строках */
export function closeDisplayMath(
    text: string,
    lines: readonly number[]
): string {
    const source = sourceOf(0, text);
    return insertAt(
        text,
        displayBrackets(source.text)
            .filter(
                ({ at, opens }) =>
                    opens &&
                    lines.includes(lineAt(source, at)) &&
                    !closesNext(source.text, at + 2)
            )
            .map(({ at }) => ({
                at: displayMathEnd(source.text, text, at + 2),
                text: '\n\\]',
            }))
    );
}

/** Индексы с кириллицей внутри формул */
function cyrillicIndexes(code: string): RegExpMatchArray[] {
    const inMath = rangeTest(mathRanges(code));
    const inText = rangeTest(textGroupRanges(code));
    return Array.from(code.matchAll(CYRILLIC_INDEX)).filter(
        (match) => inMath(match.index) && !inText(match.index)
    );
}

/**
 * Команды текста с их аргументом: от \ до закрывающей скобки. GH-441: формулы
 * $…$ внутри аргумента это снова формулы, и в эти куски они не входят
 */
function textGroupRanges(code: string): [number, number][] {
    return Array.from(code.matchAll(TEXT_IN_MATH)).flatMap((match) => {
        const open = match.index + match[0].length;
        const close = groupEnd(code, open - 1);
        const end = close < 0 ? code.length : close + 1;
        const pieces: [number, number][] = [];
        let from = match.index;
        for (const [start, stop] of mathRanges(
            code.slice(open, close < 0 ? code.length : close)
        )) {
            pieces.push([from, open + start]);
            from = open + stop;
        }
        pieces.push([from, end]);
        return pieces;
    });
}

/** GH-450: стоит ли место внутри формулы. В \text{…} снова обычный текст. В Markdown % не комментарий */
export function isInsideFormula(
    text: string,
    at: number,
    markdown = false
): boolean {
    const code = markdown ? text : latexCode(text);
    const { ranges, unclosed } = scanMath(code);
    const isOpen = ranges.some(
        // $ только что набрали, и формула кончается прямо на курсоре
        ([from, to]) => to === at && unclosed.includes(from)
    );
    return (
        (isOpen || rangeTest(ranges)(at, true)) &&
        !rangeTest(textGroupRanges(code))(at, true)
    );
}

/** Слова кириллицей подряд, с пробелами между ними: \text{скорость звука} */
const CYRILLIC_RUN = /[А-Яа-яЁё]+(?:\s+[А-Яа-яЁё]+)*/g;

/**
 * GH-364: кириллица в фигурных скобках индекса формулы, вне \text{…}:
 * I_{д,\text{теор}}. Ошибки нет, а pdfLaTeX без mathtext молча выбрасывает
 * эти буквы из PDF. Смещения кусков кириллицы и сами куски
 */
function cyrillicInIndexBraces(code: string): { at: number; text: string }[] {
    const inMath = rangeTest(mathRanges(code));
    const inText = rangeTest(textGroupRanges(code));
    const runs = new Map<number, string>();
    for (const match of code.matchAll(/[_^]\s*\{/g)) {
        if (!inMath(match.index) || !isLineBreakAt(code, match.index)) {
            continue;
        }
        const open = match.index + match[0].length - 1;
        const close = groupEnd(code, open);
        if (close < 0) {
            continue;
        }
        for (const run of code.slice(open + 1, close).matchAll(CYRILLIC_RUN)) {
            const at = open + 1 + run.index;
            if (!inText(at)) {
                runs.set(at, run[0]);
            }
        }
    }
    return [...runs]
        .map(([at, text]) => ({ at, text }))
        .sort((a, b) => a.at - b.at);
}

/**
 * Исправление: x_в в формуле становится x_{\text{в}}, а GH-364 кириллица в
 * скобках индекса I_{д,\text{теор}} становится I_{\text{д},\text{теор}}. Без
 * amsmath \text нет, тогда \textrm: в формуле он тоже ставит текст
 */
export function wrapCyrillicIndexes(text: string, command = '\\text'): string {
    const code = latexCode(text);
    const bare = cyrillicIndexes(code).map((match) => ({
        at: match.index ?? 0,
        end: (match.index ?? 0) + match[0].length,
        text: `${match[1]}{${command}{${match[2]}}}`,
    }));
    // голый индекс в скобках другого индекса (U_{R_н}) находят оба поиска:
    // берём одну замену, иначе куски налезают друг на друга и портят формулу
    const braced = cyrillicInIndexBraces(code)
        .map((run) => ({
            at: run.at,
            end: run.at + run.text.length,
            text: `${command}{${run.text}}`,
        }))
        .filter((run) =>
            bare.every((item) => run.end <= item.at || item.end <= run.at)
        );
    const replacements = [...bare, ...braced].sort((a, b) => b.at - a.at);
    return replacements.reduce(
        (result, item) =>
            `${result.slice(0, item.at)}${item.text}${result.slice(item.end)}`,
        text
    );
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

/** Где в тексте сегмента дописать \end незакрытого окружения: номер сегмента с нуля и смещение */
interface ClosePlace {
    index: number;
    at: number;
}

interface UnclosedEnvironment {
    environment: string;
    segment: number;
    line: number;
    /** Сегмент с нуля и смещение \begin этого окружения */
    index: number;
    offset: number;
    /** GH-340: куда встаёт \end, чтобы окружение закрылось там, где задумано */
    close: ClosePlace;
}

/** GH-406: `\begin{X}` в обратных кавычках это рассказ о коде, а не код. Двойная `` в LaTeX открывает кавычки */
function isInBackticks(code: string, at: number): boolean {
    const start = code.lastIndexOf('\n', at - 1) + 1;
    const next = code.indexOf('\n', at);
    const count = (part: string) => part.split('`').length - 1;
    return (
        count(code.slice(start, at)) % 2 === 1 &&
        code.slice(at, next < 0 ? code.length : next).includes('`')
    );
}

/**
 * Первое окружение, которое открыто и не закрыто: в каком сегменте и на какой
 * строке. \end дописывается перед \end внешнего окружения, которое его
 * закрыло, а у оставшегося открытым перед \end{document} своего сегмента или
 * в конец сегмента
 */
function unclosedEnvironment(
    sources: LatexSource[]
): UnclosedEnvironment | null {
    type Open = Omit<UnclosedEnvironment, 'close'>;
    const open: Open[] = [];
    let unclosed: UnclosedEnvironment | null = null;
    let verbatim: string | null = null;
    const isStray = ({ index, environment }: Open) =>
        stray.has(`${index}:${environment}`);
    // GH-406: лишний \end без своего \begin: сегмент и окружение
    const stray = new Set<string>();
    for (const source of sources) {
        for (const token of source.text.matchAll(ENVIRONMENT_TOKEN)) {
            const [, kind, name] = token;
            const environment = name.trim();
            if (isInBackticks(source.text, token.index)) {
                continue;
            }
            if (verbatim) {
                if (kind === 'end' && environment === verbatim) {
                    verbatim = null;
                    open.pop();
                }
                continue;
            }
            if (kind === 'begin') {
                open.push({
                    environment,
                    ...placeOf(source, token.index),
                    index: source.index,
                    offset: token.index,
                });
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
                stray.add(`${source.index}:${environment}`);
                continue;
            }
            // \end закрыл внешнее окружение: всё, что открыто внутри, осталось без \end
            if (at < open.length - 1 && !unclosed) {
                unclosed = {
                    ...open[at + 1],
                    close: { index: source.index, at: token.index },
                };
            }
            open.length = at;
        }
    }
    if (unclosed) {
        return isStray(unclosed) ? null : unclosed;
    }
    // без \end{document} документ закроет сервер или карточка концовки
    const left = open.find((entry) => entry.environment !== 'document');
    if (!left || isStray(left)) {
        return null;
    }
    const source = sources.find((item) => item.index === left.index);
    const text = source?.text ?? '';
    const documentEnd = /\\end\s*\{document\}/g;
    documentEnd.lastIndex = left.offset;
    const end = documentEnd.exec(text);
    return {
        ...left,
        close: { index: left.index, at: end ? end.index : text.length },
    };
}

/** Строка встаёт отдельной строкой; отступ строки, перед которой она встала, остаётся у той */
function insertLine(text: string, at: number, line: string): string {
    const lineStart = text.lastIndexOf('\n', at - 1) + 1;
    const from = text.slice(lineStart, at).trim() === '' ? lineStart : at;
    const before = text.slice(0, from);
    const after = text.slice(from);
    const prefix = before && !before.endsWith('\n') ? '\n' : '';
    const suffix = after && !after.startsWith('\n') ? '\n' : '';
    return `${before}${prefix}${line}${suffix}${after}`;
}

/**
 * GH-340: кнопка «Дописать \end{…}» у незакрытого окружения. null, если
 * незакрытого окружения уже нет
 */
export function closeUnclosedEnvironment(
    segments: Segment[]
): { index: number; text: string } | null {
    const unclosed = unclosedEnvironment(latexSources(segments));
    if (!unclosed) {
        return null;
    }
    const { index, at } = unclosed.close;
    return {
        index,
        text: insertLine(
            segments[index].text,
            at,
            `\\end{${unclosed.environment}}`
        ),
    };
}

/** Сколько фигурных скобок осталось открытыми; \{ и \} не считаются */
function openBraces(text: string): number {
    let braces = 0;
    for (let at = 0; at < text.length; at++) {
        if (text[at] === '\\') {
            at++;
            continue;
        }
        braces += text[at] === '{' ? 1 : text[at] === '}' ? -1 : 0;
    }
    return braces;
}

/** Параметры команды не закрыты: \draw[red, very */
const UNCLOSED_OPTIONS = /\\[A-Za-z@]+\*?\s*\[[^\]]*$/;

/** Оборвана ли последняя строка куска кода: незакрытая скобка, команда без аргументов, хвостом запятая */
function endsCut(tail: string, tikz: boolean): boolean {
    const lastLine = tail.slice(tail.lastIndexOf('\n') + 1);
    // фигурные скобки по всему куску. Квадратные считаем только у
    // параметров команды: в тексте бывают интервалы вроде [0, 1)
    const braces = openBraces(tail);
    const tikzPath =
        tikz &&
        /\\(draw|filldraw|fill|path|node|coordinate|shade)\b/.test(lastLine) &&
        !/[;}]\s*$/.test(lastLine);
    return (
        braces > 0 ||
        UNCLOSED_OPTIONS.test(lastLine) ||
        // команда без аргументов, в том числе с одними [параметрами]: \draw[red]
        /\\[A-Za-z@]+\*?\s*(\[[^\]]*\]\s*)?$/.test(lastLine) ||
        /[,=+(-]$/.test(lastLine) ||
        tikzPath
    );
}

/**
 * GH-379: документ оборван прямо в теле, без вложенного окружения: «File
 * ended while scanning use of», а \end{document} в сегментах нет. Место
 * оборванной последней строки последнего LaTeX-сегмента
 */
function truncatedDocumentTail(
    sources: LatexSource[]
): { segment: number; line: number } | null {
    if (sources.some((source) => /\\end\s*\{document\}/.test(source.text))) {
        return null;
    }
    const source = sources[sources.length - 1];
    if (!source) {
        return null;
    }
    const begin = /\\begin\s*\{document\}/.exec(source.text);
    const from = begin ? begin.index + begin[0].length : 0;
    const tail = source.text.slice(from).trimEnd();
    const lastLine = tail.slice(tail.lastIndexOf('\n') + 1);
    // обрыв это незакрытая скобка или параметры в самой последней строке.
    // Скобку, открытую выше, точнее называет подсказка о скобках, а команда
    // без аргументов в конце (\newpage) обычна: \end{document} ставит сервер
    if (
        !tail.trim() ||
        !(openBraces(lastLine) > 0 || UNCLOSED_OPTIONS.test(lastLine))
    ) {
        return null;
    }
    return placeOf(source, from + tail.lastIndexOf('\n') + 1);
}

/** GH-379: \input( и \include( вместо фигурных скобок */
const INPUT_PARENTHESES = /\\(?:input|include)\s*\(([^()\n]*)\)/g;

/** Исправление GH-379: \input(x) становится \input{x} */
export const parenthesesToBraces = (text: string): string => {
    const code = latexCode(text);
    return [...code.matchAll(INPUT_PARENTHESES)]
        .reverse()
        .reduce((result, match) => {
            const open = match.index + match[0].indexOf('(');
            const close = match.index + match[0].length - 1;
            return `${result.slice(0, open)}{${result.slice(open + 1, close)}}${result.slice(close + 1)}`;
        }, text);
};

/** GH-379: опции babel, которые есть только в LuaTeX */
const BABEL_LUATEX_OPTION =
    /\\usepackage\s*\[[^\]]*\b(?:bidi\s*=\s*basic(?:-r)?|onchar\s*=)[^\]]*\]\s*\{babel\}/;

/** Исправление GH-379: из опций babel уходят bidi=basic и onchar=… */
export function removeBabelLuatexOptions(text: string): string {
    const code = latexCode(text);
    const found = new RegExp(BABEL_LUATEX_OPTION.source, 'g');
    return [...code.matchAll(found)].reverse().reduce((result, match) => {
        const line = result.slice(match.index, match.index + match[0].length);
        const fixed = line.replace(/\[([^\]]*)\]/, (_, options: string) => {
            const kept = options
                .split(',')
                .map((option) => option.trim())
                .filter(
                    (option) =>
                        option &&
                        !/^bidi\s*=\s*basic(?:-r)?$/.test(option) &&
                        !/^onchar\s*=/.test(option)
                );
            return kept.length ? `[${kept.join(', ')}]` : '';
        });
        return `${result.slice(0, match.index)}${fixed}${result.slice(match.index + match[0].length)}`;
    }, text);
}

/**
 * GH-342: код из чата с нейросетью часто вставлен не целиком. Окружение
 * осталось открытым, а последняя строка оборвана: команда без аргументов,
 * незакрытая скобка или путь TikZ без точки с запятой. Тогда советы добавить
 * пакет или дописать \end не помогут. Если в том же сегменте после окружения
 * есть \end{document}, документ целый и не оборван
 */
function truncatedCode(
    sources: LatexSource[],
    unclosed: UnclosedEnvironment
): { segment: number; line: number } | null {
    const source = sources.find((item) => item.index === unclosed.index);
    if (!source) {
        return null;
    }
    const tail = source.text.slice(unclosed.offset).trimEnd();
    if (/\\end\s*\{document\}/.test(tail) || !tail) {
        return null;
    }
    const lastLine = tail.slice(tail.lastIndexOf('\n') + 1);
    return endsCut(tail, unclosed.environment === 'tikzpicture')
        ? placeOf(source, unclosed.offset + tail.length - lastLine.length)
        : null;
}

/**
 * GH-462: своя преамбула и \begin{document} есть, а \end{document} нет ни в
 * одном сегменте: последняя строка последнего LaTeX-сегмента
 */
function documentWithoutEnd(sources: LatexSource[]): CodePlace | null {
    const last = sources[sources.length - 1];
    return last &&
        sources.some(({ text }) => DOCUMENT_CLASS.test(text)) &&
        sources.some(({ text }) => BEGIN_DOCUMENT.test(text)) &&
        !sources.some(({ text }) => END_DOCUMENT.test(text))
        ? placeOf(last, last.text.trimEnd().length)
        : null;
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

/**
 * Есть ли текст после первого \end{document}. GH-432: ещё один \end{document}
 * не текст: так бывает у целого документа рядом с карточкой «LaTeX футер»
 */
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
        if (rest.replace(/\\end\s*\{document\}/g, '').trim()) {
            return end;
        }
    }
    return null;
}

/**
 * Где в коде стоит преамбула после начала документа: второй \documentclass
 * или \usepackage. Без своей преамбулы документ начинает шапка сервера, и
 * \usepackage в сегменте уже в теле: тогда виноват он, а не подключённый файл
 */
function preambleAfterBegin(sources: LatexSource[]) {
    let begun = !sources.some((source) =>
        /\\begin\s*\{document\}/.test(source.text)
    );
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

/** GH-343: части документа, которые подключают \input и \include */
const TEX_PART = /\.(tex|ltx|latex)$/i;
const withoutLeadingSlash = (path: string) => path.replace(/^\/+/, '');
const INCLUDED_FILE = /\\(?:input|include)\s*\{([^}]+)\}/g;

/** Файл проекта, на который указывает путь из \input: с расширением или без */
function projectTexFile(
    name: string,
    files: readonly string[]
): string | undefined {
    const wanted = withoutLeadingSlash(name.trim());
    return files.find((file) => {
        const path = withoutLeadingSlash(file);
        return (
            TEX_PART.test(path) &&
            (path === wanted || path.replace(TEX_PART, '') === wanted)
        );
    });
}

/**
 * GH-343: «Can be used only in preamble» от файла проекта со своей
 * преамбулой, подключённого через \input. Сначала смотрим, на какой файл
 * указала сама ошибка, иначе берём единственный подключённый файл проекта
 */
function includedFullDocument(
    sources: LatexSource[],
    errors: CompileErrorResult[],
    files: readonly string[]
): { file: string; exists: boolean; place?: CodePlace } | null {
    const included = sources.flatMap((source) =>
        Array.from(source.text.matchAll(INCLUDED_FILE)).flatMap((match) => {
            const file = projectTexFile(match[1], files);
            return file
                ? [{ file, exists: true, place: placeOf(source, match.index) }]
                : [];
        })
    );
    const preambleErrors = errors.filter(
        (error) =>
            error.code === CompileError.LATEX_ERROR &&
            /Can be used only in preamble/.test(
                (error.payload as unknown as Partial<LatexErrorPayload>)
                    .latexErrorMessage ?? ''
            )
    );
    // GH-408: файл из ошибки могли удалить уже после сборки: причина всё равно в нём
    const [reported] = preambleErrors.flatMap(({ payload: { latexFile } }) =>
        latexFile && TEX_PART.test(latexFile) ? [latexFile] : []
    );
    if (reported) {
        const existing = projectTexFile(reported, files);
        const file = existing ?? withoutLeadingSlash(reported);
        return {
            file,
            exists: existing !== undefined,
            place: sources.flatMap((source) =>
                Array.from(source.text.matchAll(INCLUDED_FILE)).flatMap(
                    (match) =>
                        projectTexFile(match[1], [file])
                            ? [placeOf(source, match.index)]
                            : []
                )
            )[0],
        };
    }
    const distinct = new Set(included.map((entry) => entry.file));
    return distinct.size === 1 ? included[0] : null;
}

/**
 * GH-343: все сегменты пусты (или в одних комментариях), а в проекте лежит
 * файл .tex. Сборка «удаётся», а PDF пустой. GH-401: main.tex больше не
 * исключение, а при главном файле подсказок к сегментам нет вовсе
 */
function emptySegmentsBesideTexFile(
    segments: Segment[],
    files: readonly string[]
): string | null {
    const texFiles = files.filter((file) => TEX_PART.test(file));
    if (texFiles.length === 0) {
        return null;
    }
    const empty = segments.every((segment) =>
        segment.type === 'latex'
            ? latexCode(segment.text).trim() === ''
            : segment.text.trim() === ''
    );
    return empty ? texFiles[0] : null;
}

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
    errors: allErrors,
    compiler,
    files = [],
    header,
    documentEndFiles = [],
}: {
    segments: Segment[];
    errors: CompileErrorResult[];
    compiler?: LatexCompiler;
    /** GH-340: пути файлов человека в проекте, чтобы предложить похожий вместо ненайденного */
    files?: readonly string[];
    /** GH-354: автопреамбула сервера для движка проекта: ею он оборачивает сегменты без своей */
    header?: string;
    /** GH-428: файлы .tex, в которых стоит лишний \end{document} */
    documentEndFiles?: readonly string[];
}): LatexHint[] {
    const sources = latexSources(segments);
    // GH-343: в сегментах ничего нет, а текст лежит файлом .tex: PDF выйдет пустым
    const lonelyTex = emptySegmentsBesideTexFile(segments, files);
    if (lonelyTex) {
        return [{ kind: 'empty_document', fix: 'open_file', file: lonelyTex }];
    }
    // GH-328: символ, которого нет в pdfLaTeX, бывает и в одних Markdown-сегментах
    if (textSources(segments).length === 0) {
        return [];
    }
    // GH-406: ошибки сегмента с Markdown объясняет его тип, а не сам текст.
    // Остальные сегменты разбираем так, будто этот уже исправлен
    const markdown = markdownSegments(sources, allErrors);
    if (markdown.length > 0) {
        const wrong = new Set(markdown.map(({ segment }) => segment));
        return [
            markdown[0],
            ...detectLatexHints({
                segments: segments.map((segment, index) =>
                    wrong.has(index + 1) ? { ...segment, type: 'md' } : segment
                ),
                errors: allErrors.filter(
                    ({ payload }) =>
                        payload.latexFile ||
                        !wrong.has(payload.segmentId ?? undefined)
                ),
                compiler,
                files,
                header,
                documentEndFiles,
            }),
        ];
    }
    // GH-438: байты картинки TeX читает как текст: причина одна, а ошибок сотни
    const errors = allErrors.filter((error) => !isInsideImage(error));
    const image = errors.length < allErrors.length ? imageInput(sources) : null;
    // GH-382: сервер хранит текст в UTF-8, и с cp1251 русские буквы читаются
    // чужими. Ошибок от этого десятки, и сами они о кодировке не говорят
    const encoding =
        compiler === 'xelatex' ? null : foreignInputenc(sources, segments);
    if (encoding) {
        return [encoding];
    }
    const messages = latexMessages(errors);
    const failed = messages.length > 0;
    // GH-408: преамбула ниже текста: без неё не работает ничего выше, и советы
    // про окружения и пакеты были бы ложными
    const lowPreamble = preambleBelowText(sources, errors);
    if (lowPreamble) {
        return [lowPreamble];
    }
    const hints: LatexHint[] = image ? [image] : [];
    const ownPreamble = hasOwnPreamble(segments);
    // GH-432: \newcommand{\QA1} объявляет \QA, а остаток имени печатает
    const brokenName = failed ? digitInCommandName(sources) : null;
    if (brokenName) {
        hints.push(brokenName.hint);
    }
    // GH-387, GH-396: сервер называет неизвестную команду: пакет или опечатка
    const inPaths = commandsInLocalPaths(sources);
    const unknownCommands = undefinedCommands(messages).filter(
        (command) => !inPaths.has(command) && command !== brokenName?.letters
    );
    const packageHint = commandPackageMissing(
        sources,
        unknownCommands,
        header,
        ownPreamble
    );
    const typos = commandTypos(sources, unknownCommands);

    // GH-328: кириллица без T2A даёт сотни ошибок, поэтому её подсказка первая
    const unicode = unicodeCharacters(messages);
    if (
        compiler !== 'xelatex' &&
        (unicode.some((char) => CYRILLIC.test(char)) ||
            messages.some(
                (message) =>
                    /unavailable in encoding OT1/.test(message) &&
                    !greekOf(message)
            ))
    ) {
        hints.push({
            kind: 'cyrillic_without_t2a',
            ...(hasOwnPreamble(segments) &&
            missingCyrillicEncodingLines(segments)
                ? { fix: 'add_cyrillic_encoding' as const }
                : {}),
            ...(firstMatch(sources, CYRILLIC) ?? {}),
        });
    }

    // GH-424: пустая строка в \geometry{…}: TeX читает её как \par и печатает ключи
    const setupBlank = has(messages, /keyval Error: \\par\b/)
        ? blankLineInSetup(sources)
        : null;
    if (documentclassMissing(sources, messages)) {
        hints.push({
            kind: 'missing_documentclass',
            fix: 'add_documentclass',
        });
    } else if (has(messages, /\\usepackage before \\documentclass/)) {
        hints.push({ kind: 'package_without_preamble' });
    } else if (setupBlank) {
        hints.push(setupBlank);
    } else if (
        // GH-433: вставили одну преамбулу
        has(messages, /No pages of output|Missing \\begin\{document\}/) &&
        sources.some((source) => DOCUMENT_CLASS.test(source.text)) &&
        !sources.some((source) => BEGIN_DOCUMENT.test(source.text))
    ) {
        hints.push({ kind: 'missing_begin_document' });
    } else if (has(messages, MISSING_BEGIN_DOCUMENT) && !brokenName) {
        const [place] = errorPlaces(errors, MISSING_BEGIN_DOCUMENT);
        // GH-408: текстом стал аргумент неизвестной команды: называем её
        const unknown = place
            ? unknownCommandBefore(sources, errors, place)
            : null;
        if (!unknown) {
            hints.push({
                kind: 'text_before_begin_document',
                ...(place && headerTextBlock(sources, place)
                    ? { fix: 'move_text_below_header' as const }
                    : {}),
                ...(place ?? {}),
            });
        } else if (
            packageHint?.command !== unknown.command &&
            !typos?.replacements?.some(
                ({ from }) => `\\${from}` === unknown.command
            )
        ) {
            hints.push({ kind: 'unknown_command_in_preamble', ...unknown });
        }
    }

    if (has(messages, /Can be used only in preamble/)) {
        const place = preambleAfterBegin(sources);
        // GH-343: преамбулу приносит подключённый файл, а не сегмент: называем файл
        const included = place
            ? null
            : includedFullDocument(sources, errors, files);
        hints.push(
            included
                ? {
                      kind: 'full_document_input',
                      ...(included.exists ? { fix: 'open_file' as const } : {}),
                      file: included.file,
                      ...(included.place ?? {}),
                  }
                : { kind: 'preamble_in_body', ...(place ?? {}) }
        );
    }

    // GH-428: \end{document} в подключённом файле кончает весь документ, и
    // сервер об этом молчит. О файле с преамбулой уже сказано выше
    const documentEnd = includedEndDocument(sources, documentEndFiles);
    if (
        documentEnd &&
        !hints.some(
            ({ kind, file }) =>
                kind === 'full_document_input' && file === documentEnd.file
        )
    ) {
        hints.push(documentEnd);
    }

    // GH-415: документ вставлен дважды
    if (has(messages, TWO_DOCUMENTCLASS)) {
        hints.push({
            kind: 'two_documentclass',
            ...(secondDocumentclass(sources) ??
                errorPlaces(errors, TWO_DOCUMENTCLASS)[0] ??
                {}),
        });
    }

    // GH-433: файл стиля журнала тянет настройки старой сборки через dvips
    const dvips = dvipsHint(sources, errors, files);
    if (dvips) {
        hints.push(dvips);
    }

    // GH-396: в LaTeX-сегмент вставили код программы: # и _ в нём дают десятки ошибок
    const programCode = failed ? programCodeInLatex(sources) : null;
    if (programCode) {
        hints.push({ kind: 'program_code_in_latex', ...programCode });
    }

    // GH-387: #1 в макросе без [n] даёт каскад ошибок в пакетах, которые его тело вызывает
    const parameterHint = parameterWithoutArguments(sources, messages);
    if (parameterHint) {
        hints.push(parameterHint);
    }
    // GH-433: beamer читает тело слайда целиком, и #1 в нём без fragile теряется
    if (has(messages, FRAME_PARAMETER_ERROR)) {
        for (const source of sources) {
            const [frame] = framesWithParameters(source.text);
            if (frame) {
                hints.push({
                    kind: 'frame_needs_fragile',
                    fix: 'add_fragile',
                    ...placeOf(source, frame.at),
                });
                break;
            }
        }
    }

    // GH-342: код вставлен не целиком, и советы про пакет и \end не помогут
    const unclosed = failed ? unclosedEnvironment(sources) : null;
    // GH-379: оборвана команда прямо в теле документа, без вложенного окружения
    const truncatedBody =
        !unclosed && has(messages, /File ended while scanning use of/)
            ? truncatedDocumentTail(sources)
            : null;
    const truncated = unclosed
        ? truncatedCode(sources, unclosed)
        : truncatedBody;
    // GH-462: слайд, начатый внутри другого, тоже остаётся без своего \end
    const outerFrame = failed ? nestedFrame(sources) : null;
    if (outerFrame) {
        hints.push({ kind: 'nested_frame', ...outerFrame });
    }
    const documentCut =
        unclosed && !truncated && !outerFrame
            ? documentWithoutEnd(sources)
            : null;
    if (unclosed && truncated) {
        hints.push({
            kind: 'truncated_code',
            environment: unclosed.environment,
            ...truncated,
        });
    } else if (unclosed && documentCut) {
        hints.push({
            kind: 'truncated_code',
            environment: unclosed.environment,
            withoutDocumentEnd: true,
            ...documentCut,
        });
    } else if (truncatedBody) {
        hints.push({ kind: 'truncated_document', ...truncatedBody });
    }

    const tikzUsed = sources.some((source) => TIKZ_USED.test(source.text));
    const tikzLoaded = sources.some((source) => TIKZ_LOADED.test(source.text));
    if (
        !truncated &&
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

    // GH-384: TikZ подключён, а его библиотека нет
    const [library] = missingTikzLibraries(sources, messages);
    if (library) {
        hints.push({
            kind: 'tikz_library_missing',
            fix: 'add_tikz_library',
            package: library,
            ...(firstMatch(
                sources,
                library === 'calc' ? /\(\$/ : USETIKZLIBRARY
            ) ??
                firstMatch(sources, TIKZ_USED) ??
                {}),
        });
    }
    // GH-387: \circle (0,0) вместо пути circle и путь без ;
    if (has(messages, /Missing \) inserted for expression/)) {
        const circle = circleCommandInTikz(sources);
        if (circle) {
            hints.push({ kind: 'tikz_circle_command', ...circle });
        }
    }
    if (has(messages, /Did you forget a semicolon/)) {
        const path = unterminatedTikzPath(sources);
        if (path) {
            hints.push({ kind: 'tikz_missing_semicolon', ...path });
        }
    }
    hints.push(...tikzCoordinateHints(sources, errors));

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

    // GH-416: с T2A или inputenc без fontspec XeLaTeX теряет русские буквы
    const writtenForPdflatex =
        sources.some((source) => PDFLATEX_ENCODING.test(source.text)) &&
        !sources.some((source) => FONTSPEC_USED.test(source.text));
    const namedCharacters = unicode.filter((char) => !CYRILLIC.test(char));
    if (compiler !== 'xelatex' && namedCharacters.length > 0) {
        const texts = textSources(segments);
        const otherCharacters = [
            ...namedCharacters,
            ...unreachedCharacters(
                texts,
                namedCharacters,
                errors.length,
                ownPreamble ? undefined : header
            ),
        ];
        const pattern = new RegExp(
            otherCharacters.map(escapeRegExp).join('|'),
            'u'
        );
        // GH-364: незнакомый символ кнопка больше не удаляет молча, о нём говорит текст
        const unknownChars = otherCharacters.filter(
            (char) => !unicodeReplaceable(char)
        );
        // GH-462: над русской буквой это ударение, и команда формулы тут не поможет
        const stressed = otherCharacters.every(isCombiningMark)
            ? stressedWord(sources, otherCharacters)
            : null;
        hints.push({
            // GH-389: знак над буквой не печатает и XeLaTeX: совет о нём был бы ложным
            kind: stressed
                ? 'stress_mark'
                : otherCharacters.every(isCombiningMark)
                  ? 'combining_mark'
                  : 'unicode_character',
            ...(stressed ? { suggestion: stressed } : {}),
            ...(unknownChars.length < otherCharacters.length
                ? { fix: 'replace_unicode' as const }
                : {}),
            chars: otherCharacters,
            ...(unknownChars.length ? { unknownChars } : {}),
            ...(writtenForPdflatex ? { writtenForPdflatex } : {}),
            ...(onSeveralLines(texts, pattern) ? { severalPlaces: true } : {}),
            ...(firstMatch(texts, pattern) ?? {}),
        });
    }

    if (has(messages, /Double superscript/)) {
        const [place] = sources.flatMap((source) =>
            primesAfterSuperscript(source.text).map((at) => placeOf(source, at))
        );
        hints.push({
            kind: 'double_superscript',
            ...(place
                ? { fix: 'fix_double_superscript' as const, ...place }
                : {}),
        });
    }

    if (compiler !== 'xelatex' && has(messages, /Invalid UTF-8 byte/)) {
        const found = listingUnicode(
            sources,
            sources.map((source) => segments[source.index].text)
        );
        if (found) {
            hints.push({
                kind: 'listing_unicode',
                fix: 'fix_listings',
                ...found,
            });
        }
    }

    // GH-379: \input(chapter.tex) вместо \input{chapter.tex}: TeX ищет файл «(chapter.tex)»
    const parenthesized = firstMatch(sources, INPUT_PARENTHESES);
    const missingFile = messages.map(missingFileOf).find(Boolean);
    if (parenthesized && (failed || missingFile)) {
        hints.push({
            kind: 'input_parentheses',
            fix: 'input_braces',
            ...parenthesized,
        });
    } else if (missingFile) {
        const name = missingFile.replace(/\.(cls|sty|tex)$/, '');
        // GH-340: рядом лежит тот же файл с другим расширением или регистром
        const similar = similarProjectFile(missingFile, files);
        // GH-459: или тот же файл в другой папке
        const elsewhere = similar
            ? undefined
            : sameNameElsewhere(missingFile, files);
        const suggestion = similar ?? elsewhere;
        hints.push({
            kind: elsewhere ? 'file_in_folder' : 'file_not_found',
            file: missingFile,
            ...(suggestion
                ? { fix: 'replace_file_name' as const, suggestion }
                : { fix: 'open_files' as const }),
            ...(firstMatch(sources, new RegExp(escapeRegExp(name))) ?? {}),
        });
    }

    const undefinedEnvironment = messages
        .map((message) => /Environment (\S+) undefined/.exec(message)?.[1])
        .find((name) => name && name !== 'tikzpicture');
    const beginOf = (environment: string) =>
        new RegExp(
            String.raw`\\begin\s*\{\s*${escapeRegExp(environment)}\s*\}`
        );
    // GH-340: окружение из пакета, который не подключён: называем пакет
    const environmentPackage = undefinedEnvironment
        ? ENVIRONMENT_PACKAGES[undefinedEnvironment]
        : undefined;
    if (
        undefinedEnvironment &&
        environmentPackage &&
        !usesPackage(sources, environmentPackage)
    ) {
        hints.push({
            kind: 'package_missing',
            fix: 'add_package',
            package: environmentPackage,
            environment: undefinedEnvironment,
            ...(firstMatch(sources, beginOf(undefinedEnvironment)) ?? {}),
        });
    } else if (undefinedEnvironment) {
        const suggestion = nearestEnvironment(undefinedEnvironment);
        hints.push({
            kind: 'unknown_environment',
            environment: undefinedEnvironment,
            ...(suggestion
                ? { fix: 'rename_environment' as const, suggestion }
                : {}),
            ...(firstMatch(sources, beginOf(undefinedEnvironment)) ?? {}),
        });
    } else if (
        has(messages, /Unknown float option `H'/) &&
        !usesPackage(sources, 'float')
    ) {
        hints.push({
            kind: 'package_missing',
            fix: 'add_package',
            package: 'float',
            ...(firstMatch(sources, FLOAT_H) ?? {}),
        });
    }

    // GH-340: «Misplaced \noalign» бывает от \centering в колонке p{} и от линии вне таблицы
    // GH-458: & из проверки пустого аргумента внутри таблицы разделяет столбцы
    const emptyCheck = has(messages, EMPTY_CHECK_ERROR)
        ? ampersandCheck(sources)
        : null;
    if (emptyCheck) {
        hints.push(emptyCheck);
    }
    if (
        !emptyCheck &&
        has(messages, /Misplaced \\noalign|Extra alignment tab/)
    ) {
        const place = centeringInTable(sources);
        if (place) {
            hints.push({
                kind: 'centering_in_table',
                fix: 'add_arraybackslash',
                ...place,
            });
        } else {
            // GH-433: & в строке больше, чем столбцов в описании таблицы
            const row = tooManyColumns(sources, errors);
            if (row) {
                hints.push(row);
            }
        }
    }
    // GH-415: & в обычном тексте
    const ampersand = ampersandInText(sources, errors);
    if (ampersand) {
        hints.push(ampersand);
    }
    // GH-415: текст в списке до первого \item или список без \item
    const missingItem = missingItemHint(sources, errors);
    if (missingItem) {
        hints.push(missingItem);
    }
    if (has(messages, /Misplaced \\noalign/)) {
        const place = ruleOutsideTable(sources);
        if (place) {
            hints.push({ kind: 'rule_outside_table', ...place });
        }
    }

    // GH-397: макросу передали меньше аргументов, чем он ждёт
    const shortCall = failed ? macroMissingArguments(sources, errors) : null;
    if (shortCall) {
        hints.push(shortCall);
    }

    // GH-340: лишняя } или незакрытая {, часто после комментария через %.
    // GH-397: без найденной скобки совет про скобки ложный: там часто другая причина
    const brace =
        !truncatedBody &&
        !shortCall &&
        has(
            messages,
            /Too many \}'s|Paragraph ended before \\[A-Za-z@]+ was complete|File ended while scanning use of|Runaway argument/
        )
            ? unbalancedBrace(sources)
            : null;
    if (brace) {
        hints.push({ kind: 'unbalanced_braces', ...brace });
    }

    // GH-396: путь к файлу на компьютере: обратные косые TeX читает как команды
    const localPath = failed ? localFilePath(sources) : null;
    if (localPath) {
        hints.push({
            kind: 'local_file_path',
            fix: 'open_files',
            file: localPath.file,
            suggestion: localPath.suggestion,
            segment: localPath.segment,
            line: localPath.line,
        });
    }
    if (packageHint) {
        hints.push(packageHint);
    }
    if (typos) {
        hints.push(typos);
    }
    // GH-458: перенос строки из кода программы
    if (unknownCommands.includes('n')) {
        const place = sources
            .map((source) => {
                const [first] = codeEscapes(source.text);
                return first ? placeOf(source, first.at) : null;
            })
            .find(Boolean);
        if (place) {
            hints.push({
                kind: 'code_line_break',
                fix: 'escape_code_escapes',
                ...place,
            });
        }
    }
    // GH-462
    if (has(messages, NO_BIBLIOGRAPHY_STYLE)) {
        hints.push(bibliographyWithoutStyle(sources));
    }
    // GH-415: знак номера из старых русских пакетов, в pdfLaTeX с T2A его нет
    if (unknownCommands.includes('No')) {
        hints.push({
            kind: 'numero_command',
            fix: 'replace_numero',
            ...(firstMatch(sources, NUMERO_COMMAND) ?? {}),
        });
    }

    // GH-349: \а в label= не команда, буквы пунктов пропадают
    if (has(messages, /Invalid UTF-8 byte|Undefined control sequence/)) {
        const place = firstMatch(sources, CYRILLIC_LABEL);
        if (place) {
            const letter = sources
                .map((source) => globalOf(CYRILLIC_LABEL).exec(source.text))
                .find(Boolean)?.[1];
            hints.push({
                kind: 'cyrillic_label',
                command: `\\${letter ?? ''}`,
                ...(hasOwnPreamble(segments)
                    ? { fix: 'use_asbuk' as const }
                    : {}),
                ...place,
            });
        }
    }

    if (compiler === 'xelatex') {
        const fonts = fontsWithoutCyrillic(messages);
        // GH-313: под XeLaTeX T2A ломает свою кодировку в t2aenc.dfu
        const t2aBroken = errors.some(
            (error) =>
                error.code === CompileError.LATEX_ERROR &&
                /t2aenc\./.test(error.payload.latexFile ?? '')
        );
        // GH-389: символа не кириллицы нет в шрифте: какой, где и чем заменить
        const glyphs = missingGlyphs(messages);
        if (glyphs.length > 0) {
            const unknownGlyphs = glyphs.filter(
                (char) => !unicodeReplaceable(char)
            );
            const texts = textSources(segments);
            const pattern = new RegExp(glyphs.map(escapeRegExp).join('|'), 'u');
            hints.push({
                kind: 'missing_glyph',
                ...(unknownGlyphs.length < glyphs.length
                    ? { fix: 'replace_unicode' as const }
                    : {}),
                chars: glyphs,
                ...(unknownGlyphs.length
                    ? { unknownChars: unknownGlyphs }
                    : {}),
                ...(onSeveralLines(texts, pattern)
                    ? { severalPlaces: true }
                    : {}),
                ...(firstMatch(texts, pattern) ?? {}),
            });
        }
        if (writtenForPdflatex && (fonts.length > 0 || t2aBroken)) {
            hints.push({ kind: 'back_to_pdflatex', fix: 'use_pdflatex' });
        } else if (fonts.length > 0) {
            hints.push({
                kind: 'font_without_cyrillic',
                fonts,
                ...(hasOwnPreamble(segments)
                    ? { fix: 'set_cyrillic_fonts' as const }
                    : {}),
            });
        }
    }

    // GH-379: опции babel только для LuaTeX, а на сервере его нет
    if (failed) {
        const luatexOptions = firstMatch(sources, BABEL_LUATEX_OPTION);
        if (luatexOptions) {
            hints.push({
                kind: 'babel_luatex_options',
                fix: 'remove_babel_luatex_options',
                ...luatexOptions,
            });
        }
    }

    if (
        compiler !== 'xelatex' &&
        requiresXelatex(errors) &&
        pdflatexDocumentWithPolyglossia(segments)
    ) {
        hints.push({
            kind: 'polyglossia_with_pdflatex',
            fix: 'replace_polyglossia',
            ...(firstMatch(sources, POLYGLOSSIA) ?? {}),
        });
    }

    if (has(messages, ALREADY_DEFINED)) {
        const own = alreadyDefinedByUser(sources, messages);
        if (own) {
            hints.push({
                kind: 'command_already_defined',
                fix: 'renewcommand',
                ...own,
            });
        } else if (
            usesPackage(sources, 'amssymb') &&
            (usesPackage(sources, 'newtxmath') ||
                usesPackage(sources, 'newpxmath'))
        ) {
            hints.push({
                kind: 'amssymb_conflict',
                fix: 'remove_amssymb',
                ...(firstMatch(sources, /\\usepackage[^\n]*\bamssymb\b/) ?? {}),
            });
        }
    }

    // GH-458: 2^\sin{x} и лишняя } в формуле
    hints.push(
        ...[
            functionInScript(sources, errors),
            extraBraceInMath(sources, errors),
        ].filter((hint) => hint !== null)
    );
    // GH-415: align внутри $$ или equation: внешняя формула лишняя
    const nested = nestedDisplayHint(sources, errors);
    if (nested) {
        hints.push(nested);
    }
    // GH-375: незакрытый $ объясняет ошибки формул ниже, его подсказка первая,
    // а совет про $…$ на формуле ниже был бы ложным
    const mathErrors = has(
        messages,
        /Missing \$ inserted|invalid in math mode|Display math should end with \$\$|Extra \}, or forgotten \$|Bad math environment delimiter/
    );
    // GH-433: своя команда с $…$ внутри формулы закрывает эту формулу
    const macroDollar = mathErrors ? mathDollarInMacro(sources) : null;
    // GH-433: $$…$$ в \fbox
    const boxed = mathErrors ? boxedDisplayHint(sources, errors) : null;
    hints.push(...[macroDollar, boxed?.hint].filter((hint) => hint != null));
    const openDollar = mathErrors && !nested ? unclosedDollar(sources) : null;
    if (openDollar) {
        hints.push({ kind: 'unclosed_math', ...openDollar });
    }
    // GH-424: незакрытая \[ тянется до конца документа и ломает всё ниже
    const openBrackets = mathErrors ? unclosedBrackets(sources) : [];
    if (openBrackets.length > 0) {
        hints.push({
            kind: 'unclosed_display_math',
            fix: 'close_display_math',
            ...openBrackets[0],
            lines: openBrackets,
        });
    }
    // GH-379: \tag работает только в выключной формуле, и совет обернуть в $…$ не помогал
    const misplacedTags = misplacedTagHints(sources, errors);
    hints.push(...misplacedTags);
    if (
        !brokenName &&
        !nested &&
        !macroDollar &&
        !openDollar &&
        openBrackets.length === 0 &&
        misplacedTags.length === 0 &&
        has(messages, MATH_MODE_ERROR)
    ) {
        const errorLines = errorLinesOf(
            boxed ? errors.filter((error) => !boxed.explains(error)) : errors,
            MATH_MODE_ERROR
        );
        const found =
            boxed && errorLines.size === 0
                ? null
                : (mathInText(sources, errorLines) ??
                  scriptOutsideMath(sources, errorLines) ??
                  underscoreInText(sources, errorLines));
        if (found) {
            hints.push(found);
        }
    }
    // GH-408: \\ в начале абзаца: заканчивать там нечего
    const lineBreak = lineBreakWithoutLine(sources, errors);
    if (lineBreak) {
        hints.push(lineBreak);
    }

    // GH-375: пустая строка внутри формулы даёт каскад ошибок без пояснения
    if (failed) {
        const blankLine = blankLineInMath(sources);
        if (blankLine) {
            hints.push({
                kind: 'blank_line_in_math',
                fix: 'remove_blank_lines_in_math',
                ...blankLine,
            });
        }
    }

    // GH-375: \rowcolor и \cellcolor из кода нейросетей без colortbl или xcolor[table]
    if (has(messages, /Undefined control sequence/)) {
        const coloring = firstMatch(sources, TABLE_COLOR_COMMAND);
        if (
            coloring &&
            !usesPackage(sources, 'colortbl') &&
            !xcolorWithTable(sources)
        ) {
            hints.push({
                kind: 'table_colors_package',
                fix: 'add_xcolor_table',
                ...coloring,
            });
        }
    }

    // GH-364: кириллица в скобках индекса ошибки не даёт, а из PDF пропадает,
    // поэтому её ищем и по коду, если только преамбула не печатает её в формулах
    if (compiler !== 'xelatex') {
        const bare = has(messages, /Missing [{}] inserted/);
        const braced = !(hasOwnPreamble(segments)
            ? sources.some((source) => printsCyrillicInMath(source.text))
            : header !== undefined && printsCyrillicInMath(header));
        for (const source of sources) {
            const places = [
                ...(bare
                    ? cyrillicIndexes(source.text).map(
                          (match) => match.index ?? 0
                      )
                    : []),
                ...(braced
                    ? cyrillicInIndexBraces(source.text).map((run) => run.at)
                    : []),
            ];
            if (places.length > 0) {
                hints.push({
                    kind: 'cyrillic_index',
                    fix: 'wrap_cyrillic_index',
                    ...placeOf(source, Math.min(...places)),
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

    // GH-340: у неизвестного окружения совет дописать \end не поможет, а у
    // оборванного кода есть своя подсказка
    if (
        unclosed &&
        !truncated &&
        unclosed.environment !== undefinedEnvironment &&
        // GH-462: \end{frame} в конце документа вложенный слайд не исправит
        !(outerFrame && unclosed.environment === 'frame')
    ) {
        hints.push({
            kind: 'unclosed_environment',
            fix: 'close_environment',
            environment: unclosed.environment,
            segment: unclosed.segment,
            line: unclosed.line,
        });
    }

    // GH-387: ошибки нет, а шрифт молча 10pt: показываем и при удачной сборке
    const fontSize = unsupportedFontSize(sources);
    if (fontSize) {
        hints.push(fontSize);
    }
    // GH-397: остаток строки после 64,6% пропал из PDF без единой ошибки
    const percent = percentComment(sources);
    if (percent) {
        hints.push({
            kind: 'percent_comment',
            fix: 'escape_percent',
            ...percent,
        });
    }
    // GH-397: у babel с русским " служебный: в заголовке ломает оглавление, в тексте ест пробел
    if (russianShorthands(sources, header)) {
        const quotes = sources
            .map((source) => {
                const [first] = straightQuotes(source.text);
                return first ? placeOf(source, first.at) : null;
            })
            .find(Boolean);
        if (quotes) {
            hints.push({
                kind: 'straight_quotes_russian',
                fix: 'replace_straight_quotes',
                ...quotes,
            });
        }
        // GH-457: в \texttt обычно код или команда, и «ёлочки» его портят
        const inCode = sources
            .map((source) => {
                const [first] = codeQuotes(source.text);
                return first === undefined ? null : placeOf(source, first);
            })
            .find(Boolean);
        if (inCode) {
            hints.push({
                kind: 'straight_quotes_in_code',
                fix: 'replace_code_quotes',
                ...inCode,
            });
        }
    }

    // сборка проходит без ошибок, а второй документ молча пропадает
    const lost = textAfterEndDocument(sources);
    if (lost) {
        hints.push({ kind: 'text_after_end_document', ...lost });
    }

    // GH-406: код вставлен не с начала: пока его не вставят целиком, чинить нечего
    const cut = failed ? codeCutAtStart(sources) : null;
    return cut
        ? [
              cut,
              ...hints.filter(
                  ({ kind, segment }) =>
                      segment !== cut.segment || !CUT_CONSEQUENCES.has(kind)
              ),
          ]
        : hints;
}

/** GH-336: «Command \X already defined» */
const ALREADY_DEFINED = /Command \\([A-Za-z@]+) already defined/;

/** \newcommand{\X} и \newcommand\X, в том числе со звёздочкой */
const newcommandOf = (command: string, flags = '') =>
    new RegExp(
        String.raw`\\newcommand(\s*\*?\s*)(\{\s*\\${command}\s*\}|\\${command}(?![A-Za-z@]))`,
        flags
    );

/** Свои макросы из ошибок «already defined»: их чинит \renewcommand */
function alreadyDefinedByUser(
    sources: LatexSource[],
    messages: string[]
): { commands: string[]; segment: number; line: number } | null {
    const commands: string[] = [];
    let place: { segment: number; line: number } | null = null;
    for (const message of messages) {
        const command = ALREADY_DEFINED.exec(message)?.[1];
        if (!command || commands.includes(command)) {
            continue;
        }
        const found = firstMatch(sources, newcommandOf(command));
        if (found) {
            commands.push(command);
            place ??= found;
        }
    }
    return place ? { commands, ...place } : null;
}

/** Исправление: \newcommand своих макросов из списка становится \renewcommand */
export function renewCommands(text: string, commands: string[]): string {
    const code = latexCode(text);
    const inserts = commands.flatMap((command) =>
        Array.from(code.matchAll(newcommandOf(command, 'g')), (match) => ({
            at: match.index + 1,
            text: 're',
        }))
    );
    return insertAt(text, inserts);
}

const usesPackage = (sources: LatexSource[], name: string) =>
    sources.some((source) =>
        new RegExp(
            String.raw`\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*\b${name}\b[^}]*\}`
        ).test(source.text)
    );

/**
 * GH-364: преамбула печатает кириллицу в формулах. mathtext делает это для
 * pdfLaTeX, а шрифт формул cyrletters стоит в автопреамбуле XeLaTeX и может
 * появиться в любой другой
 */
const printsCyrillicInMath = (preamble: string): boolean =>
    /\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*\bmathtext\b[^}]*\}|\\DeclareSymbolFont\s*\{\s*cyrletters\s*\}/.test(
        preamble
    );

const AMSSYMB_PACKAGE =
    /\\usepackage\s*(\[[^\]]*\])?\s*\{([^}]*\bamssymb\b[^}]*)\}/g;

/** Исправление: amssymb уходит из \usepackage, а строка без других пакетов целиком */
export function removeAmssymb(text: string): string {
    const code = latexCode(text);
    let result = text;
    for (const match of [...code.matchAll(AMSSYMB_PACKAGE)].reverse()) {
        const names = match[2]
            .split(',')
            .map((name) => name.trim())
            .filter((name) => name && name !== 'amssymb');
        const start = match.index;
        const end = start + match[0].length;
        if (names.length > 0) {
            const options = match[1] ?? '';
            result = `${result.slice(0, start)}\\usepackage${options}{${names.join(',')}}${result.slice(end)}`;
            continue;
        }
        // вместе со своей строкой, если на ней больше ничего нет
        const lineStart = result.lastIndexOf('\n', start - 1) + 1;
        const lineEnd = result.indexOf('\n', end);
        const stop = lineEnd < 0 ? result.length : lineEnd;
        const alone = result.slice(lineStart, stop).trim() === match[0].trim();
        result = alone
            ? result.slice(0, lineStart) +
              result.slice(Math.min(stop + 1, result.length))
            : result.slice(0, start) + result.slice(end);
    }
    return result;
}

/** Команды только для формул: в обычном тексте они дают «Missing $ inserted» */
const MATH_ONLY_COMMANDS = new Set(
    (
        'cdot times div pm mp leq le geq ge neq ne approx equiv sim simeq propto infty ' +
        'partial nabla sum prod int iint oint frac dfrac tfrac sqrt circ angle perp ' +
        'alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa ' +
        'lambda mu nu xi pi varpi rho sigma tau upsilon phi varphi chi psi omega ' +
        'Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega ' +
        'rightarrow leftarrow Rightarrow Leftarrow leftrightarrow Leftrightarrow to mapsto ' +
        'in notin subset subseteq supset cup cap forall exists mathbb mathcal mathrm ' +
        'overset underset oplus ominus otimes ' +
        'mathbf mathit mathsf mathtt mathfrak mathscr vec hat bar dot ddot overline cdots ddots ' +
        'lim log ln sin cos tan exp max min'
    ).split(' ')
);

/** Определение макроса: имя и где его тело стоит в коде */
interface MacroDefinition {
    command: string;
    at: number;
    bodyStart: number;
    bodyEnd: number;
}

const MACRO_HEAD =
    /\\(?:re)?newcommand\s*\*?\s*(?:\{\s*\\([A-Za-z@]+)\s*\}|\\([A-Za-z@]+))\s*(?:\[\d\]\s*)?(?:\[[^\]]*\]\s*)?\{/g;

/** Закрывающая скобка группы, открытой в open, или -1 */
function groupEnd(code: string, open: number): number {
    let depth = 0;
    for (let at = open; at < code.length; at++) {
        const char = code[at];
        if (char === '\\') {
            at++;
            continue;
        }
        if (char === '{') {
            depth++;
        } else if (char === '}') {
            depth--;
            if (depth === 0) {
                return at;
            }
        }
    }
    return -1;
}

function macroDefinitions(code: string): MacroDefinition[] {
    return Array.from(code.matchAll(MACRO_HEAD)).flatMap((match) => {
        const open = match.index + match[0].length - 1;
        const close = groupEnd(code, open);
        return close < 0
            ? []
            : [
                  {
                      command: match[1] ?? match[2],
                      at: match.index,
                      bodyStart: open + 1,
                      bodyEnd: close,
                  },
              ];
    });
}

/**
 * Команды, чей аргумент сам формула: \ensuremath, и GH-416: \chemfig и \ce,
 * у них атомы и подписи над стрелками печатаются в режиме формул
 */
const MATH_ARGUMENT =
    /\\(?:ensuremath|chemfig|ce|pu)(?![A-Za-z@])\*?\s*(?:\[[^\]]*\]\s*)*\{/g;

/** Команды формул вне формул: с косой и смещением, по порядку */
function mathCommandsOutsideMath(
    code: string,
    skip: [number, number][],
    withScripts: boolean
): { command: string; at: number }[] {
    const inMath = Array.from(
        code.matchAll(MATH_ARGUMENT),
        (match): [number, number] => [
            match.index,
            groupEnd(code, match.index + match[0].length - 1) + 1 ||
                code.length,
        ]
    );
    const inRange = rangeTest([...mathRanges(code), ...skip, ...inMath]);
    const token = withScripts ? /\\([A-Za-z]+)|[\^_]/g : /\\([A-Za-z]+)/g;
    return Array.from(code.matchAll(token))
        .filter(
            (match) =>
                (!match[1] || MATH_ONLY_COMMANDS.has(match[1])) &&
                !inRange(match.index) &&
                isLineBreakAt(code, match.index)
        )
        .map((match) => ({ command: match[0], at: match.index }));
}

/** Где в коде определения макросов: там команды формул не в тексте */
const definitionRanges = (source: LatexSource): [number, number][] =>
    macroDefinitions(source.text).map((definition) => [
        definition.at,
        definition.bodyEnd + 1,
    ]);

/** Стоит ли макрос в тексте: вне формул и вне определений */
function usedInText(sources: LatexSource[], command: string): boolean {
    const use = new RegExp(String.raw`\\${command}(?![A-Za-z@])`, 'g');
    return sources.some((source) => {
        const skip = [...mathRanges(source.text), ...definitionRanges(source)];
        return Array.from(source.text.matchAll(use)).some(
            (found) =>
                !skip.some(
                    ([from, to]) => found.index >= from && found.index < to
                )
        );
    });
}

/**
 * GH-336: «Missing $ inserted» от команды формулы в тексте. Чаще всего она в
 * теле своего макроса, который потом стоит в тексте: такой макрос чинит
 * \ensuremath. Иначе показываем саму команду в тексте
 */
function mathInText(
    sources: LatexSource[],
    errorLines: Map<number, number[]>
): LatexHint | null {
    const broken = sources.flatMap((source) =>
        macroDefinitions(source.text)
            .filter(
                (definition) =>
                    mathCommandsOutsideMath(
                        source.text.slice(
                            definition.bodyStart,
                            definition.bodyEnd
                        ),
                        [],
                        true
                    ).length > 0
            )
            .filter((definition) => usedInText(sources, definition.command))
            .map((definition) => ({ definition, source }))
    );
    if (broken.length > 0) {
        const [first] = broken;
        return {
            kind: 'math_in_macro',
            fix: 'ensuremath',
            commands: broken.map(({ definition }) => definition.command),
            ...placeOf(first.source, first.definition.at),
        };
    }
    const found = nearestToErrors(
        sources,
        sources.flatMap((source) =>
            mathCommandsOutsideMath(
                source.text,
                definitionRanges(source),
                false
            ).map(({ command, at }) => ({ command, ...placeOf(source, at) }))
        ),
        errorLines
    );
    return found ? { kind: 'math_command_in_text', ...found } : null;
}

/**
 * GH-416: из найденных мест то, что дало ошибку: в абзаце до её строки, а в
 * таблице или frame, где TeX читает тело целиком, ближайшее выше. Место ниже
 * всех ошибок причиной быть не может. Строк в логе нет: первое
 */
function nearestToErrors<T extends CodePlace>(
    sources: LatexSource[],
    found: T[],
    errorLines: Map<number, number[]>
): T | undefined {
    if (errorLines.size === 0) {
        return found[0];
    }
    const spans = sources.flatMap((source) => {
        const rawLines = source.raw.split('\n');
        return (errorLines.get(source.index + 1) ?? []).map((line) => ({
            segment: source.index + 1,
            from: paragraphUpTo(rawLines, line)[0],
            to: line,
        }));
    });
    return (
        found.find(({ segment, line }) =>
            spans.some(
                (span) =>
                    span.segment === segment &&
                    line >= span.from &&
                    line <= span.to
            )
        ) ??
        spans
            .map((span) =>
                found
                    .filter(
                        ({ segment, line }) =>
                            segment < span.segment ||
                            (segment === span.segment && line <= span.to)
                    )
                    .pop()
            )
            .find(Boolean)
    );
}

/** GH-375: первый незакрытый $ в сегментах: место знака */
function unclosedDollar(
    sources: LatexSource[]
): { segment: number; line: number } | null {
    for (const source of sources) {
        const [first] = scanMath(source.text).unclosed;
        if (first !== undefined) {
            return placeOf(source, first);
        }
    }
    return null;
}

/**
 * Команды, в аргументе которых _ это часть имени файла, метки или адреса,
 * а не индекс: \includegraphics{my_img.png}, \label{fig_1}. В \ce{H_2O}
 * пакета mhchem _ это индекс, который \ce ставит сам
 */
const NAME_ARGUMENT =
    /\\(ce|pu|vref|Vref|vpageref|cpageref|Cpageref|labelcref|crefrange|Crefrange|hyperlink|hypertarget|nolinkurl|import|subimport|includefrom|inputfrom|subincludefrom|subinputfrom|pgfplotstableread|pgfplotstabletypeset|verbatiminput|VerbatimInput|externaldocument|includegraphics|includepdf|includesvg|includestandalone|label|ref|eqref|pageref|autoref|cref|Cref|url|href|input|include|includeonly|subfile|cite|citep|citet|nocite|citeauthor|citeyear|parencite|textcite|autocite|footcite|fullcite|cites|Cite|bibitem|bibliography|bibliographystyle|addbibresource|usepackage|RequirePackage|documentclass|usetikzlibrary|hyperref|nameref|path|newcommand|renewcommand|providecommand|newenvironment|renewenvironment|DeclareMathOperator|definecolor|color|textcolor|colorbox|fcolorbox|pagecolor|ensuremath|lstinline|lstinputlisting|inputminted|graphicspath)\*?\s*(?:\[[^\]]*\]\s*)?\{/g;

/** \import{папка/}{файл}: имя и во втором аргументе */
const TWO_NAME_ARGUMENTS = new Set([
    'import',
    'subimport',
    'includefrom',
    'inputfrom',
    'subincludefrom',
    'subinputfrom',
]);

/** Определения команд и окружений: в их теле _ это индекс будущей формулы */
const DEFINITION =
    /\\(?:(?:re)?newcommand|providecommand|DeclareMathOperator|(?:re)?newenvironment|(?:New|Renew|Provide|Declare)DocumentCommand)\*?|\\[gex]?def\s*\\[A-Za-z@]+[^{\n]*/g;

/** Рисунки TikZ и графики pgfplots: _ там в именах узлов и файлов данных */
const DRAWING =
    /\\begin\s*\{(tikzpicture|axis|semilogxaxis|semilogyaxis|loglogaxis|polaraxis)\}[\s\S]*?\\end\s*\{\1\}/g;

/** Где кончается определение: имя команды, [параметры] и {тела} подряд */
function definitionEnd(code: string, from: number): number {
    let at = from;
    for (;;) {
        while (at < code.length && /\s/.test(code[at])) {
            at++;
        }
        if (code[at] === '{') {
            const close = groupEnd(code, at);
            if (close < 0) {
                return code.length;
            }
            at = close + 1;
        } else if (code[at] === '[') {
            const close = code.indexOf(']', at);
            if (close < 0) {
                return code.length;
            }
            at = close + 1;
        } else if (code[at] === '\\' && /[A-Za-z@]/.test(code[at + 1] ?? '')) {
            at++;
            while (at < code.length && /[A-Za-z@]/.test(code[at])) {
                at++;
            }
        } else {
            return at;
        }
    }
}

/** Где в коде имена: аргументы NAME_ARGUMENT целиком, определения и рисунки */
function nameRanges(code: string): [number, number][] {
    return [
        ...Array.from(
            code.matchAll(NAME_ARGUMENT),
            (match): [number, number] => {
                const open = match.index + match[0].length - 1;
                let close = groupEnd(code, open);
                if (close >= 0 && TWO_NAME_ARGUMENTS.has(match[1])) {
                    const second = /\s*\{/y;
                    second.lastIndex = close + 1;
                    if (second.test(code)) {
                        close = groupEnd(code, second.lastIndex - 1);
                    }
                }
                return [match.index, close < 0 ? code.length : close + 1];
            }
        ),
        ...Array.from(code.matchAll(DEFINITION), (match): [number, number] => [
            match.index,
            definitionEnd(code, match.index + match[0].length),
        ]),
        ...Array.from(code.matchAll(DRAWING), (match): [number, number] => [
            match.index,
            match.index + match[0].length,
        ]),
    ];
}

/** Голые _ в тексте: вне формул, имён и определений, без \ перед собой */
function textUnderscores(code: string): number[] {
    const skipped = rangeTest([...mathRanges(code), ...nameRanges(code)]);
    return Array.from(code.matchAll(/_/g))
        .map((match) => match.index)
        .filter((at) => isLineBreakAt(code, at) && !skipped(at));
}

/**
 * Ошибки, которые даёт _ или команда формулы в тексте: TeX открывает формулу, и
 * команды текста в ней не работают. GH-416: о \mathrm и других шрифтах формул
 * он говорит «allowed only in math mode»
 */
const MATH_MODE_ERROR =
    /Missing \$ inserted|invalid in math mode|allowed only in math mode/;

/** GH-375: строки таких ошибок по номеру сегмента: _ в файлах проекта не в сегментах */
function errorLinesOf(
    errors: CompileErrorResult[],
    pattern: RegExp
): Map<number, number[]> {
    const lines = new Map<number, number[]>();
    for (const { segment, line } of errorPlaces(errors, pattern)) {
        lines.set(segment, [...(lines.get(segment) ?? []), line]);
    }
    return lines;
}

/**
 * Строки от начала абзаца до строки ошибки. TeX читает аргумент команды до
 * конца: об _ из \textbf{data_1, перенесённого на другую строку}, он говорит
 * на строке с }, а о конце формулы, которую открыл _, на пустой строке после
 * абзаца. Строка из одного комментария абзац не кончает, поэтому пустые
 * строки ищем в тексте как есть
 */
function paragraphUpTo(rawLines: string[], line: number): [number, number] {
    const blank = (at: number) => /^[ \t]*$/.test(rawLines[at - 1] ?? '');
    let start = line;
    while (start > 1 && !blank(start - 1)) {
        start--;
    }
    return [start, line];
}

/**
 * GH-375: «Missing $ inserted» от _ в обычном тексте (имена папок и
 * переменных sp_1). Подсказка про команды формул его не видела. Ищем _ только
 * в абзацах с ошибкой: верный _ в другом месте документа кнопка не тронет
 */
function underscoreInText(
    sources: LatexSource[],
    errorLines: Map<number, number[]>
): LatexHint | null {
    const places = linesOf(
        placesNearErrors(sources, errorLines, (code) =>
            textUnderscores(code).map((at) => ({ at }))
        )
    );
    return places.length > 0
        ? {
              kind: 'unescaped_underscore',
              fix: 'escape_underscore',
              ...places[0],
              lines: places,
          }
        : null;
}

/**
 * Исправление GH-375: голый _ в тексте становится \_. lines: строки с
 * единицы, где его менять, без них во всём тексте
 */
export function escapeTextUnderscores(
    text: string,
    lines?: readonly number[]
): string {
    const source = sourceOf(0, text);
    return insertAt(
        text,
        textUnderscores(source.text)
            .filter((at) => !lines || lines.includes(lineAt(source, at)))
            .map((at) => ({ at, text: '\\' }))
    );
}

/** Окружения формул, где пустая строка ломает сборку */
const DISPLAY_MATH_ENVIRONMENT =
    /\\begin\s*\{((?:equation|align|gather|multline|flalign|alignat|eqnarray|displaymath)\*?)\}([\s\S]*?)\\end\s*\{\1\}/g;
const BLANK_LINE = /\n[ \t]*(?=\n)/g;

/**
 * Тела \[…\]. GH-424: у незакрытой \[ тела нет, а следующая формула
 * начинается со своей \[: иначе весь текст между ними казался формулой
 */
function displayBracketBodies(code: string): { start: number; body: string }[] {
    const brackets = displayBrackets(code);
    return brackets.flatMap(({ at, opens }, index) => {
        const next = brackets[index + 1];
        return opens && next && !next.opens
            ? [{ start: at + 2, body: code.slice(at + 2, next.at) }]
            : [];
    });
}

/** Выключные формулы: тела окружений формул и \[…\] */
function displayMathBodies(code: string): { start: number; body: string }[] {
    return [
        ...Array.from(code.matchAll(DISPLAY_MATH_ENVIRONMENT), (block) => ({
            start: block.index + block[0].indexOf(block[2]),
            body: block[2],
        })),
        ...displayBracketBodies(code),
    ];
}

/**
 * Пустые строки внутри формул: смещения начала каждой лишней строки. В коде
 * комментарий уже из пробелов, поэтому пустоту строки смотрим по исходному
 * тексту: закомментированная строка внутри align сборку не ломает
 */
function blankLinesInMath(
    code: string,
    raw: string
): { at: number; end: number }[] {
    const torn = scanMath(code).torn.map(([from, to]) => ({
        start: from,
        body: code.slice(from, to),
    }));
    return [...displayMathBodies(code), ...torn]
        .flatMap(({ start, body }) =>
            Array.from(body.matchAll(BLANK_LINE), (blank) => ({
                at: start + blank.index,
                end: start + blank.index + blank[0].length,
            }))
        )
        .filter(({ at, end }) => raw.slice(at, end).trim() === '')
        .sort((a, b) => a.at - b.at);
}

const TAG_NOT_ALLOWED = /\\tag not allowed here/;
const TAG = /\\tag\*?\s*\{/g;

/** Лежит ли точка в выключной формуле */
const inDisplayMath = (code: string) =>
    rangeTest(
        displayMathBodies(code).map(({ start, body }) => [
            start,
            start + body.length,
        ])
    );

/** GH-379: \tag вне выключной формулы, там он и ломает сборку */
function tagsOutsideDisplay(sources: LatexSource[]): CodePlace[] {
    return sources.flatMap((source) => {
        const display = inDisplayMath(source.text);
        return Array.from(source.text.matchAll(TAG))
            .filter((match) => !display(match.index))
            .map((match) => placeOf(source, match.index));
    });
}

/** GH-416: части формулы: номер у них общий с формулой, и \tag внутри запрещён */
const TAGLESS_ENVIRONMENTS = new Set([
    'aligned',
    'alignedat',
    'gathered',
    'split',
    'multlined',
]);

interface InnerTag {
    at: number;
    end: number;
    environment: string;
    /** Конец \end{…} внешнего из таких окружений: \tag ставят сразу за ним */
    after: number;
    /** \tag в формуле один: второй номер после выноса дал бы новую ошибку */
    single: boolean;
}

/** GH-416: \tag внутри aligned, split и похожих окружений выключной формулы */
function innerTags(code: string): InnerTag[] {
    const tags = Array.from(code.matchAll(TAG), (match) => match.index);
    if (tags.length === 0) {
        return [];
    }
    const outer: { environment: string; from: number; to: number }[] = [];
    const open: { environment: string; at: number }[] = [];
    for (const token of code.matchAll(ENVIRONMENT_TOKEN)) {
        const environment = token[2].trim();
        if (!TAGLESS_ENVIRONMENTS.has(environment)) {
            continue;
        }
        if (token[1] === 'begin') {
            open.push({ environment, at: token.index });
            continue;
        }
        const opened = open.pop();
        if (opened && open.length === 0) {
            outer.push({
                environment: opened.environment,
                from: opened.at,
                to: token.index + token[0].length,
            });
        }
    }
    const formulas = displayMathBodies(code);
    return tags.flatMap((at) => {
        const inner = outer.find(({ from, to }) => at >= from && at < to);
        const formula = formulas.find(
            ({ start, body }) => at >= start && at < start + body.length
        );
        const close = groupEnd(code, code.indexOf('{', at));
        if (!inner || !formula || close < 0) {
            return [];
        }
        const { start, body } = formula;
        return [
            {
                at,
                end: close + 1,
                environment: inner.environment,
                after: inner.to,
                single:
                    tags.filter(
                        (tag) => tag >= start && tag < start + body.length
                    ).length === 1,
            },
        ];
    });
}

/**
 * GH-379, GH-416: «\tag not allowed here»: \tag в тексте и строчной формуле или
 * внутри aligned. Из нескольких берём тот, что на строке ошибки. Ни одного не
 * нашли: показываем строку из лога, а не первый \tag, он может стоять верно
 */
function misplacedTagHints(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint[] {
    if (!has(latexMessages(errors), TAG_NOT_ALLOWED)) {
        return [];
    }
    const places = errorPlaces(errors, TAG_NOT_ALLOWED);
    const nearest = <T extends CodePlace>(found: T[]): T | undefined =>
        found.find((tag) =>
            places.some(
                ({ segment, line }) =>
                    segment === tag.segment && line === tag.line
            )
        ) ?? found[0];
    const inner = nearest(
        sources.flatMap((source) =>
            innerTags(source.text).map((tag) => ({
                ...tag,
                ...placeOf(source, tag.at),
            }))
        )
    );
    const outside = nearest(tagsOutsideDisplay(sources));
    if (!inner && !outside) {
        return [{ kind: 'tag_outside_display', ...(places[0] ?? {}) }];
    }
    return [
        ...(outside
            ? [{ kind: 'tag_outside_display' as const, ...outside }]
            : []),
        ...(inner
            ? [
                  {
                      kind: 'tag_in_inner_environment' as const,
                      ...(inner.single ? { fix: 'move_tag_out' as const } : {}),
                      environment: inner.environment,
                      segment: inner.segment,
                      line: inner.line,
                  },
              ]
            : []),
    ];
}

/** Исправление GH-416: единственный \tag формулы выходит из aligned сразу за \end */
export function moveTagsOut(text: string): string {
    return innerTags(latexCode(text))
        .filter(({ single }) => single)
        .sort((a, b) => b.at - a.at)
        .reduce((result, { at, end, after }) => {
            const before = result.slice(0, at).replace(/[ \t]+$/, '');
            return (
                before +
                result.slice(end, after) +
                ` ${result.slice(at, end)}` +
                result.slice(after)
            );
        }, text);
}

/** GH-375: первая пустая строка в формуле: её место */
function blankLineInMath(
    sources: LatexSource[]
): { segment: number; line: number } | null {
    for (const source of sources) {
        const [first] = blankLinesInMath(source.text, source.raw);
        if (first) {
            return placeOf(source, first.at + 1);
        }
    }
    return null;
}

/** Исправление GH-375: пустые строки внутри формул убираются */
export const removeBlankLinesInMath = (text: string): string =>
    withoutRanges(text, blankLinesInMath(latexCode(text), text));

/** Текст без этих кусков: они идут по порядку и не пересекаются */
const withoutRanges = (
    text: string,
    ranges: { at: number; end: number }[]
): string =>
    [...ranges]
        .reverse()
        .reduce(
            (result, { at, end }) =>
                `${result.slice(0, at)}${result.slice(end)}`,
            text
        );

/** Строка пакета для раскраски таблиц, если xcolor не подключён */
export const XCOLOR_TABLE_LINE = '\\usepackage[table]{xcolor}';

/** GH-375: раскраска таблиц: эти команды даёт colortbl, его подключает xcolor с опцией table */
const TABLE_COLOR_COMMAND = /\\(?:rowcolor|cellcolor|columncolor)(?![A-Za-z@])/;
const XCOLOR_PACKAGE = /\\usepackage\s*(?:\[([^\]]*)\])?\s*\{\s*xcolor\s*\}/;

/** Таблицы красит colortbl: так, когда xcolor уже подключён не отдельной строкой */
export const COLORTBL_LINE = '\\usepackage{colortbl}';

const XCOLOR_IN_LIST =
    /\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\bxcolor\b[^}]*,[^}]*\}|\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*,[^}]*\bxcolor\b[^}]*\}/;
const BEAMER_CLASS = /\\documentclass\s*(?:\[[^\]]*\])?\s*\{\s*beamer\s*\}/;

/**
 * xcolor подключён не отдельной строкой: списком пакетов или вместе с tikz,
 * pgfplots и beamer. Тогда второй \usepackage[table]{xcolor} даёт Option
 * clash, и таблицам нужен colortbl
 */
export const xcolorLoadedIndirectly = (segments: Segment[]): boolean =>
    latexSources(segments).some(
        (source) =>
            XCOLOR_IN_LIST.test(source.text) ||
            TIKZ_LOADED.test(source.text) ||
            BEAMER_CLASS.test(source.text)
    );

const xcolorWithTable = (sources: LatexSource[]): boolean =>
    sources.some((source) =>
        /\btable\b/.test(XCOLOR_PACKAGE.exec(source.text)?.[1] ?? '')
    );

/**
 * Исправление GH-375: у \usepackage{xcolor} в сегменте появляется опция
 * table. null, если xcolor в этом тексте не подключён
 */
export function addTableToXcolor(text: string): string | null {
    const found = XCOLOR_PACKAGE.exec(latexCode(text));
    if (!found) {
        return null;
    }
    const options = found[1]?.trim();
    const line = options
        ? `\\usepackage[${options},table]{xcolor}`
        : '\\usepackage[table]{xcolor}';
    return `${text.slice(0, found.index)}${line}${text.slice(found.index + found[0].length)}`;
}

/** Исправление: тело макросов из списка оборачивается в \ensuremath{…} */
export function wrapMacrosInEnsuremath(
    text: string,
    commands: string[]
): string {
    const inserts = macroDefinitions(latexCode(text))
        .filter((definition) => commands.includes(definition.command))
        .flatMap((definition) => [
            { at: definition.bodyStart, text: '\\ensuremath{' },
            { at: definition.bodyEnd, text: '}' },
        ]);
    return insertAt(text, inserts);
}

/** GH-328: «Unicode character α (U+03B1)»: символа нет в кодировке pdfLaTeX */
const UNICODE_CHARACTER = /Unicode character (.+?) \(U\+[0-9A-Fa-f]+\)/;
const CYRILLIC = /[А-Яа-яЁё]/;

/**
 * GH-371: греческая буква с T2A и шрифтом вроде tempora даёт не «Unicode
 * character», а «Command \textbeta unavailable in encoding T2A». Имя команды
 * LGR даёт саму букву
 */
const GREEK_TEXT_COMMAND =
    /Command \\text([A-Za-z]+) unavailable in encoding (?:T2A|T1|OT1)/;
const GREEK_BY_NAME: Record<string, string> = {
    alpha: 'α',
    beta: 'β',
    gamma: 'γ',
    delta: 'δ',
    epsilon: 'ε',
    zeta: 'ζ',
    eta: 'η',
    theta: 'θ',
    iota: 'ι',
    kappa: 'κ',
    lambda: 'λ',
    mu: 'μ',
    nu: 'ν',
    xi: 'ξ',
    omicron: 'ο',
    pi: 'π',
    rho: 'ρ',
    sigma: 'σ',
    varsigma: 'ς',
    finalsigma: 'ς',
    tau: 'τ',
    upsilon: 'υ',
    phi: 'φ',
    chi: 'χ',
    psi: 'ψ',
    omega: 'ω',
    Alpha: 'Α',
    Beta: 'Β',
    Gamma: 'Γ',
    Delta: 'Δ',
    Epsilon: 'Ε',
    Zeta: 'Ζ',
    Eta: 'Η',
    Theta: 'Θ',
    Iota: 'Ι',
    Kappa: 'Κ',
    Lambda: 'Λ',
    Mu: 'Μ',
    Nu: 'Ν',
    Xi: 'Ξ',
    Omicron: 'Ο',
    Pi: 'Π',
    Rho: 'Ρ',
    Sigma: 'Σ',
    Tau: 'Τ',
    Upsilon: 'Υ',
    Phi: 'Φ',
    Chi: 'Χ',
    Psi: 'Ψ',
    Omega: 'Ω',
};

/** Греческая буква из ошибки «Command \text… unavailable in encoding …» */
const greekOf = (message: string): string | undefined =>
    GREEK_BY_NAME[GREEK_TEXT_COMMAND.exec(message)?.[1] ?? ''];

/** Символы из ошибок «Unicode character …» и GH-371 греческие из T2A по порядку, без повторов */
function unicodeCharacters(messages: string[]): string[] {
    const chars = messages.flatMap((message) => {
        const char = UNICODE_CHARACTER.exec(message)?.[1] ?? greekOf(message);
        return char ? [char] : [];
    });
    return [...new Set(chars)];
}

/** Сегменты, где ищутся символы: Markdown сервер тоже собирает LaTeX-ом */
function textSources(segments: Segment[]): LatexSource[] {
    return segments
        .map((segment, index) => ({ segment, index }))
        .filter(
            ({ segment }) => segment.type === 'latex' || segment.type === 'md'
        )
        .map(({ segment, index }) => sourceOf(index, segment.text));
}

const escapeRegExp = (text: string) =>
    text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Строки кириллицы для pdfLaTeX: те же, что в карточке «LaTeX заголовок» */
const CYRILLIC_ENCODING_LINES: { line: string; present: RegExp }[] = [
    {
        line: '\\usepackage[T2A]{fontenc}',
        present: /\\usepackage\s*\[[^\]]*\bT2A\b[^\]]*\]\s*\{fontenc\}/,
    },
    {
        line: '\\usepackage[utf8]{inputenc}',
        present: /\\usepackage\s*(\[[^\]]*\])?\s*\{inputenc\}/,
    },
    {
        line: '\\usepackage[english,russian]{babel}',
        present: /\\usepackage\s*(\[[^\]]*\])?\s*\{babel\}/,
    },
];

const INPUTENC = /\\usepackage\s*\[([^\]]*)\]\s*\{\s*inputenc\s*\}/g;

/** Кодировка inputenc: работает последняя из перечисленных */
const encodingOf = (options: string): string =>
    options.split(',').pop()?.trim() ?? '';

const isUtf8 = (encoding: string): boolean => /^utf8x?$/i.test(encoding);

/** GH-382: inputenc с другой кодировкой, а в тексте есть буквы не из ASCII */
function foreignInputenc(
    sources: LatexSource[],
    segments: Segment[]
): LatexHint | null {
    if (!textSources(segments).some(({ text }) => /[^\0-\x7F]/.test(text))) {
        return null;
    }
    for (const source of sources) {
        for (const match of source.text.matchAll(INPUTENC)) {
            const encoding = encodingOf(match[1]);
            if (!isUtf8(encoding)) {
                return {
                    kind: 'inputenc_not_utf8',
                    fix: 'use_utf8',
                    command: encoding,
                    ...placeOf(source, match.index),
                };
            }
        }
    }
    return null;
}

/** Исправление GH-382: кодировка inputenc становится utf8, вторая строка рядом не нужна */
export const useUtf8Inputenc = (text: string): string =>
    Array.from(latexCode(text).matchAll(INPUTENC))
        .filter((match) => !isUtf8(encodingOf(match[1])))
        .reverse()
        .reduce(
            (result, { 0: found, index }) =>
                `${result.slice(0, index)}\\usepackage[utf8]{inputenc}${result.slice(index + found.length)}`,
            text
        );

/** Есть ли в проекте русские буквы: без них строки кириллицы не нужны */
export const hasCyrillic = (segments: Segment[]): boolean =>
    textSources(segments).some(({ text }) => CYRILLIC.test(text));

/** GH-328: строки кириллицы, которых нет в своей преамбуле */
export function missingCyrillicEncodingLines(segments: Segment[]): string {
    const sources = latexSources(segments);
    return CYRILLIC_ENCODING_LINES.filter(
        ({ present }) => !sources.some((source) => present.test(source.text))
    )
        .map(({ line }) => line)
        .join('\n');
}

/** Греческие буквы и частые знаки: их кнопка меняет на команды формул */
const MATH_SYMBOLS: Record<string, string> = {
    α: '\\alpha',
    β: '\\beta',
    γ: '\\gamma',
    δ: '\\delta',
    ε: '\\varepsilon',
    ζ: '\\zeta',
    η: '\\eta',
    θ: '\\theta',
    ι: '\\iota',
    κ: '\\kappa',
    λ: '\\lambda',
    μ: '\\mu',
    ν: '\\nu',
    ξ: '\\xi',
    π: '\\pi',
    ρ: '\\rho',
    σ: '\\sigma',
    ς: '\\varsigma',
    τ: '\\tau',
    υ: '\\upsilon',
    φ: '\\varphi',
    ϕ: '\\phi',
    χ: '\\chi',
    ψ: '\\psi',
    ω: '\\omega',
    Γ: '\\Gamma',
    Δ: '\\Delta',
    Θ: '\\Theta',
    Λ: '\\Lambda',
    Ξ: '\\Xi',
    Π: '\\Pi',
    Σ: '\\Sigma',
    Υ: '\\Upsilon',
    Φ: '\\Phi',
    Ψ: '\\Psi',
    Ω: '\\Omega',
    // GH-371: заглавные, похожие на латинские, и омикрон пишутся латиницей
    Α: '\\mathrm{A}',
    Β: '\\mathrm{B}',
    Ε: '\\mathrm{E}',
    Ζ: '\\mathrm{Z}',
    Η: '\\mathrm{H}',
    Ι: '\\mathrm{I}',
    Κ: '\\mathrm{K}',
    Μ: '\\mathrm{M}',
    Ν: '\\mathrm{N}',
    Ο: '\\mathrm{O}',
    Ρ: '\\mathrm{P}',
    Τ: '\\mathrm{T}',
    Χ: '\\mathrm{X}',
    ο: 'o',
    '×': '\\times',
    '±': '\\pm',
    '≤': '\\leq',
    '≥': '\\geq',
    '≠': '\\neq',
    '≈': '\\approx',
    '∞': '\\infty',
    '→': '\\to',
    '⋅': '\\cdot',
    '∑': '\\sum',
    '∫': '\\int',
    '√': '\\surd',
    '∂': '\\partial',
    '∇': '\\nabla',
    '∈': '\\in',
    // GH-415
    '≪': '\\ll',
    '≫': '\\gg',
    '⊇': '\\supseteq',
    '∋': '\\ni',
    '⊕': '\\oplus',
    '⊗': '\\otimes',
    '∘': '\\circ',
    '∖': '\\setminus',
    '≅': '\\cong',
    '↦': '\\mapsto',
    '⇑': '\\Uparrow',
    '⇓': '\\Downarrow',
    '⟨': '\\langle',
    '⟩': '\\rangle',
    '∉': '\\notin',
    '⇒': '\\Rightarrow',
    '⇔': '\\Leftrightarrow',
    '←': '\\leftarrow',
    // GH-364: минус и стрелки, которые кнопка раньше молча удаляла
    '−': '-',
    '↔': '\\leftrightarrow',
    '⇐': '\\Leftarrow',
    '↑': '\\uparrow',
    '↓': '\\downarrow',
    '⟶': '\\longrightarrow',
    '⟵': '\\longleftarrow',
    // стрелки-пиктограммы из ответов нейросетей значат то же, что обычные
    '➡': '\\to',
    '⬅': '\\leftarrow',
    '⬆': '\\uparrow',
    '⬇': '\\downarrow',
    '↕': '\\updownarrow',
    '↗': '\\nearrow',
    '↘': '\\searrow',
    '↖': '\\nwarrow',
    '↙': '\\swarrow',
    '↩': '\\hookleftarrow',
    '↪': '\\hookrightarrow',
    '∓': '\\mp',
    '÷': '\\div',
    '·': '\\cdot',
    '•': '\\bullet',
    '∙': '\\cdot',
    '≡': '\\equiv',
    '∼': '\\sim',
    '≃': '\\simeq',
    '∝': '\\propto',
    '∀': '\\forall',
    '∃': '\\exists',
    '∅': '\\emptyset',
    '∩': '\\cap',
    '∪': '\\cup',
    '⊂': '\\subset',
    '⊆': '\\subseteq',
    '⊃': '\\supset',
    '∧': '\\wedge',
    '∨': '\\vee',
    '¬': '\\neg',
    '∏': '\\prod',
    '∮': '\\oint',
    '∠': '\\angle',
    '⊥': '\\perp',
    '∥': '\\parallel',
    // ' в формуле это верхний штрих ^{\prime}, а голый \prime стоит на строке
    '′': "'",
    '″': "''",
    '∆': '\\Delta',
    µ: '\\mu',
    '\u2126': '\\Omega',
    ℏ: '\\hbar',
    ℓ: '\\ell',
    '…': '\\ldots',
    '⋯': '\\cdots',
};

/** GH-364: степени и индексы из Unicode. ⁻³ становится ^{-3}, а не пропадает */
const SUPERSCRIPTS: Record<string, string> = {
    '⁰': '0',
    '¹': '1',
    '²': '2',
    '³': '3',
    '⁴': '4',
    '⁵': '5',
    '⁶': '6',
    '⁷': '7',
    '⁸': '8',
    '⁹': '9',
    '⁺': '+',
    '⁻': '-',
    '⁼': '=',
    '⁽': '(',
    '⁾': ')',
    ⁿ: 'n',
    ⁱ: 'i',
    '°': '\\circ',
};

const SUBSCRIPTS: Record<string, string> = {
    '₀': '0',
    '₁': '1',
    '₂': '2',
    '₃': '3',
    '₄': '4',
    '₅': '5',
    '₆': '6',
    '₇': '7',
    '₈': '8',
    '₉': '9',
    '₊': '+',
    '₋': '-',
    '₌': '=',
    '₍': '(',
    '₎': ')',
    ₐ: 'a',
    ₑ: 'e',
    ₒ: 'o',
    ₓ: 'x',
    ₙ: 'n',
    ₖ: 'k',
    ₘ: 'm',
    ₚ: 'p',
    ₛ: 's',
    ₜ: 't',
    // GH-415
    ᵢ: 'i',
    ⱼ: 'j',
    ᵣ: 'r',
    ᵤ: 'u',
    ᵥ: 'v',
    ₕ: 'h',
    ₗ: 'l',
};

/** Смайлики и украшения из ответов нейросетей: их кнопка убирает, смысла в них нет */
const DECORATIVE =
    /\p{Extended_Pictographic}|\p{Emoji_Modifier}|[\uFE0F\u200D]/u;

/**
 * Галочки и крестики тоже пиктограммы, но в таблицах и списках это «да» и
 * «нет». Команд для них в pdfLaTeX без пакетов нет, поэтому кнопка их не
 * убирает, а оставляет, как ✓ и ✗
 */
const YES_NO_MARKS = new Set(['☑', '✅', '✔', '✖', '❌', '❎']);

type UnicodePiece = { kind: 'sup' | 'sub' | 'cmd'; value: string };

/** Чем символ становится в формуле: null, если кнопка его не знает */
function unicodePiece(char: string): UnicodePiece | 'drop' | null {
    if (SUPERSCRIPTS[char] !== undefined) {
        return { kind: 'sup', value: SUPERSCRIPTS[char] };
    }
    if (SUBSCRIPTS[char] !== undefined) {
        return { kind: 'sub', value: SUBSCRIPTS[char] };
    }
    if (MATH_SYMBOLS[char] !== undefined) {
        return { kind: 'cmd', value: MATH_SYMBOLS[char] };
    }
    return DECORATIVE.test(char) && !YES_NO_MARKS.has(char) ? 'drop' : null;
}

/** GH-364: символ, который кнопка заменит или уберёт. Остальные она оставляет */
export const unicodeReplaceable = (char: string): boolean =>
    unicodePiece(char) !== null || COMBINING_ACCENTS[char] !== undefined;

/** Формула из кусков подряд: ⁻³ даёт ^{-3}, αβ даёт \alpha\beta */
function piecesToMath(pieces: UnicodePiece[]): string {
    let result = '';
    for (let at = 0; at < pieces.length;) {
        const { kind } = pieces[at];
        if (kind === 'cmd') {
            const value = pieces[at].value;
            // за командой буква продолжила бы её имя: \alphax
            const glue =
                /[A-Za-z]$/.test(result) && /^[A-Za-z]/.test(value) ? ' ' : '';
            result += `${glue}${value}`;
            at += 1;
            continue;
        }
        let group = '';
        while (at < pieces.length && pieces[at].kind === kind) {
            group += pieces[at].value;
            at += 1;
        }
        result += `${kind === 'sup' ? '^' : '_'}{${group}}`;
    }
    return result;
}

/**
 * GH-328: символы, которых pdfLaTeX не печатает. Греческие буквы и знаки
 * становятся командами формул ($\alpha$ в тексте, \alpha в формуле), а
 * GH-364 степени и индексы ⁻³ и ₂ становятся ^{-3} и _{2}. Символы подряд
 * идут одной формулой: $\alpha$$\beta$ открывал бы выключную формулу $$.
 * Смайлики убираются, а незнакомые символы остаются как есть: молча
 * удалённый знак, например минус −, менял бы смысл текста
 */
export function replaceUnicodeCharacters(
    original: string,
    wantedChars: string[],
    /** В Markdown % не комментарий: символ за ним тоже меняется */
    markdown = false
): string {
    // GH-389: знак над буквой меняется вместе с буквой, раньше остальных
    const marks = new Set(wantedChars.filter(isCombiningMark));
    const text =
        marks.size > 0
            ? replaceCombiningMarksIn(original, marks, markdown)
            : original;
    const chars = wantedChars.filter((char) => !marks.has(char));
    const code = markdown ? text : latexCode(text);
    const isMath = rangeTest(mathRanges(code));
    // \text{…} внутри формулы печатает текст: туда нужен $…$, а не ^{…}
    const isText = rangeTest(textGroupRanges(code));
    const inMath = (at: number) => isMath(at, true) && !isText(at);
    const wanted = new Set(chars);
    // куски подряд стоящих нужных символов, без незнакомых внутри
    const runs: {
        at: number;
        end: number;
        pieces: (UnicodePiece | 'drop')[];
    }[] = [];
    for (const found of code.matchAll(/[\u0080-\u{10FFFF}]/gu)) {
        const char = found[0];
        const piece = wanted.has(char) ? unicodePiece(char) : null;
        if (piece === null) {
            continue;
        }
        const last = runs[runs.length - 1];
        if (last && last.end === found.index) {
            last.end += char.length;
            last.pieces.push(piece);
        } else {
            runs.push({
                at: found.index,
                end: found.index + char.length,
                pieces: [piece],
            });
        }
    }
    const replacements = runs.map((run) => {
        const pieces = run.pieces.filter(
            (piece): piece is UnicodePiece => piece !== 'drop'
        );
        if (pieces.length === 0) {
            return { ...run, text: '' };
        }
        const math = piecesToMath(pieces);
        if (inMath(run.at)) {
            const glue =
                /[A-Za-z]$/.test(math) && /[A-Za-z]/.test(code[run.end] ?? '')
                    ? ' '
                    : '';
            return { ...run, text: `${math}${glue}` };
        }
        // рядом с $ формулы получился бы $$: разделяем пустой группой
        const before = code[run.at - 1] === '$' ? '{}' : '';
        const after = code[run.end] === '$' ? '{}' : '';
        return { ...run, text: `${before}$${math}$${after}` };
    });
    return [...replacements]
        .sort((a, b) => b.at - a.at)
        .reduce(
            (result, item) =>
                `${result.slice(0, item.at)}${item.text}${result.slice(item.end)}`,
            text
        );
}

/** GH-389: замена букв со знаками с учётом формул: в формуле без $ */
function replaceCombiningMarksIn(
    text: string,
    marks: Set<string>,
    markdown: boolean
): string {
    const code = markdown ? text : latexCode(text);
    const isMath = rangeTest(mathRanges(code));
    const isText = rangeTest(textGroupRanges(code));
    return replaceCombiningMarks(
        text,
        code,
        marks,
        markdown,
        (at) => isMath(at, true) && !isText(at)
    );
}

/** Штрихи сразу за верхним индексом в формуле: 10^{-5}'' */
const PRIMES_AFTER_SUPERSCRIPT =
    /(\^\s*(?:\{[^{}]*\}|\\[A-Za-z]+|[^\s{}\\]))(\s*)(?=')/g;

function primesAfterSuperscript(code: string): number[] {
    const ranges = mathRanges(code);
    return Array.from(code.matchAll(PRIMES_AFTER_SUPERSCRIPT))
        .filter((match) =>
            ranges.some(([from, to]) => match.index >= from && match.index < to)
        )
        .map((match) => match.index + match[1].length);
}

/** Исправление: между степенью и штрихом встаёт {}: 10^{-5}{}'' */
export const separatePrimesFromSuperscript = (text: string): string =>
    insertAt(
        text,
        primesAfterSuperscript(latexCode(text)).map((at) => ({
            at,
            text: '{}',
        }))
    );

/** Тела lstlisting: там listings читает текст побайтово */
const LISTING_BODY =
    /\\begin\s*\{lstlisting\}(?:\[[^\]]*\])?([\s\S]*?)\\end\s*\{lstlisting\}/g;

/** Дефисы, кавычки и пробелы из скопированного текста и их замены из ASCII */
const LISTING_REPLACEMENTS: Record<string, string> = {
    '\u2010': '-',
    '\u2011': '-',
    '\u2012': '-',
    '\u2013': '-',
    '\u2014': '-',
    '\u2212': '-',
    '\u00A0': ' ',
    '\u2018': "'",
    '\u2019': "'",
    '\u201A': "'",
    '\u201C': '"',
    '\u201D': '"',
    '\u201E': '"',
    '\u2026': '...',
};

/**
 * Где в тексте сегмента тела листингов. Ищутся по коду без комментариев, а
 * само тело берётся из текста: в листинге % это текст программы, а не
 * комментарий LaTeX
 */
function listingBodies(text: string): { start: number; end: number }[] {
    return Array.from(latexCode(text).matchAll(LISTING_BODY), (listing) => {
        // тело начинается сразу за \begin{lstlisting} и его [параметрами]
        const head = LISTING_HEAD.exec(listing[0])?.[0].length ?? 0;
        const start = listing.index + head;
        return { start, end: start + listing[1].length };
    });
}

const LISTING_HEAD = /^\\begin\s*\{lstlisting\}(?:\[[^\]]*\])?/;

/** Кириллица в списке символов: одна запись на все буквы */
const CYRILLIC_SAMPLE = 'А–я';

/** Символы не из ASCII в листингах: смещение первого и сами символы */
function listingUnicode(
    sources: LatexSource[],
    texts: string[]
): { chars: string[]; segment: number; line: number } | null {
    const chars = new Set<string>();
    let place: { segment: number; line: number } | null = null;
    for (const [position, source] of sources.entries()) {
        const text = texts[position];
        for (const { start, end } of listingBodies(text)) {
            const body = text.slice(start, end);
            for (const found of body.matchAll(/[^\t\n\r\x20-\x7E]/gu)) {
                chars.add(CYRILLIC.test(found[0]) ? CYRILLIC_SAMPLE : found[0]);
                place ??= placeOf(source, start + found.index);
            }
        }
    }
    return place ? { chars: [...chars], ...place } : null;
}

/**
 * Кириллица для listings под pdfLaTeX: каждая буква командой T2A. Проверено
 * гостевой сборкой на проде 09.12.2026: {а}{{а}}1 зацикливается
 */
const CYRILLIC_LITERATE = (
    'а:a б:b в:v г:g д:d е:e ё:yo ж:zh з:z и:i й:ishrt к:k л:l м:m н:n о:o ' +
    'п:p р:r с:s т:t у:u ф:f х:h ц:c ч:ch ш:sh щ:shch ъ:hrdsn ы:ery ь:sftsn ' +
    'э:erev ю:yu я:ya'
)
    .split(' ')
    .map((pair) => {
        const [letter, name] = pair.split(':');
        return `{${letter}}{{\\cyr${name}}}1 {${letter.toUpperCase()}}{{\\CYR${name.toUpperCase()}}}1`;
    })
    .join(' ');

export const LISTINGS_CYRILLIC_LINE = `\\lstset{extendedchars=true,literate=${CYRILLIC_LITERATE}}`;

/** Исправление: в листингах особые дефисы и кавычки становятся обычными */
export function replaceListingCharacters(text: string): string {
    let result = text;
    for (const { start, end } of listingBodies(text).reverse()) {
        const body = result
            .slice(start, end)
            .replace(
                /[\u2010-\u2014\u2212\u00A0\u2018\u2019\u201A\u201C\u201D\u201E\u2026]/g,
                (char) => LISTING_REPLACEMENTS[char] ?? char
            );
        result = `${result.slice(0, start)}${body}${result.slice(end)}`;
    }
    return result;
}

/** Есть ли в листингах кириллица, а описания её для listings ещё нет */
export const needsListingsCyrillic = (segments: Segment[]): boolean => {
    const texts = segments
        .filter((segment) => segment.type === 'latex')
        .map((segment) => segment.text);
    return (
        !latexSources(segments).some((source) =>
            /\\cyra\b/.test(source.text)
        ) &&
        texts.some((text) =>
            listingBodies(text).some(({ start, end }) =>
                CYRILLIC.test(text.slice(start, end))
            )
        )
    );
};

/** «File `x.cls' not found» и «File `x.png' not found: using draft setting» */
/** Имя файла, которого нет: pdfLaTeX пишет «File `x' not found», XeLaTeX про картинку (GH-340) свою фразу */
const FILE_NOT_FOUND = [
    /File [`']([^`']+)' not found/,
    /Unable to load picture or PDF file '([^']+)'/,
    // GH-379: так TeX говорит о файле из \input без LaTeX-обёртки
    /I can't find file [`']([^`']+)'/,
];

const missingFileOf = (message: string): string | undefined =>
    FILE_NOT_FOUND.map((pattern) => pattern.exec(message)?.[1]).find(Boolean);

const withoutExtension = (path: string) => path.replace(/\.[^./]+$/, '');

/**
 * GH-340: файл проекта, который человек, видимо, и имел в виду: то же имя в
 * другом регистре или с другим расширением (fig.png вместо fig.jpg). Только
 * если такой ровно один, иначе выбирать за человека нельзя
 */
export function similarProjectFile(
    missing: string,
    files: readonly string[]
): string | undefined {
    const wanted = missing.replace(/^\.\//, '');
    if (files.includes(wanted)) {
        return undefined;
    }
    const lower = wanted.toLowerCase();
    const base = withoutExtension(wanted).toLowerCase();
    const candidates = files.filter(
        (file) =>
            file.toLowerCase() === lower ||
            withoutExtension(file).toLowerCase() === base
    );
    return candidates.length === 1 ? candidates[0] : undefined;
}

/**
 * GH-459: файл с тем же именем в другой папке проекта: картинки перенесли, а в
 * коде осталось одно имя. Если таких несколько, выбирать за человека нельзя
 */
export function sameNameElsewhere(
    missing: string,
    files: readonly string[]
): string | undefined {
    const name = missing.slice(missing.lastIndexOf('/') + 1);
    const found = files
        .map(withoutLeadingSlash)
        .filter((file) => file.slice(file.lastIndexOf('/') + 1) === name);
    return found.length === 1 ? found[0] : undefined;
}

/** Окружения таблиц: внутри них \hline и \midrule на своём месте */
const TABLE_ENVIRONMENT =
    /^(tabular\*?|tabularx|tabulary|longtable\*?|array|supertabular|xtabular|tblr|longtblr|NiceTabular|tabu)$/;

/** Тело таблиц в коде сегмента: от \begin до \end, включая описание колонок */
function tableRanges(code: string): [number, number][] {
    const ranges: [number, number][] = [];
    const open: { name: string; at: number }[] = [];
    for (const token of code.matchAll(ENVIRONMENT_TOKEN)) {
        const [, kind, raw] = token;
        const name = raw.trim();
        if (!TABLE_ENVIRONMENT.test(name)) {
            continue;
        }
        if (kind === 'begin') {
            open.push({ name, at: token.index });
            continue;
        }
        const at = open.map((entry) => entry.name).lastIndexOf(name);
        if (at < 0) {
            continue;
        }
        // вложенная таблица лежит внутри внешней, отдельно её не считаем
        if (at === 0) {
            ranges.push([open[0].at, token.index]);
        }
        open.length = at;
    }
    if (open.length > 0) {
        ranges.push([open[0].at, code.length]);
    }
    return ranges;
}

const inRanges = (ranges: [number, number][], at: number) =>
    ranges.some(([from, to]) => at >= from && at < to);

/** Линии таблицы: вне таблицы TeX отвечает «Misplaced \noalign» */
const TABLE_RULE =
    /\\(hline|midrule|toprule|bottomrule|specialrule|cline|cmidrule)\b/g;

/** GH-340: \hline или \specialrule стоит вне таблицы */
function ruleOutsideTable(sources: LatexSource[]) {
    for (const source of sources) {
        const tables = tableRanges(source.text);
        for (const rule of source.text.matchAll(TABLE_RULE)) {
            if (!inRanges(tables, rule.index)) {
                return placeOf(source, rule.index);
            }
        }
    }
    return null;
}

/**
 * \centering в ячейке колонки p{} подменяет \\, и строка таблицы не
 * заканчивается: «Misplaced \noalign» и «Extra alignment tab». После него
 * нужен \arraybackslash
 */
const ALIGNMENT_IN_CELL =
    /\\(centering|raggedright|raggedleft)\b(?!\s*\\arraybackslash)/g;

function alignmentInTables(code: string): number[] {
    const tables = tableRanges(code);
    return Array.from(code.matchAll(ALIGNMENT_IN_CELL))
        .filter((match) => inRanges(tables, match.index))
        .map((match) => match.index + match[0].length);
}

function centeringInTable(sources: LatexSource[]) {
    for (const source of sources) {
        const [first] = alignmentInTables(source.text);
        if (first !== undefined) {
            return placeOf(source, first);
        }
    }
    return null;
}

/**
 * GH-396: \arraybackslash описан в пакете array. Кнопка «Добавить
 * \arraybackslash» подключает его, если ни преамбула, ни шапка сервера его
 * не подключают сами или через tabularx и подобные
 */
export function needsArrayPackage(
    segments: Segment[],
    header: string | undefined
): boolean {
    const loads =
        /\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*\b(array|tabularx|tabulary|colortbl|makecell|tabu|nicematrix|tabularray)\b[^}]*\}|\\usepackage\s*\[[^\]]*\btable\b[^\]]*\]\s*\{\s*xcolor\s*\}/;
    if (latexSources(segments).some((source) => loads.test(source.text))) {
        return false;
    }
    return (
        hasOwnPreamble(segments) || header === undefined || !loads.test(header)
    );
}

/** Исправление: \arraybackslash после \centering и его соседей в таблицах */
export function addArraybackslash(text: string): string {
    const inserts = alignmentInTables(latexCode(text)).map((at) => ({
        at,
        text: '\\arraybackslash',
    }));
    return inserts.length ? insertAt(text, inserts) : text;
}

/**
 * GH-340: первая скобка, у которой нет пары: лишняя } или незакрытая {.
 * Чаще всего это строка многострочной команды, закомментированная через %:
 * комментарий уносит скобку с собой
 */
function unbalancedBrace(sources: LatexSource[]) {
    for (const source of sources) {
        const open: number[] = [];
        const code = source.text;
        for (let at = 0; at < code.length; at++) {
            if (code[at] === '\\') {
                at++;
                continue;
            }
            if (code[at] === '{') {
                open.push(at);
            } else if (code[at] === '}') {
                if (open.length === 0) {
                    return placeOf(source, at);
                }
                open.pop();
            }
        }
        if (open.length > 0) {
            return placeOf(source, open[open.length - 1]);
        }
    }
    return null;
}

/** GH-340: окружения, которые описывает пакет. Без пакета TeX пишет «Environment X undefined» */
const ENVIRONMENT_PACKAGES: Record<string, string> = {
    subfigure: 'subcaption',
    subtable: 'subcaption',
    wrapfigure: 'wrapfig',
    wraptable: 'wrapfig',
    tabularx: 'tabularx',
    longtable: 'longtable',
    multicols: 'multicol',
    lstlisting: 'listings',
    align: 'amsmath',
    'align*': 'amsmath',
    gather: 'amsmath',
    'gather*': 'amsmath',
    multline: 'amsmath',
    'multline*': 'amsmath',
    flalign: 'amsmath',
    'flalign*': 'amsmath',
    alignat: 'amsmath',
    'alignat*': 'amsmath',
    axis: 'pgfplots',
};

/** Параметр H у плавающих картинок и таблиц описывает пакет float */
const FLOAT_H = /\\begin\s*\{(figure|table)\*?\}\s*\[[^\]]*H[^\]]*\]/;

/** GH-349: в label= после \ русская буква, а не команда: \а) вместо \asbuk*) */
const CYRILLIC_LABEL = /label\s*=\s*\{?\s*\\([А-Яа-яЁё])(?![А-Яа-яЁёA-Za-z])/g;

/** Исправление: \а в label= становится \asbuk*, \А становится \Asbuk* */
export function replaceCyrillicLabels(text: string): string {
    const code = latexCode(text);
    const inserts = Array.from(code.matchAll(CYRILLIC_LABEL), (match) => {
        const letter = match[1];
        const end = match.index + match[0].length;
        return {
            at: end - letter.length - 1,
            end,
            text: letter === letter.toUpperCase() ? '\\Asbuk*' : '\\asbuk*',
        };
    });
    return [...inserts]
        .sort((a, b) => b.at - a.at)
        .reduce(
            (result, insert) =>
                `${result.slice(0, insert.at)}${insert.text}${result.slice(insert.end)}`,
            text
        );
}

/** Есть ли уже в коде \AddEnumerateCounter для \asbuk */
export const asbukCounterDefined = (segments: Segment[]): boolean =>
    latexSources(segments).some((source) => ASBUK_DEFINED.test(source.text));

/** Окружения, на которые чаще всего опечатываются */
const KNOWN_ENVIRONMENTS = (
    'itemize enumerate description figure table tabular tabularx longtable ' +
    'center flushleft flushright equation align gather multline split cases ' +
    'matrix pmatrix bmatrix vmatrix array verbatim quote quotation abstract ' +
    'minipage lstlisting tikzpicture axis thebibliography theorem lemma proof ' +
    'definition remark example frame columns column block subfigure wrapfigure'
).split(' ');

function editDistance(a: string, b: string): number {
    let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i++) {
        const current = [i];
        for (let j = 1; j <= b.length; j++) {
            current[j] = Math.min(
                previous[j] + 1,
                current[j - 1] + 1,
                previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
            );
        }
        previous = current;
    }
    return previous[b.length];
}

/** Известное окружение, на которое похоже неизвестное, или undefined */
export function nearestEnvironment(name: string): string | undefined {
    const bare = name.replace(/\*$/, '');
    // имя верное, а пакет с окружением не подключён (align без amsmath): менять нечего
    if (KNOWN_ENVIRONMENTS.includes(bare)) {
        return undefined;
    }
    // numerize от enumerate отличается на три правки: порог чуть меньше половины имени
    const limit = Math.max(1, Math.floor(bare.length * 0.4));
    let best: { name: string; distance: number } | undefined;
    for (const known of KNOWN_ENVIRONMENTS) {
        const distance = editDistance(bare, known);
        if (distance <= limit && (!best || distance < best.distance)) {
            best = { name: known, distance };
        }
    }
    return best ? `${best.name}${name.endsWith('*') ? '*' : ''}` : undefined;
}

/** Исправление: неизвестное окружение переименовывается в известное */
export function renameEnvironment(text: string, from: string, to: string) {
    const pattern = new RegExp(
        String.raw`(\\(?:begin|end)\s*\{)\s*${escapeRegExp(from)}\s*\}`,
        'g'
    );
    const code = latexCode(text);
    const inserts = Array.from(code.matchAll(pattern), (match) => ({
        at: match.index,
        end: match.index + match[0].length,
        text: `${match[1]}${to}}`,
    }));
    return [...inserts]
        .sort((a, b) => b.at - a.at)
        .reduce(
            (result, insert) =>
                `${result.slice(0, insert.at)}${insert.text}${result.slice(insert.end)}`,
            text
        );
}

/** fontspec подключён сам или через polyglossia, или шрифт задан явно */
const FONTSPEC_USED =
    /\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*\b(fontspec|polyglossia|unicode-math|fontsetup)\b[^}]*\}|\\set(main|sans|mono)font\b/;

/** XeLaTeX: «Missing character: There is no я ("44F) in font …» и ошибка polyglossia */
const MISSING_CYRILLIC_GLYPH =
    /Missing character: There is no [А-Яа-яЁё].*? in font \[?([^\]\s:.]+)/;
const POLYGLOSSIA_FONT = /The current main (roman|sans[\w -]*|monospace)/;

/** Семейства шрифтов без кириллицы по ошибкам XeLaTeX */
function fontsWithoutCyrillic(messages: string[]): FontFamily[] {
    const families = new Set<FontFamily>();
    for (const message of messages) {
        const font =
            POLYGLOSSIA_FONT.exec(message)?.[1] ??
            MISSING_CYRILLIC_GLYPH.exec(message)?.[1];
        if (!font) {
            continue;
        }
        families.add(
            /mono|tt/.test(font)
                ? 'mono'
                : /sans|ss/.test(font)
                  ? 'sans'
                  : 'main'
        );
    }
    return (['main', 'sans', 'mono'] as const).filter((family) =>
        families.has(family)
    );
}

/** Шрифты с кириллицей те же, что в шапке XeLaTeX карточки «LaTeX заголовок» */
const CYRILLIC_FONTS: Record<FontFamily, { command: string; font: string }> = {
    main: { command: 'setmainfont', font: 'CMU Serif' },
    sans: { command: 'setsansfont', font: 'CMU Sans Serif' },
    mono: { command: 'setmonofont', font: 'CMU Typewriter Text' },
};

/** Исправление: заданный шрифт семейства меняется на шрифт с кириллицей */
export function replaceFontCommands(text: string, fonts: FontFamily[]): string {
    let result = text;
    for (const family of fonts) {
        const { command, font } = CYRILLIC_FONTS[family];
        result = result.replace(
            new RegExp(
                String.raw`\\${command}\s*(\[[^\]]*\])?\s*\{[^}]*\}`,
                'g'
            ),
            `\\${command}{${font}}`
        );
    }
    return result;
}

/** Строки для шрифтов, которые ещё нигде не заданы, и fontspec, если его нет */
export function fontLines(segments: Segment[], fonts: FontFamily[]): string {
    const sources = latexSources(segments);
    const fontspec = sources.some((source) => FONTSPEC_USED.test(source.text))
        ? []
        : ['\\usepackage{fontspec}'];
    return fontspec
        .concat(
            fonts
                .filter(
                    (family) =>
                        !sources.some((source) =>
                            new RegExp(
                                String.raw`\\${CYRILLIC_FONTS[family].command}\b`
                            ).test(source.text)
                        )
                )
                .map(
                    (family) =>
                        `\\${CYRILLIC_FONTS[family].command}{${CYRILLIC_FONTS[family].font}}`
                )
        )
        .join('\n');
}

/**
 * Шрифты с кириллицей при переходе на XeLaTeX. Своя преамбула с fontspec, но
 * без \setmainfont берёт шрифт по умолчанию без кириллицы, и сборка сразу
 * давала бы вторую подсказку, о шрифтах. Ставятся те же CMU, что в шапке
 * сервера для XeLaTeX. null, если ставить нечего, в том числе без своей
 * преамбулы: тогда шрифты задаёт шапка сервера
 */
export function cyrillicFontsForXelatex(
    segments: Segment[]
): { index: number; text: string } | null {
    const sources = latexSources(segments);
    if (
        !sources.some((source) => CYRILLIC.test(source.text)) ||
        !sources.some((source) => FONTSPEC_USED.test(source.text)) ||
        sources.some((source) => /\\setmainfont\b/.test(source.text))
    ) {
        return null;
    }
    const lines = fontLines(segments, ['main', 'sans', 'mono']);
    return lines ? insertBeforeBeginDocument(segments, lines) : null;
}

/** Преамбула для pdfLaTeX: кириллица через T2A или inputenc */
const PDFLATEX_ENCODING =
    /\\usepackage\s*\[[^\]]*\bT2A\b[^\]]*\]\s*\{fontenc\}|\\usepackage\s*(\[[^\]]*\])?\s*\{inputenc\}/;
/** fontspec подключён явно или шрифт задан командой fontspec */
const OWN_FONTSPEC =
    /\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*\bfontspec\b[^}]*\}|\\set(main|sans|mono)font\b|\\newfontfamily\b/;
const POLYGLOSSIA =
    /\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*\bpolyglossia\b[^}]*\}/;

/**
 * GH-313: документ написан для pdfLaTeX (T2A, inputenc), а fontspec тянет
 * только polyglossia. Переключать на XeLaTeX тут нельзя: там пропадёт
 * кириллица, нужно вместо polyglossia подключить babel
 */
export const pdflatexDocumentWithPolyglossia = (segments: Segment[]) => {
    const sources = latexSources(segments);
    const uses = (pattern: RegExp) =>
        sources.some((source) => pattern.test(source.text));
    return uses(POLYGLOSSIA) && uses(PDFLATEX_ENCODING) && !uses(OWN_FONTSPEC);
};

/** Строки polyglossia: подключение и выбор языков */
const POLYGLOSSIA_LINE =
    /^\s*\\(usepackage\s*(\[[^\]]*\])?\s*\{\s*polyglossia\s*\}|set(default|main|other)languages?\b).*$/;

/** Исправление: строки polyglossia уходят, babel ставит кнопка отдельно */
export const removePolyglossia = (text: string): string => {
    const code = latexCode(text).split('\n');
    const kept = text
        .split('\n')
        .filter((_, index) => !POLYGLOSSIA_LINE.test(code[index]));
    return kept.join('\n');
};

export const BABEL_LINE = '\\usepackage[english,russian]{babel}';

/** Нужен ли babel после того, как polyglossia убрана */
export const needsBabel = (segments: Segment[]): boolean =>
    !latexSources(segments).some((source) =>
        /\\usepackage\s*(\[[^\]]*\])?\s*\{babel\}/.test(source.text)
    );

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

/* ------------------------------------------------------------------ */
/* GH-424, GH-408: преамбула: пустые строки, нет класса, текст в ней   */
/* ------------------------------------------------------------------ */

const MISSING_BEGIN_DOCUMENT = /Missing \\begin\{document\}/;
const BEGIN_DOCUMENT = /\\begin\s*\{document\}/;
const DOCUMENT_CLASS = /\\document(?:class|style)(?![A-Za-z@])/;

/** Команды, которые разбирают свои ключи пакетом keyval: \par в них ошибка */
const SETUP_COMMAND =
    /\\(geometry|newgeometry|hypersetup|lstset|captionsetup)\s*\{/g;

/** GH-424: пустые строки в \geometry{…}; строка из одного комментария TeX не мешает */
function blankLinesInSetup(
    code: string,
    raw: string
): { command: string; at: number; end: number }[] {
    return Array.from(code.matchAll(SETUP_COMMAND)).flatMap((match) => {
        const open = match.index + match[0].length - 1;
        const close = groupEnd(code, open);
        return close < 0
            ? []
            : Array.from(
                  code.slice(open + 1, close).matchAll(BLANK_LINE),
                  (blank) => ({
                      command: `\\${match[1]}`,
                      at: open + 1 + blank.index,
                      end: open + 1 + blank.index + blank[0].length,
                  })
              ).filter(({ at, end }) => raw.slice(at, end).trim() === '');
    });
}

function blankLineInSetup(sources: LatexSource[]): LatexHint | null {
    for (const source of sources) {
        const [first] = blankLinesInSetup(source.text, source.raw);
        if (first) {
            return {
                kind: 'blank_line_in_setup',
                fix: 'remove_blank_lines_in_setup',
                command: first.command,
                ...placeOf(source, first.at + 1),
            };
        }
    }
    return null;
}

/** Исправление GH-424: пустые строки внутри \geometry{…} убираются */
export const removeBlankLinesInSetup = (text: string): string =>
    withoutRanges(text, blankLinesInSetup(latexCode(text), text));

/**
 * GH-424: преамбула своя, а \documentclass в ней нет. Подключить её мог и файл
 * через \input, поэтому верим ошибке: класс не загружен
 */
const documentclassMissing = (
    sources: LatexSource[],
    messages: string[]
): boolean =>
    has(
        messages,
        /\\usepackage before \\documentclass|font size command \\normalsize is not defined/
    ) &&
    sources.some((source) => BEGIN_DOCUMENT.test(source.text)) &&
    !sources.some((source) => DOCUMENT_CLASS.test(source.text));

/** Исправление GH-424: \documentclass в начало, такой же, как в шапке сервера */
export function addDocumentclass(
    segments: Segment[],
    header: string
): { index: number; text: string } | null {
    const index = segments.findIndex((segment) => segment.type === 'latex');
    if (index < 0) {
        return null;
    }
    const line =
        /\\documentclass\s*(?:\[[^\]]*\])?\s*\{[^}]*\}/.exec(header)?.[0] ??
        '\\documentclass{article}';
    return { index, text: `${line}\n${segments[index].text}` };
}

/** Где кончаются аргументы команды: [параметры] и {группы} сразу за ней */
function argumentsEnd(code: string, from: number): number {
    let at = from;
    for (;;) {
        const gap = /^[ \t]*(?:\n[ \t]*)?/.exec(code.slice(at))?.[0] ?? '';
        const open = at + gap.length;
        const close =
            code[open] === '{'
                ? groupEnd(code, open)
                : code[open] === '['
                  ? code.indexOf(']', open)
                  : -1;
        if (close < 0) {
            return at;
        }
        at = close + 1;
    }
}

/**
 * GH-408: неизвестная команда преамбулы, в аргументах которой TeX и нашёл
 * «текст до \begin{document}»: \issuenum{1} без класса, где она описана
 */
function unknownCommandBefore(
    sources: LatexSource[],
    errors: CompileErrorResult[],
    place: CodePlace
): (CodePlace & { command: string }) | null {
    const source = sources.find(({ index }) => index + 1 === place.segment);
    if (!source) {
        return null;
    }
    for (const command of undefinedCommands(latexMessages(errors))) {
        const use = new RegExp(
            String.raw`\\${escapeRegExp(command)}(?![A-Za-z@])`,
            'g'
        );
        for (const match of source.text.matchAll(use)) {
            const end = argumentsEnd(
                source.text,
                match.index + match[0].length
            );
            if (
                lineAt(source, match.index) <= place.line &&
                lineAt(source, end) >= place.line
            ) {
                return {
                    command: `\\${command}`,
                    ...placeOf(source, match.index),
                };
            }
        }
    }
    return null;
}

/**
 * Строка текста документа, а не настройка преамбулы: обычный текст или команда,
 * которая что-то печатает. Незнакомую команду считаем настройкой: переносить её
 * вниз нельзя
 */
const BODY_LINE =
    /^(?:[^\\{}[\]%&#]|\\(?:begin|end|(?:sub)*section|chapter|part|(?:sub)?paragraph|text[a-z]+|emph|underline|includegraphics|caption|label|ref|cite|maketitle|tableofcontents|noindent|indent|par|centering|item|footnote|newpage|clearpage|(?:small|med|big)skip|[vh]space|hfill|today|LaTeX|TeX)(?![A-Za-z@])|\\[[($%&_#])/;

interface HeaderText {
    index: number;
    from: number;
    to: number;
}

/**
 * GH-408: текст в карточке заголовка, то есть в сегменте, который кончается на
 * \begin{document}: строки подряд от места ошибки до следующей настройки. null,
 * если карточка не заголовок или кусок не отделить: скобки или окружения в нём
 * не сходятся
 */
function headerTextBlock(
    sources: LatexSource[],
    place: CodePlace
): HeaderText | null {
    const source = sources.find(({ index }) => index + 1 === place.segment);
    const begin = source && BEGIN_DOCUMENT.exec(source.text);
    if (
        !source ||
        !begin ||
        source.text.slice(begin.index + begin[0].length).trim()
    ) {
        return null;
    }
    const from = source.lineStarts[place.line - 1] ?? source.text.length;
    let to = from;
    for (const start of source.lineStarts.slice(place.line - 1)) {
        const next = source.text.indexOf('\n', start);
        const end = next < 0 ? source.text.length : next + 1;
        const line = source.text.slice(start, end).trim();
        if (end > begin.index || (line && !BODY_LINE.test(line))) {
            break;
        }
        if (line) {
            to = end;
        }
    }
    const block = source.text.slice(from, to);
    const count = (kind: string) =>
        Array.from(block.matchAll(ENVIRONMENT_TOKEN)).filter(
            (token) => token[1] === kind
        ).length;
    return to > from &&
        openBraces(block) === 0 &&
        count('begin') === count('end')
        ? { index: source.index, from, to }
        : null;
}

/** Исправление GH-408: заголовок без текста и сам текст, которому место ниже */
export function takeHeaderText(
    segments: Segment[],
    place: CodePlace
): { index: number; header: string; text: string } | null {
    const block = headerTextBlock(latexSources(segments), place);
    if (!block) {
        return null;
    }
    const { text } = segments[block.index];
    return {
        index: block.index,
        header: text.slice(0, block.from) + text.slice(block.to),
        text: text.slice(block.from, block.to).trim(),
    };
}

/**
 * GH-408: \documentclass стоит ниже текста: сегмент с преамбулой сдвинули вниз
 * или документ вставили под картинкой. Верим месту ошибки: она выше класса
 */
function preambleBelowText(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint | null {
    const [text] = errorPlaces(errors, MISSING_BEGIN_DOCUMENT);
    const own = firstMatch(sources, DOCUMENT_CLASS);
    if (
        !text ||
        !own ||
        text.segment > own.segment ||
        (text.segment === own.segment && text.line >= own.line)
    ) {
        return null;
    }
    const source = sources.find(({ index }) => index + 1 === own.segment);
    return {
        kind: 'preamble_below_text',
        ...(source && cutPreamble(source.raw)
            ? { fix: 'move_preamble_up' as const }
            : {}),
        ...own,
    };
}

/**
 * Исправление GH-408: преамбула до \begin{document} отдельно, остальное на
 * месте. Целиком сегмент наверх не едет: в нём бывает и \end{document}, тогда
 * всё, что стояло выше, оказалось бы после конца документа и пропало из PDF
 */
export function cutPreamble(
    text: string
): { preamble: string; rest: string } | null {
    const code = latexCode(text);
    const start = DOCUMENT_CLASS.exec(code);
    const begin = start && BEGIN_DOCUMENT.exec(code.slice(start.index));
    if (!start || !begin) {
        return null;
    }
    const lineStart = code.lastIndexOf('\n', start.index) + 1;
    const from = !code.slice(0, start.index).trim()
        ? 0
        : code.slice(lineStart, start.index).trim()
          ? start.index
          : lineStart;
    const to = start.index + begin.index + begin[0].length;
    return {
        preamble: text.slice(from, to),
        rest: `${text.slice(0, from)}${text.slice(to)}`.replace(
            /^\s*\n|\s+$/g,
            ''
        ),
    };
}

/* ------------------------------------------------------------------ */
/* GH-408: \\ в начале абзаца                                         */
/* ------------------------------------------------------------------ */

const NO_LINE_TO_END = /There's no line here to end/;
const LINE_BREAK = /\\\\\*?(?:[ \t]*\[([^\]\n]*)\])?|\\newline(?![A-Za-z@])/g;

/** Команды, которые сами ничего не печатают: абзац с них не начинается */
const SILENT_COMMAND = new RegExp(
    `(?:${[
        String.raw`\\(?:label|vspace\*?|index|pagestyle|thispagestyle)\s*\{[^{}]*\}`,
        String.raw`\\(?:(?:small|med|big)skip|centering|raggedright|raggedleft)`,
        LINE_BREAK.source,
    ].join('|')})\\s*$`
);

/** Начало окружения, пункт, заголовок: сразу после них абзаца ещё нет */
const PARAGRAPH_START = new RegExp(
    `(?:${[
        String.raw`\\(?:begin|end)\s*\{(?!(?:equation|align|gather|multline|flalign|alignat|eqnarray|displaymath|math)\*?\})[^{}]*\}(?:\s*(?:\[[^\]]*\]|\{[^{}]*\}))*`,
        String.raw`\\item\s*(?:\[[^\]]*\])?`,
        String.raw`\\(?:(?:sub)*section|chapter|part|(?:sub)?paragraph)\*?\s*(?:\[[^\]]*\])?\s*\{[^{}]*\}`,
        String.raw`\\(?:maketitle|tableofcontents|newpage|clearpage|pagebreak|par)`,
    ].join('|')})$`
);

/** Ближе этого к \\ и стоит начало абзаца: весь документ не перечитываем */
const PARAGRAPH_LOOKBACK = 400;

/** Начался ли к этому месту абзац. Строка из одного комментария его не кончает */
function beforeParagraph(source: LatexSource, at: number): boolean {
    const from = Math.max(0, at - PARAGRAPH_LOOKBACK);
    let before = source.text.slice(from, at).trimEnd();
    for (
        let silent = SILENT_COMMAND.exec(before);
        silent;
        silent = SILENT_COMMAND.exec(before)
    ) {
        before = before.slice(0, silent.index).trimEnd();
    }
    return (
        before === '' ||
        /\n[ \t]*\n/.test(source.raw.slice(from + before.length, at)) ||
        PARAGRAPH_START.test(before)
    );
}

/**
 * \\ в начале абзаца на строке ошибки или чуть выше: за \\ TeX ищет * и [ и
 * говорит об ошибке уже на следующей строке. \\ в таблицах и формулах не в счёт
 */
function breaksWithoutLine(
    source: LatexSource,
    lines: readonly number[]
): { at: number; end: number; command: string }[] {
    const skipped = rangeTest([
        ...tableRanges(source.text),
        ...mathRanges(source.text),
    ]);
    return Array.from(source.text.matchAll(LINE_BREAK)).flatMap((match) => {
        const at = match.index;
        const line = lineAt(source, at);
        if (
            skipped(at) ||
            !lines.some((error) => line <= error && line >= error - 2) ||
            !beforeParagraph(source, at)
        ) {
            return [];
        }
        // скобка без длины это текст, а не отступ: его не трогаем
        const skip = match[1] === undefined || DIMENSION.test(match[1]);
        const length = skip
            ? match[0].length
            : match[0].length - `[${match[1]}]`.length;
        return [
            {
                at,
                end: at + length,
                command: match[0].startsWith('\\\\') ? '\\\\' : '\\newline',
            },
        ];
    });
}

function lineBreakWithoutLine(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint | null {
    if (!has(latexMessages(errors), NO_LINE_TO_END)) {
        return null;
    }
    const places = errorPlaces(errors, NO_LINE_TO_END);
    const found = sources.flatMap((source) =>
        breaksWithoutLine(
            source,
            places
                .filter(({ segment }) => segment === source.index + 1)
                .map(({ line }) => line)
        ).map(({ at, command }) => ({ command, ...placeOf(source, at) }))
    );
    const [first] = found;
    return first
        ? {
              kind: 'line_break_without_line',
              fix: 'remove_line_break',
              ...first,
              lines: found.map(({ segment, line }) => ({ segment, line })),
          }
        : {
              kind: 'line_break_without_line',
              command: '\\\\',
              ...(places[0] ?? {}),
          };
}

/** Исправление GH-408: \\ в начале абзаца на этих строках убирается, пустая строка от него тоже */
export function removeLineBreaks(
    text: string,
    lines: readonly number[]
): string {
    const source = sourceOf(0, text);
    return withoutRanges(
        text,
        breaksWithoutLine(source, lines)
            .filter(({ at }) => lines.includes(lineAt(source, at)))
            .map(({ at, end }) => {
                const start = text.lastIndexOf('\n', at - 1) + 1;
                const next = text.indexOf('\n', end);
                const alone =
                    next >= 0 &&
                    !text.slice(start, at).trim() &&
                    !text.slice(end, next).trim();
                return alone ? { at: start, end: next + 1 } : { at, end };
            })
    );
}

/* ------------------------------------------------------------------ */
/* GH-384: библиотека TikZ не подключена                              */
/* ------------------------------------------------------------------ */

/** «You need to say \usetikzlibrary{calc} for coordinate calculation» */
const TIKZ_LIBRARY_NEEDED = /You need to say \\usetikzlibrary\{([^}]+)\}/;
const USETIKZLIBRARY = /\\usetikzlibrary\s*\{([^}]*)\}/g;

/** Библиотеки TikZ, которых просит сборка и которых нет в \usetikzlibrary */
function missingTikzLibraries(
    sources: LatexSource[],
    messages: string[]
): string[] {
    const loaded = new Set(
        sources.flatMap((source) =>
            Array.from(source.text.matchAll(USETIKZLIBRARY), (match) =>
                match[1].split(',').map((name) => name.trim())
            ).flat()
        )
    );
    const wanted = messages.flatMap((message) =>
        (TIKZ_LIBRARY_NEEDED.exec(message)?.[1] ?? '')
            .split(',')
            .map((name) => name.trim())
            .filter(Boolean)
    );
    return [...new Set(wanted)].filter((name) => !loaded.has(name));
}

/**
 * Исправление GH-384: библиотека дописывается в первый \usetikzlibrary
 * текста. null, если его в тексте нет
 */
export function addTikzLibrary(text: string, library: string): string | null {
    const found = new RegExp(USETIKZLIBRARY.source).exec(latexCode(text));
    if (!found) {
        return null;
    }
    const names = found[1]
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean);
    if (names.includes(library)) {
        return text;
    }
    const line = `\\usetikzlibrary{${[...names, library].join(',')}}`;
    return `${text.slice(0, found.index)}${line}${text.slice(found.index + found[0].length)}`;
}

/** Строка библиотеки, если \usetikzlibrary в документе ещё нет */
export const tikzLibraryLine = (library: string): string =>
    `\\usetikzlibrary{${library}}`;

/* ------------------------------------------------------------------ */
/* GH-387: #1 в макросе без числа аргументов                          */
/* ------------------------------------------------------------------ */

const ILLEGAL_PARAMETER =
    /Illegal parameter number in definition of \\([A-Za-z@]+)/;

/** \newcommand{\X}{…} без [n]: смещение конца имени и тело */
function definitionWithoutArguments(
    code: string,
    command: string
): { at: number; nameEnd: number; body: string } | null {
    const head = new RegExp(
        String.raw`\\(?:re)?newcommand\s*\*?\s*(?:\{\s*\\${command}\s*\}|\\${command}(?![A-Za-z@]))`,
        'g'
    );
    for (const match of code.matchAll(head)) {
        const nameEnd = match.index + match[0].length;
        const rest = /^\s*/.exec(code.slice(nameEnd))?.[0].length ?? 0;
        const open = nameEnd + rest;
        // с [n] макрос уже объявлен с аргументами
        if (code[open] !== '{') {
            continue;
        }
        const close = groupEnd(code, open);
        if (close < 0) {
            continue;
        }
        return { at: match.index, nameEnd, body: code.slice(open + 1, close) };
    }
    return null;
}

/** Наибольший #n в теле, кроме ## вложенных определений */
function largestParameter(body: string): number {
    let largest = 0;
    for (const match of body.matchAll(/(#+)([1-9])/g)) {
        if (match[1].length === 1) {
            largest = Math.max(largest, Number(match[2]));
        }
    }
    return largest;
}

function parameterWithoutArguments(
    sources: LatexSource[],
    messages: string[]
): LatexHint | null {
    const commands = [
        ...new Set(
            messages.flatMap((message) => {
                const command = ILLEGAL_PARAMETER.exec(message)?.[1];
                return command ? [command] : [];
            })
        ),
    ];
    for (const command of commands) {
        for (const source of sources) {
            const found = definitionWithoutArguments(source.text, command);
            const count = found ? largestParameter(found.body) : 0;
            if (found && count > 0) {
                return {
                    kind: 'macro_parameter_without_arguments',
                    fix: 'add_macro_arguments',
                    command: `\\${command}`,
                    commands: [command],
                    count,
                    ...placeOf(source, found.at),
                };
            }
        }
    }
    return null;
}

/** Исправление GH-387: после имени макроса встаёт [n] по наибольшему #n в теле */
export function addMacroArguments(text: string, command: string): string {
    const found = definitionWithoutArguments(latexCode(text), command);
    const count = found ? largestParameter(found.body) : 0;
    if (!found || count === 0) {
        return text;
    }
    return insertAt(text, [{ at: found.nameEnd, text: `[${count}]` }]);
}

/* ------------------------------------------------------------------ */
/* GH-387: \circle и пропущенная ; в TikZ                             */
/* ------------------------------------------------------------------ */

const TIKZ_PICTURE =
    /\\begin\s*\{tikzpicture\}([\s\S]*?)(\\end\s*\{tikzpicture\})/g;

/** \circle (0,0) в рисунке TikZ: так окружность не рисуют */
function circleCommandInTikz(sources: LatexSource[]) {
    for (const source of sources) {
        for (const picture of source.text.matchAll(TIKZ_PICTURE)) {
            const bodyStart = picture.index + picture[0].indexOf(picture[1]);
            const circle = /\\circle\*?\s*[([]/.exec(picture[1]);
            if (circle) {
                return placeOf(source, bodyStart + circle.index);
            }
        }
    }
    return null;
}

const TIKZ_PATH_COMMAND =
    /\\(draw|fill|filldraw|path|node|coordinate|shade|shadedraw|clip|pattern|pic|matrix|graph)(?![A-Za-z@])/g;

/**
 * Первая команда пути в рисунке, которая не кончается ;: TikZ дочитывает
 * её до \end{tikzpicture} или до следующей команды. Скобки считаются, ;
 * в подписи узла {a;b} путь не кончает
 */
function unterminatedTikzPath(
    sources: LatexSource[]
): { command: string; segment: number; line: number } | null {
    for (const source of sources) {
        for (const picture of source.text.matchAll(TIKZ_PICTURE)) {
            const body = picture[1];
            const bodyStart = picture.index + picture[0].indexOf(body);
            const commands = Array.from(body.matchAll(TIKZ_PATH_COMMAND));
            for (const [index, command] of commands.entries()) {
                const from = command.index + command[0].length;
                const next = commands[index + 1]?.index ?? body.length;
                let depth = 0;
                let terminated = false;
                for (let at = from; at < body.length; at++) {
                    const char = body[at];
                    if (char === '\\') {
                        at++;
                        continue;
                    }
                    if ('([{'.includes(char)) {
                        depth++;
                    } else if (')]}'.includes(char)) {
                        depth--;
                    } else if (char === ';' && depth <= 0) {
                        terminated = true;
                        break;
                    }
                    // следующая команда пути не внутри скобок: прежняя кончилась без ;
                    if (at >= next && depth <= 0) {
                        break;
                    }
                }
                if (!terminated) {
                    return {
                        command: `\\${command[1]}`,
                        ...placeOf(source, bodyStart + command.index),
                    };
                }
            }
        }
    }
    return null;
}

/* ------------------------------------------------------------------ */
/* GH-387, GH-396: неизвестная команда: опечатка или пакет            */
/* ------------------------------------------------------------------ */

/** «Undefined control sequence: \aplha»: с декабря 2026 сервер называет команду */
const UNDEFINED_COMMAND = /Undefined control sequence:?\s*\\([A-Za-z@]+)/;

const undefinedCommands = (messages: string[]): string[] => [
    ...new Set(
        messages.flatMap((message) => {
            const command = UNDEFINED_COMMAND.exec(message)?.[1];
            return command ? [command] : [];
        })
    ),
];

/**
 * GH-396: команды из пакетов, которые часто забывают подключить. Сервер
 * называет неизвестную команду, и по ней видно, какой пакет нужен
 */
const COMMAND_PACKAGES: Record<string, string> = {
    arraybackslash: 'array',
    multirow: 'multirow',
    multicolumn: 'array',
    toprule: 'booktabs',
    midrule: 'booktabs',
    bottomrule: 'booktabs',
    cmidrule: 'booktabs',
    includegraphics: 'graphicx',
    mathbb: 'amssymb',
    mathfrak: 'amssymb',
    varnothing: 'amssymb',
    leqslant: 'amssymb',
    geqslant: 'amssymb',
    therefore: 'amssymb',
    because: 'amssymb',
    text: 'amsmath',
    dfrac: 'amsmath',
    tfrac: 'amsmath',
    cfrac: 'amsmath',
    eqref: 'amsmath',
    operatorname: 'amsmath',
    boldsymbol: 'amsmath',
    xrightarrow: 'amsmath',
    xleftarrow: 'amsmath',
    overset: 'amsmath',
    underset: 'amsmath',
    textcolor: 'xcolor',
    colorbox: 'xcolor',
    href: 'hyperref',
    url: 'hyperref',
    SI: 'siunitx',
    si: 'siunitx',
    num: 'siunitx',
    qty: 'siunitx',
    unit: 'siunitx',
    ce: 'mhchem',
    cancel: 'cancel',
    sout: 'ulem',
    lipsum: 'lipsum',
    makecell: 'makecell',
    mathscr: 'mathrsfs',
};

/** Классы, которые сами подключают пакеты: у них совет про пакет был бы ложным */
const PACKAGE_RICH_CLASS =
    /\\documentclass\s*(?:\[[^\]]*\])?\s*\{\s*(?:beamer|memoir|amsart|amsbook|amsproc)\s*\}/;

/** multicolumn есть и без array: его ошибка не от пакета */
const COMMANDS_IN_LATEX_CORE = new Set(['multicolumn']);

function commandPackageMissing(
    sources: LatexSource[],
    commands: string[],
    header: string | undefined,
    ownPreamble: boolean
): LatexHint | null {
    if (sources.some((source) => PACKAGE_RICH_CLASS.test(source.text))) {
        return null;
    }
    for (const command of commands) {
        const name = COMMAND_PACKAGES[command];
        if (!name || COMMANDS_IN_LATEX_CORE.has(command)) {
            continue;
        }
        const inHeader =
            !ownPreamble &&
            header !== undefined &&
            new RegExp(
                String.raw`\\usepackage\s*(\[[^\]]*\])?\s*\{[^}]*\b${name}\b[^}]*\}`
            ).test(header);
        if (usesPackage(sources, name) || inHeader) {
            continue;
        }
        return {
            kind: 'command_package_missing',
            fix: 'add_package',
            command: `\\${command}`,
            package: name,
            ...(firstMatch(
                sources,
                new RegExp(String.raw`\\${command}(?![A-Za-z@])`)
            ) ?? {}),
        };
    }
    return null;
}

/**
 * Известные команды для поиска опечаток, частые первыми: из двух похожих
 * предлагается первая. Сюда входят и команды из COMMAND_PACKAGES: их
 * неизвестность значит, что нет пакета, а не опечатку
 */
const KNOWN_COMMANDS = (
    'begin end section subsection subsubsection paragraph chapter part ' +
    'textbf textit emph underline texttt textsc textrm textsf textup textnormal ' +
    'item label ref eqref pageref cite caption centering includegraphics ' +
    'documentclass usepackage title author date maketitle tableofcontents ' +
    'newpage clearpage pagebreak linebreak newline hline cline vspace hspace ' +
    'vfill hfill noindent indent footnote footnotesize small large Large LARGE ' +
    'huge Huge normalsize tiny scriptsize bfseries itshape mdseries upshape ' +
    'frac dfrac tfrac sqrt sum prod int iint oint lim limits infty partial ' +
    'nabla cdot cdots ldots dots vdots ddots times div pm mp leq geq neq approx ' +
    'equiv sim simeq propto ' +
    'alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota ' +
    'kappa lambda mu nu xi pi varpi rho varrho sigma varsigma tau upsilon phi ' +
    'varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi ' +
    'Omega circ degree angle perp parallel ' +
    'rightarrow leftarrow Rightarrow Leftarrow leftrightarrow Leftrightarrow ' +
    'longrightarrow longleftarrow mapsto uparrow downarrow ' +
    'in notin subset subseteq supset supseteq cup cap setminus emptyset forall ' +
    'exists neg land lor wedge vee ' +
    'mathbb mathcal mathrm mathbf mathit mathsf mathtt mathfrak boldsymbol ' +
    'vec hat bar dot ddot tilde overline underline widehat widetilde overrightarrow ' +
    'left right big Big bigg Bigg middle ' +
    'sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh log ln lg exp ' +
    'max min sup inf det deg dim ker arg gcd mod bmod pmod ' +
    'text operatorname quad qquad displaystyle textstyle scriptstyle ' +
    'multicolumn multirow toprule midrule bottomrule cmidrule arraybackslash ' +
    'textcolor color colorbox href url hyperref ' +
    'newcommand renewcommand providecommand newenvironment def let ' +
    'setlength addtolength baselineskip textwidth linewidth columnwidth ' +
    'textheight parindent parskip ' +
    'tikz draw fill filldraw node coordinate path foreach usetikzlibrary ' +
    'bibliography bibliographystyle bibitem addbibresource printbibliography ' +
    'input include appendix today LaTeX TeX ' +
    'boxed fbox mbox makebox framebox parbox minipage raggedright raggedleft ' +
    'small smallskip medskip bigskip enskip thinspace ' +
    'leq le ge ne ll gg prime ell hbar Re Im wp aleph ' +
    'checkmark dagger ddagger S P copyright ' +
    'SI si num qty unit ce cancel'
)
    .split(' ')
    .filter(Boolean);

const KNOWN_COMMAND_SET = new Set(KNOWN_COMMANDS);

/** Расстояние Дамерау-Левенштейна: перестановка соседних букв это одна правка */
function typoDistance(a: string, b: string): number {
    const rows = a.length + 1;
    const columns = b.length + 1;
    const table: number[][] = Array.from({ length: rows }, (_, i) =>
        Array.from({ length: columns }, (_, j) =>
            i === 0 ? j : j === 0 ? i : 0
        )
    );
    for (let i = 1; i < rows; i++) {
        for (let j = 1; j < columns; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            table[i][j] = Math.min(
                table[i - 1][j] + 1,
                table[i][j - 1] + 1,
                table[i - 1][j - 1] + cost
            );
            if (
                i > 1 &&
                j > 1 &&
                a[i - 1] === b[j - 2] &&
                a[i - 2] === b[j - 1]
            ) {
                table[i][j] = Math.min(table[i][j], table[i - 2][j - 2] + 1);
            }
        }
    }
    return table[a.length][b.length];
}

/** Известная команда, на которую похожа неизвестная, или undefined */
export function nearestCommand(name: string): string | undefined {
    // короткие имена похожи на слишком многое: \bm и \bf, \ce и \cr
    if (name.length < 4 || KNOWN_COMMAND_SET.has(name)) {
        return undefined;
    }
    const limit = name.length >= 8 ? 2 : 1;
    let best: { name: string; distance: number } | undefined;
    for (const known of KNOWN_COMMANDS) {
        // разница в длине больше порога правками не закрыть
        if (Math.abs(known.length - name.length) > limit) {
            continue;
        }
        const distance = typoDistance(name, known);
        if (distance <= limit && (!best || distance < best.distance)) {
            best = { name: known, distance };
        }
    }
    return best?.name;
}

/** Свои определения: \newcommand{\X}, \def\X, \DeclareMathOperator{\X} и окружения */
const definesCommand = (sources: LatexSource[], command: string) =>
    sources.some((source) =>
        new RegExp(
            String.raw`\\(?:(?:re)?newcommand|providecommand|DeclareMathOperator|[gex]?def|let)\*?\s*\{?\s*\\${command}(?![A-Za-z@])`
        ).test(source.text)
    );

function commandTypos(
    sources: LatexSource[],
    commands: string[]
): LatexHint | null {
    const replacements = commands.flatMap((command) => {
        if (COMMAND_PACKAGES[command] || definesCommand(sources, command)) {
            return [];
        }
        const to = nearestCommand(command);
        return to ? [{ from: command, to }] : [];
    });
    if (replacements.length === 0) {
        return null;
    }
    const [first] = replacements;
    return {
        kind: 'command_typo',
        fix: 'replace_command_typos',
        replacements,
        command: replacements.map(({ from }) => `\\${from}`).join(', '),
        suggestion: replacements.map(({ to }) => `\\${to}`).join(', '),
        ...(firstMatch(
            sources,
            new RegExp(String.raw`\\${first.from}(?![A-Za-z@])`)
        ) ?? {}),
    };
}

/** Исправление GH-387: опечатки в именах команд меняются на известные команды */
export function replaceCommandTypos(
    text: string,
    replacements: readonly { from: string; to: string }[]
): string {
    const code = latexCode(text);
    const edits = replacements.flatMap(({ from, to }) =>
        Array.from(
            code.matchAll(new RegExp(String.raw`\\${from}(?![A-Za-z@])`, 'g')),
            (match) => ({ match, to })
        ).filter(({ match }) => isLineBreakAt(code, match.index))
    );
    return edits
        .sort((a, b) => b.match.index - a.match.index)
        .reduce(
            (result, { match, to }) =>
                `${result.slice(0, match.index)}\\${to}${result.slice(match.index + match[0].length)}`,
            text
        );
}

/* ------------------------------------------------------------------ */
/* GH-387: 14pt у article                                             */
/* ------------------------------------------------------------------ */

const STANDARD_SIZES = new Set([10, 11, 12]);
/** Размеры классов extsizes */
const EXT_SIZES = new Set([8, 9, 10, 11, 12, 14, 17, 20]);
const SIZED_CLASS =
    /\\documentclass\s*\[([^\]]*)\]\s*\{\s*(article|report|book|letter)\s*\}/;

function unsupportedFontSize(sources: LatexSource[]): LatexHint | null {
    for (const source of sources) {
        const found = SIZED_CLASS.exec(source.text);
        const size = found
            ? found[1]
                  .split(',')
                  .map((option) => /^\s*(\d+)pt\s*$/.exec(option)?.[1])
                  .find(Boolean)
            : undefined;
        if (!found || !size || STANDARD_SIZES.has(Number(size))) {
            continue;
        }
        return {
            kind: 'unsupported_font_size',
            ...(EXT_SIZES.has(Number(size))
                ? { fix: 'use_ext_class' as const }
                : {}),
            command: `${size}pt`,
            package: found[2],
            suggestion: `ext${found[2]}`,
            ...placeOf(source, found.index),
        };
    }
    return null;
}

/** Исправление GH-387: article с 14pt становится extarticle, остальное как было */
export function useExtClass(text: string): string {
    const found = SIZED_CLASS.exec(latexCode(text));
    if (!found) {
        return text;
    }
    const name = found[0].lastIndexOf(found[2]);
    const at = found.index + name;
    return `${text.slice(0, at)}ext${text.slice(at)}`;
}

/* ------------------------------------------------------------------ */
/* GH-396: путь с компьютера                                          */
/* ------------------------------------------------------------------ */

const FILE_ARGUMENT =
    /\\(includegraphics|includepdf|includesvg|input|include|lstinputlisting|bibliography|addbibresource|graphicspath)\*?\s*(?:\[[^\]]*\]\s*)?\{/g;

/** Путь к файлу на компьютере человека: диск Windows, обратная косая, домашняя папка */
const LOCAL_PATH =
    /^\s*(?:[A-Za-z]:[\\/]|\\\\|file:|~\/|\/(?:Users|home|mnt|var|tmp)\/)|[A-Za-z0-9_.-]\\[A-Za-z0-9_.-]/;

function localFilePath(
    sources: LatexSource[]
): { file: string; suggestion: string; segment: number; line: number } | null {
    for (const source of sources) {
        // в коде комментарии уже пробелы, а путь берём из текста как есть
        for (const match of source.text.matchAll(FILE_ARGUMENT)) {
            const open = match.index + match[0].length - 1;
            const close = groupEnd(source.raw, open);
            if (close < 0) {
                continue;
            }
            const path = source.raw.slice(open + 1, close).trim();
            if (!LOCAL_PATH.test(path)) {
                continue;
            }
            return {
                file: path,
                suggestion: path.slice(
                    Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1
                ),
                ...placeOf(source, match.index),
            };
        }
    }
    return null;
}

/** Команды внутри пути с компьютера: \Users из C:\Users это не опечатка */
function commandsInLocalPaths(sources: LatexSource[]): Set<string> {
    const names = new Set<string>();
    for (const source of sources) {
        for (const match of source.text.matchAll(FILE_ARGUMENT)) {
            const open = match.index + match[0].length - 1;
            const close = groupEnd(source.raw, open);
            if (close < 0) {
                continue;
            }
            for (const command of source.raw
                .slice(open + 1, close)
                .matchAll(/\\([A-Za-z@]+)/g)) {
                names.add(command[1]);
            }
        }
    }
    return names;
}

/* ------------------------------------------------------------------ */
/* GH-396: код программы в LaTeX-сегменте                             */
/* ------------------------------------------------------------------ */

/** Строки, которые бывают только в коде на Python: import, from … import, def …: */
const PROGRAM_LINE =
    /^[ \t]*(?:import[ \t]+[A-Za-z_][\w.]*(?:[ \t]+as[ \t]+\w+)?(?:[ \t]*,[ \t]*[A-Za-z_][\w.]*(?:[ \t]+as[ \t]+\w+)?)*|from[ \t]+[A-Za-z_][\w.]*[ \t]+import[ \t]+[\w*, ()]+|def[ \t]+\w+[ \t]*\(.*\)[ \t]*(?:->[^:\n]*)?:)[ \t]*$/m;

function programCodeInLatex(sources: LatexSource[]) {
    for (const source of sources) {
        const found = PROGRAM_LINE.exec(source.text);
        if (found && !found[0].includes('\\')) {
            return placeOf(
                source,
                found.index + (found[0].length - found[0].trimStart().length)
            );
        }
    }
    return null;
}

/* ------------------------------------------------------------------ */
/* GH-397: голый % после числа                                        */
/* ------------------------------------------------------------------ */

/**
 * % сразу после числа, а за ним текст: «64,6% от общего числа». LaTeX
 * считает остаток строки комментарием, и он молча пропадает из PDF.
 * Смещения таких % в тексте сегмента
 */
function percentComments(text: string): number[] {
    // тела verbatim уже пробелы: % в листинге это текст программы
    const code = withoutVerbatimBodies(text);
    const found: number[] = [];
    let offset = 0;
    for (const line of code.split('\n')) {
        const at = commentStart(withoutInlineVerb(line));
        if (
            at > 0 &&
            /\d[ \t]?$/.test(line.slice(0, at)) &&
            /[\p{L}\p{N}]/u.test(line.slice(at + 1))
        ) {
            found.push(offset + at);
        }
        offset += line.length + 1;
    }
    return found;
}

function percentComment(sources: LatexSource[]) {
    for (const source of sources) {
        const [first] = percentComments(source.raw);
        if (first !== undefined) {
            return placeOf(source, first);
        }
    }
    return null;
}

/** Исправление GH-397: такой % становится \% */
export const escapePercentComments = (text: string): string =>
    insertAt(
        text,
        percentComments(text).map((at) => ({ at, text: '\\' }))
    );

/* ------------------------------------------------------------------ */
/* GH-397: прямые кавычки при babel russian                           */
/* ------------------------------------------------------------------ */

const BABEL_RUSSIAN =
    /\\usepackage\s*\[[^\]]*\brussian\b[^\]]*\]\s*\{\s*babel\s*\}/;

/**
 * "текст" в обычном тексте. У babel с русским " служебный: "< и "> его
 * кавычки, "--- тире. Пара на одной строке, внутри буквы или цифры
 */
const STRAIGHT_QUOTES =
    /(^|[\s([{—–])"(?![<>~=|'`-])([^"\n]*?[\p{L}\p{N}.!?)][^"\n]*?|[\p{L}\p{N}])"(?=$|[\s.,;:!?)\]}—–])/gmu;

/** GH-457: \texttt{…}: в нём код и команды */
const codeFontRanges = (code: string): [number, number][] =>
    Array.from(code.matchAll(/\\texttt\s*\{/g)).flatMap((match) => {
        const open = match.index + match[0].length - 1;
        const close = groupEnd(code, open);
        return close < 0 ? [] : [[open, close] as [number, number]];
    });

/** GH-457: прямые кавычки в \texttt{…}, каждая сама по себе: в коде они бывают и без пары */
const codeQuotes = (code: string): number[] =>
    codeFontRanges(code).flatMap(([from, to]) =>
        Array.from(
            code.slice(from, to).matchAll(/"/g),
            ({ index }) => from + index
        )
            // \" это знак над буквой
            .filter((at) => isLineBreakAt(code, at))
    );

/** Исправление GH-457: " в \texttt становится \textquotedbl{} и печатается прямой кавычкой */
export const replaceCodeQuotes = (text: string): string =>
    codeQuotes(latexCode(text)).reduceRight(
        (result, at) =>
            `${result.slice(0, at)}\\textquotedbl{}${result.slice(at + 1)}`,
        text
    );

function straightQuotes(code: string): { at: number; end: number }[] {
    const skipped = rangeTest([
        ...mathRanges(code),
        ...nameRanges(code),
        ...codeFontRanges(code),
    ]);
    return Array.from(code.matchAll(STRAIGHT_QUOTES))
        .map((match) => {
            const at = match.index + match[1].length;
            return { at, end: match.index + match[0].length };
        })
        .filter(({ at }) => isLineBreakAt(code, at) && !skipped(at));
}

function russianShorthands(
    sources: LatexSource[],
    header: string | undefined
): boolean {
    return hasOwnPreambleIn(sources)
        ? sources.some((source) => BABEL_RUSSIAN.test(source.text))
        : header !== undefined && BABEL_RUSSIAN.test(header);
}

const hasOwnPreambleIn = (sources: LatexSource[]) =>
    sources.some((source) => /\\begin\s*\{document\}/.test(source.text));

/** Исправление GH-397: "текст" становится <<текст>> */
export function replaceStraightQuotes(text: string): string {
    return straightQuotes(latexCode(text))
        .reverse()
        .reduce(
            (result, { at, end }) =>
                `${result.slice(0, at)}<<${result.slice(at + 1, end - 1)}>>${result.slice(end)}`,
            text
        );
}

/* ------------------------------------------------------------------ */
/* GH-397: макросу передали меньше аргументов                         */
/* ------------------------------------------------------------------ */

const MACRO_WITH_ARGUMENTS =
    /\\(?:re)?newcommand\s*\*?\s*(?:\{\s*\\([A-Za-z@]+)\s*\}|\\([A-Za-z@]+))\s*\[(\d)\]\s*(\[)?/g;

interface MacroCall {
    command: string;
    required: number;
    passed: number;
    at: number;
}

/** Сколько групп {…} подряд стоит с from: пробелы и одиночный перенос TeX пропускает */
function bracedArguments(code: string, from: number, limit: number): number {
    let at = from;
    let count = 0;
    while (count < limit) {
        const gap = /^[ \t]*(?:\n[ \t]*)?/.exec(code.slice(at))?.[0] ?? '';
        if (code[at + gap.length] !== '{') {
            break;
        }
        const close = groupEnd(code, at + gap.length);
        if (close < 0) {
            break;
        }
        count++;
        at = close + 1;
    }
    return count;
}

function shortMacroCalls(sources: LatexSource[]): (MacroCall & {
    source: LatexSource;
})[] {
    const macros = new Map<string, { required: number; optional: boolean }>();
    for (const source of sources) {
        for (const match of source.text.matchAll(MACRO_WITH_ARGUMENTS)) {
            const count = Number(match[3]);
            const optional = Boolean(match[4]);
            macros.set(match[1] ?? match[2], {
                required: count - (optional ? 1 : 0),
                optional,
            });
        }
    }
    const calls: (MacroCall & { source: LatexSource })[] = [];
    for (const source of sources) {
        const skip = rangeTest(definitionRanges(source));
        for (const [command, { required, optional }] of macros) {
            if (required < 2) {
                continue;
            }
            const use = new RegExp(String.raw`\\${command}(?![A-Za-z@])`, 'g');
            for (const match of source.text.matchAll(use)) {
                if (
                    skip(match.index) ||
                    !isLineBreakAt(source.text, match.index)
                ) {
                    continue;
                }
                let from = match.index + match[0].length;
                if (optional) {
                    const option = /^\s*\[[^\]]*\]/.exec(
                        source.text.slice(from)
                    );
                    from += option?.[0].length ?? 0;
                }
                const passed = bracedArguments(source.text, from, required);
                // без единой скобки макрос мог получить аргументы иначе: \block ab
                if (passed > 0 && passed < required) {
                    calls.push({
                        command,
                        required,
                        passed,
                        at: match.index,
                        source,
                    });
                }
            }
        }
    }
    return calls;
}

/**
 * GH-397: вызов с недостающим аргументом. TeX берёт следующий знак текста,
 * и ошибка приходит строкой ниже, без имени макроса: про кириллицу или
 * про конец абзаца. Совет даём, если ошибка в том же сегменте на строке
 * вызова или чуть ниже
 */
function macroMissingArguments(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint | null {
    const errorLines = errors
        .filter(
            (error) =>
                error.code === CompileError.LATEX_ERROR &&
                !error.payload.latexFile &&
                error.payload.segmentId != null &&
                Number.isFinite(+error.payload.line)
        )
        .map((error) => ({
            segment: error.payload.segmentId as number,
            line: +error.payload.line + 1,
        }));
    for (const call of shortMacroCalls(sources)) {
        const place = placeOf(call.source, call.at);
        const near = errorLines.some(
            (error) =>
                error.segment === place.segment &&
                error.line >= place.line &&
                error.line <= place.line + 2
        );
        if (near) {
            return {
                kind: 'macro_missing_arguments',
                command: `\\${call.command}`,
                count: call.required,
                passed: call.passed,
                ...place,
            };
        }
    }
    return null;
}

/* ------------------------------------------------------------------ */
/* GH-389: буквы с комбинируемым знаком                               */
/* ------------------------------------------------------------------ */

/** Комбинируемые знаки и команды формул для них */
const COMBINING_ACCENTS: Record<string, string> = {
    '\u0300': '\\grave',
    '\u0301': '\\acute',
    '\u0302': '\\hat',
    '\u0303': '\\tilde',
    '\u0304': '\\bar',
    '\u0305': '\\overline',
    '\u0306': '\\breve',
    '\u0307': '\\dot',
    '\u0308': '\\ddot',
    '\u030A': '\\mathring',
    '\u030C': '\\check',
    '\u0332': '\\underline',
    '\u20D7': '\\vec',
    '\u20D1': '\\vec',
};

const COMBINING = /[\u0300-\u036F\u20D0-\u20FF]/;
export const isCombiningMark = (char: string): boolean => COMBINING.test(char);

/** Знак показывается на пунктирном кружке: один он прилип бы к соседнему символу */
export const displayChar = (char: string): string =>
    isCombiningMark(char) ? `\u25CC${char}` : char;

/** XeLaTeX: «Missing character: There is no ̄ ("304) in font ec-lmr10.» */
const MISSING_GLYPH =
    /Missing character: There is no (.+?) \("([0-9A-Fa-f]+)\) in font/;

function missingGlyphs(messages: string[]): string[] {
    const chars = messages.flatMap((message) => {
        const found = MISSING_GLYPH.exec(message);
        if (!found) {
            return [];
        }
        const char = String.fromCodePoint(parseInt(found[2], 16));
        return CYRILLIC.test(char) ? [] : [char];
    });
    return [...new Set(chars)];
}

/**
 * Буква со знаками, которые есть в таблице, становится командой формулы:
 * p̄ даёт \bar{p}. null, если знак незнакомый или буквы нет
 */
function accentedLetterMath(base: string, marks: string): string | null {
    const letter = /^[A-Za-z0-9]$/.test(base)
        ? base
        : MATH_SYMBOLS[base] && /^\\[A-Za-z]+$/.test(MATH_SYMBOLS[base])
          ? MATH_SYMBOLS[base]
          : null;
    if (!letter) {
        return null;
    }
    let result = letter;
    for (const mark of marks) {
        const command = COMBINING_ACCENTS[mark];
        if (!command) {
            return null;
        }
        result = `${command}{${result}}`;
    }
    return result;
}

/**
 * GH-389: «Заменить символы» снимала знак, и p̄ (антипротон) становился p.
 * Теперь буква заменяется вместе со знаком: готовая буква Unicode, если
 * она есть (a + ̄ даёт ā), иначе команда формулы, $\bar{p}$ в тексте.
 * Незнакомый знак остаётся как есть
 */
function replaceCombiningMarks(
    text: string,
    code: string,
    wanted: Set<string>,
    markdown: boolean,
    inMath: (at: number) => boolean
): string {
    const edits: { at: number; end: number; text: string }[] = [];
    for (const match of code.matchAll(/(\P{M})(\p{M}+)/gu)) {
        const [whole, base, marks] = match;
        if (![...marks].some((mark) => wanted.has(mark))) {
            continue;
        }
        const composed = whole.normalize('NFC');
        if ([...composed].length === 1 && composed !== whole) {
            edits.push({
                at: match.index,
                end: match.index + whole.length,
                text: composed,
            });
            continue;
        }
        const math = accentedLetterMath(base, marks);
        // GH-462: в Markdown \' это экранированная кавычка, там буква остаётся как есть
        const accented =
            markdown || inMath(match.index)
                ? null
                : accentedCyrillic(base, marks);
        if (accented) {
            edits.push({
                at: match.index,
                end: match.index + whole.length,
                text: accented,
            });
            continue;
        }
        if (!math) {
            continue;
        }
        const before = code[match.index - 1] === '$' ? '{}' : '';
        const after = code[match.index + whole.length] === '$' ? '{}' : '';
        edits.push({
            at: match.index,
            end: match.index + whole.length,
            text: inMath(match.index) ? math : `${before}$${math}$${after}`,
        });
    }
    return edits
        .sort((a, b) => b.at - a.at)
        .reduce(
            (result, edit) =>
                `${result.slice(0, edit.at)}${edit.text}${result.slice(edit.end)}`,
            text
        );
}

/* ------------------------------------------------------------------ */
/* GH-415: выключная формула внутри другой формулы                    */
/* ------------------------------------------------------------------ */

const NESTED_DISPLAY_ERROR =
    /Erroneous nesting of equation structures|allowed only in paragraph mode|Bad math environment delimiter/;
const DISPLAY_BEGIN =
    /\\begin\s*\{((?:equation|align|gather|multline|flalign|alignat|eqnarray)\*?)\}/g;
/** Чем открыта внешняя формула: этим кончается код перед \begin{align} */
const OUTER_MATH_OPEN = /(?:\$\$?|\\\[|\\begin\s*\{(equation\*?)\})\s*$/;

/** Чем заменить выключное окружение, если в формуле есть что-то ещё */
const INNER_COUNTERPART: Record<string, string> = {
    align: 'aligned',
    flalign: 'aligned',
    alignat: 'alignedat',
    gather: 'gathered',
    multline: 'multlined',
    eqnarray: 'aligned',
};

interface NestedDisplay {
    environment: string;
    /** Начало внешней формулы и её знаки: $$, \[ или \begin{equation} */
    at: number;
    opener: string;
    /** Начало и конец открывающих и закрывающих знаков: их и убирает кнопка */
    wrappers: { at: number; end: number }[];
}

/** align и похожие, вокруг которых стоят только знаки ещё одной формулы */
function nestedDisplays(code: string): NestedDisplay[] {
    return Array.from(code.matchAll(DISPLAY_BEGIN)).flatMap((begin) => {
        const before = OUTER_MATH_OPEN.exec(code.slice(0, begin.index));
        const close = `\\end{${begin[1]}}`;
        const from = code.indexOf(close, begin.index);
        if (!before || from < 0) {
            return [];
        }
        const opener = before[0].trimEnd();
        const closer = before[1]
            ? `\\end{${before[1]}}`
            : opener === '\\['
              ? '\\]'
              : opener;
        const end = from + close.length;
        const gap = /^\s*/.exec(code.slice(end))?.[0].length ?? 0;
        // $$ перед \begin бывает и концом прошлой формулы: открывающий знак
        // разбор считает незакрытым, ведь align внутри формулы её обрывает
        if (
            !code.startsWith(closer, end + gap) ||
            (opener.startsWith('$')
                ? !scanMath(code).unclosed.includes(before.index)
                : !isLineBreakAt(code, before.index))
        ) {
            return [];
        }
        return [
            {
                environment: begin[1],
                at: before.index,
                opener,
                wrappers: [
                    { at: before.index, end: before.index + opener.length },
                    { at: end + gap, end: end + gap + closer.length },
                ],
            },
        ];
    });
}

function nestedDisplayHint(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint | null {
    if (!has(latexMessages(errors), NESTED_DISPLAY_ERROR)) {
        return null;
    }
    for (const source of sources) {
        const [first] = nestedDisplays(source.text);
        if (first) {
            return {
                kind: 'nested_display_math',
                fix: 'remove_outer_math',
                environment: first.environment,
                command: first.opener === '\\[' ? '\\[…\\]' : first.opener,
                ...placeOf(source, first.at),
            };
        }
    }
    // вокруг align есть и другие знаки: убрать внешнюю формулу нельзя, нужен aligned
    for (const place of errorPlaces(errors, NESTED_DISPLAY_ERROR)) {
        const source = sources.find(({ index }) => index + 1 === place.segment);
        const begin = Array.from(
            source?.text.matchAll(DISPLAY_BEGIN) ?? []
        ).find((match) => {
            const end = source?.text.indexOf(`\\end{${match[1]}}`, match.index);
            return (
                source &&
                end !== undefined &&
                end >= 0 &&
                lineAt(source, match.index) <= place.line &&
                lineAt(source, end) >= place.line
            );
        });
        const suggestion =
            INNER_COUNTERPART[begin?.[1].replace(/\*$/, '') ?? ''];
        if (source && begin && suggestion) {
            return {
                kind: 'display_math_in_formula',
                environment: begin[1],
                suggestion,
                ...placeOf(source, begin.index),
            };
        }
    }
    return null;
}

/** Исправление GH-415: знаки внешней формулы вокруг align убираются, пустая строка от них тоже */
export function removeOuterMath(text: string): string {
    const code = latexCode(text);
    return withoutRanges(
        text,
        nestedDisplays(code)
            .flatMap(({ wrappers }) => wrappers)
            .map((range) => withOwnLine(text, range))
    );
}

/** Кусок вместе со своей строкой, если на ней больше ничего нет */
function withOwnLine(
    text: string,
    { at, end }: { at: number; end: number }
): { at: number; end: number } {
    const start = text.lastIndexOf('\n', at - 1) + 1;
    const next = text.indexOf('\n', end);
    return next >= 0 &&
        !text.slice(start, at).trim() &&
        !text.slice(end, next).trim()
        ? { at: start, end: next + 1 }
        : { at, end };
}

/* ------------------------------------------------------------------ */
/* GH-415: два \documentclass, список без \item, \No                  */
/* ------------------------------------------------------------------ */

const TWO_DOCUMENTCLASS = /Two \\documentclass/;

/** Второй \documentclass в сегментах: документ вставлен дважды */
function secondDocumentclass(sources: LatexSource[]): CodePlace | null {
    const [, second] = sources.flatMap((source) =>
        Array.from(source.text.matchAll(globalOf(DOCUMENT_CLASS)), (match) =>
            placeOf(source, match.index)
        )
    );
    return second ?? null;
}

const MISSING_ITEM = /perhaps a missing \\item/;
const LIST_ENVIRONMENT =
    /^(?:itemize|enumerate|description|compactitem|compactenum|thebibliography)\*?$/;
const LIST_TOKEN = /\\(begin|end)\s*\{([^}]+)\}|\\(?:bib)?item(?![A-Za-z@])/g;

/** Настройки списка до первого \item: сами они ничего не печатают */
const LIST_SETUP = new RegExp(
    [
        String.raw`\\(?:setlength|addtolength|setcounter|renewcommand)\s*(?:\{[^{}]*\}|\\[A-Za-z@]+)\s*\{[^{}]*\}`,
        String.raw`\\(?:vspace\*?|label|setstretch)\s*\{[^{}]*\}`,
        String.raw`\\(?:itemsep|parskip|parsep|topsep|partopsep|leftskip|itemindent|labelsep)\s*=?\s*-?[\d.,]*\s*(?:[a-z]{2}|\\[a-z]+)`,
        String.raw`\\(?:tiny|scriptsize|footnotesize|small|normalsize|large|bfseries|itshape|sloppy|centering|raggedright)(?![A-Za-z@])`,
        // незнакомая команда одна на строке тоже настройка: \\tightlist, \\beamertemplatebookbibitems
        String.raw`^[ \t]*\\[A-Za-z@]+[ \t]*$`,
    ].join('|'),
    'gm'
);

interface BrokenList {
    environment: string;
    /** Начало лишнего текста, а у пустого списка сам \begin */
    at: number;
    /** Первый \item или \end: на этой строке TeX и сообщает об ошибке */
    until: number;
    hasItem: boolean;
}

/** Списки, у которых до первого \item стоит текст или \item нет вовсе */
function brokenLists(code: string): BrokenList[] {
    const found: BrokenList[] = [];
    const open: {
        environment: string;
        begin: number;
        from: number;
        item?: number;
    }[] = [];
    for (const token of code.matchAll(LIST_TOKEN)) {
        const environment = token[2]?.trim();
        if (token[1] === 'begin') {
            if (LIST_ENVIRONMENT.test(environment)) {
                open.push({
                    environment,
                    begin: token.index,
                    from: argumentsEnd(code, token.index + token[0].length),
                });
            }
            continue;
        }
        const list = open[open.length - 1];
        if (!list) {
            continue;
        }
        if (!token[1]) {
            list.item ??= token.index;
            continue;
        }
        if (environment !== list.environment) {
            continue;
        }
        open.pop();
        const until = list.item ?? token.index;
        const head = code
            .slice(list.from, until)
            .replace(LIST_SETUP, (setup) => ' '.repeat(setup.length));
        const text = head.search(/\S/);
        if (text >= 0 || list.item === undefined) {
            found.push({
                environment,
                at: text >= 0 ? list.from + text : list.begin,
                until,
                hasItem: list.item !== undefined,
            });
        }
    }
    return found;
}

/** Список, на котором TeX споткнулся: по строке ошибки, иначе причина не в нём */
function missingItemHint(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint | null {
    const places = errorPlaces(errors, MISSING_ITEM);
    for (const source of sources) {
        const list = brokenLists(source.text).find(({ at, until }) =>
            places.some(
                ({ segment, line }) =>
                    segment === source.index + 1 &&
                    line >= lineAt(source, at) &&
                    line <= lineAt(source, until)
            )
        );
        if (list) {
            return {
                kind: list.hasItem ? 'text_before_item' : 'list_without_items',
                environment: list.environment,
                ...placeOf(source, list.at),
            };
        }
    }
    return null;
}

const NUMERO_COMMAND = /\\No(?![A-Za-z@])/g;

/** Исправление GH-415: \No это команда старых русских пакетов, знак № печатается и сам */
export const replaceNumero = (text: string): string =>
    Array.from(latexCode(text).matchAll(NUMERO_COMMAND))
        .reverse()
        .reduce(
            (result, { 0: command, index }) =>
                `${result.slice(0, index)}№${result.slice(index + command.length)}`,
            text
        );

/* ------------------------------------------------------------------ */
/* GH-415, GH-432: &, индексы и степени в обычном тексте              */
/* ------------------------------------------------------------------ */

/**
 * Места из абзацев с ошибкой, по одному на строку: верный код в другом месте
 * документа подсказка не трогает
 */
function placesNearErrors<T extends { at: number }>(
    sources: LatexSource[],
    errorLines: Map<number, number[]>,
    find: (code: string) => T[]
): (T & CodePlace)[] {
    return sources.flatMap((source) => {
        const lines = errorLines.get(source.index + 1);
        if (!lines) {
            return [];
        }
        const rawLines = source.raw.split('\n');
        const spans = lines.map((line) => paragraphUpTo(rawLines, line));
        const taken = new Set<number>();
        return find(source.text).flatMap((found) => {
            const place = placeOf(source, found.at);
            if (
                taken.has(place.line) ||
                !spans.some(
                    ([from, to]) => place.line >= from && place.line <= to
                )
            ) {
                return [];
            }
            taken.add(place.line);
            return [{ ...found, ...place }];
        });
    });
}

const linesOf = (places: CodePlace[]): CodePlace[] =>
    places.map(({ segment, line }) => ({ segment, line }));

const MISPLACED_AMPERSAND = /Misplaced alignment tab character &/;
/**
 * Окружения, которых редактор не знает. Это бывают и свои таблицы, как tbl в
 * шаблонах ГОСТ, где & на месте: что в них текст, решить нельзя
 */
const unknownEnvironments = (code: string): [number, number][] =>
    Array.from(code.matchAll(ENVIRONMENT_TOKEN)).flatMap((token) => {
        const name = token[2].trim();
        if (
            token[1] !== 'begin' ||
            name === 'document' ||
            KNOWN_ENVIRONMENTS.includes(name.replace(/\*$/, ''))
        ) {
            return [];
        }
        const end = environmentEnd(code, name, token.index + token[0].length);
        return [[token.index, end < 0 ? code.length : end]];
    });

/** Голые & в тексте: вне таблиц, формул, адресов и рисунков */
function textAmpersands(code: string): { at: number }[] {
    const skipped = rangeTest([
        ...mathRanges(code),
        ...nameRanges(code),
        ...tableRanges(code),
        ...unknownEnvironments(code),
    ]);
    return Array.from(code.matchAll(/&/g), ({ index }) => ({
        at: index,
    })).filter(({ at }) => isLineBreakAt(code, at) && !skipped(at));
}

function ampersandInText(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint | null {
    const places = placesNearErrors(
        sources,
        errorLinesOf(errors, MISPLACED_AMPERSAND),
        textAmpersands
    );
    const [first] = places;
    return first
        ? {
              kind: 'ampersand_in_text',
              fix: 'escape_ampersand',
              segment: first.segment,
              line: first.line,
              lines: linesOf(places),
          }
        : null;
}

/** Исправление GH-415: голый & в тексте этих строк становится \& */
export function escapeTextAmpersands(
    text: string,
    lines: readonly number[]
): string {
    const source = sourceOf(0, text);
    return insertAt(
        text,
        textAmpersands(source.text)
            .filter(({ at }) => lines.includes(lineAt(source, at)))
            .map(({ at }) => ({ at, text: '\\' }))
    );
}

interface TextScript {
    at: number;
    end: number;
    /** Что стоит в коде и чем это заменит кнопка */
    text: string;
    replacement: string;
}

/** Конец знака _ или ^ со своим аргументом, -1 если аргумента нет */
function scriptEnd(code: string, at: number): number {
    const argument = /^[_^][ \t]*/.exec(code.slice(at, at + 20))?.[0].length;
    if (!argument) {
        return -1;
    }
    const from = at + argument;
    if (code[from] === '{') {
        const close = groupEnd(code, from);
        return close < 0 ? -1 : close + 1;
    }
    const plain = /^(?:\\[A-Za-z]+|[A-Za-z0-9*+-])/.exec(code.slice(from));
    return plain ? from + plain[0].length : -1;
}

/**
 * Индексы и степени вне формул: H_{after}, m^2, $1.4\times10$^{15}. Имя вроде
 * sp_1 сюда не входит: там _ это знак, а не индекс, и пишется он \_
 */
function textScripts(code: string): TextScript[] {
    const formulas = scanMath(code).ranges;
    const skipped = rangeTest([...formulas, ...nameRanges(code)]);
    const found: TextScript[] = [];
    let done = 0;
    for (const { index } of code.matchAll(/[_^]/g)) {
        // ^^e2 это запись символа его кодом, а не степень
        const isCode = code[index + 1] === '^' || code[index - 1] === '^';
        if (
            index < done ||
            isCode ||
            skipped(index) ||
            !isLineBreakAt(code, index)
        ) {
            continue;
        }
        let end = index;
        for (
            let next = scriptEnd(code, end);
            next > 0;
            next = scriptEnd(code, end)
        ) {
            end = next;
        }
        const scripts = code.slice(index, end);
        done = Math.max(end, index + 1);
        const isPower = scripts.includes('^');
        if (
            end === index ||
            scripts.includes('$') ||
            !(isPower || /^_[ \t]*\{/.test(scripts))
        ) {
            continue;
        }
        // степень сразу за формулой: $10$^{15} это $10^{15}$
        const formula = formulas.find(([, stop]) => stop === index);
        if (formula && code[formula[0]] === '$' && code[index - 2] !== '$') {
            found.push({
                at: index - 1,
                end,
                text: code.slice(formula[0], end),
                replacement: `${scripts}$`,
            });
            continue;
        }
        // у степени в формулу уходит одна буква: 5 m^2, но cm$^2$ и 10$^3$
        const base =
            (isPower
                ? /(?:^|[^A-Za-z0-9])([A-Za-z])$/
                : /([A-Za-z0-9]+)$/
            ).exec(code.slice(Math.max(0, index - 40), index))?.[1] ?? '';
        const at = index - base.length;
        // рядом с $ соседней формулы получился бы $$: разделяем пустой группой
        const before = code[at - 1] === '$' ? '{}' : '';
        const after = code[end] === '$' ? '{}' : '';
        found.push({
            at,
            end,
            text: code.slice(at, end),
            replacement: `${before}$${code.slice(at, end)}$${after}`,
        });
    }
    return found;
}

function scriptOutsideMath(
    sources: LatexSource[],
    errorLines: Map<number, number[]>
): LatexHint | null {
    const places = placesNearErrors(sources, errorLines, textScripts);
    const [first] = places;
    return first
        ? {
              kind: 'script_outside_math',
              fix: 'wrap_scripts',
              command: first.text,
              suggestion: first.text.startsWith('$')
                  ? `${first.text.slice(0, first.text.lastIndexOf('$'))}${first.replacement}`
                  : `$${first.text}$`,
              segment: first.segment,
              line: first.line,
              lines: linesOf(places),
          }
        : null;
}

/** Исправление GH-432: индексы и степени на этих строках встают в формулу */
export function wrapTextScripts(
    text: string,
    lines: readonly number[]
): string {
    const source = sourceOf(0, text);
    return textScripts(source.text)
        .filter(({ at }) => lines.includes(lineAt(source, at)))
        .reverse()
        .reduce(
            (result, { at, end, replacement }) =>
                `${result.slice(0, at)}${replacement}${result.slice(end)}`,
            text
        );
}

/* ------------------------------------------------------------------ */
/* GH-415: пустая координата в TikZ                                   */
/* ------------------------------------------------------------------ */

const EMPTY_SHAPE_NAME = /No shape named [`']' is known/;
const BAD_COORDINATE = /Cannot parse this coordinate/;

/** Ближайшее к строке ошибки место в рисунке: TikZ сообщает о пути, когда дочитал его */
function inPictureNearErrors(
    sources: LatexSource[],
    errors: CompileErrorResult[],
    message: RegExp,
    pattern: RegExp
): CodePlace | null {
    const places = errorPlaces(errors, message);
    const found = sources.flatMap((source) =>
        Array.from(source.text.matchAll(TIKZ_PICTURE)).flatMap((picture) =>
            Array.from(picture[0].matchAll(pattern), ({ index }) =>
                placeOf(source, picture.index + index)
            )
        )
    );
    return (
        places
            .map((place) =>
                found
                    .filter(
                        ({ segment, line }) =>
                            segment === place.segment && line <= place.line
                    )
                    .pop()
            )
            .find(Boolean) ?? null
    );
}

function tikzCoordinateHints(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint[] {
    const empty = inPictureNearErrors(
        sources,
        errors,
        EMPTY_SHAPE_NAME,
        /\([ \t]*\)/g
    );
    const missing = inPictureNearErrors(
        sources,
        errors,
        BAD_COORDINATE,
        /(?:--|\bto|\|-|-\|)\s*(?=;|--)/g
    );
    return [
        ...(empty
            ? [{ kind: 'tikz_empty_coordinate' as const, ...empty }]
            : []),
        ...(missing
            ? [{ kind: 'tikz_missing_point' as const, ...missing }]
            : []),
    ];
}

/* ------------------------------------------------------------------ */
/* GH-432: цифра в имени команды                                      */
/* ------------------------------------------------------------------ */

/** \newcommand{\QA1}: в имени есть что-то кроме букв. Без скобок имя кончилось бы на букве */
const BROKEN_COMMAND_NAME =
    /\\(?:(?:re)?newcommand|providecommand)\s*\*?\s*(?:\{\s*(\\([A-Za-z@]+)[^A-Za-z@{}\s][^{}\s]*)\s*\}|(\\([A-Za-z@]+)[\d_][A-Za-z\d_]*)(?=\s*[[{]))/;

/** Имя из одних букв: \QA1 становится \QAa */
const lettersOnly = (command: string): string =>
    `\\${command
        .slice(1)
        .replace(/\d/g, (digit) => 'jabcdefghi'[Number(digit)])
        .replace(/[^A-Za-z@]/g, '')}`;

/** letters: начало имени, которое TeX и принял за команду */
function digitInCommandName(
    sources: LatexSource[]
): { hint: LatexHint; letters: string } | null {
    for (const source of sources) {
        const found = BROKEN_COMMAND_NAME.exec(source.text);
        if (found) {
            const command = found[1] ?? found[3];
            return {
                hint: {
                    kind: 'digit_in_command_name',
                    command,
                    suggestion: lettersOnly(command),
                    ...placeOf(source, found.index),
                },
                letters: found[2] ?? found[4],
            };
        }
    }
    return null;
}

/* ------------------------------------------------------------------ */
/* GH-433: ячеек больше, чем столбцов                                 */
/* ------------------------------------------------------------------ */

/** Сколько столбцов в описании {|l|*{2}{c}|p{2cm}|}. null, если описание незнакомое */
function columnCount(spec: string): number | null {
    let count = 0;
    let at = 0;
    const group = (): string | null => {
        const gap = /^\s*/.exec(spec.slice(at))?.[0].length ?? 0;
        const close = spec[at + gap] === '{' ? groupEnd(spec, at + gap) : -1;
        if (close < 0) {
            return null;
        }
        const body = spec.slice(at + gap + 1, close);
        at = close + 1;
        return body;
    };
    while (at < spec.length) {
        const char = spec[at];
        at++;
        if (/[\s|:]/.test(char)) {
            continue;
        }
        if ('@!<>'.includes(char)) {
            if (group() === null) {
                return null;
            }
            continue;
        }
        if (char === '*') {
            const times = Number(group());
            const inner = columnCount(group() ?? '?');
            if (!times || inner === null) {
                return null;
            }
            count += times * inner;
            continue;
        }
        if (!/[A-Za-z]/.test(char)) {
            return null;
        }
        count++;
        // p{2cm}, S[table-format=1.2], D{.}{.}{-1}: параметры того же столбца
        const options = /^\s*\[[^\]]*\]/.exec(spec.slice(at))?.[0].length ?? 0;
        at += options;
        while (group() !== null) {
            // все группы сразу за буквой это её параметры
        }
    }
    return count;
}

const TABLE_WITH_SPEC =
    /\\begin\s*\{(tabular\*?|tabularx|tabulary|longtable|array)\}/g;

interface TableRow {
    /** Лишний & или, если его нет, начало строки */
    at: number;
    end: number;
    cells: number;
}

/** Строки таблицы с числом ячеек. Вложенные окружения и группы это одна ячейка */
function tableRows(
    code: string,
    from: number,
    to: number,
    columns: number
): TableRow[] {
    const rows: TableRow[] = [];
    let row: TableRow = { at: from, end: from, cells: 1 };
    let depth = 0;
    const finish = (end: number) => {
        rows.push({ ...row, end });
        row = { at: end, end, cells: 1 };
    };
    for (let at = from; at < to; at++) {
        const char = code[at];
        if (char === '\\') {
            const rest = code.slice(at, at + 60);
            const environment = /^\\(begin|end)\s*\{/.exec(rest);
            const span = /^\\multicolumn\s*\{\s*(\d+)\s*\}/.exec(rest);
            if (environment) {
                depth += environment[1] === 'begin' ? 1 : -1;
            } else if (span && depth === 0) {
                row.cells += Number(span[1]) - 1;
            } else if (depth === 0 && /^\\(?:\\|tabularnewline)/.test(rest)) {
                finish(at);
            }
            at++;
            continue;
        }
        depth += char === '{' ? 1 : char === '}' ? -1 : 0;
        if (char === '&' && depth === 0) {
            row.cells++;
            if (row.cells === columns + 1) {
                row.at = at;
            }
        }
    }
    finish(to);
    return rows;
}

function tooManyColumns(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint | null {
    const places = errorPlaces(errors, /Extra alignment tab/);
    for (const source of sources) {
        const lines = places
            .filter(({ segment }) => segment === source.index + 1)
            .map(({ line }) => line);
        if (lines.length === 0) {
            continue;
        }
        for (const begin of source.text.matchAll(TABLE_WITH_SPEC)) {
            const code = source.text;
            let at = begin.index + begin[0].length;
            // у tabularx и tabular* первой идёт ширина
            const groups = /[*xy]$/.test(begin[1]) ? 2 : 1;
            let spec = '';
            for (let index = 0; index < groups; index++) {
                const gap =
                    /^\s*(?:\[[^\]]*\]\s*)?/.exec(code.slice(at))?.[0].length ??
                    0;
                const close =
                    code[at + gap] === '{' ? groupEnd(code, at + gap) : -1;
                if (close < 0) {
                    spec = '';
                    break;
                }
                spec = code.slice(at + gap + 1, close);
                at = close + 1;
            }
            const columns = spec ? columnCount(spec) : null;
            const end = environmentEnd(code, begin[1], at);
            if (!columns || end < 0) {
                continue;
            }
            const row = tableRows(code, at, end, columns).find(
                (candidate) =>
                    candidate.cells > columns &&
                    lines.some(
                        (line) =>
                            line >= lineAt(source, candidate.at) &&
                            line <= lineAt(source, candidate.end)
                    )
            );
            if (row) {
                return {
                    kind: 'too_many_columns',
                    passed: row.cells,
                    count: columns,
                    ...placeOf(source, row.at),
                };
            }
        }
    }
    return null;
}

/** Где стоит \end этого окружения с учётом вложенных таких же, или -1 */
function environmentEnd(code: string, name: string, from: number): number {
    const token = new RegExp(
        String.raw`\\(begin|end)\s*\{${escapeRegExp(name)}\}`,
        'g'
    );
    token.lastIndex = from;
    let depth = 1;
    for (let found = token.exec(code); found; found = token.exec(code)) {
        depth += found[1] === 'begin' ? 1 : -1;
        if (depth === 0) {
            return found.index;
        }
    }
    return -1;
}

/* ------------------------------------------------------------------ */
/* GH-433: #1 внутри слайда beamer без [fragile]                      */
/* ------------------------------------------------------------------ */

const FRAME_PARAMETER_ERROR =
    /Illegal parameter number in definition of \\(?:iterate|beamer@doifinframe)/;
/** \begin{frame}<1->[<+->][t]: показы, показы по умолчанию и параметры */
const FRAME_BEGIN =
    /\\begin\s*\{frame\}(?:\s*<[^>]*>)?(?:\s*\[<[^\]]*\])?(\s*\[([^\]]*)\])?/g;

/** Слайды, в которых стоит #1, а параметра fragile нет: конец \begin{frame} и параметры */
function framesWithParameters(
    code: string
): { at: number; end: number; options: string | null }[] {
    return Array.from(code.matchAll(FRAME_BEGIN)).flatMap((frame) => {
        const from = frame.index + frame[0].length;
        const close = environmentEnd(code, 'frame', from);
        const body = code.slice(from, close < 0 ? code.length : close);
        return /#[1-9]/.test(body) &&
            !/\b(?:fragile|containsverbatim)\b/.test(frame[2] ?? '')
            ? [{ at: frame.index, end: from, options: frame[2] ?? null }]
            : [];
    });
}

/** Исправление GH-433: слайдам с #1 дописывается параметр fragile */
export const addFragile = (text: string): string =>
    insertAt(
        text,
        framesWithParameters(latexCode(text)).map(({ end, options }) =>
            options === null
                ? { at: end, text: '[fragile]' }
                : {
                      at: end - 1,
                      text: options.trim() ? ',fragile' : 'fragile',
                  }
        )
    );

/* ------------------------------------------------------------------ */
/* GH-433: $…$ в своей команде, которая стоит в формуле               */
/* ------------------------------------------------------------------ */

/** Формулы $…$ в теле макроса: смещения от начала тела */
const inlineFormulas = (body: string): [number, number][] => {
    const { ranges, unclosed } = scanMath(body);
    return unclosed.length > 0
        ? []
        : ranges.filter(
              ([from]) => body[from] === '$' && body[from + 1] !== '$'
          );
};

function mathDollarInMacro(sources: LatexSource[]): LatexHint | null {
    const broken = sources.flatMap((source) =>
        macroDefinitions(source.text)
            .filter(
                ({ command, bodyStart, bodyEnd }) =>
                    inlineFormulas(source.text.slice(bodyStart, bodyEnd))
                        .length > 0 && usedInFormula(sources, command)
            )
            .map((definition) => ({ definition, source }))
    );
    const [first] = broken;
    return first
        ? {
              kind: 'math_dollar_in_macro',
              fix: 'dollars_to_ensuremath',
              commands: broken.map(({ definition }) => definition.command),
              ...placeOf(first.source, first.definition.at),
          }
        : null;
}

/** Стоит ли макрос в формуле, но не в \text{…} внутри неё */
function usedInFormula(sources: LatexSource[], command: string): boolean {
    const use = new RegExp(String.raw`\\${command}(?![A-Za-z@])`, 'g');
    return sources.some(({ text }) => {
        const inMath = rangeTest(mathRanges(text));
        const inText = rangeTest(textGroupRanges(text));
        return Array.from(text.matchAll(use)).some(
            ({ index }) => inMath(index) && !inText(index)
        );
    });
}

/** Исправление GH-433: $…$ в теле этих макросов становится \ensuremath{…} */
export function dollarsToEnsuremath(text: string, commands: string[]): string {
    return macroDefinitions(latexCode(text))
        .filter(({ command }) => commands.includes(command))
        .flatMap(({ bodyStart, bodyEnd }) =>
            inlineFormulas(text.slice(bodyStart, bodyEnd)).map(
                ([from, to]) => ({ at: bodyStart + from, end: bodyStart + to })
            )
        )
        .reverse()
        .reduce(
            (result, { at, end }) =>
                `${result.slice(0, at)}\\ensuremath{${result.slice(at + 1, end - 1)}}${result.slice(end)}`,
            text
        );
}

/* ------------------------------------------------------------------ */
/* GH-433: стиль для старой сборки через dvips                        */
/* ------------------------------------------------------------------ */

const DVIPS_ERROR = /Wrong DVI mode driver option [`']dvips'/;
const DVIPS_OPTION =
    /\\(?:usepackage|RequirePackage|documentclass)\s*\[[^\]]*\bdvips\b[^\]]*\]/;
const PACKAGE_FILE = /\.(?:sty|cls)$/i;

/**
 * Опция dvips в сегменте или в файле стиля проекта. На файл указывают ошибки
 * рядом (Option clash), а без них единственный стиль проекта
 */
function dvipsHint(
    sources: LatexSource[],
    errors: CompileErrorResult[],
    files: readonly string[]
): LatexHint | null {
    if (!has(latexMessages(errors), DVIPS_ERROR)) {
        return null;
    }
    const own = firstMatch(sources, DVIPS_OPTION);
    if (own) {
        return { kind: 'dvips_option', fix: 'remove_dvips', ...own };
    }
    const styles = files.filter((file) => PACKAGE_FILE.test(file));
    const reported = styles.find((file) =>
        errors.some(
            ({ payload }) =>
                withoutLeadingSlash(payload.latexFile ?? '') ===
                withoutLeadingSlash(file)
        )
    );
    const file = reported ?? (styles.length === 1 ? styles[0] : undefined);
    return {
        kind: 'dvips_option',
        ...(file ? { fix: 'open_file' as const, file } : {}),
    };
}

/** Исправление GH-433: опция dvips уходит, пустые [] тоже */
export function removeDvips(text: string): string {
    return Array.from(latexCode(text).matchAll(globalOf(DVIPS_OPTION)))
        .reverse()
        .reduce((result, { 0: found, index }) => {
            const open = found.indexOf('[');
            const kept = found
                .slice(open + 1, -1)
                .split(',')
                .filter((option) => option.trim() !== 'dvips');
            const options = kept.length > 0 ? `[${kept.join(',')}]` : '';
            return `${result.slice(0, index)}${found.slice(0, open)}${options}${result.slice(index + found.length)}`;
        }, text);
}

/* ------------------------------------------------------------------ */
/* GH-433: $$…$$ внутри \fbox                                         */
/* ------------------------------------------------------------------ */

/** \fbox{$$…$$}: внутри рамки $$ это пустая формула, а сама формула остаётся текстом */
function boxedDisplays(
    code: string
): { at: number; end: number; body: [number, number] }[] {
    return Array.from(code.matchAll(/\\fbox\s*\{\s*\$\$/g)).flatMap((match) => {
        const from = match.index + match[0].length;
        const close = groupEnd(code, code.indexOf('{', match.index));
        const inner = code.slice(from, close < 0 ? from : close).trimEnd();
        return inner.endsWith('$$') && !inner.slice(0, -2).includes('$')
            ? [
                  {
                      at: match.index,
                      end: close + 1,
                      body: [from, from + inner.length - 2] as [number, number],
                  },
              ]
            : [];
    });
}

/** Рамка на строке ошибки. explains: какие ошибки она объясняет, у остальных своя причина */
function boxedDisplayHint(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): {
    hint: LatexHint;
    explains: (error: CompileErrorResult) => boolean;
} | null {
    for (const source of sources) {
        for (const { at, end } of boxedDisplays(source.text)) {
            const explains = (error: CompileErrorResult) =>
                errorPlaces([error], MATH_MODE_ERROR).some(
                    ({ segment, line }) =>
                        segment === source.index + 1 &&
                        line >= lineAt(source, at) &&
                        line <= lineAt(source, end)
                );
            if (errors.some(explains)) {
                return {
                    hint: {
                        kind: 'display_math_in_box',
                        fix: 'fbox_to_boxed',
                        ...placeOf(source, at),
                    },
                    explains,
                };
            }
        }
    }
    return null;
}

/** Исправление GH-433: \fbox{$$…$$} становится \[ \boxed{…} \] */
export const fboxToBoxed = (text: string): string =>
    boxedDisplays(latexCode(text))
        .reverse()
        .reduce(
            (result, { at, end, body: [from, to] }) =>
                `${result.slice(0, at)}\\[ \\boxed{${result.slice(from, to).trim()}} \\]${result.slice(end)}`,
            text
        );

/** \boxed описан в amsmath: своей преамбуле без него пакет нужно добавить */
export const needsAmsmath = (segments: Segment[]): boolean =>
    !providesTextCommand(segments);

/* ------------------------------------------------------------------ */
/* GH-438: картинка через \input                                      */
/* ------------------------------------------------------------------ */

const IMAGE_INPUT =
    /\\(?:input|include)\s*\{([^{}]+\.(?:png|jpe?g|gif|bmp|webp|svg|eps|pdf))\s*\}/gi;
const IMAGE_FILE = /\.(?:png|jpe?g|gif|bmp|webp|svg|eps|pdf)$/i;

/** Картинку TeX читает как текст: сотни ошибок из неё ничего не объясняют */
const isInsideImage = (error: CompileErrorResult): boolean =>
    IMAGE_FILE.test(error.payload.latexFile ?? '');

function imageInput(sources: LatexSource[]): LatexHint | null {
    for (const source of sources) {
        const [found] = source.text.matchAll(IMAGE_INPUT);
        if (found) {
            return {
                kind: 'image_input',
                fix: 'input_to_includegraphics',
                file: found[1].trim(),
                ...placeOf(source, found.index),
            };
        }
    }
    return null;
}

/** Исправление GH-438: \input{fig.png} становится \includegraphics{fig.png} */
export const inputToIncludegraphics = (text: string): string =>
    Array.from(latexCode(text).matchAll(IMAGE_INPUT))
        .reverse()
        .reduce(
            (result, { 0: found, 1: file, index }) =>
                `${result.slice(0, index)}\\includegraphics{${file.trim()}}${result.slice(index + found.length)}`,
            text
        );

/** \includegraphics описан в graphicx: своей преамбуле без него пакет нужно добавить */
export const needsGraphicx = (segments: Segment[]): boolean => {
    const sources = latexSources(segments);
    return (
        hasOwnPreamble(segments) &&
        !usesPackage(sources, 'graphicx') &&
        !sources.some(({ text }) => TIKZ_LOADED.test(text))
    );
};

/* ------------------------------------------------------------------ */
/* GH-428: \end{document} в подключённом файле                        */
/* ------------------------------------------------------------------ */

const END_DOCUMENT = /\\end\s*\{document\}/;

/**
 * Файл не целый документ, а его \end{document} кончает всю сборку: то, что в
 * сегментах стоит после \input, молча пропадает из PDF
 */
export const hasStrayDocumentEnd = (text: string): boolean => {
    const code = latexCode(text);
    return (
        END_DOCUMENT.test(code) &&
        !BEGIN_DOCUMENT.test(code) &&
        !DOCUMENT_CLASS.test(code)
    );
};

/** Файлы .tex проекта, которые подключают LaTeX-сегменты */
export const includedTexFiles = (
    segments: Segment[],
    files: readonly string[]
): string[] => [
    ...new Set(
        latexSources(segments).flatMap(({ text }) =>
            Array.from(text.matchAll(INCLUDED_FILE)).flatMap((match) => {
                const file = projectTexFile(match[1], files);
                return file ? [file] : [];
            })
        )
    ),
];

function includedEndDocument(
    sources: LatexSource[],
    files: readonly string[]
): LatexHint | null {
    for (const source of sources) {
        for (const match of source.text.matchAll(INCLUDED_FILE)) {
            const file = projectTexFile(match[1], files);
            if (file) {
                return {
                    kind: 'included_end_document',
                    fix: 'open_file',
                    file,
                    ...placeOf(source, match.index),
                };
            }
        }
    }
    return null;
}

/* ------------------------------------------------------------------ */
/* GH-435: символы, до которых сборка не дошла                        */
/* ------------------------------------------------------------------ */

/** После стольких ошибок TeX бросает документ, и о символах дальше не говорит */
const TEX_ERROR_LIMIT = 100;

/** Буквы и знаки, которые pdfLaTeX с utf8 печатает сам */
const PRINTED_BY_PDFLATEX =
    /[\u0080-\u017F\u0400-\u04FF\u2010-\u2027\u202F\u2030-\u203A\u20AC\u2116\u2122]/;
const DECLARED_CHARACTER =
    /\\DeclareUnicodeCharacter\s*\{([0-9A-Fa-f]+)\}|\\newunicodechar\s*\{([^}])\}/gu;

/**
 * GH-435: сборка с сотней ошибок до конца документа не доходит, и символы
 * ниже всплывали новой пачкой после каждого исправления. Ищем их в тексте
 * после последнего символа, который TeX назвал: всё, что выше, он уже прочёл
 */
function unreachedCharacters(
    sources: LatexSource[],
    reported: string[],
    errorCount: number,
    header: string | undefined
): string[] {
    const named = new Set(reported);
    const chars = sources.flatMap((source) =>
        Array.from(
            source.text.matchAll(/[\u0080-\u{10FFFF}]/gu),
            ([char]) => char
        )
    );
    const met = chars.filter((char) => named.has(char)).length;
    // повторы одного символа сервер отдаёт одной ошибкой, а TeX считает каждый
    if (Math.max(met, errorCount) < TEX_ERROR_LIMIT) {
        return [];
    }
    const last = Math.max(...reported.map((char) => chars.indexOf(char)));
    const declared = new Set(
        [header ?? '', ...sources.map(({ text }) => text)].flatMap((text) =>
            Array.from(text.matchAll(DECLARED_CHARACTER), (match) =>
                match[1]
                    ? String.fromCodePoint(parseInt(match[1], 16))
                    : match[2]
            )
        )
    );
    const seen = new Set(chars.slice(0, last + 1));
    return [...new Set(chars.slice(last + 1))].filter(
        (char) =>
            !seen.has(char) &&
            !declared.has(char) &&
            !PRINTED_BY_PDFLATEX.test(char) &&
            !isCombiningMark(char)
    );
}

/** Стоят ли эти символы на разных строках */
function onSeveralLines(sources: LatexSource[], pattern: RegExp): boolean {
    const places = new Set(
        sources.flatMap((source) =>
            Array.from(source.text.matchAll(globalOf(pattern)), ({ index }) => {
                const { segment, line } = placeOf(source, index);
                return `${segment}:${line}`;
            })
        )
    );
    return places.size > 1;
}

/**
 * GH-364: подробности подсказки для аналитики: что за случай, есть ли
 * кнопка, где он в коде и о чём он. Тексты кода и имена файлов не уходят,
 * только числа и названия пакетов и окружений
 */
export function latexHintDetails(
    hint: LatexHint
): Record<string, string | number | boolean> {
    return {
        kind: hint.kind,
        has_fix: Boolean(hint.fix),
        ...(hint.fix ? { fix: hint.fix } : {}),
        ...(hint.segment != null ? { segment: hint.segment } : {}),
        ...(hint.line != null ? { line: hint.line } : {}),
        ...(hint.chars ? { char_count: hint.chars.length } : {}),
        ...(hint.unknownChars
            ? { unknown_char_count: hint.unknownChars.length }
            : {}),
        ...(hint.environment ? { environment: hint.environment } : {}),
        ...(hint.package ? { package: hint.package } : {}),
        ...(hint.file ? { file_extension: fileExtensionOf(hint.file) } : {}),
    };
}

const fileExtensionOf = (file: string): string => {
    const name = file.slice(file.lastIndexOf('/') + 1);
    const dot = name.lastIndexOf('.');
    return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase();
};

/** Часть текста подсказки. place ведёт в код, code показывается моноширинным шрифтом */
export type LatexHintPart =
    | { kind: 'text' | 'code'; text: string }
    | { kind: 'place'; text: string; segment: number; line: number };

/** GH-435: длинный список символов занимал пол-экрана, а исправляет их одна кнопка */
const SHOWN_CHARACTERS = 12;

/** Какой из текстов подходит случаю: с кнопкой, без неё или с символами, которых она не знает */
function hintText(hint: LatexHint, texts: Translations['latex_hints']): string {
    const { kind, unknownChars } = hint;
    switch (kind) {
        case 'unicode_character': {
            const text: 'unicode_character' | `unicode_character_${string}` =
                !hint.fix
                    ? 'unicode_character_no_button'
                    : unknownChars?.length
                      ? 'unicode_character_partly'
                      : 'unicode_character';
            // GH-416: под pdfLaTeX написанную преамбулу XeLaTeX только испортит
            return texts[
                (hint.writtenForPdflatex
                    ? `${text}_pdflatex`
                    : text) as 'unicode_character'
            ];
        }
        case 'missing_glyph':
            return !hint.fix
                ? texts.missing_glyph_no_button
                : unknownChars?.length
                  ? texts.missing_glyph_partly
                  : texts.missing_glyph;
        case 'combining_mark':
            return hint.fix
                ? texts.combining_mark
                : texts.combining_mark_no_button;
        case 'truncated_code':
            return hint.withoutDocumentEnd
                ? texts.truncated_code_no_end
                : texts.truncated_code;
        case 'file_in_folder':
            return hint.suggestion?.includes('/')
                ? texts.file_in_folder
                : texts.file_in_root;
        case 'dvips_option':
            return hint.file
                ? texts.dvips_option_file
                : hint.segment != null
                  ? texts.dvips_option
                  : texts.dvips_option_unknown;
        default:
            return texts[kind];
    }
}

/** Имена и код из подсказки на местах {environment}, {command} и других. Скобки LaTeX остаются */
export function fillHintText(template: string, hint: LatexHint): string {
    const values = new Map([
        ['segment', String(hint.segment ?? '')],
        ['environment', hint.environment ?? ''],
        ['count', String(hint.count ?? '')],
        ['passed', String(hint.passed ?? '')],
        ['command', hint.command ?? ''],
        ['file', hint.file ?? ''],
        ['suggestion', hint.suggestion ?? ''],
        [
            'folder',
            hint.suggestion?.slice(0, hint.suggestion.lastIndexOf('/')) ?? '',
        ],
        ['package', hint.package ?? ''],
        [
            'commands',
            (hint.commands ?? []).map((command) => `\\${command}`).join(', '),
        ],
    ]);
    return template.replace(
        /\{(\w+)\}/g,
        (whole, name: string) => values.get(name) ?? whole
    );
}

/**
 * GH-439: текст подсказки по частям. Код в словаре стоит в `апострофах`, а
 * место ({place}) подставляется, если оно известно. Сначала текст режется, а
 * потом в части встают имена и код человека: в них бывает что угодно
 */
export function latexHintParts(
    hint: LatexHint,
    texts: Translations['latex_hints']
): LatexHintPart[] {
    const { segment, line } = hint;
    const hasPlace = segment != null && line != null;
    const emoji =
        hint.fix === 'replace_unicode' &&
        (hint.chars ?? []).some((char) => unicodePiece(char) === 'drop');
    const text = [
        hintText(hint, texts),
        ...(emoji ? [texts.unicode_emoji_removed] : []),
    ].join(' ');
    const template = hasPlace
        ? text
        : text.replace(/\s*\(\{place\}\)|（\{place\}）/, '');
    const fill = (text: string) => fillHintText(text, hint);
    const characters = (chars: string[]): LatexHintPart[] => {
        const rest = chars.length - SHOWN_CHARACTERS;
        return [
            {
                kind: 'code',
                text: chars
                    .slice(0, SHOWN_CHARACTERS)
                    .map(displayChar)
                    .join(' '),
            },
            ...(rest > 0
                ? [
                      {
                          kind: 'text' as const,
                          text: texts.more_chars.replace(
                              '{count}',
                              String(rest)
                          ),
                      },
                  ]
                : []),
        ];
    };
    return template
        .split('`')
        .flatMap((piece, index): LatexHintPart[] =>
            index % 2 === 1
                ? [{ kind: 'code', text: fill(piece) }]
                : piece
                      .split(/(\{place\}|\{chars\}|\{unknown\})/)
                      .flatMap((text): LatexHintPart[] => {
                          if (text === '{chars}') {
                              return characters(hint.chars ?? []);
                          }
                          if (text === '{unknown}') {
                              return characters(hint.unknownChars ?? []);
                          }
                          if (text === '{place}') {
                              return hasPlace
                                  ? [
                                        {
                                            kind: 'place',
                                            segment,
                                            line,
                                            text: (hint.severalPlaces
                                                ? texts.place_first
                                                : texts.place
                                            )
                                                .replace(
                                                    '{segment}',
                                                    String(segment)
                                                )
                                                .replace(
                                                    '{line}',
                                                    String(line)
                                                ),
                                        },
                                    ]
                                  : [];
                          }
                          return [{ kind: 'text', text: fill(text) }];
                      })
        )
        .filter(({ text }) => text !== '');
}

/** Текст подсказки одной строкой */
export const describeLatexHint = (
    hint: LatexHint,
    texts: Translations['latex_hints']
): string =>
    latexHintParts(hint, texts)
        .map(({ text }) => text)
        .join('');

/* ------------------------------------------------------------------ */
/* GH-458: функция в степени без скобок                               */
/* ------------------------------------------------------------------ */

const MISSING_OPEN_BRACE = /Missing \{ inserted/;
/** Их пишут и одним словом: x_\max. Соседняя буква к ним не относится */
const LIMIT_NAMES = new Set(
    'max min sup inf lim limsup liminf det dim ker gcd deg hom arg Pr'.split(
        ' '
    )
);
const FUNCTION_NAMES = new Set([
    ...LIMIT_NAMES,
    ...(
        'sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh coth log ln lg exp ' +
        'tg ctg arctg arcctg sh ch th cth'
    ).split(' '),
]);
/** Сколько групп {…} берёт команда. \frac, \text и \mathrm в степени работают и без скобок */
const SCRIPT_ARGUMENTS = new Map([
    ...(
        'sqrt operatorname overline underline vec hat bar tilde dot ddot acute grave check ' +
        'breve mathring widehat widetilde overrightarrow boldsymbol bm mbox'
    )
        .split(' ')
        .map((name): [string, number] => [name, 1]),
    ...'dfrac tfrac binom dbinom tbinom'
        .split(' ')
        .map((name): [string, number] => [name, 2]),
]);

interface BareScript {
    /** Что взять в скобки: команда со своим аргументом */
    at: number;
    end: number;
    mark: string;
    command: string;
}

/** Где кончается то, что стоит в степени: команда name, прочитанная до from */
function scriptContentEnd(code: string, name: string, from: number): number {
    const skip = (pattern: RegExp, at: number) =>
        at + (pattern.exec(code.slice(at, at + 80))?.[0].length ?? 0);
    const groups = SCRIPT_ARGUMENTS.get(name);
    if (groups) {
        let end = skip(/^\s*\[[^\]]*\]/, from);
        for (let index = 0; index < groups; index++) {
            const open = skip(/^\s*/, end);
            end =
                code[open] === '{'
                    ? groupEnd(code, open) + 1
                    : skip(/^(?:\\[A-Za-z]+|[^\s{}$&\\])/, open);
        }
        return end;
    }
    // \sin^2 x: степень самой функции
    const power = LIMIT_NAMES.has(name) ? -1 : scriptEnd(code, from);
    const end = power > 0 ? power : from;
    if (code[end] === '{') {
        return groupEnd(code, end) + 1;
    }
    if (code[end] === '(') {
        const close = /^\([^()$\n]*(?:\([^()$\n]*\)[^()$\n]*)*\)/;
        return skip(close, end);
    }
    return LIMIT_NAMES.has(name)
        ? end
        : skip(/^[ \t]*(?:\\[A-Za-z]+|[A-Za-z0-9])/, end);
}

function bareScripts(code: string): BareScript[] {
    const inMath = rangeTest([
        ...mathRanges(code),
        // тело своей команды тоже станет формулой
        ...macroDefinitions(code).map(
            ({ bodyStart, bodyEnd }): [number, number] => [bodyStart, bodyEnd]
        ),
    ]);
    return Array.from(
        code.matchAll(/([_^])[ \t]*\\([A-Za-z]+)(?![A-Za-z@])/g)
    ).flatMap((match) => {
        const [whole, mark, name] = match;
        if (
            !(FUNCTION_NAMES.has(name) || SCRIPT_ARGUMENTS.has(name)) ||
            !inMath(match.index) ||
            !isLineBreakAt(code, match.index)
        ) {
            return [];
        }
        const at = match.index + whole.length - name.length - 1;
        const end = scriptContentEnd(code, name, at + name.length + 1);
        return end > at ? [{ at, end, mark, command: `\\${name}` }] : [];
    });
}

function functionInScript(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint | null {
    const lines = errorLinesOf(errors, MISSING_OPEN_BRACE);
    const found = nearestToErrors(
        sources,
        sources.flatMap((source) =>
            bareScripts(source.text).map((script) => ({
                ...placeOf(source, script.at),
                mark: script.mark,
                command: script.command,
                content: source.text.slice(script.at, script.end),
            }))
        ),
        lines
    );
    return found && has(latexMessages(errors), MISSING_OPEN_BRACE)
        ? {
              kind: 'function_in_script',
              fix: 'brace_scripts',
              command: found.command,
              suggestion: `${found.mark}{${
                  found.content.length > 30 || found.content.includes('\n')
                      ? `${found.command}…`
                      : found.content
              }}`,
              segment: found.segment,
              line: found.line,
          }
        : null;
}

/** Исправление GH-458: 2^\sin{x} становится 2^{\sin{x}} */
export const braceScripts = (text: string): string =>
    insertAt(
        text,
        bareScripts(latexCode(text)).flatMap(({ at, end }) => [
            { at, text: '{' },
            { at: end, text: '}' },
        ])
    );

/* ------------------------------------------------------------------ */
/* GH-458: лишняя } в формуле                                         */
/* ------------------------------------------------------------------ */

const EXTRA_BRACE_IN_MATH = /Extra \}, or forgotten \$/;

/** Чем открыта формула: в примере рядом со скобкой это ни к чему */
const MATH_OPENER = /^(?:\$\$?|\\[([]|\\begin\s*\{[^}]*\})\s*/;

/** Скобки }, которым в своей формуле нет пары, и несколько знаков перед ними: в длинной формуле скобку иначе не найти */
const extraBraces = (code: string): { at: number; example: string }[] =>
    mathRanges(code).flatMap(([from, to]) => {
        const formula = code.slice(from, to);
        const start = MATH_OPENER.exec(formula)?.[0].length ?? 0;
        const extra: { at: number; example: string }[] = [];
        let depth = 0;
        for (let at = start; at < formula.length; at++) {
            if (formula[at] === '\\') {
                at++;
            } else if (formula[at] === '{') {
                depth++;
            } else if (formula[at] === '}' && --depth < 0) {
                depth = 0;
                extra.push({
                    at: from + at,
                    example: formula
                        .slice(Math.max(start, at - 10), at + 1)
                        .replace(/^[^]*\n/, '')
                        .trimStart(),
                });
            }
        }
        return extra;
    });

function extraBraceInMath(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint | null {
    if (!has(latexMessages(errors), EXTRA_BRACE_IN_MATH)) {
        return null;
    }
    const found = nearestToErrors(
        sources,
        sources.flatMap((source) =>
            extraBraces(source.text).map(({ at, example }) => ({
                ...placeOf(source, at),
                command: example,
            }))
        ),
        errorLinesOf(errors, EXTRA_BRACE_IN_MATH)
    );
    return found ? { kind: 'extra_brace_in_math', ...found } : null;
}

/* ------------------------------------------------------------------ */
/* GH-458: \n из кода программы                                       */
/* ------------------------------------------------------------------ */

const CODE_NEWLINE = /\\n(?![A-Za-z@])/;
/** \r и \t в LaTeX это знаки над буквой: \r{a}. Рядом с \n это тоже код */
const CODE_ESCAPE = /\\(?:n(?![A-Za-z@])|[rt](?![A-Za-z@{]))/g;

function codeEscapes(code: string): { at: number }[] {
    let start = 0;
    return code.split('\n').flatMap((line) => {
        const from = start;
        start += line.length + 1;
        return CODE_NEWLINE.test(line)
            ? Array.from(line.matchAll(CODE_ESCAPE), ({ index }) => ({
                  at: from + index,
              })).filter(({ at }) => isLineBreakAt(code, at))
            : [];
    });
}

/** Исправление GH-458: \n из кода становится \textbackslash n, соседний \r тоже */
export const escapeCodeEscapes = (text: string): string =>
    codeEscapes(latexCode(text)).reduceRight(
        (result, { at }) =>
            `${result.slice(0, at)}\\textbackslash ${result.slice(at + 1)}`,
        text
    );

/* ------------------------------------------------------------------ */
/* GH-458: проверка пустого аргумента через &                         */
/* ------------------------------------------------------------------ */

const EMPTY_CHECK_ERROR = /Extra alignment tab|Incomplete \\ifx/;
const EMPTY_CHECK = /\\ifx\s*&\s*(#+\d)\s*&/g;
const withoutAmpersand = (parameter: string) =>
    `\\if\\relax\\detokenize{${parameter}}\\relax`;

function ampersandCheck(sources: LatexSource[]): LatexHint | null {
    for (const source of sources) {
        const [found] = source.text.matchAll(EMPTY_CHECK);
        if (found) {
            return {
                kind: 'empty_check_in_table',
                fix: 'replace_empty_check',
                command: found[0],
                suggestion: withoutAmpersand(found[1]),
                ...placeOf(source, found.index),
            };
        }
    }
    return null;
}

/** Исправление GH-458: \ifx&#1& становится \if\relax\detokenize{#1}\relax */
export const replaceEmptyChecks = (text: string): string =>
    Array.from(latexCode(text).matchAll(EMPTY_CHECK)).reduceRight(
        (result, { 0: found, 1: parameter, index }) => {
            const rest = result.slice(index + found.length);
            // буква сразу за \relax продолжила бы имя команды
            const glue = /^[A-Za-z]/.test(rest) ? ' ' : '';
            return `${result.slice(0, index)}${withoutAmpersand(parameter)}${glue}${rest}`;
        },
        text
    );

/* ------------------------------------------------------------------ */
/* GH-462: стиль списка литературы, слайд в слайде                    */
/* ------------------------------------------------------------------ */

const NO_BIBLIOGRAPHY_STYLE = /found no \\bibstyle command/;
const BIBLIOGRAPHY = /\\bibliography\s*\{/;

function bibliographyWithoutStyle(sources: LatexSource[]): LatexHint {
    const place = firstMatch(sources, BIBLIOGRAPHY);
    return {
        kind: 'bibliography_style_missing',
        // у natbib со ссылками «автор, год» свой стиль
        suggestion: usesPackage(sources, 'natbib') ? 'plainnat' : 'plain',
        ...(place ? { fix: 'add_bibliography_style' as const, ...place } : {}),
    };
}

/** Исправление GH-462: \bibliographystyle встаёт строкой перед \bibliography. null, если её в сегменте нет */
export function addBibliographyStyle(
    text: string,
    style: string
): string | null {
    const at = latexCode(text).search(BIBLIOGRAPHY);
    return at < 0
        ? null
        : insertLine(text, at, `\\bibliographystyle{${style}}`);
}

/** Слайд, внутри которого начат другой: место внешнего */
function nestedFrame(sources: LatexSource[]): CodePlace | null {
    const open: CodePlace[] = [];
    for (const source of sources) {
        for (const token of source.text.matchAll(ENVIRONMENT_TOKEN)) {
            const [, kind, name] = token;
            if (name.trim() !== 'frame') {
                continue;
            }
            if (kind === 'end') {
                open.pop();
            } else if (open.length > 0) {
                return open[0];
            } else {
                open.push(placeOf(source, token.index));
            }
        }
    }
    return null;
}

/* ------------------------------------------------------------------ */
/* GH-462: ударение в русском слове                                   */
/* ------------------------------------------------------------------ */

/** Команды текста для знаков над буквой: русскую букву они принимают, команды формул нет */
const TEXT_ACCENTS: Record<string, string> = {
    '\u0300': '\\`',
    '\u0301': "\\'",
    '\u0302': '\\^',
    '\u0303': '\\~',
    '\u0304': '\\=',
    '\u0306': '\\u',
    '\u0307': '\\.',
    '\u0308': '\\"',
    '\u030A': '\\r',
    '\u030B': '\\H',
    '\u030C': '\\v',
};

/** ы со знаком ударения это \'{ы}. null, если буква не русская или знак незнакомый */
function accentedCyrillic(base: string, marks: string): string | null {
    if (!CYRILLIC.test(base)) {
        return null;
    }
    let result = base;
    for (const mark of marks) {
        const command = TEXT_ACCENTS[mark];
        if (!command) {
            return null;
        }
        result = `${command}{${result}}`;
    }
    return result;
}

/** Слово с ударением и как его написать, если знаки стоят только над русскими буквами */
function stressedWord(sources: LatexSource[], chars: string[]): string | null {
    let example: string | null = null;
    for (const { text } of sources) {
        for (const { 0: found, 1: base, 2: marks, index } of text.matchAll(
            /(\P{M})(\p{M}+)/gu
        )) {
            if (![...marks].some((mark) => chars.includes(mark))) {
                continue;
            }
            const accented = accentedCyrillic(base, marks);
            if (!accented) {
                return null;
            }
            const before = /[\p{L}\p{M}]*$/u.exec(text.slice(0, index))?.[0];
            const after = /^[\p{L}\p{M}]*/u.exec(
                text.slice(index + found.length)
            )?.[0];
            example ??= `${before}${accented}${after}`;
        }
    }
    return example;
}

/* ------------------------------------------------------------------ */
/* GH-406: Markdown в LaTeX-сегменте и код, обрезанный с начала       */
/* ------------------------------------------------------------------ */

/** LaTeX-сегменты с признаками Markdown, на которых сборка упала */
function markdownSegments(
    sources: LatexSource[],
    errors: CompileErrorResult[]
): LatexHint[] {
    return sources.flatMap((source) => {
        const at = markdownSignAt(source.text);
        return at >= 0 &&
            errors.some(
                ({ code, payload }) =>
                    code === CompileError.LATEX_ERROR &&
                    !payload.latexFile &&
                    payload.segmentId === source.index + 1
            )
            ? [
                  {
                      kind: 'markdown_in_latex' as const,
                      fix: 'make_markdown' as const,
                      ...placeOf(source, at),
                  },
              ]
            : [];
    });
}

/**
 * Сегмент начинается с чужого \end{X}: начало кода при копировании осталось
 * за краем. Открывать окружение мог и сегмент выше
 */
function codeCutAtStart(sources: LatexSource[]): LatexHint | null {
    const open: string[] = [];
    for (const source of sources) {
        const tokens = Array.from(source.text.matchAll(ENVIRONMENT_TOKEN));
        for (const [index, token] of tokens.entries()) {
            const environment = token[2].trim();
            if (token[1] === 'begin') {
                open.push(environment);
                continue;
            }
            const at = open.lastIndexOf(environment);
            if (at >= 0) {
                open.length = at;
            } else if (index === 0 && environment !== 'document') {
                return {
                    kind: 'truncated_start',
                    environment,
                    ...placeOf(source, token.index),
                };
            }
        }
    }
    return null;
}

/** Что ещё находится в обрезанном сегменте: это следствия, и чинить их по одному незачем */
const CUT_CONSEQUENCES = new Set<LatexHintKind>([
    'ampersand_in_text',
    'unclosed_math',
    'math_command_in_text',
    'script_outside_math',
    'unescaped_underscore',
    'unbalanced_braces',
    'unclosed_environment',
]);
