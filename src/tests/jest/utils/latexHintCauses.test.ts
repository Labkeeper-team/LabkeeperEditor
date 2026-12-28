import {
    CompileErrorResult,
    LatexCompiler,
    Segment,
} from '../../../model/domain.ts';
import {
    addFragile,
    describeLatexHint,
    detectLatexHints,
    dollarsToEnsuremath,
    escapeTextAmpersands,
    fboxToBoxed,
    fillHintText,
    hasStrayDocumentEnd,
    includedTexFiles,
    inputToIncludegraphics,
    LatexHint,
    latexHintParts,
    removeDvips,
    removeOuterMath,
    replaceNumero,
    replaceUnicodeCharacters,
    useUtf8Inputenc,
    wrapCyrillicIndexes,
    wrapTextScripts,
} from '../../../viewModel/utils/latexHints.ts';
import { ru } from '../../../viewModel/dictionaries/ru.ts';
import { en } from '../../../viewModel/dictionaries/en.ts';
import { zh } from '../../../viewModel/dictionaries/zh.ts';

/** Тексты и строки ошибок сняты с сервера сборки 28.12.2026, версия 4.23.0.1201 */

const latex = (...texts: string[]): Segment[] =>
    texts.map((text, index) => ({
        id: index + 1,
        type: 'latex',
        text,
        parameters: { visible: true },
    }));

/** Ошибка: текст, строка сегмента с нуля, как у сервера, и файл, если она в нём */
type ServerError = [message: string, line: number, latexFile?: string];

const errorsOf = (list: ServerError[]) =>
    list.map(([latexErrorMessage, line, latexFile]) => ({
        code: 700,
        payload: {
            segmentId: latexFile ? null : 1,
            line,
            latexFile,
            latexErrorMessage,
        },
    })) as unknown as CompileErrorResult[];

const hintsOf = (
    text: string,
    list: ServerError[],
    options: {
        compiler?: LatexCompiler;
        files?: string[];
        documentEndFiles?: string[];
    } = {}
): LatexHint[] =>
    detectLatexHints({
        segments: latex(text),
        errors: errorsOf(list),
        ...options,
    });

const doc = (body: string, preamble = '') =>
    `\\documentclass{article}\n${preamble}\\begin{document}\n${body}\n\\end{document}`;

const RUSSIAN =
    '\\usepackage[T2A]{fontenc}\n\\usepackage[utf8]{inputenc}\n\\usepackage[russian]{babel}\n';

const describeRu = (hint: LatexHint) => describeLatexHint(hint, ru.latex_hints);

describe('GH-442: \\verb with any delimiter', () => {
    test.each(['|', '+', '!', '@', '"', '/'])(
        '\\end{document} between %s is not the end of the document',
        (mark) => {
            expect(
                hintsOf(
                    doc(
                        `Use \\verb${mark}\\end{document}${mark} to finish.\nUse \\verb${mark}\\begin{itemize}${mark} for a list.`
                    ),
                    []
                )
            ).toEqual([]);
        }
    );
});

describe('GH-441: a formula inside \\text of another formula', () => {
    const broken = doc(
        '\n$\\text{формула $x_д$}$\n\n$\\text{внешний $\\text{внутренний $x_{\\text{д}}$}$}$\n',
        `${RUSSIAN}\\usepackage{amsmath}\n`
    );

    test('the index is found and wrapped at any depth', () => {
        expect(
            hintsOf(broken, [
                ['Missing { inserted.', 7],
                ['Missing } inserted.', 7],
            ])
        ).toEqual([
            {
                kind: 'cyrillic_index',
                fix: 'wrap_cyrillic_index',
                segment: 1,
                line: 8,
            },
        ]);
        const fixed = wrapCyrillicIndexes(broken);
        expect(fixed).toContain('$\\text{формула $x_{\\text{д}}$}$');
        expect(hintsOf(fixed, [])).toEqual([]);
        expect(wrapCyrillicIndexes('$\\text{a $\\text{b $x_{дa}$}$}$')).toBe(
            '$\\text{a $\\text{b $x_{\\text{д}a}$}$}$'
        );
    });

    test('text around the inner formula stays text', () => {
        expect(
            replaceUnicodeCharacters('$\\text{при $α$ и β}$', ['α', 'β'])
        ).toBe('$\\text{при $\\alpha$ и $\\beta$}$');
        expect(wrapCyrillicIndexes('$\\text{имя_поля}$')).toBe(
            '$\\text{имя_поля}$'
        );
    });
});

