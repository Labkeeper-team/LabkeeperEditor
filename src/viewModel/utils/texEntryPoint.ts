import type { Segment } from '../../model/domain.ts';
import { normalizeProjectFilePath } from './projectFilePath.ts';
import { hasStrayDocumentEnd, latexCode } from './latexHints.ts';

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
     * подключённого документа. Его делают главным файлом
     */
    | 'fullDocument'
    /** GH-428: часть документа, в которой остались команды целого документа */
    | 'partWithPreamble';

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

/** GH-343: есть ли в целом документе текст, а не одна преамбула */
export const hasDocumentBody = (text: string): boolean =>
    BEGIN_DOCUMENT.test(latexCode(text));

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

const USEPACKAGE = /\\usepackage(?![A-Za-z@])/;

/** Подключён ли файл после \begin{document}: в преамбуле \usepackage на месте */
const includedInBody = (
    segments: ReadonlyArray<Segment>,
    filePath: string
): boolean => {
    const codes = segments
        .filter((segment) => segment.type === 'latex')
        .map((segment) => latexCode(segment.text));
    // без своей преамбулы сегменты целиком стоят в теле документа
    const own = codes.findIndex((code) => BEGIN_DOCUMENT.test(code));
    const body = codes.slice(Math.max(own, 0));
    if (own >= 0) {
        body[0] = body[0].slice(BEGIN_DOCUMENT.exec(body[0])?.index);
    }
    return body.some((code) =>
        Array.from(code.matchAll(INCLUDED_FILE)).some(
            ([, , braced, bare]) =>
                includedName(braced ?? bare ?? '') === includedName(filePath)
        )
    );
};

/**
 * GH-428: что в подключаемом файле лишнее: \end{document} кончает весь
 * документ, а \usepackage после \begin{document} не работает
 */
export const partProblems = (
    segments: ReadonlyArray<Segment>,
    filePath: string,
    fileText: string
): { documentEnd: boolean; packages: boolean } => ({
    documentEnd: hasStrayDocumentEnd(fileText),
    packages:
        USEPACKAGE.test(latexCode(fileText)) &&
        includedInBody(segments, filePath),
});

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
    const { documentEnd, packages } = partProblems(
        segments,
        filePath,
        fileText
    );
    if (documentEnd || packages) {
        return 'partWithPreamble';
    }
    return commands.size > 0 ? null : 'suggestInclude';
}

/** Строка, которой подключается файл. Путь от корня проекта, как его считает сервер */
export const texIncludeLine = (filePath: string): string =>
    `\\input{${normalizeProjectFilePath(filePath)}}`;
