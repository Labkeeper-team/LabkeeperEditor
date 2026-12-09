import {
    CompileErrorResult,
    LatexCompiler,
    Segment,
} from '../../../model/domain.ts';
import {
    asbukCounterLines,
    detectLatexHints,
    escapeBracketsAfterBreak,
    insertBeforeBeginDocument,
    LatexHint,
    replaceNonBreakingSpaces,
    wrapCyrillicIndexes,
} from '../../../viewModel/utils/latexHints.ts';

/** GH-316: тексты ошибок сняты с сервера сборки 03.12.2026 гостевыми сборками на проде */

const latex = (...texts: string[]): Segment[] =>
    texts.map((text, index) => ({
        id: index + 1,
        type: 'latex',
        text,
        parameters: { visible: true },
    }));

const error = (latexErrorMessage: string, segmentId = 1, line = 0) =>
    ({
        code: 700,
        payload: { segmentId, line, latexErrorMessage },
    }) as unknown as CompileErrorResult;

const hints = (
    segments: Segment[],
    messages: string[],
    compiler?: LatexCompiler
): LatexHint[] =>
    detectLatexHints({
        segments,
        errors: messages.map((message) => error(message)),
        compiler,
    });

const kinds = (found: LatexHint[]) => found.map((hint) => hint.kind);

describe('1. \\\\ before [', () => {
    test('a bracket right after a line break is taken for a skip', () => {
        const found = hints(latex('Шапка\\\\[2026--2027 уч. г.]'), [
            '! Emergency stop.',
            'Illegal unit of measure (pt inserted).',
            "Package calc Error: `\\T2A\\cyrch ' invalid at this point.",
        ]);
        expect(found).toContainEqual({
            kind: 'bracket_after_line_break',
            fix: 'escape_bracket',
            segment: 1,
            line: 1,
        });
    });

    test('inside a macro the bracket comes with an argument: hint without a fix', () => {
        const found = hints(
            latex('\\newcommand{\\hdr}[2]{#1\\\\#2}\n\\hdr{A}{[2026--2027]}'),
            ['Illegal unit of measure (pt inserted).']
        );
        expect(found).toContainEqual({
            kind: 'bracket_after_line_break',
            segment: 1,
            line: 1,
        });
    });

    test('a real skip and display math are left alone', () => {
        expect(
            kinds(
                hints(latex('a\\\\[2pt]b\\\\[0.5\\baselineskip]c\\\\\\[x\\]'), [
                    'Illegal unit of measure (pt inserted).',
                ])
            )
        ).not.toContain('bracket_after_line_break');
    });

    test('the fix puts {} between \\\\ and [ and keeps real skips', () => {
        expect(
            escapeBracketsAfterBreak(
                'Шапка\\\\[2026] и \\\\ [x]\na\\\\[2pt] % \\\\[в комментарии]'
            )
        ).toBe(
            'Шапка\\\\{}[2026] и \\\\{} [x]\na\\\\[2pt] % \\\\[в комментарии]'
        );
    });
});

describe('2. TikZ without \\usepackage{tikz}', () => {
    const TIKZ =
        '\\begin{tikzpicture}\n  \\draw (0,0) rectangle (1,1);\n  \\node at (0.5,-0.3) {A};\n\\end{tikzpicture}';
    const TIKZ_ERRORS = [
        'Undefined control sequence.',
        'Undefined control sequence.',
        'LaTeX Error: \\begin{document} ended by \\end{tikzpicture}.',
        'LaTeX Error: Environment tikzpicture undefined.',
    ];

    test('is recognised and offers to add the package', () => {
        expect(hints(latex(TIKZ), TIKZ_ERRORS)).toContainEqual({
            kind: 'tikz_package_missing',
            fix: 'add_tikz',
            segment: 1,
            line: 1,
        });
    });

    test('a loaded tikz or pgfplots means another cause', () => {
        for (const preamble of [
            '\\usepackage{tikz}',
            '\\usepackage{amsmath,pgfplots}',
            '\\usepackage[siunitx]{circuitikz}',
        ]) {
            expect(
                kinds(hints(latex(preamble, TIKZ), TIKZ_ERRORS))
            ).not.toContain('tikz_package_missing');
        }
    });

    test('the package commented out does not count', () => {
        expect(
            kinds(hints(latex('% \\usepackage{tikz}', TIKZ), TIKZ_ERRORS))
        ).toContain('tikz_package_missing');
    });

    test('the package line goes right before \\begin{document}', () => {
        const segments = latex(
            '\\documentclass{article}\n% \\begin{document} в комментарии\n\\begin{document}',
            TIKZ
        );
        expect(
            insertBeforeBeginDocument(segments, '\\usepackage{tikz}')
        ).toEqual({
            index: 0,
            text: '\\documentclass{article}\n% \\begin{document} в комментарии\n\\usepackage{tikz}\n\\begin{document}',
        });
        expect(insertBeforeBeginDocument(latex(TIKZ), 'x')).toBeNull();
    });
});

