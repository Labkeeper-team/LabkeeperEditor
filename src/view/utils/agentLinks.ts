/**
 * GH-193: ссылки и картинки в ответе агента. Картинку чат не грузит, а
 * показывает ссылкой, и её текстом была подпись. У картинок проекта подпись
 * всегда одна, image, и чем одна отличается от другой, видно не было
 */

/** Файл проекта в хранилище: путь в проекте идёт сразу за id проекта */
const PROJECT_FILE_URL = /\/project-[0-9a-f-]{36}\/([^?#]+)/i;
/** Подписи, которые ставят редактор и модель, когда сказать о картинке нечего */
const EMPTY_CAPTION =
    /^['"]?(?:image|img|picture|изображение)(?:\.\w+)?['"]?$/i;

const decoded = (path: string): string => {
    try {
        return decodeURIComponent(path);
    } catch {
        return path;
    }
};

export interface AgentLink {
    /** Куда ведёт щелчок. null: пути внутри проекта браузер не откроет, вышла бы страница самого проекта */
    href: string | null;
    caption: string;
    /** Файл проекта, о котором речь: показывается кодом рядом с подписью */
    file: string | null;
}

export function describeAgentLink(
    url: string | undefined,
    caption: string
): AgentLink {
    const target = url ?? '';
    const isAbsolute = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target);
    const file = isAbsolute
        ? (PROJECT_FILE_URL.exec(target)?.[1] ?? null)
        : target.startsWith('#')
          ? null
          : target.replace(/^\.?\/+/, '') || null;
    const path = file === null ? null : decoded(file);
    const text = EMPTY_CAPTION.test(caption.trim()) ? '' : caption.trim();
    const isFileName =
        path !== null && (path === text || path.endsWith(`/${text}`));
    return {
        href: isAbsolute ? target : null,
        caption: isFileName ? '' : text || (path ? '' : target || caption),
        file: path,
    };
}
