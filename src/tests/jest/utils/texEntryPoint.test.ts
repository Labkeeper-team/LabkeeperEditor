import type { Segment } from '../../../model/domain.ts';
import {
    isTexDocumentPart,
    splitTexDocument,
    texEntryNoteKind,
    texIncludeLine,
    texIncludeLinesOf,
} from '../../../viewModel/utils/texEntryPoint.ts';

/**
 * GH-246: подсказка над файлом .tex. GH-401, GH-392: она решается для каждого
 * файла отдельно и только когда PDF собирается из сегментов
 */

const latex = (text: string): Segment => ({
    type: 'latex',
    text,
    parameters: { visible: true },
});

const md = (text: string): Segment => ({
    type: 'md',
    text,
    parameters: { visible: true },
});

test.each([
    ['chapter.tex', true],
    ['parts/intro.TEX', true],
    ['figure.tikz', true],
    ['styles/my.sty', false],
    ['thesis.cls', false],
    ['notes.txt', false],
    ['.tex', false],
] as const)('%s-is-a-document-part-%s', (path, expected) => {
    expect(isTexDocumentPart(path)).toBe(expected);
});

const SEGMENTS_ARE_BUILT = null;

const noteFor = (
    file: string,
    segments: Segment[],
    text = '',
    mainFile: string | null = SEGMENTS_ARE_BUILT
) => texEntryNoteKind(segments, mainFile, file, text);

// GH-401: имя main.tex само по себе ничего не значит
test('main-tex-is-an-ordinary-file', () => {
    expect(noteFor('main.tex', [latex('Введение')])).toBe('suggestInclude');
    expect(noteFor('chapter.tex', [latex('Введение')])).toBe('suggestInclude');
});

test('with-a-main-file-no-file-gets-a-note', () => {
    const whole =
        '\\documentclass{article}\n\\begin{document}\n\\end{document}';
    for (const file of ['thesis.tex', 'chapter.tex', 'figure.tikz']) {
        expect(noteFor(file, [latex('a')], '', 'thesis.tex')).toBeNull();
        expect(noteFor(file, [latex('a')], whole, 'thesis.tex')).toBeNull();
    }
});

test('a-beginner-is-offered-to-include-the-file', () => {
    expect(
        noteFor('chapter.tex', [
            latex('Введение\n\\end{document}'),
            md('\\input{chapter}'),
        ])
    ).toBe('suggestInclude');
});

test.each([
    '\\input{chapter.tex}',
    '\\input{chapter}',
    '\\input chapter',
    '\\input{./chapter}',
    '\\input{"chapter.tex"}',
    '\\include{ chapter }',
    '\\subfile{chapter.tex}',
    '\\InputIfFileExists{chapter.tex}{}{}',
])('the-file-included-by-the-segments-gets-no-note-%s', (command) => {
    expect(
        noteFor('chapter.tex', [latex('Введение'), latex(`a\n${command}`)])
    ).toBeNull();
});

// GH-392: раньше один \input на любой файл прятал полосу у всех
test.each([
    '\\input{other.tex}',
    '\\input{no-such-file}',
    '\\include{parts/chapter}',
    '\\input{chapter2}',
])('including-another-file-keeps-the-note-%s', (command) => {
    expect(noteFor('chapter.tex', [latex(command)])).toBe('suggestInclude');
});

test('the-note-returns-when-the-include-is-removed', () => {
    expect(noteFor('chapter.tex', [latex('\\input{chapter}')])).toBeNull();
    expect(noteFor('chapter.tex', [latex('')])).toBe('suggestInclude');
});

test('files-in-folders-are-matched-by-the-whole-path', () => {
    const segments = [latex('\\input{parts/intro}')];
    expect(noteFor('parts/intro.tex', segments)).toBeNull();
    expect(noteFor('/parts/intro.tex', segments)).toBeNull();
    expect(noteFor('intro.tex', segments)).toBe('suggestInclude');
});

test('commands-that-include-nothing-keep-the-note', () => {
    expect(
        noteFor('chapter.tex', [
            md('\\input{chapter}'),
            latex(
                '% \\input{chapter}\nтекст % и \\include{chapter}\n\\includegraphics{chapter}\n\\includeonly{chapter}\n\\inputencoding{chapter}'
            ),
        ])
    ).toBe('suggestInclude');
    // экранированный процент комментарий не начинает
    expect(
        noteFor('chapter.tex', [latex('50\\% \\input{chapter}')])
    ).toBeNull();
});

test('files-that-are-not-document-parts-get-no-note', () => {
    expect(noteFor('my.sty', [])).toBeNull();
    expect(noteFor('notes.txt', [])).toBeNull();
});

test('include-line-keeps-the-project-path', () => {
    expect(texIncludeLine('/parts/intro.tex')).toBe('\\input{parts/intro.tex}');
});

// GH-319: целый документ через \input давал 16 × «Can be used only in preamble»
describe('a .tex file that is a whole document', () => {
    const ARTICLE = [
        '\\documentclass{article}',
        '\\usepackage{amsmath}',
        '\\begin{document}',
        'Text',
        '',
        'More',
        '\\end{document}',
        'ignored after the end',
    ].join('\n');

    test('is not offered to be included with \\input', () => {
        expect(noteFor('article.tex', [latex('Text')], ARTICLE)).toBe(
            'fullDocument'
        );
    });

    test('is named even when the segments already include files', () => {
        expect(
            noteFor('article.tex', [latex('\\input{article.tex}')], ARTICLE)
        ).toBe('fullDocument');
    });

    // GH-401: \\subfile для целых документов и сделан
    test('is fine when it is included with \\subfile', () => {
        expect(
            noteFor('article.tex', [latex('\\subfile{article}')], ARTICLE)
        ).toBeNull();
    });

    // GH-343: свой \\documentclass без тела тоже целый документ, а не часть
    test('a file with its own \\documentclass is a whole document too', () => {
        expect(
            noteFor(
                'final.tex',
                [latex('Text')],
                '\\documentclass{article}\n\\usepackage{amsmath}'
            )
        ).toBe('fullDocument');
        // в комментарии это не объявление
        expect(
            noteFor(
                'part.tex',
                [latex('Text')],
                '% \\documentclass{article}\nText'
            )
        ).toBe('suggestInclude');
    });

    test('a part without \\begin{document} is still offered to be included', () => {
        expect(
            noteFor(
                'part.tex',
                [latex('Text')],
                '\\section{A}\n% \\begin{document}'
            )
        ).toBe('suggestInclude');
    });

    test('splits into the preamble and the text before \\end{document}', () => {
        expect(splitTexDocument(ARTICLE)).toEqual({
            preamble:
                '\\documentclass{article}\n\\usepackage{amsmath}\n\\begin{document}',
            body: 'Text\n\nMore',
        });
        expect(splitTexDocument('\\section{A}')).toBeNull();
    });

    test('include lines cover the path with and without the extension', () => {
        expect(texIncludeLinesOf('parts/article.tex')).toEqual([
            '\\input{parts/article.tex}',
            '\\input{parts/article}',
            '\\include{parts/article.tex}',
            '\\include{parts/article}',
        ]);
    });
});
