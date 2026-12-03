import { OpenPanel } from '@openpanel/web';
import type { Event as SentryEvent } from '@sentry/react';
import { Secrets } from '../../constants.ts';
import {
    OPENPANEL_EVENT_NAMES,
    ObserverEventProperties,
    ObserverService,
    States,
} from '../../model/service/ObserverService.ts';
import { logBreadcrumb } from '../../viewModel/utils/logBreadcrumb.ts';
import { reportToSentry } from '../../viewModel/utils/reportUnexpectedError.ts';
import { sentryIssueSearchUrl } from '../sentry/sentryUrl.ts';
import { scrubAnalyticsPayload, scrubAnalyticsUrl } from './scrubUrl.ts';
import { isAnalyticsDisabled } from '../analyticsFlag.ts';
import {
    adoptAnalyticsSessionId,
    captureOpenPanelAttributionFromLocation,
    createGuestSessionId,
    getSessionId,
    guestSessionAlreadyStarted,
    markGuestSessionStarted,
    markOpenPanelActivity,
    reclaimGuestWindow,
    readOpenPanelAttribution,
    readOrCreateGuestDisplayName,
    resetSessionIdOnLogout,
} from '../session.ts';

const SESSION_TIMEOUT_MS = 2000;
const EDITOR_EVENT_PREFIX = '[E] ';
export { ANALYTICS_DISABLED_STORAGE_KEY } from '../analyticsFlag.ts';

function authenticatedDisplayName(userId: string): string {
    return `user${userId}`;
}

export class OpenPanelService implements ObserverService {
    private op: OpenPanel | undefined;
    // промис сетевой части старта, он же признак начатой сессии: отдельного флага нет,
    // иначе вход, пришедший до конца первой инициализации, уехал бы мимо неё
    private starting: Promise<void> | undefined;
    // профиль, от имени которого вкладка работает сейчас: хвост первой инициализации доходит
    // до сети уже после входа или выхода, и представляться устаревшим профилем ему нельзя
    private currentProfileId: string | undefined;
    // вкладка работает гостем: только его она возвращает в хранилище после долгой паузы
    private guestProfile = false;
    private guestName: string | undefined;

    async init(userId?: string) {
        if (!this.ensureClient() || !this.op) {
            return;
        }
        // профиль отдаём SDK синхронно: запроса при одном ключе он не делает, зато все
        // дальнейшие события уже несут profileId, а гость сразу получает значение заголовка
        const profileId = userId ?? createGuestSessionId();
        this.currentProfileId = profileId;
        this.guestProfile = !userId;
        const attribution = readOpenPanelAttribution();
        void this.op.identify({
            profileId,
            ...(attribution ? { properties: attribution } : {}),
        });
        // профиль выставлен: очередь, накопленная до ответа getUserInfo, уходит уже с ним
        this.op.ready();
        if (!this.starting) {
            this.starting = this.startSession(profileId, userId);
        } else if (userId) {
            // вход мог прийти, пока первая сессия ещё в полёте: представляем пользователя после неё
            this.starting = this.starting.then(() =>
                this.identify(
                    userId,
                    attributionIdentifyOptions(authenticatedDisplayName(userId))
                )
            );
        }
        await this.starting;
    }

    onLogout() {
        if (!this.ensureClient() || !this.op) {
            return;
        }
        // после выхода вкладка продолжает работу как гостевая, и профиль в SDK тоже гостевой
        const profileId = resetSessionIdOnLogout();
        this.currentProfileId = profileId;
        this.guestProfile = true;
        this.guestName = undefined;
        void this.op.identify({ profileId });
        // выход без init не бывает, но и тогда события не должны застрять в очереди
        this.op.ready();
    }

    onEvent(event: string, properties?: ObserverEventProperties) {
        if (!this.ensureClient() || !this.op) {
            return;
        }
        const name = OPENPANEL_EVENT_NAMES[event] ?? event;
        void Promise.resolve(this.track(name, properties)).catch((error) => {
            logBreadcrumb('openpanel', 'event track failed', { error, event });
        });
    }

    /**
     * GH-250: язык уходит общим свойством, и его несёт каждое следующее событие
     * редактора, начиная с Session started, а через identify и профиль. Прочее
     * состояние пользователя (почта, id) в OpenPanel не нужно: профиль у него свой
     */
    setUserState(name: string, value: string) {
        if (
            name !== States.STATE_LANGUAGE ||
            !this.ensureClient() ||
            !this.op
        ) {
            return;
        }
        this.op.setGlobalProperties({ language: value });
    }

    trackSentryEvent(event: SentryEvent) {
        if (!this.ensureClient() || !this.op) {
            return;
        }
        const eventId = event.event_id?.trim();
        if (!eventId) {
            return;
        }
        void Promise.resolve(
            this.track('Error reported to sentry', {
                event_id: eventId,
                sentry_url: sentryIssueSearchUrl(Secrets.sentryDsn, eventId),
                level: event.level,
                message: event.message || event.exception?.values?.[0]?.value,
            })
        ).catch((error) => {
            logBreadcrumb('openpanel', 'sentry track failed', { error });
        });
    }

    private track(name: string, properties?: Record<string, unknown>) {
        if (!this.op) {
            return Promise.resolve(undefined);
        }
        this.reclaimGuestSession();
        markOpenPanelActivity();
        return this.op.track(`${EDITOR_EVENT_PREFIX}${name}`, properties);
    }

