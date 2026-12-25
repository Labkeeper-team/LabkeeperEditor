import { LatexCompiler } from '../../model/domain.ts';
import type { Language } from '../dictionaries';

/** GH-401: имя единственного файла в новом проекте «Классический LaTeX» */
export const NEW_LATEX_FILE_NAME = 'main.tex';

const PREAMBLES: Record<LatexCompiler, Record<'ru' | 'other', string>> = {
    pdflatex: {
        ru: `\\usepackage[T2A]{fontenc}
\\usepackage[utf8]{inputenc}
\\usepackage[english,russian]{babel}`,
        other: `\\usepackage[T1]{fontenc}
\\usepackage[utf8]{inputenc}`,
    },
    xelatex: {
        // CMU Serif это Computer Modern с кириллицей: шрифт по умолчанию её не знает
        ru: `\\usepackage{fontspec}
\\setmainfont{CMU Serif}
\\usepackage[english,russian]{babel}`,
        other: `\\usepackage{fontspec}`,
    },
};

/**
 * GH-401: минимальный документ под выбранный движок. Строка текста обязательна:
 * пустой документ LaTeX собирает без страниц, и первая сборка кончилась бы
 * ошибкой. Для китайского нужны свои пакеты и шрифты, поэтому текст в нём
 * английский: так документ соберётся сразу
 */
export const newLatexDocument = (
    compiler: LatexCompiler,
    language: Language
): string => {
    const locale = language === 'ru' ? 'ru' : 'other';
    return `\\documentclass[a4paper,12pt]{article}
${PREAMBLES[compiler][locale]}

\\begin{document}

${locale === 'ru' ? 'Новый документ' : 'New document'}

\\end{document}
`;
};
