import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/**
 * GH-303: столько ждём, прежде чем закрыть меню или подсказку, когда курсор
 * ушёл. По диагонали от кнопки к пункту меню курсор ненадолго выходит за край,
 * и мгновенное закрытие не давало до пункта дойти
 */
export const HOVER_CLOSE_DELAY_MS = 300;

/**
 * Закрытие по уходу курсора с задержкой. Курсор вернулся на кнопку или в само
 * окно раньше срока, и закрытие отменяется
 */
export const useHoverIntentClose = (
    close: () => void,
    delay = HOVER_CLOSE_DELAY_MS
) => {
    const timer = useRef<number | undefined>(undefined);
    const latestClose = useRef(close);

    useLayoutEffect(() => {
        latestClose.current = close;
    });

    const cancelClose = useCallback(() => {
        window.clearTimeout(timer.current);
        timer.current = undefined;
    }, []);

    const scheduleClose = useCallback(() => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
            timer.current = undefined;
            latestClose.current();
        }, delay);
    }, [delay]);

    useEffect(() => cancelClose, [cancelClose]);

    return { scheduleClose, cancelClose };
};
