import type { ChatMessage } from '../repository';

/** Сколько прошлых пар «запрос — ответ» уходит с запросом гостя */
export const GUEST_CONTEXT_PAIRS = 3;
/** Длинный ответ режется: контекст гостя мал, а сервер отказывает слишком длинному запросу */
const REQUEST_LIMIT = 1000;
const RESPONSE_LIMIT = 1500;

export interface ConversationPair {
    request: string;
    response: string;
}

/**
 * Прошлые пары идут в одном тексте с новым запросом, и без оговорки модель
 * может снова выполнить старую просьбу, например ещё раз переписать документ
 */
const EARLIER_MESSAGES_HEADER =
    'Earlier messages of this chat, oldest first. They are context only: ' +
    'do not carry out the earlier requests again, answer the current request.';

const clip = (text: string, limit: number): string =>
    text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text;

/**
 * Последние пары из ленты чата, старые первыми. Запрос без ответа (ошибка,
 * прерванный прогон) пары не даёт: модели нечего из него помнить
 */
export function conversationPairs(
    messages: readonly ChatMessage[],
    limit = GUEST_CONTEXT_PAIRS
): ConversationPair[] {
    const pairs: ConversationPair[] = [];
    let request: string | null = null;
    for (const message of messages) {
        if (message.kind === 'request') {
            request = message.text;
        } else if (
            message.kind === 'response' &&
            request !== null &&
            message.text.trim()
        ) {
            pairs.push({ request, response: message.text });
            request = null;
        }
    }
    return pairs.slice(-limit);
}

/**
 * GH-388: агент гостя не помнил прошлых сообщений, и ответ на его же
 * уточняющий вопрос терял смысл. У гостевого запуска в спеке нет поля для
 * истории (серверная задача LabkeeperServer#808), поэтому прошлые пары идут
 * в тексте запроса. В ленте и в истории остаётся запрос как его набрали
 */
export function promptWithConversation(
    prompt: string,
    pairs: readonly ConversationPair[]
): string {
    if (pairs.length === 0) {
        return prompt;
    }
    const earlier = pairs
        .map(
            (pair) =>
                `User: ${clip(pair.request, REQUEST_LIMIT)}\nAssistant: ${clip(pair.response, RESPONSE_LIMIT)}`
        )
        .join('\n\n');
    return `${EARLIER_MESSAGES_HEADER}\n\n${earlier}\n\nCurrent request:\n${prompt}`;
}
