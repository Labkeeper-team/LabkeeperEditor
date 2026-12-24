import {
    expandGroupsForDisplay,
    getFileHunkEntries,
    groupHunks,
    hunksForFile,
    hunksForSegment,
    mapBaseLineToDisplayLine,
    mapBaseLineToOverlayLine,
    overlayDeleteHunksOnNewContent,
    resolveControlsLine,
    deletedLinesAnchorAtEnd,
    shouldShowGlobalHunkBar,
    stripDeleteHunksFromContent,
    hunkTextLines,
    getFileContentFromHunks,
    deletedSegmentsByPosition,
    filterHunkGroupsForFile,
    filterHunkGroupsForSegment,
    getPhantomFileNamesFromHunks,
    hasHunksForFile,
    hasHunksForSegment,
    noOpHunkIds,
    noOpParameterHunkIds,
    noOpProjectParameterHunkIds,
    parameterChanges,
    projectParameterChanges,
    revertOrder,
    staleFileDeletionIds,
    textHunksForSegment,
    trimUnchangedLines,
    type HunkGroupTarget,
} from '../../viewModel/utils/hunkGrouping.ts';
import { Hunk } from '../../model/domain.ts';

const replaceHunks: Hunk[] = [
    {
        id: 'delete-1',
        type: 'deleteLinesFromSegment',
        segmentId: 5,
        startLine: 10,
        endLine: 12,
        text: 'old line',
    },
    {
        id: 'add-1',
        type: 'addLinesToSegment',
        segmentId: 5,
        startLine: 10,
        endLine: 12,
    },
];

test('groupHunks merges replace pair with same start line', () => {
    const groups = groupHunks(replaceHunks);
    expect(groups).toHaveLength(1);
    expect(groups[0].hunks).toHaveLength(2);
    expect(groups[0].deletedLines).toEqual(['old line']);
    expect(groups[0].addedLineRange).toEqual({ startLine: 10, endLine: 12 });
});

test('groupHunks merges addSegment with all addLinesToSegment', () => {
    const hunks: Hunk[] = [
        { id: 'create-1', type: 'addSegment', segmentId: 7 },
        {
            id: 'add-1',
            type: 'addLinesToSegment',
            segmentId: 7,
            startLine: 1,
            endLine: 3,
        },
        {
            id: 'add-2',
            type: 'addLinesToSegment',
            segmentId: 7,
            startLine: 10,
            endLine: 11,
        },
    ];
    const groups = groupHunks(hunks);
    expect(groups).toHaveLength(1);
    expect(groups[0].hunks.map((h) => h.id).sort()).toEqual(
        ['add-1', 'add-2', 'create-1'].sort()
    );
    expect(groups[0].isWholeSegment).toBe(true);
    expect(groups[0].isNewSegment).toBe(true);
});

test('expandGroupsForDisplay keeps separate add ranges apart', () => {
    const hunks: Hunk[] = [
        {
            id: '1',
            type: 'addLinesToSegment',
            segmentId: 5,
            startLine: 3,
            endLine: 4,
        },
        {
            id: '2',
            type: 'addLinesToSegment',
            segmentId: 5,
            startLine: 10,
            endLine: 11,
        },
    ];
    const groups = expandGroupsForDisplay(groupHunks(hunks));
    expect(groups).toHaveLength(2);
    expect(resolveControlsLine(groups[0], 20)).toBe(4);
    expect(resolveControlsLine(groups[1], 20)).toBe(11);
});

test('resolveControlsLine uses hunk text length when endLine is overstated', () => {
    const group = {
        key: 'test',
        hunks: [
            {
                id: '1',
                type: 'addLinesToSegment' as const,
                segmentId: 1,
                startLine: 5,
                endLine: 99,
                text: 'only one line',
            },
        ],
        target: { kind: 'segment' as const, segmentId: 1 },
        anchorLine: 5,
        controlsAfterLine: 99,
        deletedLines: [],
        addedLineRange: { startLine: 5, endLine: 99 },
        isCreation: false,
        isWholeSegment: false,
        isNewFile: false,
        isNewSegment: false,
        isDeletedSegment: false,
        isDeletedFile: false,
        isParameterChange: false,
    };
    expect(resolveControlsLine(group, 10)).toBe(5);
});

test('groupHunks merges addSegment with addLinesToSegment', () => {
    const hunks: Hunk[] = [
        { id: 'create-1', type: 'addSegment', segmentId: 7 },
        {
            id: 'add-1',
            type: 'addLinesToSegment',
            segmentId: 7,
            startLine: 1,
            endLine: 3,
        },
    ];
    const groups = groupHunks(hunks);
    expect(groups).toHaveLength(1);
    expect(groups[0].hunks.map((h) => h.id)).toEqual(['create-1', 'add-1']);
    expect(groups[0].isCreation).toBe(true);
    expect(groups[0].isWholeSegment).toBe(true);
    expect(groups[0].isNewSegment).toBe(true);
});

test('shouldShowGlobalHunkBar for mixed file and segment hunks', () => {
    expect(
        shouldShowGlobalHunkBar([
            { id: '1', type: 'addFile', fileName: 'a.tex' },
            {
                id: '2',
                type: 'addLinesToSegment',
                segmentId: 1,
                startLine: 1,
                endLine: 1,
            },
        ])
    ).toBe(true);
    expect(
        shouldShowGlobalHunkBar([
            { id: '1', type: 'addFile', fileName: 'a.tex' },
        ])
    ).toBe(true);
    expect(
        shouldShowGlobalHunkBar([
            { id: '1', type: 'addFile', fileName: 'a.tex' },
            { id: '2', type: 'addFile', fileName: 'b.tex' },
        ])
    ).toBe(true);
    expect(shouldShowGlobalHunkBar([])).toBe(false);
});