describe('3. a second document', () => {
    const TWO =
        '\\documentclass{article}\n\\begin{document}\nFirst document.\n\\end{document}\n\\documentclass{article}\n\\begin{document}\nSecond document is lost.\n\\end{document}';

    test('text after \\end{document} is reported even when the build is clean', () => {
        expect(hints(latex(TWO), [])).toEqual([
            { kind: 'text_after_end_document', segment: 1, line: 4 },
        ]);
    });

    test('the rest may sit in the next segments', () => {
        expect(
            hints(
                latex(
                    '\\begin{document}\nA\n\\end{document}',
                    '% заметка',
                    'B'
                ),
                []
            )
        ).toEqual([{ kind: 'text_after_end_document', segment: 1, line: 3 }]);
    });

    test('comments and blank lines after the end are fine', () => {
        expect(
            hints(latex('\\begin{document}\nA\n\\end{document}\n\n% всё'), [])
        ).toEqual([]);
    });
});

describe('4. \\foreach with \\pgfmathsetmacro inside axis', () => {
    test('is recognised by the code when the build failed', () => {
        const code =
            '\\documentclass{article}\n\\usepackage{pgfplots}\n\\pgfplotsset{compat=1.17}\n\\begin{document}\n\\begin{tikzpicture}\n\\begin{axis}[xmin=0,xmax=5]\n\\foreach \\x in {1,2,3} {\n  \\pgfmathsetmacro{\\y}{0.8*\\x}\n  \\draw (axis cs:\\x,0) rectangle (axis cs:\\x+0.5,\\y);\n}\n\\end{axis}\n\\end{tikzpicture}\n\\end{document}';
        const found = hints(latex(code), [
            'LaTeX Error: \\begin{tikzpicture} on input line 5 ended by \\end{document}.',
            'Extra }, or forgotten \\endgroup.',
            'Undefined control sequence.',
        ]);
        expect(found).toContainEqual({
            kind: 'foreach_in_axis',
            segment: 1,
            line: 6,
        });
        // окружения в коде закрыты, хоть сервер и пишет обратное
        expect(kinds(found)).not.toContain('unclosed_environment');
        expect(hints(latex(code), [])).toEqual([]);
    });
});

describe('5. label=\\asbuk* in enumitem', () => {
    const LIST =
        '\\documentclass{article}\n\\usepackage{enumitem}\n\\begin{document}\n\\begin{enumerate}[label=\\asbuk*)]\n\\item one\n\\end{enumerate}\n\\end{document}';

    test('offers to define the counter in the preamble', () => {
        expect(
            hints(latex(LIST), [
                "You can't use `\\relax' after \\the.",
                'Missing number, treated as zero.',
            ])
        ).toContainEqual({
            kind: 'asbuk_counter',
            fix: 'add_asbuk_counter',
            segment: 1,
            line: 4,
        });
        expect(asbukCounterLines(latex(LIST))).toBe(
            '\\makeatletter\n\\AddEnumerateCounter{\\asbuk}{\\@asbuk}{б}\n\\makeatother'
        );
    });

    test('a defined counter means another cause', () => {
        expect(
            kinds(
                hints(
                    latex(
                        LIST.replace(
                            '\\begin{document}',
                            '\\AddEnumerateCounter{\\asbuk}{\\@asbuk}{б}\n\\begin{document}'
                        )
                    ),
                    ["You can't use `\\relax' after \\the."]
                )
            )
        ).not.toContain('asbuk_counter');
    });
});

