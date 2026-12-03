import { mockContext } from '../common.ts';
import { Events } from '../../../model/service/ObserverService.ts';
import {
    OAUTH_NO_EMAIL_ERROR,
    OAUTH_RATE_LIMITED_ERROR,
} from '../../../viewModel/operation/StartupService.ts';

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
    startupService.onAppStartup = jest.fn().mockResolvedValue(undefined);

    await startupService.onAppEnterWithOauthCode('code', 'state');

    expect(repository.authViewModelRepository.loginRequest()).toBe(
        'oauth_error'
    );
});

test('oauth-login-failure-without-body-shows-generic-error', async () => {
    const { repository, rpi, startupService } = mockContext();
    rpi.oauthCodeRequest = jest.fn().mockResolvedValue(failedOauth(''));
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

// GH-302: на переход к провайдеру 429 видит только браузер, nginx отправляет его сюда с error
test('oauth-redirect-with-rate-limit-error-opens-login-without-a-request', async () => {
    const { repository, rpi, startupService, observerService } = mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    rpi.oauthCodeRequest = jest.fn();
    startupService.onAppStartup = jest.fn().mockResolvedValue(undefined);

    await startupService.onAppEnterWithOauthCode(
        '',
        '',
        OAUTH_RATE_LIMITED_ERROR
    );

    expect(rpi.oauthCodeRequest).not.toHaveBeenCalled();
    expect(repository.authViewModelRepository.currentView()).toBe('login');
    expect(repository.authViewModelRepository.loginRequest()).toBe(
        'tooManyRequests'
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_RATE_LIMITED,
        expect.objectContaining({ endpoint: 'oauth_authorization' })
    );
    expect(startupService.onAppStartup).toHaveBeenCalled();
});
