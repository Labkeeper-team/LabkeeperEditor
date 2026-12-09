import { CompileError } from '../../../model/domain.ts';
import { Rpi } from '../../../model/rpi';
import { Events } from '../../../model/service/ObserverService.ts';
import { ViewModelRepository } from '../../../viewModel/repository';
import {
    describeErrorGroup,
    describeErrorLine,
    groupCompileErrors,
} from '../../../viewModel/utils/compileErrors.ts';
import {
    mockAuthenticatedStartup,
    mockContext,
    mockUserInfoForUnauthorized,
} from '../common.ts';

/**
 * GH-224, GH-320: документу с файлами нужен вход. Окно входа говорит, зачем
 * открылось, а после входа документ собирается сам
 */

const FILES_NOT_ALLOWED = {
    code: 203,
    body: {
        errors: [
            {
                code: CompileError.FILE_USAGE_NOT_ALLOWED,
                payload: { line: 1, position: 0, segmentId: 1 },
            },
        ],
    },
    isOk: false,
    isUnauth: false,
    isForbidden: false,
};

/** Что покажет панель ошибок: заголовок каждой группы и место каждой ошибки */
const problemPanel = (repository: ViewModelRepository) =>
    groupCompileErrors(
        repository.projectViewModelRepository.compileErrorResult()?.errors
    ).map((group) => ({
        place: describeErrorGroup(group, repository.dictionary),
        errors: group.errors.map((error) => [
            error.code,
            describeErrorLine(error.payload, repository.dictionary),
        ]),
    }));

const guestRunsADocumentWithFiles = async () => {
    const ctx = mockContext();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    ctx.repository.projectViewModelRepository.setProjectType('markdown');
    ctx.rpi.compilationRequest = jest.fn().mockResolvedValue(FILES_NOT_ALLOWED);
    await ctx.projectPageService.onRunButtonClicked();
    return { ...ctx, onEvent };
};

test('308 у гостя открывает вход с причиной и просит собрать после входа', async () => {
    const before = Date.now();
    const { repository, onEvent } = await guestRunsADocumentWithFiles();

    expect(repository.authViewModelRepository.currentView()).toBe('login');
    expect(repository.authViewModelRepository.loginReason()).toBe('files');
    expect(
        repository.persistenceViewModelRepository.compileAfterLoginRequest()?.at
    ).toBeGreaterThanOrEqual(before);
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_MODAL_OPENED,
        expect.objectContaining({ source: 'compile', reason: 'files' })
    );
});

// сервер ставит 308 segmentId 0 и строку, а 308 может прийти не один раз
test('308 в панели ошибок одной строкой в общих ошибках, без сегмента и строки', async () => {
    const { repository, rpi, projectPageService } = mockContext();
    repository.projectViewModelRepository.setProjectType('markdown');
    rpi.compilationRequest = jest.fn().mockResolvedValue({
        ...FILES_NOT_ALLOWED,
        body: {
            errors: [
                {
                    code: CompileError.FILE_USAGE_NOT_ALLOWED,
                    payload: { line: 0, position: 0, segmentId: 0 },
                },
                {
                    code: CompileError.NO_SUCH_VARIABLE,
                    payload: {
                        line: 3,
                        position: 1,
                        segmentId: 2,
                        variable: 'b',
                    },
                },
                {
                    code: CompileError.FILE_USAGE_NOT_ALLOWED,
                    payload: { line: 2, position: 0, segmentId: 1 },
                },
            ],
        },
    });

    await projectPageService.onRunButtonClicked();

    const { error_common } = repository.dictionary;
    expect(problemPanel(repository)).toEqual([
        {
            place: `${error_common.segment} №2`,
            errors: [
                [CompileError.NO_SUCH_VARIABLE, `${error_common.line} 4.1`],
            ],
        },
        {
            place: error_common.common_errors,
            errors: [[CompileError.FILE_USAGE_NOT_ALLOWED, '']],
        },
    ]);
});

