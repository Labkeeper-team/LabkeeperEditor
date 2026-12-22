import { expect, test } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';

test('registration-with-captcha-bypass-sends-the-code-without-the-widget', async ({
    page,
}) => {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(false);
    await routeSetup.setupGetDefaultProjectRequest();
    const emailRequests: URL[] = [];
    await page.route('**/api/v4/public/email**', async (route) => {
        emailRequests.push(new URL(route.request().url()));
        await route.fulfill({ status: 200 });
    });

    await page.goto('/project/default?captcha=bypass-token');
    await page.locator('.labkeeper_header .login-button').click();
    const modal = page.locator('.auth-modal');
    await modal
        .getByRole('button', { name: 'Registration', exact: true })
        .click();
    await modal
        .getByPlaceholder('Email', { exact: true })
        .fill('new@example.com');
    await modal.getByRole('checkbox').check();

    // E2E на проде регистрирует пользователя с токеном обхода, а виджет в автотесте не пройти
    const sendCode = modal.getByRole('button', {
        name: 'Send code',
        exact: true,
    });
    await expect(sendCode).toBeEnabled();
    await sendCode.click();

    await expect(modal.locator('.auth-header')).toHaveText('Enter the code');
    expect(emailRequests).toHaveLength(1);
    expect(emailRequests[0].searchParams.get('captcha')).toBe('bypass-token');
});

// GH-302: nginx отвечает 429 страницей HTML, а окно писало «неверный код», хотя код мог быть верным
test('429 on the code check says to wait instead of a wrong code', async ({
    page,
}) => {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(false);
    await routeSetup.setupGetDefaultProjectRequest();
    await page.route('**/api/v4/public/email**', (route) =>
        route.fulfill({ status: 200 })
    );
    await page.route('**/api/v4/public/code**', (route) =>
        route.fulfill({
            status: 429,
            contentType: 'text/html',
            body: '<html><body><h1>429 Too Many Requests</h1></body></html>',
        })
    );

    await page.goto('/project/default?captcha=bypass-token');
    await page.locator('.labkeeper_header .login-button').click();
    const modal = page.locator('.auth-modal');
    await modal
        .getByRole('button', { name: 'Registration', exact: true })
        .click();
    await modal
        .getByPlaceholder('Email', { exact: true })
        .fill('new@example.com');
    await modal.getByRole('checkbox').check();
    await modal.getByRole('button', { name: 'Send code', exact: true }).click();
    await expect(modal.locator('.auth-header')).toHaveText('Enter the code');

    await modal.locator('input').first().fill('123456');
    await modal.getByRole('button', { name: 'Confirm code' }).click();

    await expect(modal).toContainText(
        'Too many attempts, try again in a minute'
    );
    await expect(modal).not.toContainText('Invalid code');
});

// GH-386: почта занята, а из окна выйти можно было только закрыв его
test('taken email at registration offers login with it and a password reset', async ({
    page,
}) => {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(false);
    await routeSetup.setupGetDefaultProjectRequest();
    const emailRequests: URL[] = [];
    await page.route('**/api/v4/public/email**', async (route) => {
        const url = new URL(route.request().url());
        emailRequests.push(url);
        // регистрация на занятую почту 409, сброс пароля проходит
        await route.fulfill({
            status: url.searchParams.get('registration') === 'true' ? 409 : 200,
        });
    });

    await page.goto('/project/default?captcha=bypass-token');
    await page.locator('.labkeeper_header .login-button').click();
    const modal = page.locator('.auth-modal');
    await modal
        .getByRole('button', { name: 'Registration', exact: true })
        .click();
    await modal
        .getByPlaceholder('Email', { exact: true })
        .fill('taken@example.com');
    await modal.getByRole('checkbox').check();
    await modal.getByRole('button', { name: 'Send code', exact: true }).click();

    await expect(modal).toContainText('User with this email already exists');
    const login = modal.getByRole('button', { name: 'Login', exact: true });
    const reset = modal.getByRole('button', {
        name: 'Forgot password?',
        exact: true,
    });
    await expect(login).toBeVisible();
    await expect(reset).toBeVisible();

    await reset.click();
    // та же почта, теперь письмо для сброса пароля
    await expect(modal.getByPlaceholder('Email', { exact: true })).toHaveValue(
        'taken@example.com'
    );
    await expect(modal).not.toContainText('already exists');
    await modal.getByRole('button', { name: 'Send code', exact: true }).click();
    await expect(modal.locator('.auth-header')).toHaveText('Enter the code');
    expect(emailRequests.at(-1)?.searchParams.get('registration')).toBe(
        'false'
    );
});

test('login from a taken email keeps the email in the login form', async ({
    page,
}) => {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(false);
    await routeSetup.setupGetDefaultProjectRequest();
    await page.route('**/api/v4/public/email**', (route) =>
        route.fulfill({ status: 409 })
    );

    await page.goto('/project/default?captcha=bypass-token');
    await page.locator('.labkeeper_header .login-button').click();
    const modal = page.locator('.auth-modal');
    await modal
        .getByRole('button', { name: 'Registration', exact: true })
        .click();
    await modal
        .getByPlaceholder('Email', { exact: true })
        .fill('taken@example.com');
    await modal.getByRole('checkbox').check();
    await modal.getByRole('button', { name: 'Send code', exact: true }).click();
    await modal.getByRole('button', { name: 'Login', exact: true }).click();

    await expect(modal.locator('input[name="username"]')).toHaveValue(
        'taken@example.com'
    );
    await expect(modal.locator('input[name="password"]')).toBeVisible();
});
