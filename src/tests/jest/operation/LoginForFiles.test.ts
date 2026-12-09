import { CompileError } from '../../../model/domain.ts';
import { Rpi } from '../../../model/rpi';
import { Events } from '../../../model/service/ObserverService.ts';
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