test('закрытое без входа окно забывает и причину, и просьбу собрать', async () => {
    const { repository, authService } = await guestRunsADocumentWithFiles();

    await authService.onAuthClosed();

    expect(repository.authViewModelRepository.loginReason()).toBeNull();
    expect(
        repository.persistenceViewModelRepository.compileAfterLoginRequest()
    ).toBeNull();
});

test('окно, открытое самим человеком, причину не показывает', async () => {
    const { repository, authService } = await guestRunsADocumentWithFiles();
    await authService.onAuthClosed();

    await authService.onAuthButtonClicked('header');

    expect(repository.authViewModelRepository.loginReason()).toBeNull();
});

/** Вход прошёл: старт приложения уже под аккаунтом и в проекте */
const startupAfterLogin = (rpi: Rpi) => {
    mockAuthenticatedStartup(rpi);
    rpi.compileProjectRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: { segments: [] },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
};

test('после входа документ собирается сам, и только один раз', async () => {
    const { repository, rpi, startupService, onEvent } =
        await guestRunsADocumentWithFiles();
    startupAfterLogin(rpi);

    await startupService.onAppStartup();

    expect(rpi.compileProjectRequest).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTO_RUN,
        expect.objectContaining({ reason: 'after_login' })
    );
    expect(
        repository.persistenceViewModelRepository.compileAfterLoginRequest()
    ).toBeNull();

    await startupService.onAppStartup();
    expect(rpi.compileProjectRequest).toHaveBeenCalledTimes(1);
});

test('просьба собрать после входа не живёт дольше получаса', async () => {
    const { repository, rpi, startupService } =
        await guestRunsADocumentWithFiles();
    repository.persistenceViewModelRepository.setCompileAfterLoginRequest({
        at: Date.now() - 31 * 60 * 1000,
        projectId: null,
    });
    startupAfterLogin(rpi);

    await startupService.onAppStartup();

    expect(rpi.compileProjectRequest).not.toHaveBeenCalled();
});

test('старт гостя просьбу не тратит', async () => {
    const { repository, rpi, startupService } =
        await guestRunsADocumentWithFiles();
    mockAuthenticatedStartup(rpi);
    mockUserInfoForUnauthorized(rpi);

    await startupService.onAppStartup();

    expect(
        repository.persistenceViewModelRepository.compileAfterLoginRequest()
    ).not.toBeNull();
});

// GH-320: просьба относится к документу, ради которого входили
test('просьба собрать не собирает другой проект, открытый после неё', async () => {
    const { repository, rpi, startupService } =
        await guestRunsADocumentWithFiles();
    repository.persistenceViewModelRepository.setCompileAfterLoginRequest({
        at: Date.now(),
        projectId: 'public-project-seen-by-the-guest',
    });
    startupAfterLogin(rpi);

    await startupService.onAppStartup();

    expect(rpi.compileProjectRequest).not.toHaveBeenCalled();
});

test('после входа паролем причина окна входа не остаётся', async () => {
    const { repository, rpi, authService, startupService } =
        await guestRunsADocumentWithFiles();
    rpi.formLoginRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    startupAfterLogin(rpi);
    startupService.onAppStartup = jest.fn().mockResolvedValue(undefined);

    await authService.onFormLoginClicked('a@gmail.com', 'password', 'token');

    expect(repository.authViewModelRepository.loginReason()).toBeNull();
});

test('окно, закрытое на «Готово» после регистрации, просьбу не забывает', async () => {
    const { repository, authService } = await guestRunsADocumentWithFiles();
    repository.authViewModelRepository.setCurrentView('success');

    await authService.onAuthClosed();

    expect(
        repository.persistenceViewModelRepository.compileAfterLoginRequest()
    ).not.toBeNull();
});

/** GH-224: окно входа, которое открылось само, и в других местах говорит зачем */
const LIMIT_REACHED = {
    code: 425,
    body: {},
    isOk: false,
    isUnauth: false,
    isForbidden: false,
};

