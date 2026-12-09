import type {
    Hunk,
    HunkMark,
    HunkMarks,
    Segment,
} from '../../../model/domain.ts';
import type { RequestResult } from '../../../model/rpi';
import { Events } from '../../../model/service/ObserverService.ts';
import { agentChangeRanges } from '../../../viewModel/utils/agentChangeRanges.ts';
import { agentMarkRects } from '../../../view/pages/project/viewer/result/agentMarkRects.ts';
import {
    mockContext,
    PROJECT_ID,
    PROJECT_TITLE,
    USER_EMAIL,
    USER_ID,
} from '../common.ts';

/** GH-190: правки агента отмечаются поверх PDF, места всех правок отдаёт сервер одним запросом */

const hunk = (fields: Partial<Hunk> & Pick<Hunk, 'id' | 'type'>): Hunk =>
    fields as Hunk;

const segment = (type: Segment['type'], text: string): Segment => ({
    type,
    text,
    parameters: { visible: true },
});

const ok = <T>(body: T): RequestResult<T> => ({
    code: 200,
    body,
    isOk: true,
    isUnauth: false,
    isForbidden: false,
});

const failed = (code: number) =>
    ({
        code,
        body: undefined,
        isOk: false,
        isUnauth: code === 401,
        isForbidden: code === 403,
    }) as unknown as RequestResult<HunkMarks>;

describe('строки правок', () => {
    test('добавленные и заменённые строки сегментов и файлов', () => {
        const ranges = agentChangeRanges(
            [
                hunk({
                    id: 'a',
                    type: 'addLinesToSegment',
                    segmentId: 2,
                    startLine: 3,
                    endLine: 5,
                }),
                hunk({
                    id: 'b',
                    type: 'replaceTextInFile',
                    fileName: 'ch.tex',
                    startLine: 7,
                    endLine: 7,
                }),
                hunk({
                    id: 'c',
                    type: 'deleteLinesFromSegment',
                    segmentId: 1,
                    startLine: 1,
                    endLine: 2,
                }),
                hunk({
                    id: 'd',
                    type: 'changeSegmentParameters',
                    segmentId: 1,
                }),
                hunk({ id: 'e', type: 'deleteFile', fileName: 'old.tex' }),
            ],
            [segment('latex', 'a'), segment('latex', 'b')]
        );

        expect(ranges).toEqual([
            { hunkId: 'a', segmentId: 2, startLine: 3, endLine: 5 },
            { hunkId: 'b', file: 'ch.tex', startLine: 7, endLine: 7 },
        ]);
    });

    test('новый сегмент отмечается целиком, пустой не отмечается', () => {
        const ranges = agentChangeRanges(
            [
                hunk({ id: 'a', type: 'addSegment', segmentId: 1 }),
                hunk({ id: 'b', type: 'addSegment', segmentId: 2 }),
            ],
            [segment('latex', 'один\nдва\nтри'), segment('latex', '  ')]
        );

        expect(ranges).toEqual([
            { hunkId: 'a', segmentId: 1, startLine: 1, endLine: 3 },
        ]);
    });
});

