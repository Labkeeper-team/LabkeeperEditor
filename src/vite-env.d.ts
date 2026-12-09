/// <reference types="vite/client" />
/// <reference types="vite-plugin-svgr/client" />

declare const __BUILD_INFO__: string;

interface Window {
    /** GH-329: проверка в index.html нашла браузер, который не разберёт сборку */
    __LABKEEPER_UNSUPPORTED_BROWSER__?: boolean;
}