describe('GH-432: the hint names the real cause', () => {
    test('an extra $ in a table cell is reported in its own row', () => {
        const table = doc(
            '\\begin{tabular}{lc}\nN & ($cluster ions/cm$^{2}$) \\\\\nS1 & $\\parallel$ 15 \\\\\nS2 & $\\parallel$ 13 \\\\\n\\end{tabular}'
        );
        expect(hintsOf(table, [['Missing $ inserted.', 3]])).toEqual([
            { kind: 'unclosed_math', segment: 1, line: 4 },
        ]);
    });

    test('formulas with their own & and \\\\ stay whole in a cell', () => {
        const table = doc(
            '\\begin{tabular}{lc}\nA & $\\begin{cases} a & b \\\\ c & d \\end{cases}$ \\\\\nB & $\\text{\\shortstack{a\\\\b}}$ \\\\\n\\end{tabular}\n_'
        );
        expect(
            hintsOf(table, [['Missing $ inserted.', 6]]).map(({ kind }) => kind)
        ).toEqual(['unescaped_underscore']);
    });

    test('an index outside a formula goes into the formula, a name gets \\_', () => {
        const text = doc(
            '\\begin{tabular}{lc}\nN & H_{after} \\\\\n\\end{tabular}'
        );
        const [found] = hintsOf(text, [['Missing $ inserted.', 3]]);
        expect(found).toEqual({
            kind: 'script_outside_math',
            fix: 'wrap_scripts',
            command: 'H_{after}',
            suggestion: '$H_{after}$',
            segment: 1,
            line: 4,
            lines: [{ segment: 1, line: 4 }],
        });
        expect(wrapTextScripts(text, [4])).toContain('N & $H_{after}$ \\\\');
        expect(
            hintsOf(doc('Folder sp_1 here'), [['Missing $ inserted.', 2]]).map(
                ({ kind }) => kind
            )
        ).toEqual(['unescaped_underscore']);
    });

    test.each([
        ['\\newcommand{\\QA1}{First}', '\\QA1', '\\QAa', 'QA'],
        ['\\newcommand\\QA1{First}', '\\QA1', '\\QAa', 'QA'],
        ['\\renewcommand{\\my_cmd}{First}', '\\my_cmd', '\\mycmd', 'my'],
        // \num есть в siunitx, но здесь это начало своего имени
        ['\\newcommand{\\num1}{First}', '\\num1', '\\numa', 'num'],
    ])('%s: only letters in a name', (line, command, suggestion, letters) => {
        expect(
            hintsOf(
                `\\documentclass{article}\n${line}\n\\begin{document}\n${command}\n\\end{document}`,
                [
                    ['LaTeX Error: Missing \\begin{document}.', 1],
                    [`Undefined control sequence: \\${letters}`, 3],
                ]
            )
        ).toEqual([
            {
                kind: 'digit_in_command_name',
                command,
                suggestion,
                segment: 1,
                line: 2,
            },
        ]);
    });

    test('a name of letters with an argument in digits is fine', () => {
        expect(
            hintsOf(
                `\\documentclass{article}\n\\newcommand{\\QA}[1]{#1}\nText\n\\begin{document}\n\\QA1\n\\end{document}`,
                [['LaTeX Error: Missing \\begin{document}.', 2]]
            ).map(({ kind }) => kind)
        ).toEqual(['text_before_begin_document']);
    });

    test('a second \\end{document} alone is not a second document', () => {
        const twice = doc('Text');
        expect(hintsOf(`${twice}\n% конец\n\\end{document}\n`, [])).toEqual([]);
        expect(
            hintsOf(`${twice}\n\\end{document}\nLost text`, []).map(
                ({ kind }) => kind
            )
        ).toEqual(['text_after_end_document']);
    });
});

