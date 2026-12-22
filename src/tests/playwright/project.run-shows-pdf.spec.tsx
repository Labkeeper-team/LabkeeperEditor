import { expect, test, type Page, type Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { Program } from '../../model/domain.ts';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-380: в новом проекте справа открыт чат агента. После «Выполнить» он
 * оставался на экране всю сборку, и казалось, что сборка ничего не делает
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
            text: 'Hello, world',
            parameters: { visible: true },
        },
    ],
    parameters: { roundStrategy: 'noRound' },
};

/** Свой LaTeX-проект; ответ сборки ждёт, пока опыт его не отпустит */
async function openProjectWithHeldCompilation(page: Page) {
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
    const held: Route[] = [];
    await page.route(`**/public/project/${uuid}/compile/pdf**`, (route) => {
        held.push(route);
    });
    await page.route('**/files/*.pdf', (route) =>
        route.fulfill({ contentType: 'application/pdf', body: pdf })
    );
    await page.goto(`/project/${uuid}`);
    await expect(page.locator('#ide-segment-0 .cm-content')).toBeVisible({
        timeout: 20000,
    });
    return {
        release: async () => {
            await expect.poll(() => held.length).toBe(1);
            await held[0].fulfill({ json: { pdfUri: '/files/result.pdf' } });
        },
    };
}

const tab = (page: Page, name: string) =>
    page.getByRole('tab', { name, exact: true });

test.use({ viewport: { width: 1360, height: 900 } });

test('«Выполнить» сразу открывает вкладку PDF, и на ней видно идущую сборку', async ({
    page,
}) => {
    const compilation = await openProjectWithHeldCompilation(page);
    await tab(page, 'AI agent').click();
    await expect(tab(page, 'AI agent')).toHaveAttribute(
        'aria-selected',
        'true'
    );

    await page.locator('.run-button').click();

    // ответа сервера ещё нет, а справа уже вкладка PDF со статусом сборки
    await expect(tab(page, 'Final document')).toHaveAttribute(
        'aria-selected',
        'true'
    );
    await expect(page.getByText('Building the document…')).toBeVisible();

    await compilation.release();
    await expect(page.locator('[data-pdf-page="0"] canvas')).toBeVisible();
    await expect(page.getByText('Building the document…')).toHaveCount(0);
});

test('пересборка поверх старого PDF показывает статус над ним', async ({
    page,
}) => {
    const compilation = await openProjectWithHeldCompilation(page);
    await page.locator('.run-button').click();
    // настоящая сборка идёт дольше секунды, на которую нажатие блокирует кнопку:
    // собрать снова можно сразу после ответа
    await page.waitForTimeout(1200);
    await compilation.release();
    await expect(page.locator('[data-pdf-page="0"] canvas')).toBeVisible();

    // вторая сборка: ответ снова держим
    const second: Route[] = [];
    await page.unroute(`**/public/project/${uuid}/compile/pdf**`);
    await page.route(`**/public/project/${uuid}/compile/pdf**`, (route) => {
        second.push(route);
    });
    await tab(page, 'AI agent').click();
    await page.locator('.run-button').click();

    await expect(tab(page, 'Final document')).toHaveAttribute(
        'aria-selected',
        'true'
    );
    await expect(page.getByRole('status')).toContainText(
        'Building the document…'
    );
    await expect(page.locator('[data-pdf-page="0"] canvas')).toBeVisible();

    await expect.poll(() => second.length).toBe(1);
    // первая сборка через секунду снимала признак и у второй: статус держится
    // всё время, пока ответа нет
    await page.waitForTimeout(1500);
    await expect(page.locator('.pdf-compile-status')).toBeVisible();
    await second[0].fulfill({ json: { pdfUri: '/files/result.pdf' } });
    await expect(page.locator('.pdf-compile-status')).toHaveCount(0, {
        timeout: 5000,
    });
});
