import { CompileErrorResult, Segment } from '../../../model/domain.ts';
import { ru } from '../../../viewModel/dictionaries/ru.ts';
import {
    addBibliographyStyle,
    braceScripts,
    closeUnclosedEnvironment,
    describeLatexHint,
    detectLatexHints,
    escapeCodeEscapes,
    escapeTextAmpersands,
    LatexHint,
    removeBlankLinesInMath,
    replaceCodeQuotes,
    replaceEmptyChecks,
    replaceStraightQuotes,
    replaceUnicodeCharacters,
} from '../../../viewModel/utils/latexHints.ts';
import { markdownSignAt } from '../../../viewModel/utils/latexPaste.ts';

/**
 * GH-458, GH-462, GH-457, GH-459, GH-406. Тексты и строки ошибок сняты с
 * сервера сборки 31.12.2026, документы после кнопок на нём же собраны
 */

const latex = (...texts: string[]): Segment[] =>
    texts.map((text, index) => ({
        id: index + 1,
        type: 'latex',
        text,
        parameters: { visible: true },
    }));

/** Текст ошибки и строка сегмента с нуля, как у сервера */
type ServerError = [message: string, line: number, segmentId?: number | null];

const hintsOf = (
    text: string | string[],
    errors: ServerError[],
    files: string[] = []
): LatexHint[] =>
    detectLatexHints({
        segments: latex(...[text].flat()),
        errors: errors.map(([latexErrorMessage, line, segmentId = 1]) => ({
            code: 700,
            payload: { segmentId, line, latexErrorMessage },
        })) as unknown as CompileErrorResult[],
        files,
    });

const kinds = (hints: LatexHint[]) => hints.map(({ kind }) => kind);
const doc = (body: string, preamble = '') =>
    `\\documentclass{article}\n${preamble}\\begin{document}\n${body}\n\\end{document}`;
const RUSSIAN =
    '\\usepackage[T2A]{fontenc}\n\\usepackage[utf8]{inputenc}\n\\usepackage[russian]{babel}\n';
const textOf = (hint: LatexHint) => describeLatexHint(hint, ru.latex_hints);

describe('GH-458: a function in a power without braces', () => {
    const ERRORS: ServerError[] = [
        ['Missing { inserted.', 2],
        ['Missing } inserted.', 2],
    ];

    test('the example of the issue', () => {
        const text = doc('\\[ 2^\\sin{x} \\]');
        const hints = hintsOf(text, ERRORS);
        expect(hints).toEqual([
            {
                kind: 'function_in_script',
                fix: 'brace_scripts',
                command: '\\sin',
                suggestion: '^{\\sin{x}}',
                segment: 1,
                line: 3,
            },
        ]);
        expect(textOf(hints[0])).toContain('^{\\sin{x}}');
        expect(braceScripts(text)).toBe(doc('\\[ 2^{\\sin{x}} \\]'));
    });

    test.each([
        ['$a_\\log x$', '$a_{\\log x}$'],
        ['$2^\\cos(x+f(y))z$', '$2^{\\cos(x+f(y))}z$'],
        ['$2^\\sin^2 x$', '$2^{\\sin^2 x}$'],
        ['$2^\\ln\\alpha$', '$2^{\\ln\\alpha}$'],
        // имя предела стоит само, соседняя буква к нему не относится
        ['$x_\\max y$', '$x_{\\max} y$'],
        ['$e^\\sqrt{x}$', '$e^{\\sqrt{x}}$'],
        ['$e^\\sqrt[3]{x}$', '$e^{\\sqrt[3]{x}}$'],
        ['$x^\\vec a$', '$x^{\\vec a}$'],
        ['$x^\\dfrac{1}{2}$', '$x^{\\dfrac{1}{2}}$'],
        ['\\newcommand{\\f}{2^\\sin x}', '\\newcommand{\\f}{2^{\\sin x}}'],
    ])('%s becomes %s', (before, after) => {
        expect(braceScripts(before)).toBe(after);
        // верное кнопка второй раз не трогает
        expect(braceScripts(after)).toBe(after);
    });

    // эти команды в степени сервер собирает и без скобок
    test.each([
        '$2^\\frac{1}{2} + x^\\alpha + x^\\mathrm{a} + x^\\text{a}$',
        '$2^{\\sin x} + \\sin x$',
        'a\\_\\sin{x}',
        '% $2^\\sin x$',
    ])('%s stays', (text) => {
        expect(braceScripts(text)).toBe(text);
    });
});

