import type { SegmentType } from '../../model/domain.ts';

/**
 * GH-342: LaTeX, вставленный в «Простую формулу», молча превращается в
 * бессмысленную строку, а сборка считается успешной. Узнаём такой код по
 * командам, которых в формуле и Markdown не бывает
 */
const LATEX_IN_FORMULA =
    /\\begin\s*\{|\\documentclass\b|\\usepackage\b|\\(draw|filldraw|node)\b|\\(section|subsection|includegraphics)\b/;

/**
 * Окружения формул Markdown рисует сам, внутри $$…$$. Остальные \begin в
 * Markdown не работают: рисунок TikZ, таблица, список LaTeX
 */
const MARKDOWN_MATH_ENVIRONMENTS =
    'equation|align|gather|multline|split|cases|matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|array|aligned|gathered|alignat|flalign|eqnarray|subequations';

const LATEX_IN_MARKDOWN = new RegExp(
    String.raw`\\documentclass\b|\\usepackage\b|\\(draw|filldraw)\b|\\begin\s*\{(?!(${MARKDOWN_MATH_ENVIRONMENTS})\*?\})`
);

/** Похоже ли вставленное на код LaTeX, которому место в LaTeX-сегменте */
export function looksLikeLatexCode(
    text: string,
    segmentType: SegmentType | undefined
): boolean {
    if (segmentType === 'asciimath') {
        return LATEX_IN_FORMULA.test(text);
    }
    if (segmentType === 'md') {
        return LATEX_IN_MARKDOWN.test(text);
    }
    return false;
}

/**
 * GH-406: то, чего в LaTeX не пишут: заголовок ##, **жирный**, блок ```,
 * строка-разделитель таблицы, ссылка [текст](https://…)
 */
const MARKDOWN_SIGN =
    /^#{1,6}[ \t]+\S|\*\*[^\s*][^*\n]*\*\*|^```|^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*\|[ \t|:-]*$|\[[^\]\n]+\]\(https?:\/\//m;
/** Линия --- и $$…$$ порознь бывают и в LaTeX, вместе это уже ответ чат-бота */
const MARKDOWN_RULE = /^[ \t]*-{3,}[ \t]*$/m;
const DISPLAY_FORMULA = /\$\$[^$]+\$\$/;
/** Команды, с которыми это всё-таки LaTeX: в Markdown-сегменте они бы пропали */
const LATEX_TEXT_COMMAND =
    /\\(?:(?:sub)*section|chapter|item|text(?:bf|it|tt)|includegraphics|input|cite|label)(?![A-Za-z])/;

/** Где в тексте первый признак Markdown, -1 если это не Markdown */
export function markdownSignAt(text: string): number {
    if (LATEX_IN_MARKDOWN.test(text) || LATEX_TEXT_COMMAND.test(text)) {
        return -1;
    }
    const sign = text.search(MARKDOWN_SIGN);
    return sign < 0 && DISPLAY_FORMULA.test(text)
        ? text.search(MARKDOWN_RULE)
        : sign;
}

/**
 * Тип сегмента, который подошёл бы вставленному тексту, или null, если подходит
 * и нынешний. present: что в сегменте уже есть. Кусок Markdown в готовом тексте
 * LaTeX не повод менять тип: в Markdown-сегменте сломался бы весь остальной текст
 */
export function betterSegmentType(
    text: string,
    segmentType: SegmentType | undefined,
    present = ''
): 'latex' | 'md' | null {
    if (segmentType === 'latex') {
        return markdownSignAt(text) >= 0 &&
            markdownSignAt(`${present}\n${text}`) >= 0
            ? 'md'
            : null;
    }
    return looksLikeLatexCode(text, segmentType) ? 'latex' : null;
}
