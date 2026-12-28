/**
 * GH-429: отдаст ли браузер содержимое файла. Файл удалили, переименовали или
 * закрыли на чтение уже после выбора: запрос с ним обрывается ещё до отправки и
 * выглядит как потеря связи. Для проверки хватает первого байта
 */
export const canReadFile = (file: Blob): Promise<boolean> =>
    new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(true);
        reader.onerror = () => resolve(false);
        reader.readAsArrayBuffer(file.slice(0, 1));
    });
