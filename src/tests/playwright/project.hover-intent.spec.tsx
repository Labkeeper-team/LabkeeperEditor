import { expect, test, type Locator, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';
import { Program } from '../../model/domain.ts';

/**
 * GH-303: меню и подсказки закрывались, как только курсор уходил с кнопки, и
 * по диагонали до пункта меню было не дойти. Теперь они ждут 300 мс
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

test.use({ viewport: { width: 1360, height: 900 } });

const PROGRAM: Program = {
    segments: [
        { id: 1, type: 'md', text: 'first', parameters: { visible: true } },
        { id: 2, type: 'md', text: 'second', parameters: { visible: true } },
    ],
    parameters: { roundStrategy: 'noRound' },
};

async function openProject(page: Page) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    await routeSetup.setupGetProjectRequest(200, 'default', PROGRAM);
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    await page.goto(`/project/${uuid}`);
    await expect(page.locator('#ide-segment-0 .cm-content')).toBeVisible({
        timeout: 20000,
    });
}

const center = async (locator: Locator) => {
    const box = (await locator.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Пустое место в колонке результата: ни кнопок, ни меню, ни своих подсказок */
const AWAY = { x: 1000, y: 300 };

/**
 * Курсор ушёл: окно ещё на месте. Вернулся раньше срока: окно осталось.
 * Ушёл и не вернулся: окно закрылось
 */
async function expectHoverIntent(page: Page, popup: Locator, back: Locator) {
    // куда возвращаться, считаем заранее: на обратный путь у курсора 300 мс
    const { x, y } = await center(back);
    await page.mouse.move(AWAY.x, AWAY.y);
    await page.waitForTimeout(100);
    await expect(popup).toBeVisible();

    await page.mouse.move(x, y);
    await page.waitForTimeout(500);
    await expect(popup).toBeVisible();

    await page.mouse.move(AWAY.x, AWAY.y);
    await expect(popup).toBeHidden();
}

test('выпадающее меню закрывается не сразу после ухода курсора', async ({
    page,
}) => {
    await openProject(page);
    const trigger = page
        .locator('.code-settings-header-container .dropdown-menu-container')
        .first();
    const { x, y } = await center(trigger);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.up();
    const menu = page.locator('.dropdown-menu-content-container').first();
    await expect(menu).toBeVisible();
    const inside = await center(menu);
    await page.mouse.move(inside.x, inside.y, { steps: 3 });

    await expectHoverIntent(page, menu, menu);
});

test('список «Добавить» между сегментами закрывается не сразу', async ({
    page,
}) => {
    await openProject(page);
    const button = page.locator('.segment-divider .divider-button').first();
    await button.hover();
    await button.click();
    const list = page.locator('.segment-divider .divider-dropdown').first();
    await expect(list).toBeVisible();
    const inside = await center(list);
    await page.mouse.move(inside.x, inside.y, { steps: 3 });

    await expectHoverIntent(page, list, list);
});

test('подсказка с клавишами уходит не сразу и остаётся, если вернуться', async ({
    page,
}) => {
    await openProject(page);
    const search = page
        .locator('.code-settings-header-container .action-button')
        .nth(2);
    await search.hover();
    const tip = page.locator('.hotkey-tooltip');
    await expect(tip).toBeVisible();

    await expectHoverIntent(page, tip, search);
});

test('подсказка у пункта меню уходит не сразу после ухода курсора', async ({
    page,
}) => {
    await openProject(page);
    const trigger = page
        .locator('.code-settings-header-container .dropdown-menu-container')
        .first();
    await trigger.hover();
    await trigger.click();
    const option = page.locator('.project-export__option').first();
    await option.hover();
    const tooltip = page.locator('.react-tooltip').filter({
        hasText: /\S/,
    });
    await expect(tooltip).toHaveClass(/core-styles-module_show/);

    // с пункта на заголовок раздела в том же меню: меню открыто, а подсказка ждёт
    const title = page
        .locator('.dropdown-menu-content-container .typography')
        .first();
    const { x, y } = await center(title);
    await page.mouse.move(x, y);
    // у подсказки, в которую можно зайти, react-tooltip и сам ждёт 100 мс: проверяем позже
    await page.waitForTimeout(150);
    // при закрытии react-tooltip ещё гасит подсказку на месте: открытая несёт класс show
    await expect(tooltip).toHaveClass(/core-styles-module_show/);
    await expect(tooltip).toBeHidden();
});

// кнопку под курсором перерисовали: mouseout от неё не придёт, а подсказка не должна залипнуть
test('подсказка с клавишами уходит, когда её кнопка пропала из-под курсора', async ({
    page,
}) => {
    await openProject(page);
    const search = page
        .locator('.code-settings-header-container .action-button')
        .nth(2);
    await search.hover();
    const tip = page.locator('.hotkey-tooltip');
    await expect(tip).toBeVisible();

    const { x, y } = await center(search);
    await search.evaluate((node) => node.remove());
    await page.mouse.move(x + 1, y + 1);

    await expect(tip).toBeHidden();
});