describe('GH-458: an extra brace in a formula', () => {
    const ERRORS: ServerError[] = [['Extra }, or forgotten $.', 2]];

    test.each([
        '$ (x+e^{x}}) $',
        '\\[ (x+e^{x}}) \\]',
        '\\begin{equation} (x+e^{x}}) \\end{equation}',
    ])('the place is shown in %s', (formula) => {
        const [hint, ...rest] = hintsOf(doc(formula), ERRORS);
        expect(rest).toEqual([]);
        expect(hint).toEqual({
            kind: 'extra_brace_in_math',
            command: '(x+e^{x}}',
            segment: 1,
            line: 3,
        });
    });

    test('of two formulas the broken one is named', () => {
        const [hint] = hintsOf(doc('$a_{1}$\n\n$b^{2}}$'), [
            ['Extra }, or forgotten $.', 4],
        ]);
        expect(hint).toMatchObject({ command: 'b^{2}}', line: 5 });
    });
});

describe('GH-458: a blank line inside $…$', () => {
    const ERRORS: ServerError[] = [
        ['Missing $ inserted.', 3],
        ['Missing $ inserted.', 5],
    ];

    test.each([
        ['$ x+1\n\n$', '$ x+1\n$'],
        ['$$ x+1\n\n$$', '$$ x+1\n$$'],
        [
            '$ \\text{длина} + \\alpha\n\n+ 1$',
            '$ \\text{длина} + \\alpha\n+ 1$',
        ],
    ])('%j is not an unclosed formula', (before, after) => {
        const hints = hintsOf(doc(before), ERRORS);
        expect(kinds(hints)).toEqual(['blank_line_in_math']);
        expect(hints[0].fix).toBe('remove_blank_lines_in_math');
        expect(removeBlankLinesInMath(doc(before))).toBe(doc(after));
    });

    // между знаками обычный текст: первый $ и правда не закрыт
    test('text between the signs means the formula is not closed', () => {
        const text = doc('Цена $5 за штуку.\n\nДлина $x$ и ещё.');
        expect(kinds(hintsOf(text, ERRORS))).toContain('unclosed_math');
        expect(removeBlankLinesInMath(text)).toBe(text);
    });
});

describe('GH-458: \\n from program code', () => {
    test('the example of the issue: \\r is replaced too', () => {
        const text = doc('\\texttt{GET / HTTP/1.0\\r\\n}');
        const hints = hintsOf(text, [['Undefined control sequence: \\n', 2]]);
        expect(hints).toEqual([
            {
                kind: 'code_line_break',
                fix: 'escape_code_escapes',
                segment: 1,
                line: 3,
            },
        ]);
        expect(escapeCodeEscapes(text)).toBe(
            doc('\\texttt{GET / HTTP/1.0\\textbackslash r\\textbackslash n}')
        );
    });

    test('line breaks, accents and other commands stay', () => {
        const text = 'a \\\\n \\nu \\newline \\r{a} \\t{oo}\n\\r a';
        expect(escapeCodeEscapes(text)).toBe(text);
        expect(escapeCodeEscapes('\\r{a} \\n')).toBe(
            '\\r{a} \\textbackslash n'
        );
    });
});

describe('GH-458: an empty argument check inside a table', () => {
    const text =
        '\\documentclass{article}\n\\newcommand{\\st}[1]{\\textsf{[ok\\ifx&#1&\\else: #1\\fi]}}\n\\begin{document}\n\\begin{tabular}{ll}\na & \\st{} \\\\\n\\end{tabular}\n\\end{document}';

    test('the check is named and replaced', () => {
        const hints = hintsOf(text, [
            ['Argument of \\check@nocorr@ has an extra }.', 4],
            ['Extra alignment tab has been changed to \\cr.', 4],
            ['Incomplete \\ifx; all text was ignored after line 5.', 4],
        ]);
        expect(kinds(hints)).toEqual(['empty_check_in_table']);
        expect(hints[0]).toMatchObject({ segment: 1, line: 2 });
        expect(replaceEmptyChecks(text)).toBe(
            text.replace(
                '\\ifx&#1&',
                () => '\\if\\relax\\detokenize{#1}\\relax'
            )
        );
    });
});

