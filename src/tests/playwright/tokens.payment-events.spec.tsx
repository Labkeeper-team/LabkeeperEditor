import { expect, test, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-331: человек выбрал пакет и ушёл. По событиям окна оплаты видно,
 * передумал он, застрял на согласиях или запрос покупки упал
 */

test.use({ viewport: { width: 1440, height: 900 } });

const OPENPANEL_API = 'http://localhost:3000/gh331-openpanel';
const PRICE_ID = '5f0c1c2e-1b7a-4c1e-9d1a-0c2b3d4e5f60';

type Tracked = { name: string; properties: Record<string, unknown> };

/** Страница с ключами OpenPanel, а сам OpenPanel подменён */
async function openTokens(page: Page) {
    const tracked: Tracked[] = [];
    await page.route('**/tokens', async (route) => {
        if (route.request().resourceType() !== 'document') {
            await route.fallback();
            return;
        }
        const response = await route.fetch();
        const html = (await response.text())
            .replace('IO_LABKEEPER_FRONTEND_OPENPANEL_CLIENT_ID', 'gh331')
            .replace('IO_LABKEEPER_FRONTEND_OPENPANEL_API_URL', OPENPANEL_API);
        await route.fulfill({ response, body: html });
    });
    await page.route(`${OPENPANEL_API}/**`, async (route) => {
        const body = route.request().postDataJSON() as {
            type?: string;
            payload?: { name?: string; properties?: Record<string, unknown> };
        } | null;
        if (body?.type === 'track' && body.payload?.name) {
            tracked.push({
                name: body.payload.name,
                properties: body.payload.properties ?? {},
            });
        }
        await route.fulfill({ json: {} });
    });
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupApi();
    await routeSetup.setupGetUserInfoRequest(true);
    await page.route('**/api/v4/public/billing/pricing**', (route) =>
        route.fulfill({
            json: {
                servicePrices: {},
                tokenPrices: [
                    { id: PRICE_ID, tokensToPurchase: 5000, costRubles: 4599 },
                ],
            },
        })
    );
    await page.goto('/tokens');
    await page.locator('.tokens-page__package-card').first().click();
    await expect(page.locator('.tokens-purchase-modal')).toBeVisible();
    return (name: string) =>
        tracked
            .filter((event) => event.name === `[E] ${name}`)
            .map((event) => event.properties);
}

const consent = (page: Page, index: number) =>
    page.locator('.tokens-purchase-modal__consent-row input').nth(index);

test('закрытое окно оплаты называет отмеченные галочки', async ({ page }) => {
    const events = await openTokens(page);

    await consent(page, 0).check();
    await consent(page, 2).check();
    await page.keyboard.press('Escape');

    await expect(page.locator('.tokens-purchase-modal')).toHaveCount(0);
    await expect
        .poll(() => events('Payment modal closed'))
        .toEqual([
            expect.objectContaining({
                token_price_id: PRICE_ID,
                checked: 'offer,privacy_policy',
                checked_count: 2,
            }),
        ]);
});

test('упавшее создание покупки пишется с кодом после нажатия «Оплатить»', async ({
    page,
}) => {
    const events = await openTokens(page);
    await page.route('**/api/v4/public/billing/purchases**', (route) =>
        route.fulfill({ status: 500, body: '' })
    );

    for (const index of [0, 1, 2]) {
        await consent(page, index).check();
    }
    await page.locator('.tokens-purchase-modal__button').click();

    await expect
        .poll(() => events('Payment purchase failed'))
        .toEqual([
            expect.objectContaining({
                token_price_id: PRICE_ID,
                http_code: 500,
            }),
        ]);
    expect(events('Payment pay clicked')).toEqual([
        expect.objectContaining({ token_price_id: PRICE_ID }),
    ]);
    // окно открыто, человек видит ошибку: закрытием это не считается
    expect(events('Payment modal closed')).toEqual([]);
});
