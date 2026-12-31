import { expect, test, type Page } from '@playwright/test';
import type { Program, SegmentType } from '../../model/domain.ts';
import { RouteSetup } from './mock.routeSetUp.tsx';

/** GH-450: палитра символов LaTeX и шаблонов формул в шапке редактора */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

const programOf = (...segments: [SegmentType, string][]): Program => ({
    segments: segments.map(([type, text], index) => ({
        id: index + 1,
        type,
        text,
        parameters: { visible: true },
    })),
    parameters: { roundStrategy: 'noRound' },
});

async function openProject(page: Page, program: Program) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    routeSetup.setupLatexProject();
    await routeSetup.setupGetProjectRequest(200, 'default', program);
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest();
    await routeSetup.setupListFilesCustom([
        { fileName: 'chapter.tex', url: '/files/chapter.tex' },
        { fileName: 'notes.txt', url: '/files/notes.txt' },
    ]);
    await page.route('**/files/*', (route) =>
        route.fulfill({ body: 'Глава ' })
    );
    await page.route('**/file/upload**', (route) =>
        route.fulfill({ status: 201, body: '/files/chapter.tex' })
    );
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    await page.goto(`/project/${uuid}`);
    if ((page.viewportSize()?.width ?? 0) <= 767) {
        await page.locator('.mobile-view-switcher-bar__toggle').click();
        await page.getByRole('option', { name: 'Editor' }).click();
    }
    await expect(content(page)).toBeVisible({ timeout: 20000 });
}

const content = (page: Page, index = 0) =>
    page.locator(`#ide-segment-${index} .cm-content`);
const button = (page: Page) =>
    page.getByRole('button', { name: 'LaTeX symbols' });
const palette = (page: Page) =>
    page.getByRole('dialog', { name: 'LaTeX symbols' });
const item = (page: Page, name: string) =>
    palette(page).getByRole('button', { name, exact: true });
const search = (page: Page) => palette(page).getByRole('textbox');

const text = (page: Page, index = 0) =>
    page
        .locator(`#ide-segment-${index} .cm-line`)
        .allInnerTexts()
        .then((lines) => lines.join('\n'));

test.describe('desktop', () => {
    test.use({ viewport: { width: 1360, height: 900 } });

    test('Enter inserts the first found symbol, recent symbols survive a reload', async ({
        page,
    }) => {
        await openProject(page, programOf(['latex', 'angle ']));
        await content(page).click();
        await page.keyboard.press('ControlOrMeta+End');
        await button(page).click();
        await expect(search(page)).toBeFocused();

        await search(page).fill('альфа');
        await search(page).press('Enter');
        // вне формулы символ встаёт в $…$, а курсор за ней, и можно писать дальше
        await expect(content(page)).toBeFocused();
        await page.keyboard.type(' is');
        await expect.poll(() => text(page)).toBe('angle $\\alpha$ is');

        await page.reload();
        await expect(content(page)).toBeVisible({ timeout: 20000 });
        await button(page).click();
        await expect(
            palette(page).locator('.symbol-palette__recent button')
        ).toHaveText(['α']);
    });

    test('in a formula there is no second $, symbols follow one another', async ({
        page,
    }) => {
        await openProject(page, programOf(['latex', '$x $']));
        await content(page).click();
        await page.keyboard.press('ControlOrMeta+End');
        await page.keyboard.press('ArrowLeft');
        await button(page).click();
        await palette(page).getByRole('tab', { name: 'Relations' }).click();
        await item(page, 'less or equal').first().click();
        await palette(page).getByRole('tab', { name: 'Greek' }).click();
        await item(page, 'pi').click();
        await expect.poll(() => text(page)).toBe('$x \\leq \\pi $');
        // палитра остаётся открытой, закрывает её Esc
        await search(page).press('Escape');
        await expect(palette(page)).toHaveCount(0);
        await expect(content(page)).toBeFocused();
    });

    test('Tab goes through the places of a template and leaves the formula', async ({
        page,
    }) => {
        await openProject(page, programOf(['md', '']));
        await content(page).click();
        await button(page).click();
        await item(page, 'Fraction').click();
        await page.keyboard.type('a');
        await page.keyboard.press('Tab');
        await page.keyboard.type('b');
        await page.keyboard.press('Tab');
        await page.keyboard.type(' end');
        await expect.poll(() => text(page)).toBe('$\\frac{a}{b}$ end');
    });

    test('the selected text goes to the first place of a template', async ({
        page,
    }) => {
        await openProject(page, programOf(['latex', 'x+1']));
        await content(page).click();
        await page.keyboard.press('ControlOrMeta+a');
        await button(page).click();
        await item(page, 'Fraction').click();
        // первое место занято, курсор уже во втором
        await page.keyboard.type('2');
        await expect.poll(() => text(page)).toBe('$\\frac{x+1}{2}$');
    });

    test('in a computation segment the palette asks for another one', async ({
        page,
    }) => {
        await openProject(
            page,
            programOf(['computational', 'a = 1'], ['latex', 'b'])
        );
        await content(page).click();
        await button(page).click();
        await expect(palette(page).getByRole('status')).toContainText(
            'Put the cursor in a LaTeX or Markdown segment'
        );
        await expect(item(page, 'Fraction')).toBeDisabled();

        // палитра открыта, а курсор уже в подходящем сегменте
        await content(page, 1).click();
        await page.keyboard.press('ControlOrMeta+End');
        await expect(palette(page).getByRole('status')).toHaveCount(0);
        await palette(page).getByRole('tab', { name: 'Other' }).click();
        await item(page, 'infinity').click();
        await expect.poll(() => text(page, 1)).toBe('b$\\infty$');
        await expect.poll(() => text(page)).toBe('a = 1');

        // щелчок мимо редактора закрывает её
        await page.getByRole('tab', { name: 'Final document' }).click();
        await expect(palette(page)).toHaveCount(0);
    });

    test('works in a .tex file and is not offered in a plain text file', async ({
        page,
    }) => {
        await openProject(page, programOf(['latex', 'x']));
        await page.locator('.file-manager-button').first().click();
        await page.getByText('chapter.tex').first().click();
        const file = page.locator('#text-file-editor-host .cm-content');
        await expect(file).toContainText('Глава');
        await file.click();
        await page.keyboard.press('ControlOrMeta+End');
        await button(page).click();
        await search(page).fill('sqrt');
        await search(page).press('Enter');
        await page.keyboard.type('2');
        await expect(file).toHaveText('Глава $\\sqrt{2}$');

        await page.getByText('notes.txt').first().click();
        await expect(page.locator('.text-file-editor-title')).toHaveText(
            'notes.txt'
        );
        await expect(button(page)).toHaveCount(0);
    });
});

