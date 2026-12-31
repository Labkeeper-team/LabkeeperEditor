import { Segment } from '../../../model/domain.ts';
import { en } from '../../../viewModel/dictionaries/en.ts';
import { ru } from '../../../viewModel/dictionaries/ru.ts';
import { zh } from '../../../viewModel/dictionaries/zh.ts';
import {
    pdfWarningParts,
    readPdfWarnings,
} from '../../../viewModel/utils/pdfWarnings.ts';

/** GH-449: ответы сняты с сервера сборки 31.12.2026 */

const latex = (...texts: string[]): Segment[] =>
    texts.map((text, index) => ({
        id: index + 1,
        type: 'latex',
        text,
        parameters: { visible: true },
    }));

const place = (line: number, segmentId: number | null = 1, file?: string) => ({
    line,
    segmentId,
    file: file ?? null,
});

const unresolved = (keys: unknown, places: unknown) => ({
    code: 'unresolved_reference',
    keys,
    places,
});

const textOf = (warning: ReturnType<typeof readPdfWarnings>[number]) =>
    pdfWarningParts(warning, ru)
        .map(({ text }) => text)
        .join('');

describe('readPdfWarnings', () => {
    test('the example of the issue: the reference with its line', () => {
        const [warning, ...rest] = readPdfWarnings(
            [unresolved(['missing_key'], [place(2)])],
            latex(
                '\\documentclass{article}\n\\begin{document}\nText \\cite{missing_key}.\n\\end{document}'
            )
        );
        expect(rest).toEqual([]);
        expect(textOf(warning)).toBe(
            'Не найдена ссылка missing_key (сегмент 1, строка 3). В PDF вместо неё стоит [?] или ??.'
        );
    });

    test('keys and places come as unrelated lists: every key gets its own line', () => {
        const [warning] = readPdfWarnings(
            [
                unresolved(
                    ['missing_key', 'other', 'sec:nope'],
                    [place(0), place(2), place(4)]
                ),
            ],
            latex(
                'Text \\cite{missing_key}.\n\nMore \\cite{missing_key, other}.\n\n\\ref{sec:nope}'
            )
        );
        expect(warning.keys).toEqual([
            { name: 'missing_key', place: { segment: 1, line: 1 } },
            { name: 'other', place: { segment: 1, line: 3 } },
            { name: 'sec:nope', place: { segment: 1, line: 5 } },
        ]);
        expect(warning.places).toEqual([]);
    });

    test.each([
        ['\\citep[see][p. 5]{key}', 1],
        ['\\autoref{key}', 1],
        ['\\hyperref[key]{here}', 1],
        ['\\cite{\n  a,\n  key}', 3],
        ['\\textbf{key}\n\\label{key}\n\\ref{key}', 3],
        ['% \\cite{key}\n\\cite{keys}\n\\cite{key}', 3],
    ])('the key is found in %j', (text, line) => {
        const [warning] = readPdfWarnings(
            [unresolved(['key', 'gone'], null)],
            latex('Intro', text)
        );
        expect(warning.keys[0].place).toEqual({ segment: 2, line });
        expect(warning.keys[1]).toEqual({ name: 'gone' });
    });

    test('a key from the project file leads to the place the server gave', () => {
        const [warning] = readPdfWarnings(
            [unresolved(['k1'], [place(6, null, 'src/paper.tex')])],
            null
        );
        expect(warning.keys).toEqual([
            { name: 'k1', place: { file: 'src/paper.tex', line: 6 } },
        ]);
        expect(textOf(warning)).toContain('k1 (src/paper.tex, строка 6)');
    });

    test('segments do not take part when the PDF is built from a file', () => {
        const [warning] = readPdfWarnings(
            [
                unresolved(
                    ['a', 'b'],
                    [place(6, null, 'main.tex'), place(9, null, 'main.tex')]
                ),
            ],
            null
        );
        // какой ключ на какой строке, не известно: места отдельным списком
        expect(textOf(warning)).toBe(
            'Не найдены ссылки a, b (main.tex, строка 6; main.tex, строка 9). В PDF вместо них стоит [?] или ??.'
        );
    });

    test('text outside the page comes without a place', () => {
        const [warning] = readPdfWarnings(
            [{ code: 'text_outside_page', keys: null, places: null }],
            latex('Text')
        );
        expect(warning).toEqual({
            code: 'text_outside_page',
            keys: [],
            places: [],
        });
        expect(textOf(warning)).toMatch(
            /^Часть текста выходит за край страницы, /
        );
    });

    test('missing characters show their lines, counted from one', () => {
        const [warning] = readPdfWarnings(
            [
                {
                    code: 'missing_character',
                    keys: null,
                    places: [place(9), place(0, 2)],
                },
            ],
            latex('Text')
        );
        expect(textOf(warning)).toContain(
            '(сегмент 1, строка 10; сегмент 2, строка 1)'
        );
    });

    test('a long list of keys is cut', () => {
        const keys = Array.from({ length: 14 }, (_, index) => `key${index}`);
        const [warning] = readPdfWarnings([unresolved(keys, null)], null);
        expect(textOf(warning)).toContain('key11 и ещё 2.');
        expect(textOf(warning)).not.toContain('key12');
    });

    test.each([
        [undefined],
        [null],
        ['text'],
        [[null, 'text', { code: 'new_code' }, {}]],
    ])('nothing to show in %j', (raw) => {
        expect(readPdfWarnings(raw, latex('Text'))).toEqual([]);
    });

    test('a broken place is skipped', () => {
        const [warning] = readPdfWarnings(
            [
                {
                    code: 'missing_character',
                    places: [null, { line: 'x' }, { line: 3 }, place(1)],
                },
            ],
            latex('Text')
        );
        expect(warning.places).toEqual([{ segment: 1, line: 2 }]);
    });
});

test.each([
    ['ru', ru],
    ['en', en],
    ['zh', zh],
])('texts in %s: no brace is left unfilled', (_name, dictionary) => {
    for (const code of [
        'text_outside_page',
        'missing_character',
        'unresolved_reference',
    ] as const) {
        for (const keys of [
            [],
            [{ name: 'a' }],
            [{ name: 'a' }, { name: 'b' }],
        ]) {
            const text = pdfWarningParts(
                { code, keys, places: [{ segment: 1, line: 2 }] },
                dictionary
            )
                .map((part) => part.text)
                .join('');
            expect(text).not.toMatch(/[{}`]/);
        }
    }
});
