import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { Program } from '../../model/domain.ts';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-315: после сборки с ошибками «Сохранить PDF» скачивал неполный PDF без
 * слова. С телефона ошибок рядом с PDF не видно, и такой документ уносили
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';
const pdf = readFileSync(
    new URL('./fixtures/pdf-links-selection.pdf', import.meta.url)
);

const PROGRAM: Program = {
    segments: [
        {
            id: 1,
            type: 'latex',
            text: '\\begin{tikzpicture}\n\\draw (0,0) rectangle (1,1);\n\\end{tikzpicture}',
            parameters: { visible: true },
        },
    ],
    parameters: { roundStrategy: 'noRound' },
};

// ответ сервера сборки на TikZ без \usepackage{tikz}
const ERRORS = [
    {
        code: 700,
        payload: {
            segmentId: 1,
            line: 1,
            latexErrorMessage: 'Undefined control sequence.',
        },
    },
    {
        code: 700,
        payload: {
            segmentId: 1,
            line: 0,
            latexErrorMessage:
                'LaTeX Error: Environment tikzpicture undefined.',
        },
    },
];

async function openProject(page: Page, withErrors: boolean) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    routeSetup.setupLatexProject();
    await routeSetup.setupGetProjectRequest(200, 'default', PROGRAM);
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    // кадры, которые страница прислала в сокет агента
    const received = await routeSetup.setupAgentSocket([]);
    await page.route(`**/public/project/${uuid}/compile/pdf**`, (route) =>
        route.fulfill(
            withErrors
                ? {
                      status: 203,
                      json: {
                          errors: ERRORS,
                          unfinishedPdfUri: '/files/unfinished.pdf',
                      },
                  }
                : { json: { pdfUri: '/files/result.pdf' } }
        )
    );
    await page.route('**/files/*.pdf', (route) =>
        route.fulfill({ contentType: 'application/pdf', body: pdf })
    );
    await page.goto(`/project/${uuid}`);
    // на телефоне несобранный проект открывается на агенте: к коду переходим сами
    const switcher = page.locator('.mobile-view-switcher-bar__toggle');
    if ((page.viewportSize()?.width ?? 0) < 768) {
        await switcher.click();
        await page.getByRole('option', { name: 'Editor', exact: true }).click();
    }
    await expect(page.locator('#ide-segment-0 .cm-content')).toBeVisible({
        timeout: 20000,
    });
    return { received };
}

const saveButton = (page: Page) =>
    page.getByRole('button', { name: 'Save to PDF' });
const warning = (page: Page) => page.getByRole('alertdialog');

