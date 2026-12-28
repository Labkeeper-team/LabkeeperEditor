import {
    isInAppBrowser,
    isPhoneOrTablet,
} from '../../../view/utils/saveBrowser.ts';

/** GH-287: каким браузерам нельзя доверить скачивание файла скриптом */

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)';
const KIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
const IPAD_AS_MAC = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${KIT} Version/18.1 Safari/605.1.15`;

test.each([
    [
        'Safari on iPhone',
        `${IOS} ${KIT} Version/18.1 Mobile/15E148 Safari/604.1`,
        false,
    ],
    [
        'Chrome on iPhone',
        `${IOS} ${KIT} CriOS/140.0 Mobile/15E148 Safari/604.1`,
        false,
    ],
    [
        'Google app on iPhone',
        `${IOS} ${KIT} GSA/390.0 Mobile/15E148 Safari/604.1`,
        true,
    ],
    ['Telegram on iPhone', `${IOS} ${KIT} Mobile/15E148`, true],
    [
        'Chrome on Android',
        'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
        false,
    ],
    [
        'Android WebView',
        'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36',
        true,
    ],
    [
        'VK on Android',
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36 VKAndroidApp/8.1',
        true,
    ],
])('%s', (_name, userAgent, inApp) => {
    expect(isInAppBrowser(userAgent)).toBe(inApp);
    expect(isPhoneOrTablet(userAgent, 5)).toBe(true);
});

test('an iPad calls itself a Mac but has touch', () => {
    expect(isPhoneOrTablet(IPAD_AS_MAC, 5)).toBe(true);
    expect(isPhoneOrTablet(IPAD_AS_MAC, 0)).toBe(false);
    expect(isInAppBrowser(IPAD_AS_MAC)).toBe(false);
});