describe('6. an environment left open', () => {
    test('points to the line where it begins', () => {
        const found = hints(
            latex(
                '\\documentclass{article}\n\\usepackage{tikz}\n\\begin{document}\n\\begin{tikzpicture}\n\\draw (0,0) rectangle (1,1);\n\\end{document}'
            ),
            [
                'Missing } inserted.',
                'LaTeX Error: \\begin{tikzpicture} on input line 4 ended by \\end{document}.',
            ]
        );
        expect(found).toContainEqual({
            kind: 'unclosed_environment',
            environment: 'tikzpicture',
            segment: 1,
            line: 4,
        });
    });

    test('works across segments and ignores verbatim and comments', () => {
        const found = hints(
            latex(
                '\\begin{itemize}\n\\item one',
                '\\begin{verbatim}\n\\begin{table}\n\\end{verbatim}\n% \\begin{figure}',
                'Text'
            ),
            [
                'LaTeX Error: \\begin{itemize} on input line 27 ended by \\end{document}.',
            ]
        );
        expect(found).toEqual([
            {
                kind: 'unclosed_environment',
                environment: 'itemize',
                segment: 1,
                line: 1,
            },
        ]);
    });

    test('balanced environments give no hint', () => {
        expect(
            hints(latex('\\begin{itemize}', '\\item a\n\\end{itemize}'), [
                'Undefined control sequence.',
            ])
        ).toEqual([]);
    });
});

describe('comment 1. Cyrillic in an index under pdfLaTeX', () => {
    const FORMULA = '$\\bar{x}_в$ и $v^ср$';

    test('offers to wrap the index in \\text', () => {
        expect(
            hints(latex(FORMULA), [
                'Missing } inserted.',
                'Missing { inserted.',
            ])
        ).toEqual([
            {
                kind: 'cyrillic_index',
                fix: 'wrap_cyrillic_index',
                segment: 1,
                line: 1,
            },
        ]);
        expect(wrapCyrillicIndexes(`${FORMULA} % x_в`)).toBe(
            '$\\bar{x}_{\\text{в}}$ и $v^{\\text{ср}}$ % x_в'
        );
    });

    test('XeLaTeX reads Unicode itself: no hint', () => {
        expect(
            hints(latex(FORMULA), ['Missing } inserted.'], 'xelatex')
        ).toEqual([]);
    });
});

describe('comment 2. non-breaking spaces from a paste', () => {
    test('are counted and replaced', () => {
        const code =
            '\\begin{axis}[\u00a0\u00a0axis lines=middle]\n\\end{axis}';
        expect(
            hints(latex(code), [
                "Package pgfkeys Error: I do not know the key '/tikz/  axis lines'",
            ])
        ).toContainEqual({
            kind: 'non_breaking_spaces',
            fix: 'replace_nbsp',
            count: 2,
            segment: 1,
            line: 1,
        });
        expect(replaceNonBreakingSpaces('a\u00a0b\u202fc\u2007d')).toBe(
            'a b c d'
        );
    });

    test('without errors they are not a problem', () => {
        expect(hints(latex('a\u00a0b'), [])).toEqual([]);
    });
});

describe('comment 3. preamble and document body mixed', () => {
    test('text before \\begin{document}', () => {
        expect(
            kinds(
                hints(
                    latex('\\documentclass{article}\nText\n\\end{document}'),
                    ['LaTeX Error: Missing \\begin{document}.']
                )
            )
        ).toEqual(['text_before_begin_document']);
    });

    test('a package without a preamble of its own', () => {
        expect(
            kinds(
                hints(
                    latex(
                        '\\usepackage{tikz}\n\\begin{tikzpicture}\\end{tikzpicture}'
                    ),
                    [
                        'LaTeX Error: \\usepackage before \\documentclass.',
                        'LaTeX Error: Missing \\begin{document}.',
                    ]
                )
            )
        ).toEqual(['package_without_preamble']);
    });

    test('a whole document with its preamble inside another', () => {
        expect(
            hints(
                latex(
                    '\\documentclass{article}\n\\begin{document}\nIntro',
                    '\\documentclass{article}\n\\usepackage{amsmath}\nInner'
                ),
                ['LaTeX Error: Can be used only in preamble.']
            )
        ).toEqual([{ kind: 'preamble_in_body', segment: 2, line: 1 }]);
    });
});

