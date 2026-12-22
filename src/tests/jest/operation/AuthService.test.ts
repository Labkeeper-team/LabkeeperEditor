import { mockContext } from '../common.ts';
import { Events } from '../../../model/service/ObserverService.ts';

test('form-login-closes-auth-modal-before-startup-completes', async () => {
    const { authService, repository, rpi, startupService, observerService } =
        mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    let resolveStartup: (() => void) | undefined;

    repository.authViewModelRepository.setCurrentView('login');
    rpi.formLoginRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    startupService.onAppStartup = jest.fn(
        () =>
            new Promise<void>((resolve) => {
                resolveStartup = resolve;
            })
    );

    const loginPromise = authService.onFormLoginClicked(
        'a@gmail.com',
        'password',
        'captcha-token'
    );

    expect(repository.authViewModelRepository.loginRequest()).toBe('loading');

    // ответ на вход разобран, а старт ещё висит
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(startupService.onAppStartup).toHaveBeenCalled();
    expect(repository.authViewModelRepository.currentView()).toBe('closed');
    expect(repository.authViewModelRepository.loginRequest()).toBe('ok');

    resolveStartup?.();
    await loginPromise;

    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_LOGIN_SUBMITTED,
        expect.objectContaining({ method: 'password' })
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_LOGIN_SUCCEEDED,
        expect.objectContaining({ method: 'password' })
    );
});

test('form-login-failed-tracks-bad-credentials', async () => {
    const { authService, observerService, rpi } = mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    rpi.formLoginRequest = jest.fn().mockResolvedValue({
        code: 401,
        body: {},
        isOk: false,
        isUnauth: true,
        isForbidden: false,
    });

    await authService.onFormLoginClicked(
        'a@gmail.com',
        'wrong',
        'captcha-token'
    );

    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_LOGIN_SUBMITTED,
        expect.objectContaining({ method: 'password' })
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_LOGIN_FAILED,
        expect.objectContaining({
            method: 'password',
            reason: 'bad_credentials',
        })
    );
});

test('registration-email-sends-the-captcha-bypass-token', async () => {
    const { authService, repository, rpi } = mockContext();
    repository.settingsViewModelRepository.setCaptchaBypassToken('bypass');
    repository.authViewModelRepository.setIsRegistration(true);
    rpi.sendEmailWithCodeRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });

    // виджета капчи при токене обхода нет, поэтому из формы приходит пустая строка
    await authService.onEmailSendButtonClicked('a@gmail.com', '');

    expect(rpi.sendEmailWithCodeRequest).toHaveBeenCalledWith(
        'a@gmail.com',
        true,
        expect.any(String),
        'bypass'
    );
    expect(repository.authViewModelRepository.currentView()).toBe('code');
});

// без ключей капчи виджета нет: вход и письмо уходят без токена
test('form-login-without-captcha-keys-sends-no-captcha', async () => {
    const { authService, repository, rpi } = mockContext();
    rpi.formLoginRequest = jest.fn().mockResolvedValue({
        code: 401,
        body: {},
        isOk: false,
        isUnauth: true,
        isForbidden: false,
    });

    await authService.onFormLoginClicked('a@gmail.com', 'password');

    expect(rpi.formLoginRequest).toHaveBeenCalledWith(
        'a@gmail.com',
        'password',
        undefined
    );
    expect(repository.authViewModelRepository.loginRequest()).toBe(
        'bad_credentials'
    );
});

test('registration-email-without-captcha-keys-sends-no-captcha', async () => {
    const { authService, repository, rpi } = mockContext();
    repository.authViewModelRepository.setIsRegistration(true);
    rpi.sendEmailWithCodeRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });

    await authService.onEmailSendButtonClicked('a@gmail.com');

    expect(rpi.sendEmailWithCodeRequest).toHaveBeenCalledWith(
        'a@gmail.com',
        true,
        expect.any(String),
        undefined
    );
    expect(repository.authViewModelRepository.currentView()).toBe('code');
});

// Bugsink: сервер ответил 406, он так отвечает, когда не разобрал токен капчи.
// Человек должен увидеть, что капча не прошла, а не «Неизвестная ошибка»
test('email-rejected-with-406-reports-a-captcha-error', async () => {
    const { authService, repository, rpi } = mockContext();
    repository.authViewModelRepository.setIsRegistration(true);
    rpi.sendEmailWithCodeRequest = jest.fn().mockResolvedValue({
        code: 406,
        body: '',
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });

    await authService.onEmailSendButtonClicked('a@gmail.com', 'captcha');

    expect(repository.authViewModelRepository.emailRequest()).toBe(
        'captchaError'
    );
    expect(repository.authViewModelRepository.currentView()).not.toBe('code');
});

test('logout-tells-analytics-to-drop-the-session', async () => {
    const { authService, observerService, rpi } = mockContext();
    const onLogout = jest.spyOn(observerService, 'onLogout');
    const onEvent = jest.spyOn(observerService, 'onEvent');
    rpi.logoutRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });

    await authService.onLogoutButtonClicked();

    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_LOGOUT_CONFIRMED,
        expect.anything()
    );
    expect(onLogout).toHaveBeenCalledTimes(1);
});

test('a-failed-logout-keeps-the-session-id', async () => {
    const { authService, observerService, rpi } = mockContext();
    const onLogout = jest.spyOn(observerService, 'onLogout');
    rpi.logoutRequest = jest.fn().mockResolvedValue({
        code: 500,
        body: {},
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });

    await authService.onLogoutButtonClicked();

    expect(onLogout).not.toHaveBeenCalled();
});

// GH-302: nginx ограничивает частоту входа и регистрации и отвечает 429 страницей HTML
const tooManyRequests = () => ({
    code: 429,
    body: '<html>429 Too Many Requests</html>',
    isOk: false,
    isUnauth: false,
    isForbidden: false,
});

