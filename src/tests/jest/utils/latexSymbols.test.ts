import {
    expandTemplate,
    planSymbolInsertion,
} from '../../../viewModel/utils/latexSymbolInsertion.ts';
import {
    LATEX_SYMBOLS,
    latexSymbolById,
    searchLatexSymbols,
    SYMBOL_GROUPS,
    withRecentSymbol,
} from '../../../viewModel/utils/latexSymbols.ts';

/** GH-450: палитра символов LaTeX и шаблонов формул */

const first = (query: string) => searchLatexSymbols(query)[0]?.code;

describe('the list of symbols', () => {
    test('commands do not repeat, every tab has symbols and every symbol names', () => {
        expect(new Set(LATEX_SYMBOLS.map(({ id }) => id)).size).toBe(
            LATEX_SYMBOLS.length
        );
        for (const group of SYMBOL_GROUPS) {
            expect(
                LATEX_SYMBOLS.filter((symbol) => symbol.group === group).length
            ).toBeGreaterThan(10);
        }
        for (const { names, code } of LATEX_SYMBOLS) {
            expect([
                code,
                ...Object.values(names).map((n) => n.length),
            ]).toEqual([
                code,
                expect.any(Number),
                expect.any(Number),
                expect.any(Number),
            ]);
            expect(Object.values(names).every((n) => n.length > 0)).toBe(true);
        }
    });

    test('places of a template go in order from the first', () => {
        for (const { group, code } of LATEX_SYMBOLS) {
            const places = Array.from(
                code.matchAll(/\$\{(\d)/g),
                ([, n]) => +n
            );
            expect([...places].sort()).toEqual(places.map((_, i) => i + 1));
            expect(places.length > 0).toBe(group === 'templates');
        }
    });
});

describe('search', () => {
    test.each([
        ['leq', '\\leq'],
        ['\\leq', '\\leq'],
        ['α', '\\alpha'],
        ['альфа', '\\alpha'],
        ['Альфа', '\\alpha'],
        ['阿尔法', '\\alpha'],
        ['omega', '\\omega'],
        ['Omega', '\\Omega'],
        ['бесконечность', '\\infty'],
        ['звездочка', '\\ast'],
        ['infinity', '\\infty'],
    ])('%s finds %s first', (query, code) => {
        expect(first(query)).toBe(code);
    });

    test('integral finds the template and the sign', () => {
        const codes = searchLatexSymbols('интеграл').map(({ code }) => code);
        expect(codes[0]).toContain('\\int ${1}');
        expect(codes).toContain('\\int');
        expect(codes).toContain('\\oint');
    });

    test('nothing for an empty and an unknown query', () => {
        expect(searchLatexSymbols('  ')).toEqual([]);
        expect(searchLatexSymbols('щщщ')).toEqual([]);
    });
});

test('recent symbols: the last one first, without repeats, one row', () => {
    const ids = LATEX_SYMBOLS.slice(0, 12).map(({ id }) => id);
    const recent = ids.reduce<string[]>(withRecentSymbol, []);
    expect(recent).toHaveLength(9);
    expect(recent[0]).toBe(ids[11]);
    // уже недавний символ переходит в начало, а не встаёт второй раз
    const again = withRecentSymbol(recent, ids[5]);
    expect(again[0]).toBe(ids[5]);
    expect([...again].sort()).toEqual([...recent].sort());
    expect(latexSymbolById(ids[5])?.id).toBe(ids[5]);
});

describe('insertion', () => {
    /** | стоит на месте курсора, « » обводят выделение */
    const insert = (marked: string, code: string, markdown = false) => {
        const from = marked.search(/[|«]/);
        const selected = marked[from] === '«';
        const text = marked.replace(/[|«»]/g, '');
        const to = selected ? marked.indexOf('»') - 1 : from;
        const plan = planSymbolInsertion(text, { from, to }, code, markdown);
        return (
            text.slice(0, plan.from) +
            plan.prefix +
            code +
            plan.suffix +
            text.slice(plan.to)
        );
    };

    test.each([
        ['угол |', '\\alpha', 'угол $\\alpha$'],
        ['угол | равен', '\\alpha', 'угол $\\alpha$ равен'],
        ['$x + |$', '\\alpha', '$x + \\alpha $'],
        ['$|x$', '\\alpha', '$\\alpha x$'],
        ['$| x$', '\\alpha', '$\\alpha x$'],
        ['\\(x|\\)', "'", "\\(x'\\)"],
        ['\\[ x | \\]', '\\leq', '\\[ x \\leq \\]'],
        [
            '\\begin{align}\na |\n\\end{align}',
            '\\leq',
            '\\begin{align}\na \\leq\n\\end{align}',
        ],
        // незакрытая формула: человек только что поставил $
        ['текст $|', '\\pi', 'текст $\\pi '],
        ['текст $|$', '\\pi', 'текст $\\pi $'],
        // сразу за формулой: дописывается в неё, а не открывает $$
        ['$x$|', '\\alpha', '$x\\alpha$'],
        ['$\\alpha$|', 'x', '$\\alpha x$'],
        ['|$x$', '\\alpha', '$\\alpha$ $x$'],
        ['$$x$$|', '\\alpha', '$$x$$$\\alpha$'],
        // \text внутри формулы это снова текст
        ['$a \\text{при |}$', '\\alpha', '$a \\text{при $\\alpha$}$'],
        ['слово «x» тут', '\\alpha', 'слово $\\alpha$ тут'],
        // цена в комментарии и \$ формулу не открывают
        ['цена 5\\$ |', '\\alpha', 'цена 5\\$ $\\alpha$'],
        ['% $\n|', '\\alpha', '% $\n$\\alpha$'],
    ])('%j + %s', (text, code, result) => {
        expect(insert(text, code)).toBe(result);
    });

    test('in Markdown % does not start a comment', () => {
        expect(insert('100% и $x |$', '\\alpha', true)).toBe(
            '100% и $x \\alpha $'
        );
    });
});

describe('places of a template', () => {
    /** Места обведены скобками ⟦…⟧ по порядку обхода */
    const placesOf = (code: string, selected?: string) => {
        const { text, places } = expandTemplate(code, selected);
        return [text, ...places.map(({ from, to }) => [from, to])];
    };

    test('go by their numbers, not by their position', () => {
        expect(placesOf('\\sum_{${2:i=1}}^{${3:n}} ${1}')).toEqual([
            '\\sum_{i=1}^{n} ',
            [15, 15],
            [6, 9],
            [12, 13],
        ]);
    });

    test('the selected text takes the first one', () => {
        expect(placesOf('\\frac{${1}}{${2}}', 'x+1')).toEqual([
            '\\frac{x+1}{}',
            [6, 9],
            [11, 11],
        ]);
        // $ в выделенном тексте не читается как разметка
        expect(expandTemplate('\\sqrt{${1}}', '$&${2}').text).toBe(
            '\\sqrt{$&${2}}'
        );
    });

    test('a plain symbol has no places', () => {
        expect(expandTemplate('\\mathbb{R}')).toEqual({
            text: '\\mathbb{R}',
            places: [],
        });
    });
});