    /**
     * Вкладка гостя простояла дольше окна сессии: возвращаем её гостя в общее
     * хранилище и открываем новую сессию его стартом. Иначе лендинг или новая
     * вкладка завели бы второго гостя рядом с этим (случай 4 из GH-197)
     */
    private reclaimGuestSession() {
        const profileId = this.currentProfileId;
        if (
            !this.op ||
            !this.guestProfile ||
            !profileId ||
            !reclaimGuestWindow(profileId, this.guestName)
        ) {
            return;
        }
        void Promise.resolve(
            this.op.track(`${EDITOR_EVENT_PREFIX}Session started`, {
                __path: window.location.pathname,
                __title: document.title,
                profileId,
            })
        ).catch((error) => {
            logBreadcrumb('openpanel', 'session restart failed', { error });
        });
    }

    private ensureClient(): boolean {
        // флаг ставит e2e до загрузки приложения; сессию и события не поднимаем
        if (isAnalyticsDisabled()) {
            this.op = undefined;
            this.starting = undefined;
            return false;
        }
        if (this.op) {
            return true;
        }
        const clientId = configuredSecret(Secrets.openpanelClientId);
        const apiUrl = configuredSecret(Secrets.openpanelApiUrl);
        if (!clientId || !apiUrl) {
            return false;
        }
        captureOpenPanelAttributionFromLocation();
        this.op = new OpenPanel({
            clientId,
            apiUrl,
            trackScreenViews: false,
            trackOutgoingLinks: false,
            // до профиля события копятся в SDK: без profileId сервер записал бы их на deviceId,
            // и в OpenPanel появился бы безымянный профиль Anonymous. Открывает очередь init
            disabled: true,
            // GH-314: SDK кладёт в каждое событие полный адрес вкладки, а на /oauth2/code
            // в нём код и state OAuth. Фильтр видит событие до отправки и чистит адреса
            filter: (payload) => {
                scrubAnalyticsPayload(payload);
                return true;
            },
        });
        // SDK кладёт document.referrer во все события, а после перехода с адреса e2e там токен обхода капчи
        this.op.setGlobalProperties({
            __referrer: scrubAnalyticsUrl(document.referrer),
            ...(readOpenPanelAttribution() ?? {}),
        });
        return true;
    }

    private async startSession(profileId: string, userId?: string) {
        if (!this.op) {
            return;
        }
        // лендинг или другая вкладка уже отправили старт этого гостя: второй Session started
        // разрезал бы один визит на две сессии. У вошедшего профиль другой.
        const continueGuestSession = !userId && guestSessionAlreadyStarted();
        let startError: unknown;
        if (!continueGuestSession) {
            if (!userId) {
                // флаг ставим сразу, как и лендинг: вкладка, открытая, пока запрос в полёте,
                // второй старт не шлёт
                markGuestSessionStarted();
            }
            try {
                const result = await withTimeout(
                    this.track('Session started', {
                        __path: window.location.pathname,
                        __title: document.title,
                        profileId,
                    }),
                    SESSION_TIMEOUT_MS,
                    'session start'
                );
                // у гостя заголовок уже равен локальному profileId, серверный id берём только у вошедшего
                if (userId) {
                    adoptAnalyticsSessionId(result?.sessionId);
                }
            } catch (error) {
                startError = error;
                logBreadcrumb('openpanel', 'session start failed', { error });
            }
        }
        // повтора старта не будет, поэтому вошедшему без серверного id выдаём локальный:
        // иначе вкладка до закрытия ходит без заголовка, а отчёт делает отказ видимым
        if (userId && !getSessionId()) {
            createGuestSessionId();
            reportToSentry('openpanel.sessionStart', startError);
        }
        // представляемся даже после сорванного Session started: это независимый запрос
        if (userId) {
            await this.identify(
                userId,
                attributionIdentifyOptions(authenticatedDisplayName(userId))
            );
        } else {
            this.guestName = readOrCreateGuestDisplayName();
            await this.identify(
                profileId,
                attributionIdentifyOptions(this.guestName)
            );
        }
    }

    private async identify(
        profileId: string,
        options?: {
            firstName?: string;
            properties?: Record<string, string>;
        }
    ) {
        // профиль сменился, пока хвост старта ждал сеть: возвращать в SDK ушедшего
        // пользователя или заводить анонимный профиль уже вошедшему нельзя
        if (!this.op || profileId !== this.currentProfileId) {
            return;
        }
        const payload = {
            profileId,
            ...(options?.firstName ? { firstName: options.firstName } : {}),
            ...(options?.properties ? { properties: options.properties } : {}),
        };
        try {
            // без таймаута ретраи SDK держат промис до 3.5 секунды, и отменить их нечем
            await withTimeout(
                Promise.resolve(this.op.identify(payload)),
                SESSION_TIMEOUT_MS,
                'identify'
            );
        } catch (error) {
            logBreadcrumb('openpanel', 'identify failed', { error });
        }
    }
}

function attributionIdentifyOptions(firstName: string): {
    firstName: string;
    properties?: Record<string, string>;
} {
    const properties = readOpenPanelAttribution();
    return {
        firstName,
        ...(properties ? { properties } : {}),
    };
}

function configuredSecret(value: string | undefined): string {
    if (!value || value.startsWith('IO_LABKEEPER_FRONTEND_')) {
        return '';
    }
    return value.trim();
}

function withTimeout<T>(
    promise: Promise<T>,
    ms: number,
    label: string
): Promise<T> {
    return new Promise((resolve, reject) => {
        const timer = window.setTimeout(() => {
            reject(new Error(`OpenPanel ${label} timed out after ${ms}ms`));
        }, ms);
        promise.then(
            (value) => {
                window.clearTimeout(timer);
                resolve(value);
            },
            (error) => {
                window.clearTimeout(timer);
                reject(error);
            }
        );
    });
}
