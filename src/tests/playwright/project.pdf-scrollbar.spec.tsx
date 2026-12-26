import { expect, test } from '@playwright/test';
import { makePdf } from './fixtures/makePdf.ts';
import { openProject, serveProject } from './entryPointServer.ts';

/**
 * GH-420: полоса прокрутки сужала страницу, та помещалась целиком, полоса
 * пропадала, и страница снова становилась шире. Playwright полосы прячет, а без
 * них этого не видно
 */
test.use({
    launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
    viewport: { width: 1360, height: 850 },
});

test('a page as high as the column stands still', async ({ page }) => {
    await serveProject(page, { built: true });
    await page.route('**/pdf/out.pdf', (route) =>
        route.fulfill({
            contentType: 'application/pdf',
            body: makePdf([{ width: 960, height: 540 }]),
        })
    );
    await openProject(page);
    const sheet = page.locator('[data-pdf-page="0"]');
    await expect(sheet.locator('canvas')).toBeVisible();
    const sizes = () =>
        sheet.evaluate((node) => ({
            page: (node as HTMLElement).offsetHeight,
            column: node.parentElement!.offsetHeight,
        }));
    const { page: sheetHeight, column } = await sizes();
    // полоса есть: без неё опыт ничего не проверяет
    expect(
        await page
            .locator('.pdf-result-scroll')
            .evaluate(
                (node) => (node as HTMLElement).offsetWidth - node.clientWidth
            )
    ).toBe(8);

    // высоту колонки ведём через высоту страницы вместе с отступом под ней
    for (
        let height = sheetHeight - 4;
        height <= sheetHeight + 24;
        height += 2
    ) {
        await page.setViewportSize({
            width: 1360,
            height: 850 + height - column,
        });
        const widths = await sheet.evaluate(async (node) => {
            const seen = new Set<number>();
            for (let i = 0; i < 12; i += 1) {
                await new Promise(requestAnimationFrame);
                // первые кадры колонка ещё принимает новый размер
                if (i > 3) {
                    seen.add((node as HTMLElement).offsetWidth);
                }
            }
            return [...seen];
        });
        expect(widths, `column ${height}`).toHaveLength(1);
    }
});