test.describe('на компьютере', () => {
    test.use({ viewport: { width: 1360, height: 900 } });

    test('после сборки с ошибками сначала предупреждение, потом скачивание', async ({
        page,
    }) => {
        await openProject(page, true);
        await page.locator('.run-button').click();
        await expect(saveButton(page)).toBeEnabled();

        await saveButton(page).click();

        await expect(warning(page)).toContainText(
            'The PDF was built with errors (2) and may be incomplete'
        );
        // первая ошибка та же, что первой стоит в панели ошибок
        await expect(warning(page)).toContainText('Segment №1, line 1');
        await expect(warning(page)).toContainText(
            'LaTeX Error: Environment tikzpicture undefined.'
        );
        const download = page.waitForEvent('download');
        await warning(page)
            .getByRole('button', { name: 'Save anyway' })
            .click();
        expect((await download).suggestedFilename()).toBe('result.pdf');
        await expect(warning(page)).toHaveCount(0);
    });

    // GH-421: PDF собран до последней правки, и скачивалась старая версия
    test('документ изменился после сборки: собрать и сохранить или как есть', async ({
        page,
    }) => {
        await openProject(page, false);
        await page.locator('.run-button').click();
        await expect(saveButton(page)).toBeEnabled();
        // сразу после сборки вопросов нет
        let download = page.waitForEvent('download');
        await saveButton(page).click();
        await download;

        await page.locator('#ide-segment-0 .cm-content').click();
        await page.keyboard.type('x');
        await saveButton(page).click();
        await expect(warning(page)).toContainText(
            'The document has changed since the last build'
        );
        download = page.waitForEvent('download');
        await warning(page).getByRole('button', { name: 'Save as is' }).click();
        await download;

        await saveButton(page).click();
        const built = page.waitForRequest('**/compile/pdf**');
        download = page.waitForEvent('download');
        await warning(page)
            .getByRole('button', { name: 'Build and save' })
            .click();
        await built;
        expect((await download).suggestedFilename()).toBe('result.pdf');
        await expect(warning(page)).toHaveCount(0);
    });

    // сборка прошла, а PDF молча не скачивался
    test('набранное во время «собрать и сохранить» скачиванию не мешает', async ({
        page,
    }) => {
        await openProject(page, false);
        await page.locator('.run-button').click();
        await expect(saveButton(page)).toBeEnabled();
        const code = page.locator('#ide-segment-0 .cm-content');
        await code.click();
        await page.keyboard.type('x');
        let release = () => {};
        const released = new Promise<void>((resolve) => (release = resolve));
        await page.route(
            `**/public/project/${uuid}/compile/pdf**`,
            async (route) => {
                await released;
                await route.fulfill({ json: { pdfUri: '/files/next.pdf' } });
            }
        );
        await saveButton(page).click();
        const built = page.waitForRequest('**/compile/pdf**');
        const download = page.waitForEvent('download');
        await warning(page)
            .getByRole('button', { name: 'Build and save' })
            .click();
        await built;
        await code.click();
        await page.keyboard.type('y');
        release();
        expect((await download).suggestedFilename()).toBe('result.pdf');
        // набранное в этот PDF не попало, и следующее сохранение об этом скажет
        await expect(saveButton(page)).toBeEnabled();
        await saveButton(page).click();
        await expect(warning(page)).toContainText(
            'The document has changed since the last build'
        );
    });

    // GH-407: обрыв связи проходил молча, и кнопку жали снова и снова
    test('скачивание, которое не удалось, объясняется, а кнопка ждёт конца', async ({
        page,
    }) => {
        await openProject(page, false);
        await page.locator('.run-button').click();
        await expect(page.locator('[data-pdf-page]').first()).toBeAttached();
        let requests = 0;
        let release = () => {};
        const released = new Promise<void>((resolve) => (release = resolve));
        await page.route('**/files/*.pdf', async (route) => {
            requests += 1;
            await released;
            await route.abort('internetdisconnected');
        });
        await saveButton(page).click();
        await expect(saveButton(page)).toBeDisabled();
        release();
        await expect(page.locator('.Toastify__toast')).toContainText(
            'Could not download the PDF, check the connection'
        );
        await expect(saveButton(page)).toBeEnabled();
        expect(requests).toBe(1);
    });

    test('во время сборки прошлый PDF не скачать', async ({ page }) => {
        await openProject(page, false);
        await page.locator('.run-button').click();
        await expect(saveButton(page)).toBeEnabled();
        let release = () => {};
        const released = new Promise<void>((resolve) => (release = resolve));
        await page.route(
            `**/public/project/${uuid}/compile/pdf**`,
            async (route) => {
                await released;
                await route.fulfill({ json: { pdfUri: '/files/next.pdf' } });
            }
        );
        await page.locator('.run-button').click();
        await expect(saveButton(page)).toBeDisabled();
        release();
        await expect(saveButton(page)).toBeEnabled();
    });

    // GH-374: кнопка обещает исправление, и запрос уходит сам, без второго нажатия
    test('исправить с агентом сразу отправляет ошибки агенту', async ({
        page,
    }) => {
        const { received } = await openProject(page, true);
        await page.locator('.run-button').click();
        await expect(saveButton(page)).toBeEnabled();
        await saveButton(page).click();

        await warning(page)
            .getByRole('button', { name: 'Fix with the agent' })
            .click();

        await expect(warning(page)).toHaveCount(0);
        await expect.poll(() => received.length).toBe(1);
        expect(received[0]).toMatchObject({ type: 'startAgent' });
        expect(String(received[0].prompt)).toContain(
            'Environment tikzpicture undefined'
        );
        // запрос уже в ленте, а не в поле
        await expect(page.locator('.agent-chat')).toContainText(
            'Environment tikzpicture undefined'
        );
        await expect(page.locator('#agent-chat-field')).not.toContainText(
            'Environment tikzpicture undefined'
        );
    });

    test('в агентском режиме показать ошибки ведёт в полный редактор', async ({
        page,
    }) => {
        await openProject(page, true);
        await page.locator('.run-button').click();
        await expect(saveButton(page)).toBeEnabled();
        await page.keyboard.press('Control+Alt+I');
        await expect(page.locator('.agent-mode-pane')).toBeVisible();

        await saveButton(page).click();
        await warning(page)
            .getByRole('button', { name: 'Show errors' })
            .click();

        await expect(page).toHaveURL(`/project/${uuid}`);
        await expect(
            page.locator('.problem-list-container-expanded')
        ).toContainText('Environment tikzpicture undefined');
    });

    test('после чистой сборки PDF скачивается сразу', async ({ page }) => {
        await openProject(page, false);
        await page.locator('.run-button').click();
        await expect(saveButton(page)).toBeEnabled();

        const download = page.waitForEvent('download');
        await saveButton(page).click();

        expect((await download).suggestedFilename()).toBe('result.pdf');
        await expect(warning(page)).toHaveCount(0);
    });
});