test('getFileHunkEntries marks addFile as added and delete-only as deleted', () => {
    const hunks: Hunk[] = [
        { id: 'f1', type: 'addFile', fileName: 'new.tex' },
        {
            id: 'f2',
            type: 'deleteLinesFromFile',
            fileName: 'old.tex',
            startLine: 1,
            endLine: 1,
            text: 'removed',
        },
    ];
    const entries = getFileHunkEntries(hunks);
    expect(entries.find((e) => e.fileName === 'new.tex')?.state).toBe('added');
    expect(entries.find((e) => e.fileName === 'old.tex')?.state).toBe(
        'deleted'
    );
});

// У одной удалённой пустой строки text равен "". На проверке истинности она
// терялась: призрака удалённой строки не было, а кнопки правки уезжали ниже,
// потому что группа переставала считаться удалением
test('удаление одной пустой строки даёт призрак пустой строки', () => {
    const groups = groupHunks([
        {
            id: 'del-empty',
            type: 'deleteLinesFromSegment',
            segmentId: 7,
            startLine: 4,
            endLine: 4,
            text: '',
        },
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].deletedLines).toEqual(['']);
    expect(groups[0].anchorLine).toBe(4);
});

// Кнопки «Принять» и «Отклонить» у удаления стоят на строке-якоре, то есть на
// месте удалённой строки, а не на следующей
test('кнопки удалённой пустой строки стоят на её месте', () => {
    const groups = groupHunks([
        {
            id: 'del-empty',
            type: 'deleteLinesFromFile',
            fileName: 'notes.tex',
            startLine: 3,
            endLine: 3,
            text: '',
        },
    ]);

    expect(resolveControlsLine(groups[0], 10)).toBe(3);
    // addedLineRange пуст: это чистое удаление, и редактор ставит кнопки
    // в начало строки-якоря, как у удаления непустых строк
    expect(groups[0].addedLineRange).toBeNull();
});

test('удаление пустой строки ведёт себя как удаление непустой', () => {
    const empty = groupHunks([
        {
            id: 'e',
            type: 'deleteLinesFromFile',
            fileName: 'a.tex',
            startLine: 2,
            endLine: 2,
            text: '',
        },
    ])[0];
    const filled = groupHunks([
        {
            id: 'f',
            type: 'deleteLinesFromFile',
            fileName: 'a.tex',
            startLine: 2,
            endLine: 2,
            text: 'текст',
        },
    ])[0];

    expect(empty.deletedLines).toHaveLength(filled.deletedLines.length);
    expect(empty.anchorLine).toBe(filled.anchorLine);
    expect(empty.controlsAfterLine).toBe(filled.controlsAfterLine);
});

// Несколько пустых строк подряд приходят как "\n" и работали раньше:
// проверяем, что их разбор не изменился
test('удаление двух пустых строк по-прежнему даёт две строки', () => {
    const groups = groupHunks([
        {
            id: 'del-two',
            type: 'deleteLinesFromFile',
            fileName: 'b.tex',
            startLine: 5,
            endLine: 6,
            text: '\n',
        },
    ]);

    expect(groups[0].deletedLines).toEqual(['', '']);
});

// Ханк без текста вообще это не пустая строка, а отсутствие данных
test('удаление без текста призраков не даёт', () => {
    const groups = groupHunks([
        {
            id: 'del-none',
            type: 'deleteLinesFromFile',
            fileName: 'c.tex',
            startLine: 1,
            endLine: 1,
        },
    ]);

    expect(groups[0].deletedLines).toEqual([]);
});

test('expandGroupsForDisplay splits delete and add on different lines', () => {
    const hunks: Hunk[] = [
        {
            id: 'delete-1',
            type: 'deleteLinesFromSegment',
            segmentId: 3,
            startLine: 2,
            endLine: 2,
            text: 'Небольшой текст нового сегмента.',
        },
        {
            id: 'add-1',
            type: 'addLinesToSegment',
            segmentId: 3,
            startLine: 1,
            endLine: 1,
            text: 'Замена',
        },
    ];
    const groups = expandGroupsForDisplay(groupHunks(hunks));
    expect(groups).toHaveLength(2);
    expect(groups[0].deletedLines).toEqual([
        'Небольшой текст нового сегмента.',
    ]);
    expect(groups[1].addedLineRange).toEqual({ startLine: 1, endLine: 1 });
    expect(resolveControlsLine(groups[0], 1)).toBe(1);
    expect(resolveControlsLine(groups[1], 1)).toBe(1);
});

test('hunksForSegment and hunksForFile filter by target', () => {
    const hunks: Hunk[] = [
        {
            id: '1',
            type: 'addLinesToSegment',
            segmentId: 1,
            startLine: 1,
            endLine: 1,
        },
        {
            id: '2',
            type: 'addLinesToFile',
            fileName: 'main.tex',
            startLine: 1,
            endLine: 1,
        },
    ];
    expect(hunksForSegment(hunks, 1)).toHaveLength(1);
    expect(hunksForFile(hunks, 'main.tex')).toHaveLength(1);
});

test('groupHunks merges addFile with addLinesToFile', () => {
    const hunks: Hunk[] = [
        {
            id: 'add-lines',
            type: 'addLinesToFile',
            fileName: 'data.csv',
            startLine: 1,
            endLine: 2,
            text: 'a,b\n1,2',
        },
        { id: 'add-file', type: 'addFile', fileName: 'data.csv' },
    ];
    const groups = groupHunks(hunks);
    expect(groups).toHaveLength(1);
    expect(groups[0].hunks.map((h) => h.id).sort()).toEqual(
        ['add-file', 'add-lines'].sort()
    );
    expect(groups[0].isNewFile).toBe(true);
});

