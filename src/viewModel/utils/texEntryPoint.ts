import type { Segment } from '../../model/domain.ts';
import { normalizeProjectFilePath } from './projectFilePath.ts';
import { latexCode } from './latexHints.ts';

/**
 * GH-246: откуда сервер собирает PDF. Если в корне проекта есть main.tex, то
 * из него, а сегменты не учитываются. Иначе сервер склеивает LaTeX-сегменты в
 * свой main.tex, и файл .tex проекта попадает в документ, только если сегмент
 * подключает его через \input. Новичок, открывший файл отдельно от сегментов,
 * этого не видит: правит файл и ждёт его в PDF
 *
 * - mainIgnoresSegments: открыт main.tex в корне. Пользоваться им не советуем:
 *   пока он есть, сегменты в PDF не попадают;
 * - suggestInclude: в проекте нет main.tex, а сегменты не подключают ни одного
 *   файла. Значит, открытый файл в документ точно не попадает, и подсказка
 *   предлагает подключить его;
 * - null: подсказка не нужна. Кто уже подключает файлы или собирает документ
 *   из своего main.tex, понимает, что делает, а лишняя полоса только отнимает
 *   место
 */
export type TexEntryNoteKind =
    | 'mainIgnoresSegments'
    | 'suggestInclude'
    /**
     * GH-319: файл целый документ со своим \begin{document}. Через \input его
     * не подключить: сервер оборачивает сегменты своей преамбулой, и выходят
     * десятки «Can be used only in preamble». Его переносят в сегменты
     */
    | 'fullDocument';

/** Части документа: их подключают \input и \include. Пакеты и классы (.sty, .cls) подключаются иначе */
const DOCUMENT_PART_EXTENSIONS = ['.tex', '.ltx', '.latex', '.tikz'];

const PROJECT_MAIN_FILE = 'main.tex';

/** Любая команда, которая подключает файл. \includegraphics и \includeonly сюда не входят */
const INCLUDE_COMMAND =
    /\\(?:input|include|subfile|InputIfFileExists)(?![A-Za-z@])/;

const extensionOf = (path: string): string => {
    const name = path.slice(path.lastIndexOf('/') + 1);
    const dot = name.lastIndexOf('.');
    return dot <= 0 ? '' : name.slice(dot).toLowerCase();
};

/** Для каких файлов говорить о точке входа: только части документа */
export function isTexDocumentPart(path: string): boolean {
    return DOCUMENT_PART_EXTENSIONS.includes(extensionOf(path));
}

const isProjectMain = (path: string): boolean =>
    normalizeProjectFilePath(path) === PROJECT_MAIN_FILE;

/** Строка без комментария: всё после % без обратной косой черты перед ним */
const withoutComment = (line: string): string =>
    line.replace(/(^|[^\\])%.*$/, '$1');

const BEGIN_DOCUMENT = /\\begin\s*\{document\}/;
const END_DOCUMENT = /\\end\s*\{document\}/;
const DOCUMENT_CLASS = /\\documentclass(?![A-Za-z@])/;

/**
 * GH-319: целый документ, а не часть: в нём есть \begin{document}. GH-343:
 * или свой \documentclass: такой файл тоже ни вставить в сегмент, ни
 * подключить через \input
 */
export const isFullTexDocument = (text: string): boolean => {
    const code = latexCode(text);
    return BEGIN_DOCUMENT.test(code) || DOCUMENT_CLASS.test(code);
};

/** Есть ли у сегментов своя преамбула с \begin{document} */
export const segmentsHaveOwnDocument = (
    segments: ReadonlyArray<Segment>
): boolean =>
    segments.some(
        (segment) =>
            segment.type === 'latex' &&
            BEGIN_DOCUMENT.test(latexCode(segment.text))
    );

/** Есть ли в сегментах \end{document} */
export const segmentsEndDocument = (
    segments: ReadonlyArray<Segment>
): boolean =>
    segments.some(
        (segment) =>
            segment.type === 'latex' &&
            END_DOCUMENT.test(latexCode(segment.text))
    );

/**
 * GH-319: документ по частям для сегментов: преамбула до конца строки с
 * \begin{document} и текст до \end{document}. То, что после \end{document},
 * LaTeX не читает
 */
export function splitTexDocument(
    text: string
): { preamble: string; body: string } | null {
    const code = latexCode(text);
    const begin = BEGIN_DOCUMENT.exec(code);
    if (!begin) {
        return null;
    }
    const lineEnd = text.indexOf('\n', begin.index + begin[0].length);
    const bodyStart = lineEnd < 0 ? text.length : lineEnd + 1;
    const end = END_DOCUMENT.exec(code.slice(bodyStart));
    const bodyEnd = end ? bodyStart + end.index : text.length;
    return {
        preamble: text.slice(0, lineEnd < 0 ? text.length : lineEnd),
        body: text.slice(bodyStart, bodyEnd).replace(/^\n+|\s+$/g, ''),
    };
}

/** Строки, которыми сегмент мог подключить этот файл: с расширением и без него */
export const texIncludeLinesOf = (filePath: string): string[] => {
    const path = normalizeProjectFilePath(filePath);
    const bare = path.replace(/\.tex$/i, '');
    return ['input', 'include'].flatMap((command) =>
        [path, bare].map((name) => `\\${command}{${name}}`)
    );
};

/** Подключает ли хоть один LaTeX-сегмент какой-нибудь файл, не считая комментариев */
const segmentsIncludeFiles = (segments: ReadonlyArray<Segment>): boolean =>
    segments.some(
        (segment) =>
            segment.type === 'latex' &&
            segment.text
                .split('\n')
                .some((line) => INCLUDE_COMMAND.test(withoutComment(line)))
    );

export function texEntryNoteKind(
    segments: ReadonlyArray<Segment>,
    projectFiles: ReadonlyArray<string>,
    filePath: string,
    fileText = ''
): TexEntryNoteKind | null {
    if (isProjectMain(filePath)) {
        return 'mainIgnoresSegments';
    }
    if (!isTexDocumentPart(filePath) || projectFiles.some(isProjectMain)) {
        return null;
    }
    // целый документ не подключить и тогда, когда сегменты уже подключают файлы:
    // возможно, как раз его, и сборка падает
    if (isFullTexDocument(fileText)) {
        return 'fullDocument';
    }
    if (segmentsIncludeFiles(segments)) {
        return null;
    }
    return 'suggestInclude';
}

/** Строка, которой подключается файл. Путь как в проекте: файлы лежат рядом с main.tex */
export const texIncludeLine = (filePath: string): string =>
    `\\input{${normalizeProjectFilePath(filePath)}}`;
