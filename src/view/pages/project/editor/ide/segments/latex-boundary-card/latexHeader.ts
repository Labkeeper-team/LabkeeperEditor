import {
    EditorConfig,
    LatexCompiler,
} from '../../../../../../../model/domain.ts';

/*
 * GH-354: преамбулы и концовку отдаёт сервер (GET /public/editor/config),
 * чтобы карточки вставляли то же, что он подставляет сам. Тексты ниже только
 * запасные, пока ответ не пришёл или если запрос не удался: это автопреамбулы
 * сервера на 18.12.2026, уже с float и subcaption
 */

const PDFLATEX_HEADER_TEXT = String.raw`\documentclass[a4paper,12pt]{article}
\usepackage{comment}
\usepackage{cmap}
\usepackage[T2A]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage[english,russian]{babel}
\usepackage{amsmath}
\usepackage{longtable}
\usepackage{booktabs}
\usepackage{geometry}
\usepackage{graphicx}
\usepackage{float}
\usepackage{subcaption}
\usepackage{listings}
\usepackage{hyperref}
\usepackage{soul}
\geometry{
  a4paper,
  top=3mm,
  right=5mm,
  bottom=3mm,
  left=5mm
}
\setcounter{secnumdepth}{0}
\usepackage{mathtools}
\mathtoolsset{showonlyrefs}
\newcounter{none}
\begin{document}
`;

// XeLaTeX читает Unicode сам и берёт шрифты через fontspec, CMU с кириллицей.
// В шрифтах формул кириллицы нет, и буквы от Ё до ё в формулах (v_{ср})
// берутся из курсива основного шрифта, как mathtext делает для pdfLaTeX
const XELATEX_HEADER_TEXT = String.raw`\documentclass[a4paper,12pt]{article}
\usepackage{comment}
\usepackage{fontspec}
\setmainfont{CMU Serif}
\setsansfont{CMU Sans Serif}\setmonofont{CMU Typewriter Text}\DeclareSymbolFont{cyrletters}{TU}{\rmdefault}{m}{it}\count255="0401 \loop\Umathcode\count255="7 \symcyrletters\count255 \ifnum\count255<"0451 \advance\count255 1 \repeat
\usepackage[english,russian]{babel}
\usepackage{amsmath}
\usepackage{longtable}
\usepackage{booktabs}
\usepackage{geometry}
\usepackage{graphicx}
\usepackage{float}
\usepackage{subcaption}
\usepackage{listings}
\usepackage{hyperref}
\usepackage{soul}
\geometry{
  a4paper,
  top=3mm,
  right=5mm,
  bottom=3mm,
  left=5mm
}
\setcounter{secnumdepth}{0}
\usepackage{mathtools}
\mathtoolsset{showonlyrefs}
\newcounter{none}
\begin{document}
`;

const LATEX_FOOTER_TEXT = String.raw`\end{document}`;

const PDFLATEX_HEADER_DISPLAY_TEXT = String.raw`\documentclass[a4paper,12pt]{article}
...
\geometry{a4paper,top=3mm,right=5mm,bottom=3mm,left=5mm}
\begin{document}
`;

// the short form also names fontspec, so the card shows which engine it is for
const XELATEX_HEADER_DISPLAY_TEXT = String.raw`\documentclass[a4paper,12pt]{article}
\usepackage{fontspec}
...
\geometry{a4paper,top=3mm,right=5mm,bottom=3mm,left=5mm}
\begin{document}
`;

/** Preamble inserted by the header card; a project without a compiler builds with pdfLaTeX. */
export const latexHeaderFor = (
    compiler?: LatexCompiler,
    config?: EditorConfig | null
): string =>
    compiler === 'xelatex'
        ? (config?.latex.preamble.xelatex ?? XELATEX_HEADER_TEXT)
        : (config?.latex.preamble.pdflatex ?? PDFLATEX_HEADER_TEXT);

/** GH-354: концовка документа для карточки «LaTeX футер» */
export const latexFooterFor = (config?: EditorConfig | null): string =>
    config?.latex.footer ?? LATEX_FOOTER_TEXT;

/** Short preamble shown on the header card. */
export const latexHeaderDisplayFor = (compiler?: LatexCompiler): string =>
    compiler === 'xelatex'
        ? XELATEX_HEADER_DISPLAY_TEXT
        : PDFLATEX_HEADER_DISPLAY_TEXT;
