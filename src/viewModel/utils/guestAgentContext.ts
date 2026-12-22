import type { AgentHistoryEntry } from '../../model/domain';
import type { ChatMessage } from '../repository';

/**
 * Пределы поля history из спеки StartAgentUnauthorizedSpec. Лишнее сервер
 * отбросит сам, но кадр длиннее 256 КБ он не примет вовсе, поэтому длинную
 * ленту режем до отправки
 */
export const GUEST_CONTEXT_ENTRIES = 10;
export const GUEST_CONTEXT_CHARS = 20000;

/**
 * Место отдаётся новым записям. Не поместившаяся режется: ответу остаётся не
 * меньше половины места, иначе длинный вставленный текст вытеснил бы вопрос
 * агента, на который гость сейчас отвечает
 */
function fitToLimit(entries: AgentHistoryEntry[]): AgentHistoryEntry[] {
    const kept: AgentHistoryEntry[] = [];
    let left = GUEST_CONTEXT_CHARS;
    for (const entry of [...entries].reverse()) {
        const request = entry.request.slice(
            0,
            Math.max(left - entry.response.length, Math.floor(left / 2))
        );
        const response = entry.response.slice(0, left - request.length);
        // запись с пустой стороной сервер всё равно отбросит
        if (!request.trim() || !response.trim()) {
            break;
        }
        kept.unshift({ ...entry, request, response });
        left -= request.length + response.length;
    }
    return kept;
}

/**
 * GH-388: агент гостя не помнил прошлых сообщений, и ответ на его же
 * уточняющий вопрос терял смысл. Сервер разговор гостя не хранит, поэтому
 * последние пары ленты уходят с запуском, старые первыми. Запрос без ответа
 * (ошибка, прерванный прогон) пары не даёт: модели нечего из него помнить
 */
export function guestConversation(
    messages: readonly ChatMessage[]
): AgentHistoryEntry[] {
    const entries: AgentHistoryEntry[] = [];
    let request: Extract<ChatMessage, { kind: 'request' }> | null = null;
    for (const message of messages) {
        if (message.kind === 'request') {
            request = message;
        } else if (
            message.kind === 'response' &&
            request !== null &&
            message.text.trim()
        ) {
            entries.push({
                // сервер читает только request и response, но запись без id и
                // createdAt не проходит по схеме
                id: crypto.randomUUID(),
                request: request.text,
                response: message.text,
                createdAt: request.createdAt,
            });
            request = null;
        }
    }
    return fitToLimit(entries.slice(-GUEST_CONTEXT_ENTRIES));
}
