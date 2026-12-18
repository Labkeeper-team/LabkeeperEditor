import {
    mockAuthenticatedStartup,
    mockContext,
    mockUserInfoForUnauthorized,
    mockUserInfoWithDefaultUser,
    PROJECT_ID,
} from '../common.ts';
import { Rpi } from '../../../model/rpi';
import { Events } from '../../../model/service/ObserverService.ts';
import { OAUTH_NO_EMAIL_ERROR } from '../../../viewModel/operation/StartupService.ts';

const failedOauth = (body: unknown) => ({
    code: 401,
    body,
    isOk: false,
    isUnauth: true,
    isForbidden: false,
});

test('oauth-login-without-email-shows-no-email-error', async () => {
    const { repository, rpi, startupService, observerService } = mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    rpi.oauthCodeRequest = jest
        .fn()
        .mockResolvedValue(failedOauth({ error: OAUTH_NO_EMAIL_ERROR }));
    mockUserInfoForUnauthorized(rpi);
    startupService.onAppStartup = jest.fn().mockResolvedValue(undefined);

    await startupService.onAppEnterWithOauthCode('code', 'state');

    expect(repository.authViewModelRepository.currentView()).toBe('login');
    expect(repository.authViewModelRepository.loginRequest()).toBe(
        'oauth_no_email'
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_LOGIN_FAILED,
        expect.objectContaining({ method: 'oauth', reason: 'oauth_no_email' })
    );
    expect(startupService.onAppStartup).toHaveBeenCalled();
});

test('oauth-login-other-failure-shows-generic-error', async () => {
    const { repository, rpi, startupService } = mockContext();
    rpi.oauthCodeRequest = jest
        .fn()
        .mockResolvedValue(failedOauth({ error: 'invalid_token' }));
    mockUserInfoForUnauthorized(rpi);
    startupService.onAppStartup = jest.fn().mockResolvedValue(undefined);

    await startupService.onAppEnterWithOauthCode('code', 'state');

    expect(repository.authViewModelRepository.loginRequest()).toBe(
        'oauth_error'
    );
});

test('oauth-login-failure-without-body-shows-generic-error', async () => {
    const { repository, rpi, startupService } = mockContext();
    rpi.oauthCodeRequest = jest.fn().mockResolvedValue(failedOauth(''));
    mockUserInfoForUnauthorized(rpi);
    startupService.onAppStartup = jest.fn().mockResolvedValue(undefined);

    await startupService.onAppEnterWithOauthCode('code', 'state');

    expect(repository.authViewModelRepository.loginRequest()).toBe(
        'oauth_error'
    );
});

// GH-302: nginx отвечает 429 и на обмен кода OAuth
test('oauth-code-429-says-to-wait', async () => {
    const { repository, rpi, startupService, observerService } = mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    rpi.oauthCodeRequest = jest.fn().mockResolvedValue({
        code: 429,
        body: '<html>429</html>',
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });
    mockUserInfoForUnauthorized(rpi);
    startupService.onAppStartup = jest.fn().mockResolvedValue(undefined);

    await startupService.onAppEnterWithOauthCode('code', 'state');

    expect(repository.authViewModelRepository.currentView()).toBe('login');
    expect(repository.authViewModelRepository.loginRequest()).toBe(
        'tooManyRequests'
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_RATE_LIMITED,
        expect.objectContaining({ endpoint: 'oauth_code' })
    );
});

/** Сначала гость: код обменивается, а потом сессия уже есть */
const guestUntilCodeExchanged = (rpi: Rpi) => {
    mockAuthenticatedStartup(rpi);
    const signedIn = rpi.getUserInfoRequest as jest.Mock;
    mockUserInfoForUnauthorized(rpi);
    const guest = rpi.getUserInfoRequest as jest.Mock;
    rpi.getUserInfoRequest = jest
        .fn()
        .mockImplementationOnce(guest)
        .mockImplementation(signedIn);
};

