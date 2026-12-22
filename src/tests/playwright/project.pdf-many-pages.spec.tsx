import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { Program } from '../../model/domain.ts';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-381: просмотрщик рисовал все страницы целиком и только потом снимал
 * заставку «Загрузка PDF…». На 150 страницах гость ждал и закрывал вкладку
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';
// 150 страниц A4, на каждой строка «Page N»
const pdf = readFileSync(new URL('./fixtures/many-pages.pdf', import.meta.url));
const PAGES = 150;

const PROGRAM: Program = {
    segments: [
        {
            id: 1,
            type: 'latex',
            text: 'Long document',
            parameters: { visible: true },
        },
    ],
    parameters: { roundStrategy: 'noRound' },
};

async function buildLongDocument(page: Page) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    routeSetup.setupLatexProject();
    await routeSetup.setupGetProjectRequest(200, 'default', PROGRAM);
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    await page.route(`**/public/project/${uuid}/compile/pdf**`, (route) =>
        route.fulfill({ json: { pdfUri: '/files/long.pdf' } })
    );
    await page.route('**/files/long.pdf', (route) =>
        route.fulfill({ contentType: 'application/pdf', body: pdf })
    );
    await page.goto(`/project/${uuid}`);
    await expect(page.locator('#ide-segment-0 .cm-content')).toBeVisible({
        timeout: 20000,
    });
    await page.locator('.run-button').click();
}

const scroller = (page: Page) => page.locator('.pdf-result-scroll');
const canvasCount = (page: Page) =>
    page.locator('.pdf-result-scroll [data-pdf-page] canvas').count();

test.use({ viewport: { width: 1360, height: 900 } });

test('длинный PDF: заставка уходит после первых страниц, остальные рисуются у экрана', async ({
    page,
}) => {
    await buildLongDocument(page);

    await expect(page.locator('[data-pdf-page="0"] canvas')).toBeVisible();
    await expect(page.getByText('Loading PDF…')).toHaveCount(0);
    // места есть у всех страниц, а холсты только у экрана
    await expect(
        page.locator('.pdf-result-scroll [data-pdf-page]')
    ).toHaveCount(PAGES);
    expect(await canvasCount(page)).toBeLessThan(20);
    // место страницы той же высоты, что и нарисованная: прокрутка не прыгает
    const heights = await page
        .locator('.pdf-result-scroll [data-pdf-page]')
        .evaluateAll((nodes) => [
            ...new Set(nodes.map((node) => (node as HTMLElement).offsetHeight)),
        ]);
    expect(heights).toHaveLength(1);

    // конец документа: последняя страница рисуется, первые отдают память
    await scroller(page).evaluate((node) => {
        node.scrollTop = node.scrollHeight;
    });
    await expect(
        page.locator(`[data-pdf-page="${PAGES - 1}"] canvas`)
    ).toBeVisible();
    await expect(page.locator('[data-pdf-page="0"] canvas')).toHaveCount(0);
    expect(await canvasCount(page)).toBeLessThan(20);

    // середина документа
    await scroller(page).evaluate((node) => {
        node.scrollTop = node.scrollHeight / 2;
    });
    await expect(page.locator('[data-pdf-page="74"] canvas')).toBeVisible();
});

test('длинный PDF: текст всех страниц доступен поиску браузера', async ({
    page,
}) => {
    await buildLongDocument(page);
    await expect(page.getByText('Loading PDF…')).toHaveCount(0);

    // слои текста дорисовываются фоном и без прокрутки
    await expect(
        page.locator(`[data-pdf-page="${PAGES - 1}"] .textLayer`)
    ).toContainText(`Page ${PAGES}`, { timeout: 30_000 });
    expect(await canvasCount(page)).toBeLessThan(20);
});
