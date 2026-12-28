import {
    DEFAULT_INSTANT,
    matchRepositorySnapshot,
    mockAuthenticatedStartup,
    mockContext,
    mockS3LabsFileForDefaultLab,
    mockUserInfoForUnauthorized,
    mockUserInfoWithDefaultUser,
    PROJECT_ID,
    USER_ID,
} from '../common.ts';
import { RichProject } from '../../../model/rpi';
import { Routes } from '../../../viewModel/routes.ts';
import { MockViewModelRepository } from '../../../viewModel/repository';

/*
Сценарий:
1. Заходим на сайт с авторизацией
 */
test('onAppStartup-qr-test', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockS3LabsFileForDefaultLab(rpi);
    mockUserInfoForUnauthorized(rpi);
    repository.setLocation('/qr/v1');
    await startupService.onAppStartup();

    matchRepositorySnapshot(repository);
});

test('pay-page-restores-latest-pending-purchase', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockUserInfoWithDefaultUser(rpi);
    rpi.getAllProjectsRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: { projects: [] },
    });
    rpi.listBillingPurchasesRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: {
            purchases: [
                {
                    id: 'purchase-1',
                    tokenPriceId: 'price-1',
                    yookassa: { widgetToken: 'widget-token-1' },
                    status: 'pending',
                    createdAt: '2026-08-10T12:00:00Z',
                    updatedAt: '2026-08-10T12:00:00Z',
                },
            ],
        },
    });
    repository.setLocation(Routes.Pay);

    await startupService.onAppStartup();

    expect(rpi.listBillingPurchasesRequest).toHaveBeenCalledWith({
        page: 0,
        size: 1,
        status: 'pending',
    });
    expect(repository.billingViewModelRepository.paymentWidgetToken()).toBe(
        'widget-token-1'
    );
    expect(repository.location()).toBe(Routes.Pay);
});

test('pay-page-redirects-to-tokens-when-no-pending-purchases', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockUserInfoWithDefaultUser(rpi);
    rpi.getAllProjectsRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: { projects: [] },
    });
    rpi.listBillingPurchasesRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: { purchases: [] },
    });
    repository.setLocation(Routes.Pay);

    await startupService.onAppStartup();

    expect(rpi.listBillingPurchasesRequest).toHaveBeenCalled();
    expect(
        repository.billingViewModelRepository.paymentWidgetToken()
    ).toBeUndefined();
    expect(repository.location()).toBe(Routes.Tokens);
});

test('pay-page-redirects-to-tokens-when-unauthenticated', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockUserInfoForUnauthorized(rpi);
    rpi.listBillingPurchasesRequest = jest.fn();
    repository.setLocation(Routes.Pay);

    await startupService.onAppStartup();

    expect(rpi.listBillingPurchasesRequest).not.toHaveBeenCalled();
    expect(repository.location()).toBe(Routes.Tokens);
});

test('project-default-open-latex-replaces-history-entry', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockUserInfoForUnauthorized(rpi);
    repository.projectViewModelRepository.setProjectType('markdown');
    repository.setLocation(Routes.ProjectDefault);
    const setLocation = jest.spyOn(repository, 'setLocation');

    await startupService.onAppStartup(undefined, 'latex');

    expect(repository.projectViewModelRepository.mode()).toBe('latex');
    expect(repository.location()).toBe(Routes.ProjectDefault);
    expect(setLocation).toHaveBeenCalledWith(Routes.ProjectDefault, {
        replace: true,
    });
});

test('home-open-latex-replaces-history-entry', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockUserInfoForUnauthorized(rpi);
    repository.setLocation(Routes.Home);
    const setLocation = jest.spyOn(repository, 'setLocation');

    await startupService.onAppStartup(undefined, 'latex');

    expect(setLocation).toHaveBeenCalledWith(Routes.ProjectDefault, {
        replace: true,
    });
});

test('qr-redirect-to-project-default-keeps-history-entry', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockS3LabsFileForDefaultLab(rpi);
    mockUserInfoForUnauthorized(rpi);
    repository.setLocation('/qr/v1');
    const setLocation = jest.spyOn(repository, 'setLocation');

    await startupService.onAppStartup();

    expect(setLocation).toHaveBeenCalledWith(Routes.ProjectDefault, {
        replace: false,
    });
});

