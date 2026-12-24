import type { Segment } from '../../model/domain.ts';
import { normalizeProjectFilePath } from './projectFilePath.ts';
import { latexCode } from './latexHints.ts';

/**
 * GH-246: полоса над файлом .tex. Новичок правит файл отдельно от сегментов и
 * не понимает, почему PDF не меняется.
 *
 * GH-401, GH-392: полоса есть, только когда PDF собирается из сегментов, и
 * решается для каждого файла отдельно. Раньше один \input на любой файл, даже
 * несуществующий, прятал её у всех
 *
 * - suggestInclude: часть документа, которую сегменты не подключают: в PDF она
 *   не попадёт. Подключение через другой файл не ищем, тогда полоса лишняя;
 * - null: подсказка не нужна
 */
export type TexEntryNoteKind =
    | 'suggestInclude'
    /**
     * GH-319: файл целый документ со своим \begin{document}. Через \input его
     * не подключить: сервер оборачивает сегменты своей преамбулой, и выходят
     * десятки «Can be used only in preamble». Поэтому полоса есть и у
     * подключённого документа. Его делают главным или переносят в сегменты
     */
    | 'fullDocument';

/** Части документа: их подключают \input и \include. Пакеты и классы (.sty, .cls) подключаются иначе */
const DOCUMENT_PART_EXTENSIONS = ['.tex', '.ltx', '.latex', '.tikz'];

/**
 * Команда, которая подключает файл, и его имя: в фигурных скобках, а у \input
 * и просто через пробел. \includegraphics и \includeonly сюда не входят
 */
const INCLUDED_FILE =
    /\\(input|include|subfile|InputIfFileExists)(?![A-Za-z@])\s*(?:\{([^{}]*)\}|([^\s\\{}%]+))/g;

const extensionOf = (path: string): string => {
    const name = path.slice(path.lastIndexOf('/') + 1);
    const dot = name.lastIndexOf('.');
    return dot <= 0 ? '' : name.slice(dot).toLowerCase();
};

/** Для каких файлов говорить о точке входа: только части документа */
export function isTexDocumentPart(path: string): boolean {
    return DOCUMENT_PART_EXTENSIONS.includes(extensionOf(path));
}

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

/** GH-401: файл с \documentclass можно собирать сам по себе: его предлагаем сделать главным */
export const hasDocumentClass = (text: string): boolean =>
    DOCUMENT_CLASS.test(latexCode(text));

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

/** Имя файла так, как его увидит LaTeX: без ./, кавычек и расширения .tex */
const includedName = (path: string): string =>
    normalizeProjectFilePath(
        path
            .trim()
            .replace(/^"(.*)"$/, '$1')
            .replace(/^(?:\.\/)+/, '')
    ).replace(/\.tex$/i, '');

/** Какими командами LaTeX-сегменты подключают этот файл. Комментарии не в счёт */
const includeCommandsOf = (
    segments: ReadonlyArray<Segment>,
    filePath: string
): Set<string> => {
    const name = includedName(filePath);
    const commands = new Set<string>();
    for (const segment of segments) {
        if (segment.type !== 'latex') {
            continue;
        }
        for (const [, command, braced, bare] of latexCode(
            segment.text
        ).matchAll(INCLUDED_FILE)) {
            // без скобок имя файла понимает только \input
            const file = braced ?? (command === 'input' ? bare : undefined);
            if (file !== undefined && includedName(file) === name) {
                commands.add(command);
            }
        }
    }
    return commands;
};

export function texEntryNoteKind(
    segments: ReadonlyArray<Segment>,
    /** Главный файл проекта: с ним сегменты в PDF не попадают, и подключать к ним незачем */
    mainFile: string | null,
    filePath: string,
    fileText = ''
): TexEntryNoteKind | null {
    if (mainFile !== null || !isTexDocumentPart(filePath)) {
        return null;
    }
    const commands = includeCommandsOf(segments, filePath);
    // целый документ, подключённый через \input, ломает сборку, а \subfile для
    // целых документов и сделан
    if (isFullTexDocument(fileText)) {
        return commands.has('subfile') ? null : 'fullDocument';
    }
    return commands.size > 0 ? null : 'suggestInclude';
}

/** Строка, которой подключается файл. Путь от корня проекта, как его считает сервер */
export const texIncludeLine = (filePath: string): string =>
    `\\input{${normalizeProjectFilePath(filePath)}}`;
