import { AgentHistoryEntry } from '../../model/domain.ts';
import { ChatMessage } from '../repository';

/**
 * GH-189: что откатывается в агентском режиме.
 * last: перед новым запросом правки прошлого прогона принимаются сами, откатить можно только последний.
 * range: правки копятся, и откат уносит все прогоны с тех пор, как правок не было
 */
export type AgentCheckpointMode = 'last' | 'range';
export const AGENT_DEFAULT_CHECKPOINT_MODE: AgentCheckpointMode = 'last';

/**
 * Последняя запись истории на момент, когда правок агента в проекте не было.
 * Откат удаляет записи новее неё, а её саму оставляет. null в полях: истории
 * тогда не было вовсе, и откатываются все записи
 */
export type AgentCheckpointBase = {
    entryId: string | null;
    createdAt: string | null;
    /**
     * GH-363: границу узнать не удалось (прогон шёл на другом устройстве,
     * история не загрузилась). Запись хранит только вопросы, а откат, как
     * без границы, берёт одну последнюю запись
     */
    unknown?: true;
    /**
     * GH-363: записи прогонов в режиме «Вопрос» после границы. Документ они не
     * меняли, и откат их не удаляет. Хранятся с границей: после перезагрузки
     * по записи истории режим уже не узнать
     */
    askEntryIds?: string[];
};

/** Граница неизвестна, а вопросы запомнить нужно */
export const UNKNOWN_CHECKPOINT_BASE: AgentCheckpointBase = {
    entryId: null,
    createdAt: null,
    unknown: true,
};

/** Сколько проектов помнит границу: старые вытесняются, чтобы localStorage не рос без конца */
export const AGENT_CHECKPOINT_PROJECTS_LIMIT = 50;

const entryTime = (createdAt: string | null): number => {
    if (createdAt === null) {
        return -Infinity;
    }
    const time = Date.parse(createdAt);
    return Number.isNaN(time) ? -Infinity : time;
};

/** Записи от старых к новым. Порядок ответа спека не задаёт, поэтому и лента, и откат идут по времени */
export function chronological(
    history: AgentHistoryEntry[]
): AgentHistoryEntry[] {
    return history
        .map((entry, index) => ({ entry, index }))
        .sort(
            (a, b) =>
                entryTime(a.entry.createdAt) - entryTime(b.entry.createdAt) ||
                a.index - b.index
        )
        .map(({ entry }) => entry);
}

/** Граница по текущей истории: её самая молодая запись */
export function checkpointBaseOf(
    history: AgentHistoryEntry[]
): AgentCheckpointBase {
    const sorted = chronological(history);
    const latest = sorted[sorted.length - 1];
    return latest
        ? { entryId: latest.id, createdAt: latest.createdAt }
        : { entryId: null, createdAt: null };
}

/**
 * Записи, которые уйдут при откате, от старых к новым. Без известной границы
 * берём одну последнюю: откат правок всё равно один на все, а удалить больше
 * записей, чем видно на экране, было бы хуже
 */
export function checkpointEntryIds(
    history: AgentHistoryEntry[],
    base: AgentCheckpointBase | undefined,
    /** GH-363: записи прогонов «Вопроса»: правок у них нет, и откат их не трогает */
    askEntryIds: ReadonlySet<string> = new Set()
): string[] {
    const sorted = chronological(history).filter(
        (entry) => !askEntryIds.has(entry.id)
    );
    if (!base || base.unknown) {
        const last = sorted[sorted.length - 1];
        return last ? [last.id] : [];
    }
    const baseTime = entryTime(base.createdAt);
    return sorted
        .filter(
            (entry) =>
                entry.id !== base.entryId &&
                entryTime(entry.createdAt) > baseTime
        )
        .map((entry) => entry.id);
}