test.each([
    {
        name: 'one line',
        hunk: { text: 'one', startLine: 1, endLine: 1 },
        lines: ['one'],
    },
    {
        name: 'server text has no trailing line break',
        hunk: { text: '7\n9', startLine: 6, endLine: 7 },
        lines: ['7', '9'],
    },
    {
        name: 'trailing line break counted by the range adds no line',
        hunk: { text: 'one\ntwo\n', startLine: 1, endLine: 2 },
        lines: ['one', 'two'],
    },
    {
        name: 'trailing line break inside the range is a blank line',
        hunk: { text: 'new para\n', startLine: 2, endLine: 3 },
        lines: ['new para', ''],
    },
    {
        name: 'CRLF is read as a line break',
        hunk: { text: 'one\r\ntwo\r\n', startLine: 1, endLine: 2 },
        lines: ['one', 'two'],
    },
    {
        name: 'blank line before the trailing break stays',
        hunk: { text: 'one\n\n', startLine: 1, endLine: 2 },
        lines: ['one', ''],
    },
    {
        name: 'trailing line break without a range is a blank line',
        hunk: { text: 'one\n' },
        lines: ['one', ''],
    },
    {
        name: 'empty text is one blank line',
        hunk: { text: '', startLine: 1, endLine: 1 },
        lines: [''],
    },
])('hunkTextLines: $name', ({ hunk, lines }) => {
    expect(hunkTextLines(hunk)).toEqual(lines);
});

test('blank line added by the agent at the end of its text is highlighted', () => {
    const [group] = groupHunks([
        {
            id: 'add',
            type: 'addLinesToSegment',
            segmentId: 1,
            startLine: 2,
            endLine: 3,
            text: 'new para\n',
        },
    ]);

    // в документе 'intro', 'new para', '', 'omega': зелёные строки 2 и 3, кнопки после пустой
    expect(resolveControlsLine(group, 4)).toBe(3);
});

test('deleted blank line at the end of the text stays in the deleted block', () => {
    const [group] = groupHunks([
        {
            id: 'delete',
            type: 'deleteLinesFromFile',
            fileName: 'notes.txt',
            startLine: 2,
            endLine: 3,
            text: 'old\n',
        },
    ]);

    expect(group.deletedLines).toEqual(['old', '']);
});

test('added text whose range counts the trailing line break highlights only its own lines', () => {
    const [group] = groupHunks([
        {
            id: 'add',
            type: 'addLinesToFile',
            fileName: 'notes.txt',
            startLine: 3,
            endLine: 4,
            text: 'NEW 1\nNEW 2\n',
        },
    ]);

    expect(resolveControlsLine(group, 10)).toBe(4);
});

test('deleted text with CRLF and a trailing line break counted by the range shows only its own lines', () => {
    const [group] = groupHunks([
        {
            id: 'delete',
            type: 'deleteLinesFromFile',
            fileName: 'notes.txt',
            startLine: 3,
            endLine: 4,
            text: 'old 1\r\nold 2\r\n',
        },
    ]);

    expect(group.deletedLines).toEqual(['old 1', 'old 2']);
});

test('mapBaseLineToDisplayLine does not count a trailing line break counted by the range as a line', () => {
    const hunks: Hunk[] = [
        {
            id: 'add-before',
            type: 'addLinesToFile',
            fileName: 'notes.txt',
            startLine: 2,
            endLine: 3,
            text: 'new 1\nnew 2\n',
        },
    ];

    expect(mapBaseLineToDisplayLine(hunks, 5)).toBe(7);
});

test('mapBaseLineToDisplayLine accumulates earlier hunk line deltas', () => {
    const hunks: Hunk[] = [
        {
            id: 'add-before',
            type: 'addLinesToFile',
            fileName: 'notes.txt',
            startLine: 2,
            endLine: 3,
            text: 'new 1\nnew 2',
        },
        {
            id: 'delete-before',
            type: 'deleteLinesFromFile',
            fileName: 'notes.txt',
            startLine: 5,
            endLine: 6,
            text: 'old 5\nold 6',
        },
        {
            id: 'add-current',
            type: 'addLinesToFile',
            fileName: 'notes.txt',
            startLine: 10,
            endLine: 10,
            text: 'new 10',
        },
    ];

    expect(mapBaseLineToDisplayLine(hunks, 2)).toBe(2);
    expect(mapBaseLineToDisplayLine(hunks, 5)).toBe(7);
    expect(mapBaseLineToDisplayLine(hunks, 10)).toBe(10);
});

test('resolveControlsLine uses mapped display line and added text length', () => {
    const earlierAdd: Hunk = {
        id: 'earlier',
        type: 'addLinesToSegment',
        segmentId: 1,
        startLine: 2,
        endLine: 3,
        text: 'first\nsecond',
    };
    const currentAdd: Hunk = {
        id: 'current',
        type: 'addLinesToSegment',
        segmentId: 1,
        startLine: 5,
        endLine: 99,
        text: 'current',
    };
    const group = groupHunks([currentAdd])[0];

    expect(resolveControlsLine(group, 20, [earlierAdd, currentAdd])).toBe(5);
});

test('overlayDeleteHunksOnNewContent inserts at original startLine without shifting later hunks', () => {
    const hunks: Hunk[] = [
        {
            id: 'ae1e950e-9359-4028-adae-77515447d458',
            type: 'deleteLinesFromSegment',
            segmentId: 1,
            startLine: 4,
            endLine: 4,
            text: '4',
        },
        {
            id: 'b4b478e1-7694-4443-a684-a5e26eaa1218',
            type: 'deleteLinesFromSegment',
            segmentId: 1,
            startLine: 6,
            endLine: 7,
            text: '7\n9',
        },
        {
            id: 'a6c2a856-6c9b-4957-8d24-eeefaee03250',
            type: 'deleteLinesFromSegment',
            segmentId: 1,
            startLine: 12,
            endLine: 12,
            text: '15',
        },
    ];
    const newContent = [
        '1',
        '2',
        '3',
        '5',
        '6',
        '10',
        '11',
        '12',
        '13',
        '14',
        '16',
        '17',
    ].join('\n');

    const overlayed = overlayDeleteHunksOnNewContent(newContent, hunks);
    expect(overlayed.split('\n')).toEqual([
        '1',
        '2',
        '3',
        '4',
        '5',
        '6',
        '7',
        '9',
        '10',
        '11',
        '12',
        '13',
        '14',
        '16',
        '15',
        '17',
    ]);
    expect(stripDeleteHunksFromContent(overlayed, hunks)).toBe(newContent);
});