describe('GH-462', () => {
    test('1: & in plain text, and none in a table', () => {
        const error: ServerError[] = [
            ['Misplaced alignment tab character &.', 2],
        ];
        const text = doc('Writing -- review & editing');
        const hints = hintsOf(text, error);
        expect(kinds(hints)).toEqual(['ampersand_in_text']);
        expect(escapeTextAmpersands(text, [3])).toBe(
            doc('Writing -- review \\& editing')
        );
        expect(
            hintsOf(doc('\\begin{tabular}{ll} a & b \\end{tabular}'), error)
        ).toEqual([]);
    });

    describe('2: no bibliography style', () => {
        const ERRORS: ServerError[] = [
            ['BibTeX: I found no \\bibstyle command', 0, null],
        ];

        test('the line goes before \\bibliography', () => {
            const text = doc('Text \\cite{a}.\n  \\bibliography{refs}');
            const [hint, ...rest] = hintsOf(text, ERRORS);
            expect(rest).toEqual([]);
            expect(hint).toEqual({
                kind: 'bibliography_style_missing',
                fix: 'add_bibliography_style',
                suggestion: 'plain',
                segment: 1,
                line: 4,
            });
            expect(addBibliographyStyle(text, 'plain')).toBe(
                doc(
                    'Text \\cite{a}.\n\\bibliographystyle{plain}\n  \\bibliography{refs}'
                )
            );
        });

        test('natbib has its own style', () => {
            const text = doc('\\bibliography{refs}', '\\usepackage{natbib}\n');
            expect(hintsOf(text, ERRORS)[0].suggestion).toBe('plainnat');
        });

        // список подключает файл проекта: в сегментах вставлять некуда
        test('without \\bibliography in the segments there is no button', () => {
            const [hint] = hintsOf(doc('\\input{end}'), ERRORS);
            expect(hint.fix).toBeUndefined();
            expect(addBibliographyStyle('\\input{end}', 'plain')).toBeNull();
        });
    });

    describe('3: a slide inside a slide', () => {
        const slides = (body: string) =>
            `\\documentclass{beamer}\\begin{document}\n${body}\n\\end{document}`;

        test('the outer slide is shown', () => {
            const text = slides(
                '\\begin{frame}{A}\n\n\\begin{frame}{B}\nText B\n\\end{frame}\n\nText A\n\\end{frame}'
            );
            const hints = hintsOf(text, [
                ['Extra }, or forgotten \\endgroup.', 8],
            ]);
            expect(hints).toEqual([
                { kind: 'nested_frame', segment: 1, line: 2 },
            ]);
        });

        // \end{frame} в конце документа такой слайд не исправит
        test('a forgotten \\end{frame} is the same case', () => {
            const text = slides(
                '\\begin{frame}{A}\nText A\n\n\\begin{frame}{B}\nText B\n\\end{frame}'
            );
            expect(
                kinds(
                    hintsOf(text, [
                        [
                            'File ended while scanning use of \\beamer@collect@@body.',
                            0,
                        ],
                    ])
                )
            ).toEqual(['nested_frame']);
        });
    });

    describe('4: a stress mark over a Russian letter', () => {
        const ERRORS: ServerError[] = [
            ['LaTeX Error: Unicode character \u0301 (U+0301)', 5],
        ];

        test('the button writes the stress as a command', () => {
            const text = doc('временны\u0301е за\u0301мки', RUSSIAN);
            const [hint, ...rest] = hintsOf(text, ERRORS);
            expect(rest).toEqual([]);
            expect(hint).toMatchObject({
                kind: 'stress_mark',
                fix: 'replace_unicode',
                suggestion: "временн\\'{ы}е",
                line: 6,
            });
            expect(textOf(hint)).toMatch(/^Ударение над русской буквой/);
            expect(replaceUnicodeCharacters(text, ['\u0301'])).toBe(
                doc("временн\\'{ы}е з\\'{а}мки", RUSSIAN)
            );
        });

        test('a mark over a symbol is still about a formula', () => {
            const [hint] = hintsOf(
                doc('временны\u0301е p\u0301', RUSSIAN),
                ERRORS
            );
            expect(hint.kind).toBe('combining_mark');
            expect(
                replaceUnicodeCharacters('ы\u0301 и p\u0304', [
                    '\u0301',
                    '\u0304',
                ])
            ).toBe("\\'{ы} и $\\bar{p}$");
        });

        // в Markdown \' это экранированная кавычка
        test('in Markdown the letter stays', () => {
            expect(replaceUnicodeCharacters('ы\u0301', ['\u0301'], true)).toBe(
                'ы\u0301'
            );
        });
    });

    describe('5: the code is cut at a dash', () => {
        const ERRORS: ServerError[] = [
            [
                'LaTeX Error: \\begin{enumerate} on input line 6 ended by \\end{document}.',
                7,
            ],
        ];
        const cut = `\\documentclass{article}\n${RUSSIAN}\\begin{document}\n\\begin{enumerate}\n\\item Первый источник. — М. : Наука, 1967. — 156 с.\n\\item Второй источник. — М. : Наука, 1976. —`;

        test('the cut is named first, \\end{…} second', () => {
            const hints = hintsOf(cut, ERRORS);
            expect(kinds(hints)).toEqual([
                'truncated_code',
                'unclosed_environment',
            ]);
            expect(hints[0].line).toBe(8);
            expect(textOf(hints[0])).toMatch(
                /^Похоже, код скопирован не полностью/
            );
            expect(textOf(hints[0])).not.toContain('последняя строка оборвана');
            expect(hints[1].fix).toBe('close_environment');
            expect(closeUnclosedEnvironment(latex(cut))?.text).toBe(
                `${cut}\n\\end{enumerate}`
            );
        });

        test('with \\end{document} in any segment nothing is cut', () => {
            expect(
                kinds(hintsOf([cut, '\\end{document}'], ERRORS))
            ).not.toContain('truncated_code');
        });
    });
});

