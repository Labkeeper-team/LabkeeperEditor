import {
    CompileErrorResult,
    LatexCompiler,
    Segment,
} from '../../../model/domain.ts';
import {
    addDocumentclass,
    addMacroArguments,
    closeDisplayMath,
    cutPreamble,
    moveTagsOut,
    removeBlankLinesInSetup,
    removeLineBreaks,
    takeHeaderText,
    addTikzLibrary,
    escapePercentComments,
    nearestCommand,
    replaceCommandTypos,
    replaceStraightQuotes,
    useExtClass,
    addArraybackslash,
    asbukCounterLines,
    closeUnclosedEnvironment,
    cyrillicFontsForXelatex,
    describeLatexHint,
    detectLatexHints,
    escapeBracketsAfterBreak,
    fontLines,
    insertBeforeBeginDocument,
    addTableToXcolor,
    latexCode,
    escapeTextUnderscores,
    parenthesesToBraces,
    removeBabelLuatexOptions,
    LatexHint,
    latexHintDetails,
    removeBlankLinesInMath,
    LISTINGS_CYRILLIC_LINE,
    missingCyrillicEncodingLines,
    nearestEnvironment,
    needsListingsCyrillic,
    pdflatexDocumentWithPolyglossia,
    removePolyglossia,
    renameEnvironment,
    replaceCyrillicLabels,
    replaceFontCommands,
    replaceListingCharacters,
    replaceNonBreakingSpaces,
    replaceUnicodeCharacters,
    separatePrimesFromSuperscript,
    similarProjectFile,
    unicodeReplaceable,
    wrapCyrillicIndexes,
    xcolorLoadedIndirectly,
} from '../../../viewModel/utils/latexHints.ts';
import { ru } from '../../../viewModel/dictionaries/ru.ts';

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
            fix: 'close_environment',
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
                fix: 'close_environment',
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

// GH-328: тексты ошибок сняты гостевой сборкой на проде 09.12.2026
describe('GH-328 five more frequent LaTeX errors', () => {
    const PREAMBLE =
        '\\documentclass{article}\n\\usepackage[utf8]{inputenc}\n\\usepackage[T2A]{fontenc}\n\\usepackage[russian]{babel}\n\\usepackage{listings}\n\\begin{document}';

    test('Cyrillic without T2A comes first and adds the encoding lines', () => {
        const found = hints(
            latex(
                '\\documentclass{article}\n\\begin{document}\nПривет, «мир»\n\\end{document}'
            ),
            [
                'LaTeX Error: Unicode character П (U+041F)',
                'LaTeX Error: Command \\guillemotleft unavailable in encoding OT1.',
                'LaTeX Error: Unicode character р (U+0440)',
            ]
        );
        expect(found[0]).toEqual({
            kind: 'cyrillic_without_t2a',
            fix: 'add_cyrillic_encoding',
            segment: 1,
            line: 3,
        });
        expect(kinds(found)).not.toContain('unicode_character');
        expect(
            missingCyrillicEncodingLines(
                latex(
                    '\\documentclass{article}\n\\usepackage[utf8]{inputenc}\n\\begin{document}'
                )
            )
        ).toBe(
            '\\usepackage[T2A]{fontenc}\n\\usepackage[english,russian]{babel}'
        );
    });

    test('Greek letters and symbols: one hint with the characters', () => {
        const found = hints(
            latex(`${PREAMBLE}\nЗвёзды α и β. Текст相近. Проверено ✓.`),
            [
                'LaTeX Error: Unicode character α (U+03B1)',
                'LaTeX Error: Unicode character β (U+03B2)',
                'LaTeX Error: Unicode character 相 (U+76F8)',
                'LaTeX Error: Unicode character ✓ (U+2713)',
            ]
        );
        // GH-364: незнакомые символы кнопка оставляет, а подсказка их называет
        expect(found).toContainEqual({
            kind: 'unicode_character',
            fix: 'replace_unicode',
            chars: ['α', 'β', '相', '✓'],
            unknownChars: ['相', '✓'],
            // GH-416: преамбула с T2A, XeLaTeX не советуем
            writtenForPdflatex: true,
            segment: 1,
            line: 7,
        });
    });

    test('a character from a Markdown segment is found there too', () => {
        const segments: Segment[] = [
            ...latex(PREAMBLE),
            {
                id: 2,
                type: 'md',
                text: 'Список ►',
                parameters: { visible: true },
            },
        ];
        expect(
            hints(segments, ['LaTeX Error: Unicode character ► (U+25BA)'])
        ).toContainEqual(expect.objectContaining({ segment: 2, line: 1 }));
    });

    // GH-364: незнакомые символы больше не пропадают молча
    test('Greek becomes formula commands, unknown characters stay', () => {
        expect(
            replaceUnicodeCharacters('Звёзды α и β; $x = α^2$. Текст相近 ✓', [
                'α',
                'β',
                '相',
                '✓',
            ])
        ).toBe('Звёзды $\\alpha$ и $\\beta$; $x = \\alpha^2$. Текст相近 ✓');
    });

    test('Double superscript after a power gets {} before the primes', () => {
        const text = `${PREAMBLE}\nточность $2 \\cdot 10^{-5}''$.`;
        expect(hints(latex(text), ['Double superscript.'])).toContainEqual({
            kind: 'double_superscript',
            fix: 'fix_double_superscript',
            segment: 1,
            line: 7,
        });
        expect(separatePrimesFromSuperscript("$10^{-5}''$ и $x^2'$")).toBe(
            "$10^{-5}{}''$ и $x^2{}'$"
        );
        // штрих вне формулы трогать нельзя
        expect(separatePrimesFromSuperscript("rock'n'roll ^'")).toBe(
            "rock'n'roll ^'"
        );
    });

    const LISTING = `${PREAMBLE}\n\\begin{lstlisting}[language=Python]\nplt.title('open\u2011loop')\n# Расчёт\n\\end{lstlisting}`;

    test('non-ASCII in a listing: the characters and the first place', () => {
        expect(
            hints(latex(LISTING), [
                'LaTeX Error: Invalid UTF-8 byte "80.',
                'LaTeX Error: Invalid UTF-8 byte sequence (\\lst@EC).',
            ])
        ).toContainEqual({
            kind: 'listing_unicode',
            fix: 'fix_listings',
            chars: ['\u2011', 'А–я'],
            segment: 1,
            line: 8,
        });
    });

    test('listings: hyphens become plain, Cyrillic needs the description', () => {
        expect(replaceListingCharacters(LISTING)).toContain(
            "plt.title('open-loop')"
        );
        expect(replaceListingCharacters(LISTING)).toContain('# Расчёт');
        expect(needsListingsCyrillic(latex(LISTING))).toBe(true);
        expect(
            needsListingsCyrillic(
                latex(`${LISTINGS_CYRILLIC_LINE}\n${LISTING}`)
            )
        ).toBe(false);
        expect(LISTINGS_CYRILLIC_LINE).toContain(
            '{я}{{\\cyrya}}1 {Я}{{\\CYRYA}}1'
        );
    });

    test('a file that is not in the project: class or picture', () => {
        expect(
            hints(
                latex('\\documentclass{mospolytech-report}\n\\begin{document}'),
                ["LaTeX Error: File `mospolytech-report.cls' not found."]
            )
        ).toContainEqual({
            kind: 'file_not_found',
            fix: 'open_files',
            file: 'mospolytech-report.cls',
            segment: 1,
            line: 1,
        });
        expect(
            hints(latex(`${PREAMBLE}\n\\includegraphics{missing.png}`), [
                "Package pdftex.def Error: File `missing.png' not found: using draft setting.",
            ])
        ).toContainEqual(
            expect.objectContaining({ file: 'missing.png', line: 7 })
        );
    });

    test('a misspelt environment gets the nearest known one', () => {
        const text = `${PREAMBLE}\n\\begin{numerize}\n\\item a\n\\end{numerize}`;
        expect(
            hints(latex(text), ['LaTeX Error: Environment numerize undefined.'])
        ).toContainEqual({
            kind: 'unknown_environment',
            fix: 'rename_environment',
            environment: 'numerize',
            suggestion: 'enumerate',
            segment: 1,
            line: 7,
        });
        expect(renameEnvironment(text, 'numerize', 'enumerate')).toBe(
            `${PREAMBLE}\n\\begin{enumerate}\n\\item a\n\\end{enumerate}`
        );
        expect(nearestEnvironment('mycustomenv')).toBeUndefined();
        expect(nearestEnvironment('figur*')).toBe('figure*');
    });

    test('XeLaTeX with polyglossia: the monospace font gets Cyrillic', () => {
        const segments = latex(
            '\\documentclass{article}\n\\usepackage{polyglossia}\n\\setdefaultlanguage{russian}\n\\setmainfont{CMU Serif}\n\\begin{document}\nПривет \\texttt{код}\n\\end{document}'
        );
        const found = hints(
            segments,
            [
                'Missing character: There is no о (U+043E) in font [lmmono10-regular]:.',
                'Package polyglossia Error: The current main monospace font,',
            ],
            'xelatex'
        );
        expect(found).toContainEqual({
            kind: 'font_without_cyrillic',
            fix: 'set_cyrillic_fonts',
            fonts: ['mono'],
        });
        expect(fontLines(segments, ['main', 'mono'])).toBe(
            '\\setmonofont{CMU Typewriter Text}'
        );
        expect(
            replaceFontCommands('\\setmainfont[Ligatures=TeX]{Arial}', ['main'])
        ).toBe('\\setmainfont{CMU Serif}');
    });
});

// GH-313: тексты ошибок сняты гостевой сборкой на проде 09.12.2026
describe('GH-313 pdfLaTeX document under XeLaTeX and back', () => {
    const FOR_PDFLATEX =
        '\\documentclass{report}\n\\usepackage[T2A]{fontenc}\n\\usepackage[utf8]{inputenc}\n\\usepackage[russian]{babel}\n\\begin{document}\nПривет\n\\end{document}';

    test('XeLaTeX drops Cyrillic of a pdfLaTeX preamble: switch back', () => {
        const found = hints(
            latex(FOR_PDFLATEX),
            [
                'Missing character: There is no П ("41F) in font larm1000.',
                'Missing character: There is no и ("438) in font larm1000.',
            ],
            'xelatex'
        );
        expect(found).toContainEqual({
            kind: 'back_to_pdflatex',
            fix: 'use_pdflatex',
        });
        expect(kinds(found)).not.toContain('font_without_cyrillic');
    });

    test('T2A breaking in t2aenc.dfu under XeLaTeX: switch back too', () => {
        expect(
            kinds(
                detectLatexHints({
                    segments: latex(FOR_PDFLATEX),
                    errors: [
                        {
                            code: 700,
                            payload: {
                                segmentId: null,
                                line: 46,
                                latexFile:
                                    'usr/local/texlive/2025/texmf-dist/tex/latex/base/t2aenc.dfu',
                                latexErrorMessage:
                                    'Undefined control sequence.',
                            },
                        } as unknown as CompileErrorResult,
                    ],
                    compiler: 'xelatex',
                })
            )
        ).toContain('back_to_pdflatex');
    });

    test('no Cyrillic setup at all under XeLaTeX: fontspec and CMU fonts', () => {
        const segments = latex(
            '\\documentclass{article}\n\\begin{document}\nПривет\n\\end{document}'
        );
        expect(
            hints(
                segments,
                [
                    'Missing character: There is no П (U+041F) in font [lmroman10-regular]:.',
                ],
                'xelatex'
            )
        ).toContainEqual({
            kind: 'font_without_cyrillic',
            fix: 'set_cyrillic_fonts',
            fonts: ['main'],
        });
        expect(fontLines(segments, ['main'])).toBe(
            '\\usepackage{fontspec}\n\\setmainfont{CMU Serif}'
        );
    });

    const POLYGLOSSIA_FOR_PDFLATEX =
        '\\documentclass{report}\n\\usepackage[T2A]{fontenc}\n\\usepackage[utf8]{inputenc}\n\\usepackage{polyglossia}\n\\setdefaultlanguage{russian}\n\\setotherlanguage{english}\n\\begin{document}\nПривет\n\\end{document}';
    const FONTSPEC_ERROR =
        'Package fontspec Error: The fontspec package requires either XeTeX or LuaTeX.';

    test('polyglossia in a pdfLaTeX preamble: babel instead of XeLaTeX', () => {
        expect(
            hints(latex(POLYGLOSSIA_FOR_PDFLATEX), [FONTSPEC_ERROR])
        ).toContainEqual({
            kind: 'polyglossia_with_pdflatex',
            fix: 'replace_polyglossia',
            segment: 1,
            line: 4,
        });
        expect(
            pdflatexDocumentWithPolyglossia(latex(POLYGLOSSIA_FOR_PDFLATEX))
        ).toBe(true);
    });

    test('polyglossia with its own fonts is a XeLaTeX document', () => {
        const xelatexDocument = POLYGLOSSIA_FOR_PDFLATEX.replace(
            '\\setdefaultlanguage{russian}',
            '\\setdefaultlanguage{russian}\n\\setmainfont{CMU Serif}'
        );
        expect(
            kinds(hints(latex(xelatexDocument), [FONTSPEC_ERROR]))
        ).not.toContain('polyglossia_with_pdflatex');
        expect(pdflatexDocumentWithPolyglossia(latex(xelatexDocument))).toBe(
            false
        );
    });

    test('polyglossia lines go away', () => {
        expect(removePolyglossia(POLYGLOSSIA_FOR_PDFLATEX)).toBe(
            '\\documentclass{report}\n\\usepackage[T2A]{fontenc}\n\\usepackage[utf8]{inputenc}\n\\begin{document}\nПривет\n\\end{document}'
        );
    });
});