describe('GH-433: seven errors without a hint', () => {
    test('a formula command in text: «allowed only in math mode»', () => {
        expect(
            hintsOf(doc('where (\\mathbf{x}(t)) is the vector.'), [
                ['LaTeX Error: \\mathbf allowed only in math mode.', 2],
            ])
        ).toEqual([
            {
                kind: 'math_command_in_text',
                command: '\\mathbf',
                segment: 1,
                line: 3,
            },
        ]);
    });

    test.each([
        ['{lc}', 'a & b & c \\\\', 3, 2],
        [
            '{|l|*{2}{c|}p{2cm}|}',
            '\\multicolumn{2}{c}{x} & c & d & e \\\\',
            5,
            4,
        ],
        ['{@{}l>{\\bfseries}c@{}}', 'a & b & c', 3, 2],
    ])('table %s with too many cells', (spec, row, passed, count) => {
        const text = doc(
            `\\begin{tabular}${spec}\nx & y \\\\\n${row}\n\\end{tabular}`
        );
        expect(
            hintsOf(text, [
                ['Extra alignment tab has been changed to \\cr.', 4],
            ])
        ).toEqual([
            { kind: 'too_many_columns', passed, count, segment: 1, line: 5 },
        ]);
    });

    test('a nested table and \\& are one cell of the row', () => {
        const text = doc(
            '\\begin{tabular}{lc}\nR\\&D & \\begin{tabular}{ccc}1 & 2 & 3\\end{tabular} \\\\\n\\end{tabular}'
        );
        expect(
            hintsOf(text, [
                ['Extra alignment tab has been changed to \\cr.', 3],
            ])
        ).toEqual([]);
    });

    test('#1 in a beamer frame needs [fragile]', () => {
        const frame = (options: string) =>
            `\\documentclass{beamer}\n\\usepackage{tikz}\n\\begin{document}\n\\begin{frame}${options}{T}\n\\begin{tikzpicture}[bx/.style={draw=#1}]\n\\end{tikzpicture}\n\\end{frame}\n\\end{document}`;
        const errors: ServerError[] = [
            ['Illegal parameter number in definition of \\iterate.', 7],
            [
                'Illegal parameter number in definition of \\beamer@doifinframe.',
                7,
            ],
        ];
        expect(hintsOf(frame(''), errors)).toEqual([
            {
                kind: 'frame_needs_fragile',
                fix: 'add_fragile',
                segment: 1,
                line: 4,
            },
        ]);
        expect(addFragile(frame(''))).toBe(frame('[fragile]'));
        expect(addFragile(frame('<1->[t]'))).toBe(frame('<1->[t,fragile]'));
        expect(hintsOf(frame('[fragile]'), errors)).toEqual([]);
    });

    test('$…$ in an own command used in a formula', () => {
        const text = doc(
            '\\[ a=b.\\qquad\\done \\]',
            '\\usepackage{amsmath,amssymb}\n\\newcommand{\\done}{\\hfill$\\blacksquare$}\n'
        );
        expect(
            hintsOf(text, [
                ['Display math should end with $$.', 4],
                ['Missing $ inserted.', 4],
                ['LaTeX Error: Bad math environment delimiter.', 4],
            ])
        ).toEqual([
            {
                kind: 'math_dollar_in_macro',
                fix: 'dollars_to_ensuremath',
                commands: ['done'],
                segment: 1,
                line: 3,
            },
        ]);
        expect(dollarsToEnsuremath(text, ['done'])).toContain(
            '\\newcommand{\\done}{\\hfill\\ensuremath{\\blacksquare}}'
        );
        // в тексте такая команда работает
        expect(
            hintsOf(
                text.replace('\\[ a=b.\\qquad\\done \\]', 'Text \\done $'),
                [['Missing $ inserted.', 4]]
            ).map(({ kind }) => kind)
        ).toEqual(['unclosed_math']);
    });

    describe('dvips', () => {
        const hyperref =
            "Package hyperref Error: Wrong DVI mode driver option `dvips', because pdfTeX or LuaTeX is running in PDF mode.";
        const texlive = 'usr/local/texlive/hyperref.sty';

        test('a project style is named and opened', () => {
            const [found] = hintsOf(
                doc('Text', '\\usepackage{tikz}\n\\usepackage{oldstyle}\n'),
                [
                    [
                        'LaTeX Error: Option clash for package graphicx.',
                        3,
                        'oldstyle.sty',
                    ],
                    [hyperref, 4072, texlive],
                ],
                { files: ['other.sty', 'oldstyle.sty'] }
            );
            expect(found).toEqual({
                kind: 'dvips_option',
                fix: 'open_file',
                file: 'oldstyle.sty',
            });
            expect(describeRu(found)).toContain('Стиль oldstyle.sty');
        });

        test('the option in the segment is removed, other options stay', () => {
            const text = doc(
                'Text',
                '\\usepackage[dvips]{graphicx}\n\\usepackage[dvips,unicode]{hyperref}\n'
            );
            expect(hintsOf(text, [[hyperref, 4072, texlive]])).toEqual([
                {
                    kind: 'dvips_option',
                    fix: 'remove_dvips',
                    segment: 1,
                    line: 2,
                },
            ]);
            expect(removeDvips(text)).toBe(
                doc(
                    'Text',
                    '\\usepackage{graphicx}\n\\usepackage[unicode]{hyperref}\n'
                )
            );
        });

        test('an unknown source is not named', () => {
            const [found] = hintsOf(
                doc('Text', '\\usepackage{a,b}\n'),
                [[hyperref, 4072, texlive]],
                { files: ['a.sty', 'b.sty'] }
            );
            expect(found).toEqual({ kind: 'dvips_option' });
            expect(describeRu(found)).toContain('Один из стилей');
        });
    });

    test('$$…$$ inside \\fbox becomes \\boxed', () => {
        const text = doc('\\fbox{$$T = \\frac{x^n}{n!}$$}');
        expect(
            hintsOf(text, [
                ['Missing $ inserted.', 2],
                ['Extra }, or forgotten $.', 2],
            ])
        ).toEqual([
            {
                kind: 'display_math_in_box',
                fix: 'fbox_to_boxed',
                segment: 1,
                line: 3,
            },
        ]);
        expect(fboxToBoxed(text)).toBe(
            doc('\\[ \\boxed{T = \\frac{x^n}{n!}} \\]')
        );
    });

    test('\\fbox explains only the errors on its line', () => {
        const text = doc('H_{a}\n\n\\fbox{$$x$$}');
        const kindsAt = (...lines: number[]) =>
            hintsOf(
                text,
                lines.map((line) => ['Missing $ inserted.', line])
            ).map(({ kind }) => kind);
        expect(kindsAt(2)).toEqual(['script_outside_math']);
        expect(kindsAt(4)).toEqual(['display_math_in_box']);
        expect(kindsAt(2, 4)).toEqual([
            'display_math_in_box',
            'script_outside_math',
        ]);
    });

    test('a preamble alone', () => {
        const preamble = '\\documentclass{article}\n\\usepackage{amsmath}';
        expect(hintsOf(preamble, [['No pages of output.', 0]])).toEqual([
            { kind: 'missing_begin_document' },
        ]);
        expect(
            hintsOf(`${preamble}\nSome text.`, [
                ['LaTeX Error: Missing \\begin{document}.', 2],
            ])
        ).toEqual([{ kind: 'missing_begin_document' }]);
    });
});

