import {
    EXPORT_MANIFEST_FILE_NAME,
    ProjectType,
    SEGMENTS_FILE_NAME,
} from '../../model/domain.ts';
import { normalizeProjectFilePath } from './projectFilePath.ts';

/**
 * GH-401: точка входа проекта. PDF собирается из сегментов или из одного
 * файла .tex, главного файла. Имя main.tex само по себе ничего не значит
 */

/** Главным бывает только .tex, регистр расширения не важен, содержимое не проверяется */
export const canBeMainFile = (path: string): boolean => /\.tex$/i.test(path);

/** Главный файл проекта, без / в начале. В Markdown-проекте точка входа не действует */
export const mainFileOf = (
    project: { entryPoint?: string | null } | undefined,
    mode: ProjectType
): string | null =>
    mode === 'latex' && project?.entryPoint
        ? normalizeProjectFilePath(project.entryPoint)
        : null;

/** Точка входа так, как её пишет сервер в правке агента: путь или program.json */
export const entryPointValue = (
    entryPoint: string | null | undefined
): string =>
    entryPoint ? normalizeProjectFilePath(entryPoint) : SEGMENTS_FILE_NAME;

/** Файл program.json в корне проекта: это имя занято сегментами */
export const isSegmentsFileName = (path: string): boolean =>
    normalizeProjectFilePath(path) === SEGMENTS_FILE_NAME;

/** GH-445: файл project.json в корне проекта: это имя занято описанием проекта в архиве */
export const isExportManifestName = (path: string): boolean =>
    normalizeProjectFilePath(path) === EXPORT_MANIFEST_FILE_NAME;

/** Лежит ли файл в папке, на любой глубине */
export const isInsideFolder = (path: string, folder: string): boolean =>
    normalizeProjectFilePath(path).startsWith(
        `${normalizeProjectFilePath(folder)}/`
    );