test('authenticated-project-default-replaces-with-project-id', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockAuthenticatedStartup(rpi);
    repository.setLocation(Routes.ProjectDefault);
    const setLocation = jest.spyOn(repository, 'setLocation');

    await startupService.onAppStartup();

    expect(setLocation).toHaveBeenCalledWith(
        Routes.Project.replace(':id', PROJECT_ID),
        { replace: true }
    );
});

/**
 * Гость набирает запрос до входа, а вход открывает его проект заново и чистит
 * ленту. Набранный текст это работа человека, смена проекта его не касается
 */
test('login-on-the-default-page-keeps-the-prompt-a-guest-typed', async () => {
    const ctx = mockContext();
    mockAuthenticatedStartup(ctx.rpi);
    ctx.repository.setLocation(Routes.ProjectDefault);
    ctx.repository.chatViewModelRepository.setInput('поправь введение');
    ctx.repository.chatViewModelRepository.appendMessage({
        kind: 'request',
        text: 'прошлый запрос гостя',
        createdAt: DEFAULT_INSTANT.toISOString(),
    });

    await ctx.startupService.onAppStartup();

    expect(ctx.repository.chatViewModelRepository.input()).toBe(
        'поправь введение'
    );
    // лента при этом действительно очищена, то есть текст пережил именно сброс
    expect(ctx.repository.chatViewModelRepository.messages()).toHaveLength(0);
});

/**
 * Согласие на трансграничную передачу, данное до входа, лежит только в браузере.
 * После входа оно должно уехать на сервер само, иначе плашка выскочит второй раз
 */

const okEmpty = {
    code: 200,
    body: undefined,
    isOk: true,
    isUnauth: false,
    isForbidden: false,
};

function startupWithConsent(serverAccepted: boolean) {
    const ctx = mockContext();
    mockAuthenticatedStartup(ctx.rpi);
    ctx.rpi.getUserInfoRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {
            isAuthenticated: true,
            email: 'a@gmail.com',
            id: 1,
            privacyPolicyAccepted: true,
            crossBorderDataTransferPolicyAccepted: serverAccepted,
            tokenBalance: 0,
        },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    ctx.rpi.acceptCrossBorderDataTransferPolicyRequest = jest
        .fn()
        .mockResolvedValue(okEmpty);
    ctx.repository.setLocation(`/project/${PROJECT_ID}`);
    return ctx;
}

test('consent-given-before-login-is-sent-after-login', async () => {
    const ctx = startupWithConsent(false);
    ctx.repository.persistenceViewModelRepository.setCrossBorderConsentAcceptedLocally(
        true
    );

    await ctx.startupService.onAppStartup();

    expect(
        ctx.rpi.acceptCrossBorderDataTransferPolicyRequest
    ).toHaveBeenCalledTimes(1);
});

test('consent-already-on-the-server-is-not-sent-again', async () => {
    const ctx = startupWithConsent(true);
    ctx.repository.persistenceViewModelRepository.setCrossBorderConsentAcceptedLocally(
        true
    );

    await ctx.startupService.onAppStartup();

    expect(
        ctx.rpi.acceptCrossBorderDataTransferPolicyRequest
    ).not.toHaveBeenCalled();
});

test('consent-is-not-invented-for-a-user-who-never-gave-it', async () => {
    const ctx = startupWithConsent(false);

    await ctx.startupService.onAppStartup();

    expect(
        ctx.rpi.acceptCrossBorderDataTransferPolicyRequest
    ).not.toHaveBeenCalled();
});

/**
 * Проект, который ещё ни разу не собирали, открывается сразу на агенте:
 * справа всё равно нечего смотреть
 */

type ProjectOverrides = Partial<RichProject>;

