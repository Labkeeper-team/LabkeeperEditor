import type { ProjectType, Segment, SegmentType } from '../../model/domain.ts';
import { latexCode } from './latexHints.ts';

/**
 * GH-230: что значит файл, вставленный или перетащенный в сегмент. Раньше
 * любой файл уходил на сервер, а в сегмент попадало то, что подвернётся:
 * в «Вычисление» .tex становился вызовом load_csv и падал при выполнении, а
 * в LaTeX и Маркдаун вместо файла вставлялись пустые строки
 *
 * - картинка: в каждом из трёх сегментов своей разметкой;
 * - таблица .csv: в «Вычисление» вызовом load_csv;
 * - файл .tex: в LaTeX-сегмент проекта LaTeX командой \input. Сервер кладёт
 *   файлы проекта рядом с main.tex, так подключают свои файлы и шаблоны.
 *   В проекте Markdown LaTeX не компилируется, и \input там не сработает
 *
 * Остальное в сегмент не вставляется: файл не загружается, а человек узнаёт,
 * что сюда можно вставить
 */
export type SegmentFileKind =
    | 'image'
    | 'csv'
    | 'tex'
    /**
     * GH-328: класс, пакет, стиль библиографии, библиография, скрипт. В текст
     * они не вставляются, а ложатся в проект под своим именем: так документ
     * на классе вуза находит его
     */
    | 'project_file';

const PROJECT_FILE_EXTENSIONS = ['cls', 'sty', 'bst', 'bib', 'py'];

const extensionOf = (fileName: string): string => {
    const dot = fileName.lastIndexOf('.');
    return dot < 0 ? '' : fileName.slice(dot + 1).toLowerCase();
};

export function segmentFileKind(
    fileName: string,
    mimeType: string
): SegmentFileKind | null {
    if (mimeType.startsWith('image/')) {
        return 'image';
    }
    const extension = extensionOf(fileName);
    if (extension === 'csv') {
        return 'csv';
    }
    if (extension === 'tex') {
        return 'tex';
    }
    if (PROJECT_FILE_EXTENSIONS.includes(extension)) {
        return 'project_file';
    }
    return null;
}

/** Какие файлы примет сегмент. Пустой список значит, что файл сюда не вставить вовсе */
export function segmentAcceptedFileKinds(
    segmentType: SegmentType | undefined,
    projectType: ProjectType
): SegmentFileKind[] {
    switch (segmentType) {
        case 'md':
            return ['image'];
        case 'latex':
            return projectType === 'latex'
                ? ['image', 'tex', 'project_file']
                : ['image'];
        case 'computational':
            return ['image', 'csv'];
        default:
            return [];
    }
}

/**
 * Разметка для уже загруженного файла. url это адрес из ответа загрузки,
 * fileName имя, под которым файл лежит в проекте
 */
export function segmentFileSnippet(
    kind: SegmentFileKind,
    segmentType: SegmentType | undefined,
    url: string,
    fileName: string
): string {
    if (kind === 'csv') {
        return `load_csv("${fileName}")`;
    }
    if (kind === 'tex') {
        return `\\input{${fileName}}`;
    }
    if (kind === 'project_file') {
        return '';
    }
    switch (segmentType) {
        case 'md':
            return `!['image.png'](${url})`;
        case 'latex':
            return `\\begin{center}
\\includegraphics{${url}}
\\end{center}`;
        default:
            return `image("${url}")`;
    }
}

/**
 * GH-289: аргументы, которые ждут адрес картинки, по тексту до курсора: фигурные
 * скобки \includegraphics (с необязательными [параметрами]) и круглые скобки
 * картинки Markdown. Закрывающей скобки между началом аргумента и курсором нет
 */
const IMAGE_ARGUMENT_BEFORE_CURSOR: Partial<Record<SegmentType, RegExp>> = {
    latex: /\\includegraphics\*?\s*(?:\[[^\]]*\]\s*)?\{[^{}]*$/,
    md: /!\[[^\]]*\]\([^()\s]*$/,
};