describe('GH-415: more frequent errors', () => {
    const NESTED =
        "Package amsmath Error: Erroneous nesting of equation structures; trying to recover with `aligned'.";

    test.each([
        ['$$', '$$', '$$', 'align*'],
        ['\\[', '\\]', '\\[…\\]', 'gather'],
        ['\\begin{equation}', '\\end{equation}', '\\begin{equation}', 'align'],
    ])('%s around a display environment', (open, close, command, name) => {
        const body = `\\begin{${name}}\na &= b\n\\end{${name}}`;
        const text = doc(`${open}\n${body}\n${close}`);
        expect(hintsOf(text, [[NESTED, 6]])).toEqual([
            {
                kind: 'nested_display_math',
                fix: 'remove_outer_math',
                environment: name,
                command,
                segment: 1,
                line: 3,
            },
        ]);
        expect(removeOuterMath(text)).toBe(doc(body));
    });

    test('formulas in a row are not nested', () => {
        const row = doc(
            '$$a$$\\begin{align}\nb\n\\end{align}$$c$$\nx\\\\[\\begin{gather}d\\end{gather}'
        );
        expect(removeOuterMath(row)).toBe(row);
    });

    test('something else in the formula: the inner counterpart, no button', () => {
        expect(
            hintsOf(doc('\\[ x = \\begin{align}\na\n\\end{align} \\]'), [
                [NESTED, 4],
            ])
        ).toEqual([
            {
                kind: 'display_math_in_formula',
                environment: 'align',
                suggestion: 'aligned',
                segment: 1,
                line: 3,
            },
        ]);
    });

    test('two \\documentclass lead to the second one', () => {
        expect(
            hintsOf(
                '\\documentclass[12pt]{article}\n\\documentclass[11pt]{article}\n\\begin{document}\nText\n\\end{document}',
                [
                    [
                        'LaTeX Error: Two \\documentclass or \\documentstyle commands.',
                        1,
                    ],
                ]
            )
        ).toEqual([{ kind: 'two_documentclass', segment: 1, line: 2 }]);
    });

    describe('a list', () => {
        const ITEM =
            "LaTeX Error: Something's wrong--perhaps a missing \\item.";

        test('text before the first \\item', () => {
            expect(
                hintsOf(
                    doc(
                        '\\begin{enumerate}[label=1)]\n\\setlength{\\itemsep}{0pt}\nTheory\n\\item First\n\\end{enumerate}'
                    ),
                    [[ITEM, 5]]
                )
            ).toEqual([
                {
                    kind: 'text_before_item',
                    environment: 'enumerate',
                    segment: 1,
                    line: 5,
                },
            ]);
        });

        test('no \\item at all', () => {
            expect(
                hintsOf(doc('\\begin{itemize}\n\\end{itemize}'), [[ITEM, 3]])
            ).toEqual([
                {
                    kind: 'list_without_items',
                    environment: 'itemize',
                    segment: 1,
                    line: 3,
                },
            ]);
        });

        test('a list with an unknown setting is not blamed for another error', () => {
            expect(
                hintsOf(
                    doc(
                        '\\begin{itemize}\n\\mysetup{2}\n\\item A\n\\end{itemize}\n\nText'
                    ),
                    [[ITEM, 7]]
                )
            ).toEqual([]);
        });

        test('a command alone on its line is a setting, not a text', () => {
            expect(
                hintsOf(
                    doc(
                        '\\begin{itemize}\n\\tightlist\n\\item A\n\\end{itemize}'
                    ),
                    [[ITEM, 4]]
                )
            ).toEqual([]);
        });

        test('a correct list elsewhere is not blamed', () => {
            expect(
                hintsOf(
                    doc(
                        '\\begin{itemize}\n\\setlength{\\itemsep}{0pt}\n\\item A\n\\end{itemize}\n\n\\begin{center}\\end{center}'
                    ),
                    [[ITEM, 4]]
                )
            ).toEqual([]);
        });
    });

    test('\\No becomes the sign itself', () => {
        const text = doc('Образец \\No~1, \\Nothing.', RUSSIAN);
        expect(
            hintsOf(text, [['Undefined control sequence: \\No', 5]])
        ).toEqual([
            {
                kind: 'numero_command',
                fix: 'replace_numero',
                segment: 1,
                line: 6,
            },
        ]);
        expect(replaceNumero(text)).toBe(
            doc('Образец №~1, \\Nothing.', RUSSIAN)
        );
    });

    test('≪, ≫, ⊇ and letter indexes have commands', () => {
        expect(
            replaceUnicodeCharacters('T ≪ Tc, A ⊇ B, xᵢ, yⱼ, $a ≫ b$', [
                '≪',
                '≫',
                '⊇',
                'ᵢ',
                'ⱼ',
            ])
        ).toBe('T $\\ll$ Tc, A $\\supseteq$ B, x$_{i}$, y$_{j}$, $a \\gg b$');
    });

    test('& in text, only on the lines with the error', () => {
        const text = doc(
            '\\section{Smith & Jones}\n\n\\begin{tabular}{ll}\na & b\n\\end{tabular}\n\nR \\& D, $\\begin{pmatrix} a & b \\end{pmatrix}$',
            '\\usepackage{amsmath}\n'
        );
        expect(
            hintsOf(text, [['Misplaced alignment tab character &.', 3]])
        ).toEqual([
            {
                kind: 'ampersand_in_text',
                fix: 'escape_ampersand',
                segment: 1,
                line: 4,
                lines: [{ segment: 1, line: 4 }],
            },
        ]);
        expect(escapeTextAmpersands(text, [4])).toBe(
            text.replace('Smith &', 'Smith \\&')
        );
        expect(escapeTextAmpersands(text, [7, 10])).toBe(text);
        // своя таблица шаблонов ГОСТ: окружения редактор не знает
        const own = doc('\\begin{tbl}{a}{b}{c|c}\na & b \\\\\n\\end{tbl}');
        expect(escapeTextAmpersands(own, [4])).toBe(own);
    });

    test.each([
        ['$1.4\\times10$^{15} ions', '$1.4\\times10^{15}$ ions'],
        ['10 m^2 and cm^2', '10 $m^2$ and cm$^2$'],
        ['x^{n}$y$', '$x^{n}${}$y$'],
        ['a_{i}^{2}', '$a_{i}^{2}$'],
    ])('a power outside a formula: %s', (broken, fixed) => {
        const [found] = hintsOf(doc(broken), [['Missing $ inserted.', 2]]);
        expect(found).toMatchObject({
            kind: 'script_outside_math',
            fix: 'wrap_scripts',
            line: 3,
        });
        expect(wrapTextScripts(doc(broken), [3])).toBe(doc(fixed));
    });

    test('indexes in names and formulas are left alone', () => {
        const text = doc(
            '\\url{a^b} \\label{x_{1}} $a^2$ \\[b_{1}\\] sp_1 \\^{o} ^^e2^^80'
        );
        expect(wrapTextScripts(text, [3])).toBe(text);
    });

    test('empty and missing points of a TikZ path', () => {
        const text = doc(
            '\\begin{tikzpicture}\n\\node at (0,0) {f};\n\\draw (0,0) -- () -- (1,1);\n\\draw (0,0) -- (8,5) -- ;\n\\end{tikzpicture}',
            '\\usepackage{tikz}\n'
        );
        expect(
            hintsOf(text, [
                ["Package pgf Error: No shape named `' is known.", 5],
                ['Package tikz Error: Cannot parse this coordinate.', 6],
            ])
        ).toEqual([
            { kind: 'tikz_empty_coordinate', segment: 1, line: 6 },
            { kind: 'tikz_missing_point', segment: 1, line: 7 },
        ]);
    });
});