// GH-328: случаи на границах, где подсказку легко дать неверно
describe('GH-328 edge cases', () => {
    test('in Markdown % is text: a character after it is replaced too', () => {
        expect(replaceUnicodeCharacters('Рост 50% α', ['α'], true)).toBe(
            'Рост 50% $\\alpha$'
        );
        // в LaTeX за % комментарий, его не трогаем
        expect(replaceUnicodeCharacters('Рост 50% α', ['α'])).toBe(
            'Рост 50% α'
        );
    });

    test('a command in a formula gets a space only before a letter', () => {
        expect(replaceUnicodeCharacters('$αx + α^2 + {α}$', ['α'])).toBe(
            '$\\alpha x + \\alpha^2 + {\\alpha}$'
        );
    });

    test('the fix does not touch spaces after other commands', () => {
        const listing =
            '\\begin{lstlisting}\nprint("\\n )")\n\\end{lstlisting}\nα';
        expect(replaceUnicodeCharacters(listing, ['α'])).toBe(
            '\\begin{lstlisting}\nprint("\\n )")\n\\end{lstlisting}\n$\\alpha$'
        );
    });

    test('a known environment from a missing package gets no rename', () => {
        expect(nearestEnvironment('align')).toBeUndefined();
        expect(nearestEnvironment('align*')).toBeUndefined();
        const found = hints(latex('\\begin{align}\nx\n\\end{align}'), [
            'LaTeX Error: Environment align undefined.',
        ]);
        // GH-340: пакет окружения известен, поэтому он и назван
        expect(found).toContainEqual({
            kind: 'package_missing',
            fix: 'add_package',
            package: 'amsmath',
            environment: 'align',
            segment: 1,
            line: 1,
        });
        expect(kinds(found)).not.toContain('unknown_environment');
    });

    test('listing characters right at the start and the end of the body are found and fixed', () => {
        const text =
            '\\begin{lstlisting}[language=Python]\n\u2014 a\nb \u2011\n\\end{lstlisting}\n\u2014 outside';
        expect(replaceListingCharacters(text)).toBe(
            '\\begin{lstlisting}[language=Python]\n- a\nb -\n\\end{lstlisting}\n\u2014 outside'
        );
        expect(
            hints(latex(text), ['LaTeX Error: Invalid UTF-8 byte "80.'])
        ).toContainEqual(
            expect.objectContaining({
                kind: 'listing_unicode',
                chars: ['\u2014', '\u2011'],
                line: 2,
            })
        );
    });

    test('a project of Markdown segments only gets the character hint', () => {
        const segments: Segment[] = [
            {
                id: 1,
                type: 'md',
                text: 'Готово ✓',
                parameters: { visible: true },
            },
        ];
        expect(
            kinds(
                hints(segments, ['LaTeX Error: Unicode character ✓ (U+2713)'])
            )
        ).toEqual(['unicode_character']);
    });

    test('Cyrillic in a MATLAB listing after % still needs the description', () => {
        const matlab =
            '\\begin{lstlisting}\nx = 1; % Расчёт\n\\end{lstlisting}';
        expect(needsListingsCyrillic(latex(matlab))).toBe(true);
        expect(
            hints(latex(matlab), ['LaTeX Error: Invalid UTF-8 byte "A0.'])
        ).toContainEqual(expect.objectContaining({ chars: ['А–я'] }));
    });
});

describe('GH-340: файл не найден', () => {
    const DOC =
        '\\documentclass{article}\n\\usepackage{graphicx}\n\\begin{document}\n\\includegraphics{fig.png}\n\\end{document}';

    test('рядом тот же файл с другим расширением: кнопка замены', () => {
        const found = detectLatexHints({
            segments: latex(DOC),
            errors: [
                error(
                    "Package pdftex.def Error: File `fig.png' not found: using draft setting."
                ),
            ],
            files: ['fig.jpg', 'other.png'],
        });
        expect(found).toContainEqual({
            kind: 'file_not_found',
            fix: 'replace_file_name',
            file: 'fig.png',
            suggestion: 'fig.jpg',
            segment: 1,
            line: 4,
        });
    });

    test('похожего файла нет или их два: открыть файлы', () => {
        for (const files of [[], ['fig.jpg', 'fig.pdf']]) {
            const found = detectLatexHints({
                segments: latex(DOC),
                errors: [error("LaTeX Error: File `fig.png' not found.")],
                files,
            });
            expect(found).toContainEqual(
                expect.objectContaining({
                    kind: 'file_not_found',
                    fix: 'open_files',
                })
            );
        }
    });

    test('другой регистр и папка', () => {
        expect(similarProjectFile('Fig.PNG', ['fig.png'])).toBe('fig.png');
        expect(similarProjectFile('img/fig.png', ['img/fig.jpg'])).toBe(
            'img/fig.jpg'
        );
        expect(similarProjectFile('img/fig.png', ['fig.png'])).toBeUndefined();
        expect(similarProjectFile('fig.png', ['fig.png'])).toBeUndefined();
    });

    test('XeLaTeX пишет о картинке своей фразой', () => {
        const found = hints(
            latex(
                '\\documentclass{article}\n\\usepackage{graphicx}\n\\begin{document}\n\\includegraphics[width=3cm]{logo.png}\n\\end{document}'
            ),
            [
                "Unable to load picture or PDF file 'logo.png'.",
                'Package graphics Error: Division by 0.',
            ],
            'xelatex'
        );
        expect(found).toContainEqual(
            expect.objectContaining({
                kind: 'file_not_found',
                file: 'logo.png',
                line: 4,
            })
        );
    });
});

describe('GH-340: неизвестное окружение', () => {
    const DOC =
        '\\documentclass{article}\n\\begin{document}\n\\begin{numerize}\n\\item one\n\\end{document}';

    test('numerize: предложение enumerate без совета дописать \\end', () => {
        const found = hints(latex(DOC), [
            'LaTeX Error: Environment numerize undefined.',
            'LaTeX Error: \\begin{numerize} on input line 3 ended by \\end{document}.',
        ]);
        expect(found).toContainEqual(
            expect.objectContaining({
                kind: 'unknown_environment',
                suggestion: 'enumerate',
            })
        );
        expect(kinds(found)).not.toContain('unclosed_environment');
    });

    test('subfigure и [H] без пакетов называют пакет', () => {
        const preamble = '\\documentclass{article}\n\\begin{document}\n';
        expect(
            hints(
                latex(
                    `${preamble}\\begin{figure}\n\\begin{subfigure}{0.5\\linewidth}\nx\n\\end{subfigure}\n\\end{figure}\n\\end{document}`
                ),
                ['LaTeX Error: Environment subfigure undefined.']
            )
        ).toContainEqual(
            expect.objectContaining({
                kind: 'package_missing',
                fix: 'add_package',
                package: 'subcaption',
                line: 4,
            })
        );
        expect(
            hints(
                latex(
                    `${preamble}\\begin{figure}[H]\nx\n\\end{figure}\n\\end{document}`
                ),
                ["LaTeX Error: Unknown float option `H'."]
            )
        ).toContainEqual(
            expect.objectContaining({
                kind: 'package_missing',
                package: 'float',
                line: 3,
            })
        );
        // пакет уже подключён: дело не в нём
        expect(
            kinds(
                hints(
                    latex(
                        `\\documentclass{article}\n\\usepackage{float}\n\\begin{document}\n\\begin{figure}[H]\nx\n\\end{figure}\n\\end{document}`
                    ),
                    ["LaTeX Error: Unknown float option `H'."]
                )
            )
        ).not.toContain('package_missing');
    });
});

describe('GH-340: Misplaced \\noalign', () => {
    test('линия вне таблицы', () => {
        const found = hints(
            latex(
                '\\documentclass{article}\n\\usepackage{booktabs}\n\\begin{document}\nText\n\\specialrule{2.5pt}{4pt}{6pt}\n\\begin{tabular}{c}\n\\hline\na\n\\end{tabular}\n\\end{document}'
            ),
            ['Misplaced \\noalign.']
        );
        expect(found).toContainEqual({
            kind: 'rule_outside_table',
            segment: 1,
            line: 5,
        });
        expect(kinds(found)).not.toContain('centering_in_table');
    });

    test('\\centering в колонке p{} без \\arraybackslash', () => {
        const table =
            '\\begin{tabular}{|p{3cm}|p{3cm}|}\n\\hline\n\\centering A & \\centering B \\\\\n\\hline\n\\end{tabular}';
        const found = hints(
            latex(
                `\\documentclass{article}\n\\usepackage{array}\n\\begin{document}\n${table}\n\\end{document}`
            ),
            [
                'Misplaced \\noalign.',
                'Extra alignment tab has been changed to \\cr.',
            ]
        );
        expect(found).toContainEqual({
            kind: 'centering_in_table',
            fix: 'add_arraybackslash',
            segment: 1,
            line: 6,
        });
        // линии внутри таблицы на своём месте
        expect(kinds(found)).not.toContain('rule_outside_table');
        expect(addArraybackslash(table)).toBe(
            '\\begin{tabular}{|p{3cm}|p{3cm}|}\n\\hline\n\\centering\\arraybackslash A & \\centering\\arraybackslash B \\\\\n\\hline\n\\end{tabular}'
        );
        // уже исправленное не трогаем, и вне таблицы тоже
        expect(
            addArraybackslash(
                '\\centering\n\\begin{tabular}{>{\\centering\\arraybackslash}p{1cm}}\na\n\\end{tabular}'
            )
        ).toBe(
            '\\centering\n\\begin{tabular}{>{\\centering\\arraybackslash}p{1cm}}\na\n\\end{tabular}'
        );
    });
});

describe('GH-340: скобки не сходятся', () => {
    test('лишняя } и незакрытая { после комментария', () => {
        expect(
            hints(latex('Text\n\\textbf{a}}\nmore'), ["Too many }'s."])
        ).toContainEqual({ kind: 'unbalanced_braces', segment: 1, line: 2 });
        expect(
            hints(latex('\\textbf{bold\n% end}\n\n\\section{X}'), [
                'Paragraph ended before \\textbf was complete.',
            ])
        ).toContainEqual({ kind: 'unbalanced_braces', segment: 1, line: 1 });
    });
});

describe('GH-340: кнопка «Дописать \\end»', () => {
    test('перед \\end{document} своего сегмента', () => {
        const segments = latex(
            '\\documentclass{article}\n\\begin{document}\n\\begin{itemize}\n\\item one\n\\end{document}'
        );
        expect(closeUnclosedEnvironment(segments)).toEqual({
            index: 0,
            text: '\\documentclass{article}\n\\begin{document}\n\\begin{itemize}\n\\item one\n\\end{itemize}\n\\end{document}',
        });
    });

    test('вложенное: перед \\end внешнего, в его сегменте', () => {
        const segments = latex(
            '\\begin{figure}\n  \\begin{center}\n  x',
            'text\n  \\end{figure}'
        );
        expect(closeUnclosedEnvironment(segments)).toEqual({
            index: 1,
            text: 'text\n\\end{center}\n  \\end{figure}',
        });
    });

    test('без \\end{document}: в конец сегмента', () => {
        const segments = latex('\\begin{itemize}\n\\item one', 'Text');
        expect(closeUnclosedEnvironment(segments)).toEqual({
            index: 0,
            text: '\\begin{itemize}\n\\item one\n\\end{itemize}',
        });
        expect(closeUnclosedEnvironment(latex('\\begin{a}\\end{a}'))).toBe(
            null
        );
    });
});

describe('GH-342: оборванный код', () => {
    test('tikz без конца: подсказка про неполную вставку вместо tikz и \\end', () => {
        const found = hints(
            latex(
                '\\begin{tikzpicture}[thick]\n  \\draw (0,0) -- (1,1);\n  \\draw[red, very thick]'
            ),
            [
                'Undefined control sequence.',
                'LaTeX Error: \\begin{tikzpicture} on input line 3 ended by \\end{document}.',
            ]
        );
        expect(found).toContainEqual({
            kind: 'truncated_code',
            environment: 'tikzpicture',
            segment: 1,
            line: 3,
        });
        expect(kinds(found)).not.toContain('tikz_package_missing');
        expect(kinds(found)).not.toContain('unclosed_environment');
    });

    test.each([
        '\\begin{figure}\n\\includegraphics[width=',
        '\\begin{tabular}{cc}\na & b \\\\\n\\textbf{c',
        '\\begin{tikzpicture}\n\\draw (0,0) -- (1,1)',
    ])('%s', (text) => {
        expect(
            kinds(hints(latex(text), ['Undefined control sequence.']))
        ).toContain('truncated_code');
    });

    test('просто забытый \\end остаётся незакрытым окружением', () => {
        const found = hints(latex('\\begin{itemize}\n\\item one'), [
            'LaTeX Error: \\begin{itemize} on input line 1 ended by \\end{document}.',
        ]);
        expect(kinds(found)).toEqual(['unclosed_environment']);
        // интервал в тексте не делает код оборванным
        expect(
            kinds(
                hints(latex('\\begin{itemize}\n\\item x in [0, 1)'), [
                    'LaTeX Error: \\begin{itemize} on input line 1 ended by \\end{document}.',
                ])
            )
        ).toEqual(['unclosed_environment']);
    });
});