/** Стоит ли курсор внутри аргумента, куда пишут адрес картинки */
export function isInsideImageArgument(
    segmentType: SegmentType | undefined,
    text: string,
    cursor: number
): boolean {
    const pattern = segmentType
        ? IMAGE_ARGUMENT_BEFORE_CURSOR[segmentType]
        : undefined;
    if (!pattern) {
        return false;
    }
    const at = Math.min(Math.max(cursor, 0), text.length);
    return pattern.test(text.slice(0, at));
}

/** Чем закрывается аргумент с адресом картинки */
const IMAGE_ARGUMENT_CLOSE: Partial<Record<SegmentType, string>> = {
    latex: '}',
    md: ')',
};

/**
 * GH-312: аргумент с адресом, в котором стоит курсор, или null. Аргумент
 * кончается своей скобкой, а если её нет, концом строки
 */
function imageArgumentAround(
    segmentType: SegmentType | undefined,
    text: string,
    at: number
): { value: string; end: number } | null {
    const pattern = segmentType
        ? IMAGE_ARGUMENT_BEFORE_CURSOR[segmentType]
        : undefined;
    const close = segmentType ? IMAGE_ARGUMENT_CLOSE[segmentType] : undefined;
    if (!pattern || !close || !pattern.test(text.slice(0, at))) {
        return null;
    }
    // шаблон не пускает скобок между открывающей и курсором: ближайшая и есть начало аргумента
    const open = text.lastIndexOf(segmentType === 'md' ? '(' : '{', at - 1);
    const lineEnd = text.indexOf('\n', at);
    const rest = text.slice(at, lineEnd < 0 ? text.length : lineEnd);
    const closing = rest.indexOf(close);
    const argumentEnd = closing < 0 ? at + rest.length : at + closing;
    return {
        value: text.slice(open + 1, argumentEnd),
        end: closing < 0 ? argumentEnd : argumentEnd + 1,
    };
}

/** Разметка картинки целиком: Markdown, вызов image и \includegraphics */
const IMAGE_CONSTRUCTS: Partial<Record<SegmentType, RegExp>> = {
    // адрес и подпись в пределах строки: незакрытая разметка не тянется в следующий абзац
    md: /!\[[^\]\n]*\]\([^()\n]*\)/g,
    latex: /\\includegraphics\*?\s*(?:\[[^\]]*\]\s*)?\{[^{}\n]*\}/g,
    computational: /image\(\s*"[^"\n]*"\s*\)/g,
};

/** Окружения, в которые картинку ставит и сама вставка, и шаблоны */
const IMAGE_ENVIRONMENTS = ['center', 'figure', 'figure*', 'wrapfigure'];

/**
 * \includegraphics внутри center или figure: картинка это всё окружение, а
 * если их несколько, внешнее. Иначе новая картинка встала бы внутрь той же
 * figure, между center и подписью
 */
function withEnclosingEnvironment(
    text: string,
    start: number,
    end: number
): { start: number; end: number } {
    let found = { start, end };
    for (const environment of IMAGE_ENVIRONMENTS) {
        const begin = text.lastIndexOf(`\\begin{${environment}}`, start);
        if (begin < 0 || begin >= found.start) {
            continue;
        }
        const finish = `\\end{${environment}}`;
        // окружение, закрытое до картинки, её не обнимает
        if (text.slice(begin, start).includes(finish)) {
            continue;
        }
        const close = text.indexOf(finish, end);
        if (close >= 0) {
            found = {
                start: begin,
                end: Math.max(found.end, close + finish.length),
            };
        }
    }
    return found;
}

/** Разметка картинки, внутри которой стоит курсор: на её краях вставка ничего не ломает */
function imageConstructAround(
    segmentType: SegmentType | undefined,
    text: string,
    at: number
): { start: number; end: number } | null {
    const pattern = segmentType ? IMAGE_CONSTRUCTS[segmentType] : undefined;
    if (!pattern) {
        return null;
    }
    for (const match of text.matchAll(pattern)) {
        const found = withEnclosingEnvironment(
            text,
            match.index,
            match.index + match[0].length
        );
        if (found.start < at && at < found.end) {
            return found;
        }
    }
    return null;
}

