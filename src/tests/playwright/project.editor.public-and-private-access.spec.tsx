import { expect, test } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

/*
403 при получении проекта незалогиненным пользователем
 */
test('project-403-test', async ({ page }) => {
    let rejectedRequests = 0;
    const routeSetup = new RouteSetup(page);

    // Блокируем все запросы по умолчанию
    await routeSetup.setupApi(() => {
        rejectedRequests++;
    });

    // Разрешаем только необходимые запросы
    await routeSetup.setupGetUserInfoRequest(false);
    await routeSetup.setupGetProjectRequest(403, 'empty');

    // Перехватываем запрос на список файлов
    await routeSetup.setupListFilesRequest();

    await page.goto(`/project/${uuid}`);

    // Ждем загрузки страницы
    await page.waitForLoadState('domcontentloaded');

    // GH-430: гостю закрытый проект предлагает войти, отказа всплывающим сообщением нет
    await expect(
        page.getByText('The project is private. If it is yours, sign in')
    ).toBeVisible();
    await expect(page.locator('div.Toastify__toast')).toHaveCount(0);

    // Проверяем, что не было отклоненных запросов
    expect(rejectedRequests).toBe(0);
});

/*
404 при получении проекта незалогиненным пользователем
 */
test('project-404-test', async ({ page }) => {
    let rejectedRequests = 0;
    const routeSetup = new RouteSetup(page);

    // Блокируем все запросы по умолчанию
    await routeSetup.setupApi(() => {
        rejectedRequests++;
    });

    // Разрешаем только необходимые запросы
    await routeSetup.setupGetUserInfoRequest(false);
    await routeSetup.setupGetProjectRequest(404, 'empty');

    await page.goto(`/project/${uuid}`);

    // Ждем загрузки страницы
    await page.waitForLoadState('domcontentloaded');

    // ждем появления toast с ошибкой
    await expect(page.locator('div.Toastify__toast').first()).toBeVisible();

    // Проверяем, что не было отклоненных запросов
    expect(rejectedRequests).toBe(0);
});

/*
Успешная компиляция публичного проекта незалогиненным пользователем
 */
test('public-project-unauth-user-compilation-ok', async ({ page }) => {
    let rejectedRequests = 0;
    const routeSetup = new RouteSetup(page);

    // Блокируем все запросы по умолчанию
    await routeSetup.setupApi(() => {
        rejectedRequests++;
    });

    // Разрешаем только необходимые запросы
    await routeSetup.setupGetUserInfoRequest(false);
    await routeSetup.setupGetProjectRequest(
        200,
        'withTwoSegmentsBibaAndAEqualTen'
    );

    await page.goto(`/project/${uuid}`);

    // Ждем загрузки страницы
    await page.waitForLoadState('domcontentloaded');

    // Перехватываем запрос на компиляцию
    await routeSetup.setupCompileProjectRequest(
        200,
        'defaultMd',
        0,
        '# biba\n\n'
    );

    // компилируем
    await page.getByRole('button', { name: /Run/i }).click();

    // ждем, когда кнопка снова станет нажимаемой
    await page
        .getByRole('button', { name: /Run/i })
        .waitFor({ state: 'attached' });

    // проверяем, что элементы отображаются корректно
    await expect(page).toHaveScreenshot('public-compile-ok.png');

    // Проверяем, что не было отклоненных запросов
    expect(rejectedRequests).toBe(0);
});

/*
Ошибка на запрет использования файлов анонимным юзером (308)
 */