describe('GH-457: straight quotes in \\texttt', () => {
    const RUSSIAN_DOC = (body: string) => doc(body, RUSSIAN);

    test('code gets \\textquotedbl{}, the text next to it <<…>>', () => {
        const text = RUSSIAN_DOC(
            'Команда "эхо": \\texttt{echo -e "GET / HTTP/1.0" | nc example.com 80}'
        );
        expect(kinds(hintsOf(text, []))).toEqual([
            'straight_quotes_russian',
            'straight_quotes_in_code',
        ]);
        expect(replaceStraightQuotes(text)).toBe(
            RUSSIAN_DOC(
                'Команда <<эхо>>: \\texttt{echo -e "GET / HTTP/1.0" | nc example.com 80}'
            )
        );
        expect(replaceCodeQuotes(text)).toBe(
            RUSSIAN_DOC(
                'Команда "эхо": \\texttt{echo -e \\textquotedbl{}GET / HTTP/1.0\\textquotedbl{} | nc example.com 80}'
            )
        );
    });

    test('code alone does not offer <<…>>', () => {
        const [hint, ...rest] = hintsOf(RUSSIAN_DOC('\\texttt{x="1"}'), []);
        expect(rest).toEqual([]);
        expect(hint).toMatchObject({
            kind: 'straight_quotes_in_code',
            fix: 'replace_code_quotes',
        });
    });

    test('an accent \\" is not a quote', () => {
        expect(replaceCodeQuotes('\\texttt{na\\"ive}')).toBe(
            '\\texttt{na\\"ive}'
        );
    });
});

describe('GH-459: the file is in a folder of the project', () => {
    const missing = (name: string): ServerError[] => [
        [
            `Package pdftex.def Error: File \`${name}' not found: using draft setting.`,
            2,
        ],
    ];
    const text = doc('\\includegraphics{fig1_1.png}');

    test('one file with this name: its path is offered', () => {
        const [hint] = hintsOf(text, missing('fig1_1.png'), [
            'images/fig1_1.png',
            'data.csv',
        ]);
        expect(hint).toMatchObject({
            kind: 'file_in_folder',
            fix: 'replace_file_name',
            suggestion: 'images/fig1_1.png',
        });
        expect(textOf(hint)).toContain('лежит в папке images');
    });

    test('several files with this name: the hint stays as it was', () => {
        const [hint] = hintsOf(text, missing('fig1_1.png'), [
            'images/fig1_1.png',
            'old/fig1_1.png',
        ]);
        expect(hint).toMatchObject({
            kind: 'file_not_found',
            fix: 'open_files',
        });
        expect(hint.suggestion).toBeUndefined();
    });

    test('the code names a folder, and the file is in the root', () => {
        const [hint] = hintsOf(
            doc('\\includegraphics{img/a.png}'),
            missing('img/a.png'),
            ['a.png']
        );
        expect(hint).toMatchObject({ suggestion: 'a.png' });
        expect(textOf(hint)).toContain('Укажите одно имя');
    });

    // GH-340: другой регистр или расширение рядом важнее чужой папки
    test('a similar file next to it wins', () => {
        const [hint] = hintsOf(text, missing('fig1_1.png'), [
            'fig1_1.jpg',
            'images/fig1_1.png',
        ]);
        expect(hint).toMatchObject({
            kind: 'file_not_found',
            suggestion: 'fig1_1.jpg',
        });
    });
});

