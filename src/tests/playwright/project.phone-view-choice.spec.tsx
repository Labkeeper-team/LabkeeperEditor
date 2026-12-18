import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * Какой экран показать при открытии, приложение решает, когда придёт проект,
 * а у LaTeX без PDF ещё и его файлы. Переключатель экранов работает раньше, и
 * выбор, сделанный за время загрузки, терялся: телефон уходил на агента или PDF
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';
const pdf = readFileSync(
    new URL('./fixtures/pdf-links-selection.pdf', import.meta.url)
);

const project = (compiled: boolean) => ({
    projectId: uuid,
    userId: 1,
    title: 'Default Project',
    lastModified: '2026-12-15T10:00:00Z',
    isPublic: false,
    program: {
        segments: [
            {
                id: 1,
                type: 'latex',
                text: 'Текст',
                parameters: { visible: true },
            },
        ],
        parameters: { roundStrategy: 'noRound' },
    },
    projectType: 'latex',
    ...(compiled ? { lastPdf: '/files/result.pdf' } : {}),
});

/** Ответ на этот запрос придержан, пока тест его не отпустит */
const HELD = {
    'сам проект': '/get',
    'список файлов': '/file/list',
    'правки агента': '/hunk',
} as const;

/** GH-365: ответ о пользователе приходит раньше проекта, его придерживает опыт «Files» */
const HELD_USER_INFO = { 'ответ о пользователе': '/user-info' } as const;

async function openWhileLoading(
    page: Page,
    compiled: boolean,
    held: keyof typeof HELD | keyof typeof HELD_USER_INFO,
    path = `/project/${uuid}`
) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupListHunksRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    for (const url of [`${uuid}/get`, 'default']) {
        await page.route(`**/public/project/${url}**`, (route) =>
            route.fulfill({ json: project(compiled) })
        );
    }
    await page.route('**/files/*.pdf', (route) =>
        route.fulfill({ contentType: 'application/pdf', body: pdf })
    );

    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    const suffix = path.endsWith('/default')
        ? '/default'
        : { ...HELD, ...HELD_USER_INFO }[held];
    const isHeld = (url: URL) =>
        url.pathname.startsWith('/api/') && url.pathname.endsWith(suffix);
    // только запрос API: адрес самой страницы /project/default тоже кончается на /default
    const asked = page.waitForRequest((request) =>
        isHeld(new URL(request.url()))
    );
    await page.route(isHeld, async (route) => {
        await released;
        await route.fallback();
    });
    // после правок агента приложение спрашивает список проектов: экран уже выбран
    const opened = page.waitForResponse('**/public/project/all**');
    await page.goto(path);
    await asked;

    return async () => {
        release();
        await opened;
    };
}

const label = (page: Page) => page.locator('.mobile-view-switcher-bar__label');

async function choose(page: Page, view: string) {
    await page.locator('.mobile-view-switcher-bar__toggle').click();
    await page.getByRole('option', { name: view, exact: true }).click();
    await expect(label(page)).toHaveText(view);
}

/** Экран не должен смениться и чуть позже, когда доедут эффекты страницы */
async function expectStays(page: Page, view: string) {
    await page.waitForTimeout(500);
    await expect(label(page)).toHaveText(view);
}

