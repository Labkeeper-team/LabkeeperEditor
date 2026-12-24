import { CompileError, Project } from '../../../model/domain.ts';
import { RequestResult } from '../../../model/rpi';
import { Events } from '../../../model/service/ObserverService.ts';
import {
    mockContext,
    mockListFilesRequestWithDefaultFile,
    mockListHunksRequestWithHunks,
    USER_EMAIL,
    USER_ID,
} from '../common.ts';

test('run-button-saves-active-text-file-before-latex-project-compilation', async () => {
    const {
        programService,
        projectPageService,
        repository,
        rpi,
        observerService,
    } = mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    const project: Project = {
        projectId: 'latex-project',
        userId: USER_ID,
        title: 'Latex project',
        lastModified: new Date().toISOString(),
        program: {
            segments: [
                {
                    type: 'latex',
                    parameters: {
                        visible: true,
                    },
                    text: '\\input{main.tex}',
                },
            ],
            parameters: {
                roundStrategy: 'noRound',
            },
        },
        isPublic: false,
        projectType: 'latex',
    };

    repository.userViewModelRepository.setUserInfo({
        email: USER_EMAIL,
        id: USER_ID,
        isAuthenticated: true,
        privacyPolicyAccepted: true,
        crossBorderDataTransferPolicyAccepted: true,
        tokenBalance: 0,
    });
    repository.projectViewModelRepository.setProject(project);
    repository.projectViewModelRepository.setProjectType('latex');
    repository.ideViewModelRepository.setActiveTextFile('main.tex');
    repository.ideViewModelRepository.setLoadTextFileRequestState('ok');
    // GH-400: уходит только файл с несохранёнными правками
    repository.ideViewModelRepository.markTextFileChanged();
    repository.ideViewModelRepository.setTextFileContent('edited tex');
    programService.setNewProgram(project.program);

    rpi.uploadFileRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    } as RequestResult);
    rpi.saveProgramRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    } as RequestResult);
    rpi.compileProjectPdfRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {
            pdfUri: 'https://files.labkeeper.io/project/latex-project/main.pdf',
        },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    rpi.getUserInfoRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {
            email: USER_EMAIL,
            id: USER_ID,
            isAuthenticated: true,
            privacyPolicyAccepted: true,
            crossBorderDataTransferPolicyAccepted: true,
            tokenBalance: 0,
        },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    rpi.listFilesRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {
            files: [],
        },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    mockListHunksRequestWithHunks(rpi);

    await projectPageService.onRunButtonClicked();

    expect(rpi.uploadFileRequest).toHaveBeenCalledWith(
        expect.any(FormData),
        project.projectId,
        'main.tex',
        true
    );
    expect(rpi.compileProjectPdfRequest).toHaveBeenCalledWith(
        project.projectId
    );
    expect(
        (rpi.uploadFileRequest as jest.Mock).mock.invocationCallOrder[0]
    ).toBeLessThan(
        (rpi.compileProjectPdfRequest as jest.Mock).mock.invocationCallOrder[0]
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_RUN,
        expect.objectContaining({
            trigger: 'button',
            segment_count: 1,
        })
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_COMPILE_SUCCEEDED,
        expect.objectContaining({
            mode: 'latex',
            http_code: 200,
            error_count: 0,
        })
    );
});

test('compile-failure-tracks-error-count-for-code-203', async () => {
    const {
        observerService,
        programService,
        projectPageService,
        repository,
        rpi,
    } = mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    repository.projectViewModelRepository.setProjectType('markdown');
    programService.setNewProgram({
        segments: [
            {
                type: 'computational',
                text: 'x = 1',
                parameters: { visible: true },
            },
        ],
        parameters: { roundStrategy: 'noRound' },
    });
    rpi.compilationRequest = jest.fn().mockResolvedValue({
        code: 203,
        body: {
            errors: [
                {
                    code: CompileError.NO_SUCH_VARIABLE,
                    payload: { line: 1, position: 0, segmentId: 1 },
                },
                {
                    code: CompileError.ARITHMETIC_ERROR,
                    payload: { line: 2, position: 0, segmentId: 1 },
                },
            ],
        },
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });

    await projectPageService.onRunButtonClicked();

    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_COMPILE_FAILED,
        expect.objectContaining({
            mode: 'markdown',
            http_code: 203,
            error_count: 2,
        })
    );
});

test('compile-308-opens-auth-modal-once-for-several-errors', async () => {
    const { observerService, projectPageService, repository, rpi } =
        mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    repository.projectViewModelRepository.setProjectType('markdown');
    rpi.compilationRequest = jest.fn().mockResolvedValue({
        code: 203,
        body: {
            errors: [
                {
                    code: CompileError.FILE_USAGE_NOT_ALLOWED,
                    payload: { line: 1, position: 0, segmentId: 1 },
                },
                {
                    code: CompileError.FILE_USAGE_NOT_ALLOWED,
                    payload: { line: 2, position: 0, segmentId: 1 },
                },
            ],
        },
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });

    await projectPageService.onRunButtonClicked();

    expect(
        onEvent.mock.calls.filter(
            ([event]) => event === Events.EVENT_AUTH_MODAL_OPENED
        )
    ).toHaveLength(1);
    expect(repository.authViewModelRepository.currentView()).toBe('login');
});