function openProject(
    overrides: ProjectOverrides = {},
    files: { fileName: string; url: string; autogenerated?: boolean }[] = []
) {
    const ctx = mockContext();
    mockAuthenticatedStartup(ctx.rpi);
    ctx.rpi.getProjectRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: {
            projectId: PROJECT_ID,
            userId: USER_ID,
            title: 'проект',
            lastModified: '2026-09-15T10:00:00Z',
            isPublic: false,
            program: { segments: [], parameters: { roundStrategy: 'noRound' } },
            projectType: 'markdown',
            ...overrides,
        },
    });
    ctx.rpi.listFilesRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: {
            files: files.map((file) => ({ autogenerated: false, ...file })),
        },
    });
    ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();
    ctx.repository.settingsViewModelRepository.setMobileView = jest.fn();
    ctx.repository.setLocation(`/project/${PROJECT_ID}`);
    return ctx;
}

const COMPILED = {
    segments: [{ type: 'md', text: 'готово' }],
} as unknown as RichProject['lastProgramResult'];

const openedTheAgent = (ctx: ReturnType<typeof openProject>) => {
    const settings = ctx.repository.settingsViewModelRepository;
    expect(settings.setViewerTab).toHaveBeenCalledWith('chat');
    // на телефоне агент это отдельный экран
    expect(settings.setMobileView).toHaveBeenCalledWith('chat');
};

const keptTheViewer = (ctx: ReturnType<typeof openProject>) => {
    const settings = ctx.repository.settingsViewModelRepository;
    expect(settings.setViewerTab).not.toHaveBeenCalledWith('chat');
    expect(settings.setMobileView).not.toHaveBeenCalledWith('chat');
};

test('never-compiled-project-opens-the-agent', async () => {
    const ctx = openProject({ lastProgramResult: undefined });

    await ctx.startupService.onAppStartup();

    openedTheAgent(ctx);
});

/** Отметка о выборе человека, как её ведёт настоящее хранилище */
function trackViewChoice(ctx: ReturnType<typeof openProject>, chosen: boolean) {
    const choice = { chosen };
    const settings = ctx.repository.settingsViewModelRepository;
    settings.viewChosen = () => choice.chosen;
    settings.forgetViewChoice = () => {
        choice.chosen = false;
    };
    return choice;
}

// на телефоне переключатель экранов работает, пока проект ещё едет, и выбор терялся
for (const request of ['getUserInfoRequest', 'listFilesRequest'] as const) {
    test(`a-view-chosen-during-${request}-is-kept`, async () => {
        const ctx = openProject({ projectType: 'latex' });
        const choice = trackViewChoice(ctx, false);
        const respond = ctx.rpi[request] as jest.Mock;
        ctx.rpi[request] = jest.fn((...args: unknown[]) => {
            choice.chosen = true;
            return respond(...args);
        });

        await ctx.startupService.onAppStartup();

        expect(ctx.rpi[request]).toHaveBeenCalled();
        keptTheViewer(ctx);
    });
}

test('a-view-chosen-before-the-opening-does-not-hold-the-agent', async () => {
    // вход на странице открывает проект заново: выбор гостя был про прежний документ
    const ctx = openProject({ projectType: 'latex' });
    trackViewChoice(ctx, true);

    await ctx.startupService.onAppStartup();

    openedTheAgent(ctx);
});

test('compiled-project-keeps-the-viewer', async () => {
    const ctx = openProject({ lastProgramResult: COMPILED });

    await ctx.startupService.onAppStartup();

    keptTheViewer(ctx);
});

test('compiled-empty-project-keeps-the-viewer', async () => {
    // пустой результат это тоже результат: у несобранного проекта поля нет вовсе
    const ctx = openProject({ lastProgramResult: { segments: [] } });

    await ctx.startupService.onAppStartup();

    keptTheViewer(ctx);
});

test('latex-project-without-pdf-opens-the-agent', async () => {
    // результат сегментов у latex не показывается, смотрят только pdf
    const ctx = openProject({
        projectType: 'latex',
        lastProgramResult: COMPILED,
    });

    await ctx.startupService.onAppStartup();

    openedTheAgent(ctx);
});

test('latex-project-with-last-pdf-keeps-the-viewer', async () => {
    const ctx = openProject({
        projectType: 'latex',
        lastPdf: 'https://files.labkeeper.io/result.pdf',
    });

    await ctx.startupService.onAppStartup();

    keptTheViewer(ctx);
});