test('overlayDeleteHunksOnNewContent appends a trailing deleted line', () => {
    const hunks: Hunk[] = [
        {
            id: 'delete-last',
            type: 'deleteLinesFromFile',
            fileName: 'notes.txt',
            startLine: 5,
            endLine: 5,
            text: '5',
        },
    ];
    const newContent = ['1', '2', '3', '4'].join('\n');

    expect(
        overlayDeleteHunksOnNewContent(newContent, hunks).split('\n')
    ).toEqual(['1', '2', '3', '4', '5']);
    expect(deletedLinesAnchorAtEnd(5, 4)).toBe(true);
    expect(deletedLinesAnchorAtEnd(4, 4)).toBe(false);
});

test('overlay of deleted text with a trailing line break agrees with its line map', () => {
    const hunks: Hunk[] = [
        {
            id: 'delete',
            type: 'deleteLinesFromFile',
            fileName: 'notes.txt',
            startLine: 2,
            endLine: 2,
            text: 'x\n',
        },
    ];
    const newContent = ['a', 'b', 'c'].join('\n');

    const overlayed = overlayDeleteHunksOnNewContent(newContent, hunks);
    expect(overlayed.split('\n')).toEqual(['a', 'x', 'b', 'c']);
    const line = mapBaseLineToOverlayLine(hunks, 2, 'add');
    expect(overlayed.split('\n')[line - 1]).toBe('b');
    expect(stripDeleteHunksFromContent(overlayed, hunks)).toBe(newContent);
});

type ReplaceType = 'replaceTextInSegment' | 'replaceTextInFile';

/** hunk замены в том виде, как его шлёт сервер: у чужой цели явный null */
function replaceHunk(
    type: ReplaceType,
    startLine: number,
    endLine: number,
    text: string,
    id = 'replace'
): Hunk {
    const place =
        type === 'replaceTextInSegment'
            ? { segmentId: 1, fileName: null }
            : { segmentId: null, fileName: 'notes.txt' };
    return { id, type, startLine, endLine, text, ...place } as unknown as Hunk;
}

// формы с препрода 28.09 (бэкенд 4.10.1.886): диапазон это новые строки, text это заменённые старые
test.each([
    {
        name: 'one line for one in a segment',
        hunk: replaceHunk('replaceTextInSegment', 3, 3, 'Alpha line one.'),
        deletedLines: ['Alpha line one.'],
    },
    {
        name: 'two lines for three in a segment',
        hunk: replaceHunk(
            'replaceTextInSegment',
            5,
            7,
            'Second paragraph line.\nThird paragraph line.'
        ),
        deletedLines: ['Second paragraph line.', 'Third paragraph line.'],
    },
    {
        name: 'empty text is one blank line',
        hunk: replaceHunk('replaceTextInSegment', 4, 4, ''),
        deletedLines: [''],
    },
    {
        name: 'blank line after the last line break is an old line too',
        hunk: replaceHunk(
            'replaceTextInFile',
            7,
            10,
            'line e\nkeep 3\nline f\nkeep 4\n'
        ),
        deletedLines: ['line e', 'keep 3', 'line f', 'keep 4', ''],
    },
    {
        name: 'two lines for one in a file',
        hunk: replaceHunk('replaceTextInFile', 6, 6, 'old one\nold two'),
        deletedLines: ['old one', 'old two'],
    },
    {
        name: 'CRLF is read as a line break',
        hunk: replaceHunk('replaceTextInFile', 4, 5, 'line c\r\n\r\nline d'),
        deletedLines: ['line c', '', 'line d'],
    },
    {
        name: 'CRLF at the end keeps its blank old line',
        hunk: replaceHunk('replaceTextInFile', 3, 3, 'old\r\n'),
        deletedLines: ['old', ''],
    },
])('replace hunk: $name', ({ hunk, deletedLines }) => {
    const groups = expandGroupsForDisplay(groupHunks([hunk]));

    expect(groups).toHaveLength(1);
    const [group] = groups;
    expect(group.hunks).toEqual([hunk]);
    expect(group.deletedLines).toEqual(deletedLines);
    // старые строки стоят над первой новой, кнопки после последней новой
    expect(group.anchorLine).toBe(hunk.startLine);
    expect(group.addedLineRange).toEqual({
        startLine: hunk.startLine,
        endLine: hunk.endLine,
    });
    expect(group.controlsAfterLine).toBe(hunk.endLine);
    expect(resolveControlsLine(group, 20)).toBe(hunk.endLine);
    expect(group.isCreation).toBe(false);
});

test('replace hunks of one file merged by the server stay one group each', () => {
    // сервер слил удаление, вставку и замену в одну замену 7..10, а соседние замены остаются отдельными группами
    const hunks = [
        replaceHunk('replaceTextInFile', 2, 2, 'line b', 'da6d05be'),
        replaceHunk('replaceTextInFile', 4, 5, 'line c\n\nline d', '7257addd'),
        replaceHunk(
            'replaceTextInFile',
            7,
            10,
            'line e\nkeep 3\nline f\nkeep 4\n',
            '600cf653'
        ),
    ];

    const groups = expandGroupsForDisplay(groupHunks(hunks));

    expect(groups.map((group) => group.hunks.map((hunk) => hunk.id))).toEqual([
        ['da6d05be'],
        ['7257addd'],
        ['600cf653'],
    ]);
    expect(groups.map((group) => group.addedLineRange)).toEqual([
        { startLine: 2, endLine: 2 },
        { startLine: 4, endLine: 5 },
        { startLine: 7, endLine: 10 },
    ]);
});