describe('GH-349: русская буква в label=', () => {
    const DOC =
        '\\documentclass{article}\n\\usepackage[utf8]{inputenc}\n\\usepackage[russian]{babel}\n\\usepackage{enumitem}\n\\begin{document}\n\\begin{enumerate}[label=\\а)]\n\\item x = 1\n\\end{enumerate}\n\\end{document}';

    test('лог с Invalid UTF-8 byte даёт подсказку про \\asbuk*', () => {
        const found = hints(latex(DOC), [
            'LaTeX Error: Invalid UTF-8 byte "D0.',
            'Undefined control sequence.',
        ]);
        expect(found).toContainEqual({
            kind: 'cyrillic_label',
            fix: 'use_asbuk',
            command: '\\а',
            segment: 1,
            line: 6,
        });
    });

    test('исправление: \\asbuk* в label= и счётчик в преамбулу', () => {
        expect(replaceCyrillicLabels('[label=\\а)] [label = {\\А.}]')).toBe(
            '[label=\\asbuk*)] [label = {\\Asbuk*.}]'
        );
        // \аб это не одна буква: такую команду мог определить сам человек
        expect(replaceCyrillicLabels('[label=\\аб)]')).toBe('[label=\\аб)]');
        const fixed = latex(replaceCyrillicLabels(DOC));
        expect(asbukCounterLines(fixed)).toContain(
            '\\AddEnumerateCounter{\\asbuk}{\\@asbuk}{б}'
        );
    });

    test('без своей преамбулы подсказка без кнопки', () => {
        const found = hints(
            latex('\\begin{enumerate}[label=\\а)]\n\\item x\n\\end{enumerate}'),
            ['Undefined control sequence.']
        );
        expect(found).toContainEqual({
            kind: 'cyrillic_label',
            command: '\\а',
            segment: 1,
            line: 1,
        });
    });
});

// GH-343: целый документ, подключённый файлом, и пустые сегменты рядом с .tex
describe('whole document in a project file', () => {
    const MAIN = [
        '\\documentclass{article}',
        '\\begin{document}',
        'Main text',
        '\\input{final.tex}',
        '\\end{document}',
    ].join('\n');
    const preambleError = (latexFile?: string) =>
        ({
            code: 700,
            payload: {
                segmentId: latexFile ? null : 1,
                line: 1,
                latexErrorMessage: 'LaTeX Error: Can be used only in preamble.',
                ...(latexFile ? { latexFile } : {}),
            },
        }) as unknown as CompileErrorResult;

    test('the hint names the included file, not the segment', () => {
        const found = detectLatexHints({
            segments: latex(MAIN),
            errors: [preambleError('final.tex')],
            files: ['final.tex', 'fig.png'],
        });

        expect(found).toContainEqual(
            expect.objectContaining({
                kind: 'full_document_input',
                fix: 'open_file',
                file: 'final.tex',
                segment: 1,
                line: 4,
            })
        );
        expect(kinds(found)).not.toContain('preamble_in_body');
    });

    test('without a file in the error the only included project file is named', () => {
        const found = detectLatexHints({
            segments: latex(MAIN.replace('final.tex', 'final')),
            errors: [preambleError()],
            files: ['final.tex'],
        });

        expect(found).toContainEqual(
            expect.objectContaining({
                kind: 'full_document_input',
                file: 'final.tex',
            })
        );
    });

    test('a preamble written in the segment body is still about the segment', () => {
        const found = detectLatexHints({
            segments: latex(
                '\\documentclass{article}\n\\begin{document}\n\\usepackage{x}\n\\end{document}'
            ),
            errors: [preambleError()],
            files: ['final.tex'],
        });

        expect(kinds(found)).toContain('preamble_in_body');
        expect(kinds(found)).not.toContain('full_document_input');
    });

    test('empty segments beside a .tex file warn about a blank document', () => {
        for (const segments of [[], latex(''), latex('% only a comment\n')]) {
            expect(
                detectLatexHints({
                    segments,
                    errors: [],
                    files: ['thesis.tex', 'fig.png'],
                })
            ).toEqual([
                {
                    kind: 'empty_document',
                    fix: 'open_file',
                    file: 'thesis.tex',
                },
            ]);
        }
    });

    test('no warning with text in the segments, or without .tex', () => {
        for (const [segments, files] of [
            [latex('Text'), ['thesis.tex']],
            [latex(''), ['fig.png']],
        ] as const) {
            expect(
                kinds(
                    detectLatexHints({
                        segments: [...segments],
                        errors: [],
                        files: [...files],
                    })
                )
            ).not.toContain('empty_document');
        }
    });
});

// GH-362: \verb|…| и verbatim показывают команды как текст, это не разметка
describe('verbatim text is not code', () => {
    test('\\verb|\\end{document}| is not a second document, even after a good build', () => {
        expect(
            kinds(
                hints(
                    latex(
                        '\\documentclass{article}\n\\begin{document}\nUse \\verb|\\end{document}| to finish the document.\n\\end{document}'
                    ),
                    []
                )
            )
        ).not.toContain('text_after_end_document');
    });

    test('\\verb+\\begin{enumerate}+ does not open an environment', () => {
        expect(
            kinds(
                hints(
                    latex(
                        '\\documentclass{article}\n\\usepackage{graphicx}\n\\begin{document}\nUse \\verb+\\begin{enumerate}+ to start a list.\n\\includegraphics{missing.jpg}\n\\end{document}'
                    ),
                    ["LaTeX Error: File `missing.jpg' not found."]
                )
            )
        ).not.toContain('unclosed_environment');
    });

    test('a verbatim block and \\verb* are skipped too, % inside \\verb is not a comment', () => {
        const found = kinds(
            hints(
                latex(
                    '\\begin{document}\n\\begin{verbatim}\n\\end{document}\n\\begin{itemize}\n\\end{verbatim}\nRate \\verb*|50% \\begin{table}| ok\n\\end{document}'
                ),
                ['Undefined control sequence.']
            )
        );
        expect(found).not.toContain('text_after_end_document');
        expect(found).not.toContain('unclosed_environment');
    });

    test('a real unclosed environment next to \\verb is still found', () => {
        expect(
            kinds(
                hints(
                    latex(
                        '\\begin{document}\n\\verb|x|\n\\begin{itemize}\n\\item a\n\\end{document}'
                    ),
                    [
                        'LaTeX Error: \\begin{itemize} on input line 3 ended by \\end{document}.',
                    ]
                )
            )
        ).toContain('unclosed_environment');
    });

    test('\\\\verb is a line break and the word verb, not \\verb', () => {
        expect(
            kinds(
                hints(
                    latex(
                        '\\begin{document}\na \\\\verb|x|\n\\end{document}\ntail'
                    ),
                    []
                )
            )
        ).toContain('text_after_end_document');
    });
});

// GH-364: автофиксы не портят формулы и единицы измерения
describe('fixes keep formulas and units', () => {
    const PDFLATEX = [
        '\\documentclass{article}',
        '\\usepackage[T2A]{fontenc}',
        '\\usepackage[utf8]{inputenc}',
        '\\usepackage[russian]{babel}',
        '\\usepackage{amsmath}',
        '\\begin{document}',
    ].join('\n');

    test('Cyrillic inside index braces is wrapped too, \\text stays as it is', () => {
        expect(
            wrapCyrillicIndexes(
                '$I_{д,\\text{теор}} = \\frac{1}{2} m_д R_д^2$ и $I_{д+к}$'
            )
        ).toBe(
            '$I_{\\text{д},\\text{теор}} = \\frac{1}{2} m_{\\text{д}} R_{\\text{д}}^2$ и $I_{\\text{д}+\\text{к}}$'
        );
    });

    test('words in an index stay one \\text, text outside formulas is not touched', () => {
        expect(
            wrapCyrillicIndexes('Индекс_{сред} и $v_{скорость звука}^{2}$')
        ).toBe('Индекс_{сред} и $v_{\\text{скорость звука}}^{2}$');
    });

    test('Cyrillic in index braces is found without an error: pdfLaTeX drops it silently', () => {
        const found = hints(
            latex(`${PDFLATEX}\n$I_{д,\\text{теор}} = 1$\n\\end{document}`),
            []
        );
        expect(found).toContainEqual(
            expect.objectContaining({
                kind: 'cyrillic_index',
                fix: 'wrap_cyrillic_index',
                segment: 1,
                line: 7,
            })
        );
    });

    test('Cyrillic index inside text nested in a formula is wrapped', () => {
        // GH-440: $ внутри \text{…} в формуле открывает свою формулу, внешняя не кончается на нём
        expect(wrapCyrillicIndexes('$\\text{формула $x_д$}$')).toBe(
            '$\\text{формула $x_{\\text{д}}$}$'
        );
        expect(
            wrapCyrillicIndexes(
                '$\\text{внешний $\\text{внутренний $x_д$}$}$'
            )
        ).toBe(
            '$\\text{внешний $\\text{внутренний $x_{\\text{д}}$}$}$'
        );
        expect(
            hints(
                latex(`${PDFLATEX}\n$\\text{формула $x_д$}$\n\\end{document}`),
                ['Missing } inserted.']
            )
        ).toContainEqual({
            kind: 'cyrillic_index',
            fix: 'wrap_cyrillic_index',
            segment: 1,
            line: 7,
        });
    });

    test('with mathtext or under XeLaTeX Cyrillic in formulas prints, no hint', () => {
        expect(
            kinds(
                hints(
                    latex(
                        `${PDFLATEX.replace('\\usepackage{amsmath}', '\\usepackage{mathtext}')}\n$I_{д}$\n\\end{document}`
                    ),
                    []
                )
            )
        ).not.toContain('cyrillic_index');
        expect(
            kinds(
                hints(
                    latex(`${PDFLATEX}\n$I_{д}$\n\\end{document}`),
                    [],
                    'xelatex'
                )
            )
        ).not.toContain('cyrillic_index');
    });

    test('a cyrletters math font prints Cyrillic too: in its own preamble or in the server one', () => {
        const CYRLETTERS = '\\DeclareSymbolFont{cyrletters}{T2A}{cmr}{m}{it}';
        const found = (segments: Segment[], header?: string) =>
            kinds(
                detectLatexHints({
                    segments,
                    errors: [],
                    compiler: 'pdflatex',
                    header,
                })
            );
        expect(
            found(
                latex(
                    `${PDFLATEX.replace('\\begin{document}', `${CYRLETTERS}\n\\begin{document}`)}\n$v_{ср}$\n\\end{document}`
                )
            )
        ).not.toContain('cyrillic_index');
        // без своей преамбулы сегменты оборачивает автопреамбула сервера
        expect(
            found(latex('$v_{ср}$'), `\\documentclass{article}\n${CYRLETTERS}`)
        ).not.toContain('cyrillic_index');
        expect(found(latex('$v_{ср}$'), '\\documentclass{article}')).toContain(
            'cyrillic_index'
        );
        // своя преамбула заменяет серверную целиком
        expect(
            found(
                latex(`${PDFLATEX}\n$v_{ср}$\n\\end{document}`),
                `\\documentclass{article}\n${CYRLETTERS}`
            )
        ).toContain('cyrillic_index');
    });

    test('a superscript minus and digits become one power, not a lost sign', () => {
        expect(
            replaceUnicodeCharacters('Плотность: $n$ (см⁻³), м² и H₂O', [
                '⁻',
                '³',
                '²',
                '₂',
            ])
        ).toBe('Плотность: $n$ (см$^{-3}$), м$^{2}$ и H$_{2}$O');
    });

    test('a power inside a formula stays in it', () => {
        expect(replaceUnicodeCharacters('$10⁻³ + x₁$', ['⁻', '³', '₁'])).toBe(
            '$10^{-3} + x_{1}$'
        );
    });

    test('the typographic minus and the two-way arrow are replaced, not deleted', () => {
        expect(
            replaceUnicodeCharacters('Изменение: −50,4\\%, связь A ↔ B.', [
                '−',
                '↔',
            ])
        ).toBe('Изменение: $-$50,4\\%, связь A $\\leftrightarrow$ B.');
    });

    test('characters side by side make one formula, never $$', () => {
        expect(replaceUnicodeCharacters('αβ и $x$²', ['α', 'β', '²'])).toBe(
            '$\\alpha\\beta$ и $x${}$^{2}$'
        );
    });

    test('emoji are removed, unknown characters stay and are named', () => {
        expect(replaceUnicodeCharacters('Готово 🙂 ✓', ['🙂', '✓'])).toBe(
            'Готово  ✓'
        );
        const found = hints(latex(`${PDFLATEX}\nГотово ✓\n\\end{document}`), [
            'LaTeX Error: Unicode character ✓ (U+2713)',
        ]);
        // кнопке нечего менять: её нет, а текст называет символ
        expect(found).toContainEqual(
            expect.objectContaining({
                kind: 'unicode_character',
                chars: ['✓'],
                unknownChars: ['✓'],
            })
        );
        expect(
            found.find((hint) => hint.kind === 'unicode_character')?.fix
        ).toBeUndefined();
    });

    test('arrow pictographs become arrows, check and cross marks are not deleted', () => {
        expect(replaceUnicodeCharacters('A ➡ B, ⬆ рост', ['➡', '⬆'])).toBe(
            'A $\\to$ B, $\\uparrow$ рост'
        );
        // в таблице это «да» и «нет»: пустые ячейки меняли бы смысл
        expect(
            replaceUnicodeCharacters('| да ✔ | нет ❌ | ✅ 🚀 |', [
                '✔',
                '❌',
                '✅',
                '🚀',
            ])
        ).toBe('| да ✔ | нет ❌ | ✅  |');
        for (const mark of ['☑', '✅', '✔', '✖', '❌', '❎']) {
            expect(unicodeReplaceable(mark)).toBe(false);
        }
        expect(unicodeReplaceable('➡')).toBe(true);
    });
});