test('latex-project-with-a-built-pdf-file-keeps-the-viewer', async () => {
    // у проектов, собранных до lastPdf, сборка есть только системным файлом
    const ctx = openProject({ projectType: 'latex' }, [
        {
            fileName: 'main.pdf',
            url: 'https://files.labkeeper.io/main.pdf',
            autogenerated: true,
        },
    ]);

    await ctx.startupService.onAppStartup();

    keptTheViewer(ctx);
    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBe(
        'https://files.labkeeper.io/main.pdf'
    );
});

// GH-306: на месте результата открывался PDF, загруженный для агента или приехавший из шаблона
test('a-pdf-uploaded-to-the-project-is-not-its-result', async () => {
    const ctx = openProject({ projectType: 'latex' }, [
        { fileName: 'paper.pdf', url: 'https://files.labkeeper.io/paper.pdf' },
    ]);

    await ctx.startupService.onAppStartup();

    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBeUndefined();
    openedTheAgent(ctx);
});

test('last-pdf-wins-over-pdf-files-of-the-project', async () => {
    const ctx = openProject(
        {
            projectType: 'latex',
            lastPdf: 'https://files.labkeeper.io/last.pdf',
        },
        [
            {
                fileName: 'template-result.pdf',
                url: 'https://files.labkeeper.io/template-result.pdf',
                autogenerated: true,
            },
            {
                fileName: 'paper.pdf',
                url: 'https://files.labkeeper.io/paper.pdf',
            },
        ]
    );

    await ctx.startupService.onAppStartup();

    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBe(
        'https://files.labkeeper.io/last.pdf'
    );
});

// GH-306: гость собрал PDF и вошёл: проекта у него не было, и свой PDF не пропадает
test('a-guest-keeps-the-built-pdf-after-signing-in', async () => {
    const ctx = openProject();
    ctx.repository.projectViewModelRepository.setPdfUri(
        'https://files.labkeeper.io/guest.pdf'
    );
    ctx.rpi.getDefaultProjectRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: {
            projectId: PROJECT_ID,
            userId: USER_ID,
            title: 'проект',
            lastModified: '2026-09-15T10:00:00Z',
            isPublic: false,
            program: { segments: [], parameters: { roundStrategy: 'noRound' } },
            projectType: 'latex',
        },
    });
    ctx.repository.setLocation(Routes.ProjectDefault);

    await ctx.startupService.onAppStartup();

    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBe(
        'https://files.labkeeper.io/guest.pdf'
    );
});

// GH-306: «В редактор» из другого проекта оставлял на экране его PDF
test('the-default-project-does-not-show-the-pdf-of-the-previous-one', async () => {
    const ctx = openProject();
    ctx.repository.projectViewModelRepository.setProject({
        projectId: 'previous-project',
        userId: USER_ID,
        title: 'шаблон',
        lastModified: '2026-09-15T10:00:00Z',
        isPublic: false,
        program: { segments: [], parameters: { roundStrategy: 'noRound' } },
        projectType: 'latex',
    });
    ctx.repository.projectViewModelRepository.setPdfUri(
        'https://files.labkeeper.io/template.pdf'
    );
    ctx.rpi.getDefaultProjectRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: {
            projectId: PROJECT_ID,
            userId: USER_ID,
            title: 'проект',
            lastModified: '2026-09-15T10:00:00Z',
            isPublic: false,
            program: { segments: [], parameters: { roundStrategy: 'noRound' } },
            projectType: 'latex',
            lastPdf: 'https://files.labkeeper.io/own.pdf',
        },
    });
    ctx.repository.setLocation(Routes.ProjectDefault);

    await ctx.startupService.onAppStartup();

    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBe(
        'https://files.labkeeper.io/own.pdf'
    );
});

test('foreign-project-never-compiled-keeps-the-viewer', async () => {
    // у чужого проекта чата нет
    const ctx = openProject({
        userId: USER_ID + 1,
        lastProgramResult: undefined,
    });

    await ctx.startupService.onAppStartup();

    keptTheViewer(ctx);
});

test('default-project-never-compiled-opens-the-agent', async () => {
    const ctx = openProject();
    ctx.repository.setLocation(Routes.ProjectDefault);

    await ctx.startupService.onAppStartup();

    openedTheAgent(ctx);
});

