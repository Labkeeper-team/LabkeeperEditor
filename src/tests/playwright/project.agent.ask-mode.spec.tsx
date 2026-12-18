import { expect, test, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-358: на узком экране у кнопки режима нет подписи, и включённый «Вопрос»
 * был виден только по маленькой круглой иконке. Теперь над полем плашка с
 * возвратом в «Агент» в одно касание, а режим есть и в настройках агента
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

async function openChat(page: Page) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    await routeSetup.setupGetProjectRequest();
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    const sent = await routeSetup.setupAgentSocket([]);
    await page.goto(`/project/${uuid}`);
    await page.waitForLoadState('domcontentloaded');
    if ((page.viewportSize()?.width ?? 0) <= 767) {
        await page.locator('.mobile-view-switcher-bar__toggle').click();
        await page.getByRole('option', { name: 'AI agent' }).click();
    } else {
        await page.getByRole('tab', { name: 'AI agent' }).click();
    }
    await page.locator('.agent-chat__field').waitFor();
    return sent;
}

const banner = (page: Page) => page.locator('.agent-chat__ask-banner');
const modeButton = (page: Page) => page.locator('.agent-chat__mode');

for (const width of [360, 412]) {
    test.describe(`phone ${width}px`, () => {
        test.use({
            viewport: { width, height: 800 },
            hasTouch: true,
            isMobile: async ({ browserName }, provide) =>
                provide(browserName !== 'firefox'),
        });

        test('ask mode is named in text and goes back in one tap', async ({
            page,
        }) => {
            await openChat(page);
            await expect(banner(page)).toHaveCount(0);

            await modeButton(page).tap();

            await expect(banner(page)).toBeVisible();
            await expect(banner(page)).toContainText(
                'Ask mode: the agent only answers and does not change the project'
            );
            // подпись на кнопке по-прежнему спрятана, говорит плашка
            await expect(page.locator('.agent-chat__mode-label')).toBeHidden();

            await banner(page)
                .getByRole('button', { name: 'Switch to Agent' })
                .tap();

            await expect(banner(page)).toHaveCount(0);
            await expect(modeButton(page)).not.toHaveClass(
                /agent-chat__mode--ask/
            );
        });

        test('the prompt sent after going back runs as the agent', async ({
            page,
        }) => {
            const sent = await openChat(page);
            await modeButton(page).tap();
            await banner(page)
                .getByRole('button', { name: 'Switch to Agent' })
                .tap();

            await page.getByPlaceholder('Enter your promt').tap();
            await page.keyboard.type('поправь документ');
            await page.getByRole('button', { name: 'Send' }).tap();

            await expect.poll(() => sent.length).toBe(1);
            expect(sent[0]).toEqual(expect.objectContaining({ mode: 'agent' }));
        });
    });
}

test.describe('desktop', () => {
    test.use({ viewport: { width: 1360, height: 900 } });

    test('a wide chat keeps the label on the button and shows no banner', async ({
        page,
    }) => {
        await openChat(page);
        await modeButton(page).click();

        await expect(page.locator('.agent-chat__mode-label')).toHaveText('Ask');
        await expect(banner(page)).toBeHidden();
    });

    test('the mode is also switched in the agent settings', async ({
        page,
    }) => {
        await openChat(page);
        await page.getByRole('button', { name: 'Agent settings' }).click();
        const mode = page.getByRole('group', { name: 'Mode' });

        await mode.getByRole('button', { name: 'Ask' }).click();

        await expect(modeButton(page)).toHaveClass(/agent-chat__mode--ask/);
        await mode.getByRole('button', { name: 'Agent' }).click();
        await expect(modeButton(page)).not.toHaveClass(/agent-chat__mode--ask/);
    });
});