const guestRunsPastTheDailyLimit = async () => {
    const ctx = mockContext();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    ctx.repository.projectViewModelRepository.setProjectType('markdown');
    ctx.rpi.compilationRequest = jest.fn().mockResolvedValue(LIMIT_REACHED);
    await ctx.projectPageService.onRunButtonClicked();
    return { ...ctx, onEvent };
};

test('425 у гостя открывает вход с причиной и просит собрать после входа', async () => {
    const { repository, onEvent } = await guestRunsPastTheDailyLimit();

    expect(repository.authViewModelRepository.currentView()).toBe('login');
    expect(repository.authViewModelRepository.loginReason()).toBe(
        'compile_limit'
    );
    expect(
        repository.persistenceViewModelRepository.compileAfterLoginRequest()
    ).not.toBeNull();
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_MODAL_OPENED,
        expect.objectContaining({ source: 'compile', reason: 'compile_limit' })
    );
    expect(
        repository.projectViewModelRepository.compileErrorResult()?.errors[0]
            ?.code
    ).toBe(CompileError.LOGIN_REQUIRED);
});

test('425 в панели ошибок в общих ошибках, без сегмента и строки', async () => {
    const { repository } = await guestRunsPastTheDailyLimit();

    expect(problemPanel(repository)).toEqual([
        {
            place: repository.dictionary.error_common.common_errors,
            errors: [[CompileError.LOGIN_REQUIRED, '']],
        },
    ]);
});

test('после входа из-за 425 документ собирается сам', async () => {
    const { rpi, startupService } = await guestRunsPastTheDailyLimit();
    startupAfterLogin(rpi);

    await startupService.onAppStartup();

    expect(rpi.compileProjectRequest).toHaveBeenCalledTimes(1);
});

const guestOnPublicProject = () => {
    const ctx = mockContext();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    ctx.repository.projectViewModelRepository.setProject({
        projectId: 'public-project-seen-by-the-guest',
        userId: 1,
        title: 'Шаблон',
        lastModified: '2026-12-09T12:00:00Z',
        isPublic: true,
        projectType: 'latex',
        program: { segments: [], parameters: { roundStrategy: 'noRound' } },
    });
    ctx.rpi.cloneProjectRequest = jest.fn();
    return { ...ctx, onEvent };
};

test('«Клонировать» у гостя открывает вход с причиной, копии не делает', async () => {
    const { repository, rpi, projectPageService, onEvent } =
        guestOnPublicProject();

    await projectPageService.onCloneProject();

    expect(repository.authViewModelRepository.currentView()).toBe('login');
    expect(repository.authViewModelRepository.loginReason()).toBe('clone');
    expect(rpi.cloneProjectRequest).not.toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_MODAL_OPENED,
        expect.objectContaining({ source: 'clone', reason: 'clone' })
    );
});

test('менеджер файлов у гостя открывает вход с причиной', async () => {
    const { repository, fileManagerService, onEvent } = guestOnPublicProject();

    await fileManagerService.onFolderButtonClicked();

    expect(repository.authViewModelRepository.currentView()).toBe('login');
    expect(repository.authViewModelRepository.loginReason()).toBe(
        'file_manager'
    );
    expect(
        repository.settingsViewModelRepository.showFileManager()
    ).toBeFalsy();
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_MODAL_OPENED,
        expect.objectContaining({
            source: 'file_manager',
            reason: 'file_manager',
        })
    );
});

// reason в событии значит, что в окне показан текст: окно, открытое кнопкой, без него
test('окно, открытое кнопкой «Войти», шлёт событие без reason', async () => {
    const { authService, onEvent } = guestOnPublicProject();

    await authService.onAuthButtonClicked('header');

    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_MODAL_OPENED,
        expect.not.objectContaining({ reason: expect.anything() })
    );
});
