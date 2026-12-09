/** Сколько ждать, уходит ли страница, прежде чем говорить об обрыве связи */
export const LEAVE_GRACE_MS = 1500;

/**
 * GH-326: уходя со страницы (F5, переход к провайдеру входа), WebKit и Firefox
 * обрывают незаконченные запросы раньше pagehide, и axios отвечает тем же, что
 * при обрыве связи. Сообщение и событие об обрыве ждут: если за это время
 * пришли pagehide или beforeunload, страница уходит, и говорить не о чем.
 * Слушатели живут только на время ожидания: постоянный beforeunload в Firefox
 * выключает bfcache
 */
export function unlessLeavingPage(
    run: () => void,
    delayMs = LEAVE_GRACE_MS
): void {
    if (typeof window === 'undefined') {
        run();
        return;
    }
    let leaving = false;
    const onLeave = () => {
        leaving = true;
    };
    window.addEventListener('pagehide', onLeave);
    window.addEventListener('beforeunload', onLeave);
    setTimeout(() => {
        window.removeEventListener('pagehide', onLeave);
        window.removeEventListener('beforeunload', onLeave);
        if (!leaving) {
            run();
        }
    }, delayMs);
}