// GH-364: в аналитике видно, какая подсказка, с кнопкой ли и где, без текста кода
test('hint details for analytics carry the place and counts, not the code', () => {
    expect(
        latexHintDetails({
            kind: 'unicode_character',
            fix: 'replace_unicode',
            chars: ['α', '✓'],
            unknownChars: ['✓'],
            segment: 2,
            line: 5,
        })
    ).toEqual({
        kind: 'unicode_character',
        has_fix: true,
        fix: 'replace_unicode',
        segment: 2,
        line: 5,
        char_count: 2,
        unknown_char_count: 1,
    });
    expect(
        latexHintDetails({
            kind: 'full_document_input',
            fix: 'open_file',
            file: 'chapters/Final.TEX',
        })
    ).toEqual({
        kind: 'full_document_input',
        has_fix: true,
        fix: 'open_file',
        file_extension: 'tex',
    });
});

// GH-371: с T2A и tempora греческая буква даёт «Command \textbeta unavailable»
describe('Greek letters unavailable in T2A', () => {
    const TEMPORA = [
        '\\documentclass[12pt]{article}',
        '\\usepackage[T2A]{fontenc}',
        '\\usepackage[utf8]{inputenc}',
        '\\usepackage[russian]{babel}',
        '\\usepackage{tempora}',
        '\\begin{document}',
    ].join('\n');

    test('both characters are found and replaced, the build then has nothing to fail on', () => {
        const segments = latex(
            `${TEMPORA}\nПара A⋅B и β-тест.\n\\end{document}`
        );
        const found = hints(segments, [
            'LaTeX Error: Unicode character ⋅ (U+22C5)',
            'LaTeX Error: Command \\textbeta unavailable in encoding T2A.',
        ]);
        const hint = found.find((item) => item.kind === 'unicode_character');
        expect(hint).toEqual(
            expect.objectContaining({
                fix: 'replace_unicode',
                chars: ['⋅', 'β'],
                segment: 1,
                line: 7,
            })
        );
        expect(hint?.unknownChars).toBeUndefined();
        expect(
            replaceUnicodeCharacters(segments[0].text, hint?.chars ?? [])
        ).toContain('Пара A$\\cdot$B и $\\beta$-тест.');
    });

    test('a lone Greek letter gets the hint too, and it is not taken for Cyrillic', () => {
        const found = hints(latex(`${TEMPORA}\nβ-тест.\n\\end{document}`), [
            'LaTeX Error: Command \\textbeta unavailable in encoding T2A.',
        ]);
        expect(kinds(found)).toContain('unicode_character');
        expect(kinds(found)).not.toContain('cyrillic_without_t2a');
        const inOt1 = hints(latex('Ω'), [
            'LaTeX Error: Command \\textOmega unavailable in encoding OT1.',
        ]);
        expect(kinds(inOt1)).not.toContain('cyrillic_without_t2a');
        expect(kinds(inOt1)).toContain('unicode_character');
    });

    test('Latin-looking capitals and omicron become Latin letters', () => {
        expect(replaceUnicodeCharacters('Α и ο', ['Α', 'ο'])).toBe(
            '$\\mathrm{A}$ и $o$'
        );
    });
});

// GH-375: четыре частых ошибки без подсказки или с ложной подсказкой
describe('four frequent errors', () => {
    test('an unclosed $ is named, the valid formula below is not', () => {
        const found = hints(
            latex(
                [
                    '\\documentclass{article}',
                    '\\usepackage{amsmath}',
                    '\\begin{document}',
                    'Text $\\gamma_0 text.',
                    '\\begin{table}',
                    '\\caption{Value $a^3$}',
                    '\\begin{tabular}{cc}',
                    '$b^3$ & $\\rho_0$ \\\\',
                    '\\end{tabular}',
                    '\\end{table}',
                    '\\end{document}',
                ].join('\n')
            ),
            ['Missing $ inserted.', 'Extra }, or forgotten $.']
        );
        expect(found).toContainEqual({
            kind: 'unclosed_math',
            segment: 1,
            line: 4,
        });
        expect(kinds(found)).not.toContain('math_command_in_text');
    });

    test('a $ closed on the same paragraph is not unclosed', () => {
        expect(
            kinds(
                hints(latex('Text $a$ and $b\nc$ more.\n\n$d$'), [
                    'Missing $ inserted.',
                ])
            )
        ).not.toContain('unclosed_math');
    });

    test('_ in plain text gets a hint and becomes \\_', () => {
        const text = [
            '\\documentclass{article}',
            '\\begin{document}',
            '\\begin{enumerate}',
            '  \\item Folders: mix, sp_1, sp_2.',
            '  \\item Next step.',
            '\\end{enumerate}',
            '\\end{document}',
        ].join('\n');
        // строки ошибок сервер считает с нуля: _ на четвёртой строке, \item на пятой
        expect(
            detectLatexHints({
                segments: latex(text),
                errors: [
                    error('Missing $ inserted.', 1, 3),
                    error(
                        'LaTeX Error: Command \\item invalid in math mode.',
                        1,
                        4
                    ),
                ],
            })
        ).toContainEqual({
            kind: 'unescaped_underscore',
            fix: 'escape_underscore',
            segment: 1,
            line: 4,
            lines: [{ segment: 1, line: 4 }],
        });
        expect(escapeTextUnderscores(text)).toContain(
            '\\item Folders: mix, sp\\_1, sp\\_2.'
        );
    });

    test('_ in file names, labels, links and formulas is left alone', () => {
        const text = [
            '\\includegraphics[width=5cm]{my_img.png}',
            '\\label{fig_1} \\ref{fig_1} \\url{http://a.b/c_d}',
            '\\href{http://a.b/c_d}{link} $x_1$ \\(y_2\\) a\\_b',
            '\\input{chapter_one}',
        ].join('\n');
        expect(escapeTextUnderscores(text)).toBe(text);
        expect(
            kinds(hints(latex(text), ['Missing $ inserted.']))
        ).not.toContain('unescaped_underscore');
    });

    test('a blank line inside equation gets a hint and is removed', () => {
        const text = [
            '\\documentclass{article}',
            '\\usepackage{amsmath}',
            '\\begin{document}',
            '\\begin{equation}',
            'a = b,',
            '',
            'c = d.',
            '\\end{equation}',
            '\\end{document}',
        ].join('\n');
        expect(
            hints(latex(text), [
                'Missing $ inserted.',
                'Display math should end with $$.',
            ])
        ).toContainEqual({
            kind: 'blank_line_in_math',
            fix: 'remove_blank_lines_in_math',
            segment: 1,
            line: 6,
        });
        expect(removeBlankLinesInMath(text)).toContain(
            '\\begin{equation}\na = b,\nc = d.\n\\end{equation}'
        );
        // пустая строка в тексте документа остаётся
        expect(removeBlankLinesInMath('a\n\nb')).toBe('a\n\nb');
    });

    test('\\rowcolor without the table option gets a hint, the option is added', () => {
        const text = [
            '\\documentclass[a4paper]{article}',
            '\\usepackage[utf8]{inputenc}',
            '\\usepackage[T2A]{fontenc}',
            '\\usepackage[svgnames]{xcolor}',
            '\\usepackage{array}',
            '\\definecolor{sepbrown}{RGB}{160, 130, 100}',
            '\\begin{document}',
            '\\begin{tabular}{|c|c|}',
            '  \\hline',
            '  \\rowcolor{sepbrown!30}',
            '  A & B \\\\',
            '  \\hline',
            '\\end{tabular}',
            '\\end{document}',
        ].join('\n');
        expect(
            hints(latex(text), ['Undefined control sequence.'])
        ).toContainEqual({
            kind: 'table_colors_package',
            fix: 'add_xcolor_table',
            segment: 1,
            line: 10,
        });
        expect(addTableToXcolor(text)).toContain(
            '\\usepackage[svgnames,table]{xcolor}'
        );
        expect(addTableToXcolor('\\usepackage{xcolor}')).toBe(
            '\\usepackage[table]{xcolor}'
        );
        expect(addTableToXcolor('\\usepackage{array}')).toBeNull();
    });

    test('with xcolor[table] or colortbl there is no hint', () => {
        for (const line of [
            '\\usepackage[table]{xcolor}',
            '\\usepackage{colortbl}',
        ]) {
            expect(
                kinds(
                    hints(latex(`${line}\n\\rowcolor{red}`), [
                        'Undefined control sequence.',
                    ])
                )
            ).not.toContain('table_colors_package');
        }
    });
});

// GH-379: ещё четыре частых ошибки
describe('four more frequent errors', () => {
    test('\\input(...) gets a hint and becomes \\input{...}', () => {
        const text =
            '\\documentclass{article}\n\\begin{document}\n\\input(chapter.tex)\n\\end{document}';
        const found = hints(latex(text), [
            "I can't find file `(chapter.tex)'.",
            'Emergency stop.',
        ]);
        expect(found).toContainEqual({
            kind: 'input_parentheses',
            fix: 'input_braces',
            segment: 1,
            line: 3,
        });
        expect(kinds(found)).not.toContain('file_not_found');
        expect(parenthesesToBraces(text)).toContain('\\input{chapter.tex}');
        expect(parenthesesToBraces('% \\input(a.tex)\n\\include(b)')).toBe(
            '% \\input(a.tex)\n\\include{b}'
        );
    });

    test("TeX's «I can't find file» is a missing file too", () => {
        expect(
            detectLatexHints({
                segments: latex('\\input{chapter.tex}'),
                errors: [error("I can't find file `chapter.tex'.")],
                files: ['Chapter.tex'],
            })
        ).toContainEqual(
            expect.objectContaining({
                kind: 'file_not_found',
                file: 'chapter.tex',
                fix: 'replace_file_name',
                suggestion: 'Chapter.tex',
            })
        );
    });

    test('\\tag outside a display formula is not told to go into $…$', () => {
        const found = hints(
            latex(
                '\\documentclass{article}\n\\usepackage{amsmath}\n\\begin{document}\n\\alpha = \\frac{a}{b}. \\tag{1}\n\\end{document}'
            ),
            [
                'Missing $ inserted.',
                'Package amsmath Error: \\tag not allowed here.',
            ]
        );
        expect(found).toContainEqual({
            kind: 'tag_outside_display',
            segment: 1,
            line: 4,
        });
        expect(kinds(found)).not.toContain('math_command_in_text');
    });

    test('LuaTeX options of babel get a hint and are removed, the rest stays', () => {
        const text =
            '\\documentclass{article}\n\\usepackage{fontspec}\n\\usepackage[russian, english, bidi=basic, provide=*]{babel}\n\\begin{document}\nExample\n\\end{document}';
        expect(
            hints(
                latex(text),
                [
                    "Package babel Error: The option `bidi=basic' is only available in LuaTeX.",
                ],
                'xelatex'
            )
        ).toContainEqual({
            kind: 'babel_luatex_options',
            fix: 'remove_babel_luatex_options',
            segment: 1,
            line: 3,
        });
        expect(removeBabelLuatexOptions(text)).toContain(
            '\\usepackage[russian, english, provide=*]{babel}'
        );
        expect(
            removeBabelLuatexOptions(
                '\\usepackage[onchar=ids fonts, bidi=basic-r]{babel}'
            )
        ).toBe('\\usepackage{babel}');
        // без ошибок сборки подсказки нет
        expect(kinds(hints(latex(text), [], 'xelatex'))).not.toContain(
            'babel_luatex_options'
        );
    });

    test('code cut off in the document body without an inner environment', () => {
        const found = hints(
            latex(
                '\\documentclass{article}\n\\begin{document}\nText \\texttt{\\textbacksl'
            ),
            ['File ended while scanning use of \\texttt.', 'Emergency stop.']
        );
        expect(found).toContainEqual({
            kind: 'truncated_document',
            segment: 1,
            line: 3,
        });
        expect(kinds(found)).not.toContain('unbalanced_braces');
    });

    test('a whole document with an unbalanced brace is not called cut off', () => {
        const found = hints(
            latex(
                '\\documentclass{article}\n\\begin{document}\nText \\textbf{a\n\\end{document}'
            ),
            ['File ended while scanning use of \\textbf.']
        );
        expect(kinds(found)).not.toContain('truncated_document');
        expect(kinds(found)).toContain('unbalanced_braces');
    });
});