test('replace next to a delete and an add on the same line pairs with neither', () => {
    // замена первой: как зерно группы она не должна забрать удаление
    const hunks: Hunk[] = [
        replaceHunk('replaceTextInFile', 4, 4, 'old', 'replace'),
        {
            id: 'delete',
            type: 'deleteLinesFromFile',
            fileName: 'notes.txt',
            startLine: 4,
            endLine: 4,
            text: 'gone',
        },
        {
            id: 'add',
            type: 'addLinesToFile',
            fileName: 'notes.txt',
            startLine: 4,
            endLine: 4,
            text: 'new',
        },
    ];

    const groups = expandGroupsForDisplay(groupHunks(hunks));

    expect(
        groups.map((group) => group.hunks.map((hunk) => hunk.id).sort()).sort()
    ).toEqual([['add', 'delete'], ['replace']]);
});

test('replace inside a new file stays in the group of the new file', () => {
    const replace = replaceHunk('replaceTextInFile', 1, 2, '');
    const hunks: Hunk[] = [
        replace,
        { id: 'new-file', type: 'addFile', fileName: 'notes.txt' },
    ];

    const groups = expandGroupsForDisplay(groupHunks(hunks));

    expect(groups).toHaveLength(1);
    expect(groups[0].hunks.map((hunk) => hunk.id).sort()).toEqual(
        ['new-file', 'replace'].sort()
    );
    expect(groups[0].isNewFile).toBe(true);
    // файла до агента не было, старым строкам в нём взяться неоткуда
    expect(groups[0].deletedLines).toEqual([]);
    expect(getFileHunkEntries(hunks)).toEqual([
        {
            fileName: 'notes.txt',
            state: 'added',
            hunkIds: groups[0].hunks.map((hunk) => hunk.id),
        },
    ]);
});

test('replace inside a new segment stays in the group of the new segment', () => {
    const replace = replaceHunk('replaceTextInSegment', 1, 3, '');
    const hunks: Hunk[] = [
        replace,
        { id: 'new-segment', type: 'addSegment', segmentId: 1 },
    ];

    const groups = expandGroupsForDisplay(groupHunks(hunks));

    expect(groups).toHaveLength(1);
    expect(groups[0].hunks.map((hunk) => hunk.id).sort()).toEqual(
        ['new-segment', 'replace'].sort()
    );
    expect(groups[0].isNewSegment).toBe(true);
    expect(groups[0].deletedLines).toEqual([]);
});

test('replace in another file does not join a new file', () => {
    const hunks: Hunk[] = [
        { id: 'new-file', type: 'addFile', fileName: 'other.txt' },
        replaceHunk('replaceTextInFile', 2, 2, 'line b'),
    ];

    const groups = groupHunks(hunks);

    expect(groups.map((group) => group.hunks.map((hunk) => hunk.id))).toEqual([
        ['new-file'],
        ['replace'],
    ]);
});

test('replace in another segment does not join a new segment', () => {
    const hunks: Hunk[] = [
        { id: 'new-segment', type: 'addSegment', segmentId: 2 },
        replaceHunk('replaceTextInSegment', 3, 3, 'Alpha line one.'),
    ];

    const groups = groupHunks(hunks);

    expect(groups.map((group) => group.hunks.map((hunk) => hunk.id))).toEqual([
        ['new-segment'],
        ['replace'],
    ]);
});

test('file with only replaced lines is modified in the tree, not deleted', () => {
    const entries = getFileHunkEntries([
        replaceHunk('replaceTextInFile', 2, 2, 'line b', 'one'),
        {
            ...replaceHunk('replaceTextInFile', 6, 6, 'old one\nold two'),
            id: 'two',
            fileName: 'other.txt',
        },
    ]);

    expect(entries).toEqual([
        { fileName: 'notes.txt', state: 'modified', hunkIds: ['one'] },
        { fileName: 'other.txt', state: 'modified', hunkIds: ['two'] },
    ]);
});

// text замены это старые строки: выдать его за содержимое файла значило бы показать текст до правки
test('replaced text is not taken for the content of a file', () => {
    expect(
        getFileContentFromHunks(
            [replaceHunk('replaceTextInFile', 2, 2, 'line b')],
            'notes.txt'
        )
    ).toBeNull();
});

// Дерево файлов берёт из записи все id сразу: пока запись строилась на группу,
// кнопка «Принять» в дереве принимала только первую правку файла
test('у файла с несколькими правками одна запись со всеми id', () => {
    const hunks: Hunk[] = [
        {
            id: 'add-top',
            type: 'addLinesToFile',
            fileName: 'report.tex',
            startLine: 2,
            endLine: 2,
        },
        {
            id: 'add-bottom',
            type: 'addLinesToFile',
            fileName: 'report.tex',
            startLine: 40,
            endLine: 41,
        },
        {
            id: 'delete-middle',
            type: 'deleteLinesFromFile',
            fileName: 'report.tex',
            startLine: 20,
            endLine: 20,
            text: 'устаревшая строка',
        },
    ];

    const entries = getFileHunkEntries(hunks);

    expect(entries).toHaveLength(1);
    expect(entries[0].fileName).toBe('report.tex');
    expect([...entries[0].hunkIds].sort()).toEqual([
        'add-bottom',
        'add-top',
        'delete-middle',
    ]);
});

// Файл приходит и с ведущим слэшем, и без него: это один и тот же файл
test('записи одного файла склеиваются независимо от ведущего слэша', () => {
    const entries = getFileHunkEntries([
        {
            id: 'a',
            type: 'addLinesToFile',
            fileName: 'chapters/intro.tex',
            startLine: 1,
            endLine: 1,
        },
        {
            id: 'b',
            type: 'addLinesToFile',
            fileName: '/chapters/intro.tex',
            startLine: 10,
            endLine: 10,
        },
    ]);

    expect(entries).toHaveLength(1);
    expect([...entries[0].hunkIds].sort()).toEqual(['a', 'b']);
});

