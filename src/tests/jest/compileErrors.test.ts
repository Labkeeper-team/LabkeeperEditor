import { CompileError, CompileErrorResult } from '../../model/domain.ts';
import { en } from '../../viewModel/dictionaries/en.ts';
import { ru } from '../../viewModel/dictionaries/ru.ts';
import {
    auxiliaryFileKind,
    collapseRepeatedErrors,
    compileErrorsPrompt,
    describeCompileError,
    describeErrorGroup,
    describeErrorLine,
    groupCompileErrors,
    requiresXelatex,
} from '../../viewModel/utils/compileErrors.ts';

const error = (
    code: CompileError,
    payload: Partial<CompileErrorResult['payload']> & Record<string, unknown>
): CompileErrorResult =>
    ({
        code,
        payload: { line: 0, position: 0, segmentId: null, ...payload },
    }) as CompileErrorResult;

test('errors-prompt-lists-every-error-with-its-place-in-panel-order', () => {
    const prompt = compileErrorsPrompt(
        [
            error(CompileError.CODE_NO_END_QUOTES, {
                segmentId: null,
                line: Number.NaN,
            }),
            error(CompileError.LATEX_ERROR, {
                latexFile: 'main.tex',
                line: 10,
                position: undefined,
                latexErrorMessage: 'Undefined control sequence',
            }),
            error(CompileError.NO_SUCH_VARIABLE, {
                segmentId: 3,
                line: 1,
                position: 4,
                variable: 'y',
            }),
            error(CompileError.NO_SUCH_VARIABLE, {
                segmentId: 2,
                line: 0,
                position: 2,
                variable: 'x',
            }),
        ],
        en
    );

    // порядок как в панели: сегменты по номеру, потом файлы, потом общие
    expect(prompt).toBe(
        [
            'Fix the compilation errors:',
            '- Segment №2, line 1.2: No such variable x',
            '- Segment №3, line 2.4: No such variable y',
            '- File main.tex, line 10: Latex error: Undefined control sequence',
            '- General errors: No closing quotes',
        ].join('\n')
    );
});

test('error-text-is-the-same-as-in-the-panel', () => {
    // квота собирается из трёх кусков, её легче всего сломать при переносе
    expect(
        describeCompileError(
            error(CompileError.QUOTA_EXCEEDED, {
                segmentId: 1,
                quotaIndex: 1,
                value: '3',
                limit: '3',
            }),
            en
        )
    ).toBe('Quota exceeded. Too many segments. Now: 3; Max: 3');
});

test('incorrect-argument-appends-english-description', () => {
    expect(
        describeCompileError(
            error(CompileError.INCORRECT_ARGUMENT, {
                segmentId: 3,
                line: 4,
                functionName: 'plot',
                description: 'x and y must have the same size',
            }),
            en
        )
    ).toBe(
        'Incorrect argument size in function plot: x and y must have the same size'
    );
});

test('function-error-without-description-stays-unchanged', () => {
    expect(
        describeCompileError(
            error(CompileError.NO_SUCH_FUNCTION, {
                segmentId: 1,
                functionName: 'biba',
            }),
            en
        )
    ).toBe('No such function biba');
});

// GH-278: тексты сняты с сервера сборки (-file-line-error, max_print_line=10000)
describe('requiresXelatex', () => {
    const latexError = (latexErrorMessage: string): CompileErrorResult => ({
        code: CompileError.LATEX_ERROR,
        payload: {
            line: 101,
            position: 0,
            segmentId: null,
            latexFile:
                'usr/local/texlive/2025/texmf-dist/tex/latex/fontspec/fontspec.sty',
            latexErrorMessage,
        } as unknown as CompileErrorResult['payload'],
    });

    test.each([
        'Fatal Package fontspec Error: The fontspec package requires either XeTeX or',
        'Package unicode-math Error: Cannot be run with pdftex!',
        'LaTeX Error: *** this package currently works only with XeTeX ***',
        'Package fontsetup Error: Use Unicode-compliant TeX-engines.',
    ])('%s', (message) => {
        expect(
            requiresXelatex([
                latexError('Undefined control sequence'),
                latexError(message),
            ])
        ).toBe(true);
    });

    test('other errors do not ask for XeLaTeX', () => {
        expect(requiresXelatex(undefined)).toBe(false);
        expect(requiresXelatex([])).toBe(false);
        expect(
            requiresXelatex([
                latexError("LaTeX Error: File `missing.sty' not found."),
                // LuaLaTeX на сервере нет, XeLaTeX ему не поможет
                latexError('Package luacode Error: LuaTeX is required'),
            ])
        ).toBe(false);
        // тот же текст не в ошибке LaTeX, а, например, в описании функции
        expect(
            requiresXelatex([
                {
                    code: CompileError.INCORRECT_ARGUMENT,
                    payload: {
                        line: 0,
                        position: 0,
                        segmentId: 1,
                        description: 'requires either XeTeX or',
                        latexErrorMessage: 'requires either XeTeX or',
                    } as unknown as CompileErrorResult['payload'],
                },
            ])
        ).toBe(false);
    });
});