// Переход на XeLaTeX кнопкой: своя преамбула с fontspec получает шрифт с кириллицей
describe('cyrillic fonts on the switch to XeLaTeX', () => {
    const preamble = (lines: string) =>
        `\\documentclass{article}\n${lines}\n\\begin{document}\nПривет\n\\end{document}`;

    test('fontspec without a font gets the CMU fonts of the server header', () => {
        const fonts = cyrillicFontsForXelatex(
            latex(
                preamble('\\usepackage[T2A]{fontenc}\n\\usepackage{fontspec}')
            )
        );
        expect(fonts).toEqual({
            index: 0,
            text: preamble(
                '\\usepackage[T2A]{fontenc}\n\\usepackage{fontspec}\n\\setmainfont{CMU Serif}\n\\setsansfont{CMU Sans Serif}\n\\setmonofont{CMU Typewriter Text}'
            ),
        });
    });

    test('nothing to add with a font set, without Cyrillic or without own preamble', () => {
        expect(
            cyrillicFontsForXelatex(
                latex(preamble('\\usepackage{fontspec}\n\\setmainfont{Arial}'))
            )
        ).toBeNull();
        expect(
            cyrillicFontsForXelatex(
                latex(
                    '\\documentclass{article}\n\\usepackage{fontspec}\n\\begin{document}\nHello\n\\end{document}'
                )
            )
        ).toBeNull();
        expect(cyrillicFontsForXelatex(latex('Привет'))).toBeNull();
    });
});

// Финальная проверка релиза v4.22.1: исправления подсказок не трогают верный код
describe('hint fixes keep valid code', () => {
    test('a $ formula with cases or pmatrix inside stays one formula', () => {
        expect(
            replaceUnicodeCharacters(
                'Система $\\begin{cases}x=1\\\\y=2\\end{cases}$ и текст α',
                ['α']
            )
        ).toBe(
            'Система $\\begin{cases}x=1\\\\y=2\\end{cases}$ и текст $\\alpha$'
        );
        expect(
            replaceUnicodeCharacters(
                '$$\\left\\{\\begin{array}{l} x_1 = α \\end{array}\\right.$$',
                ['α']
            )
        ).toBe(
            '$$\\left\\{\\begin{array}{l} x_1 = \\alpha \\end{array}\\right.$$'
        );
        // окружение текста формулу по-прежнему обрывает
        expect(
            replaceUnicodeCharacters(
                '$x = 1\n\\begin{itemize}\\item α\\end{itemize}',
                ['α']
            )
        ).toBe('$x = 1\n\\begin{itemize}\\item $\\alpha$\\end{itemize}');
        const found = hints(
            latex('Матрица $\\begin{pmatrix}1\\\\2\\end{pmatrix}$ и $x$.'),
            ['Missing $ inserted.']
        );
        expect(kinds(found)).not.toContain('unclosed_math');
    });

    test('a bare index inside the braces of another index is wrapped once', () => {
        const wrapped = wrapCyrillicIndexes('$U_{R_н} = 5$');
        expect(wrapped).toBe('$U_{R_{\\text{н}}} = 5$');
        expect(wrapCyrillicIndexes(wrapped)).toBe(wrapped);
        expect(kinds(hints(latex(wrapped), []))).not.toContain(
            'cyrillic_index'
        );
    });

    test('\\\\[2pt] is a line break, and a comment line is not a blank line', () => {
        const spaced = 'Строка\\\\[2pt]\n\nАбзац два\n\\[ x \\]';
        expect(removeBlankLinesInMath(spaced)).toBe(spaced);
        expect(
            kinds(hints(latex(spaced), ['Undefined control sequence.']))
        ).not.toContain('blank_line_in_math');
        const commented =
            '\\begin{align}\na &= b \\\\\n% comment\nc &= d\n\\end{align}';
        expect(removeBlankLinesInMath(commented)).toBe(commented);
        expect(removeBlankLinesInMath('\\[ a\n\nb \\]')).toBe('\\[ a\nb \\]');
    });

    test('the underscore hint keeps to the paragraph and the segment of the error', () => {
        const text = [
            'Папка sp_1 и файлы.',
            '',
            'Обычный текст.',
            '',
            'Ещё one_two.',
        ].join('\n');
        const found = (...errors: CompileErrorResult[]) =>
            detectLatexHints({ segments: latex(text, 'a_b'), errors });
        // ошибка в абзаце без _: верный код в других абзацах кнопка не трогает
        expect(kinds(found(error('Missing $ inserted.', 1, 2)))).not.toContain(
            'unescaped_underscore'
        );
        expect(found(error('Missing $ inserted.', 1, 0))).toContainEqual(
            expect.objectContaining({
                kind: 'unescaped_underscore',
                lines: [{ segment: 1, line: 1 }],
            })
        );
        // ошибка в другом сегменте, в файле проекта или без места
        expect(found(error('Missing $ inserted.', 2, 0))).toContainEqual(
            expect.objectContaining({ lines: [{ segment: 2, line: 1 }] })
        );
        const inFile = error('Missing $ inserted.', 1, 0);
        inFile.payload.latexFile = 'chapter.tex';
        expect(kinds(found(inFile))).not.toContain('unescaped_underscore');
        expect(
            kinds(
                found(error('Missing $ inserted.', null as unknown as number))
            )
        ).not.toContain('unescaped_underscore');
        expect(escapeTextUnderscores(text, [1])).toBe(
            text.replace('sp_1', 'sp\\_1')
        );
    });

    test('TeX names the line where an argument or a paragraph ends, the hint looks above it', () => {
        const text = '\\textbf{data_1\nи дальше} x_2\n\nnext_one';
        // об _ внутри \textbf TeX говорит на строке с }, о конце формулы на пустой строке
        expect(
            detectLatexHints({
                segments: latex(text),
                errors: [
                    error('Missing $ inserted.', 1, 1),
                    error('Missing $ inserted.', 1, 2),
                ],
            })
        ).toContainEqual(
            expect.objectContaining({
                kind: 'unescaped_underscore',
                segment: 1,
                line: 1,
                lines: [
                    { segment: 1, line: 1 },
                    { segment: 1, line: 2 },
                ],
            })
        );
        // строка из одного комментария абзац не кончает
        expect(
            detectLatexHints({
                segments: latex('a_b\n% заметка\nc'),
                errors: [error('Missing $ inserted.', 1, 2)],
            })
        ).toContainEqual(
            expect.objectContaining({ lines: [{ segment: 1, line: 1 }] })
        );
    });

    test('_ in chemistry, references, imports, data files and formula environments is not escaped', () => {
        const kept = [
            '\\ce{H_2O} и \\ce{^{227}_{90}Th}, \\pu{1 m_s}',
            '\\vref{a_b} \\cpageref{c_d} \\hyperlink{a_b}{ссылка}',
            '\\import{a_b/}{c_d} \\subimport{e_f/}{g_h}',
            '\\pgfplotstableread{data_1.csv}\\table',
            '\\begin{dmath} x_1 = y_2 \\end{dmath}',
            '\\begin{IEEEeqnarray}{rCl} a_1 & = & b_2 \\end{IEEEeqnarray}',
        ].join('\n');
        expect(escapeTextUnderscores(`${kept}\nsp_1`)).toBe(`${kept}\nsp\\_1`);
    });

    test('_ in definitions, citations and drawings is not escaped', () => {
        const kept = [
            '\\newcommand{\\vel}{v_0}',
            '\\def\\acc{a_1}',
            '\\bibitem{ref_1} text',
            '\\parencite{ref_1}',
            '\\begin{tikzpicture}\\node (n_1) {};\\end{tikzpicture}',
            '\\lstinline{x_y}',
        ].join('\n');
        expect(escapeTextUnderscores(`${kept}\nsp_1`)).toBe(`${kept}\nsp\\_1`);
    });

    test('table colours use colortbl when xcolor came another way', () => {
        const loads = (text: string) =>
            xcolorLoadedIndirectly(latex(`${text}\n\\begin{document}`));
        expect(loads('\\usepackage{graphicx,xcolor}')).toBe(true);
        expect(loads('\\usepackage{tikz}')).toBe(true);
        expect(loads('\\documentclass{beamer}')).toBe(true);
        expect(loads('\\usepackage{xcolor}\n\\usepackage{graphicx}')).toBe(
            false
        );
    });

    test('an unclosed brace above the last line is not a cut-off document', () => {
        const found = hints(latex('Text \\textbf{a\nmore text\n\\newpage'), [
            'File ended while scanning use of \\textbf.',
        ]);
        expect(kinds(found)).not.toContain('truncated_document');
    });

    test('\\tag hint points at the \\tag outside display math', () => {
        const found = hints(
            latex(
                '\\begin{equation}\na \\tag{1}\n\\end{equation}\nи $b \\tag{2}$'
            ),
            ['Package amsmath Error: \\tag not allowed here.']
        );
        expect(found).toContainEqual(
            expect.objectContaining({
                kind: 'tag_outside_display',
                segment: 1,
                line: 4,
            })
        );
    });

    test('a preamble in a segment without its own one is the segment, not the file', () => {
        const found = detectLatexHints({
            segments: latex('\\usepackage{float}\n\\input{final}'),
            errors: [error('LaTeX Error: Can be used only in preamble.')],
            files: ['final.tex'],
        });
        expect(found).toContainEqual({
            kind: 'preamble_in_body',
            segment: 1,
            line: 1,
        });
    });

    test('text inside \\text{} of a formula gets $…$, primes become \\prime superscripts', () => {
        expect(replaceUnicodeCharacters('$n = 5\\,\\text{см⁻³}$', ['⁻'])).toBe(
            '$n = 5\\,\\text{см$^{-}$³}$'
        );
        expect(replaceUnicodeCharacters('$f′(x)$ и g″', ['′', '″'])).toBe(
            "$f'(x)$ и g$''$"
        );
        expect(unicodeReplaceable('\u{1F3FB}')).toBe(true);
        expect(replaceUnicodeCharacters('ок 👍🏻 да', ['👍', '\u{1F3FB}'])).toBe(
            'ок  да'
        );
    });

    test('\\lstinline with options or braces and \\mintinline hide their code', () => {
        expect(
            latexCode(
                '\\lstinline[language=C]|\\end{document}| \\lstinline{\\end{document}} \\mintinline{c}|\\end{document}|'
            )
        ).not.toContain('\\end{document}');
    });

    test('without a button the hint does not promise one', () => {
        const [hint] = hints(latex('Доля ⅓ тут'), [
            'Unicode character ⅓ (U+2153) not set up for use with LaTeX.',
        ]).filter((item) => item.kind === 'unicode_character');
        expect(hint.fix).toBeUndefined();
        const text = describeLatexHint(hint, ru.latex_hints);
        expect(text).toContain('⅓');
        expect(text).not.toMatch(/[Кк]нопка/);
    });
});

/** Ошибка сервера с местом: строка в сегменте с нуля, как её шлёт сервер */
const at = (message: string, line: number, segmentId = 1) =>
    error(message, segmentId, line);

const hintsAt = (
    segments: Segment[],
    errors: CompileErrorResult[],
    compiler?: LatexCompiler,
    header?: string
) => detectLatexHints({ segments, errors, compiler, header });

// GH-384: тексты сняты гостевой сборкой на проде 22.12.2026
describe('GH-384: TikZ library calc is not loaded', () => {
    const doc = [
        '\\documentclass{article}',
        '\\usepackage{tikz}',
        '\\usetikzlibrary{arrows.meta}',
        '\\begin{document}',
        '\\begin{tikzpicture}',
        '\\coordinate (A) at (0,0);',
        '\\node at ($(A)+(1,0)$) {x};',
        '\\end{tikzpicture}',
        '\\end{document}',
    ].join('\n');
    const calc =
        'Package tikz Error: You need to say \\usetikzlibrary{calc} for coordinate calculation.';

    test('the hint names the library and the button adds it to the list', () => {
        const found = hintsAt(latex(doc), [at(calc, 6)]);

        expect(found).toContainEqual({
            kind: 'tikz_library_missing',
            fix: 'add_tikz_library',
            package: 'calc',
            segment: 1,
            line: 7,
        });
        expect(kinds(found)).not.toContain('tikz_package_missing');
        expect(addTikzLibrary(doc, 'calc')).toContain(
            '\\usetikzlibrary{arrows.meta,calc}'
        );
    });

    test('a library already listed gives no hint', () => {
        const loaded = doc.replace('arrows.meta', 'arrows.meta, calc');
        expect(kinds(hintsAt(latex(loaded), [at(calc, 6)]))).not.toContain(
            'tikz_library_missing'
        );
    });

    test('without \\usetikzlibrary there is nothing to extend', () => {
        expect(
            addTikzLibrary('\\usepackage{tikz}\n\\begin{document}', 'calc')
        ).toBeNull();
    });
});

describe('GH-387: #1 in a macro declared without arguments', () => {
    const doc = [
        '\\documentclass{article}',
        '\\usepackage{tikz}',
        '\\newcommand{\\base}{%',
        '  \\begin{tikzpicture}[scale=#1]',
        '    \\draw (0,0) rectangle (4,4);',
        '  \\end{tikzpicture}%',
        '}',
        '\\begin{document}',
        '\\base{0.5}',
        '\\end{document}',
    ].join('\n');
    const errors = [
        at('Illegal parameter number in definition of \\base.', 6),
        at('Illegal parameter number in definition of \\pgf@marshal.', 8),
        at(
            "Package PGF Math Error: Unknown operator `##' or `##1' (in '##1').",
            8
        ),
    ];

    test('the hint names the macro and the button adds [1]', () => {
        const [first] = hintsAt(latex(doc), errors);

        expect(first).toEqual({
            kind: 'macro_parameter_without_arguments',
            fix: 'add_macro_arguments',
            command: '\\base',
            commands: ['base'],
            count: 1,
            segment: 1,
            line: 3,
        });
        expect(describeLatexHint(first, ru.latex_hints)).toContain(
            '\\newcommand{\\base}[1]{…}'
        );
        expect(addMacroArguments(doc, 'base')).toContain(
            '\\newcommand{\\base}[1]{%'
        );
    });

    test('the largest #n decides, nested ##1 does not count', () => {
        expect(
            addMacroArguments(
                '\\newcommand\\pair{(#1, #2) \\def\\x##1{##1}}',
                'pair'
            )
        ).toBe('\\newcommand\\pair[2]{(#1, #2) \\def\\x##1{##1}}');
    });

    test('a macro declared with [1] gives no hint', () => {
        const declared = doc.replace(
            '\\newcommand{\\base}{',
            '\\newcommand{\\base}[1]{'
        );
        expect(kinds(hintsAt(latex(declared), errors))).not.toContain(
            'macro_parameter_without_arguments'
        );
    });
});