describe('GH-382: inputenc with another encoding', () => {
    const text = doc(
        'Привет',
        '\\usepackage[cp1251]{inputenc}\n\\usepackage[russian]{babel}\n'
    );

    test('is named even though the errors speak of formulas', () => {
        const expected = {
            kind: 'inputenc_not_utf8',
            fix: 'use_utf8',
            command: 'cp1251',
            segment: 1,
            line: 2,
        };
        expect(hintsOf(text, [['Missing $ inserted.', 4]])).toEqual([expected]);
        // часть букв читается чужими и без ошибок
        expect(hintsOf(text, [])).toEqual([expected]);
        expect(useUtf8Inputenc(text)).toBe(text.replace('[cp1251]', '[utf8]'));
    });

    test('utf8 and plain ASCII documents are fine', () => {
        expect(hintsOf(text.replace('cp1251', 'cp1251,utf8'), [])).toEqual([]);
        expect(hintsOf(text.replace('Привет', 'Hello'), [])).toEqual([]);
        expect(hintsOf(text, [], { compiler: 'xelatex' })).toEqual([]);
    });
});

describe('GH-438: a picture included with \\input', () => {
    const text = doc('\\input{img/fig.png}');
    const fromPicture: ServerError[] = [
        ['LaTeX Error: Unicode character ^^Z (U+001A)', 2, 'img/fig.png'],
        ['Missing $ inserted.', 4, 'img/fig.png'],
    ];

    test('one hint instead of the bytes of the picture', () => {
        expect(hintsOf(text, fromPicture)).toEqual([
            {
                kind: 'image_input',
                fix: 'input_to_includegraphics',
                file: 'img/fig.png',
                segment: 1,
                line: 3,
            },
        ]);
        expect(inputToIncludegraphics(text)).toBe(
            doc('\\includegraphics{img/fig.png}')
        );
    });

    test('errors in the segments keep their hints', () => {
        expect(
            hintsOf(doc('\\input{fig.png}\n\nR & D'), [
                ...fromPicture,
                ['Misplaced alignment tab character &.', 4],
            ]).map(({ kind }) => kind)
        ).toEqual(['image_input', 'ampersand_in_text']);
    });
});

