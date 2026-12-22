import type { ChatMessage } from '../../../viewModel/repository';
import {
    GUEST_CONTEXT_CHARS,
    guestConversation,
} from '../../../viewModel/utils/guestAgentContext.ts';

/** GH-388: что из ленты гостя уходит агенту, когда лента длиннее пределов сервера */
const feed = (...pairs: [string, string][]): ChatMessage[] =>
    pairs.flatMap(([request, response], index): ChatMessage[] => [
        {
            kind: 'request',
            id: index * 2,
            text: request,
            createdAt: '2026-12-22T00:00:00Z',
        },
        { kind: 'response', id: index * 2 + 1, text: response },
    ]);

const sizes = (messages: ChatMessage[]) =>
    guestConversation(messages).map((entry) => [
        entry.request.length,
        entry.response.length,
    ]);

test('a request that failed gives no pair and does not take the next answer', () => {
    const [failed, , asked, answered] = feed(
        ['упавший', ''],
        ['удачный', 'ответ']
    );

    expect(
        guestConversation([
            failed,
            { kind: 'error', id: 9, reason: 'timeout' },
            asked,
            answered,
        ])
    ).toEqual([
        expect.objectContaining({ request: 'удачный', response: 'ответ' }),
    ]);
});

test('the newest pairs win the place and the one that does not fit is cut', () => {
    const messages = feed(
        ['a'.repeat(10), 'b'.repeat(10)],
        ['c'.repeat(100), 'd'.repeat(15000)],
        ['e'.repeat(100), 'f'.repeat(9900)]
    );

    // последняя пара целиком, у средней укорочен ответ, первой места нет
    expect(sizes(messages)).toEqual([
        [100, 9900],
        [100, 9900],
    ]);
});

test('a long pasted request does not push out the question of the agent', () => {
    const messages = feed(['a'.repeat(50000), 'В каком стиле переписать?']);

    const [entry] = guestConversation(messages);

    expect(entry.response).toBe('В каком стиле переписать?');
    expect(entry.request.length + entry.response.length).toBe(
        GUEST_CONTEXT_CHARS
    );
});

test('when both sides are too long each gets a half', () => {
    expect(sizes(feed(['a'.repeat(50000), 'b'.repeat(50000)]))).toEqual([
        [GUEST_CONTEXT_CHARS / 2, GUEST_CONTEXT_CHARS / 2],
    ]);
});
