import { expect, test } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

test.use({ viewport: { width: 1360, height: 900 } });

// GH-299: плюс был знаком шрифта, и Firefox на macOS ставил его ниже середины кнопки
test('плюс пополнения токенов стоит посередине кнопки', async ({ page }) => {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    await routeSetup.setupGetProjectRequest(200, 'default');
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    await page.goto(`/project/${uuid}`);

    const button = page.locator('.header-tokens__add');
    await expect(button).toBeVisible({ timeout: 20000 });
    // меряем по снимку: середину знака шрифта по его рамке не найти, она вместе с полями строки
    const png = await button.screenshot();
    const offset = await page.evaluate(async (base64) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, image.width, image.height);
        // белый знак на зелёном круге: центр тяжести светлых точек
        let sumX = 0;
        let sumY = 0;
        let weight = 0;
        for (let y = 0; y < image.height; y++) {
            for (let x = 0; x < image.width; x++) {
                const i = (y * image.width + x) * 4;
                const light = Math.min(data[i], data[i + 1], data[i + 2]);
                const w = Math.max(0, light - 200);
                sumX += (x + 0.5) * w;
                sumY += (y + 0.5) * w;
                weight += w;
            }
        }
        const scale =
            image.width /
            document.querySelector<HTMLElement>('.header-tokens__add')!
                .offsetWidth;
        return {
            x: (sumX / weight - image.width / 2) / scale,
            y: (sumY / weight - image.height / 2) / scale,
        };
    }, png.toString('base64'));
    // в Firefox на macOS знак шрифта уходил вниз на полтора пикселя
    expect(Math.abs(offset.x)).toBeLessThanOrEqual(0.75);
    expect(Math.abs(offset.y)).toBeLessThanOrEqual(0.75);
});
