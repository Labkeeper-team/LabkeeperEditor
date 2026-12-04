import { expect, test, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-307, GH-299: на телефоне стрелки «к коду» и «к PDF» без собранного PDF
 * были выключены, но выглядели рабочими, и нажатие ничего не делало
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
});

async function openNeverCompiledLatex(page: Page) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    routeSetup.setupLatexProject();
    routeSetup.setupNeverCompiledProject();
    await routeSetup.setupGetProjectRequest(200, 'default', {
        segments: [
            {
                id: 1,
                type: 'latex',
                text: 'Hello',
                parameters: { visible: true },
            },
        ],
        parameters: { roundStrategy: 'noRound' },
    });
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    await page.goto(`/project/${uuid}`);
    // несобранный проект сам уводит телефон на агента, когда доедут файлы:
    // переключать экраны раньше нельзя, иначе старт уведёт обратно
    await expect(page.locator('.mobile-view-switcher-bar__label')).toHaveText(
        'AI agent',
        { timeout: 20000 }
    );
}

const screen = (page: Page) => page.locator('.mobile-view-switcher-bar__label');
const toCode = (page: Page) =>
    page
        .locator('.viewer-header')
        .getByRole('button', { name: 'Go to source' });
const toPdf = (page: Page) =>
    page.locator('.ide-header').getByRole('button', { name: 'Go to PDF' });
const noPdfToast = (page: Page) =>
    page
        .locator('.Toastify__toast')
        .filter({ hasText: 'Compile the project to sync with the PDF.' });

async function showScreen(page: Page, name: string) {
    await page.locator('.mobile-view-switcher-bar__toggle').click();
    await page.getByRole('option', { name, exact: true }).click();
    await expect(screen(page)).toHaveText(name);
}

test('стрелка «к коду» с экрана агента уводит к коду и без PDF', async ({
    page,
}) => {
    await openNeverCompiledLatex(page);
    // несобранный проект открывается на агенте
    await expect(screen(page)).toHaveText('AI agent');

    await toCode(page).click();

    await expect(screen(page)).toHaveText('Editor');
    await expect(page.locator('#ide-segment-0')).toBeVisible();
    // с экрана агента человек и не ждал места из PDF: объяснять нечего
    await expect(noPdfToast(page)).toHaveCount(0);
});

test('стрелка «к коду» с экрана PDF без сборки объясняет и уводит к коду', async ({
    page,
}) => {
    await openNeverCompiledLatex(page);
    await showScreen(page, 'PDF');

    await toCode(page).click();

    await expect(noPdfToast(page)).toBeVisible();
    await expect(screen(page)).toHaveText('Editor');
});

test('стрелка «к PDF» без сборки приглушена и объясняет, что PDF нет', async ({
    page,
}) => {
    await openNeverCompiledLatex(page);
    await showScreen(page, 'Editor');

    await expect(toPdf(page)).toHaveClass(/synctex-button--disabled/);
    await toPdf(page).click();

    await expect(noPdfToast(page)).toBeVisible();
    await expect(screen(page)).toHaveText('Editor');
});

// GH-307: кто работает одним агентом, возвращается к нему с экрана PDF одной кнопкой
test('с экрана PDF одна кнопка возвращает к агенту', async ({ page }) => {
    await openNeverCompiledLatex(page);
    await showScreen(page, 'PDF');

    await page.getByRole('button', { name: 'Open the AI agent' }).click();

    await expect(screen(page)).toHaveText('AI agent');
    await expect(page.locator('.agent-chat')).toBeVisible();
    // на экране агента кнопки к нему нет
    await expect(
        page.getByRole('button', { name: 'Open the AI agent' })
    ).toHaveCount(0);
});