describe('GH-387: \\circle and a missing semicolon in TikZ', () => {
    const doc = [
        '\\documentclass{article}',
        '\\usepackage{tikz}',
        '\\begin{document}',
        '\\begin{tikzpicture}',
        '\\circle (0,0)',
        '\\end{tikzpicture}',
        '\\begin{tikzpicture}',
        '\\draw (1,1) circle (2cm)',
        '\\end{tikzpicture}',
        '\\end{document}',
    ].join('\n');
    const errors = [
        at('Missing ) inserted for expression.', 4),
        at(
            'Package tikz Error: Giving up on this path. Did you forget a semicolon?.',
            8
        ),
    ];

    test('both hints point at their commands, not at \\end{tikzpicture}', () => {
        const found = hintsAt(latex(doc), errors);

        expect(found).toContainEqual({
            kind: 'tikz_circle_command',
            segment: 1,
            line: 5,
        });
        expect(found).toContainEqual({
            kind: 'tikz_missing_semicolon',
            command: '\\draw',
            segment: 1,
            line: 8,
        });
    });

    test('a finished path and circle as a path give no hints', () => {
        const fixed = doc
            .replace('\\circle (0,0)', '\\draw (0,0) circle (1cm);')
            .replace('circle (2cm)\n', 'circle (2cm);\n');
        expect(
            kinds(hintsAt(latex(fixed), errors)).filter((kind) =>
                kind.startsWith('tikz_')
            )
        ).toEqual([]);
    });

    test('a semicolon inside a node label does not end the path', () => {
        const label =
            '\\begin{tikzpicture}\n\\draw (0,0) node {a;b} -- (1,1)\n\\end{tikzpicture}';
        expect(
            hintsAt(latex(label), [
                at(
                    'Package tikz Error: Giving up on this path. Did you forget a semicolon?.',
                    2
                ),
            ])
        ).toContainEqual(
            expect.objectContaining({ kind: 'tikz_missing_semicolon', line: 2 })
        );
    });
});

describe('GH-387: a typo in a command name', () => {
    const doc =
        '\\documentclass{article}\n\\begin{document}\n$R^{\\aplha + 360^\\circ \\cdoc n}$\n\\end{document}';
    const errors = [
        at('Undefined control sequence: \\aplha', 2),
        at('Undefined control sequence: \\cdoc', 2),
    ];

    test('the hint suggests the right commands and the button replaces them', () => {
        const found = hintsAt(latex(doc), errors);
        const typo = found.find((hint) => hint.kind === 'command_typo');

        expect(typo).toEqual({
            kind: 'command_typo',
            fix: 'replace_command_typos',
            replacements: [
                { from: 'aplha', to: 'alpha' },
                { from: 'cdoc', to: 'cdot' },
            ],
            command: '\\aplha, \\cdoc',
            suggestion: '\\alpha, \\cdot',
            segment: 1,
            line: 3,
        });
        expect(replaceCommandTypos(doc, typo!.replacements!)).toContain(
            '$R^{\\alpha + 360^\\circ \\cdot n}$'
        );
    });

    test('typos are close to one command; others are not guessed', () => {
        expect(nearestCommand('farc')).toBe('frac');
        expect(nearestCommand('sectoin')).toBe('section');
        expect(nearestCommand('includegrapics')).toBe('includegraphics');
        // короткое имя похоже на слишком многое
        expect(nearestCommand('bm')).toBeUndefined();
        expect(nearestCommand('mycommand')).toBeUndefined();
    });

    test('a macro of the document itself is not a typo', () => {
        const own = `\\newcommand{\\aplha}{a}\n${doc}`;
        const typo = hintsAt(latex(own), errors).find(
            (hint) => hint.kind === 'command_typo'
        );
        // \aplha описан самим документом, опечатка только \cdoc
        expect(typo?.replacements).toEqual([{ from: 'cdoc', to: 'cdot' }]);
    });

    test('a command from a package not loaded asks for the package', () => {
        const found = hintsAt(
            latex(
                '\\documentclass{article}\n\\begin{document}\n$\\cfrac{1}{2}$\n\\end{document}'
            ),
            [at('Undefined control sequence: \\cfrac', 2)]
        );
        expect(kinds(found)).toContain('command_package_missing');
        expect(kinds(found)).not.toContain('command_typo');
    });
});

describe('GH-387: 14pt in article', () => {
    const doc =
        '\\documentclass[a4paper,14pt]{article}\n\\begin{document}\nText\n\\end{document}';

    test('the hint is shown after a clean build and the button uses extarticle', () => {
        const [first] = hintsAt(latex(doc), []);

        expect(first).toEqual({
            kind: 'unsupported_font_size',
            fix: 'use_ext_class',
            command: '14pt',
            package: 'article',
            suggestion: 'extarticle',
            segment: 1,
            line: 1,
        });
        expect(useExtClass(doc)).toContain(
            '\\documentclass[a4paper,14pt]{extarticle}'
        );
    });

    test('12pt gives no hint, 13pt has no class to switch to', () => {
        expect(hintsAt(latex(doc.replace('14pt', '12pt')), [])).toEqual([]);
        const [odd] = hintsAt(latex(doc.replace('14pt', '13pt')), []);
        expect(odd.kind).toBe('unsupported_font_size');
        expect(odd.fix).toBeUndefined();
    });
});

describe('GH-389: a letter with a combining mark', () => {
    const doc =
        '\\documentclass{article}\n\\usepackage[T1]{fontenc}\n\\usepackage[utf8]{inputenc}\n\\begin{document}\nSp̄S\n\\end{document}';

    test('pdfLaTeX: the button replaces the letter with the mark', () => {
        const [first] = hintsAt(latex(doc), [
            at('LaTeX Error: Unicode character ̄ (U+0304)', 4),
        ]);

        expect(first).toMatchObject({
            kind: 'combining_mark',
            fix: 'replace_unicode',
            chars: ['\u0304'],
            segment: 1,
            line: 5,
        });
        // XeLaTeX не поможет: и там знака в шрифте нет
        const text = describeLatexHint(first, ru.latex_hints);
        expect(text).not.toContain('соберите документ XeLaTeX');
        expect(text).toContain('◌̄');
        expect(replaceUnicodeCharacters(doc, ['\u0304'])).toContain(
            'S$\\bar{p}$S'
        );
    });

    test('in a formula there is no extra $, a known letter is composed', () => {
        expect(replaceUnicodeCharacters('$p̄ + 1$', ['\u0304'])).toBe(
            '$\\bar{p} + 1$'
        );
        expect(replaceUnicodeCharacters('a\u0304', ['\u0304'])).toBe('ā');
        expect(replaceUnicodeCharacters('x\u0307\u0304', ['\u0304'])).toBe(
            '$\\bar{\\dot{x}}$'
        );
    });

    test('an unknown mark is not dropped silently', () => {
        expect(replaceUnicodeCharacters('x\u0360y', ['\u0360'])).toBe(
            'x\u0360y'
        );
    });

    test('XeLaTeX: Missing character gets a hint too', () => {
        const [first] = hintsAt(
            latex(doc),
            [at('Missing character: There is no ̄ ("304) in font ec-lmr10.', 4)],
            'xelatex'
        );

        expect(first).toMatchObject({
            kind: 'missing_glyph',
            fix: 'replace_unicode',
            chars: ['\u0304'],
            line: 5,
        });
    });
});

describe('GH-396: \\arraybackslash without the array package', () => {
    const doc = [
        '\\documentclass{article}',
        '\\begin{document}',
        '\\begin{tabular}{|p{3cm}|p{3cm}|}',
        '\\hline',
        'A & \\centering\\arraybackslash B \\\\',
        '\\hline',
        '\\end{tabular}',
        '\\end{document}',
    ].join('\n');
    const errors = [
        at('Undefined control sequence: \\arraybackslash', 4),
        at('Misplaced \\noalign.', 5),
    ];

    test('the hint names the package and the button loads it', () => {
        expect(hintsAt(latex(doc), errors)).toContainEqual({
            kind: 'command_package_missing',
            fix: 'add_package',
            command: '\\arraybackslash',
            package: 'array',
            segment: 1,
            line: 5,
        });
    });

    test('with \\usepackage{array} there is no hint', () => {
        const loaded = doc.replace(
            '\\begin{document}',
            '\\usepackage{array}\n\\begin{document}'
        );
        expect(kinds(hintsAt(latex(loaded), errors))).not.toContain(
            'command_package_missing'
        );
    });
});

describe('GH-396: a path from the computer in \\includegraphics', () => {
    const doc =
        '\\documentclass{article}\n\\usepackage{graphicx}\n\\begin{document}\n\\includegraphics{C:\\Users\\Desktop\\fig2.png}\n\\end{document}';
    const errors = [
        at('Undefined control sequence: \\Users', 3),
        at('Undefined control sequence: \\Desktop', 3),
    ];

    test('the hint names the path and offers the file manager', () => {
        const found = hintsAt(latex(doc), errors);

        expect(found).toContainEqual({
            kind: 'local_file_path',
            fix: 'open_files',
            file: 'C:\\Users\\Desktop\\fig2.png',
            suggestion: 'fig2.png',
            segment: 1,
            line: 4,
        });
        // \Users это кусок пути, а не опечатка
        expect(kinds(found)).not.toContain('command_typo');
    });

    test('a file of the project gives no hint', () => {
        expect(
            kinds(
                hintsAt(
                    latex(
                        doc.replace('C:\\Users\\Desktop\\fig2.png', 'fig2.png')
                    ),
                    [at("File `fig2.png' not found.", 3)]
                )
            )
        ).not.toContain('local_file_path');
    });
});

describe('GH-396: program code in a LaTeX segment', () => {
    const doc = [
        '\\documentclass{article}',
        '\\begin{document}',
        'import numpy as np',
        '',
        '# Plot settings',
        "plt.rcParams['font.size'] = 11",
        '\\end{document}',
    ].join('\n');
    const errors = [
        at(
            "You can't use `macro parameter character #' in horizontal mode.",
            4
        ),
        at('Missing $ inserted.', 5),
    ];

    test('the hint says it is code, not LaTeX', () => {
        expect(hintsAt(latex(doc), errors)).toContainEqual({
            kind: 'program_code_in_latex',
            segment: 1,
            line: 3,
        });
    });

    test('ordinary text and code in verbatim give no hint', () => {
        const prose = doc.replace(
            'import numpy as np',
            'Import of goods grew.'
        );
        expect(kinds(hintsAt(latex(prose), errors))).not.toContain(
            'program_code_in_latex'
        );
        const listed = doc
            .replace(
                'import numpy as np',
                '\\begin{verbatim}\nimport numpy as np'
            )
            .replace('= 11\n', '= 11\n\\end{verbatim}\n');
        expect(kinds(hintsAt(latex(listed), errors))).not.toContain(
            'program_code_in_latex'
        );
    });
});

describe('GH-397: a bare % after a number', () => {
    const doc = [
        '\\documentclass{article}',
        '\\usepackage[T2A]{fontenc}',
        '\\usepackage[utf8]{inputenc}',
        '\\usepackage[russian]{babel}',
        '\\begin{document}',
        'Доля составила 64,6% от общего числа. Это предложение пропало.',
        '\\end{document}',
    ].join('\n');

    test('the hint is shown after a clean build, the button escapes %', () => {
        expect(hintsAt(latex(doc), [])).toContainEqual({
            kind: 'percent_comment',
            fix: 'escape_percent',
            segment: 1,
            line: 6,
        });
        expect(escapePercentComments(doc)).toContain('64,6\\% от общего');
    });

    test('\\%, a comment line and % after a brace give no hint', () => {
        for (const line of [
            'Доля составила 64,6\\% от общего числа.',
            '% текст комментария 2025',
            '\\hspace{1cm}% отступ',
            'Итого 50%',
        ]) {
            expect(
                kinds(hintsAt(latex(doc.replace(/^Доля.*$/m, line)), []))
            ).not.toContain('percent_comment');
        }
    });
});