test('markdown and computation segments are not LaTeX code', () => {
    expect(
        detectLatexHints({
            segments: [
                {
                    id: 1,
                    type: 'md',
                    text: 'x_в \u00a0',
                    parameters: { visible: true },
                },
            ],
            errors: [error('Missing } inserted.')],
        })
    ).toEqual([]);
});

// случаи из ревью
describe('edge cases', () => {
    test('a skip with a decimal comma is a real skip', () => {
        expect(
            kinds(
                hints(latex('a\\\\[0,5cm]b\\\\[ ,5em]'), [
                    'Illegal unit of measure (pt inserted).',
                ])
            )
        ).not.toContain('bracket_after_line_break');
        expect(escapeBracketsAfterBreak('a\\\\[0,5cm]b')).toBe('a\\\\[0,5cm]b');
    });

    test('[ on the next line after \\\\ is found and fixed', () => {
        const table = 'a & b \\\\\n[0,1] & c \\\\';
        expect(
            hints(latex(table), ['Illegal unit of measure (pt inserted).'])
        ).toContainEqual({
            kind: 'bracket_after_line_break',
            fix: 'escape_bracket',
            segment: 1,
            line: 1,
        });
        expect(escapeBracketsAfterBreak(table)).toBe(
            'a & b \\\\{}\n[0,1] & c \\\\'
        );
    });

    test('a Cyrillic underscore outside formulas is not an index', () => {
        const text =
            '\\includegraphics{рис_схема.png}\n\\label{eq_скорость}\n$v_ср$ и \\[ a^в \\] и \\begin{equation} x_м \\end{equation}';
        expect(wrapCyrillicIndexes(text)).toBe(
            '\\includegraphics{рис_схема.png}\n\\label{eq_скорость}\n$v_{\\text{ср}}$ и \\[ a^{\\text{в}} \\] и \\begin{equation} x_{\\text{м}} \\end{equation}'
        );
        expect(
            kinds(
                hints(latex('\\includegraphics{рис_схема.png}'), [
                    'Missing { inserted.',
                ])
            )
        ).toEqual([]);
        // \$ это знак доллара, а не начало формулы
        expect(wrapCyrillicIndexes('цена \\$5 за файл_а.txt')).toBe(
            'цена \\$5 за файл_а.txt'
        );
    });

    test('without amsmath the index gets \\textrm', () => {
        expect(wrapCyrillicIndexes('$x_в$', '\\textrm')).toBe(
            '$x_{\\textrm{в}}$'
        );
    });

    test('classes and packages that load TikZ themselves count as loaded', () => {
        for (const preamble of [
            '\\documentclass[tikz,border=2pt]{standalone}',
            '\\usepackage{tkz-euclide}',
            '\\usepackage{chemfig}',
        ]) {
            expect(
                kinds(
                    hints(
                        latex(
                            `${preamble}\n\\begin{tikzpicture}\\end{tikzpicture}`
                        ),
                        ['Undefined control sequence.']
                    )
                )
            ).not.toContain('tikz_package_missing');
        }
    });

    test('a package goes right before \\begin{document} on the same line', () => {
        expect(
            insertBeforeBeginDocument(
                latex('\\documentclass{article}\\begin{document}Hi'),
                '\\usepackage{tikz}'
            )
        ).toEqual({
            index: 0,
            text: '\\documentclass{article}\\usepackage{tikz}\n\\begin{document}Hi',
        });
    });
});

