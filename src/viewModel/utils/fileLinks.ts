import { Program } from '../../model/domain.ts';

/**
 * Ссылается ли на файл хоть один сегмент. Адрес файла в хранилище кончается
 * его путём в проекте, поэтому имя находится и в адресе картинки, и в \input
 */
export const isFileLinkedInProgram = (
    program: Program,
    fileName: string
): boolean =>
    program.segments.some((segment) => segment.text.includes(fileName));