describe('GH-397: straight quotes with babel russian', () => {
    const doc = [
        '\\documentclass{article}',
        '\\usepackage[T2A]{fontenc}',
        '\\usepackage[utf8]{inputenc}',
        '\\usepackage[russian]{babel}',
        '\\begin{document}',
        '\\tableofcontents',
        '\\subsection{Феномен "вечеринки"}',
        'Текст "обычный текст" дальше.',
        '\\end{document}',
    ].join('\n');

    test('the hint is shown even without errors, the button uses <<…>>', () => {
        expect(hintsAt(latex(doc), [])).toContainEqual({
            kind: 'straight_quotes_russian',
            fix: 'replace_straight_quotes',
            segment: 1,
            line: 7,
        });
        const fixed = replaceStraightQuotes(doc);
        expect(fixed).toContain('\\subsection{Феномен <<вечеринки>>}');
        expect(fixed).toContain('Текст <<обычный текст>> дальше.');
    });

    test('<<…>>, babel shorthands and an English document give no hint', () => {
        const guillemets = doc.replace(/"([^"\n]+)"/g, '<<$1>>');
        expect(kinds(hintsAt(latex(guillemets), []))).not.toContain(
            'straight_quotes_russian'
        );
        const shorthand = doc.replace(/"([^"\n]+)"/g, '"<$1">');
        expect(kinds(hintsAt(latex(shorthand), []))).not.toContain(
            'straight_quotes_russian'
        );
        const english = doc.replace('[russian]{babel}', '[english]{babel}');
        expect(kinds(hintsAt(latex(english), []))).not.toContain(
            'straight_quotes_russian'
        );
    });

    test('without an own preamble the server header decides', () => {
        const body = 'Текст "обычный текст" дальше.';
        expect(
            kinds(
                hintsAt(
                    latex(body),
                    [],
                    undefined,
                    '\\documentclass{article}\n\\usepackage[english,russian]{babel}\n\\begin{document}\n'
                )
            )
        ).toContain('straight_quotes_russian');
    });
});

describe('GH-397: a macro called with fewer arguments', () => {
    const doc = [
        '\\documentclass{article}',
        '\\usepackage[T2A]{fontenc}',
        '\\usepackage[utf8]{inputenc}',
        '\\usepackage[russian]{babel}',
        '\\newcommand{\\block}[2]{\\textbf{#1.} #2\\par}',
        '\\begin{document}',
        '\\block{Заголовок}',
        'Для любых чисел.',
        '\\end{document}',
    ].join('\n');
    // так ответил сервер 22.12.2026: про кириллицу, строкой ниже вызова
    const errors = [
        at('LaTeX Error: Invalid UTF-8 byte sequence (�\\par).', 7),
        at('LaTeX Error: Invalid UTF-8 byte "94.', 7),
    ];

    test('the hint names the macro and the call', () => {
        const found = hintsAt(latex(doc), errors);
        expect(found).toContainEqual({
            kind: 'macro_missing_arguments',
            command: '\\block',
            count: 2,
            passed: 1,
            segment: 1,
            line: 7,
        });
        expect(kinds(found)).not.toContain('unbalanced_braces');
    });

    test('a call with both arguments gives no hint', () => {
        const called = doc.replace(
            '\\block{Заголовок}',
            '\\block{Заголовок}{Текст}'
        );
        expect(kinds(hintsAt(latex(called), errors))).not.toContain(
            'macro_missing_arguments'
        );
    });

    test('no brace hint without an unbalanced brace', () => {
        expect(
            kinds(
                hintsAt(
                    latex('\\begin{document}\nТекст {а}\n\\end{document}'),
                    [at('Runaway argument?', 1)]
                )
            )
        ).not.toContain('unbalanced_braces');
    });
});

/** Подсказки к ошибкам с местом: сегмент с единицы, строка с нуля, как у сервера */
const hintsOf = (
    segments: Segment[],
    errors: [message: string, segment: number, line: number][],
    extra: Partial<Parameters<typeof detectLatexHints>[0]> = {}
) =>
    detectLatexHints({
        segments,
        errors: errors.map(([message, segment, line]) =>
            error(message, segment, line)
        ),
        ...extra,
    });
const NO_BEGIN = 'LaTeX Error: Missing \\begin{document}.';

describe('GH-424: blank lines inside \\geometry{…}', () => {
    const geometry =
        '\\documentclass{article}\n\\usepackage{geometry}\n\\geometry{\n\n  a4paper,\n\n  top=3mm\n\n}\n\\begin{document}\nText\n\\end{document}';
    // тексты и строки сняты с препрода 24.12.2026
    const log: [string, number, number][] = [
        ['Missing \\endcsname inserted.', 1, 8],
        [NO_BEGIN, 1, 8],
        ['Extra \\endcsname.', 1, 8],
        ['Package keyval Error: \\par a4paper undefined.', 1, 8],
        ['Package keyval Error: \\par top undefined.', 1, 8],
    ];

    test('the hint names the blank lines, not a text before \\begin{document}', () => {
        const found = hintsOf(latex(geometry), log);
        expect(found).toEqual([
            {
                kind: 'blank_line_in_setup',
                fix: 'remove_blank_lines_in_setup',
                command: '\\geometry',
                segment: 1,
                line: 4,
            },
        ]);
        expect(describeLatexHint(found[0], ru.latex_hints)).toContain(
            'Пустая строка внутри \\geometry{…} (сегмент 1, строка 4)'
        );
        expect(removeBlankLinesInSetup(geometry)).toBe(
            '\\documentclass{article}\n\\usepackage{geometry}\n\\geometry{\n  a4paper,\n  top=3mm\n}\n\\begin{document}\nText\n\\end{document}'
        );
    });

    test('blank lines elsewhere and comment lines inside stay', () => {
        const text =
            '\\geometry{\n  a4paper,\n  % top=1cm,\n  top=3mm\n}\n\n\\title{T}\n\n\\hypersetup{colorlinks=true}';
        expect(removeBlankLinesInSetup(text)).toBe(text);
    });

    test('a real text in the preamble keeps its own hint', () => {
        const found = hintsOf(
            latex(
                '\\documentclass{article}\n\\geometry{a4paper}\nТекст\n\\begin{document}\n\\end{document}'
            ),
            [[NO_BEGIN, 1, 2]]
        );
        expect(found).toEqual([
            { kind: 'text_before_begin_document', segment: 1, line: 3 },
        ]);
    });
});

describe('GH-424: \\[ without \\]', () => {
    const open =
        '\\documentclass{article}\n\\usepackage{amsmath}\n\\begin{document}\n\\[\n\\boxed{a = b}\n\n\\section*{Next}\n\nText\n\\[\nc = d\n\\]\n\\end{document}';
    const log: [string, number, number][] = [
        ['Missing $ inserted.', 1, 5],
        ['Display math should end with $$.', 1, 5],
        [
            'LaTeX Error: \\begin{equation*} on input line 4 ended by \\end{document}.',
            1,
            12,
        ],
    ];

    test('the hint names the open formula, not a blank line inside it', () => {
        const found = hintsOf(latex(open), log);
        expect(found).toEqual([
            {
                kind: 'unclosed_display_math',
                fix: 'close_display_math',
                segment: 1,
                line: 4,
                lines: [{ segment: 1, line: 4 }],
            },
        ]);
        expect(closeDisplayMath(open, [4])).toBe(
            open.replace('\\boxed{a = b}', '\\boxed{a = b}\n\\]')
        );
    });

    test('the last formula of the document gets a hint too', () => {
        const last =
            '\\documentclass{article}\n\\begin{document}\nText\n\\[\nc = d % note\n\\end{document}';
        expect(
            kinds(
                hintsOf(latex(last), [
                    ['Missing $ inserted.', 1, 5],
                    ['Display math should end with $$.', 1, 5],
                ])
            )
        ).toEqual(['unclosed_display_math']);
        expect(closeDisplayMath(last, [4])).toBe(
            last.replace('c = d', 'c = d\n\\]')
        );
    });

    test('a formula ends before a heading, a list item or another environment', () => {
        expect(closeDisplayMath('\\[ a = b\n\\section{B}', [1])).toBe(
            '\\[ a = b\n\\]\n\\section{B}'
        );
        expect(closeDisplayMath('\\[ a = b\n\\item B', [1])).toBe(
            '\\[ a = b\n\\]\n\\item B'
        );
        expect(
            closeDisplayMath(
                '\\[\n\\begin{cases} a \\\\[2pt] b \\end{cases}\n\\end{center}',
                [1]
            )
        ).toBe(
            '\\[\n\\begin{cases} a \\\\[2pt] b \\end{cases}\n\\]\n\\end{center}'
        );
    });

    test('a comment line inside does not end the formula', () => {
        expect(closeDisplayMath('\\[\na\n% note\n= b\n\nText', [1])).toBe(
            '\\[\na\n% note\n= b\n\\]\n\nText'
        );
    });

    test('a blank line in a closed formula keeps its hint and its button', () => {
        const closed = '\\[\na = b\n\nc\n\\]\n\nText\n\n\\[\nd\n\\]';
        const found = hintsOf(latex(closed), [['Missing $ inserted.', 1, 2]]);
        expect(found).toEqual([
            {
                kind: 'blank_line_in_math',
                fix: 'remove_blank_lines_in_math',
                segment: 1,
                line: 3,
            },
        ]);
        expect(removeBlankLinesInMath(closed)).toBe(
            '\\[\na = b\nc\n\\]\n\nText\n\n\\[\nd\n\\]'
        );
    });

    test('closed formulas, macros with \\[ and \\] and a formula across segments give no hint', () => {
        const shorthand = '\\newcommand{\\be}{\\[}\n\\newcommand{\\ee}{\\]}\n';
        for (const segments of [
            latex(`${shorthand}\\be a \\ee`),
            latex(`\\newcommand{\\open}{\\[}\nText`),
            latex('\\[ a = b', '\\]\nText'),
            latex('a\\\\[2pt] b'),
        ]) {
            expect(
                kinds(hintsOf(segments, [['Missing $ inserted.', 1, 0]]))
            ).not.toContain('unclosed_display_math');
        }
    });

    test('the text after an open formula is not a formula', () => {
        // раньше всё ниже считалось формулой, и русский индекс находился в тексте
        const text = '\\[\na = b\n\nимя файл_в папке';
        expect(wrapCyrillicIndexes(text)).toBe(text);
    });
});

describe('GH-424: a preamble without \\documentclass', () => {
    const text =
        '\\usepackage{amsmath}\n\\begin{document}\nText\n\\end{document}';
    const log: [string, number, number][] = [
        ['LaTeX Error: \\usepackage before \\documentclass.', 1, 0],
        [
            'LaTeX Error: The font size command \\normalsize is not defined:',
            1,
            1,
        ],
    ];

    test('the hint asks for \\documentclass and the button adds the server one', () => {
        expect(hintsOf(latex(text), log)).toEqual([
            { kind: 'missing_documentclass', fix: 'add_documentclass' },
        ]);
        expect(
            addDocumentclass(
                latex(text),
                '\\documentclass[a4paper,12pt]{article}\n\\begin{document}'
            )
        ).toEqual({
            index: 0,
            text: `\\documentclass[a4paper,12pt]{article}\n${text}`,
        });
        expect(addDocumentclass(latex(text), '')?.text).toBe(
            `\\documentclass{article}\n${text}`
        );
    });

    test('without \\usepackage the size error says the same', () => {
        expect(
            kinds(
                hintsOf(
                    latex('\\begin{document}\nText\n\\end{document}'),
                    log.slice(1)
                )
            )
        ).toEqual(['missing_documentclass']);
    });

    test('with \\documentclass lower or a class in a file the old hint stays', () => {
        expect(
            kinds(
                hintsOf(
                    latex(
                        '\\usepackage{amsmath}\n\\documentclass{article}\n\\begin{document}\n\\end{document}'
                    ),
                    log.slice(0, 1)
                )
            )
        ).toEqual(['package_without_preamble']);
    });
});

describe('GH-408: text before \\begin{document}', () => {
    const header =
        '\\documentclass{article}\n\\usepackage[T2A]{fontenc}\n\\usepackage[utf8]{inputenc}\n\\usepackage[russian]{babel}\nТекст абстракта, вставленный в преамбулу.\n';

    test('the hint tells the segment and the line', () => {
        const found = hintsOf(
            latex(`${header}\\begin{document}\n\\end{document}`),
            [[NO_BEGIN, 1, 4]]
        );
        expect(found).toEqual([
            { kind: 'text_before_begin_document', segment: 1, line: 5 },
        ]);
        expect(describeLatexHint(found[0], ru.latex_hints)).toContain(
            'до \\begin{document} (сегмент 1, строка 5)'
        );
    });

    test('text in the header card moves to the segment below', () => {
        const segments = latex(`${header}\\begin{document}`, 'Введение');
        const [found] = hintsOf(segments, [[NO_BEGIN, 1, 4]]);
        expect(found).toEqual({
            kind: 'text_before_begin_document',
            fix: 'move_text_below_header',
            segment: 1,
            line: 5,
        });
        expect(takeHeaderText(segments, { segment: 1, line: 5 })).toEqual({
            index: 0,
            header: header.replace(/Текст.*\n/, '') + '\\begin{document}',
            text: 'Текст абстракта, вставленный в преамбулу.',
        });
    });

    test('paragraphs and pictures go together, settings stay in the header', () => {
        const segments = latex(
            '\\documentclass{article}\nПервый абзац\n\n\\begin{figure}\n\\includegraphics{a}\n\\end{figure}\n\n\\usepackage{float}\nВторой\n\\begin{document}\n'
        );
        expect(takeHeaderText(segments, { segment: 1, line: 2 })).toEqual({
            index: 0,
            header: '\\documentclass{article}\n\n\\usepackage{float}\nВторой\n\\begin{document}\n',
            text: 'Первый абзац\n\n\\begin{figure}\n\\includegraphics{a}\n\\end{figure}',
        });
    });

    test('a piece that cannot be cut out whole gets no button', () => {
        for (const text of [
            // текст в строке с настройкой
            '\\documentclass{article}\n\\title{T} текст\n\\begin{document}',
            // скобка закрывается ниже
            '\\documentclass{article}\nтекст {\n\\title{T}}\n\\begin{document}',
            // на строке с \\begin{document}
            '\\documentclass{article}\nтекст \\begin{document}',
        ]) {
            expect(
                takeHeaderText(latex(text), { segment: 1, line: 2 })
            ).toBeNull();
        }
    });

    test('an unknown command of the preamble is named', () => {
        const found = hintsOf(
            latex(
                '\\documentclass{article}\n\\issuenum{1}\n\\begin{document}\nText.\n\\end{document}'
            ),
            [
                ['Undefined control sequence: \\issuenum', 1, 1],
                [NO_BEGIN, 1, 1],
            ]
        );
        expect(found).toEqual([
            {
                kind: 'unknown_command_in_preamble',
                command: '\\issuenum',
                segment: 1,
                line: 2,
            },
        ]);
    });

    test('a command of a known package keeps the hint about the package', () => {
        const found = hintsOf(
            latex(
                '\\documentclass{article}\n\\textcolor{red}{x}\n\\begin{document}\n\\end{document}'
            ),
            [
                ['Undefined control sequence: \\textcolor', 1, 1],
                [NO_BEGIN, 1, 1],
            ]
        );
        expect(kinds(found)).toEqual(['command_package_missing']);
    });

    test('an unknown command on another line does not hide the text', () => {
        const found = hintsOf(
            latex(
                '\\documentclass{article}\n\\issuenum\n\nТекст\n\\begin{document}\n\\end{document}'
            ),
            [
                ['Undefined control sequence: \\issuenum', 1, 1],
                [NO_BEGIN, 1, 3],
            ]
        );
        expect(kinds(found)).toEqual(['text_before_begin_document']);
    });
});