describe('отметки на страницах', () => {
    const page = (height: number, text: [number, number][] = []) => ({
        height,
        text: text.map(([top, bottom]) => ({ top, bottom })),
    });
    const mark = (
        hunkId: string,
        top: [number, number],
        bottom: [number, number]
    ): HunkMark => ({
        hunkId,
        top: { page: top[0], y: top[1] },
        bottom: { page: bottom[0], y: bottom[1] },
    });

    test('правка через границу страниц делится на куски', () => {
        expect(
            agentMarkRects(
                [mark('a', [1, 700], [2, 120])],
                [page(842), page(842)]
            )
        ).toEqual([
            { hunkId: 'a', pageIndex: 0, top: 700, bottom: 842 },
            { hunkId: 'a', pageIndex: 1, top: 0, bottom: 120 },
        ]);
    });

    test('край за пределами страницы прижимается к последнему тексту', () => {
        const pages = [
            page(842, [
                [90, 106],
                [300, 316],
                [400, 416],
            ]),
        ];

        expect(agentMarkRects([mark('a', [1, 290], [1, 867])], pages)).toEqual([
            { hunkId: 'a', pageIndex: 0, top: 290, bottom: 416 },
        ]);
    });

    test('соседние правки сливаются, а правка без текста на странице пропадает', () => {
        // слитая отметка открывает верхнюю правку, в каком бы порядке они ни пришли
        expect(
            agentMarkRects(
                [
                    mark('b', [1, 151], [1, 200]),
                    mark('a', [1, 100], [1, 150]),
                    mark('c', [1, 851], [1, 867]),
                ],
                [page(842)]
            )
        ).toEqual([{ hunkId: 'a', pageIndex: 0, top: 100, bottom: 200 }]);
    });
});

