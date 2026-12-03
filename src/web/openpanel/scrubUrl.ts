import { scrubCaptcha } from '../sentry/scrubCaptcha.ts';

/**
 * GH-314: параметры адреса, которые никогда не уходят в аналитику. Код и state
 * OAuth приходят на /oauth2/code, провайдер может прислать ошибку, а
 * неявный поток OAuth кладёт токены во фрагмент адреса
 */
export const SENSITIVE_URL_PARAMS: readonly string[] = [
    'code',
    'state',
    'error',
    'error_description',
    'session_state',
    'id_token',
    'access_token',
    'refresh_token',
    'token',
];

const BASE = 'https://scrub.invalid';

const withoutSensitive = (params: URLSearchParams): boolean => {
    let removed = false;
    for (const name of SENSITIVE_URL_PARAMS) {
        if (params.has(name)) {
            params.delete(name);
            removed = true;
        }
    }
    return removed;
};

/**
 * Адрес без чувствительных параметров в строке запроса и во фрагменте.
 * Токен обхода капчи остаётся, но его значение заменено, как в Sentry.
 * Полный адрес остаётся полным, путь остаётся путём
 */
export function scrubAnalyticsUrl(value: string): string {
    const text = scrubCaptcha(value);
    let url: URL;
    try {
        url = new URL(text, BASE);
    } catch {
        return text;
    }
    const queryChanged = withoutSensitive(url.searchParams);
    let hashChanged = false;
    if (url.hash.includes('=')) {
        const hash = new URLSearchParams(url.hash.slice(1));
        hashChanged = withoutSensitive(hash);
        if (hashChanged) {
            const rest = hash.toString();
            url.hash = rest ? `#${rest}` : '';
        }
    }
    if (!queryChanged && !hashChanged) {
        return text;
    }
    const scrubbed = url.toString();
    return text.startsWith(BASE) || !scrubbed.startsWith(BASE)
        ? scrubbed
        : scrubbed.slice(BASE.length);
}

/** Свойства события, в которых SDK и мы сами держим адрес страницы */
const URL_PROPERTIES = ['__path', '__referrer'];

/**
 * Готовит событие к отправке: убирает чувствительные параметры из адресов.
 * SDK сам кладёт в каждое событие __path с полным адресом вкладки, поверх
 * нашего, поэтому чистим перед отправкой, а не при вызове track
 */
export function scrubAnalyticsPayload(payload: {
    type: string;
    payload?: unknown;
}): void {
    if (payload.type !== 'track') {
        return;
    }
    const properties = (
        payload.payload as { properties?: Record<string, unknown> } | undefined
    )?.properties;
    if (!properties) {
        return;
    }
    for (const key of URL_PROPERTIES) {
        const value = properties[key];
        if (typeof value === 'string') {
            properties[key] = scrubAnalyticsUrl(value);
        }
    }
    const query = properties.__query;
    if (query && typeof query === 'object') {
        for (const name of SENSITIVE_URL_PARAMS) {
            delete (query as Record<string, unknown>)[name];
        }
    }
}