test.describe('на телефоне', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('показать ошибки ведёт к раскрытой панели ошибок', async ({
        page,
    }) => {
        await openProject(page, true);
        await page.locator('.run-button').click();
        // сборка на телефоне сама уводит на экран PDF
        await expect(
            page.locator('.mobile-view-switcher-bar__label')
        ).toHaveText('PDF');
        await saveButton(page).click();

        await warning(page)
            .getByRole('button', { name: 'Show errors' })
            .click();

        await expect(
            page.locator('.mobile-view-switcher-bar__label')
        ).toHaveText('Editor');
        await expect(
            page.locator('.problem-list-container-expanded')
        ).toContainText('Environment tikzpicture undefined');
    });
});

/** GH-287: на телефоне файл, собранный скриптом, терялся молча */
const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const help = (page: Page) =>
    page.getByRole('dialog', { name: 'The PDF is ready' });

const showOnPhone = async (page: Page, view: 'Editor' | 'PDF') => {
    await page.locator('.mobile-view-switcher-bar__toggle').click();
    await page.getByRole('option', { name: view, exact: true }).click();
};

async function buildOnPhone(page: Page) {
    await openProject(page, false);
    await page.locator('.run-button').click();
    await expect(page.locator('.mobile-view-switcher-bar__label')).toHaveText(
        'PDF'
    );
    await expect(saveButton(page)).toBeEnabled();
}

test.describe('браузер телефона', () => {
    test.use({
        viewport: { width: 390, height: 844 },
        userAgent: `${IPHONE} Version/18.1 Mobile/15E148 Safari/604.1`,
    });

    test('PDF открывается по своей ссылке прямо в нажатии', async ({
        page,
    }) => {
        await buildOnPhone(page);
        const popup = page.waitForEvent('popup');
        await saveButton(page).click();
        expect(new URL((await popup).url()).pathname).toBe('/files/result.pdf');
        await expect(help(page)).toHaveCount(0);
    });

    test('вкладку открыть не дали: ссылка в окне', async ({ page }) => {
        await buildOnPhone(page);
        await page.evaluate(() => {
            window.open = () => null;
        });
        await saveButton(page).click();
        const link = help(page).getByRole('link', { name: 'Open PDF' });
        await expect(link).toHaveAttribute('href', /\/files\/result\.pdf$/);
        await expect(link).toHaveAttribute('target', '_blank');
        // окно целиком на экране телефона
        await expect(help(page)).toBeInViewport({ ratio: 1 });
    });

    test('после «собрать и сохранить» нажатие уже кончилось: сразу ссылка', async ({
        page,
    }) => {
        await buildOnPhone(page);
        await showOnPhone(page, 'Editor');
        await page.locator('#ide-segment-0 .cm-content').click();
        await page.keyboard.type('x');
        await showOnPhone(page, 'PDF');
        await saveButton(page).click();
        await warning(page)
            .getByRole('button', { name: 'Build and save' })
            .click();
        await expect(
            help(page).getByRole('link', { name: 'Open PDF' })
        ).toBeVisible();
    });
});

test.describe('встроенный браузер приложения', () => {
    test.use({
        viewport: { width: 390, height: 844 },
        userAgent: `${IPHONE} GSA/390.0 Mobile/15E148 Safari/604.1`,
        permissions: ['clipboard-read', 'clipboard-write'],
    });

    test('совет открыть в Safari или Chrome и ссылка в буфере', async ({
        page,
    }) => {
        await buildOnPhone(page);
        await saveButton(page).click();
        await expect(help(page)).toContainText(
            'paste it into Safari or Chrome'
        );
        await help(page).getByRole('button', { name: 'Copy link' }).click();
        await expect(page.locator('.Toastify__toast')).toContainText(
            'Link copied'
        );
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
            new URL('/files/result.pdf', page.url()).href
        );
    });
});