describe('GH-428: \\end{document} in an included file', () => {
    const text = doc('Before\n\\input{part}\nAfter');

    test('a stray end is told from a whole document', () => {
        expect(hasStrayDocumentEnd('Text\n\\end{document}')).toBe(true);
        expect(hasStrayDocumentEnd('Text % \\end{document}')).toBe(false);
        expect(hasStrayDocumentEnd('\\verb|\\end{document}|')).toBe(false);
        expect(hasStrayDocumentEnd(doc('Text'))).toBe(false);
    });

    test('the hint comes after a build without errors', () => {
        expect(includedTexFiles(latex(text), ['part.tex', 'x.tex'])).toEqual([
            'part.tex',
        ]);
        expect(hintsOf(text, [], { documentEndFiles: ['part.tex'] })).toEqual([
            {
                kind: 'included_end_document',
                fix: 'open_file',
                file: 'part.tex',
                segment: 1,
                line: 4,
            },
        ]);
        expect(hintsOf(text, [], { documentEndFiles: ['x.tex'] })).toEqual([]);
    });

    test('with a preamble in the same file one hint is enough', () => {
        expect(
            hintsOf(
                text,
                [['LaTeX Error: Can be used only in preamble.', 1, 'part.tex']],
                { files: ['part.tex'], documentEndFiles: ['part.tex'] }
            ).map(({ kind }) => kind)
        ).toEqual(['full_document_input']);
    });
});