// GH-336: тексты ошибок сняты гостевой сборкой на проде 09.12.2026
describe('GH-336 already defined and formula commands in text', () => {
    const BABEL_PROB = [
        '\\documentclass{article}',
        '\\usepackage[T2A]{fontenc}',
        '\\usepackage[utf8]{inputenc}',
        '\\usepackage[russian]{babel}',
        '\\usepackage{amssymb}',
        '\\newcommand{\\Prob}{\\mathbb{P}}',
        '\\begin{document}',
        '$\\Prob(A)$',
        '\\end{document}',
    ].join('\n');

    test('own macro defined by a package: \\renewcommand at its line', () => {
        expect(
            hints(latex(BABEL_PROB), [
                'LaTeX Error: Command \\Prob already defined.',
            ])
        ).toContainEqual({
            kind: 'command_already_defined',
            fix: 'renewcommand',
            commands: ['Prob'],
            segment: 1,
            line: 6,
        });
    });

    test('newtxmath with amssymb: amssymb goes away', () => {
        const found = hints(
            latex(
                '\\documentclass{article}\n\\usepackage{newtxmath}\n\\usepackage{amssymb}\n\\begin{document}\n$x$\n\\end{document}'
            ),
            ['LaTeX Error: Command \\Bbbk already defined.']
        );
        expect(found).toContainEqual({
            kind: 'amssymb_conflict',
            fix: 'remove_amssymb',
            segment: 1,
            line: 3,
        });
        expect(kinds(found)).not.toContain('command_already_defined');
    });

    const NS = [
        '\\documentclass{article}',
        '\\usepackage{amsmath}',
        '\\newcommand{\\Ns}{\\text{N}\\cdot\\text{s/m}}',
        '\\begin{document}',
        '\\begin{itemize}',
        '\\item b [\\Ns] damping',
        '\\end{itemize}',
        '\\end{document}',
    ].join('\n');

    test('macro with \\cdot used in text: \\ensuremath at its definition', () => {
        expect(
            hints(latex(NS), [
                'Missing $ inserted.',
                'LaTeX Error: Command \\end{itemize} invalid in math mode.',
            ])
        ).toContainEqual({
            kind: 'math_in_macro',
            fix: 'ensuremath',
            commands: ['Ns'],
            segment: 1,
            line: 3,
        });
    });

    test('macro used only in formulas is fine', () => {
        const onlyInMath = NS.replace('[\\Ns]', '$[\\Ns]$');
        expect(
            kinds(hints(latex(onlyInMath), ['Missing $ inserted.']))
        ).not.toContain('math_in_macro');
    });

    test('macro already wrapped in \\ensuremath is fine', () => {
        const ensured = NS.replace(
            '{\\text{N}\\cdot\\text{s/m}}',
            '{\\ensuremath{\\text{N}\\cdot\\text{s/m}}}'
        );
        expect(
            kinds(hints(latex(ensured), ['Missing $ inserted.']))
        ).not.toContain('math_in_macro');
    });

    test('formula command right in the text: its line, no fix', () => {
        expect(
            hints(latex('Сила $F$ равна m \\cdot a, а $a$ ускорение.'), [
                'Missing $ inserted.',
            ])
        ).toContainEqual({
            kind: 'math_command_in_text',
            command: '\\cdot',
            segment: 1,
            line: 1,
        });
    });

    test('\\underline and \\vdots work in text too and are not blamed', () => {
        expect(
            hints(latex('Сила $F$ \\underline{важна}, \\vdots и m \\cdot a.'), [
                'Missing $ inserted.',
            ])
        ).toContainEqual(
            expect.objectContaining({
                kind: 'math_command_in_text',
                command: '\\cdot',
            })
        );
    });

    test('formula commands inside formulas and \\ensuremath give no hint', () => {
        expect(
            kinds(
                hints(
                    latex(
                        '$a \\cdot b$, \\[ \\alpha \\] и \\ensuremath{\\beta}\n\\begin{equation}\\sum x\\end{equation}'
                    ),
                    ['Missing $ inserted.']
                )
            )
        ).not.toContain('math_command_in_text');
    });

    test('without the error there is no hint', () => {
        expect(kinds(hints(latex(NS), []))).not.toContain('math_in_macro');
    });
});
