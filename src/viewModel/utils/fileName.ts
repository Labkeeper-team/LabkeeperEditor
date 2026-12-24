/** Где в имени файла кончается само имя: точка перед расширением. У .latexmkrc расширения нет */
export const baseNameEnd = (name: string): number => {
    const dot = name.lastIndexOf('.');
    return dot > 0 ? dot : name.length;
};

/**
 * GH-376: новое имя файла. Расширение стирали вместе со старым именем, и
 * картинка переставала открываться, а \includegraphics её не находил. Имя без
 * расширения получает прежнее, а другое расширение человек ввёл сам
 */
export const withKeptExtension = (oldName: string, newName: string): string =>
    baseNameEnd(newName) === newName.length && !newName.startsWith('.')
        ? `${newName}${oldName.slice(baseNameEnd(oldName))}`
        : newName;