test('public-project-unauth-user-compilation-308', async ({ page }) => {
    let rejectedRequests = 0;
    const routeSetup = new RouteSetup(page);

    // Блокируем все запросы по умолчанию
    await routeSetup.setupApi(() => {
        rejectedRequests++;
    });

    // Разрешаем только необходимые запросы
    await routeSetup.setupGetUserInfoRequest(false);
    await routeSetup.setupGetProjectRequest(
        200,
        'withTwoSegmentsBibaAndAEqualTen'
    );
    await routeSetup.setupStaticCaptcha();

    await page.goto(`/project/${uuid}`);

    // Ждем загрузки страницы
    await page.waitForLoadState('domcontentloaded');

    // Перехватываем запрос на компиляцию
    await routeSetup.setupCompileProjectRequest(203, 'status203', 0, '', 308);

    // компилируем
    await page.getByRole('button', { name: /Run/i }).click();

    // ждем, когда кнопка снова станет нажимаемой
    await page
        .getByRole('button', { name: /Run/i })
        .waitFor({ state: 'attached' });

    // GH-224: окно входа говорит, зачем открылось само
    await expect(page.locator('.auth-modal__reason')).toHaveText(
        'A document with files builds after you sign in. Signing in is free'
    );

    // проверяем, что элементы отображаются корректно
    await expect(page).toHaveScreenshot('public-compile-308.png');

    // Проверяем, что не было отклоненных запросов
    expect(rejectedRequests).toBe(0);
});

/*
GH-224: окно входа с причиной высокое. На экране ноутбука оно уходило низом за
край, где его не прокрутить; теперь встаёт по центру, а что не влезло,
прокручивается внутри. На большом экране окно стоит, где стояло: 17.5vh от верха
*/
for (const [width, height] of [
    [1280, 720],
    [1366, 657],
    [1920, 1080],
] as const) {
    test(`auth-modal-with-reason-fits-the-screen-${width}x${height}`, async ({
        page,
    }) => {
        const routeSetup = new RouteSetup(page);
        await routeSetup.setupApi();
        await routeSetup.setupGetUserInfoRequest(false);
        await routeSetup.setupGetProjectRequest(
            200,
            'withTwoSegmentsBibaAndAEqualTen'
        );
        await routeSetup.setupStaticCaptcha();
        await page.setViewportSize({ width, height });
        await page.goto(`/project/${uuid}`);

        await page.getByRole('button', { name: 'Clone' }).click();
        await page.locator('.static-captcha').waitFor();

        const box = (await page.locator('.modal-contaier').boundingBox())!;
        const gapAbove = box.y;
        const gapBelow = height - (box.y + box.height);
        expect(gapAbove).toBeGreaterThanOrEqual(16);
        expect(gapBelow).toBeGreaterThanOrEqual(16);
        if (height >= 1000) {
            expect(Math.round(gapAbove)).toBe(Math.round(height * 0.175));
        } else {
            expect(Math.abs(gapAbove - gapBelow)).toBeLessThanOrEqual(1);
        }
        // последняя кнопка окна достижима
        const yandex = page.getByRole('button', { name: /yandex/i });
        await yandex.scrollIntoViewIfNeeded();
        await expect(yandex).toBeInViewport({ ratio: 1 });
    });
}

/*
Успешная компиляция публичного проекта другим пользователем
 */
test('public-project-different-user-compilation-ok', async ({ page }) => {
    let rejectedRequests = 0;
    const routeSetup = new RouteSetup(page);

    // Блокируем все запросы по умолчанию
    await routeSetup.setupApi(() => {
        rejectedRequests++;
    });

    // Разрешаем только необходимые запросы
    await routeSetup.setupGetUserInfoRequest();
    await routeSetup.setupGetProjectRequest(
        200,
        'withTwoSegmentsBibaAndAEqualTen'
    );
    await routeSetup.setupGetAllProjectsRequest();

    // Перехватываем запрос на список файлов
    await routeSetup.setupListFilesRequest();

    await page.goto(`/project/${uuid}`);

    // Ждем загрузки страницы
    await page.waitForLoadState('domcontentloaded');

    // перехватываем запрос на компиляцию
    await routeSetup.setupCompileProjectRequest(
        200,
        'defaultMd',
        0,
        '# biba\n\n'
    );

    // Открываем файловый менеджер
    await page.locator('div.file-manager-button').click();

    // компилируем
    await page.getByRole('button', { name: /Run/i }).click();

    // ждем, когда кнопка снова станет нажимаемой
    await page
        .getByRole('button', { name: /Run/i })
        .waitFor({ state: 'attached' });

    // проверяем, что элементы отображаются корректно
    await expect(page).toHaveScreenshot('different-user-public-compile-ok.png');

    // Проверяем, что не было отклоненных запросов
    expect(rejectedRequests).toBe(0);
});