describe('GH-435: characters pdfLaTeX cannot print', () => {
    const emoji = Array.from({ length: 100 }, (_, index) =>
        String.fromCodePoint(0x1f600 + (index % 60))
    );
    const unicode = (char: string): ServerError => [
        `LaTeX Error: Unicode character ${char} (U+${char.codePointAt(0)?.toString(16)})`,
        2,
    ];

    test('characters after the hundredth error are found in the text', () => {
        const text = doc(
            `≤ ${emoji.join(' ')} ⊇ 相 № «д» ≤ ∮`,
            '\\DeclareUnicodeCharacter{222E}{x}\n'
        );
        const [found] = hintsOf(
            text,
            [...new Set(emoji)].map((char) => unicode(char))
        );
        // ≤ стоит и до первой ошибки, значит печатается, ∮ описан в преамбуле
        expect(found.chars?.slice(60)).toEqual(['⊇', '相']);
        expect(found.unknownChars).toEqual(['相']);
    });

    test('a build that reached the end is trusted', () => {
        const [found] = hintsOf(doc('😀 ⊇'), [unicode('😀')]);
        expect(found.chars).toEqual(['😀']);
    });

    test('a long list is cut, the place is called the first one', () => {
        const chars = [...new Set(emoji)].slice(0, 20);
        const [found] = hintsOf(
            doc(chars.join('\n')),
            chars.map((char) => unicode(char))
        );
        const text = describeRu(found);
        expect(text).toContain(`${chars.slice(0, 12).join(' ')} и ещё 8`);
        expect(text).toContain('(впервые: сегмент 1, строка 3)');
        expect(text).toContain('Смайлики при замене исчезнут.');
        expect(text.match(/XeLaTeX/g)).toHaveLength(1);
    });

    test('only the characters to fix by hand are listed', () => {
        const [found] = hintsOf(doc('α 相'), [unicode('α'), unicode('相')]);
        const text = describeRu(found);
        expect(text).toContain('相');
        expect(text).not.toContain('α');
        expect(text).not.toContain('впервые');
        expect(text).not.toContain('Смайлики');
    });
});