// Значок состояния описывает файл целиком, а не первую его правку.
// Порядок правок перебирается оба: флаг добавления должен копиться по всем
// группам, иначе последняя группа затрёт его и файл станет «удаляемым»
test.each([
    ['удаление раньше добавления', 'del', 1, 'add', 30],
    ['добавление раньше удаления', 'add', 1, 'del', 30],
])(
    'файл с добавлением и удалением показан как изменённый: %s',
    (_case, firstKind, firstLine, secondKind, secondLine) => {
        const hunkOf = (kind: string, line: number): Hunk =>
            kind === 'del'
                ? {
                      id: `del-${line}`,
                      type: 'deleteLinesFromFile',
                      fileName: 'mixed.tex',
                      startLine: line,
                      endLine: line,
                      text: 'было',
                  }
                : {
                      id: `add-${line}`,
                      type: 'addLinesToFile',
                      fileName: 'mixed.tex',
                      startLine: line,
                      endLine: line,
                  };

        const entries = getFileHunkEntries([
            hunkOf(firstKind as string, firstLine as number),
            hunkOf(secondKind as string, secondLine as number),
        ]);

        expect(entries).toHaveLength(1);
        expect(entries[0].state).toBe('modified');
    }
);

// Новый файл с дописанными строками остаётся добавленным: на этом держится
// список фантомных файлов, которых ещё нет в проекте
test('новый файл с дополнительной правкой остаётся добавленным', () => {
    const entries = getFileHunkEntries([
        { id: 'create', type: 'addFile', fileName: 'fresh.tex' },
        {
            id: 'more',
            type: 'addLinesToFile',
            fileName: 'fresh.tex',
            startLine: 5,
            endLine: 5,
        },
    ]);

    expect(entries).toHaveLength(1);
    expect(entries[0].state).toBe('added');
});

// Создание файла и удаление строк в отдельные группы не сливаются: признак
// создания обязан пережить следующую группу, иначе файл перестанет быть новым
test('новый файл с удалением строк остаётся добавленным', () => {
    const entries = getFileHunkEntries([
        { id: 'create', type: 'addFile', fileName: 'fresh.tex' },
        {
            id: 'cut',
            type: 'deleteLinesFromFile',
            fileName: 'fresh.tex',
            startLine: 3,
            endLine: 3,
            text: 'лишняя строка',
        },
    ]);

    expect(entries).toHaveLength(1);
    expect(entries[0].state).toBe('added');
});

// Удаление в двух разных местах файла: добавлений нет, значит файл удаляемый
test('файл только с удалениями в разных местах показан как удаляемый', () => {
    const entries = getFileHunkEntries([
        {
            id: 'd1',
            type: 'deleteLinesFromFile',
            fileName: 'drop.tex',
            startLine: 1,
            endLine: 1,
            text: 'первая',
        },
        {
            id: 'd2',
            type: 'deleteLinesFromFile',
            fileName: 'drop.tex',
            startLine: 9,
            endLine: 9,
            text: 'вторая',
        },
    ]);

    expect(entries).toHaveLength(1);
    expect(entries[0].state).toBe('deleted');
});

// GH-150: удаление сегмента и файла целиком

const DELETED_SECOND: Hunk = {
    id: 'del-2',
    type: 'deleteSegment',
    segmentId: 2,
    text: 'второй сегмент',
};

test('deleted segment is its own group and stays out of the neighbour on its place', () => {
    const lineAdd: Hunk = {
        id: 'add-2',
        type: 'addLinesToSegment',
        segmentId: 2,
        startLine: 1,
        endLine: 1,
        text: null,
    };
    const groups = groupHunks([DELETED_SECOND, lineAdd]);

    expect(groups).toHaveLength(2);
    const deleted = groups.find((group) => group.isDeletedSegment);
    expect(deleted?.hunks.map((h) => h.id)).toEqual(['del-2']);
    expect(deleted?.deletedLines).toEqual([]);
    // сосед, вставший на место удалённого, получает только свою правку
    expect(
        filterHunkGroupsForSegment(expandGroupsForDisplay(groups), 2).map(
            (group) => group.hunks.map((h) => h.id)
        )
    ).toEqual([['add-2']]);
});

test('typing in the neighbour does not accept a deleted segment on its place', () => {
    expect(hunksForSegment([DELETED_SECOND], 2)).toEqual([]);
    expect(hasHunksForSegment([DELETED_SECOND], 2)).toBe(false);
});

test('deleted file shows as removed and stays listed as a phantom', () => {
    const deleted: Hunk = {
        id: 'del-file',
        type: 'deleteFile',
        fileName: 'old.tex',
        text: 'содержимое',
    };

    expect(getFileHunkEntries([deleted])).toEqual([
        { fileName: 'old.tex', state: 'removed', hunkIds: ['del-file'] },
    ]);
    // в списке файлов проекта его уже нет, строку в дереве даёт только hunk
    expect(getPhantomFileNamesFromHunks([deleted], ['main.tex'])).toEqual([
        'old.tex',
    ]);
    expect(filterHunkGroupsForFile(groupHunks([deleted]), 'old.tex')).toEqual(
        []
    );
    expect(hunksForFile([deleted], 'old.tex')).toEqual([]);
    expect(hasHunksForFile([deleted], 'old.tex')).toBe(false);
});

test('a file deleted and created again under the same name stays openable', () => {
    const hunks: Hunk[] = [
        { id: 'del', type: 'deleteFile', fileName: 'x.tex', text: 'старое' },
        { id: 'add', type: 'addFile', fileName: 'x.tex' },
    ];

    expect(getFileHunkEntries(hunks)).toEqual([
        { fileName: 'x.tex', state: 'added', hunkIds: ['add', 'del'] },
    ]);
});