/**
 * Свежие записи истории, которых лента ещё не знает, привязываются к запросам
 * ленты по тексту. Так запись, пришедшая после прогона, не рисуется второй раз
 * над тем же запросом, а у запроса появляется id для отката. Пары ищутся с
 * конца: повтор запроса после отказа, у которого записи нет, получает запись
 * своего прогона, а не неудачного. Идущий прогон записи ещё не имеет, его
 * запрос передаётся в pendingRequestId и не участвует
 */
export function linkHistoryToRequests(
    knownEntryIds: ReadonlySet<string>,
    history: AgentHistoryEntry[],
    messages: ChatMessage[],
    links: Readonly<Record<number, string>>,
    pendingRequestId: number | null = null
): Record<number, string> {
    const next = { ...links };
    const linkedEntries = new Set(Object.values(links));
    const pool = messages.filter(
        (message): message is Extract<ChatMessage, { kind: 'request' }> =>
            message.kind === 'request' &&
            next[message.id] === undefined &&
            message.id !== pendingRequestId
    );
    for (const entry of chronological(history).reverse()) {
        if (knownEntryIds.has(entry.id) || linkedEntries.has(entry.id)) {
            continue;
        }
        let index = pool.length - 1;
        while (index >= 0 && pool[index].text.trim() !== entry.request.trim()) {
            index -= 1;
        }
        if (index < 0) {
            continue;
        }
        next[pool[index].id] = entry.id;
        linkedEntries.add(entry.id);
        pool.splice(index, 1);
    }
    return next;
}

/**
 * С чего начинается подсвеченный кусок ленты: с записи истории или с запроса
 * текущей ленты. Всё, что ниже начала, входит в откат
 */
export type CheckpointStart =
    { kind: 'entry'; entryId: string } | { kind: 'request'; requestId: number };

export function checkpointStart({
    history,
    entryIds,
    links,
    messages,
    fromRequestId,
}: {
    history: AgentHistoryEntry[];
    entryIds: string[];
    links: Readonly<Record<number, string>>;
    messages: ChatMessage[];
    /** Запрос этой вкладки, отправленный, когда правок не было */
    fromRequestId: number | null;
}): CheckpointStart | null {
    const inRange = new Set(entryIds);
    const linkedEntries = new Set(Object.values(links));
    // записи истории рисуются выше ленты по времени, поэтому первая из них и есть начало
    const firstEntry = chronological(history).find(
        (entry) => inRange.has(entry.id) && !linkedEntries.has(entry.id)
    );
    if (firstEntry) {
        return { kind: 'entry', entryId: firstEntry.id };
    }
    const firstRequest = messages.find(
        (message) =>
            message.kind === 'request' &&
            ((links[message.id] !== undefined &&
                inRange.has(links[message.id])) ||
                message.id === fromRequestId)
    );
    return firstRequest
        ? { kind: 'request', requestId: firstRequest.id }
        : null;
}

/** Запросы ленты, которые откат уносит вместе с их шагами и ответами */
export function requestIdsFrom(
    messages: ChatMessage[],
    start: CheckpointStart | null
): number[] {
    if (!start) {
        return [];
    }
    const requests = messages.filter((message) => message.kind === 'request');
    if (start.kind === 'entry') {
        return requests.map((message) => message.id);
    }
    const index = requests.findIndex(
        (message) => message.id === start.requestId
    );
    return index < 0 ? [] : requests.slice(index).map((message) => message.id);
}

/** Лента без указанных прогонов: запрос уходит вместе со всем, что шло после него до следующего запроса */
export function withoutRuns(
    messages: ChatMessage[],
    requestIds: number[]
): ChatMessage[] {
    const drop = new Set(requestIds);
    let dropping = false;
    return messages.filter((message) => {
        if (message.kind === 'request') {
            dropping = drop.has(message.id);
        }
        return !dropping;
    });
}

/**
 * Привязки только тех запросов, что ещё в ленте. Запись, чей запрос ушёл из
 * ленты (откат, очистка), снова рисуется сама по себе
 */
