import { isInsideFormula } from './latexHints.ts';

/** Что заменить в тексте и чем окружить код символа */
export interface SymbolInsertion {
    from: number;
    to: number;
    prefix: string;
    suffix: string;
}

const ENDS_WITH_COMMAND = /\\[A-Za-z]+$/;

/**
 * GH-450: куда и как встаёт символ. Внутри формулы код идёт как есть, вне её
 * оборачивается в $…$. Сразу за формулой он дописывается в неё: иначе вышло бы
 * $x$$\alpha$, а $$ открывает выключную формулу
 */
export function planSymbolInsertion(
    text: string,
    selection: { from: number; to: number },
    code: string,
    markdown: boolean
): SymbolInsertion {
    const { from, to } = selection;
    const next = text[to] ?? '';
    if (isInsideFormula(text, from, markdown)) {
        // буква, набранная следом, продолжила бы имя команды: \alphax
        const glue = ENDS_WITH_COMMAND.test(code) && !/\s/.test(next);
        return { from, to, prefix: '', suffix: glue ? ' ' : '' };
    }
    const isAfterFormula =
        from === to &&
        text[from - 1] === '$' &&
        text[from - 2] !== '$' &&
        isInsideFormula(text, from - 1, markdown);
    if (isAfterFormula) {
        const glue =
            ENDS_WITH_COMMAND.test(text.slice(0, from - 1)) &&
            /^[A-Za-z]/.test(code);
        return { from: from - 1, to, prefix: glue ? ' ' : '', suffix: '$' };
    }
    return { from, to, prefix: '$', suffix: next === '$' ? '$ ' : '$' };
}

/** Код шаблона и его места: куда вписывать, по порядку обхода */
export interface ExpandedTemplate {
    text: string;
    places: { from: number; to: number }[];
}

/**
 * Разметка ${1}, ${2:n} становится текстом с местами. selected: выделенный
 * текст, он ложится в первое место
 */
export function expandTemplate(code: string, selected = ''): ExpandedTemplate {
    const places: ExpandedTemplate['places'] = [];
    let text = '';
    let read = 0;
    for (const match of code.matchAll(/\$\{(\d+)(?::([^}]*))?\}/g)) {
        text += code.slice(read, match.index);
        const order = Number(match[1]) - 1;
        const value = (order === 0 && selected) || (match[2] ?? '');
        places[order] = { from: text.length, to: text.length + value.length };
        text += value;
        read = match.index + match[0].length;
    }
    return { text: text + code.slice(read), places };
}