function holdFiles(ctx: ReturnType<typeof openProject>) {
    let answerFiles: (files: []) => void = () => {};
    ctx.rpi.listFilesRequest = jest.fn(
        () =>
            new Promise((resolve) => {
                answerFiles = (files) =>
                    resolve({
                        code: 200,
                        isOk: true,
                        isUnauth: false,
                        isForbidden: false,
                        body: { files },
                    });
            })
    );
    return async () => {
        for (let tick = 0; tick < 50; tick += 1) {
            if ((ctx.rpi.listFilesRequest as jest.Mock).mock.calls.length) {
                break;
            }
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
        expect(ctx.rpi.listFilesRequest).toHaveBeenCalled();
        return () => answerFiles([]);
    };
}

test('never-compiled-project-opens-the-agent-before-files-load', async () => {
    const ctx = openProject({ lastProgramResult: undefined });
    const filesRequested = holdFiles(ctx);

    const startup = ctx.startupService.onAppStartup();
    const releaseFiles = await filesRequested();

    // иначе телефон успевает показать редактор, и экран уезжает на агента из-под рук
    openedTheAgent(ctx);

    releaseFiles();
    await startup;
});

test('default-latex-project-opens-the-agent-before-files-load', async () => {
    // у проекта по умолчанию pdf из файлов не берётся, ждать их незачем
    const ctx = openProject();
    ctx.rpi.getDefaultProjectRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: {
            projectId: PROJECT_ID,
            userId: USER_ID,
            title: 'проект',
            lastModified: '2026-09-15T10:00:00Z',
            isPublic: false,
            program: { segments: [], parameters: { roundStrategy: 'noRound' } },
            projectType: 'latex',
        },
    });
    ctx.repository.setLocation(Routes.ProjectDefault);
    const filesRequested = holdFiles(ctx);

    const startup = ctx.startupService.onAppStartup();
    const releaseFiles = await filesRequested();

    openedTheAgent(ctx);

    releaseFiles();
    await startup;
});

/*
 * Агентский режим проекта по умолчанию живёт по /project/default/agent. Это
 * тот же проект по умолчанию, а не проект с id default: иначе гость после
 * перезагрузки в режиме получал пустую программу и сломанный редактор
 */

const DEFAULT_AGENT_MODE = `${Routes.ProjectDefault}/agent`;

test('guest-agent-mode-of-the-default-project-opens-the-default-project', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockUserInfoForUnauthorized(rpi);
    rpi.getProjectRequest = jest.fn();
    repository.setLocation(DEFAULT_AGENT_MODE);
    const setLocation = jest.spyOn(repository, 'setLocation');

    await startupService.onAppStartup();

    expect(rpi.getProjectRequest).not.toHaveBeenCalled();
    expect(
        repository.projectViewModelRepository.currentProgram()
    ).toBeDefined();
    // режим остаётся: адрес тот же
    expect(setLocation).toHaveBeenCalledWith(DEFAULT_AGENT_MODE, {
        replace: true,
    });
    expect(repository.location()).toBe(DEFAULT_AGENT_MODE);
});

test('signed-in-agent-mode-of-the-default-project-keeps-the-mode-on-its-address', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockAuthenticatedStartup(rpi);
    repository.setLocation(DEFAULT_AGENT_MODE);
    const setLocation = jest.spyOn(repository, 'setLocation');

    await startupService.onAppStartup();

    // проект по умолчанию у вошедшего свой, и адрес встаёт под него вместе с режимом
    expect(rpi.getDefaultProjectRequest).toHaveBeenCalled();
    expect(
        (rpi.getProjectRequest as jest.Mock).mock.calls.map(([id]) => id)
    ).not.toContain('default');
    expect(setLocation).toHaveBeenCalledWith(`/project/${PROJECT_ID}/agent`, {
        replace: true,
    });
    expect(repository.location()).toBe(`/project/${PROJECT_ID}/agent`);
});