/**
 * Куда и чем лёг загруженный файл. Картинка в пустом аргументе, который ждёт
 * её адрес, встаёт одним адресом в месте курсора: целый блок с center внутри
 * \includegraphics{} давал вложенную конструкцию, и компиляция падала с
 * непонятными человеку ошибками (GH-289). GH-312: если там уже есть адрес или
 * курсор стоит где угодно внутри разметки другой картинки, новая встаёт своей
 * разметкой на строке за ней: раньше адреса склеивались в один. Остальное
 * встаёт разметкой на своей строке
 */
export function insertSegmentFile(
    kind: SegmentFileKind,
    segmentType: SegmentType | undefined,
    text: string,
    cursor: number,
    url: string,
    fileName: string
): { text: string; cursor: number; placement: SegmentFilePlacement } {
    const at = Math.min(Math.max(cursor, 0), text.length);
    const snippet = segmentFileSnippet(kind, segmentType, url, fileName);
    const placed = (
        inserted: { text: string; cursor: number },
        placement: SegmentFilePlacement
    ) => ({ ...inserted, placement });
    if (kind !== 'image') {
        return placed(insertOnOwnLine(text, at, snippet), 'cursor');
    }
    const argument = imageArgumentAround(segmentType, text, at);
    if (argument && argument.value.trim() === '') {
        return placed(
            {
                text: `${text.slice(0, at)}${url}${text.slice(at)}`,
                cursor: at + url.length,
            },
            'argument'
        );
    }
    const construct = imageConstructAround(segmentType, text, at);
    if (construct) {
        return placed(
            insertOnOwnLine(text, construct.end, snippet),
            'after_image'
        );
    }
    // адрес без закрывающей скобки: разметка кончается с аргументом
    if (argument) {
        return placed(
            insertOnOwnLine(text, argument.end, snippet),
            'after_image'
        );
    }
    return placed(insertOnOwnLine(text, at, snippet), 'cursor');
}

/** Куда легла разметка файла: в пустой аргумент, за соседней картинкой или у курсора */
export type SegmentFilePlacement = 'argument' | 'after_image' | 'cursor';

/** GH-378: выделение в сегменте в момент вставки, смещения в его тексте */
export type SegmentSelection = { from: number; to: number };

const BEGIN_DOCUMENT = /\\begin\s*\{document\}/;

/**
 * GH-319: картинка в преамбуле, до \begin{document}, роняла сборку с «Missing
 * \begin{document}». Если курсор стоит до первого \begin{document} программы
 * (в том же сегменте или в сегменте раньше), место для картинки сразу после
 * этой строки. null, если курсор уже в теле документа или своей преамбулы нет
 */
export function bodyStartIfInPreamble(
    segments: ReadonlyArray<Segment>,
    segmentIndex: number,
    cursor: number
): { segmentIndex: number; cursor: number } | null {
    for (const [index, segment] of segments.entries()) {
        if (segment.type !== 'latex') {
            continue;
        }
        // у кода без комментариев те же смещения, что у текста
        const found = BEGIN_DOCUMENT.exec(latexCode(segment.text));
        if (!found) {
            continue;
        }
        if (
            segmentIndex > index ||
            (segmentIndex === index && cursor > found.index)
        ) {
            return null;
        }
        const lineEnd = segment.text.indexOf(
            '\n',
            found.index + found[0].length
        );
        return {
            segmentIndex: index,
            cursor: lineEnd < 0 ? segment.text.length : lineEnd + 1,
        };
    }
    return null;
}

/**
 * Вставка отдельной строкой: перевод строки добавляется, только если курсор
 * стоит посреди строки. Раньше разметка всегда обрамлялась двумя переводами,
 * и в пустом сегменте оставались пустые строки сверху и снизу
 */
export function insertOnOwnLine(
    text: string,
    cursor: number,
    snippet: string
): { text: string; cursor: number } {
    const at = Math.min(Math.max(cursor, 0), text.length);
    const before = text.slice(0, at);
    const after = text.slice(at);
    const lead = before === '' || before.endsWith('\n') ? '' : '\n';
    const trail = after === '' || after.startsWith('\n') ? '' : '\n';
    return {
        text: `${before}${lead}${snippet}${trail}${after}`,
        cursor: before.length + lead.length + snippet.length,
    };
}
