import * as Sentry from '@sentry/react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import React from 'react';
import { controller } from '../../../main.tsx';
import { store } from '../../store';
import {
    dictionary,
    isLanguage,
    type Language,
} from '../../../viewModel/dictionaries';

export const RouterErrorBoundary: React.FC = () => {
    const error = useRouteError();

    React.useEffect(() => {
        // Захватываем ошибку один раз при монтировании страницы ошибки
        if (error) {
            controller.onUndefinedError();
            if (isRouteErrorResponse(error)) {
                Sentry.captureMessage(
                    `Route error response: ${error.status} ${error.statusText}`,
                    {
                        level: 'error',
                        extra: { data: (error as { data: string }).data },
                    }
                );
            } else if (error instanceof Error) {
                Sentry.captureException(error);
            } else {
                Sentry.captureMessage('Unknown route error', {
                    level: 'error',
                    extra: { error },
                });
            }
        }
    }, [error]);

    return (
        <ErrorPage
            details={
                isRouteErrorResponse(error)
                    ? `${error.status} ${error.statusText}`
                    : undefined
            }
        />
    );
};

/** Язык страницы ошибки: из настроек, а если упало и хранилище, то по браузеру */
const errorPageLanguage = (): Language => {
    try {
        const language = store.getState().persistence.language;
        if (isLanguage(language)) {
            return language;
        }
    } catch {
        // хранилище недоступно: берём язык браузера
    }
    const browser =
        typeof navigator === 'undefined'
            ? ''
            : navigator.language.toLowerCase();
    return browser.includes('ru')
        ? 'ru'
        : browser.startsWith('zh')
          ? 'zh'
          : 'en';
};

/**
 * GH-398: упал сам интерфейс. Страница была только по-английски, а
 * единственная кнопка вела на главную и уводила с проекта. Теперь она на
 * языке человека: обновить страницу, уйти на главную и совет открыть сайт
 * без расширений, которые ломают страницу своими скриптами
 */
export const ErrorPage = ({
    details,
    onReload,
}: {
    details?: string;
    onReload?: () => void;
}) => {
    const texts = dictionary[errorPageLanguage()].error_page;
    return (
        <div
            role="alert"
            style={{
                padding: 24,
                backgroundColor: '#fff',
                color: '#000',
                maxWidth: 560,
                fontFamily: 'sans-serif',
            }}
        >
            <h2>{texts.title}</h2>
            {details ? <p>{details}</p> : null}
            <p>{texts.description}</p>
            <p>{texts.extensions}</p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button
                    onClick={() => {
                        onReload?.();
                        location.reload();
                    }}
                >
                    {texts.reload}
                </button>
                <button onClick={() => location.assign('/')}>
                    {texts.home}
                </button>
            </div>
        </div>
    );
};