// Bugsink: в адрес вписали текст вместо id, сервер ответил 400 Type mismatch.
// Для человека это тот же «проект не найден», а не пустая страница
test('project-address-without-an-id-opens-as-not-found', async () => {
    const { startupService, rpi, repository } = mockContext();
    mockUserInfoWithDefaultUser(rpi);
    rpi.getProjectRequest = jest.fn().mockResolvedValue({
        code: 400,
        body: 'Type mismatch.',
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });
    rpi.getAllProjectsRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: { projects: [] },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    repository.setLocation('/project/Ссылканадляавтора');

    await startupService.onAppStartup();

    expect(repository.ideViewModelRepository.getProjectRequestState()).toBe(
        'not_found'
    );
    expect(
        (repository as MockViewModelRepository).mockState().toasts
    ).toContainEqual({
        message: repository.dictionary.filemanager.errors.notFound,
        type: 'error',
    });
});

// GH-398: без данных пользователя редактор уводил на пустую / и терял адрес
// проекта, а любой сбой называл обрывом связи
describe('user info request fails while a project opens by link', () => {
    const failure = (networkError: boolean) => ({
        code: networkError ? 0 : 500,
        body: undefined,
        isOk: false,
        isUnauth: false,
        isForbidden: false,
        ...(networkError ? { isNetworkError: true } : {}),
    });

    const openByLink = (networkError: boolean) => {
        const ctx = mockContext();
        mockAuthenticatedStartup(ctx.rpi);
        const answered = ctx.rpi.getUserInfoRequest;
        ctx.rpi.getUserInfoRequest = jest
            .fn()
            .mockResolvedValueOnce(failure(networkError))
            .mockImplementation(answered);
        ctx.repository.setLocation(`/project/${PROJECT_ID}`);
        return ctx;
    };

    test('the address stays and the retry screen says why', async () => {
        const ctx = openByLink(false);
        const toast = jest.spyOn(ctx.repository, 'toast');

        await ctx.startupService.onAppStartup();

        expect(ctx.repository.location()).toBe(`/project/${PROJECT_ID}`);
        expect(
            ctx.repository.settingsViewModelRepository.startupFailure()
        ).toBe('error');
        // это не обрыв связи: совета проверить интернет нет
        expect(toast).not.toHaveBeenCalledWith(
            ctx.repository.dictionary.filemanager.errors.noNetwork,
            expect.anything()
        );
        expect(ctx.rpi.getProjectRequest).not.toHaveBeenCalled();
    });

    test('a dropped connection is named a dropped connection', async () => {
        const ctx = openByLink(true);

        await ctx.startupService.onAppStartup();

        expect(ctx.repository.location()).toBe(`/project/${PROJECT_ID}`);
        expect(
            ctx.repository.settingsViewModelRepository.startupFailure()
        ).toBe('network');
    });

    test('Retry opens the project from the same address', async () => {
        const ctx = openByLink(false);
        const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
        await ctx.startupService.onAppStartup();

        await ctx.startupService.retryStartup();

        expect(
            ctx.repository.settingsViewModelRepository.startupFailure()
        ).toBeNull();
        expect(ctx.rpi.getProjectRequest).toHaveBeenCalledWith(PROJECT_ID);
        expect(
            ctx.repository.projectViewModelRepository.project()?.projectId
        ).toBe(PROJECT_ID);
        expect(ctx.repository.location()).toBe(`/project/${PROJECT_ID}`);
        expect(onEvent).toHaveBeenCalledWith(
            'startup_failed',
            expect.objectContaining({ failure: 'error', http_code: 500 })
        );
        expect(onEvent).toHaveBeenCalledWith(
            'startup_retried',
            expect.objectContaining({ failure: 'error' })
        );
    });
});

// GH-430: гостю вместо отказа вход предлагает сам экран
test.each([
    [false, 0],
    [true, 1],
])('closed-project-tells-only-a-signed-in-person-%s', async (known, toasts) => {
    const ctx = mockContext();
    const toast = jest.spyOn(ctx.repository, 'toast');
    ctx.rpi.getProjectRequest = jest.fn(async () => ({
        code: 403,
        body: {} as never,
        isOk: false,
        isUnauth: false,
        isForbidden: true,
    }));

    await ctx.startupService.openProjectById(
        { isAuthenticated: known } as never,
        PROJECT_ID
    );

    expect(ctx.repository.ideViewModelRepository.getProjectRequestState()).toBe(
        'forbidden'
    );
    expect(toast).toHaveBeenCalledTimes(toasts);
});
