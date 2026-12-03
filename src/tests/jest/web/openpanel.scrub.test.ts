/**
 * GH-314: на настоящем SDK OpenPanel, подменена только сеть. При входе через
 * Яндекс страница /oauth2/code открыта с кодом и state OAuth в адресе, и SDK
 * клал их во все события вкладки
 */
jest.mock('@sentry/react', () => ({
    captureException: jest.fn(),
    captureMessage: jest.fn(),
    addBreadcrumb: jest.fn(),
}));

jest.mock('../../../constants.ts', () => ({
    Secrets: {
        openpanelClientId: 'client-1',
        openpanelApiUrl: 'http://localhost:4401',
        sentryDsn: '',
    },
}));

jest.mock('../../../viewModel/utils/logBreadcrumb.ts', () => ({
    logBreadcrumb: jest.fn(),
}));

import {
    scrubAnalyticsPayload,
    scrubAnalyticsUrl,
} from '../../../web/openpanel/scrubUrl.ts';

const fetchMock = jest.fn();

const flushNetwork = async () => {
    for (let step = 0; step < 10; step += 1) {
        await Promise.resolve();
    }
};

beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => ({
        status: 200,
        text: async () =>
            JSON.stringify({ deviceId: 'device-1', sessionId: 'server-1' }),
    }));
    global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
    window.history.replaceState(null, '', '/');
});

test('events on /oauth2/code carry neither the code nor the state', async () => {
    window.history.replaceState(
        null,
        '',
        '/oauth2/code?code=abc123secret&state=xyz789state'
    );
    jest.resetModules();
    const { OpenPanelService } = await import('../../../web/openpanel');
    const service = new OpenPanelService();

    await service.init('42');
    service.onEvent('page_viewed', { path: '/oauth2/code' });
    await flushNetwork();

    const bodies = fetchMock.mock.calls.map(([, init]) => String(init.body));
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) {
        expect(body).not.toContain('abc123secret');
        expect(body).not.toContain('xyz789state');
    }
    const paths = bodies
        .map((body) => JSON.parse(body))
        .filter((sent) => sent.type === 'track')
        .map((sent) => sent.payload.properties.__path);
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
        expect(path).toBe('http://localhost/oauth2/code');
    }
});

test('the address keeps everything but the secrets', () => {
    expect(
        scrubAnalyticsUrl(
            'https://labkeeper.io/oauth2/code?code=abc&state=xyz&utm_source=ya'
        )
    ).toBe('https://labkeeper.io/oauth2/code?utm_source=ya');
    expect(scrubAnalyticsUrl('/oauth2/code?code=abc&state=xyz')).toBe(
        '/oauth2/code'
    );
    expect(
        scrubAnalyticsUrl(
            '/oauth2/code?error=access_denied&error_description=denied'
        )
    ).toBe('/oauth2/code');
    expect(
        scrubAnalyticsUrl('https://labkeeper.io/cb#access_token=t&scope=x')
    ).toBe('https://labkeeper.io/cb#scope=x');
    // адрес без секретов не трогаем, даже его запись
    expect(scrubAnalyticsUrl('/project/default?open=latex&example=a+b')).toBe(
        '/project/default?open=latex&example=a+b'
    );
    expect(scrubAnalyticsUrl('')).toBe('');
});

test('the captcha bypass token does not reach the page address either', () => {
    expect(
        scrubAnalyticsUrl('https://labkeeper.io/project/default?captcha=tok')
    ).toBe('https://labkeeper.io/project/default?captcha=[Filtered]');
});

test('__query of an event loses the secrets', () => {
    const payload = {
        type: 'track',
        payload: {
            name: '[E] Page viewed',
            properties: {
                __path: '/oauth2/code?code=abc&state=xyz',
                __referrer: 'https://oauth.yandex.ru/authorize?state=xyz',
                __query: { code: 'abc', state: 'xyz', open: 'latex' },
            },
        },
    };

    scrubAnalyticsPayload(payload);

    expect(payload.payload.properties).toEqual({
        __path: '/oauth2/code',
        __referrer: 'https://oauth.yandex.ru/authorize',
        __query: { open: 'latex' },
    });
});