// Кнопка Run и агент раскладывают результат сборки одним разбором, а показать его сразу просит только кнопка: агенту посреди прогона вкладку не переключают

const compiled = (code: number, body: unknown) =>
    jest.fn().mockResolvedValue({
        code,
        body,
        isOk: code === 200,
        isUnauth: false,
        isForbidden: false,
    });

const LATEX_ERROR = {
    code: CompileError.LATEX_ERROR,
    payload: { line: 1, position: 0, segmentId: 1 },
};

function runButtonSetup(mode: 'latex' | 'markdown') {
    const ctx = mockContext();
    ctx.repository.projectViewModelRepository.setProjectType(mode);
    ctx.programService.setNewProgram({
        segments: [
            {
                type: mode === 'latex' ? 'latex' : 'computational',
                text: 'a = 10',
                parameters: { visible: true },
            },
        ],
        parameters: { roundStrategy: 'noRound' },
    });
    // прошлая сборка оставила ошибку и pdf
    ctx.repository.projectViewModelRepository.setCompileErrorResult({
        errors: [LATEX_ERROR],
    });
    ctx.repository.projectViewModelRepository.setPdfUri('/files/old.pdf');
    return ctx;
}

const shown = (ctx: ReturnType<typeof runButtonSetup>) => ({
    pdfUri: ctx.repository.projectViewModelRepository.pdfUri(),
    errors: ctx.repository.projectViewModelRepository.compileErrorResult(),
    expanded: ctx.repository.settingsViewModelRepository.expandProblemViewer(),
    pdfUpdated: ctx.repository.ideViewModelRepository.pdfUpdated(),
});

test('run-button-shows-the-new-pdf', async () => {
    const ctx = runButtonSetup('latex');
    ctx.rpi.pdfCompilationRequest = compiled(200, { pdfUri: '/files/new.pdf' });

    await ctx.projectPageService.onRunButtonClicked();

    expect(shown(ctx)).toEqual({
        pdfUri: '/files/new.pdf',
        errors: { errors: [] },
        expanded: false,
        pdfUpdated: 1,
    });
});

test('run-button-shows-the-markdown-result', async () => {
    const ctx = runButtonSetup('markdown');
    const result = {
        segments: [
            {
                type: 'computational',
                statements: [{ type: 'table', items: [['a', '10']] }],
            },
        ],
    };
    ctx.rpi.compilationRequest = compiled(200, result);

    await ctx.projectPageService.onRunButtonClicked();

    expect(
        ctx.repository.projectViewModelRepository.compileSuccessResult()
    ).toEqual(result);
    expect(shown(ctx)).toEqual({
        pdfUri: '/files/old.pdf',
        errors: { errors: [] },
        expanded: false,
        pdfUpdated: 1,
    });
});

test('run-button-shows-the-errors-and-the-unfinished-pdf', async () => {
    const ctx = runButtonSetup('latex');
    const errors = {
        errors: [LATEX_ERROR],
        unfinishedPdfUri: '/files/half.pdf',
    };
    ctx.rpi.pdfCompilationRequest = compiled(203, errors);

    await ctx.projectPageService.onRunButtonClicked();

    expect(shown(ctx)).toEqual({
        pdfUri: '/files/half.pdf',
        errors,
        expanded: true,
        pdfUpdated: 1,
    });
});

test('run-button-errors-without-a-pdf-stay-in-the-editor', async () => {
    const ctx = runButtonSetup('markdown');
    const errors = { errors: [LATEX_ERROR] };
    ctx.rpi.compilationRequest = compiled(203, errors);

    await ctx.projectPageService.onRunButtonClicked();

    // показывать нечего: панель ошибок раскрыта в редакторе
    expect(shown(ctx)).toEqual({
        pdfUri: '/files/old.pdf',
        errors,
        expanded: true,
        pdfUpdated: 0,
    });
});

test('help-merge-into-same-type-segment-does-not-track-create', () => {
    const { observerService, programService, projectPageService, repository } =
        mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    programService.setNewProgram({
        segments: [
            {
                type: 'md',
                text: 'already here',
                parameters: { visible: true },
            },
        ],
        parameters: { roundStrategy: 'noRound' },
    });
    repository.ideViewModelRepository.setPreviousActiveSegmentIndex(0);

    projectPageService.onHelpItemCreated({
        segmentType: 'md',
        text: { ru: 'подсказка', en: 'hint' },
    } as Parameters<typeof projectPageService.onHelpItemCreated>[0]);

    expect(onEvent).not.toHaveBeenCalledWith(
        Events.EVENT_CREATE_MD_SEGMENT,
        expect.anything()
    );
    expect(programService.getCurrentProgram().segments).toHaveLength(1);
});