describe('GH-406: Markdown in a LaTeX segment', () => {
    const MARKDOWN =
        '## Сдвиг вдоль $z$\n$$T = \\begin{bmatrix} 1 & 0 \\\\ 0 & 1 \\end{bmatrix}$$\n**Вот она — та самая матрица.**';
    const ERRORS: ServerError[] = [
        ["You can't use `macro parameter character #' in vertical mode.", 0],
        ['Missing $ inserted.', 1],
        ['Misplaced alignment tab character &.', 1],
    ];

    test('one hint instead of dozens of errors', () => {
        expect(hintsOf(MARKDOWN, ERRORS)).toEqual([
            {
                kind: 'markdown_in_latex',
                fix: 'make_markdown',
                segment: 1,
                line: 1,
            },
        ]);
    });

    test('after a clean build there is no hint', () => {
        expect(hintsOf(MARKDOWN, [])).toEqual([]);
    });

    test('causes in other segments are still shown', () => {
        const hints = hintsOf(
            [MARKDOWN, 'review & editing'],
            [...ERRORS, ['Misplaced alignment tab character &.', 0, 2]]
        );
        expect(kinds(hints)).toEqual([
            'markdown_in_latex',
            'ampersand_in_text',
        ]);
        expect(hints[1].segment).toBe(2);
    });

    test.each([
        ['## Заголовок', 0],
        ['Текст\n### Ещё', 6],
        ['Это **важно** знать', 4],
        ['```python\nx = 1\n```', 0],
        ['| a | b |\n|---|---|\n| 1 | 2 |', 10],
        ['см. [сайт](https://example.com)', 4],
        ['$$x$$\n\n---\n\nдальше', 7],
    ])('%j is Markdown', (text, at) => {
        expect(markdownSignAt(text)).toBe(at);
    });

    test.each([
        'Обычный текст с формулой $$x^2$$',
        'Тире\n---\nи текст',
        '\\documentclass{article}\n## a',
        '\\section{A}\n**b**',
        '\\begin{itemize}\n\\item **a**\n\\end{itemize}',
        '\\newcommand{\\f}[1]{#1}',
        'a ** b ** c',
        '\\begin{tabular}{l} a \\end{tabular}\n## b',
    ])('%j is not', (text) => {
        expect(markdownSignAt(text)).toBe(-1);
    });
});

describe('GH-406: the code is cut at the beginning', () => {
    const CUT =
        'a & b \\\\ c & d \\end{bmatrix}$$ Текст.\n$$\\begin{bmatrix} 1 & 0 \\\\ 0 & 1 \\end{bmatrix}$$';
    const ERRORS: ServerError[] = [
        ['Misplaced alignment tab character &.', 0],
        ['LaTeX Error: \\begin{document} ended by \\end{bmatrix}.', 0],
        ['Missing $ inserted.', 1],
        ['Display math should end with $$.', 1],
    ];

    test('the only hint says to paste the whole code', () => {
        const hints = hintsOf(CUT, ERRORS);
        expect(hints).toEqual([
            {
                kind: 'truncated_start',
                environment: 'bmatrix',
                segment: 1,
                line: 1,
            },
        ]);
        expect(textOf(hints[0])).toContain('скопирован не с начала');
    });

    test('an environment may be opened in the segment above', () => {
        expect(
            kinds(
                hintsOf(
                    ['\\begin{itemize}\n\\item a', '\\item b\n\\end{itemize}'],
                    [['Undefined control sequence: \\foo', 0]]
                )
            )
        ).not.toContain('truncated_start');
    });

    test('an extra \\end of the same environment: no advice to add one more', () => {
        const text =
            'x \\end{bmatrix}$$\n\\begin{itemize}\\item a\\end{itemize}\n$$\\begin{bmatrix} 1';
        expect(kinds(hintsOf(text, ERRORS))).not.toContain(
            'unclosed_environment'
        );
        expect(closeUnclosedEnvironment(latex(text))).toBeNull();
    });

    test('\\begin in backticks is not an open environment', () => {
        expect(
            closeUnclosedEnvironment(latex('Пишут `\\begin{itemize}` так'))
        ).toBeNull();
        // кавычки LaTeX `` открывают цитату, а не код
        expect(
            closeUnclosedEnvironment(latex("``\\begin{itemize}\\item a''"))
        ).not.toBeNull();
    });
});