describe('GH-408: the preamble below the text', () => {
    const preamble =
        '\\documentclass{article}\n\\usepackage{amsmath}\n\\begin{document}';
    // ошибки сняты с препрода 24.12.2026
    const log: [string, number, number][] = [
        ['Undefined control sequence: \\section', 1, 0],
        [NO_BEGIN, 1, 0],
        ['LaTeX Error: Environment align undefined.', 2, 0],
        ['Misplaced alignment tab character &.', 2, 0],
    ];

    test('only the preamble is named, not the environment', () => {
        const found = hintsOf(
            latex(
                '\\section{Text}\n\\begin{align} a &= b \\end{align}',
                `${preamble}\n\\end{document}`
            ),
            log
        );
        expect(found).toEqual([
            {
                kind: 'preamble_below_text',
                fix: 'move_preamble_up',
                segment: 2,
                line: 1,
            },
        ]);
        expect(describeLatexHint(found[0], ru.latex_hints)).toContain(
            'Поднимите сегмент 2 наверх'
        );
    });

    test('the rest of the segment stays below: \\end{document} must not cut the text off', () => {
        expect(cutPreamble(`${preamble}\n\\end{document}`)).toEqual({
            preamble,
            rest: '\\end{document}',
        });
        expect(cutPreamble(`% notes\n${preamble}\n`)).toEqual({
            preamble: `% notes\n${preamble}`,
            rest: '',
        });
        expect(cutPreamble(`Текст\n${preamble}\nЕщё`)).toEqual({
            preamble,
            rest: 'Текст\n\nЕщё',
        });
    });

    test('without \\begin{document} beside \\documentclass there is no button', () => {
        const [found] = hintsOf(
            latex('Text', '\\documentclass{article}', '\\begin{document}'),
            [[NO_BEGIN, 1, 0]]
        );
        expect(found).toEqual({
            kind: 'preamble_below_text',
            segment: 2,
            line: 1,
        });
    });
});

describe('GH-408: a deleted file with a whole document', () => {
    const preambleError = {
        code: 700,
        payload: {
            segmentId: null,
            line: 2,
            latexFile: 'part.tex',
            latexErrorMessage: 'LaTeX Error: Can be used only in preamble.',
        },
    } as unknown as CompileErrorResult;
    const found = (files: string[]) =>
        detectLatexHints({
            segments: latex('Глава', '\\input{part.tex}'),
            errors: [preambleError],
            files,
        });

    test('the hint keeps the name from the error, the button goes away with the file', () => {
        expect(found(['part.tex'])).toEqual([
            {
                kind: 'full_document_input',
                fix: 'open_file',
                file: 'part.tex',
                segment: 2,
                line: 1,
            },
        ]);
        expect(found([])).toEqual([
            {
                kind: 'full_document_input',
                file: 'part.tex',
                segment: 2,
                line: 1,
            },
        ]);
    });
});

describe("GH-408: There's no line here to end", () => {
    const NO_LINE = "LaTeX Error: There's no line here to end.";
    const corollary =
        '\\documentclass{article}\n\\usepackage{amsthm}\n\\newtheorem{corollary}{Следствие}\n\\begin{document}\n\\begin{corollary}[name]\\label{cor:x}\\\\\nText.\n\\end{corollary}\n\\end{document}';

    test('\\\\ right after \\begin{…}\\label{…}: the place and the button', () => {
        // TeX ищет за \\ звёздочку и скобку и говорит об ошибке уже на следующей строке
        for (const line of [4, 5]) {
            expect(hintsOf(latex(corollary), [[NO_LINE, 1, line]])).toEqual([
                {
                    kind: 'line_break_without_line',
                    fix: 'remove_line_break',
                    command: '\\\\',
                    segment: 1,
                    line: 5,
                    lines: [{ segment: 1, line: 5 }],
                },
            ]);
        }
        expect(removeLineBreaks(corollary, [5])).toBe(
            corollary.replace('\\label{cor:x}\\\\', '\\label{cor:x}')
        );
    });

    test('\\\\ after a blank line goes away with its line', () => {
        const text =
            '\\documentclass{article}\n\\begin{document}\nFirst\n\n\\\\\nSecond\n\\end{document}';
        const [found] = hintsOf(latex(text), [[NO_LINE, 1, 5]]);
        expect(found).toMatchObject({ fix: 'remove_line_break', line: 5 });
        expect(removeLineBreaks(text, [5])).toBe(text.replace('\\\\\n', ''));
    });

    test('the text above the environment does not hide \\\\', () => {
        const text = 'Текст.\n\\begin{corollary}\\label{a}\\\\\nText';
        expect(removeLineBreaks(text, [2])).toBe(
            'Текст.\n\\begin{corollary}\\label{a}\nText'
        );
        // после формулы абзац продолжается, \\\\ там законен
        const formula =
            'Текст\n\\begin{equation}\na\n\\end{equation}\\\\\nText';
        expect(removeLineBreaks(formula, [4])).toBe(formula);
        // комментарий между строками абзац не кончает
        const comment = 'Текст\n% note\n\\\\\nText';
        expect(removeLineBreaks(comment, [3])).toBe(comment);
    });

    test('\\newline and \\\\[1cm] after a heading and \\item are found too', () => {
        expect(removeLineBreaks('\\section{A}\\\\[1cm]\nText', [1])).toBe(
            '\\section{A}\nText'
        );
        expect(removeLineBreaks('\\item[A] \\newline Text', [1])).toBe(
            '\\item[A]  Text'
        );
        // скобка без длины это текст
        expect(removeLineBreaks('\\centering \\\\[A] Text', [1])).toBe(
            '\\centering [A] Text'
        );
    });

    test('\\\\ in a table row, a formula and at the end of a text line are not touched', () => {
        const text =
            '\\begin{tabular}{c}\n\\\\ a \\\\\nb \\\\\n\\end{tabular}\nТекст\\\\\nдальше\n\\[ a \\\\ b \\]';
        const lines = [1, 2, 3, 4, 5, 6, 7];
        expect(removeLineBreaks(text, lines)).toBe(text);
        // места не нашли: строка из лога, кнопки нет
        expect(hintsOf(latex(text), [[NO_LINE, 1, 2]])).toEqual([
            {
                kind: 'line_break_without_line',
                command: '\\\\',
                segment: 1,
                line: 3,
            },
        ]);
        expect(hintsOf(latex(text), [])).toEqual([]);
    });
});

describe('GH-416: \\tag inside aligned', () => {
    const TAG_ERROR = 'Package amsmath Error: \\tag not allowed here.';
    const text =
        '\\documentclass{article}\n\\usepackage{amsmath}\n\\begin{document}\n\\begin{equation}\na = 1 \\tag{1}\n\\end{equation}\n\\begin{equation}\n\\begin{aligned}\nb &= 2 \\tag{2}\n\\end{aligned}\n\\end{equation}\n\\end{document}';

    test('the hint points at the line of the error and names aligned', () => {
        const found = hintsOf(latex(text), [[TAG_ERROR, 1, 8]]);
        expect(found).toEqual([
            {
                kind: 'tag_in_inner_environment',
                fix: 'move_tag_out',
                environment: 'aligned',
                segment: 1,
                line: 9,
            },
        ]);
        expect(describeLatexHint(found[0], ru.latex_hints)).toContain(
            'Вынесите его за \\end{aligned}'
        );
        expect(moveTagsOut(text)).toBe(
            text
                .replace('b &= 2 \\tag{2}', 'b &= 2')
                .replace('\\end{aligned}', '\\end{aligned} \\tag{2}')
        );
    });

    test('several numbers in one aligned: a hint without a button', () => {
        const several =
            '\\[\n\\begin{split}\na &= 1 \\tag{1} \\\\\nb &= 2 \\tag{2}\n\\end{split}\n\\]';
        expect(hintsOf(latex(several), [[TAG_ERROR, 1, 3]])).toEqual([
            {
                kind: 'tag_in_inner_environment',
                environment: 'split',
                segment: 1,
                line: 4,
            },
        ]);
        expect(moveTagsOut(several)).toBe(several);
    });

    test('nested environments: \\tag goes out of the outer one', () => {
        expect(
            moveTagsOut(
                '\\[\\begin{gathered}\\begin{aligned}a \\tag*{A}\\end{aligned}\\end{gathered}\\]'
            )
        ).toBe(
            '\\[\\begin{gathered}\\begin{aligned}a\\end{aligned}\\end{gathered} \\tag*{A}\\]'
        );
    });

    test('no wrong \\tag in the segments: the line of the log, not the first \\tag', () => {
        expect(
            hintsOf(latex('\\[ a \\tag{1} \\]\n\n\\mytag'), [[TAG_ERROR, 1, 2]])
        ).toEqual([{ kind: 'tag_outside_display', segment: 1, line: 3 }]);
    });
});

describe('GH-416: no XeLaTeX advice for a pdfLaTeX preamble', () => {
    const message = 'LaTeX Error: Unicode character 相 (U+76F8)';
    const texts = (preamble: string, body: string, char = message) =>
        hintsOf(
            latex(`${preamble}\\begin{document}\n${body}\n\\end{document}`),
            [[char, 1, 3]]
        ).map((found) => describeLatexHint(found, ru.latex_hints));

    test('with T2A or inputenc the hint asks to replace the character', () => {
        const [text] = texts(
            '\\documentclass{article}\n\\usepackage[T2A]{fontenc}\n\\usepackage[utf8]{inputenc}\n',
            '相'
        );
        expect(text).toContain('Замените их сами командой LaTeX');
        expect(text).not.toContain('XeLaTeX');
    });

    test('a known character with a button does not mention XeLaTeX either', () => {
        const [text] = texts(
            '\\documentclass{article}\n\\usepackage[utf8]{inputenc}\n',
            'α',
            'LaTeX Error: Unicode character α (U+03B1)'
        );
        expect(text).toContain('Кнопка заменит');
        expect(text).not.toContain('XeLaTeX');
    });

    test('without an encoding in the preamble XeLaTeX is still offered', () => {
        expect(texts('\\documentclass{article}\n', '相')[0]).toContain(
            'соберите документ XeLaTeX'
        );
    });
});

describe('GH-416: a formula command near the error', () => {
    const MATH = 'Missing $ inserted.';

    test('the argument of \\chemfig is not text', () => {
        const text =
            '\\documentclass{article}\n\\usepackage{amsmath,chemfig}\n\\begin{document}\n\\chemfig{A-\\overset{\\oplus}{N}H}\n\n\\mathrm{X}\n\\end{document}';
        // так отвечает сервер на пример из задачи, снято на проде 24.12.2026
        const fromServer = 'LaTeX Error: \\mathrm allowed only in math mode.';
        expect(hintsOf(latex(text), [[fromServer, 1, 5]])).toEqual([
            {
                kind: 'math_command_in_text',
                command: '\\mathrm',
                segment: 1,
                line: 6,
            },
        ]);
        expect(
            hintsOf(latex('\\chemfig[a]{N\\overset{\\oplus}{N}}'), [
                [MATH, 1, 0],
            ])
        ).toEqual([]);
    });

    test('of several commands the one at the line of the error is named', () => {
        const [found] = hintsOf(
            latex('\\macro{\\alpha}\n\nТекст\n\n\\beta\n\n\\gamma'),
            [[MATH, 1, 4]]
        );
        expect(found).toMatchObject({ command: '\\beta', line: 5 });
    });

    test('an environment read as a whole: the nearest command above the error', () => {
        const [found] = hintsOf(
            latex('\\begin{frame}\n\\alpha\n\nТекст\n\\end{frame}\n\n\\beta'),
            [[MATH, 1, 4]]
        );
        expect(found).toMatchObject({ command: '\\alpha', line: 2 });
    });

    test('a command below every error is not the cause', () => {
        expect(
            hintsOf(latex('Текст\n\nещё\n\n\\alpha'), [[MATH, 1, 0]])
        ).toEqual([]);
    });
});