// копия открывается на той же странице: экран, выбранный в оригинале, к ней не относится
test('a-clone-chooses-its-opening-view-again', async () => {
    const { projectPageService, repository, rpi } = mockContext();
    const original: Project = {
        projectId: 'original',
        userId: USER_ID,
        title: 'оригинал',
        lastModified: '2026-12-15T10:00:00Z',
        program: { segments: [], parameters: { roundStrategy: 'noRound' } },
        isPublic: true,
        projectType: 'latex',
    };
    repository.userViewModelRepository.setUserInfo({
        email: USER_EMAIL,
        id: USER_ID,
        isAuthenticated: true,
        privacyPolicyAccepted: true,
        crossBorderDataTransferPolicyAccepted: true,
        tokenBalance: 0,
    });
    repository.projectViewModelRepository.setProject(original);
    rpi.cloneProjectRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: { ...original, projectId: 'copy' },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    } as RequestResult);
    rpi.getAllProjectsRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: { projects: [] },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    } as RequestResult);
    mockListFilesRequestWithDefaultFile(rpi);
    const forgetViewChoice = jest.spyOn(
        repository.settingsViewModelRepository,
        'forgetViewChoice'
    );

    await projectPageService.onCloneProject();

    expect(repository.projectViewModelRepository.project()?.projectId).toBe(
        'copy'
    );
    expect(forgetViewChoice).toHaveBeenCalled();
});

// GH-380: в новом проекте справа открыт чат, и сборку было не видно до её конца
describe('Run shows the PDF tab right away', () => {
    const guestLatex = () => {
        const context = mockContext();
        context.repository.projectViewModelRepository.setProjectType('latex');
        const settings = context.repository.settingsViewModelRepository;
        const seenAtRequest: { tab?: string; screen?: string } = {};
        context.rpi.pdfCompilationRequest = jest
            .fn()
            .mockImplementation(async () => {
                seenAtRequest.tab = settings.viewerTab();
                seenAtRequest.screen = settings.mobileView();
                return {
                    code: 200,
                    body: { pdfUri: 'https://files.labkeeper.io/tmp/a.pdf' },
                    isOk: true,
                    isUnauth: false,
                    isForbidden: false,
                };
            });
        return { ...context, settings, seenAtRequest };
    };

    test.each(['button', 'hotkey'] as const)(
        'chat tab turns into PDF before the server answers (%s)',
        async (trigger) => {
            const { projectPageService, settings, seenAtRequest } =
                guestLatex();
            settings.setViewerTab('chat');

            await projectPageService.onRunButtonClicked(trigger);

            expect(seenAtRequest.tab).toBe('pdf');
        }
    );

    test('phone chat screen turns into the PDF screen', async () => {
        const { projectPageService, settings, seenAtRequest } = guestLatex();
        settings.setViewerTab('chat');
        settings.setMobileView('chat');

        await projectPageService.onRunButtonClicked();

        expect(seenAtRequest.screen).toBe('pdf');
    });

    test('phone editor screen stays where the person is', async () => {
        const { projectPageService, settings, seenAtRequest } = guestLatex();
        settings.setViewerTab('chat');
        settings.setMobileView('editor');

        await projectPageService.onRunButtonClicked();

        expect(seenAtRequest.screen).toBe('editor');
    });

    test('automatic build of an opened example keeps the chat', async () => {
        const { projectPageService, settings, seenAtRequest } = guestLatex();
        settings.setViewerTab('chat');

        await projectPageService.runAutomatically('example');

        expect(seenAtRequest.tab).toBe('chat');
    });

    // через секунду после сборки признак снимается ещё раз, и если за эту
    // секунду собрать снова, статус пропадал посреди второй сборки
    test('a build started right after another one keeps its status', async () => {
        jest.useFakeTimers();
        try {
            const { projectPageService, settings, rpi } = guestLatex();
            const compiling = jest.spyOn(settings, 'setIsCompiling');
            await projectPageService.onRunButtonClicked();

            let answer: (value: unknown) => void = () => undefined;
            const done = {
                code: 200,
                body: { pdfUri: 'https://files.labkeeper.io/tmp/b.pdf' },
                isOk: true,
                isUnauth: false,
                isForbidden: false,
            };
            rpi.pdfCompilationRequest = jest.fn().mockReturnValue(
                new Promise((resolve) => {
                    answer = resolve;
                })
            );
            const second = projectPageService.onRunButtonClicked();
            await jest.advanceTimersByTimeAsync(1500);

            expect(rpi.pdfCompilationRequest).toHaveBeenCalledTimes(1);
            expect(compiling).toHaveBeenLastCalledWith(true);

            answer(done);
            await second;
            await jest.advanceTimersByTimeAsync(1500);
            expect(compiling).toHaveBeenLastCalledWith(false);
        } finally {
            jest.useRealTimers();
        }
    });
});
