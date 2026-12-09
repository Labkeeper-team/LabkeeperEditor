import type { Segment } from '../../../model/domain.ts';
import {
    bodyStartIfInPreamble,
    insertOnOwnLine,
    insertSegmentFile,
    isInsideImageArgument,
    segmentAcceptedFileKinds,
    segmentFileKind,
    segmentFileSnippet,
} from '../../../viewModel/utils/segmentFileInsertion.ts';

/** GH-230: что значит файл, вставленный или брошенный в сегмент */

test.each([
    ['photo.png', 'image/png', 'image'],
    ['scan.JPG', 'image/jpeg', 'image'],
    ['data.csv', 'text/csv', 'csv'],
    ['DATA.CSV', '', 'csv'],
    ['chapter.tex', 'application/x-tex', 'tex'],
    ['chapter.tex', '', 'tex'],
    ['notes.txt', 'text/plain', null],
    ['report.pdf', 'application/pdf', null],
    ['archive', '', null],
] as const)('file-%s-of-type-%s-is-%s', (name, type, kind) => {
    expect(segmentFileKind(name, type)).toBe(kind);
});

test('computation-takes-images-and-csv-but-not-tex', () => {
    expect(segmentAcceptedFileKinds('computational', 'latex')).toEqual([
        'image',
        'csv',
    ]);
});

test('latex-segment-takes-tex-only-in-a-latex-project', () => {
    expect(segmentAcceptedFileKinds('latex', 'latex')).toEqual([
        'image',
        'tex',
        'project_file',
    ]);
    // в проекте Markdown LaTeX не компилируется, и \input там ничего не подключит
    expect(segmentAcceptedFileKinds('latex', 'markdown')).toEqual(['image']);
});

// GH-328: класс вуза, брошенный в сегмент, ложится в проект под своим именем
test.each([
    'mospolytech-report.cls',
    'gost.sty',
    'refs.bib',
    'gost.bst',
    'plot.py',
])('%s-is-a-project-file', (name) => {
    expect(segmentFileKind(name, '')).toBe('project_file');
    expect(segmentFileSnippet('project_file', 'latex', 'u', name)).toBe('');
});

test('markdown-takes-images-and-other-segments-take-nothing', () => {
    expect(segmentAcceptedFileKinds('md', 'markdown')).toEqual(['image']);
    expect(segmentAcceptedFileKinds('asciimath', 'latex')).toEqual([]);
    expect(segmentAcceptedFileKinds('mermaid', 'latex')).toEqual([]);
    expect(segmentAcceptedFileKinds(undefined, 'latex')).toEqual([]);
});

test('snippet-of-each-kind', () => {
    const url = 'https://files.labkeeper.test/a.png';
    expect(segmentFileSnippet('tex', 'latex', url, 'file_seg2_ab.tex')).toBe(
        '\\input{file_seg2_ab.tex}'
    );
    expect(
        segmentFileSnippet('csv', 'computational', url, 'file_seg3_cd.csv')
    ).toBe('load_csv("file_seg3_cd.csv")');
    expect(segmentFileSnippet('image', 'md', url, 'x.png')).toBe(
        `!['image.png'](${url})`
    );
    expect(segmentFileSnippet('image', 'latex', url, 'x.png')).toBe(
        `\\begin{center}\n\\includegraphics{${url}}\n\\end{center}`
    );
    expect(segmentFileSnippet('image', 'computational', url, 'x.png')).toBe(
        `image("${url}")`
    );
});

test('snippet-in-an-empty-segment-has-no-blank-lines', () => {
    expect(insertOnOwnLine('', 0, '\\input{a.tex}')).toEqual({
        text: '\\input{a.tex}',
        cursor: '\\input{a.tex}'.length,
    });
});

test('snippet-in-the-middle-of-a-line-gets-its-own-line', () => {
    expect(insertOnOwnLine('abcdef', 3, 'X')).toEqual({
        text: 'abc\nX\ndef',
        cursor: 5,
    });
});

test('snippet-at-a-line-boundary-adds-no-extra-breaks', () => {
    // курсор в начале второй строки: перевод перед ним уже есть, а после вставки нужен один
    expect(insertOnOwnLine('one\ntwo', 4, 'X')).toEqual({
        text: 'one\nX\ntwo',
        cursor: 5,
    });
    // курсор в конце первой строки: перевод после вставки уже есть
    expect(insertOnOwnLine('one\ntwo', 3, 'X')).toEqual({
        text: 'one\nX\ntwo',
        cursor: 5,
    });
    expect(insertOnOwnLine('one\n', 4, 'X')).toEqual({
        text: 'one\nX',
        cursor: 5,
    });
});

test('cursor-beyond-the-text-inserts-at-the-end', () => {
    expect(insertOnOwnLine('one', 99, 'X')).toEqual({
        text: 'one\nX',
        cursor: 5,
    });
});

