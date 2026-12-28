/** Телефон или планшет. iPad в Safari называет себя маком, но у мака нет касаний */
export const isPhoneOrTablet = (
    userAgent = navigator.userAgent,
    touchPoints = navigator.maxTouchPoints
): boolean =>
    /Android|iPhone|iPad|iPod|Opera Mini|IEMobile|WPDesktop/i.test(userAgent) ||
    (/Macintosh/.test(userAgent) && touchPoints > 1);

/** Приложения, которые открывают сайты у себя и называют себя в userAgent */
const KNOWN_APPS =
    /\bGSA\/|FBAN|FBAV|FB_IAB|Instagram|\bLine\/|Telegram|VKClient|VKAndroidApp|MicroMessenger|Snapchat|musical_ly|BytedanceWebview|YaApp|YaSearchApp/i;

/**
 * GH-287: встроенный браузер приложения (Google, Telegram, ВКонтакте). Файлы он
 * не сохраняет и не печатает, причём молча. Android отмечает такой браузер
 * знаком wv, а на iOS в userAgent нет слова Safari, которое есть у всех браузеров
 */
export const isInAppBrowser = (userAgent = navigator.userAgent): boolean =>
    KNOWN_APPS.test(userAgent) ||
    /;\s*wv\)/.test(userAgent) ||
    (/iPhone|iPad|iPod/.test(userAgent) && !/Safari\//.test(userAgent));
