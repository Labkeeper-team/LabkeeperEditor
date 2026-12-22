/** Страница пробного PDF: размер в pt и ссылка на другую страницу, номера с единицы */
export type PdfPageSpec = {
    width?: number;
    height?: number;
    /** Ссылка в начале страницы: ведёт к точке top (pt от низа) страницы page */
    link?: { page: number; top: number };
};

export const PAGE_WIDTH_PT = 595;
export const PAGE_HEIGHT_PT = 842;
/** Строка «Page N» стоит на этой высоте от верха страницы, pt */
export const LINE_FROM_TOP_PT = 122;
/** Прямоугольник ссылки: левый и правый край, верх и низ от верха страницы, pt */
export const LINK_RECT_PT = { left: 72, right: 272, top: 20, bottom: 60 };

/**
 * PDF из одинаковых простых страниц со строкой «Page N». Собирается в опыте,
 * а не лежит файлом: так видно, что на страницах, и размеры можно менять
 */
export function makePdf(pages: PdfPageSpec[]): Buffer {
    const objects: string[] = [];
    const add = (body: string) => objects.push(body);
    // у каждой страницы два объекта подряд: содержимое и сама страница
    const pageObject = (pageNumber: number) => 3 + pageNumber * 2;
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add(
        `<< /Type /Pages /Count ${pages.length} /Kids [${pages
            .map((_, index) => `${pageObject(index + 1)} 0 R`)
            .join(' ')}] >>`
    );
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    pages.forEach((page, index) => {
        const width = page.width ?? PAGE_WIDTH_PT;
        const height = page.height ?? PAGE_HEIGHT_PT;
        const text = `BT /F1 36 Tf 72 ${height - LINE_FROM_TOP_PT} Td (Page ${index + 1}) Tj ET`;
        const { left, right, top, bottom } = LINK_RECT_PT;
        const link = page.link
            ? `/Annots [<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${left} ${height - bottom} ${right} ${height - top}] /Dest [${pageObject(page.link.page)} 0 R /XYZ 0 ${page.link.top} null] >>]`
            : '';
        add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
        add(
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length} 0 R ${link} >>`
        );
    });

    let pdf = '%PDF-1.4\n';
    const offsets = objects.map((body, index) => {
        const offset = pdf.length;
        pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
        return offset;
    });
    const xref = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets) {
        pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(pdf, 'latin1');
}