describe('GH-439: the text by parts', () => {
    test('code, plain text and the place', () => {
        expect(
            latexHintParts(
                {
                    kind: 'unclosed_environment',
                    environment: 'a`b{place}',
                    segment: 2,
                    line: 5,
                },
                ru.latex_hints
            )
        ).toEqual([
            { kind: 'text', text: 'Окружение ' },
            { kind: 'code', text: 'a`b{place}' },
            { kind: 'text', text: ' не закрыто (' },
            {
                kind: 'place',
                text: 'сегмент 2, строка 5',
                segment: 2,
                line: 5,
            },
            { kind: 'text', text: '). Допишите ' },
            { kind: 'code', text: '\\end{a`b{place}}' },
            { kind: 'text', text: '.' },
        ]);
    });

    test('the name of a button takes $$ as it is', () => {
        expect(
            fillHintText(en.latex_hints.fix_remove_outer_math, {
                kind: 'nested_display_math',
                command: '$$',
            })
        ).toBe('Remove $$');
        expect(
            fillHintText(en.latex_hints.fix_close_environment, {
                kind: 'unclosed_environment',
                environment: 'itemize',
            })
        ).toBe('Add \\end{itemize}');
    });

    test('without a place its brackets go too', () => {
        for (const { latex_hints } of [ru, en, zh]) {
            const text = describeLatexHint(
                { kind: 'unclosed_math' },
                latex_hints
            );
            expect(text).not.toMatch(/\(\)|（）|\{place\}/);
        }
    });

    const placeholders = (text: string) =>
        [
            ...new Set(
                text.match(
                    /\{(?:place|chars|unknown|environment|command|commands|suggestion|package|file|count|passed|segment|line)\}/g
                )
            ),
        ].sort();

    test.each(Object.keys(ru.latex_hints) as (keyof typeof ru.latex_hints)[])(
        '%s has the same places for values in all languages',
        (key) => {
            for (const { latex_hints } of [ru, en, zh]) {
                expect(placeholders(latex_hints[key])).toEqual(
                    placeholders(ru.latex_hints[key])
                );
                // у каждого апострофа есть пара
                expect(latex_hints[key].split('`').length % 2).toBe(1);
            }
        }
    );
});
