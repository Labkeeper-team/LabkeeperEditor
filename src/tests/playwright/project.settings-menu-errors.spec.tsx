import { expect, test, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';
import { CompileErrorResult, Program } from '../../model/domain.ts';

/**
 * GH-311: при длинном списке ошибок колонка редактора низкая, и меню
 * параметров проекта уходило под панель ошибок, а в колонке появлялась вторая прокрутка
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

const PROGRAM: Program = {
    segments: [
        { id: 1, type: 'latex', text: 'Привет', parameters: { visible: true } },
    ],
    parameters: { roundStrategy: 'noRound', latexCompiler: 'xelatex' },
};

const ERRORS = Array.from(
    { length: 96 },
    (_, index) =>
        ({
            code: 700,
            payload: {
                segmentId: 1,
                line: index,
                latexErrorMessage: `Missing character: There is no п ("43F) in font larm1000. ${index}`,
            },
        }) as unknown as CompileErrorResult
);

for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
]) {
    test.describe(`${viewport.width}x${viewport.height}`, () => {
        test.use({ viewport });

        test('меню параметров проекта целиком на экране и без второй прокрутки', async ({
            page,
        }) => {
            await openWithManyErrors(page);
            const scroller = page.locator('.ide-container').first();
            const scrollBefore = await scroller.evaluate(
                (node) => node.scrollHeight
            );

            await page
                .locator(
                    '.code-settings-header-container .dropdown-menu-container'
                )
                .first()
                .dispatchEvent('click');
            const menu = page
                .locator('.dropdown-menu-content-container')
                .first();
            await expect(menu).toBeVisible();

            // меню не растягивает колонку редактора
            expect(await scroller.evaluate((node) => node.scrollHeight)).toBe(
                scrollBefore
            );
            // меню в окне, а его последний пункт можно прокрутить в вид и нажать
            const box = (await menu.boundingBox())!;
            expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
            const last = menu.locator('.project-export__option').last();
            await last.evaluate((node) =>
                node.scrollIntoView({ block: 'nearest' })
            );
            const lastBox = (await last.boundingBox())!;
            const hit = await page.evaluate(
                ({ x, y }) =>
                    document
                        .elementFromPoint(x, y)
                        ?.closest('.dropdown-menu-content-container') !== null,
                {
                    x: lastBox.x + lastBox.width / 2,
                    y: lastBox.y + lastBox.height / 2,
                }
            );
            expect(hit).toBe(true);
        });
    });
}

async function openWithManyErrors(page: Page) {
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
    await routeSetup.setupCompilationRequest(203, 'errorBody', ERRORS);
    await page.goto(`/project/${uuid}`);
    await expect(page.locator('#ide-segment-0 .cm-content')).toBeVisible({
        timeout: 20000,
    });
    await page.locator('.run-button').click();
    await expect(page.locator('.header-problem-title')).toContainText('96');
}

// GH-437: у нижнего края окна меню обрезала колонка редактора, теперь оно открывается вверх
test.describe('меню последнего сегмента у нижнего края окна', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('открывается вверх и видно целиком', async ({ page }) => {
        const routeSetup = new RouteSetup(page);
        await routeSetup.setupGetUserInfoRequest(true);
        await routeSetup.acceptCrossBorderConsentLocally();
        await routeSetup.collapseHelp();
        await routeSetup.setupGetProjectRequest(200, 'default', {
            // у «Вычисления» меню длинное: галки показа формул и значений
            segments: Array.from({ length: 12 }, (_, index) => ({
                id: index + 1,
                type: 'computational',
                text: `a${index} = ${index}`,
                parameters: { visible: true },
            })),
            parameters: { roundStrategy: 'noRound' },
        });
        await routeSetup.setupGetAllProjectsRequest();
        await routeSetup.setupListFilesRequest(200, 'emptyFiles');
        await routeSetup.setupAgentHistoryRequest([]);
        await routeSetup.setupAgentSocket([]);
        await page.goto(`/project/${uuid}`);
        const last = page.locator('.segment-editor-container').last();
        await last.scrollIntoViewIfNeeded();
        const button = last.locator('.dropdown-menu-container').first();
        const buttonBox = (await button.boundingBox())!;
        // кнопка у самого низа окна: под ней меньше места, чем нужно меню
        expect(buttonBox.y).toBeGreaterThan(720 - 240);
        await button.dispatchEvent('click');
        const menu = page.locator('.dropdown-menu-content-container').first();
        await expect(menu).toBeVisible();

        const box = (await menu.boundingBox())!;
        const natural = await menu.evaluate((node) => node.scrollHeight);
        expect(box.height).toBeGreaterThanOrEqual(natural - 1);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(buttonBox.y + 1);
        // ни колонка, ни кнопка «Выполнить» его не закрывают
        const covered = await menu.evaluate((node) => {
            const rect = node.getBoundingClientRect();
            return [rect.top + 8, rect.top + rect.height / 2, rect.bottom - 8]
                .map((y) =>
                    document.elementFromPoint(rect.left + rect.width / 2, y)
                )
                .some((element) => !element || !node.contains(element));
        });
        expect(covered).toBe(false);
        // курсор идёт с кнопки в меню, и оно остаётся на месте
        await button.hover();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height - 12, {
            steps: 5,
        });
        await page.waitForTimeout(500);
        await expect(menu).toBeVisible();
    });
});
