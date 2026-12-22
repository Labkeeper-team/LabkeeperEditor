import { expect, test } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';
import type { Program } from '../../model/domain.ts';

/**
 * GH-398: запрос о пользователе упал, и редактор уводил с проекта на пустую
 * страницу /, а адрес проекта терялся. Повторить было нечем
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';
const PROGRAM: Program = {
    segments: [
        { id: 1, type: 'md', text: 'текст', parameters: { visible: true } },
    ],
    parameters: { roundStrategy: 'noRound' },
};

test('сбой запроса о пользователе оставляет адрес проекта и даёт «Повторить»', async ({
    page,
}) => {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    await routeSetup.setupGetProjectRequest(200, 'default', PROGRAM);
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    // первый ответ о пользователе падает, как от стороннего скрипта в браузере
    let failed = false;
    await page.route('**/api/v4/public/user-info**', async (route) => {
        if (failed) {
            await route.fallback();
            return;
        }
        failed = true;
        await route.fulfill({ status: 500, body: '' });
    });

    await page.goto(`/project/${uuid}`);

    const screen = page.locator('.startup-failure');
    await expect(screen).toBeVisible({ timeout: 20_000 });
    await expect(screen).toContainText('The editor could not load');
    await expect(screen).not.toContainText('internet');
    expect(new URL(page.url()).pathname).toBe(`/project/${uuid}`);

    await screen.getByRole('button', { name: 'Retry' }).click();

    await expect(page.locator('#ide-segment-0 .cm-content')).toBeVisible({
        timeout: 20_000,
    });
    await expect(screen).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(`/project/${uuid}`);
});