test.describe('header next to the file manager', () => {
    for (const width of [1024, 1360]) {
        test(`the button does not stretch the column at ${width}px`, async ({
            page,
        }) => {
            await page.setViewportSize({ width, height: 800 });
            await openProject(page, programOf(['latex', 'x']));
            await page.locator('.file-manager-button').first().click();
            await expect(page.getByText('chapter.tex').first()).toBeVisible();
            const { over, column } = await page
                .locator('.ide-header')
                .evaluate((header) => ({
                    over: header.scrollWidth - header.clientWidth,
                    column: header.getBoundingClientRect().width,
                }));
            expect(over).toBeLessThanOrEqual(0);
            // столько колонка занимала и без кнопки
            expect(column).toBeLessThanOrEqual(width === 1024 ? 318 : 386);
        });
    }
});

test.describe('phone', () => {
    for (const viewport of [
        { width: 360, height: 740 },
        // открыта клавиатура
        { width: 390, height: 420 },
    ]) {
        test.describe(`${viewport.width}x${viewport.height}`, () => {
            test.use({
                viewport,
                hasTouch: true,
                isMobile: async ({ browserName }, provide) =>
                    provide(browserName !== 'firefox'),
            });

            test('the palette is at the bottom and does not cover the line', async ({
                page,
            }) => {
                const lines = Array.from(
                    { length: 30 },
                    (_, i) => `line ${i + 1}`
                );
                await openProject(page, programOf(['latex', lines.join('\n')]));
                const header = await page
                    .locator('.ide-header')
                    .evaluate((el) => el.scrollWidth - el.clientWidth);
                expect(header).toBeLessThanOrEqual(0);

                const last = page.locator('#ide-segment-0 .cm-line').last();
                await last.scrollIntoViewIfNeeded();
                // касание в Firefox ставит фокус, а курсор остаётся в начале
                await last.click();
                await page.keyboard.press('End');
                await button(page).tap();
                await palette(page).getByRole('tab', { name: 'Greek' }).tap();
                await item(page, 'beta').tap();

                await expect(last).toHaveText('line 30$\\beta$');
                const sheet = (await palette(page).boundingBox())!;
                const line = (await last.boundingBox())!;
                expect(line.y + line.height).toBeLessThanOrEqual(sheet.y);
                await expect(last).toBeInViewport();
                expect(
                    Math.abs(sheet.y + sheet.height - viewport.height)
                ).toBeLessThan(20);

                // шаблон заполняют с клавиатуры: палитра уступает ей место
                await palette(page)
                    .getByRole('tab', { name: 'Templates' })
                    .tap();
                await item(page, 'Square root').tap();
                await expect(palette(page)).toHaveCount(0);
                await page.keyboard.type('x');
                await expect(last).toHaveText('line 30$\\beta\\sqrt{x}$');
            });
        });
    }
});