test('deleted segments are placed before the segment on their place or after the last one', () => {
    const third: Hunk = { ...DELETED_SECOND, id: 'del-3', text: 'третий' };
    const tail: Hunk = {
        id: 'del-tail',
        type: 'deleteSegment',
        segmentId: 9,
        text: 'последний',
    };
    const notDeletion: Hunk = {
        id: 'add',
        type: 'addSegment',
        segmentId: 1,
    };

    const placed = deletedSegmentsByPosition(
        [DELETED_SECOND, notDeletion, third, tail],
        3
    );

    // два удаления на одном месте идут в порядке списка
    expect(placed.get(1)?.map((h) => h.id)).toEqual(['del-2', 'del-3']);
    // место за концом программы значит «после последнего сегмента»
    expect(placed.get(3)?.map((h) => h.id)).toEqual(['del-tail']);
    expect([...placed.keys()].sort()).toEqual([1, 3]);
});

// GH-179: агент вернул прежний текст поверх непринятой правки
describe('noOpHunkIds', () => {
    const segmentLines =
        (
            bySegment: Record<number, string>,
            byFile: Record<string, string> = {}
        ) =>
        (target: HunkGroupTarget): string[] | null => {
            const text =
                target.kind === 'segment'
                    ? bySegment[target.segmentId]
                    : byFile[target.fileName];
            return text == null ? null : text.split('\n');
        };

    test('a replace whose old lines are the current ones changes nothing', () => {
        const hunks: Hunk[] = [
            {
                id: 'same',
                type: 'replaceTextInSegment',
                segmentId: 2,
                startLine: 3,
                endLine: 3,
                text: '{\\large МФТИ}',
            },
            {
                id: 'real',
                type: 'replaceTextInSegment',
                segmentId: 2,
                startLine: 1,
                endLine: 1,
                text: 'old title',
            },
        ];
        const lines = segmentLines({
            2: 'new title\n\\begin{center}\n{\\large МФТИ}',
        });
        expect(noOpHunkIds(hunks, lines)).toEqual(['same']);
    });

    test('an empty string is one empty line, as on the screen', () => {
        const hunk: Hunk = {
            id: 'blank',
            type: 'replaceTextInFile',
            fileName: 'a.tex',
            startLine: 2,
            endLine: 2,
            text: '',
        };
        expect(
            noOpHunkIds([hunk], segmentLines({}, { 'a.tex': 'x\n\ny' }))
        ).toEqual(['blank']);
        expect(
            noOpHunkIds([hunk], segmentLines({}, { 'a.tex': 'x\nz\ny' }))
        ).toEqual([]);
    });

    test('a delete and an add of the same lines on one place change nothing', () => {
        const pair: Hunk[] = [
            {
                id: 'del',
                type: 'deleteLinesFromSegment',
                segmentId: 1,
                startLine: 2,
                endLine: 3,
                text: 'b\nc',
            },
            {
                id: 'add',
                type: 'addLinesToSegment',
                segmentId: 1,
                startLine: 2,
                endLine: 3,
            },
        ];
        expect(noOpHunkIds(pair, segmentLines({ 1: 'a\nb\nc\nd' }))).toEqual([
            'del',
            'add',
        ]);
        expect(noOpHunkIds(pair, segmentLines({ 1: 'a\nb\nX\nd' }))).toEqual(
            []
        );
    });

    test('new targets, whole deletions and unknown text are left alone', () => {
        const hunks: Hunk[] = [
            { id: 'new', type: 'addSegment', segmentId: 4 },
            {
                id: 'inside-new',
                type: 'replaceTextInSegment',
                segmentId: 4,
                startLine: 1,
                endLine: 1,
                text: 'a',
            },
            // удалённый сегмент делит segmentId с соседом, вставшим на его место
            {
                id: 'gone',
                type: 'deleteSegment',
                segmentId: 1,
                text: 'a',
            },
            {
                id: 'unknown',
                type: 'replaceTextInFile',
                fileName: 'b.txt',
                startLine: 1,
                endLine: 1,
                text: 'a',
            },
        ];
        expect(noOpHunkIds(hunks, segmentLines({ 1: 'a', 4: 'a' }))).toEqual(
            []
        );
    });
});

describe('trimUnchangedLines', () => {
    const replaceGroup = (text: string, startLine: number, endLine: number) =>
        groupHunks([
            {
                id: 'r',
                type: 'replaceTextInSegment',
                segmentId: 1,
                startLine,
                endLine,
                text,
            },
        ])[0];
    const docOf = (text: string) => {
        const lines = text.split('\n');
        return (line: number) => lines[line - 1] ?? null;
    };

    test('lines equal on both sides are not shown as changed', () => {
        const group = replaceGroup('keep\nold\ntail', 2, 4);
        const shown = trimUnchangedLines(group, docOf('a\nkeep\nnew\ntail'));
        expect(shown?.deletedLines).toEqual(['old']);
        expect(shown?.addedLineRange).toEqual({ startLine: 3, endLine: 3 });
        expect(shown?.anchorLine).toBe(3);
        // кнопки принимают и откатывают ханк целиком
        expect(shown?.hunks.map((h) => h.id)).toEqual(['r']);
    });

    test('a replace with nothing changed is not drawn at all', () => {
        const group = replaceGroup('same', 1, 1);
        expect(trimUnchangedLines(group, docOf('same'))).toBeNull();
    });

    test('a pure removal inside a replace stays a removal', () => {
        const group = replaceGroup('a\nb\nc', 1, 2);
        const shown = trimUnchangedLines(group, docOf('a\nc'));
        expect(shown?.deletedLines).toEqual(['b']);
        expect(shown?.addedLineRange).toBeNull();
        expect(shown?.anchorLine).toBe(2);
    });

    test('a group without shared edges is returned as is', () => {
        const group = replaceGroup('x', 1, 1);
        expect(trimUnchangedLines(group, docOf('y'))).toBe(group);
    });
});