/** GH-289: внутри аргумента, который ждёт адрес картинки, вставляется только адрес */
test.each([
    ['latex', '\\includegraphics{', true],
    ['latex', '\\includegraphics[width=\\textwidth]{', true],
    ['latex', '\\includegraphics*[scale=0.5] {old', true],
    ['latex', 'текст\n\\includegraphics{a.png} и дальше ', false],
    ['latex', '\\includegraphics[width=', false],
    ['latex', '\\input{', false],
    ['md', '![схема](', true],
    ['md', '![схема](https://a.test/x.png) и дальше ', false],
    ['md', '[ссылка](', false],
    ['computational', 'image("', false],
] as const)(
    '%s-before-cursor-%j-is-inside-%s',
    (segmentType, before, inside) => {
        expect(
            isInsideImageArgument(segmentType, `${before}}`, before.length)
        ).toBe(inside);
    }
);

test('image-inside-includegraphics-gets-only-its-url', () => {
    const url = 'https://files.labkeeper.test/a.png';
    const text = '\\includegraphics[width=\\textwidth]{}';
    expect(
        insertSegmentFile('image', 'latex', text, text.length - 1, url, 'a.png')
    ).toEqual({
        text: `\\includegraphics[width=\\textwidth]{${url}}`,
        cursor: text.length - 1 + url.length,
        placement: 'argument',
    });
});

test('tex-file-inside-includegraphics-still-gets-its-own-line', () => {
    const text = '\\includegraphics{}';
    expect(
        insertSegmentFile('tex', 'latex', text, text.length - 1, 'u', 'c.tex')
            .text
    ).toBe('\\includegraphics{\n\\input{c.tex}\n}');
});

// GH-312: курсор стоял в разметке картинки с адресом, и новый адрес склеивался со старым
describe('a new image next to an existing one', () => {
    const url = 'https://files.labkeeper.test/new.png';
    const old = 'https://files.labkeeper.io/storage/user-80/stereogram.png';
    const insertAt = (
        segmentType: 'md' | 'latex' | 'computational',
        text: string,
        marker: string
    ) => {
        const cursor = text.indexOf(marker);
        expect(cursor).toBeGreaterThanOrEqual(0);
        return insertSegmentFile(
            'image',
            segmentType,
            text.replace(marker, ''),
            cursor,
            url,
            'new.png'
        );
    };

    test.each([
        [
            'in the middle of the address',
            `![Стереограмма](https://files.labkeeper.io/stor|age/user-80/stereogram.png)`,
        ],
        ['at the end of the address', `![Стереограмма](${old}|)`],
        ['in the alt text', `![Стерео|грамма](${old})`],
        ['on the exclamation mark', `!|[Стереограмма](${old})`],
    ])('markdown, cursor %s: both links stay whole', (_, marked) => {
        const result = insertAt('md', marked, '|');
        expect(result.text).toBe(
            `![Стереограмма](${old})\n!['image.png'](${url})`
        );
        expect(result.cursor).toBe(result.text.length);
    });

    test('markdown text after the image stays after the new one', () => {
        const result = insertAt('md', `Рисунок: ![a](${old}|) и подпись`, '|');
        expect(result.text).toBe(
            `Рисунок: ![a](${old})\n!['image.png'](${url})\n и подпись`
        );
    });

    test.each([
        [
            'in the address',
            `\\includegraphics[width=5cm]{${old.slice(0, 20)}|${old.slice(20)}}`,
        ],
        ['in the options', `\\includegraphics[wid|th=5cm]{${old}}`],
        ['in the command name', `\\include|graphics[width=5cm]{${old}}`],
    ])('latex, cursor %s: the old command stays whole', (_, marked) => {
        const result = insertAt('latex', marked, '|');
        expect(result.text).toBe(
            `\\includegraphics[width=5cm]{${old}}\n\\begin{center}\n\\includegraphics{${url}}\n\\end{center}`
        );
    });

    test('latex image inside center: the new one goes after the environment', () => {
        const text = `\\begin{center}\n\\includegraphics{${old}}\n\\end{center}\nТекст`;
        for (const marker of [
            `{${old.slice(0, 10)}`,
            '\\begin{cen',
            '\\end{cen',
        ]) {
            const cursor = text.indexOf(marker) + marker.length;
            const result = insertSegmentFile(
                'image',
                'latex',
                text,
                cursor,
                url,
                'new.png'
            );
            expect(result.text).toBe(
                `\\begin{center}\n\\includegraphics{${old}}\n\\end{center}\n\\begin{center}\n\\includegraphics{${url}}\n\\end{center}\nТекст`
            );
        }
    });

    test('latex figure with a caption is taken as one image', () => {
        const text = `\\begin{figure}[h]\n\\centering\n\\includegraphics{${old}}\n\\caption{Схема}\n\\end{figure}`;
        const cursor = text.indexOf('Схема');
        const result = insertSegmentFile(
            'image',
            'latex',
            text,
            cursor,
            url,
            'new.png'
        );
        expect(result.text.startsWith(text)).toBe(true);
        expect(result.text.slice(text.length)).toBe(
            `\n\\begin{center}\n\\includegraphics{${url}}\n\\end{center}`
        );
    });

    test('computation image call stays whole', () => {
        const result = insertAt(
            'computational',
            `image("${old.slice(0, 15)}|${old.slice(15)}")`,
            '|'
        );
        expect(result.text).toBe(`image("${old}")\nimage("${url}")`);
    });

    test('an address without the closing bracket ends with the line', () => {
        const result = insertAt(
            'md',
            `![a](${old.slice(0, 15)}|${old.slice(15)}\nдальше`,
            '|'
        );
        expect(result.text).toBe(`![a](${old}\n!['image.png'](${url})\nдальше`);
    });

    test('an empty argument still gets only the address (GH-289)', () => {
        expect(insertAt('md', '![схема](|)', '|').text).toBe(
            `![схема](${url})`
        );
        expect(
            insertAt('latex', '\\includegraphics[width=5cm]{ | }', '|').text
        ).toBe(`\\includegraphics[width=5cm]{ ${url} }`);
    });

    test('a cursor outside any image inserts right there', () => {
        const result = insertAt('md', `![a](${old})\n\nТекст| дальше`, '|');
        expect(result.text).toBe(
            `![a](${old})\n\nТекст\n!['image.png'](${url})\n дальше`
        );
    });
});

