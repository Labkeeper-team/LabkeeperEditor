import { expect, test, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-430: владелец без входа видел отказ на своём же проекте и уходил. Гостю
 * закрытый проект предлагает войти, а после входа открывается сам
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

const PROGRAM = {
    segments: [
        {
            id: 1,
            type: 'latex' as const,
            text: 'Мой диплом',
            parameters: { visible: true },
        },
    ],
    parameters: { roundStrategy: 'noRound' as const },
};

/** Проект закрыт, пока не вошли. Капча отдаёт токен сразу */
async function openClosedProject(page: Page, path = `/project/${uuid}`) {
    const routeSetup = new RouteSetup(page);
    routeSetup.setupLatexProject();
    let signedIn = false;
    await routeSetup.setupGetProjectRequest(200, 'default', PROGRAM);
    await page.route(`**/public/project/${uuid}/get**`, (route) =>
        signedIn ? route.fallback() : route.fulfill({ status: 403, json: {} })
    );
    await routeSetup.setupGetUserInfoRequest(true);
    await page.route('**/public/user-info**', (route) =>
        signedIn
            ? route.fallback()
            : route.fulfill({ json: { isAuthenticated: false } })
    );
    await page.route('**/sec/formlogin**', (route) => {
        signedIn = true;
        return route.fulfill({ status: 200, json: {} });
    });
    await page.route(
        'https://smartcaptcha.cloud.yandex.ru/captcha.js*',
        (route) =>
            route.fulfill({
                contentType: 'text/javascript',
                body: `window.smartCaptcha = {
                    render: () => 1,
                    subscribe: (id, event, fn) => {
                        if (event === 'success') setTimeout(() => fn('token'), 0);
                        return () => {};
                    },
                    destroy() {}, reset() {}, execute() {}, showError() {},
                    setTheme() {}, getResponse: () => 'token',
                };
                window.__onSmartCaptchaReady?.();`,
            })
    );
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    await routeSetup.acceptCrossBorderConsentLocally();
    await page.goto(path);
}

const closed = (page: Page) =>
    page.getByText('The project is private. If it is yours, sign in');

for (const [device, viewport] of [
    ['компьютер', { width: 1360, height: 900 }],
    ['телефон', { width: 390, height: 844 }],
] as const) {
    test.describe(device, () => {
        test.use({ viewport });

        test('гость входит с экрана закрытого проекта, и проект открывается', async ({
            page,
        }) => {
            await openClosedProject(page);
            await expect(closed(page)).toBeVisible({ timeout: 20000 });
            // отказ не повторяется всплывающим сообщением
            await expect(page.locator('.Toastify__toast')).toHaveCount(0);

            await page
                .locator('.ide-loading-icon-with-text')
                .getByRole('button', { name: 'Login' })
                .click();
            const form = page.locator('.modal-container-overlay');
            await form.getByPlaceholder('Login').fill('owner@example.com');
            await form.getByPlaceholder('Password').fill('secret');
            await form
                .getByRole('button', { name: 'Login', exact: true })
                .click();

            await expect(closed(page)).toHaveCount(0);
            await expect(page).toHaveURL(new RegExp(`/project/${uuid}`));
            await expect(page.locator('#ide-segment-0')).toContainText(
                'Мой диплом'
            );
        });
    });
}

test('ссылка на агентский режим закрытого проекта тоже зовёт войти', async ({
    page,
}) => {
    await openClosedProject(page, `/project/${uuid}/agent`);
    await expect(closed(page)).toBeVisible({ timeout: 20000 });
});

test('вошедшему без доступа ответ прежний', async ({ page }) => {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.setupGetProjectRequest(403);
    await routeSetup.setupGetAllProjectsRequest();
    await page.goto(`/project/${uuid}`);
    const refusal = page.locator('.ide-loading-icon-with-text');
    await expect(refusal).toContainText(
        "You don't have enough rights to view the project",
        { timeout: 20000 }
    );
    await expect(refusal.getByRole('button')).toHaveCount(0);
});