describe('сервис отметок', () => {
    const PDF = 'https://files.test/1.pdf';
    const MARKS: HunkMarks = {
        pdfUri: PDF,
        marks: [
            {
                hunkId: 'a',
                top: { page: 1, y: 88 },
                bottom: { page: 1, y: 119 },
            },
            {
                hunkId: 'b',
                top: { page: 1, y: 388 },
                bottom: { page: 1, y: 404 },
            },
        ],
    };

    function setup(
        respond: () => RequestResult<HunkMarks> = () => ok(MARKS),
        marksShown = true
    ) {
        const ctx = mockContext();
        const { repository, rpi } = ctx;
        // по умолчанию отметки скрыты, человек включает их галкой в настройках агента
        if (marksShown) {
            repository.persistenceViewModelRepository.setAgentPdfMarksHidden(
                false
            );
        }
        repository.userViewModelRepository.setUserInfo({
            email: USER_EMAIL,
            id: USER_ID,
            isAuthenticated: true,
            privacyPolicyAccepted: true,
            crossBorderDataTransferPolicyAccepted: true,
            tokenBalance: 0,
        });
        const program = {
            segments: [segment('latex', 'a\nb\nc'), segment('latex', 'd\ne')],
            parameters: { roundStrategy: 'noRound' as const },
        };
        repository.projectViewModelRepository.setProject({
            projectId: PROJECT_ID,
            userId: USER_ID,
            title: PROJECT_TITLE,
            lastModified: '2026-11-27T12:00:00Z',
            isPublic: false,
            projectType: 'latex',
            program,
        });
        repository.projectViewModelRepository.setCurrentProgram(program);
        repository.projectViewModelRepository.setProjectType('latex');
        repository.projectViewModelRepository.setReadOnly(false);
        repository.projectViewModelRepository.setPdfUri(PDF);
        repository.ideViewModelRepository.setHunks([
            hunk({
                id: 'a',
                type: 'addLinesToSegment',
                segmentId: 1,
                startLine: 2,
                endLine: 3,
            }),
            hunk({
                id: 'b',
                type: 'replaceTextInSegment',
                segmentId: 2,
                startLine: 1,
                endLine: 1,
            }),
        ]);
        const request = jest.fn(async () => respond());
        rpi.hunkMarksRequest = request;
        return { ...ctx, request };
    }

    const markedHunks = (ctx: ReturnType<typeof setup>) =>
        ctx.repository.ideViewModelRepository
            .agentPdfMarks()
            ?.marks.map((item) => item.hunkId);

    test('по умолчанию отметки скрыты и места правок не запрашиваются', async () => {
        const ctx = setup(() => ok(MARKS), false);

        await ctx.agentPdfMarksService.refresh();

        expect(
            ctx.repository.persistenceViewModelRepository.agentPdfMarksHidden()
        ).toBe(true);
        expect(ctx.request).not.toHaveBeenCalled();
        expect(
            ctx.repository.ideViewModelRepository.agentPdfMarks()
        ).toBeNull();
    });

    test('места всех правок приходят одним запросом и привязаны к своему PDF', async () => {
        const ctx = setup();

        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).toHaveBeenCalledTimes(1);
        expect(ctx.request).toHaveBeenCalledWith(PROJECT_ID);
        expect(ctx.repository.ideViewModelRepository.agentPdfMarks()).toEqual(
            MARKS
        );
        expect(
            ctx.repository.ideViewModelRepository.agentPdfMarksLoading()
        ).toBe(false);
    });

    test('пока идёт запрос, на панели PDF знак загрузки', async () => {
        let answer: (result: RequestResult<HunkMarks>) => void = () => {};
        const ctx = setup();
        ctx.rpi.hunkMarksRequest = jest.fn(
            () =>
                new Promise<RequestResult<HunkMarks>>((resolve) => {
                    answer = resolve;
                })
        );

        const refreshed = ctx.agentPdfMarksService.refresh();
        await Promise.resolve();
        await Promise.resolve();
        expect(
            ctx.repository.ideViewModelRepository.agentPdfMarksLoading()
        ).toBe(true);

        answer(ok(MARKS));
        await refreshed;
        expect(
            ctx.repository.ideViewModelRepository.agentPdfMarksLoading()
        ).toBe(false);
    });

    test('принятая правка пропадает без нового запроса, новый PDF спрашивается заново', async () => {
        const ctx = setup();
        await ctx.agentPdfMarksService.refresh();

        ctx.repository.ideViewModelRepository.setHunks(
            ctx.repository.ideViewModelRepository
                .hunks()
                .filter((item) => item.id !== 'a')
        );
        await ctx.agentPdfMarksService.refresh();

        expect(markedHunks(ctx)).toEqual(['b']);
        expect(ctx.request).toHaveBeenCalledTimes(1);

        ctx.repository.projectViewModelRepository.setPdfUri(
            'https://files.test/2.pdf'
        );
        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).toHaveBeenCalledTimes(2);
    });

    // GH-323: PDF тот же, и место правки в нём то же. Сервер посчитал бы его
    // по сдвинутым строкам текущей программы и промахнулся бы по старому PDF
    test('правка сдвинулась по строкам при том же PDF: место прежнее, запроса нет', async () => {
        const ctx = setup();
        await ctx.agentPdfMarksService.refresh();

        ctx.repository.ideViewModelRepository.setHunks(
            ctx.repository.ideViewModelRepository
                .hunks()
                .map((item) =>
                    item.id === 'b'
                        ? { ...item, startLine: 2, endLine: 2 }
                        : item
                )
        );
        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).toHaveBeenCalledTimes(1);
        expect(ctx.repository.ideViewModelRepository.agentPdfMarks()).toEqual(
            MARKS
        );
    });

    // GH-323: отклонили правку, которая добавила сегмент. Номера сегментов
    // после неё сдвинулись, а PDF на экране ещё прежний
    test('после отклонения соседней правки отметка остаётся на своём месте', async () => {
        const ctx = setup();
        await ctx.agentPdfMarksService.refresh();
        // так ответил бы сервер: место по новому номеру сегмента в старом PDF
        ctx.request.mockImplementation(async () =>
            ok({
                pdfUri: PDF,
                marks: [
                    {
                        hunkId: 'b',
                        top: { page: 1, y: 88 },
                        bottom: { page: 1, y: 119 },
                    },
                ],
            })
        );

        ctx.repository.ideViewModelRepository.setHunks([
            hunk({
                id: 'b',
                type: 'replaceTextInSegment',
                segmentId: 1,
                startLine: 1,
                endLine: 1,
            }),
        ]);
        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).toHaveBeenCalledTimes(1);
        expect(
            ctx.repository.ideViewModelRepository.agentPdfMarks()?.marks
        ).toEqual([MARKS.marks[1]]);
    });

    // GH-323: список правок клиента отстал, а сервер уже прислал место новой
    test('место правки, пришедшее раньше самой правки, не задваивается', async () => {
        const c = {
            hunkId: 'c',
            top: { page: 1, y: 500 },
            bottom: { page: 1, y: 520 },
        };
        const ctx = setup(() =>
            ok({ pdfUri: PDF, marks: [...MARKS.marks, c] })
        );
        await ctx.agentPdfMarksService.refresh();

        ctx.repository.ideViewModelRepository.setHunks([
            ...ctx.repository.ideViewModelRepository.hunks(),
            hunk({
                id: 'c',
                type: 'addLinesToSegment',
                segmentId: 2,
                startLine: 2,
                endLine: 2,
            }),
        ]);
        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).toHaveBeenCalledTimes(1);
        expect(
            ctx.repository.ideViewModelRepository
                .agentPdfMarks()
                ?.marks.map((mark) => mark.hunkId)
        ).toEqual(['a', 'b', 'c']);
    });

    test('новая правка при том же PDF спрашивается, а места прежних остаются', async () => {
        const ctx = setup();
        await ctx.agentPdfMarksService.refresh();
        const c = {
            hunkId: 'c',
            top: { page: 1, y: 500 },
            bottom: { page: 1, y: 520 },
        };
        // сервер считает заново и прежние: их места в ответе уже сдвинуты
        ctx.request.mockImplementation(async () =>
            ok({
                pdfUri: PDF,
                marks: [
                    { ...MARKS.marks[0], top: { page: 1, y: 10 } },
                    MARKS.marks[1],
                    c,
                ],
            })
        );

        ctx.repository.ideViewModelRepository.setHunks([
            ...ctx.repository.ideViewModelRepository.hunks(),
            hunk({
                id: 'c',
                type: 'addLinesToSegment',
                segmentId: 2,
                startLine: 2,
                endLine: 2,
            }),
        ]);
        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).toHaveBeenCalledTimes(2);
        expect(
            ctx.repository.ideViewModelRepository.agentPdfMarks()?.marks
        ).toEqual([...MARKS.marks, c]);
    });

    // на проде сразу после прогона агента сервер ещё держит сессию LaTeX:
    // «Latex session is locked. Try again later.»
    test('сразу после прогона проект ещё занят: запрос повторяется', async () => {
        let locked = true;
        const ctx = setup(() => {
            if (locked) {
                locked = false;
                return failed(423);
            }
            return ok(MARKS);
        });

        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).toHaveBeenCalledTimes(2);
        expect(markedHunks(ctx)).toEqual(['a', 'b']);
    });

    test('ответ не 200: отметок нет, в аналитику уходит pdf_hunk_request_failed, ошибку не показываем', async () => {
        const ctx = setup(() => failed(500));
        const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
        const toast = jest.spyOn(ctx.repository, 'toast');

        await ctx.agentPdfMarksService.refresh();

        expect(
            ctx.repository.ideViewModelRepository.agentPdfMarks()
        ).toBeNull();
        expect(onEvent).toHaveBeenCalledWith(
            Events.EVENT_PDF_HUNK_REQUEST_FAILED,
            expect.objectContaining({ code: 500 })
        );
        expect(toast).not.toHaveBeenCalled();
    });

    // GH-323: 410 приходит, когда мест для PDF на экране у сервера нет. Места,
    // известные для этого PDF, верны, а спрашивать снова до сборки незачем
    test('410 на новую правку: места прежних остаются, до новой сборки запросов нет', async () => {
        let gone = false;
        const ctx = setup(() => (gone ? failed(410) : ok(MARKS)));
        const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
        await ctx.agentPdfMarksService.refresh();

        gone = true;
        ctx.repository.ideViewModelRepository.setHunks([
            ...ctx.repository.ideViewModelRepository.hunks(),
            hunk({
                id: 'c',
                type: 'addLinesToSegment',
                segmentId: 2,
                startLine: 2,
                endLine: 2,
            }),
        ]);
        await ctx.agentPdfMarksService.refresh();
        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).toHaveBeenCalledTimes(2);
        expect(markedHunks(ctx)).toEqual(['a', 'b']);
        expect(onEvent).toHaveBeenCalledWith(
            Events.EVENT_PDF_HUNK_REQUEST_FAILED,
            expect.objectContaining({ code: 410 })
        );

        gone = false;
        ctx.repository.projectViewModelRepository.setPdfUri(
            'https://files.test/2.pdf'
        );
        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).toHaveBeenCalledTimes(3);
    });

    test('после сбоя те же правки спрашиваются снова', async () => {
        let failing = true;
        const ctx = setup(() => (failing ? failed(500) : ok(MARKS)));
        await ctx.agentPdfMarksService.refresh();

        failing = false;
        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).toHaveBeenCalledTimes(2);
        expect(markedHunks(ctx)).toEqual(['a', 'b']);
    });

    test('скрытые отметки не запрашиваются, а включённые снова приходят', async () => {
        const ctx = setup();
        await ctx.agentPdfMarksService.refresh();

        await ctx.agentPdfMarksService.setHidden(true);

        expect(
            ctx.repository.persistenceViewModelRepository.agentPdfMarksHidden()
        ).toBe(true);
        expect(
            ctx.repository.ideViewModelRepository.agentPdfMarks()
        ).toBeNull();
        ctx.repository.projectViewModelRepository.setPdfUri(
            'https://files.test/2.pdf'
        );
        await ctx.agentPdfMarksService.refresh();
        expect(ctx.request).toHaveBeenCalledTimes(1);

        await ctx.agentPdfMarksService.setHidden(false);

        expect(ctx.request).toHaveBeenCalledTimes(2);
        expect(markedHunks(ctx)).toEqual(['a', 'b']);
    });

    test('во время прогона агента места не спрашиваются', async () => {
        const ctx = setup();
        ctx.repository.chatViewModelRepository.setRequestState('running');

        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).not.toHaveBeenCalled();
    });

    test('без правок, которые видны в PDF, запроса нет', async () => {
        const ctx = setup();
        ctx.repository.ideViewModelRepository.setHunks([
            hunk({
                id: 'c',
                type: 'deleteLinesFromSegment',
                segmentId: 1,
                startLine: 1,
                endLine: 1,
            }),
        ]);

        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).not.toHaveBeenCalled();
    });

    test('в проекте Markdown отметок нет', async () => {
        const ctx = setup();
        ctx.repository.projectViewModelRepository.setProjectType('markdown');

        await ctx.agentPdfMarksService.refresh();

        expect(ctx.request).not.toHaveBeenCalled();
        expect(
            ctx.repository.ideViewModelRepository.agentPdfMarks()
        ).toBeNull();
    });

    test('щелчок по отметке открывает правку в редакторе с её первой строки', async () => {
        const ctx = setup();
        const onEvent = jest.spyOn(ctx.observerService, 'onEvent');

        expect(await ctx.agentPdfMarksService.openChange('b')).toBe(true);

        expect(
            ctx.repository.ideViewModelRepository.editorNavigationTarget()
        ).toEqual({ segmentIndex: 1, line: 1, focus: true });
        expect(onEvent).toHaveBeenCalledWith(
            Events.EVENT_AGENT_CHANGE_CLICKED,
            expect.objectContaining({ source: 'pdf_mark', segment_index: 1 })
        );
    });

    test('принятую правку отметка уже не открывает', async () => {
        const ctx = setup();
        ctx.repository.ideViewModelRepository.setHunks([]);

        expect(await ctx.agentPdfMarksService.openChange('b')).toBe(false);
        expect(
            ctx.repository.ideViewModelRepository.editorNavigationTarget()
        ).toBeNull();
    });
});