describe('a new image next to an existing one: nesting and lines', () => {
    const url = 'https://files.labkeeper.test/new.png';
    const NEW_LATEX = `\\begin{center}\n\\includegraphics{${url}}\n\\end{center}`;

    test('figure around center: the new image goes after the whole figure', () => {
        const text =
            '\\begin{figure}[h]\n\\begin{center}\n\\includegraphics{old.png}\n\\end{center}\n\\caption{Схема}\n\\end{figure}';
        const cursor = text.indexOf('old.png') + 2;
        expect(
            insertSegmentFile('image', 'latex', text, cursor, url, 'new.png')
                .text
        ).toBe(`${text}\n${NEW_LATEX}`);
    });

    test('an unclosed markdown image does not reach into the next line', () => {
        const text = '![a](pic.png\nТекст дальше) и ещё';
        const cursor = text.indexOf('pic') + 2;
        expect(
            insertSegmentFile('image', 'md', text, cursor, url, 'new.png').text
        ).toBe(`![a](pic.png\n!['image.png'](${url})\nТекст дальше) и ещё`);
    });
});

// GH-319: картинка в преамбуле роняла сборку с «Missing \begin{document}»
describe('image dropped into the preamble', () => {
    const latex = (text: string): Segment => ({
        type: 'latex',
        text,
        parameters: { visible: true },
    });
    const document = [
        '\\documentclass{article}',
        '\\usepackage{graphicx}',
        '\\begin{document}',
        'Text',
        '\\end{document}',
    ].join('\n');

    test('cursor before \\begin{document} moves the image right after it', () => {
        const cursor = document.indexOf('\\usepackage');
        const target = bodyStartIfInPreamble([latex(document)], 0, cursor);

        expect(target).toEqual({
            segmentIndex: 0,
            cursor: document.indexOf('Text'),
        });
        const result = insertSegmentFile(
            'image',
            'latex',
            document,
            target!.cursor,
            'img.png',
            'img.png'
        );
        expect(result.text).toBe(
            [
                '\\documentclass{article}',
                '\\usepackage{graphicx}',
                '\\begin{document}',
                '\\begin{center}',
                '\\includegraphics{img.png}',
                '\\end{center}',
                'Text',
                '\\end{document}',
            ].join('\n')
        );
    });

    test('cursor in a preamble-only segment points to the segment with \\begin{document}', () => {
        const segments = [
            latex('\\documentclass{article}\n\\usepackage{graphicx}'),
            latex('\\begin{document}'),
            latex('Text'),
        ];

        expect(bodyStartIfInPreamble(segments, 0, 5)).toEqual({
            segmentIndex: 1,
            cursor: '\\begin{document}'.length,
        });
    });

    test.each([
        [
            'cursor after \\begin{document}',
            [latex(document)],
            0,
            document.indexOf('Text'),
        ],
        [
            'segment after the one with \\begin{document}',
            [latex(document), latex('More')],
            1,
            0,
        ],
        ['no own preamble: the server adds its own', [latex('Text')], 0, 0],
        [
            'commented \\begin{document} does not count',
            [latex('% \\begin{document}\nText')],
            0,
            0,
        ],
    ] as const)(
        '%s: the image stays at the cursor',
        (_, segments, index, cursor) => {
            expect(bodyStartIfInPreamble(segments, index, cursor)).toBeNull();
        }
    );
});