// GH-188: агент удалил файл, а человек создал новый с тем же именем
describe('staleFileDeletionIds', () => {
    const deleted: Hunk = {
        id: 'del',
        type: 'deleteFile',
        fileName: 'new.txt',
        text: 'old content',
    };

    test('a deletion of a file that exists again has nothing to decide', () => {
        expect([...staleFileDeletionIds([deleted], ['new.txt'])]).toEqual([
            'del',
        ]);
        // путь приходит и с ведущим слэшем
        expect([...staleFileDeletionIds([deleted], ['/new.txt'])]).toEqual([
            'del',
        ]);
    });

    test('a deletion of a file that is gone still waits for a decision', () => {
        expect(staleFileDeletionIds([deleted], ['other.txt']).size).toBe(0);
    });

    test('a deletion with a creation in the same change is the agent replacing the file', () => {
        const created: Hunk = {
            id: 'add',
            type: 'addFile',
            fileName: 'new.txt',
        };
        expect(staleFileDeletionIds([deleted, created], ['new.txt']).size).toBe(
            0
        );
    });
});

// GH-242: смена параметров сегмента
describe('segment parameter hunks', () => {
    const parameterHunk: Hunk = {
        id: 'p',
        type: 'changeSegmentParameters',
        segmentId: 2,
        previousParameters: {
            visible: null,
            hideAssignmentWithValues: false,
            hideGeneralFormula: false,
            hideInflAssignmentWithValues: false,
        },
    };
    const lineHunk: Hunk = {
        id: 'l',
        type: 'addLinesToSegment',
        segmentId: 2,
        startLine: 1,
        endLine: 1,
        text: 'b = a ^ 2',
    };

    test('get their own group and stay out of the segment editor', () => {
        const groups = groupHunks([lineHunk, parameterHunk]);

        expect(groups).toHaveLength(2);
        const parameterGroup = groups.find((g) => g.isParameterChange);
        expect(parameterGroup?.hunks.map((h) => h.id)).toEqual(['p']);
        // без исключения редактор нарисовал бы кнопки правки у первой строки сегмента
        expect(
            filterHunkGroupsForSegment(expandGroupsForDisplay(groups), 2).map(
                (g) => g.hunks.map((h) => h.id)
            )
        ).toEqual([['l']]);
    });

    test('list only the parameters the agent changed, with the value now in the segment', () => {
        expect(
            parameterChanges(parameterHunk.previousParameters, {
                visible: true,
                hideAssignmentWithValues: true,
                hideGeneralFormula: true,
                // прежнее значение совпало с текущим: менять тут нечего
                hideInflAssignmentWithValues: false,
            })
        ).toEqual([
            { name: 'hideAssignmentWithValues', from: false, to: true },
            { name: 'hideGeneralFormula', from: false, to: true },
        ]);
        expect(parameterChanges(null, { visible: true })).toEqual([]);
    });

    test('change nothing when every previous value is back in the segment', () => {
        const parametersOf = (segmentId: number) =>
            segmentId === 2
                ? { visible: true, hideGeneralFormula: false }
                : undefined;
        const elsewhere: Hunk = { ...parameterHunk, id: 'q', segmentId: 5 };

        expect(
            noOpParameterHunkIds(
                [lineHunk, parameterHunk, elsewhere],
                parametersOf
            )
        ).toEqual(['p']);
        expect(
            noOpParameterHunkIds([parameterHunk], () => ({
                hideAssignmentWithValues: true,
            }))
        ).toEqual([]);
    });

    test('are left out of the line check and of typing in the segment', () => {
        expect(noOpHunkIds([parameterHunk], () => ['b = a ^ 2'])).toEqual([]);
        expect(
            textHunksForSegment([lineHunk, parameterHunk], 2).map((h) => h.id)
        ).toEqual(['l']);
        expect(
            hunksForSegment([lineHunk, parameterHunk], 2).map((h) => h.id)
        ).toEqual(['l', 'p']);
    });

    test('are reverted before the other hunks of the group', () => {
        expect(revertOrder(['a', 'l', 'p'], [lineHunk, parameterHunk])).toEqual(
            ['p', 'a', 'l']
        );
    });
});

// GH-284: смена параметров проекта, прежние значения в ханке, новые в проекте
describe('project parameter hunks', () => {
    const current = {
        projectType: 'latex',
        entryPoint: 'program.json',
        roundStrategy: 'twoDigits',
        latexCompiler: 'xelatex',
    } as const;
    const projectHunk = (previousParameters: Hunk['previousParameters']) =>
        ({
            id: 'p',
            type: 'changeProjectParameters',
            previousParameters,
        }) as Hunk;

    test('lists changed parameters in the menu order, skipping untouched ones', () => {
        expect(
            projectParameterChanges(
                {
                    visible: null,
                    latexCompiler: 'pdflatex',
                    roundStrategy: 'threeDigits',
                    projectType: null,
                },
                current
            )
        ).toEqual([
            { name: 'roundStrategy', from: 'threeDigits', to: 'twoDigits' },
            { name: 'latexCompiler', from: 'pdflatex', to: 'xelatex' },
        ]);
        expect(projectParameterChanges(null, current)).toEqual([]);
    });

    // GH-401: null и program.json это одно и то же, а / в начале пути не считается
    test('entry point is compared as a path or as program.json', () => {
        expect(
            projectParameterChanges({ entryPoint: '/a.tex' }, current)
        ).toEqual([{ name: 'entryPoint', from: 'a.tex', to: 'program.json' }]);
        expect(
            projectParameterChanges({ entryPoint: 'program.json' }, current)
        ).toEqual([]);
        expect(
            projectParameterChanges(
                { entryPoint: '/a.tex' },
                { ...current, entryPoint: 'a.tex' }
            )
        ).toEqual([]);
        expect(projectParameterChanges({ entryPoint: null }, current)).toEqual(
            []
        );
    });

    test('a hunk whose old values match the project changes nothing', () => {
        expect(
            noOpProjectParameterHunkIds(
                [
                    projectHunk({ latexCompiler: 'xelatex' }),
                    { ...projectHunk({ projectType: 'markdown' }), id: 'q' },
                    // смена параметров сегмента сюда не относится
                    {
                        id: 's',
                        type: 'changeSegmentParameters',
                        segmentId: 1,
                        previousParameters: { visible: true },
                    },
                ],
                current
            )
        ).toEqual(['p']);
    });
});