// GH-328: одна причина даёт сотни одинаковых ошибок, за ними не видно остальных
test('repeated LaTeX errors of one place collapse into one row with a count', () => {
    const latexError = (latexErrorMessage: string, line: number) =>
        ({
            code: CompileError.LATEX_ERROR,
            payload: { segmentId: null, line, latexErrorMessage },
        }) as unknown as CompileErrorResult;
    const variable = {
        code: CompileError.NO_SUCH_VARIABLE,
        payload: { segmentId: 1, line: 1, variable: 'x' },
    } as unknown as CompileErrorResult;

    const rows = collapseRepeatedErrors([
        latexError('Undefined control sequence.', 46),
        latexError('LaTeX Error: Missing \\begin{document}.', 46),
        latexError('Undefined control sequence.', 47),
        variable,
        variable,
        latexError('Undefined control sequence.', 48),
    ]);

    expect(rows.map(({ error, count }) => [error.payload.line, count])).toEqual(
        [
            [46, 3],
            [46, 1],
            [1, 1],
            [1, 1],
        ]
    );
});

// GH-355: каскад одинаковых ошибок LaTeX уходил агенту десятками строк
test('errors-prompt-collapses-repeats-like-the-panel', () => {
    const undefinedH = (line: number) =>
        error(CompileError.LATEX_ERROR, {
            segmentId: 1,
            line,
            position: undefined,
            latexErrorMessage: "LaTeX Error: Unknown float option `H'.",
        });
    const prompt = compileErrorsPrompt(
        [
            undefinedH(4),
            undefinedH(2),
            error(CompileError.LATEX_ERROR, {
                segmentId: 1,
                line: 3,
                position: undefined,
                latexErrorMessage: 'Environment subfigure undefined.',
            }),
            undefinedH(9),
            ...Array.from({ length: 12 }, (_, index) =>
                error(CompileError.LATEX_ERROR, {
                    segmentId: 2,
                    line: index,
                    position: undefined,
                    latexErrorMessage: 'Missing $ inserted.',
                })
            ),
        ],
        en
    );

    expect(prompt.split('\n')).toEqual([
        en.agent_chat.errors_prompt,
        "- Segment №1, line 3: Latex error: LaTeX Error: Unknown float option `H'. (×3)",
        '- Segment №1, line 4: Latex error: Environment subfigure undefined.',
        '- Segment №2, line 1: Latex error: Missing $ inserted. (×12)',
    ]);
});

// GH-370: в русском тексте имя функции посреди фразы
test('no-such-function-puts-the-name-where-the-language-wants-it', () => {
    const noSuch = error(CompileError.NO_SUCH_FUNCTION, {
        functionName: 'plot2',
    });
    expect(describeCompileError(noSuch, ru)).toBe(
        'Функция plot2 не существует'
    );
    expect(describeCompileError(noSuch, en)).toBe('No such function plot2');
});

// GH-397: ошибки из оглавления приходили как «Файл labkeeper-output-123.toc» и никуда не вели
describe('errors in build files of the server', () => {
    const tocError = {
        code: 700,
        payload: {
            segmentId: null,
            line: 2,
            latexFile: 'labkeeper-output-7302918465.toc',
            latexErrorMessage:
                'Argument of \\language@active@arg" has an extra }.',
        },
    } as unknown as CompileErrorResult;

    test('the group says what the file is about and has no line', () => {
        const [group] = groupCompileErrors([tocError]);

        expect(describeErrorGroup(group, ru)).toBe(
            'Оглавление: проверьте заголовки разделов'
        );
        expect(describeErrorLine(tocError.payload, ru)).toBe('');
        expect(auxiliaryFileKind('labkeeper-output-1.aux')).toBe('aux');
        expect(auxiliaryFileKind('chapter.tex')).toBeNull();
    });
});
