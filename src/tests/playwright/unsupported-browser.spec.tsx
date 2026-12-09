import { expect, test } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-329: старый Safari (iOS 14 и раньше) не разбирает сборку редактора, и
 * оставался пустой тёмный экран. Проверка в index.html пробует нужный
 * синтаксис и вместо приложения показывает, что браузер устарел
 */

test.use({ viewport: { width: 390, height: 844 } });

async function openEditor(
    page: import('@playwright/test').Page,
    language?: string
) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(false);
    await routeSetup.setupGetDefaultProjectRequest();
    if (language) {
        await page.addInitScript((lang) => {
            window.localStorage.setItem('labkeeper_lang', lang);
        }, language);
    }
    await page.goto('/project/default');
}

test('браузер без приватных методов классов видит уведомление, а не пустой экран', async ({
    page,
}) => {
    // так ведёт себя Safari 14: приватный метод класса для него синтаксическая ошибка
    await page.addInitScript(() => {
        const NativeFunction = window.Function;
        const Probe = function (...args: string[]) {
            if (/#m\(\)/.test(String(args[args.length - 1]))) {
                throw new SyntaxError('Unexpected token');
            }
            return NativeFunction(...args);
        } as unknown as FunctionConstructor;
        Probe.prototype = NativeFunction.prototype;
        window.Function = Probe;
    });
    await openEditor(page, 'ru');

    const notice = page.getByRole('alert');
    await expect(notice).toContainText('Браузер устарел');
    await expect(notice).toContainText('iOS 15 или новее');
    // приложение поверх уведомления не запускается
    await page.waitForTimeout(1500);
    await expect(page.locator('.cm-content')).toHaveCount(0);
    await expect(page.locator('#root > .unsupported-browser')).toHaveCount(1);
});

test('в современном браузере уведомления нет', async ({ page }) => {
    await openEditor(page);

    await expect(page.getByRole('button', { name: 'Login' })).toBeVisible({
        timeout: 15_000,
    });
    await expect(page.locator('.unsupported-browser')).toHaveCount(0);
});