test.describe('телефон', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    for (const held of Object.keys(HELD) as (keyof typeof HELD)[]) {
        test(`несобранный проект оставляет выбранный экран: ещё едет ${held}`, async ({
            page,
        }) => {
            const finishLoading = await openWhileLoading(page, false, held);
            await choose(page, 'Editor');

            await finishLoading();

            await expectStays(page, 'Editor');
            await expect(
                page.locator('#ide-segment-0 .cm-content')
            ).toBeVisible();
        });
    }

    test('собранный проект не уводит с выбранного экрана на PDF', async ({
        page,
    }) => {
        const finishLoading = await openWhileLoading(page, true, 'сам проект');
        await choose(page, 'Editor');

        await finishLoading();

        await expectStays(page, 'Editor');
    });

    test('проект по умолчанию тоже оставляет выбранный экран', async ({
        page,
    }) => {
        const finishLoading = await openWhileLoading(
            page,
            true,
            'сам проект',
            '/project/default'
        );
        await choose(page, 'Files');

        await finishLoading();

        await expect(page).toHaveURL(`/project/${uuid}`);
        await expectStays(page, 'Files');
    });

    // GH-365: до ответа о пользователе isAuthenticated ложно и у вошедшего. Выбор
    // «Files» ждёт ответа: вошедшему файлы без окна входа
    test('вошедший, выбравший Files до ответа о себе, попадает в файлы', async ({
        page,
    }) => {
        const finishLoading = await openWhileLoading(
            page,
            true,
            'ответ о пользователе'
        );
        await page.locator('.mobile-view-switcher-bar__toggle').click();
        await page.getByRole('option', { name: 'Files', exact: true }).click();

        await finishLoading();

        await expectStays(page, 'Files');
        await expect(page.locator('.auth-modal')).toHaveCount(0);
    });

    for (const { compiled, view } of [
        { compiled: false, view: 'AI agent' },
        { compiled: true, view: 'PDF' },
    ]) {
        test(`без выбора проект сам открывается на экране ${view}`, async ({
            page,
        }) => {
            const finishLoading = await openWhileLoading(
                page,
                compiled,
                'сам проект'
            );

            await finishLoading();

            await expectStays(page, view);
        });
    }

    test('адрес агентского режима за выбор экрана не считается', async ({
        page,
    }) => {
        const finishLoading = await openWhileLoading(
            page,
            true,
            'сам проект',
            `/project/${uuid}/agent`
        );
        // адрес уже заменён на обычный, значит экран агента уже выбран
        await expect(page).toHaveURL(`/project/${uuid}`);

        await finishLoading();

        await expectStays(page, 'PDF');
    });

    test('выбор не переходит на проект, открытый следующим', async ({
        page,
    }) => {
        const finishLoading = await openWhileLoading(page, true, 'сам проект');
        await finishLoading();
        await expect(label(page)).toHaveText('PDF');
        await choose(page, 'Editor');

        await page.locator('.header-menu-select .select-header').click();
        await page
            .getByRole('listitem')
            .filter({ hasText: /^My projects$/ })
            .click();
        await expect(page).toHaveURL('/projects');
        await page.getByText('Тестовый проект').first().click();

        await expect(page).toHaveURL(`/project/${uuid}`);
        await expect(label(page)).toHaveText('PDF');
    });
});

test('на компьютере остаётся вкладка, выбранная за время загрузки', async ({
    page,
}) => {
    const finishLoading = await openWhileLoading(page, false, 'список файлов');
    const documentTab = page.getByRole('tab', { name: 'Final document' });
    await documentTab.click();

    await finishLoading();

    await page.waitForTimeout(500);
    await expect(documentTab).toHaveAttribute('aria-selected', 'true');
});

// GH-365: «Файлы» у гостя открывали окно входа и всё равно уводили на пустой экран файлов
test.describe('guest taps Files on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('the login opens and the screen stays where it was', async ({
        page,
    }) => {
        const routeSetup = new RouteSetup(page);
        await routeSetup.setupGetUserInfoRequest(false);
        await page.route('**/public/project/default**', (route) =>
            route.fulfill({ json: project(false) })
        );
        await page.goto('/project/default');
        const toggle = page.locator('.mobile-view-switcher-bar__toggle');
        await toggle.click();
        await page.getByRole('option', { name: 'Editor' }).click();
        await expect(toggle).toHaveText('Editor');

        await toggle.click();
        await page.getByRole('option', { name: 'Files' }).click();

        const modal = page.locator('.auth-modal');
        await expect(modal).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(modal).toHaveCount(0);
        await expect(toggle).toHaveText('Editor');
        // у гостя пустая программа: на экране редактора кнопки добавления
        await expect(page.locator('.ide-container')).toBeVisible();
    });

    test('before the server says it is a guest, Files still ends in the login', async ({
        page,
    }) => {
        const routeSetup = new RouteSetup(page);
        await routeSetup.setupGetUserInfoRequest(false);
        await page.route('**/public/project/default**', (route) =>
            route.fulfill({ json: project(false) })
        );
        let release: () => void = () => {};
        const released = new Promise<void>((resolve) => (release = resolve));
        const asked = page.waitForRequest('**/public/user-info**');
        await page.route('**/public/user-info**', async (route) => {
            await released;
            await route.fallback();
        });
        await page.goto('/project/default');
        await asked;
        const toggle = page.locator('.mobile-view-switcher-bar__toggle');
        await toggle.click();
        await page.getByRole('option', { name: 'Files' }).click();

        release();

        const modal = page.locator('.auth-modal');
        await expect(modal).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(modal).toHaveCount(0);
        await expect(toggle).not.toHaveText('Files');
    });
});
