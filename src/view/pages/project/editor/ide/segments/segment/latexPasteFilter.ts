import { EditorView } from '@codemirror/view';
import { replaceNonBreakingSpaces } from '../../../../../../../viewModel/utils/latexHints.ts';

/**
 * GH-316: код из чата с ИИ приходит с неразрывными пробелами, LaTeX считает
 * их частью слова, и ключи TikZ ломались сотнями ошибок. В LaTeX-сегмент
 * вставленный и брошенный текст ложится с обычными пробелами
 */
export const LATEX_PASTE_FILTER = EditorView.clipboardInputFilter.of(
    replaceNonBreakingSpaces
);