// GH-325: «Назад» возвращал на /oauth2/code с уже обменянным кодом
test('oauth-code-page-is-replaced-in-history-after-login', async () => {
    const { repository, rpi, startupService } = mockContext();
    guestUntilCodeExchanged(rpi);
    rpi.oauthCodeRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    repository.setLocation('/oauth2/code');
    const setLocation = jest.spyOn(repository, 'setLocation');

    await startupService.onAppEnterWithOauthCode('code', 'state');

    expect(rpi.oauthCodeRequest).toHaveBeenCalledWith('code', 'state');
    expect(repository.location()).toMatch(/^\/project\//);
    expect(setLocation).toHaveBeenCalledWith(repository.location(), {
        replace: true,
    });
});

test('oauth-code-page-of-a-signed-in-user-does-not-exchange-the-code-again', async () => {
    const { repository, rpi, startupService, observerService } = mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    mockAuthenticatedStartup(rpi);
    mockUserInfoWithDefaultUser(rpi);
    rpi.oauthCodeRequest = jest.fn();
    repository.setLocation('/oauth2/code');
    const setLocation = jest.spyOn(repository, 'setLocation');

    await startupService.onAppEnterWithOauthCode('used-code', 'state');

    expect(rpi.oauthCodeRequest).not.toHaveBeenCalled();
    expect(repository.authViewModelRepository.currentView()).not.toBe('login');
    expect(repository.authViewModelRepository.loginRequest()).not.toBe(
        'oauth_error'
    );
    expect(onEvent.mock.calls.map(([name]) => name)).not.toContain(
        Events.EVENT_LOGIN_FAILED
    );
    // сервер отдаёт проектом по умолчанию последний изменённый
    expect(rpi.getDefaultProjectRequest).toHaveBeenCalled();
    expect(repository.location()).toMatch(/^\/project\//);
    expect(setLocation).toHaveBeenCalledWith(repository.location(), {
        replace: true,
    });
});

// GH-325: гость смотрел проект и вошёл через Яндекс
test('oauth-code-page-is-replaced-when-the-project-before-login-opens', async () => {
    const { repository, rpi, startupService } = mockContext();
    guestUntilCodeExchanged(rpi);
    rpi.oauthCodeRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    repository.persistenceViewModelRepository.setLastOpenedProjectUuid(
        PROJECT_ID
    );
    repository.setLocation('/oauth2/code');
    const setLocation = jest.spyOn(repository, 'setLocation');

    await startupService.onAppEnterWithOauthCode('code', 'state');

    expect(rpi.getProjectRequest).toHaveBeenCalledWith(PROJECT_ID);
    expect(repository.location()).toBe(`/project/${PROJECT_ID}`);
    expect(setLocation).toHaveBeenCalledWith(`/project/${PROJECT_ID}`, {
        replace: true,
    });
});

test('oauth-code-page-opens-the-default-project-when-the-old-one-is-gone', async () => {
    const { repository, rpi, startupService } = mockContext();
    guestUntilCodeExchanged(rpi);
    rpi.oauthCodeRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    rpi.getProjectRequest = jest.fn().mockResolvedValue({
        code: 404,
        body: {},
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });
    repository.persistenceViewModelRepository.setLastOpenedProjectUuid(
        'deleted-project'
    );
    repository.setLocation('/oauth2/code');

    await startupService.onAppEnterWithOauthCode('code', 'state');

    // вместо вечного индикатора на странице кода
    expect(rpi.getDefaultProjectRequest).toHaveBeenCalled();
    expect(repository.location()).not.toBe('/oauth2/code');
});

// GH-358: после входа через Яндекс тоже режим «Агент», а не забытый «Вопрос»
test('oauth-login-returns-the-agent-mode', async () => {
    const { repository, rpi, startupService } = mockContext();
    repository.persistenceViewModelRepository.setAgentRunMode('ask');
    rpi.oauthCodeRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    mockUserInfoForUnauthorized(rpi);
    startupService.onAppStartup = jest.fn().mockResolvedValue(undefined);

    await startupService.onAppEnterWithOauthCode('code', 'state');

    expect(repository.persistenceViewModelRepository.agentRunMode()).toBe(
        'agent'
    );
});
