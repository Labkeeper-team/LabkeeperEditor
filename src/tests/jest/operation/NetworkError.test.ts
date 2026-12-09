import { RequestResult } from '../../../model/rpi';
import { Events } from '../../../model/service/ObserverService.ts';
import { NETWORK_ERROR_TOAST_ID } from '../../../viewModel/utils/networkErrorNotice.ts';
import { mockContext, pastLeaveGrace, USER_EMAIL, USER_ID } from '../common.ts';

/**
 * GH-326: ответа сервера нет вовсе. Человеку говорят про связь, а не про
 * внутреннюю ошибку, и в аналитику уходит network_error, а не 500
 */

const offline = (): RequestResult<never> => ({
    code: 0,
    body: undefined as never,
    isOk: false,
    isUnauth: false,
    isForbidden: false,
    isNetworkError: true,
});

const serverFailure = (): RequestResult<never> => ({
    code: 500,
    body: undefined as never,
    isOk: false,
    isUnauth: false,
    isForbidden: false,
});

const guest = () => {
    const ctx = mockContext();
    ctx.repository.projectViewModelRepository.setProjectType('latex');
    const toast = jest.spyOn(ctx.repository, 'toast');
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    return { ...ctx, toast, onEvent };
};

test('обрыв связи при сборке говорит про связь, а не про внутреннюю ошибку', async () => {
    const ctx = guest();
    ctx.rpi.pdfCompilationRequest = jest.fn().mockResolvedValue(offline());

    await pastLeaveGrace(() => ctx.projectPageService.onRunButtonClicked());

    const errors = ctx.repository.dictionary.filemanager.errors;
    expect(ctx.toast).toHaveBeenCalledTimes(1);
    expect(ctx.toast).toHaveBeenCalledWith(errors.noNetwork, 'error', {
        id: NETWORK_ERROR_TOAST_ID,
    });
    const [, failed] = ctx.onEvent.mock.calls.find(
        ([name]) => name === Events.EVENT_COMPILE_FAILED
    )!;
    expect(failed).toMatchObject({
        mode: 'latex',
        network_error: true,
        error_count: 0,
    });
    expect(failed).not.toHaveProperty('http_code');
    // это не сбой фронтенда и не ошибка сборки
    const names = ctx.onEvent.mock.calls.map(([name]) => name);
    expect(names).not.toContain(Events.EVENT_ERROR);
    expect(names).not.toContain(Events.FRONTEND_ERROR);
});

test('ответ сервера 500 при сборке остаётся внутренней ошибкой', async () => {
    const ctx = guest();
    ctx.rpi.pdfCompilationRequest = jest
        .fn()
        .mockResolvedValue(serverFailure());

    await ctx.projectPageService.onRunButtonClicked();

    expect(ctx.toast).toHaveBeenCalledWith(
        ctx.repository.dictionary.filemanager.errors.internalError,
        'error'
    );
    expect(ctx.onEvent).toHaveBeenCalledWith(
        Events.EVENT_COMPILE_FAILED,
        expect.objectContaining({ http_code: 500 })
    );
});

// запрос, у которого своей обработки обрыва нет, всё равно о нём скажет
test('о любом оборванном запросе говорит одно общее сообщение', async () => {
    const ctx = guest();
    ctx.rpi.listTemplatesRequest = jest.fn().mockResolvedValue(offline());

    await pastLeaveGrace(() => ctx.projectsPageService.loadTemplates());

    expect(ctx.toast).toHaveBeenCalledWith(
        ctx.repository.dictionary.filemanager.errors.noNetwork,
        'error',
        { id: NETWORK_ERROR_TOAST_ID }
    );
    expect(
        ctx.repository.projectsViewModelRepository.templatesRequestState()
    ).toBe('error');
});

test('ответ сервера с ошибкой общего сообщения об обрыве не даёт', async () => {
    const ctx = guest();
    ctx.rpi.listTemplatesRequest = jest.fn().mockResolvedValue(serverFailure());

    await ctx.projectsPageService.loadTemplates();

    expect(ctx.toast).not.toHaveBeenCalled();
});

describe('импорт архива', () => {
    const archive = () => {
        const file = new File(['PK'], 'Лаба 3.zip', {
            type: 'application/zip',
        });
        Object.defineProperty(file, 'size', { value: 3_500_000 });
        return file;
    };

    const signedIn = () => {
        const ctx = guest();
        ctx.repository.userViewModelRepository.setUserInfo({
            email: USER_EMAIL,
            id: USER_ID,
            isAuthenticated: true,
            privacyPolicyAccepted: true,
            crossBorderDataTransferPolicyAccepted: true,
            tokenBalance: 0,
        });
        return ctx;
    };

    test('обрыв при отправке архива так и называется, с размером и временем', async () => {
        const ctx = signedIn();
        ctx.rpi.importProjectRequest = jest.fn().mockResolvedValue(offline());
        const onFinished = jest.fn();

        await pastLeaveGrace(() =>
            ctx.projectsPageService.onProjectCreate(
                {
                    projectName: 'Лаба 3',
                    projectType: 'latex',
                    archive: archive(),
                    agentMode: false,
                },
                onFinished
            )
        );

        expect(onFinished).toHaveBeenCalledWith(
            ctx.repository.dictionary.new_project.error.archive_network
        );
        expect(ctx.onEvent).toHaveBeenCalledWith(
            Events.EVENT_PROJECT_CREATE_FAILED,
            expect.objectContaining({
                reason: 'network_error',
                network_error: true,
                source: 'archive',
                archive_size: 3_500_000,
                upload_seconds: expect.any(Number),
            })
        );
    });

    test('ответ сервера на архив по-прежнему пишется кодом', async () => {
        const ctx = signedIn();
        ctx.rpi.importProjectRequest = jest
            .fn()
            .mockResolvedValue(serverFailure());

        await ctx.projectsPageService.onProjectCreate(
            {
                projectName: 'Лаба 3',
                projectType: 'latex',
                archive: archive(),
                agentMode: false,
            },
            () => {}
        );

        const [, properties] = ctx.onEvent.mock.calls.find(
            ([name]) => name === Events.EVENT_PROJECT_CREATE_FAILED
        )!;
        expect(properties).toMatchObject({ reason: '500' });
        expect(properties).not.toHaveProperty('network_error');
    });
});

// GH-326: уходя со страницы, браузер обрывает запросы тем же кодом
test('обрыв, вызванный уходом со страницы, не даёт ни сообщения, ни события', async () => {
    const ctx = guest();
    ctx.rpi.pdfCompilationRequest = jest.fn().mockResolvedValue(offline());

    await pastLeaveGrace(async () => {
        await ctx.projectPageService.onRunButtonClicked();
        window.dispatchEvent(new Event('beforeunload'));
    });

    expect(ctx.toast).not.toHaveBeenCalled();
    expect(ctx.onEvent.mock.calls.map(([name]) => name)).not.toContain(
        Events.EVENT_COMPILE_FAILED
    );
});