export function liveLinks(
    messages: ChatMessage[],
    links: Readonly<Record<number, string>>
): Record<number, string> {
    const live: Record<number, string> = {};
    for (const message of messages) {
        if (message.kind === 'request' && links[message.id] !== undefined) {
            live[message.id] = links[message.id];
        }
    }
    return live;
}

/** GH-363: запрос ленты, отправленный в режиме «Вопрос» */
export const isAskRequest = (message: ChatMessage): boolean =>
    message.kind === 'request' && message.mode === 'ask';

/** Что сейчас откатывается и где это видно в ленте. null: правок агента нет, и откатывать нечего */
export type AgentCheckpointView = {
    /** Записи истории, которые откат удалит на сервере */
    entryIds: string[];
    start: CheckpointStart | null;
    /** Прогоны текущей ленты, которые откат уберёт с экрана */
    requestIds: number[];
    /**
     * GH-363: прогоны «Вопроса» в конце ленты. Они ничего не правили и стоят
     * под рамкой отката, а не в ней: с этого запроса лента идёт после рамки
     */
    afterRequestId: number | null;
    /** То же для записей истории, когда в ленте вкладки за ними ничего нет */
    afterEntryIds: string[];
};

/** Записи истории прогонов «Вопроса»: запомненные с границей и привязанные к запросам этой ленты */
export function askEntryIdsOf(
    messages: ChatMessage[],
    links: Readonly<Record<number, string>>,
    base: AgentCheckpointBase | undefined
): Set<string> {
    const ask = new Set(base?.askEntryIds ?? []);
    for (const message of messages) {
        if (isAskRequest(message) && links[message.id] !== undefined) {
            ask.add(links[message.id]);
        }
    }
    return ask;
}

export function agentCheckpointView({
    hunkCount,
    authenticated,
    history,
    links,
    messages,
    fromRequestId,
    base,
}: {
    hunkCount: number;
    authenticated: boolean;
    history: AgentHistoryEntry[];
    links: Readonly<Record<number, string>>;
    messages: ChatMessage[];
    fromRequestId: number | null;
    base: AgentCheckpointBase | undefined;
}): AgentCheckpointView | null {
    if (hunkCount === 0) {
        return null;
    }
    const live = liveLinks(messages, links);
    const askEntries = askEntryIdsOf(messages, live, base);
    // у гостя истории на сервере нет, и границу задаёт только запрос этой вкладки
    const entryIds = authenticated
        ? checkpointEntryIds(history, base, askEntries)
        : [];
    const start = checkpointStart({
        history,
        entryIds,
        links: live,
        messages,
        fromRequestId,
    });
    // GH-363: прогон «Вопроса» ничего не правил, откат его из ленты не убирает
    const requestIds = requestIdsFrom(messages, start).filter(
        (id) =>
            !messages.some(
                (message) => message.id === id && isAskRequest(message)
            )
    );
    // хвост из прогонов «Вопроса» встаёт под рамку: кнопки отката под ним
    // выглядели бы откатом самого вопроса
    const requests = messages.filter((message) => message.kind === 'request');
    let tail = requests.length;
    while (tail > 0 && isAskRequest(requests[tail - 1])) {
        tail -= 1;
    }
    const afterRequestId =
        start && tail < requests.length ? requests[tail].id : null;
    // записи истории рисуются выше ленты: их хвост под рамкой, только если в
    // рамке после них нет запросов этой вкладки
    let afterEntryIds: string[] = [];
    if (start?.kind === 'entry' && tail === 0) {
        const linked = new Set(Object.values(live));
        const shown = chronological(history).filter(
            (entry) => !linked.has(entry.id)
        );
        let from = shown.length;
        while (from > 0 && askEntries.has(shown[from - 1].id)) {
            from -= 1;
        }
        afterEntryIds = shown.slice(from).map((entry) => entry.id);
    }
    return { entryIds, start, requestIds, afterRequestId, afterEntryIds };
}
