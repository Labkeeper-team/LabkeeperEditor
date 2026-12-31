/**
 * Вхождения запроса в текст без учёта регистра (GH-460). Одно правило на
 * список совпадений и на подсветку, иначе они разъехались бы. Не через
 * toLowerCase: он меняет длину некоторых букв, и смещения сдвигались бы
 */
export function findText(
    text: string,
    query: string
): { from: number; to: number }[] {
    if (!query) {
        return [];
    }
    const pattern = new RegExp(
        query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'giu'
    );
    return Array.from(text.matchAll(pattern), (match) => ({
        from: match.index,
        to: match.index + match[0].length,
    }));
}