test('429 on form login says to wait instead of an unknown error', async () => {
    const { authService, repository, rpi, observerService } = mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    rpi.formLoginRequest = jest.fn().mockResolvedValue(tooManyRequests());

    await authService.onFormLoginClicked('a@gmail.com', 'password', 'captcha');

    expect(repository.authViewModelRepository.loginRequest()).toBe(
        'tooManyRequests'
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_LOGIN_FAILED,
        expect.objectContaining({ reason: 'too_many_requests' })
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_RATE_LIMITED,
        expect.objectContaining({ endpoint: 'formlogin' })
    );
});

test('429 on the email with a code says to wait', async () => {
    const { authService, repository, rpi, observerService } = mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    rpi.sendEmailWithCodeRequest = jest
        .fn()
        .mockResolvedValue(tooManyRequests());

    await authService.onEmailSendButtonClicked('a@gmail.com', 'captcha');

    expect(repository.authViewModelRepository.emailRequest()).toBe(
        'tooManyRequests'
    );
    expect(repository.authViewModelRepository.currentView()).not.toBe('code');
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_RATE_LIMITED,
        expect.objectContaining({ endpoint: 'email' })
    );
});

test('429 on the code check is not reported as a wrong code', async () => {
    const { authService, repository, rpi, observerService } = mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    rpi.checkCodeRequest = jest.fn().mockResolvedValue(tooManyRequests());

    await authService.onSendCodeButtonClicked('123456');

    expect(repository.authViewModelRepository.codeCheckRequest()).toBe(
        'tooManyRequests'
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_RATE_LIMITED,
        expect.objectContaining({ endpoint: 'code' })
    );
});

test('429 on setting the password says to wait', async () => {
    const { authService, repository, rpi, observerService } = mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    rpi.setPasswordRequest = jest.fn().mockResolvedValue(tooManyRequests());

    await authService.onSendPasswordButtonClicked('password1');

    expect(repository.authViewModelRepository.passwordSetRequest()).toBe(
        'tooManyRequests'
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_RATE_LIMITED,
        expect.objectContaining({ endpoint: 'password' })
    );
});

// GH-358: гость случайно включил «Вопрос», и после входа агент молча не правил
test('form-login-returns-the-agent-mode', async () => {
    const { authService, repository, rpi, startupService, observerService } =
        mockContext();
    const onEvent = jest.spyOn(observerService, 'onEvent');
    repository.persistenceViewModelRepository.setAgentRunMode('ask');
    rpi.formLoginRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    startupService.onAppStartup = jest.fn(() => Promise.resolve());

    await authService.onFormLoginClicked('a@gmail.com', 'password', 'token');

    expect(repository.persistenceViewModelRepository.agentRunMode()).toBe(
        'agent'
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AGENT_SETTINGS_CHANGED,
        expect.objectContaining({
            setting: 'mode',
            value: 'agent',
            source: 'sign_in',
        })
    );
});

test('failed-login-keeps-the-mode', async () => {
    const { authService, repository, rpi } = mockContext();
    repository.persistenceViewModelRepository.setAgentRunMode('ask');
    rpi.formLoginRequest = jest.fn().mockResolvedValue({
        code: 401,
        body: {},
        isOk: false,
        isUnauth: true,
        isForbidden: false,
    });

    await authService.onFormLoginClicked('a@gmail.com', 'wrong', 'token');

    expect(repository.persistenceViewModelRepository.agentRunMode()).toBe(
        'ask'
    );
});

// GH-386: почта при регистрации уже занята. Человек жал «Отправить код»
// снова и снова и уходил: аккаунт у него уже есть
describe('registration with a taken email', () => {
    const takenEmail = async () => {
        const context = mockContext();
        const { authService, repository, rpi } = context;
        await authService.onRegistrationButtonClicked();
        rpi.sendEmailWithCodeRequest = jest.fn().mockResolvedValue({
            code: 409,
            body: {},
            isOk: false,
            isUnauth: false,
            isForbidden: false,
        });
        await authService.onEmailSendButtonClicked('taken@example.com');
        expect(repository.authViewModelRepository.emailRequest()).toBe(
            'userExists'
        );
        return context;
    };

    test('«Войти» opens the login form with the same email', async () => {
        const { authService, repository, observerService } = await takenEmail();
        const onEvent = jest.spyOn(observerService, 'onEvent');

        await authService.onTakenEmailLoginClicked('taken@example.com');

        expect(repository.authViewModelRepository.currentView()).toBe('login');
        expect(repository.authViewModelRepository.currentEmail()).toBe(
            'taken@example.com'
        );
        expect(repository.authViewModelRepository.isRegistration()).toBe(false);
        expect(onEvent).toHaveBeenCalledWith(
            Events.EVENT_REGISTRATION_EMAIL_TAKEN_ACTION,
            expect.objectContaining({ action: 'login' })
        );
    });

    test('«Забыли пароль?» switches to the password reset', async () => {
        const { authService, repository, observerService } = await takenEmail();
        const onEvent = jest.spyOn(observerService, 'onEvent');

        await authService.onTakenEmailPasswordResetClicked();

        expect(repository.authViewModelRepository.currentView()).toBe('email');
        expect(repository.authViewModelRepository.isRegistration()).toBe(false);
        expect(onEvent).toHaveBeenCalledWith(
            Events.EVENT_REGISTRATION_EMAIL_TAKEN_ACTION,
            expect.objectContaining({ action: 'reset_password' })
        );
        // ошибка ушла: отправка кода теперь сбрасывает пароль
        expect(repository.authViewModelRepository.emailRequest()).toBe(
            'unknown'
        );
    });
});
