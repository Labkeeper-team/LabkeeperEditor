import {
    FILE_NAME,
    FILE_URL,
    mockContext,
    mockSaveProgramRequest,
    mockUserInfoWithDefaultUser,
    PROJECT_ID,
    PROJECT_TITLE,
    USER_ID,
    withoutLockPauses,
} from '../common.ts';
import {
    AGENT_STOP_REASONS,
    AgentEvent,
    AgentRunMode,
    AgentStopReason,
} from '../../../model/rpi/agentSocket.ts';
import {
    CompileError,
    CompileErrorResult,
    CompileSuccessResult,
    ComputationalOutputSegment,
    Hunk,
    Program,
    ProjectType,
    TableStatement,
} from '../../../model/domain.ts';
import { Events } from '../../../model/service/ObserverService.ts';
import { MockViewModelRepository } from '../../../viewModel/repository';
import * as Sentry from '@sentry/react';

jest.mock('@sentry/react', () => ({
    captureException: jest.fn(),
    addBreadcrumb: jest.fn(),
}));

beforeEach(() => {
    jest.mocked(Sentry.captureException).mockClear();
});

const okResult = <T>(body: T) => ({
    code: 200,
    body,
    isOk: true,
    isUnauth: false,
    isForbidden: false,
});

const lastChatMessage = (ctx: {
    repository: { chatViewModelRepository: { messages: () => unknown[] } };
}) => {
    const list = ctx.repository.chatViewModelRepository.messages();
    return list[list.length - 1];
};

function setup(authenticated = true) {
    const ctx = mockContext();
    ctx.repository.userViewModelRepository.setUserInfo({
        isAuthenticated: authenticated,
        email: 'a@gmail.com',
        id: USER_ID,
        privacyPolicyAccepted: true,
        crossBorderDataTransferPolicyAccepted: true,
        tokenBalance: 10,
    });
    ctx.repository.projectViewModelRepository.setProject({
        projectId: PROJECT_ID,
        userId: USER_ID,
        title: PROJECT_TITLE,
        lastModified: '2026-09-06T14:00:00Z',
        isPublic: false,
        projectType: 'markdown',
        program: { segments: [], parameters: { roundStrategy: 'noRound' } },
    });
    ctx.repository.projectViewModelRepository.setReadOnly(false);
    // согласие на трансграничную передачу уже дано, иначе до отправки не дойдёт
    ctx.repository.persistenceViewModelRepository.setCrossBorderConsentAcceptedLocally(
        true
    );
    ctx.rpi.getAgentHistoryRequest = jest
        .fn()
        .mockResolvedValue(okResult({ history: [] }));
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [] }));
    ctx.rpi.listFilesRequest = jest
        .fn()
        .mockResolvedValue(okResult({ files: [] }));
    // после обрыва сервис сверяет программу с сервером
    ctx.rpi.getProjectRequest = jest.fn().mockResolvedValue(
        okResult({
            program: { segments: [], parameters: { roundStrategy: 'noRound' } },
        })
    );
    // по ТЗ перед стартом агента всё висящее дописывается на сервер
    mockSaveProgramRequest(ctx.rpi);
    return ctx;
}

const emptyProgram = {
    segments: [],
    parameters: { roundStrategy: 'noRound' as const },
};

const emit = (ctx: ReturnType<typeof setup>, event: AgentEvent) =>
    ctx.agentSocketState.handlers?.onEvent(event);

/** GH-295: на сервер уходит только программа с несохранённой правкой */
const editLocally = (ctx: ReturnType<typeof setup>) =>
    ctx.repository.ideViewModelRepository.markProgramChanged();

test('agent-start-sends-prompt-and-settings', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.agentSocketState.projectId).toBe(PROJECT_ID);
    expect(ctx.agentSocketState.started).toEqual({
        prompt: 'сделай таблицу',
        numberIterations: 500,
        maxTokens: 100000,
        compilationAllowed: true,
        mode: 'agent',
    });
    // поле очищается сразу, запрос уходит в ленту
    expect(ctx.repository.chatViewModelRepository.input()).toBe('');
    expect(ctx.repository.chatViewModelRepository.messages()).toHaveLength(1);
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe(
        'connecting'
    );
});

test('agent-settings-max-tokens-offers-login-to-a-guest', () => {
    const ctx = setup(false);
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');

    ctx.agentChatService.onMaxTokensChanged(200000);

    expect(ctx.repository.authViewModelRepository.currentView()).toBe('login');
    // значение осталось прежним, иначе гость поменял бы настройку в обход входа
    expect(ctx.repository.persistenceViewModelRepository.agentMaxTokens()).toBe(
        100000
    );
    // по источнику в аналитике видно, какая кнопка привела человека в окно входа
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_MODAL_OPENED,
        expect.objectContaining({ source: 'agent_settings' })
    );
    expect(onEvent).not.toHaveBeenCalledWith(
        Events.EVENT_AGENT_SETTINGS_CHANGED,
        expect.anything()
    );
});

test('agent-settings-iterations-offers-login-to-a-guest', () => {
    const ctx = setup(false);
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');

    ctx.agentChatService.onIterationsChanged(1000);

    expect(ctx.repository.authViewModelRepository.currentView()).toBe('login');
    expect(
        ctx.repository.persistenceViewModelRepository.agentIterations()
    ).toBe(500);
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_MODAL_OPENED,
        expect.objectContaining({ source: 'agent_settings' })
    );
    expect(onEvent).not.toHaveBeenCalledWith(
        Events.EVENT_AGENT_SETTINGS_CHANGED,
        expect.anything()
    );
});

test('agent-settings-stay-editable-for-an-authorized-user', () => {
    const ctx = setup();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');

    ctx.agentChatService.onMaxTokensChanged(200000);
    ctx.agentChatService.onIterationsChanged(1000);

    expect(ctx.repository.persistenceViewModelRepository.agentMaxTokens()).toBe(
        200000
    );
    expect(
        ctx.repository.persistenceViewModelRepository.agentIterations()
    ).toBe(1000);
    // окно входа авторизованному не показываем, проверка не должна быть шире гостя
    expect(ctx.repository.authViewModelRepository.currentView()).toBe('closed');
    expect(onEvent).not.toHaveBeenCalledWith(
        Events.EVENT_AUTH_MODAL_OPENED,
        expect.anything()
    );
});

test('agent-start-sends-compilation-turned-off-in-settings', async () => {
    const ctx = setup();
    ctx.agentChatService.onCompilationAllowedChanged(false);
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.agentSocketState.started).toEqual({
        prompt: 'сделай таблицу',
        numberIterations: 500,
        maxTokens: 100000,
        compilationAllowed: false,
        mode: 'agent',
    });
});

test('guest-agent-start-sends-the-saved-compilation-setting', async () => {
    const ctx = setup(false);
    // выбор сделан до выхода из аккаунта и лежит в браузере, как и итерации
    ctx.repository.persistenceViewModelRepository.setAgentCompilationAllowed(
        false
    );
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.agentSocketState.program).not.toBeNull();
    expect(ctx.agentSocketState.started).toMatchObject({
        compilationAllowed: false,
    });
});

// GH-348: гостю сервер своих 500 итераций и 100 000 токенов не даёт
test('guest-agent-start-sends-the-guest-limits-not-the-saved-ones', async () => {
    const ctx = setup(false);
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.agentSocketState.started).toMatchObject({
        numberIterations: 10,
        maxTokens: 20000,
    });
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AGENT_STARTED,
        expect.objectContaining({ iterations: 10, max_tokens: 20000 })
    );
});

test('agent-run-mode-toggle-sends-ask-and-back', async () => {
    const ctx = setup();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');

    ctx.agentChatService.onRunModeToggled();

    expect(ctx.repository.persistenceViewModelRepository.agentRunMode()).toBe(
        'ask'
    );
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AGENT_SETTINGS_CHANGED,
        expect.objectContaining({ setting: 'mode', value: 'ask' })
    );

    ctx.repository.chatViewModelRepository.setInput('что в сегменте 2?');
    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.agentSocketState.started).toMatchObject({ mode: 'ask' });

    await emit(ctx, {
        kind: 'finished',
        message: 'ответ',
        stopReason: 'Done',
    });
    expect(ctx.agentChatService.isRunning()).toBe(false);
    ctx.agentChatService.onRunModeToggled();

    expect(ctx.repository.persistenceViewModelRepository.agentRunMode()).toBe(
        'agent'
    );
});

test('agent-run-mode-from-a-foreign-stored-value-is-sent-as-agent', async () => {
    const ctx = setup();
    // так выглядит срез после отката фронта, который знал больше режимов
    ctx.repository.persistenceViewModelRepository.setAgentRunMode(
        'plan' as AgentRunMode
    );
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.agentSocketState.started).toMatchObject({ mode: 'agent' });
});

test('agent-run-mode-is-available-to-a-guest', async () => {
    const ctx = setup(false);

    ctx.agentChatService.onRunModeToggled();
    ctx.repository.chatViewModelRepository.setInput('что тут написано?');
    await ctx.agentChatService.onPromptSubmit();

    // режим не тратит токены сверх обычного прогона, окно входа ни к чему
    expect(ctx.repository.authViewModelRepository.currentView()).not.toBe(
        'login'
    );
    expect(ctx.agentSocketState.program).not.toBeNull();
    expect(ctx.agentSocketState.started).toMatchObject({ mode: 'ask' });
});

test('agent-run-mode-does-not-change-while-the-agent-runs', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    ctx.agentChatService.onRunModeToggled();

    expect(ctx.repository.persistenceViewModelRepository.agentRunMode()).toBe(
        'agent'
    );
});

test('agent-settings-compilation-offers-login-to-a-guest', () => {
    const ctx = setup(false);
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');

    ctx.agentChatService.onCompilationAllowedChanged(false);

    expect(ctx.repository.authViewModelRepository.currentView()).toBe('login');
    expect(
        ctx.repository.persistenceViewModelRepository.agentCompilationAllowed()
    ).toBe(true);
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AUTH_MODAL_OPENED,
        expect.objectContaining({ source: 'agent_settings' })
    );
    expect(onEvent).not.toHaveBeenCalledWith(
        Events.EVENT_AGENT_SETTINGS_CHANGED,
        expect.anything()
    );
});

test('agent-settings-compilation-turns-off-and-back-on-for-an-authorized-user', () => {
    const ctx = setup();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    const allowed = () =>
        ctx.repository.persistenceViewModelRepository.agentCompilationAllowed();

    ctx.agentChatService.onCompilationAllowedChanged(false);
    expect(allowed()).toBe(false);
    ctx.agentChatService.onCompilationAllowedChanged(true);
    expect(allowed()).toBe(true);

    expect(ctx.repository.authViewModelRepository.currentView()).toBe('closed');
    expect(
        onEvent.mock.calls
            .filter(([event]) => event === Events.EVENT_AGENT_SETTINGS_CHANGED)
            .map(([, properties]) => [properties?.setting, properties?.value])
    ).toEqual([
        ['compilation_allowed', false],
        ['compilation_allowed', true],
    ]);
});

test('agent-analytics-tells-whether-compilation-is-allowed', async () => {
    const ctx = setup();
    ctx.agentChatService.onCompilationAllowedChanged(false);
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();

    for (const event of [
        Events.EVENT_AGENT_PROMPT_SUBMITTED,
        Events.EVENT_AGENT_STARTED,
    ]) {
        expect(onEvent).toHaveBeenCalledWith(
            event,
            expect.objectContaining({ compilation_allowed: false })
        );
    }
});

test('agent-tool-call-describes-fresh-hunk', async () => {
    const ctx = setup();
    const hunk: Hunk = {
        id: 'k1',
        type: 'addLinesToFile',
        fileName: 'Table.xml',
        startLine: 1,
        endLine: 12,
    };
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [hunk] }));
    ctx.rpi.getProjectRequest = jest.fn().mockResolvedValue(
        okResult({
            projectId: PROJECT_ID,
            userId: USER_ID,
            title: PROJECT_TITLE,
            lastModified: '2026-09-06T14:00:00Z',
            isPublic: false,
            projectType: 'markdown',
            program: {
                segments: [],
                parameters: { roundStrategy: 'noRound' },
            },
        })
    );
    ctx.repository.chatViewModelRepository.setInput('добавь строки');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_file' });

    const messages = ctx.repository.chatViewModelRepository.messages();
    const event = messages.find((m) => m.kind === 'event');
    expect(event).toMatchObject({
        kind: 'event',
        labelKey: 'add_lines_to_file',
        file: 'Table.xml',
        lines: '#L1-12',
    });
});

test('agent-tool-call-without-hunks-still-shows-a-line', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('почитай файлы');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'toolCall', toolName: 'read_file' });

    const events = ctx.repository.chatViewModelRepository
        .messages()
        .filter((m) => m.kind === 'event');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ labelKey: 'read_file' });
});

// GH-464: шаг назывался «Агент выполнил действие», и проект перечитывался зря
test('agent-reads-the-documentation-without-refreshing-the-project', async () => {
    const ctx = setup();
    const { dictionary } = ctx.repository;
    ctx.repository.chatViewModelRepository.setInput('посчитай период');
    await ctx.agentChatService.onPromptSubmit();
    // список правок редактор спрашивает после любого шага, и после read_file тоже
    const requests = ['getProjectRequest', 'listFilesRequest'] as const;
    const before = requests.map(
        (name) => jest.spyOn(ctx.rpi, name).mock.calls.length
    );
    const changed = jest.spyOn(
        ctx.repository.ideViewModelRepository,
        'markDocumentChanged'
    );

    await emit(ctx, { kind: 'toolCall', toolName: 'read_wiki' });

    const [event] = ctx.repository.chatViewModelRepository
        .messages()
        .filter((message) => message.kind === 'event');
    expect(event).toMatchObject({ labelKey: 'read_wiki' });
    expect(dictionary.agent_chat.event.read_wiki).not.toBe(
        dictionary.agent_chat.event.unknown_tool
    );
    expect(changed).not.toHaveBeenCalled();
    expect(
        requests.map((name) => jest.mocked(ctx.rpi[name]).mock.calls.length)
    ).toEqual(before);
});

test('agent-model-finished-refreshes-token-balance', async () => {
    const ctx = setup();
    mockUserInfoWithDefaultUser(ctx.rpi);
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'modelFinished',
        totalTokens: 100,
        elapsedTimeMillis: 500,
    });

    expect(ctx.rpi.getUserInfoRequest).toHaveBeenCalledTimes(1);
    expect(ctx.repository.userViewModelRepository.tokenBalance()).toBe(0);
});

test('agent-finished-done-appends-response-and-unlocks', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });

    const messages = ctx.repository.chatViewModelRepository.messages();
    expect(messages[messages.length - 1]).toMatchObject({
        kind: 'response',
        text: 'готово',
    });
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('ok');
    expect(ctx.agentChatService.isRunning()).toBe(false);
});

// GH-191: процент контекста рисуется под ответом, поэтому числа едут вместе с ним
test('agent-finished-response-keeps-the-context-usage', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
        contextTokens: 31000,
        maxContextTokens: 100000,
    });

    const messages = ctx.repository.chatViewModelRepository.messages();
    expect(messages[messages.length - 1]).toEqual(
        expect.objectContaining({
            kind: 'response',
            contextTokens: 31000,
            maxContextTokens: 100000,
        })
    );
});

test.each([
    ['PaymentRequired'],
    ['Locked'],
    ['UnauthorizedLimitExceeded'],
    ['PromptTooLong'],
    ['ProviderUnavailable'],
    ['UnknownError'],
] as const)('agent-stop-reason-%s-shows-error', async (stopReason) => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'finished', message: null, stopReason });

    const messages = ctx.repository.chatViewModelRepository.messages();
    expect(messages[messages.length - 1]).toMatchObject({
        kind: 'error',
        reason: stopReason,
    });
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('error');
});

// GH-335: провайдер модели лежит. Это не сбой фронта и не повод входить: в Sentry не идёт
test('agent-stop-reason-ProviderUnavailable-is-not-reported-as-a-bug', async () => {
    const ctx = setup(false);
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'ProviderUnavailable',
        program: oneSegment('не применять'),
    });

    expect(Sentry.captureException).not.toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AGENT_FAILED,
        expect.objectContaining({ reason: 'ProviderUnavailable' })
    );
    // окно входа не открывается: вход провайдера не вернёт
    expect(ctx.repository.authViewModelRepository.currentView()).toBe('closed');
    expect(segmentText(ctx)).not.toBe('не применять');
});

// GH-320: сервер прислал причину, которой фронт не знает. Это сбой контракта:
// значение видно и в аналитике, и в Sentry, а не только UnknownError
test('agent-unknown-stop-reason-reaches-analytics-and-sentry-with-its-value', async () => {
    const ctx = setup();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'UnknownError',
        unknownStopReason: 'iterationLimit',
    });

    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AGENT_FAILED,
        expect.objectContaining({
            reason: 'UnknownError',
            unknown_stop_reason: 'iterationLimit',
        })
    );
    expect(Sentry.captureException).toHaveBeenCalledWith(
        expect.objectContaining({
            message: 'Unknown agent stop reason iterationLimit',
        }),
        expect.objectContaining({
            fingerprint: ['unexpected-error', 'agent.stop.unknown'],
        })
    );
});

// токены кончились посреди прогона: итог агента идёт ответом, под ним ошибка с покупкой
test('agent-stop-reason-PaymentRequired-with-summary-shows-it-before-the-error', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: 'добавил таблицу, собрать не успел',
        stopReason: 'PaymentRequired',
    });

    const messages = ctx.repository.chatViewModelRepository.messages();
    expect(messages.slice(-2)).toMatchObject([
        { kind: 'response', text: 'добавил таблицу, собрать не успел' },
        { kind: 'error', reason: 'PaymentRequired' },
    ]);
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('error');
});

test('agent-stop-reason-Locked-with-message-shows-only-the-error', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: 'текст',
        stopReason: 'Locked',
    });

    const messages = ctx.repository.chatViewModelRepository.messages();
    expect(messages.some((message) => message.kind === 'response')).toBe(false);
});

test.each([
    ['IterationLimit'],
    ['ContextOverflow'],
    ['Timeout'],
    ['QuotaExceeded'],
] as const)('agent-stop-reason-%s-keeps-the-answer', async (stopReason) => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: 'успел частично',
        stopReason,
    });

    const kinds = ctx.repository.chatViewModelRepository
        .messages()
        .map((m) => m.kind);
    // и ответ, и пояснение почему агент не доработал: пояснение не ошибка
    expect(kinds).toContain('response');
    expect(kinds).toContain('notice');
    expect(kinds).not.toContain('error');
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('ok');
});

const lastNotice = (ctx: ReturnType<typeof setup>) =>
    ctx.repository.chatViewModelRepository
        .messages()
        .filter((message) => message.kind === 'notice')
        .pop();

const kindsOf = (ctx: ReturnType<typeof setup>) =>
    ctx.repository.chatViewModelRepository.messages().map((m) => m.kind);

// GH-320: гостю совет поднять итерации или контекст не поможет, поможет вход
test.each([['IterationLimit'], ['ContextOverflow'], ['Timeout']] as const)(
    'guest-stopped-by-%s-gets-the-guest-limit-notice',
    async (stopReason) => {
        const ctx = setup(false);
        ctx.repository.chatViewModelRepository.setInput('оформи решение');

        await ctx.agentChatService.onPromptSubmit();
        await emit(ctx, {
            kind: 'finished',
            message: 'успел частично',
            stopReason,
            program: oneSegment('сделанное агентом'),
        });

        expect(kindsOf(ctx)).toContain('response');
        expect(lastNotice(ctx)).toMatchObject({
            reason: 'guest_partial_limit',
        });
        // сделанное остаётся в документе
        expect(segmentText(ctx)).toBe('сделанное агентом');
        // вход чистит ленту: запрос остаётся в поле, чтобы продолжить после входа
        expect(ctx.repository.chatViewModelRepository.input()).toBe(
            'оформи решение'
        );
        expect(ctx.repository.chatViewModelRepository.requestState()).toBe(
            'ok'
        );
    }
);

test('guest-stopped-by-a-quota-keeps-the-quota-notice', async () => {
    const ctx = setup(false);
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'QuotaExceeded',
    });

    expect(lastNotice(ctx)).toMatchObject({ reason: 'QuotaExceeded' });
});

test('signed-in-user-stopped-by-iterations-keeps-the-old-notice', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: 'успел частично',
        stopReason: 'IterationLimit',
    });

    expect(lastNotice(ctx)).toMatchObject({ reason: 'IterationLimit' });
    expect(ctx.repository.chatViewModelRepository.input()).toBe('');
});

const COMPILATION_LIMIT = 'error: compilation limit reached, at most 2 per run';

// GH-320: сервер кончил прогон чужой причиной и прислал вместо итога строку ошибки
test.each([
    [false, 'guest_compilation_limit'],
    [true, 'compilation_limit'],
] as const)(
    'compilation-limit-of-signed-in=%s-is-named-and-the-raw-error-is-hidden',
    async (authenticated, notice) => {
        const ctx = setup(authenticated);
        const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
        ctx.repository.chatViewModelRepository.setInput('собери');

        await ctx.agentChatService.onPromptSubmit();
        await emit(ctx, {
            kind: 'finished',
            message: COMPILATION_LIMIT,
            stopReason: 'IterationLimit',
        });

        expect(kindsOf(ctx)).not.toContain('response');
        expect(lastNotice(ctx)).toMatchObject({ reason: notice });
        expect(onEvent).toHaveBeenCalledWith(
            Events.EVENT_AGENT_FINISHED,
            expect.objectContaining({
                stop_reason: 'IterationLimit',
                compilation_limit: true,
            })
        );
    }
);

// без понятной причины строка ошибки сервера это единственное, что есть
// GH-320: при чужой причине остановки (LabkeeperServer#767) строка
// ошибки сервера единственное точное объяснение, её прятать нельзя
test('another server error with IterationLimit stays visible under the notice', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: 'error: latex session is locked',
        stopReason: 'IterationLimit',
    });

    expect(
        ctx.repository.chatViewModelRepository
            .messages()
            .map((m) => (m.kind === 'response' ? m.text : m.kind))
    ).toContain('error: latex session is locked');
    expect(lastNotice(ctx)).toMatchObject({ reason: 'IterationLimit' });
});

test('an agent summary quoting the limit is not the limit', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message:
            'Done. The tool said: compilation limit reached, so I stopped building.',
        stopReason: 'Done',
    });

    expect(lastNotice(ctx)).toBeUndefined();
});

test('the guest history keeps no raw limit string as the agent answer', async () => {
    const ctx = setup(false);
    ctx.repository.chatViewModelRepository.setInput('собери');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: COMPILATION_LIMIT,
        stopReason: 'IterationLimit',
    });

    const history =
        ctx.repository.persistenceViewModelRepository.guestAgentHistory();
    expect(history[history.length - 1]?.response).toBe('');
});

test('raw-server-error-of-a-finished-run-is-shown', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: 'error: something odd',
        stopReason: 'Done',
    });

    expect(lastChatMessage(ctx)).toMatchObject({
        kind: 'response',
        text: 'error: something odd',
    });
    expect(lastNotice(ctx)).toBeUndefined();
});

test('agent-null-message-does-not-add-empty-response', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'finished', message: null, stopReason: 'Done' });

    const kinds = ctx.repository.chatViewModelRepository
        .messages()
        .map((m) => m.kind);
    expect(kinds).not.toContain('response');
});

test('agent-connection-drop-unlocks-and-reports', async () => {
    const ctx = setup();
    const events: string[] = [];
    ctx.observerService.onEvent = (event: string) => events.push(event);
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    ctx.agentSocketState.handlers?.onClosed('closed');
    await settled();

    const messages = ctx.repository.chatViewModelRepository.messages();
    expect(messages[messages.length - 1]).toMatchObject({
        kind: 'error',
        reason: 'disconnected',
    });
    expect(ctx.agentChatService.isRunning()).toBe(false);
    expect(events).toContain(Events.EVENT_RPI_UNKNOWN);
    expect(events).not.toContain(Events.EVENT_AGENT_CONNECT_FAILED);
    expect(Sentry.captureException).toHaveBeenCalled();
});

// Sentry 4907df3a: сокет не открылся и со второй попытки. Это сеть или сервер,
// человек видит ошибку, аналитика считает сбой своим событием, а в Bugsink
// ошибкой кода он не уходит
test('agent-connect-failure-is-shown-and-counted-but-not-sent-to-bugsink', async () => {
    const ctx = setup(false);
    const events: { event: string; properties?: unknown }[] = [];
    ctx.observerService.onEvent = (event: string, properties?: unknown) =>
        events.push({ event, properties });
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    ctx.agentSocketState.handlers?.onClosed('connect_failed');
    await settled();

    expect(lastChatMessage(ctx)).toMatchObject({
        kind: 'error',
        reason: 'connect_failed',
    });
    expect(ctx.agentChatService.isRunning()).toBe(false);
    expect(events).toContainEqual(
        expect.objectContaining({
            event: Events.EVENT_AGENT_FAILED,
            properties: expect.objectContaining({ reason: 'connect_failed' }),
        })
    );
    expect(events).toContainEqual({
        event: Events.EVENT_AGENT_CONNECT_FAILED,
        properties: expect.objectContaining({
            authorized: false,
            mode: 'agent',
        }),
    });
    expect(events.map(({ event }) => event)).not.toContain(
        Events.EVENT_RPI_UNKNOWN
    );
    expect(Sentry.captureException).not.toHaveBeenCalled();
});

test('agent-timeout-unlocks-and-reports', async () => {
    const ctx = setup();
    const events: string[] = [];
    ctx.observerService.onEvent = (event: string) => events.push(event);
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();
    ctx.agentSocketState.handlers?.onClosed('timeout');
    await settled();

    const messages = ctx.repository.chatViewModelRepository.messages();
    expect(messages[messages.length - 1]).toMatchObject({
        kind: 'error',
        reason: 'timeout',
    });
    expect(events).toContain(Events.EVENT_AGENT_TIMEOUT);
    expect(events).toContain(Events.EVENT_AGENT_STARTED);
    expect(events).not.toContain(Events.EVENT_AGENT_CONNECT_FAILED);
    expect(Sentry.captureException).toHaveBeenCalled();
});

test('double-submit-starts-one-run', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('дважды');

    // второе нажатие приходит, пока первое ещё дописывает сохранения
    const first = ctx.agentChatService.onPromptSubmit();
    const second = ctx.agentChatService.onPromptSubmit();
    await Promise.all([first, second]);

    const requests = ctx.repository.chatViewModelRepository
        .messages()
        .filter((m) => m.kind === 'request');
    expect(requests).toHaveLength(1);
});

test('authorized-without-project-does-not-touch-transcript', async () => {
    const ctx = setup();
    ctx.repository.projectViewModelRepository.setProject(undefined);
    ctx.repository.chatViewModelRepository.setInput('привет');

    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.repository.chatViewModelRepository.messages()).toHaveLength(0);
    expect(ctx.repository.chatViewModelRepository.input()).toBe('привет');
    expect(ctx.agentChatService.isRunning()).toBe(false);
});

test('unauthorized-limit-exceeded-does-not-replace-program', async () => {
    const ctx = setup(false);
    ctx.repository.projectViewModelRepository.setCurrentProgram({
        segments: [{ type: 'md', parameters: {}, text: 'ORIGINAL' }],
        parameters: { roundStrategy: 'noRound' },
    });
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'UnauthorizedLimitExceeded',
        program: {
            segments: [{ type: 'md', parameters: {}, text: 'LLM GENERATED' }],
            parameters: { roundStrategy: 'noRound' },
        },
        hunks: [],
    });

    const program = ctx.repository.projectViewModelRepository.currentProgram();
    expect(program.segments[0].text).toBe('ORIGINAL');
    expect(ctx.repository.authViewModelRepository.currentView()).toBe('login');
});

/**
 * Лимит для незарегистрированных вошедшему приходить не должен, а если сервер
 * его всё-таки прислал, окном входа делу не поможешь: человек уже вошёл
 */
test('unauthorized-limit-does-not-open-login-for-an-authorized-user', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'UnauthorizedLimitExceeded',
    });

    expect(ctx.repository.authViewModelRepository.currentView()).toBe('closed');
    // молчать тут нельзя: нарушение контракта иначе не видно ниоткуда
    expect(Sentry.captureException).toHaveBeenCalled();
});

test('unauthorized-limit-does-not-report-a-guest', async () => {
    const ctx = setup(false);
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'UnauthorizedLimitExceeded',
    });

    // гостевой лимит это штатный отказ, в Sentry ему делать нечего
    expect(ctx.repository.authViewModelRepository.currentView()).toBe('login');
    expect(Sentry.captureException).not.toHaveBeenCalled();
});

/**
 * Под ошибкой гостю предлагают войти, а вход открывает проект заново и чистит
 * ленту. Запрос переживает это только в поле ввода, туда его и возвращаем
 */
test('agent-error-returns-the-prompt-to-a-guest', async () => {
    const ctx = setup(false);
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'UnknownError',
    });

    expect(ctx.repository.chatViewModelRepository.input()).toBe(
        'сделай таблицу'
    );
    // вход чистит ленту, и набранное должно остаться в поле после этого тоже
    ctx.agentChatService.onProjectChanged();
    expect(ctx.repository.chatViewModelRepository.input()).toBe(
        'сделай таблицу'
    );
});

test('agent-error-leaves-the-field-empty-for-an-authorized-user', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'UnknownError',
    });

    // вошедшему возвращать нечего: лента никуда не денется, запрос виден в ней
    expect(ctx.repository.chatViewModelRepository.input()).toBe('');
});

test('project-change-closes-session-and-clears-chat', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('привет');
    await ctx.agentChatService.onPromptSubmit();

    ctx.agentChatService.onProjectChanged();

    expect(ctx.agentSocketState.closeCalls).toBe(1);
    expect(ctx.repository.chatViewModelRepository.messages()).toHaveLength(0);
    expect(ctx.repository.chatViewModelRepository.history()).toHaveLength(0);
    expect(ctx.agentChatService.isRunning()).toBe(false);
});

test('tool-call-without-hunks-uses-plain-label', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('добавь');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'toolCall', toolName: 'add_segment' });

    const events = ctx.repository.chatViewModelRepository
        .messages()
        .filter((m) => m.kind === 'event');
    // без hunks нельзя назвать файл, поэтому нейтральный текст без предлога
    expect(events[0]).toMatchObject({ labelKey: 'add_segment_plain' });
});

test('history-loads-once-for-authenticated', async () => {
    const ctx = setup();
    ctx.rpi.getAgentHistoryRequest = jest.fn().mockResolvedValue(
        okResult({
            history: [
                {
                    id: 'h1',
                    request: 'вопрос',
                    response: 'ответ',
                    createdAt: '2026-09-06T14:23:00Z',
                },
            ],
        })
    );

    await ctx.agentChatService.onChatOpened();
    await ctx.agentChatService.onChatOpened();

    expect(ctx.rpi.getAgentHistoryRequest).toHaveBeenCalledTimes(1);
    expect(ctx.repository.chatViewModelRepository.history()).toHaveLength(1);
});

test('history-is-not-loaded-for-unauthorized', async () => {
    const ctx = setup(false);

    await ctx.agentChatService.onChatOpened();

    expect(ctx.rpi.getAgentHistoryRequest).not.toHaveBeenCalled();
});

test('history-clear-keeps-list-when-request-fails', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setHistory([
        {
            id: 'h1',
            request: 'вопрос',
            response: 'ответ',
            createdAt: '2026-09-06T14:23:00Z',
        },
    ]);
    ctx.rpi.clearAgentHistoryRequest = jest.fn().mockResolvedValue({
        code: 500,
        body: {},
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });

    await ctx.agentChatService.onClearHistoryClicked();

    expect(ctx.repository.chatViewModelRepository.history()).toHaveLength(1);
});

test('unauthorized-run-sends-program-and-applies-result', async () => {
    const ctx = setup(false);
    ctx.repository.chatViewModelRepository.setInput('сделай');

    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.agentSocketState.program).not.toBeNull();
    expect(ctx.rpi.getAgentHistoryRequest).not.toHaveBeenCalled();

    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
        program: {
            segments: [
                {
                    type: 'md',
                    parameters: {},
                    text: 'LLM GENERATED',
                },
            ],
            parameters: { roundStrategy: 'firstMeaningDigit' },
        },
        hunks: [],
    });

    const program = ctx.repository.projectViewModelRepository.currentProgram();
    expect(program.segments[0].text).toBe('LLM GENERATED');
    expect(ctx.repository.ideViewModelRepository.undoEnabled()).toBe(true);
});

test('GH-363: guest question keeps changes of the previous run', async () => {
    const ctx = setup(false);
    const HUNK: Hunk = {
        id: 'h1',
        type: 'addLinesToSegment',
        segmentId: 1,
        startLine: 1,
        endLine: 1,
    };
    ctx.repository.ideViewModelRepository.setHunks([HUNK]);
    ctx.repository.persistenceViewModelRepository.setAgentRunMode('ask');
    ctx.repository.chatViewModelRepository.setInput('что ты поменял?');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: 'добавил строку',
        stopReason: 'Done',
        program: emptyProgram,
        hunks: [],
    });

    expect(ctx.repository.ideViewModelRepository.hunks()).toEqual([HUNK]);
    expect(ctx.agentSocketState.started).toEqual(
        expect.objectContaining({ mode: 'ask' })
    );
});

test('unauthorized-redo-returns-agent-result-and-later-edit', async () => {
    const ctx = setup(false);
    const { programEditorService } = ctx;
    const text = () =>
        ctx.repository.projectViewModelRepository.currentProgram().segments[0]
            ?.text;
    programEditorService.onAddSegmentClicked('md');
    await programEditorService.onSegmentTextEdited(0, 'mine', 4);
    await programEditorService.onProgramSaveTimeout();
    ctx.repository.chatViewModelRepository.setInput('сделай');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
        program: {
            segments: [
                { type: 'md', parameters: { visible: true }, text: 'LLM' },
            ],
            parameters: { roundStrategy: 'noRound' },
        },
        hunks: [],
    });
    await programEditorService.onProgramSaveTimeout();
    await programEditorService.onSegmentTextEdited(0, 'LLM!', 4);
    await programEditorService.onProgramSaveTimeout();

    // у гостя ответ агента откатывается только через undo, значит и повтор должен его вернуть
    await programEditorService.onPrevVersionButtonClicked();
    await programEditorService.onPrevVersionButtonClicked();
    expect(text()).toBe('mine');
    await programEditorService.onNextVersionButtonClicked();
    expect(text()).toBe('LLM');
    await programEditorService.onNextVersionButtonClicked();
    expect(text()).toBe('LLM!');
});

test('unauthorized-redo-through-two-agent-replies-keeps-each-step', async () => {
    const ctx = setup(false);
    const { programEditorService } = ctx;
    const texts = () =>
        ctx.repository.projectViewModelRepository
            .currentProgram()
            .segments.map((segment) => segment.text);
    const agentReply = async (replyTexts: string[]) => {
        ctx.repository.chatViewModelRepository.setInput('сделай');
        await ctx.agentChatService.onPromptSubmit();
        await emit(ctx, {
            kind: 'finished',
            message: 'готово',
            stopReason: 'Done',
            program: {
                segments: replyTexts.map((text) => ({
                    type: 'md',
                    parameters: { visible: true },
                    text,
                })),
                parameters: { roundStrategy: 'noRound' },
            },
            hunks: [],
        });
        await programEditorService.onProgramSaveTimeout();
    };
    const step = async (kind: 'undo' | 'redo') => {
        if (kind === 'undo') {
            await programEditorService.onPrevVersionButtonClicked();
        } else {
            await programEditorService.onNextVersionButtonClicked();
        }
        await programEditorService.onProgramSaveTimeout();
        return texts();
    };
    programEditorService.onAddSegmentClicked('md');
    await programEditorService.onSegmentTextEdited(0, 'mine', 4);
    await programEditorService.onProgramSaveTimeout();
    await agentReply(['A', 'B']);
    await programEditorService.deleteSegment(1);
    await agentReply(['C']);

    // удаление между ответами правит сегменты первого ответа, и повтор первого ответа должен их не видеть
    const kinds: ('undo' | 'redo')[] = [
        'undo',
        'undo',
        'undo',
        'redo',
        'redo',
        'redo',
        'undo',
        'undo',
        'undo',
    ];
    const trail: string[][] = [];
    for (const kind of kinds) {
        trail.push(await step(kind));
    }

    expect(trail).toEqual([
        ['A'],
        ['A', 'B'],
        ['mine'],
        ['A', 'B'],
        ['A'],
        ['C'],
        ['A'],
        ['A', 'B'],
        ['mine'],
    ]);
});

test('agent-start-is-abandoned-when-the-project-changes-while-saving', async () => {
    const ctx = setup();
    editLocally(ctx);
    let releaseSave: () => void = () => {};
    ctx.rpi.saveProgramRequest = jest.fn().mockReturnValue(
        new Promise((resolve) => {
            releaseSave = () => resolve(okResult({}));
        })
    );
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    const submit = ctx.agentChatService.onPromptSubmit();
    // пока сохранение в сети, пользователь ушёл на другой проект
    ctx.agentChatService.onProjectChanged();
    releaseSave();
    await submit;

    expect(ctx.agentSocketState.started).toBeNull();
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('idle');
});

test('agent-does-not-start-when-saving-the-program-fails', async () => {
    const ctx = setup();
    editLocally(ctx);
    ctx.rpi.saveProgramRequest = jest.fn().mockResolvedValue({
        code: 500,
        body: {},
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await ctx.agentChatService.onPromptSubmit();

    // агент работал бы с прошлой версией проекта, запускать его нельзя
    expect(ctx.agentSocketState.started).toBeNull();
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('error');
    // причина отказа своя, иначе её не отличить от ошибки самого агента
    expect(
        ctx.repository.chatViewModelRepository
            .messages()
            .map((message) =>
                message.kind === 'error' ? message.reason : message.kind
            )
    ).toContain('save_failed');
});

// GH-318: 423 на сохранении значит, что сервер ещё завершает прошлый прогон
test('agent-start-refused-by-the-lock-of-the-previous-run-says-so', async () => {
    const ctx = setup();
    editLocally(ctx);
    ctx.rpi.saveProgramRequest = jest.fn().mockResolvedValue({
        code: 423,
        body: {},
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await withoutLockPauses(() => ctx.agentChatService.onPromptSubmit());

    expect(ctx.rpi.saveProgramRequest).toHaveBeenCalledTimes(3);
    expect(ctx.agentSocketState.started).toBeNull();
    expect(lastChatMessage(ctx)).toMatchObject({
        kind: 'error',
        reason: 'save_locked',
    });
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AGENT_FAILED,
        expect.objectContaining({ reason: 'save_locked' })
    );
    // запрос не ушёл, текст ждёт повтора в поле
    expect(ctx.repository.chatViewModelRepository.input()).toBe(
        'сделай таблицу'
    );
});

// GH-295: после сбоя программу перечитали с сервера, и прежняя ошибка сохранения уже неправда
test('program-save-error-clears-when-nothing-is-left-to-send', async () => {
    const ctx = setup();
    const ide = ctx.repository.ideViewModelRepository;
    editLocally(ctx);
    ctx.rpi.saveProgramRequest = jest.fn().mockResolvedValue({
        code: 500,
        body: {},
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();
    expect(ide.saveProjectRequestState()).toBe('error');

    // так перечитанную программу ставит IdeService.setNewProgram
    ctx.programService.setNewProgram(emptyProgram);
    ide.resetProgramRevisions();
    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.rpi.saveProgramRequest).toHaveBeenCalledTimes(1);
    expect(ide.saveProjectRequestState()).toBe('ok');
    expect(ctx.agentSocketState.started).not.toBeNull();
});

test('agent-start-refused-by-an-open-file-after-a-lock-names-the-save-failure', async () => {
    const ctx = setup();
    editLocally(ctx);
    ctx.rpi.saveProgramRequest = jest.fn().mockResolvedValue({
        code: 423,
        body: {},
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await withoutLockPauses(() => ctx.agentChatService.onPromptSubmit());

    // замок прошлого прогона остался в памяти, а теперь не сохраняется открытый файл
    withOpenFile(ctx);
    ctx.repository.ideViewModelRepository.markTextFileChanged();
    ctx.rpi.uploadFileRequest = jest.fn().mockResolvedValue({
        code: 500,
        body: {},
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });
    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.agentSocketState.started).toBeNull();
    expect(lastChatMessage(ctx)).toMatchObject({
        kind: 'error',
        reason: 'save_failed',
    });
});

test('agent-starts-once-a-short-lock-on-saving-is-released', async () => {
    const ctx = setup();
    editLocally(ctx);
    ctx.rpi.saveProgramRequest = jest
        .fn()
        .mockResolvedValueOnce({
            code: 423,
            body: {},
            isOk: false,
            isUnauth: false,
            isForbidden: false,
        })
        .mockResolvedValue(okResult({}));
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await withoutLockPauses(() => ctx.agentChatService.onPromptSubmit());

    expect(ctx.agentSocketState.started).not.toBeNull();
});

// GH-295: копия программы без своих правок могла устареть, и её отправка затёрла бы сервер
test('agent-start-does-not-resend-a-program-without-local-edits', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.rpi.saveProgramRequest).not.toHaveBeenCalled();
    expect(ctx.agentSocketState.started).not.toBeNull();
});

test('agent-start-saves-a-local-edit-first', async () => {
    const ctx = setup();
    editLocally(ctx);
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.rpi.saveProgramRequest).toHaveBeenCalledTimes(1);
    expect(ctx.agentSocketState.started).not.toBeNull();
    // сохранённое второй раз не уходит
    await ctx.programEditorService.onProgramSaveTimeout();
    expect(ctx.rpi.saveProgramRequest).toHaveBeenCalledTimes(1);
});

test('events-of-a-closed-session-do-not-reach-the-chat', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();
    const handlers = ctx.agentSocketState.handlers;

    ctx.agentChatService.onProjectChanged();
    await handlers?.onEvent({
        kind: 'finished',
        message: 'ответ от прошлого проекта',
        stopReason: 'Done',
    });
    handlers?.onClosed('closed');

    expect(ctx.repository.chatViewModelRepository.messages()).toHaveLength(0);
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('idle');
});

test('project-reset-closes-the-agent-session', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    ctx.repository.projectViewModelRepository.setReadOnly(false);
    ctx.resetService.resetProject();

    expect(ctx.agentSocketState.closeCalls).toBe(1);
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('idle');
});

test('history-clear-failure-tells-the-user', async () => {
    const ctx = setup();
    ctx.rpi.clearAgentHistoryRequest = jest.fn().mockResolvedValue({
        code: 500,
        body: {},
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });
    ctx.repository.chatViewModelRepository.setHistory([
        {
            id: '1',
            request: 'вопрос',
            response: 'ответ',
            createdAt: '2026-09-08T10:00:00Z',
        },
    ]);

    await ctx.agentChatService.onClearHistoryClicked();

    // история осталась на экране, значит про отказ надо сказать вслух
    expect(ctx.repository.chatViewModelRepository.history()).toHaveLength(1);
    expect(
        (ctx.repository as MockViewModelRepository).mockState().toasts
    ).toHaveLength(1);
});

test('agent-start-opens-one-connection', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await ctx.agentChatService.onPromptSubmit();
    // второе нажатие по той же кнопке не должно открыть вторую сессию
    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.agentSocketState.startCalls).toBe(1);
});

test('agent-events-append-to-transcript-in-order', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    await emit(ctx, {
        kind: 'modelFinished',
        totalTokens: 10,
        elapsedTimeMillis: 5,
    });
    await emit(ctx, { kind: 'toolCall', toolName: 'read_segment' });
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });

    expect(
        ctx.repository.chatViewModelRepository
            .messages()
            .map((message) =>
                message.kind === 'event' ? message.labelKey : message.kind
            )
    ).toEqual(['request', 'model_call', 'read_segment', 'response']);
});

// сборку агент запускает посреди прогона: после неё он ещё думает и правит
test('compilation-events-do-not-end-the-run', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('собери документ');
    await ctx.agentChatService.onPromptSubmit();

    const frames: AgentEvent[] = [
        { kind: 'compilationStarted' },
        {
            kind: 'compilationFinished',
            pdfUri: 'https://files.labkeeper.io/generated/result1.pdf',
            markdown: undefined,
        },
        {
            kind: 'compilationFailed',
            errors: { errors: [], unfinishedPdfUri: undefined },
        },
    ];
    for (const frame of frames) {
        await emit(ctx, frame);
        // после каждого кадра, иначе прогон, закрытый вторым кадром и снова открытый третьим, прошёл бы
        expect({
            frame: frame.kind,
            state: ctx.repository.chatViewModelRepository.requestState(),
            running: ctx.agentChatService.isRunning(),
            responses: ctx.repository.chatViewModelRepository
                .messages()
                .filter((message) => message.kind === 'response').length,
        }).toEqual({
            frame: frame.kind,
            state: 'running',
            running: true,
            responses: 0,
        });
    }

    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });

    const messages = ctx.repository.chatViewModelRepository.messages();
    expect(messages[messages.length - 1]).toMatchObject({
        kind: 'response',
        text: 'готово',
    });
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('ok');
});

test('prompt-too-long-returns-the-text-to-the-field', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('очень длинный запрос');
    await ctx.agentChatService.onPromptSubmit();
    expect(ctx.repository.chatViewModelRepository.input()).toBe('');

    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'PromptTooLong',
    });

    // сокращать текст человеку удобнее там, где он его писал
    expect(ctx.repository.chatViewModelRepository.input()).toBe(
        'очень длинный запрос'
    );
});

test('prompt-too-long-for-a-guest-does-not-replace-program', async () => {
    const ctx = setup(false);
    ctx.repository.projectViewModelRepository.setCurrentProgram({
        segments: [{ type: 'md', parameters: {}, text: 'ORIGINAL' }],
        parameters: { roundStrategy: 'noRound' },
    });
    ctx.repository.chatViewModelRepository.setInput('сделай');
    await ctx.agentChatService.onPromptSubmit();

    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'PromptTooLong',
        program: {
            segments: [{ type: 'md', parameters: {}, text: 'LLM GENERATED' }],
            parameters: { roundStrategy: 'noRound' },
        },
        hunks: [],
    });

    const program = ctx.repository.projectViewModelRepository.currentProgram();
    expect(program.segments[0].text).toBe('ORIGINAL');
});

test('quota-exceeded-for-a-guest-keeps-what-was-done', async () => {
    const ctx = setup(false);
    ctx.repository.projectViewModelRepository.setCurrentProgram({
        segments: [{ type: 'md', parameters: {}, text: 'ORIGINAL' }],
        parameters: { roundStrategy: 'noRound' },
    });
    ctx.repository.chatViewModelRepository.setInput('сделай');
    await ctx.agentChatService.onPromptSubmit();

    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'QuotaExceeded',
        program: {
            segments: [{ type: 'md', parameters: {}, text: 'ДО ЛИМИТА' }],
            parameters: { roundStrategy: 'noRound' },
        },
        hunks: [],
    });

    // упор в лимит на одном шаге не отменяет шаги до него
    const program = ctx.repository.projectViewModelRepository.currentProgram();
    expect(program.segments[0].text).toBe('ДО ЛИМИТА');
});

test('stop-reason-prompt-too-long-tracks-agent-failed', async () => {
    const ctx = setup();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'PromptTooLong',
    });

    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_AGENT_FAILED,
        expect.objectContaining({ reason: 'PromptTooLong' })
    );
    expect(Sentry.captureException).not.toHaveBeenCalled();
});

test.each([['PromptTooLong'], ['QuotaExceeded']] as const)(
    'stop-reason-%s-is-not-reported-as-a-failure',
    async (stopReason) => {
        const ctx = setup();
        ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
        await ctx.agentChatService.onPromptSubmit();

        await emit(ctx, { kind: 'finished', message: null, stopReason });

        // это ограничения, о которых сказали человеку, а не сбой для разбора
        expect(Sentry.captureException).not.toHaveBeenCalled();
    }
);

test('stop-reason-payment-required-reports-payment-event', async () => {
    const ctx = setup();
    const events: string[] = [];
    ctx.observerService.onEvent = (event: string) => events.push(event);
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'PaymentRequired',
    });

    expect(events).toContain(Events.EVENT_PAYMENT_REQUIRED);
    expect(events).toContain(Events.EVENT_AGENT_FAILED);
});

test('stop-reason-locked-reports-unknown-rpi-event', async () => {
    const ctx = setup();
    const events: string[] = [];
    ctx.observerService.onEvent = (event: string) => events.push(event);
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'Locked',
    });

    expect(events).toContain(Events.EVENT_RPI_UNKNOWN);
    expect(Sentry.captureException).toHaveBeenCalled();
});

test.each([
    ['authorized', true],
    ['guest', false],
] as const)(
    'stop-reason-locked-sends-one-project-locked-event-for-%s',
    async (_who, authenticated) => {
        const ctx = setup(authenticated);
        const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
        ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
        await ctx.agentChatService.onPromptSubmit();

        await emit(ctx, {
            kind: 'finished',
            message: null,
            stopReason: 'Locked',
        });

        const locked = onEvent.mock.calls.filter(
            ([event]) => event === Events.EVENT_PROJECT_LOCKED
        );
        expect(locked).toHaveLength(1);
        expect(locked[0][1]).toMatchObject({
            source: 'agent',
            operation: 'agent_run',
            expected: true,
            project_id: PROJECT_ID,
        });
    }
);

test.each(AGENT_STOP_REASONS.filter((reason) => reason !== 'Locked'))(
    'stop-reason-%s-does-not-send-project-locked-event',
    async (stopReason) => {
        const ctx = setup();
        const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
        ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
        await ctx.agentChatService.onPromptSubmit();

        await emit(ctx, { kind: 'finished', message: null, stopReason });

        // финал разобран до конца, иначе отсутствие события ничего не значит
        expect(['ok', 'error']).toContain(
            ctx.repository.chatViewModelRepository.requestState()
        );
        expect(onEvent).not.toHaveBeenCalledWith(
            Events.EVENT_PROJECT_LOCKED,
            expect.anything()
        );
    }
);

test('tool-call-reloads-the-program-for-a-segment-hunk', async () => {
    const ctx = setup();
    const hunk: Hunk = {
        id: 'k1',
        type: 'addLinesToSegment',
        segmentId: 2,
        startLine: 1,
        endLine: 3,
    };
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [hunk] }));
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();
    (ctx.rpi.getProjectRequest as jest.Mock) = jest
        .fn()
        .mockResolvedValue(
            okResult({ program: emptyProgram, lastProgramResult: undefined })
        );

    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });

    expect(ctx.rpi.listHunksRequest).toHaveBeenCalled();
    // сегментный hunk перезагружает программу, файлы при этом не трогаем
    expect(ctx.rpi.getProjectRequest).toHaveBeenCalled();
    expect(ctx.rpi.listFilesRequest).not.toHaveBeenCalled();
});

/**
 * Повторную правку того же места сервер дописывает в прежний hunk и id не
 * меняет, поэтому новых hunks после неё нет, а текст на сервере уже другой
 */

const oneSegment = (text: string): Program => ({
    segments: [{ id: 1, type: 'md', text, parameters: { visible: true } }],
    parameters: { roundStrategy: 'noRound' },
});

const addedLines = (endLine: number, text: string): Hunk => ({
    id: 'same',
    type: 'addLinesToSegment',
    segmentId: 1,
    startLine: 2,
    endLine,
    text,
});

function answerInTurn(hunks: Hunk[][], texts: string[]) {
    return {
        hunks: hunks.reduce(
            (mock, list) =>
                mock.mockResolvedValueOnce(okResult({ hunks: list })),
            jest.fn()
        ),
        project: texts.reduce(
            (mock, text) =>
                mock.mockResolvedValueOnce(
                    okResult({ program: oneSegment(text) })
                ),
            jest.fn()
        ),
    };
}

const segmentText = (ctx: ReturnType<typeof setup>) =>
    ctx.repository.projectViewModelRepository.currentProgram().segments[0]
        ?.text;

const events = (ctx: ReturnType<typeof setup>) =>
    ctx.repository.chatViewModelRepository
        .messages()
        .filter((message) => message.kind === 'event');

test('tool-call-reloads-the-program-when-the-same-hunk-grows', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('добавь две строки');
    await ctx.agentChatService.onPromptSubmit();
    const server = answerInTurn(
        [[addedLines(2, 'X')], [addedLines(3, 'X\nY')]],
        ['a\nX', 'a\nX\nY']
    );
    ctx.rpi.listHunksRequest = server.hunks;
    ctx.rpi.getProjectRequest = server.project;

    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });

    expect(segmentText(ctx)).toBe('a\nX\nY');
    // вторая строка ленты тоже знает, где правка
    expect(events(ctx)[1]).toMatchObject({
        labelKey: 'add_lines_to_segment',
        segmentId: 1,
        lines: '#L2-3',
    });
});

test('tool-call-reloads-the-program-when-the-agent-removes-its-own-lines', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('добавь и убери строку');
    await ctx.agentChatService.onPromptSubmit();
    // удалив всё, что добавил, агент убирает и сам hunk
    const server = answerInTurn([[addedLines(2, 'X')], []], ['a\nX', 'a']);
    ctx.rpi.listHunksRequest = server.hunks;
    ctx.rpi.getProjectRequest = server.project;

    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, {
        kind: 'toolCall',
        toolName: 'delete_lines_from_segment',
    });

    expect(segmentText(ctx)).toBe('a');
    expect(events(ctx)[1]).toMatchObject({
        labelKey: 'delete_lines_from_segment_plain',
    });
});

test('tool-call-reloads-the-program-for-a-hunk-left-from-a-previous-run', async () => {
    const ctx = setup();
    ctx.repository.ideViewModelRepository.setHunks([addedLines(2, 'X')]);
    ctx.repository.chatViewModelRepository.setInput('добавь ещё строку');
    await ctx.agentChatService.onPromptSubmit();
    const server = answerInTurn([[addedLines(3, 'X\nY')]], ['a\nX\nY']);
    ctx.rpi.listHunksRequest = server.hunks;
    ctx.rpi.getProjectRequest = server.project;

    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });

    expect(segmentText(ctx)).toBe('a\nX\nY');
    expect(events(ctx)[0]).toMatchObject({ segmentId: 1, lines: '#L2-3' });
});

test('tool-call-reloads-the-files-when-the-same-file-hunk-grows', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('допиши файл');
    await ctx.agentChatService.onPromptSubmit();
    const fileLines = (endLine: number, text: string): Hunk => ({
        id: 'same',
        type: 'addLinesToFile',
        fileName: 'notes.txt',
        startLine: 1,
        endLine,
        text,
    });
    ctx.rpi.listHunksRequest = answerInTurn(
        [[fileLines(1, 'A')], [fileLines(2, 'A\nB')]],
        []
    ).hunks;
    ctx.rpi.getProjectRequest = jest.fn();

    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_file' });
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_file' });

    expect(ctx.rpi.listFilesRequest).toHaveBeenCalledTimes(2);
    expect(ctx.rpi.getProjectRequest).not.toHaveBeenCalled();
});

/**
 * Не вышло перечитать или сокет оборвался: редактор мог разойтись с сервером,
 * и следующее сохранение записало бы старый текст поверх правки агента
 */

const failedResult = {
    code: 502,
    body: undefined,
    isOk: false,
    isUnauth: false,
    isForbidden: false,
};

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

function pending<T>() {
    let resolve: (value: T) => void = () => {};
    const promise = new Promise<T>((done) => (resolve = done));
    return { promise, resolve };
}

async function submitAndFailReload(ctx: ReturnType<typeof setup>) {
    ctx.repository.chatViewModelRepository.setInput('добавь строку');
    await ctx.agentChatService.onPromptSubmit();
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [addedLines(2, 'X')] }));
    ctx.rpi.getProjectRequest = jest.fn().mockResolvedValue(failedResult);
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
}

const savedTexts = (ctx: ReturnType<typeof setup>) =>
    (ctx.rpi.saveProgramRequest as jest.Mock).mock.calls.map(
        ([, program]) => (program as Program).segments[0]?.text
    );

test('failed-reload-is-retried-when-the-run-ends', async () => {
    const ctx = setup();
    await submitAndFailReload(ctx);
    ctx.rpi.getProjectRequest = jest
        .fn()
        .mockResolvedValue(okResult({ program: oneSegment('a\nX') }));

    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });

    expect(segmentText(ctx)).toBe('a\nX');
});

test('successful-resync-is-not-repeated-by-the-next-request', async () => {
    const ctx = setup();
    await submitAndFailReload(ctx);
    ctx.rpi.getProjectRequest = jest
        .fn()
        .mockResolvedValue(okResult({ program: oneSegment('a\nX') }));
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });
    (ctx.rpi.getProjectRequest as jest.Mock).mockClear();

    ctx.repository.chatViewModelRepository.setInput('ещё');
    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.rpi.getProjectRequest).not.toHaveBeenCalled();
});

test('failed-reload-is-retried-when-the-run-ends-with-an-error', async () => {
    const ctx = setup();
    await submitAndFailReload(ctx);
    ctx.rpi.getProjectRequest = jest
        .fn()
        .mockResolvedValue(okResult({ program: oneSegment('a\nX') }));

    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'UnknownError',
    });

    expect(segmentText(ctx)).toBe('a\nX');
});

test('run-stays-locked-until-the-program-is-resynced', async () => {
    const ctx = setup();
    await submitAndFailReload(ctx);
    const server = pending<unknown>();
    ctx.rpi.getProjectRequest = jest.fn().mockReturnValue(server.promise);

    const finished = emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });
    await settled();

    // пока старая программа в редакторе, человек не должен её править
    expect(ctx.agentChatService.isRunning()).toBe(true);
    server.resolve(okResult({ program: oneSegment('a\nX') }));
    await finished;
    expect(ctx.agentChatService.isRunning()).toBe(false);
});

test('dropped-connection-resyncs-the-program-before-unlocking', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('добавь строку');
    await ctx.agentChatService.onPromptSubmit();
    const server = pending<unknown>();
    ctx.rpi.getProjectRequest = jest.fn().mockReturnValue(server.promise);

    // события после обрыва выбрасываются, и правка агента могла остаться в очереди
    ctx.agentSocketState.handlers?.onClosed('closed');
    await settled();
    expect(ctx.agentChatService.isRunning()).toBe(true);

    server.resolve(okResult({ program: oneSegment('a\nX') }));
    await settled();
    expect(segmentText(ctx)).toBe('a\nX');
    expect(ctx.agentChatService.isRunning()).toBe(false);
});

test('connection-that-never-opened-does-not-resync', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('добавь строку');
    await ctx.agentChatService.onPromptSubmit();
    ctx.rpi.getProjectRequest = jest.fn();

    ctx.agentSocketState.handlers?.onClosed('connect_failed');
    await settled();

    expect(ctx.rpi.getProjectRequest).not.toHaveBeenCalled();
});

test('guest-connection-drop-does-not-resync', async () => {
    const ctx = setup(false);
    ctx.repository.chatViewModelRepository.setInput('добавь строку');
    await ctx.agentChatService.onPromptSubmit();
    ctx.rpi.getProjectRequest = jest.fn();

    ctx.agentSocketState.handlers?.onClosed('closed');
    await settled();

    expect(ctx.rpi.getProjectRequest).not.toHaveBeenCalled();
});

test('next-request-resyncs-and-does-not-send-the-fresh-program-back', async () => {
    const ctx = setup();
    await submitAndFailReload(ctx);
    // и в конце прогона сверить не вышло
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });
    ctx.rpi.getProjectRequest = jest
        .fn()
        .mockResolvedValue(okResult({ program: oneSegment('a\nX') }));
    (ctx.rpi.saveProgramRequest as jest.Mock).mockClear();

    ctx.repository.chatViewModelRepository.setInput('ещё');
    await ctx.agentChatService.onPromptSubmit();

    expect(segmentText(ctx)).toBe('a\nX');
    // GH-295: перечитанная программа и есть серверная, отправлять её незачем
    expect(savedTexts(ctx)).toEqual([]);
});

test('next-request-does-not-start-over-a-stale-program', async () => {
    const ctx = setup();
    await submitAndFailReload(ctx);
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });
    (ctx.rpi.saveProgramRequest as jest.Mock).mockClear();
    ctx.agentSocketState.started = null;

    ctx.repository.chatViewModelRepository.setInput('ещё');
    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.rpi.saveProgramRequest).not.toHaveBeenCalled();
    expect(ctx.agentSocketState.started).toBeNull();
    const messages = ctx.repository.chatViewModelRepository.messages();
    // своя причина: дело не в сохранении, а в том, что программа не сверена
    expect(messages[messages.length - 1]).toMatchObject({
        kind: 'error',
        reason: 'sync_failed',
    });
});

test('project-change-forgets-a-stale-program', async () => {
    const ctx = setup();
    await submitAndFailReload(ctx);
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });

    ctx.agentChatService.onProjectChanged();
    ctx.rpi.getProjectRequest = jest.fn();
    ctx.repository.chatViewModelRepository.setInput('в новом проекте');
    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.rpi.getProjectRequest).not.toHaveBeenCalled();
    expect(ctx.agentSocketState.started).toMatchObject({
        prompt: 'в новом проекте',
    });
});

test('late-reload-after-a-drop-keeps-what-the-user-typed', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('добавь строку');
    await ctx.agentChatService.onPromptSubmit();
    ctx.rpi.listHunksRequest = answerInTurn([[addedLines(2, 'X')]], []).hunks;
    const late = pending<unknown>();
    ctx.rpi.getProjectRequest = jest
        .fn()
        .mockReturnValueOnce(late.promise)
        .mockResolvedValueOnce(okResult({ program: oneSegment('a\nX') }));

    const toolCall = emit(ctx, {
        kind: 'toolCall',
        toolName: 'add_lines_to_segment',
    });
    await settled();
    ctx.agentSocketState.handlers?.onClosed('closed');
    await settled();
    // сверка прошла, замок снят, и человек начал печатать
    ctx.repository.projectViewModelRepository.setCurrentProgram(
        oneSegment('мой текст')
    );
    ctx.repository.ideViewModelRepository.markProgramChanged();
    late.resolve(okResult({ program: oneSegment('a\nX') }));
    await toolCall;

    expect(segmentText(ctx)).toBe('мой текст');
    // опоздавший ответ старше сверки при обрыве: следующий запрос набранное не затирает
    (ctx.rpi.getProjectRequest as jest.Mock).mockClear();
    (ctx.rpi.saveProgramRequest as jest.Mock).mockClear();
    ctx.repository.chatViewModelRepository.setInput('ещё');
    await ctx.agentChatService.onPromptSubmit();
    expect(ctx.rpi.getProjectRequest).not.toHaveBeenCalled();
    expect(segmentText(ctx)).toBe('мой текст');
    expect(ctx.rpi.saveProgramRequest).toHaveBeenCalledTimes(1);
});

// GH-295: ревизия сдвинулась посреди прогона, и перечитанная правка агента отброшена.
// Без сверки в конце в редакторе осталась бы старая программа, и её сохранение
// затёрло бы правку агента на сервере
test('reload-dropped-during-the-run-is-redone-when-the-run-ends', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('добавь строку');
    await ctx.agentChatService.onPromptSubmit();
    ctx.repository.projectViewModelRepository.setCurrentProgram(
        oneSegment('a')
    );
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [addedLines(2, 'X')] }));
    const dropped = pending<unknown>();
    ctx.rpi.getProjectRequest = jest
        .fn()
        .mockReturnValueOnce(dropped.promise)
        .mockResolvedValue(okResult({ program: oneSegment('a\nX') }));

    const toolCall = emit(ctx, {
        kind: 'toolCall',
        toolName: 'add_lines_to_segment',
    });
    await settled();
    ctx.repository.ideViewModelRepository.markProgramChanged();
    dropped.resolve(okResult({ program: oneSegment('a\nX') }));
    await toolCall;
    expect(segmentText(ctx)).toBe('a');

    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });

    expect(segmentText(ctx)).toBe('a\nX');
});

test('reload-answer-for-a-left-project-is-dropped', async () => {
    const ctx = setup();
    ctx.repository.chatViewModelRepository.setInput('добавь строку');
    await ctx.agentChatService.onPromptSubmit();
    ctx.rpi.listHunksRequest = answerInTurn([[addedLines(2, 'X')]], []).hunks;
    const server = pending<unknown>();
    ctx.rpi.getProjectRequest = jest.fn().mockReturnValue(server.promise);

    const toolCall = emit(ctx, {
        kind: 'toolCall',
        toolName: 'add_lines_to_segment',
    });
    await settled();
    // человек ушёл в другой проект, пока ехала программа прошлого
    ctx.agentChatService.onProjectChanged();
    ctx.repository.projectViewModelRepository.setCurrentProgram(
        oneSegment('проект B')
    );
    server.resolve(okResult({ program: oneSegment('проект A') }));
    await toolCall;
    await settled();

    expect(segmentText(ctx)).toBe('проект B');
    expect(
        ctx.repository.ideViewModelRepository.editorNavigationTarget()
    ).toBeFalsy();
});

/** Инструмент, которого фронт ещё не знает: сервер добавляет их раньше, чем обновится фронт, и такой инструмент может писать, не оставив понятных hunks */

const NEW_TOOL = 'replace_in_segment';

async function runNewTool(ctx: ReturnType<typeof setup>, serverText: string) {
    ctx.repository.chatViewModelRepository.setInput('перепиши сегмент');
    await ctx.agentChatService.onPromptSubmit();
    ctx.rpi.getProjectRequest = jest
        .fn()
        .mockResolvedValue(okResult({ program: oneSegment(serverText) }));
    (ctx.rpi.listFilesRequest as jest.Mock).mockClear();
    await emit(ctx, { kind: 'toolCall', toolName: NEW_TOOL });
}

test('unknown-tool-call-brings-its-edit-into-the-editor', async () => {
    const ctx = setup();

    await runNewTool(ctx, 'текст агента');

    expect(segmentText(ctx)).toBe('текст агента');
    // файлы он мог поменять так же молча
    expect(ctx.rpi.listFilesRequest).toHaveBeenCalledTimes(1);
    expect(events(ctx)).toEqual([
        expect.objectContaining({ labelKey: 'unknown_tool' }),
    ]);
});

test('next-request-after-an-unknown-tool-does-not-overwrite-its-edit', async () => {
    const ctx = setup();
    await runNewTool(ctx, 'текст агента');
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });
    (ctx.rpi.saveProgramRequest as jest.Mock).mockClear();

    ctx.repository.chatViewModelRepository.setInput('ещё');
    await ctx.agentChatService.onPromptSubmit();

    // сохранение заменяет программу целиком, старая затёрла бы текст агента на сервере.
    // GH-295: своих правок у человека нет, и программа не отправляется вовсе
    expect(segmentText(ctx)).toBe('текст агента');
    expect(savedTexts(ctx)).toEqual([]);
    expect(ctx.agentSocketState.started).not.toBeNull();
});

test('unknown-tool-call-of-a-guest-gives-the-common-line-without-requests', async () => {
    const ctx = setup(false);
    ctx.repository.chatViewModelRepository.setInput('перепиши сегмент');
    await ctx.agentChatService.onPromptSubmit();

    await emit(ctx, { kind: 'toolCall', toolName: NEW_TOOL });

    expect(events(ctx)).toEqual([
        expect.objectContaining({ labelKey: 'unknown_tool' }),
    ]);
    // гостю программа с правками приезжает в финале, с сервера читать нечего
    expect(ctx.rpi.getProjectRequest).not.toHaveBeenCalled();
    expect(ctx.rpi.listFilesRequest).not.toHaveBeenCalled();
});

/** Открыт текстовый файл, а незнакомый инструмент может его удалить или переименовать */
function withOpenFile(ctx: ReturnType<typeof setup>) {
    ctx.repository.projectViewModelRepository.setFiles([
        { autogenerated: false, fileName: FILE_NAME, url: FILE_URL },
    ]);
    ctx.repository.ideViewModelRepository.setActiveTextFile(FILE_NAME);
    ctx.repository.ideViewModelRepository.setTextFileContent('старый текст');
    ctx.repository.ideViewModelRepository.setLoadTextFileRequestState('ok');
    ctx.rpi.uploadFileRequest = jest.fn().mockResolvedValue(okResult({}));
    global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => 'старый текст',
    });
}

async function runFileTool(
    ctx: ReturnType<typeof setup>,
    files: { fileName: string; url: string }[],
    hunks: Hunk[] = []
) {
    ctx.repository.chatViewModelRepository.setInput('убери файл');
    await ctx.agentChatService.onPromptSubmit();
    ctx.rpi.listFilesRequest = jest.fn().mockResolvedValue(
        okResult({
            files: files.map((file) => ({ autogenerated: false, ...file })),
        })
    );
    ctx.rpi.listHunksRequest = jest.fn().mockResolvedValue(okResult({ hunks }));
    // файла на сервере больше нет
    global.fetch = jest.fn().mockResolvedValue({
        ok: files.length > 0,
        status: files.length > 0 ? 200 : 404,
        text: async () => 'старый текст',
    });
    await emit(ctx, { kind: 'toolCall', toolName: 'delete_file' });
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });
}

test('open-file-removed-by-an-unknown-tool-is-closed', async () => {
    const ctx = setup();
    withOpenFile(ctx);

    await runFileTool(ctx, []);
    (ctx.rpi.uploadFileRequest as jest.Mock).mockClear();
    ctx.repository.chatViewModelRepository.setInput('ещё');
    await ctx.agentChatService.onPromptSubmit();

    expect(ctx.repository.ideViewModelRepository.activeTextFile()).toBeNull();
    // открытым он ушёл бы на сервер со следующим запросом и ожил бы там
    expect(ctx.rpi.uploadFileRequest).not.toHaveBeenCalled();
});

test('open-file-that-survives-an-unknown-tool-stays-open', async () => {
    const ctx = setup();
    withOpenFile(ctx);

    await runFileTool(ctx, [{ fileName: FILE_NAME, url: FILE_URL }]);

    expect(ctx.repository.ideViewModelRepository.activeTextFile()).toBe(
        FILE_NAME
    );
});

test('open-file-known-only-from-hunks-stays-open', async () => {
    const ctx = setup();
    withOpenFile(ctx);

    // файл, который агент создал, может быть виден только по hunks
    await runFileTool(
        ctx,
        [],
        [{ id: 'a', type: 'addFile', fileName: FILE_NAME }]
    );

    expect(ctx.repository.ideViewModelRepository.activeTextFile()).toBe(
        FILE_NAME
    );
});

/**
 * На телефоне чат и редактор это разные экраны. После прогона агента телефон
 * открывает редактор там, где агент правил последним
 */

const threeSegments = {
    segments: [
        {
            id: 1,
            type: 'md',
            text: 'a\nb\nc\nd\ne\nf\ng',
            parameters: { visible: true },
        },
        { id: 2, type: 'md', text: 'a\nb\nc', parameters: { visible: true } },
        {
            id: 3,
            type: 'md',
            text: 'a\nb\nc\nd\ne',
            parameters: { visible: true },
        },
    ],
    parameters: { roundStrategy: 'noRound' as const },
} as Program;

const segmentHunk = (
    id: string,
    segmentId: number,
    startLine: number
): Hunk => ({
    id,
    type: 'addLinesToSegment',
    segmentId,
    startLine,
    endLine: startLine,
});

function phoneSetup(authenticated = true) {
    const ctx = setup(authenticated);
    ctx.repository.projectViewModelRepository.setCurrentProgram(threeSegments);
    ctx.rpi.getProjectRequest = jest
        .fn()
        .mockResolvedValue(okResult({ program: threeSegments }));
    ctx.repository.settingsViewModelRepository.setMobileView = jest.fn();
    return ctx;
}

const openedEditorAt = (ctx: ReturnType<typeof phoneSetup>) => ({
    view: (
        ctx.repository.settingsViewModelRepository.setMobileView as jest.Mock
    ).mock.calls,
    target: ctx.repository.ideViewModelRepository.editorNavigationTarget(),
});

test('finished-run-on-a-phone-opens-the-last-change', async () => {
    const ctx = phoneSetup();
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValueOnce(okResult({ hunks: [segmentHunk('a', 2, 1)] }))
        .mockResolvedValueOnce(
            okResult({
                hunks: [
                    segmentHunk('a', 2, 1),
                    segmentHunk('b', 3, 4),
                    segmentHunk('c', 1, 7),
                ],
            })
        );
    ctx.repository.chatViewModelRepository.setInput('сделай');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });

    await ctx.agentChatService.onAgentFinishedOnPhone();

    // последняя правка это сегмент 1, а не первая из последней пачки
    expect(openedEditorAt(ctx)).toEqual({
        view: [['editor']],
        target: { segmentIndex: 0, line: 7, focus: false },
    });
});

test('finished-guest-run-on-a-phone-opens-the-last-change', async () => {
    const ctx = phoneSetup(false);
    ctx.repository.chatViewModelRepository.setInput('сделай');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
        program: threeSegments,
        hunks: [segmentHunk('a', 1, 2), segmentHunk('b', 3, 5)],
    });

    await ctx.agentChatService.onAgentFinishedOnPhone();

    expect(openedEditorAt(ctx)).toEqual({
        view: [['editor']],
        target: { segmentIndex: 2, line: 5, focus: false },
    });
});

test('finished-run-without-changes-on-a-phone-stays-in-chat', async () => {
    const ctx = phoneSetup();
    ctx.repository.chatViewModelRepository.setInput('что тут написано');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'finished', message: 'ответ', stopReason: 'Done' });

    await ctx.agentChatService.onAgentFinishedOnPhone();

    // агент только ответил, человек читает ответ, уводить его некуда
    expect(openedEditorAt(ctx).view).toEqual([]);
});

test('failed-run-on-a-phone-stays-in-chat', async () => {
    const ctx = phoneSetup();
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [segmentHunk('a', 2, 1)] }));
    ctx.repository.chatViewModelRepository.setInput('сделай');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, {
        kind: 'finished',
        message: null,
        stopReason: 'UnknownError',
    });

    await ctx.agentChatService.onAgentFinishedOnPhone();

    // ошибка написана в чате, её надо прочитать там
    expect(openedEditorAt(ctx).view).toEqual([]);
});

test('next-run-forgets-the-previous-change', async () => {
    const ctx = phoneSetup();
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [segmentHunk('a', 2, 1)] }));
    ctx.repository.chatViewModelRepository.setInput('сделай');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });

    ctx.repository.chatViewModelRepository.setInput('а что получилось');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'finished', message: 'ответ', stopReason: 'Done' });
    await ctx.agentChatService.onAgentFinishedOnPhone();

    expect(openedEditorAt(ctx).view).toEqual([]);
});

test('history-load-failure-shows-empty-state', async () => {
    const ctx = setup();
    ctx.rpi.getAgentHistoryRequest = jest.fn().mockResolvedValue({
        code: 500,
        body: {},
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });

    await ctx.agentChatService.onChatOpened();

    expect(ctx.repository.chatViewModelRepository.historyRequestState()).toBe(
        'error'
    );
    expect(ctx.repository.chatViewModelRepository.history()).toHaveLength(0);
});

// GH-388: гость чистит ленту у себя: истории на сервере у него нет
test('history-clear-for-unauthorized-is-local', async () => {
    const ctx = setup(false);
    ctx.rpi.clearAgentHistoryRequest = jest.fn();
    ctx.repository.chatViewModelRepository.appendMessage({
        kind: 'request',
        text: 'Напиши статью',
        createdAt: '2026-12-22T00:00:00Z',
    });

    await ctx.agentChatService.onClearHistoryClicked();

    expect(ctx.rpi.clearAgentHistoryRequest).not.toHaveBeenCalled();
    expect(ctx.repository.chatViewModelRepository.messages()).toHaveLength(0);
});

test('unauthorized-agent-stores-hunks', async () => {
    const ctx = setup(false);
    const hunk: Hunk = {
        id: 'k1',
        type: 'addSegment',
        segmentId: 1,
    };
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
        program: emptyProgram,
        hunks: [hunk],
    });

    expect(ctx.repository.ideViewModelRepository.hunks()).toEqual([hunk]);
});

/**
 * GH-388: агент гостя не помнил прошлых сообщений. На «Напиши статью» он
 * спрашивал тему, а ответ «что-нибудь по математике» терял смысл
 */
describe('guest agent remembers the earlier messages of the chat', () => {
    const guestRun = async (
        ctx: ReturnType<typeof setup>,
        prompt: string,
        reply: string | null
    ) => {
        ctx.repository.chatViewModelRepository.setInput(prompt);
        await ctx.agentChatService.onPromptSubmit();
        const sent = {
            prompt: ctx.agentSocketState.started?.prompt,
            history: ctx.agentSocketState.history,
        };
        await emit(ctx, {
            kind: 'finished',
            message: reply,
            stopReason: 'Done',
            program: emptyProgram,
            hunks: [],
        });
        return sent;
    };

    test('the second request carries the first pair', async () => {
        const ctx = setup(false);

        const first = await guestRun(ctx, 'Напиши статью', 'О чём статья?');
        const second = await guestRun(
            ctx,
            'Что-нибудь по математике',
            'готово'
        );

        // первому запросу помнить нечего, без поля сервер начинает новый разговор
        expect(first).toEqual({ prompt: 'Напиши статью', history: undefined });
        // сам запрос уходит как его набрали, прошлое едет отдельным полем
        expect(second.prompt).toBe('Что-нибудь по математике');
        expect(second.history).toEqual([
            {
                id: expect.stringMatching(/^[0-9a-f-]{36}$/),
                request: 'Напиши статью',
                response: 'О чём статья?',
                createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
            },
        ]);
    });

    test('only the last ten pairs go with the request, oldest first', async () => {
        const ctx = setup(false);
        for (let n = 1; n <= 11; n++) {
            await guestRun(ctx, `запрос ${n}`, `ответ ${n}`);
        }

        const sent = await guestRun(ctx, 'запрос 12', 'ответ 12');

        expect(sent.history?.map((entry) => entry.request)).toEqual(
            [2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => `запрос ${n}`)
        );
        expect(sent.history?.[9]?.response).toBe('ответ 11');
    });

    test('a run without an answer is not remembered', async () => {
        const ctx = setup(false);
        await guestRun(ctx, 'Напиши статью', null);

        const sent = await guestRun(ctx, 'Что-нибудь по математике', 'готово');

        expect(sent.history).toBeUndefined();
    });

    test('the start event says how many earlier pairs went along', async () => {
        const ctx = setup(false);
        const onEvent = jest.spyOn(ctx.observerService, 'onEvent');

        await guestRun(ctx, 'Напиши статью', 'О чём статья?');
        await guestRun(ctx, 'Что-нибудь по математике', 'готово');

        expect(
            onEvent.mock.calls
                .filter(([event]) => event === Events.EVENT_AGENT_STARTED)
                .map(([, params]) => params?.context_pairs)
        ).toEqual([0, 1]);
    });

    test('after clearing the chat the old messages are not sent', async () => {
        const ctx = setup(false);
        await guestRun(ctx, 'Напиши статью', 'О чём статья?');

        await ctx.agentChatService.onClearHistoryClicked();
        const sent = await guestRun(ctx, 'Что-нибудь по математике', 'ок');

        expect(sent.history).toBeUndefined();
        expect(
            ctx.repository.persistenceViewModelRepository.guestAgentHistory()
        ).toHaveLength(1);
    });

    test('after another project opens the old messages are not sent', async () => {
        const ctx = setup(false);
        await guestRun(ctx, 'Напиши статью', 'О чём статья?');

        ctx.agentChatService.onProjectChanged();
        const sent = await guestRun(ctx, 'Что-нибудь по математике', 'ок');

        expect(sent.history).toBeUndefined();
    });

    test('a signed-in run sends no history', async () => {
        const ctx = setup(true);
        ctx.repository.chatViewModelRepository.setInput('Напиши статью');
        await ctx.agentChatService.onPromptSubmit();
        await emit(ctx, {
            kind: 'finished',
            message: 'О чём статья?',
            stopReason: 'Done',
        });
        ctx.repository.chatViewModelRepository.setInput('по математике');
        await ctx.agentChatService.onPromptSubmit();

        // у вошедшего история на сервере, в startAgent такого поля нет
        expect(ctx.agentSocketState.started).toEqual({
            prompt: 'по математике',
            numberIterations: expect.any(Number),
            maxTokens: expect.any(Number),
            compilationAllowed: expect.any(Boolean),
            mode: 'agent',
        });
    });
});

// финал гостя с препрода 28.09: замена приходит одним hunk вместе с программой
test('guest-replace-from-the-final-frame-is-stored-and-shown-in-the-editor', async () => {
    const ctx = setup(false);
    ctx.repository.projectViewModelRepository.setCurrentProgram(threeSegments);
    const replace = {
        id: 'replace',
        type: 'replaceTextInSegment',
        fileName: null,
        segmentId: 1,
        startLine: 3,
        endLine: 3,
        text: 'Alpha line one.',
    } as unknown as Hunk;
    ctx.repository.chatViewModelRepository.setInput('замени строку');
    await ctx.agentChatService.onPromptSubmit();

    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
        program: threeSegments,
        hunks: [replace],
    });

    expect(ctx.repository.ideViewModelRepository.hunks()).toEqual([replace]);
    // новые строки на месте, редактор ведём к ним
    expect(
        ctx.repository.ideViewModelRepository.editorNavigationTarget()
    ).toEqual({ segmentIndex: 0, line: 3, focus: false });
});

/**
 * Согласие на трансграничную передачу данных в DeepSeek.
 * Пока оно не дано, запрос не должен уходить ни у вошедшего, ни у гостя
 */

const okEmpty = () => ({
    code: 200,
    body: undefined,
    isOk: true,
    isUnauth: false,
    isForbidden: false,
});

const consentModalShown = (ctx: ReturnType<typeof setup>) =>
    (ctx.repository as MockViewModelRepository).mockState()
        .showCrossBorderConsentModal;

function setupWithoutConsent(authenticated = true) {
    const ctx = setup(authenticated);
    ctx.repository.persistenceViewModelRepository.setCrossBorderConsentAcceptedLocally(
        false
    );
    ctx.repository.userViewModelRepository.setUserInfo({
        isAuthenticated: authenticated,
        email: 'a@gmail.com',
        id: USER_ID,
        privacyPolicyAccepted: true,
        crossBorderDataTransferPolicyAccepted: false,
        tokenBalance: 10,
    });
    ctx.rpi.acceptCrossBorderDataTransferPolicyRequest = jest
        .fn()
        .mockResolvedValue(okEmpty());
    return ctx;
}

test('cross-border-consent-blocks-the-request', async () => {
    const ctx = setupWithoutConsent();
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await ctx.agentChatService.onPromptSubmit();

    expect(consentModalShown(ctx)).toBe(true);
    expect(ctx.agentSocketState.startCalls).toBe(0);
    // текст остаётся в поле, иначе после согласия отправлять будет нечего
    expect(ctx.repository.chatViewModelRepository.input()).toBe(
        'сделай таблицу'
    );
    expect(ctx.repository.chatViewModelRepository.messages()).toHaveLength(0);
});

test('cross-border-consent-accept-sends-the-same-request', async () => {
    const ctx = setupWithoutConsent();
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    await ctx.agentChatService.onCrossBorderConsentAccepted();

    expect(consentModalShown(ctx)).toBe(false);
    expect(
        ctx.rpi.acceptCrossBorderDataTransferPolicyRequest
    ).toHaveBeenCalledTimes(1);
    expect(ctx.agentSocketState.started?.prompt).toBe('сделай таблицу');
});

test('cross-border-consent-dismiss-keeps-the-prompt', async () => {
    const ctx = setupWithoutConsent();
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    ctx.agentChatService.onCrossBorderConsentDismissed();

    expect(consentModalShown(ctx)).toBe(false);
    expect(ctx.agentSocketState.startCalls).toBe(0);
    expect(ctx.repository.chatViewModelRepository.input()).toBe(
        'сделай таблицу'
    );
});

test('cross-border-consent-is-asked-only-once', async () => {
    const ctx = setupWithoutConsent();
    ctx.repository.chatViewModelRepository.setInput('первый');
    await ctx.agentChatService.onPromptSubmit();
    await ctx.agentChatService.onCrossBorderConsentAccepted();
    ctx.agentSocketState.handlers?.onClosed('closed');
    await settled();

    ctx.repository.chatViewModelRepository.setInput('второй');
    await ctx.agentChatService.onPromptSubmit();

    expect(consentModalShown(ctx)).toBe(false);
    expect(ctx.agentSocketState.started?.prompt).toBe('второй');
});

test('cross-border-consent-of-a-guest-goes-to-local-storage-only', async () => {
    const ctx = setupWithoutConsent(false);
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    await ctx.agentChatService.onCrossBorderConsentAccepted();

    // гостю сервер согласие записать некуда, пока он не вошёл
    expect(
        ctx.rpi.acceptCrossBorderDataTransferPolicyRequest
    ).not.toHaveBeenCalled();
    expect(
        ctx.repository.persistenceViewModelRepository.crossBorderConsentAcceptedLocally()
    ).toBe(true);
    expect(ctx.agentSocketState.program).not.toBeNull();
});

test('cross-border-consent-accepted-on-the-server-is-not-asked-again', async () => {
    const ctx = setupWithoutConsent();
    ctx.repository.userViewModelRepository.setUserInfo({
        isAuthenticated: true,
        email: 'a@gmail.com',
        id: USER_ID,
        privacyPolicyAccepted: true,
        crossBorderDataTransferPolicyAccepted: true,
        tokenBalance: 10,
    });
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');

    await ctx.agentChatService.onPromptSubmit();

    expect(consentModalShown(ctx)).toBe(false);
    expect(ctx.agentSocketState.started?.prompt).toBe('сделай таблицу');
});

test('cross-border-consent-survives-a-failed-save', async () => {
    const ctx = setupWithoutConsent();
    ctx.rpi.acceptCrossBorderDataTransferPolicyRequest = jest
        .fn()
        .mockResolvedValue({
            code: 500,
            body: undefined,
            isOk: false,
            isUnauth: false,
            isForbidden: false,
        });
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    await ctx.agentChatService.onCrossBorderConsentAccepted();

    // сервер не записал, но человек согласился: запрос уходит, вопрос не повторяем
    expect(ctx.agentSocketState.started?.prompt).toBe('сделай таблицу');
    expect(
        ctx.repository.persistenceViewModelRepository.crossBorderConsentAcceptedLocally()
    ).toBe(true);
});

/**
 * Кнопка «отправить ошибки агенту» в панели ошибок: текст ошибок встаёт в поле
 * запроса, а чат открывается, если был закрыт
 */

const withCompileErrors = (ctx: ReturnType<typeof setup>) => {
    ctx.repository.projectViewModelRepository.setCompileErrorResult({
        errors: [
            {
                code: 301,
                payload: {
                    segmentId: 2,
                    line: 0,
                    position: 2,
                    variable: 'x',
                },
            } as never,
        ],
    });
    ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();
    ctx.repository.settingsViewModelRepository.setMobileView = jest.fn();
    return ctx;
};

const toasts = (ctx: ReturnType<typeof setup>) =>
    (ctx.repository as MockViewModelRepository).mockState().toasts;

test('send-errors-puts-them-into-an-empty-prompt-and-opens-the-chat', () => {
    const ctx = withCompileErrors(setup());

    ctx.agentChatService.onSendErrorsToAgent();

    expect(ctx.repository.chatViewModelRepository.input()).toBe(
        'Fix the compilation errors:\n- Segment №2, line 1.2: No such variable x'
    );
    expect(
        ctx.repository.settingsViewModelRepository.setViewerTab
    ).toHaveBeenCalledWith('chat');
    // на телефоне чат это отдельный экран, его тоже надо открыть
    expect(
        ctx.repository.settingsViewModelRepository.setMobileView
    ).toHaveBeenCalledWith('chat');
    // только подставляем текст, отправляет человек сам
    expect(ctx.agentSocketState.startCalls).toBe(0);
});

test('send-errors-does-not-touch-a-prompt-with-text', () => {
    const ctx = withCompileErrors(setup());
    ctx.repository.chatViewModelRepository.setInput('мой запрос');

    ctx.agentChatService.onSendErrorsToAgent();

    expect(ctx.repository.chatViewModelRepository.input()).toBe('мой запрос');
    expect(toasts(ctx)).toHaveLength(1);
    expect(
        ctx.repository.settingsViewModelRepository.setViewerTab
    ).not.toHaveBeenCalled();
});

test('send-errors-waits-for-a-running-agent', async () => {
    const ctx = withCompileErrors(setup());
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    await ctx.agentChatService.onPromptSubmit();

    ctx.agentChatService.onSendErrorsToAgent();

    // поле пустое, но заблокировано: текст ошибок поверх идущего прогона не кладём
    expect(ctx.repository.chatViewModelRepository.input()).toBe('');
    expect(toasts(ctx)).toHaveLength(1);
});

test('send-errors-without-errors-does-nothing', () => {
    const ctx = setup();
    ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();

    ctx.agentChatService.onSendErrorsToAgent();

    expect(ctx.repository.chatViewModelRepository.input()).toBe('');
    expect(
        ctx.repository.settingsViewModelRepository.setViewerTab
    ).not.toHaveBeenCalled();
});

test('send-errors-on-a-foreign-project-does-nothing', () => {
    const ctx = withCompileErrors(setup());
    ctx.repository.projectViewModelRepository.setReadOnly(true);

    ctx.agentChatService.onSendErrorsToAgent();

    // у чужого проекта чата нет, открывать нечего
    expect(ctx.repository.chatViewModelRepository.input()).toBe('');
    expect(
        ctx.repository.settingsViewModelRepository.setViewerTab
    ).not.toHaveBeenCalled();
});

/**
 * GH-374: «Исправить с агентом» в окне перед сохранением PDF. Кнопка обещает
 * исправление, а запрос ждал в поле, и человек уходил со сломанным PDF
 */
describe('fix with the agent from the PDF warning', () => {
    test('sends the errors to the agent right away', async () => {
        const ctx = withCompileErrors(setup());

        await ctx.agentChatService.onFixErrorsWithAgent();

        expect(ctx.agentSocketState.startCalls).toBe(1);
        expect(ctx.agentSocketState.started?.prompt).toBe(
            'Fix the compilation errors:\n- Segment №2, line 1.2: No such variable x'
        );
        expect(ctx.agentSocketState.started?.mode).toBe('agent');
        expect(
            ctx.repository.settingsViewModelRepository.setViewerTab
        ).toHaveBeenCalledWith('chat');
    });

    test('the ask mode would only describe the fix, so the run edits', async () => {
        const ctx = withCompileErrors(setup());
        ctx.repository.persistenceViewModelRepository.setAgentRunMode('ask');
        const onEvent = jest.spyOn(ctx.observerService, 'onEvent');

        await ctx.agentChatService.onFixErrorsWithAgent();

        expect(ctx.agentSocketState.started?.mode).toBe('agent');
        expect(
            ctx.repository.persistenceViewModelRepository.agentRunMode()
        ).toBe('agent');
        // в аналитике видно, что режим сменила кнопка, а не человек в настройках
        expect(onEvent).toHaveBeenCalledWith(
            Events.EVENT_AGENT_SETTINGS_CHANGED,
            expect.objectContaining({
                setting: 'mode',
                value: 'agent',
                source: 'save_pdf_warning',
            })
        );
    });

    test('a guest run starts too', async () => {
        const ctx = withCompileErrors(setup(false));

        await ctx.agentChatService.onFixErrorsWithAgent();

        expect(ctx.agentSocketState.startCalls).toBe(1);
        expect(ctx.agentSocketState.started?.prompt).toContain(
            'No such variable x'
        );
    });

    test('a typed prompt is not replaced and nothing is sent', async () => {
        const ctx = withCompileErrors(setup());
        ctx.repository.chatViewModelRepository.setInput('мой запрос');

        await ctx.agentChatService.onFixErrorsWithAgent();

        expect(ctx.repository.chatViewModelRepository.input()).toBe(
            'мой запрос'
        );
        expect(ctx.agentSocketState.startCalls).toBe(0);
        expect(toasts(ctx)).toHaveLength(1);
    });

    test('without consent the errors wait in the focused prompt', async () => {
        const ctx = withCompileErrors(setupWithoutConsent());
        const focus = jest.spyOn(
            ctx.repository.chatViewModelRepository,
            'requestPromptFocus'
        );

        await ctx.agentChatService.onFixErrorsWithAgent();

        expect(ctx.agentSocketState.startCalls).toBe(0);
        expect(consentModalShown(ctx)).toBe(true);

        ctx.agentChatService.onCrossBorderConsentDismissed();

        expect(ctx.repository.chatViewModelRepository.input()).toContain(
            'No such variable x'
        );
        expect(focus).toHaveBeenCalledTimes(1);
        expect(ctx.agentSocketState.startCalls).toBe(0);
    });

    test('accepted consent sends the waiting errors', async () => {
        const ctx = withCompileErrors(setupWithoutConsent());

        await ctx.agentChatService.onFixErrorsWithAgent();
        await ctx.agentChatService.onCrossBorderConsentAccepted();

        expect(ctx.agentSocketState.started?.prompt).toContain(
            'No such variable x'
        );
    });
});

/** Прогон, который уже идёт: сессия открыта, замок правок стоит */
async function runningAgent(
    ctx: ReturnType<typeof setup>,
    prompt = 'сделай таблицу'
) {
    ctx.repository.chatViewModelRepository.setInput(prompt);
    await ctx.agentChatService.onPromptSubmit();
}

const lastMessage = (ctx: ReturnType<typeof setup>) => {
    const list = ctx.repository.chatViewModelRepository.messages();
    return list[list.length - 1];
};

test('abort-closes-the-socket-and-unlocks-the-project', async () => {
    const ctx = setup();
    await runningAgent(ctx);
    expect(ctx.editingLockService.isLocked()).toBe(true);

    await ctx.agentChatService.onAbortClicked();

    // что close даёт код 1000, снимает таймер и не зовёт onClosed, уже доказано
    // в web/agentSocket.test.ts: close-stops-the-socket-and-the-timer-without-on-closed
    expect(ctx.agentSocketState.closeCalls).toBe(1);
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('idle');
    expect(ctx.editingLockService.isLocked()).toBe(false);
    // закрытие по своей воле обработчик разрыва не зовёт, ошибке взяться неоткуда
    expect(
        ctx.repository.chatViewModelRepository
            .messages()
            .some((message) => message.kind === 'error')
    ).toBe(false);
    expect(lastMessage(ctx)).toMatchObject({
        kind: 'notice',
        reason: 'aborted_nothing',
    });
});

test('abort-lists-the-places-the-agent-changed', async () => {
    const ctx = setup();
    await runningAgent(ctx);
    ctx.rpi.listHunksRequest = jest.fn().mockResolvedValue(
        okResult({
            hunks: [
                segmentHunk('h1', 3, 1),
                { id: 'h2', type: 'deleteLinesFromSegment', segmentId: 3 },
                { id: 'h3', type: 'addLinesToFile', fileName: 'main.tex' },
            ],
        })
    );
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });

    await ctx.agentChatService.onAbortClicked();

    // список считается от снимка на старте прогона, а не от последнего toolCall
    expect(lastMessage(ctx)).toMatchObject({
        kind: 'notice',
        reason: 'aborted',
        changes: [
            { labelKey: 'segment', segmentId: 3 },
            { labelKey: 'file', file: 'main.tex' },
        ],
    });
});

test('abort-picks-up-what-the-last-tool-call-changed', async () => {
    const ctx = setup();
    await runningAgent(ctx);
    // на toolCall список ещё пуст, правка доезжает только к прерыванию
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValueOnce(okResult({ hunks: [] }))
        .mockResolvedValue(okResult({ hunks: [segmentHunk('h1', 7, 1)] }));
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });

    await ctx.agentChatService.onAbortClicked();

    expect(lastMessage(ctx)).toMatchObject({
        reason: 'aborted',
        changes: [{ labelKey: 'segment', segmentId: 7 }],
    });
});

// GH-239: остановленный запрос возвращается в поле, чтобы его поправить и отправить снова
test.each([
    ['authenticated', true],
    ['guest', false],
] as const)('abort-returns-the-prompt-to-the-field-%s', async (_, auth) => {
    const ctx = setup(auth);
    await runningAgent(ctx, 'сделай таблицу');
    expect(ctx.repository.chatViewModelRepository.input()).toBe('');

    await ctx.agentChatService.onAbortClicked();

    expect(ctx.repository.chatViewModelRepository.input()).toBe(
        'сделай таблицу'
    );
});

test('abort-keeps-the-text-typed-during-the-run', async () => {
    const ctx = setup();
    await runningAgent(ctx, 'сделай таблицу');
    ctx.repository.chatViewModelRepository.setInput('и подпиши оси');

    await ctx.agentChatService.onAbortClicked();

    expect(ctx.repository.chatViewModelRepository.input()).toBe(
        'и подпиши оси'
    );
});

test('abort-of-a-guest-run-says-the-result-is-lost', async () => {
    const ctx = setup(false);
    await runningAgent(ctx);
    ctx.rpi.listHunksRequest = jest.fn();
    ctx.rpi.getProjectRequest = jest.fn();

    await ctx.agentChatService.onAbortClicked();

    expect(lastMessage(ctx)).toMatchObject({
        kind: 'notice',
        reason: 'aborted_guest',
    });
    // у гостя правки приезжают в финале, тянуть с сервера нечего
    expect(ctx.rpi.listHunksRequest).not.toHaveBeenCalled();
    expect(ctx.rpi.getProjectRequest).not.toHaveBeenCalled();
});

test.each([['getProjectRequest'], ['listHunksRequest']] as const)(
    'abort-does-not-invent-a-list-when-%s-fails',
    async (request) => {
        const ctx = setup();
        await runningAgent(ctx);
        ctx.repository.ideViewModelRepository.setHunks([
            segmentHunk('h1', 3, 1),
        ]);
        ctx.rpi[request] = jest.fn().mockResolvedValue(failedResult);

        await ctx.agentChatService.onAbortClicked();

        expect(lastMessage(ctx)).toMatchObject({
            kind: 'notice',
            reason: 'aborted_unsynced',
        });
        expect(ctx.repository.chatViewModelRepository.requestState()).toBe(
            'idle'
        );
    }
);

test('abort-keeps-the-answer-that-already-arrived', async () => {
    const ctx = setup();
    await submitAndFailReload(ctx);
    const server = pending<unknown>();
    ctx.rpi.getProjectRequest = jest.fn().mockReturnValue(server.promise);

    const finishing = emit(ctx, {
        kind: 'finished',
        message: 'ответ модели',
        stopReason: 'Done',
    });
    await settled();
    // финал уже разбирается, а состояние ещё 'running' и кнопка прерывания на экране
    await ctx.agentChatService.onAbortClicked();
    server.resolve(okResult({ program: oneSegment('a\nX') }));
    await finishing;

    expect(ctx.agentSocketState.closeCalls).toBe(0);
    expect(lastMessage(ctx)).toMatchObject({
        kind: 'response',
        text: 'ответ модели',
    });
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('ok');
});

test('events-and-a-drop-after-abort-do-not-reach-the-chat', async () => {
    const ctx = setup();
    await runningAgent(ctx);
    const handlers = ctx.agentSocketState.handlers;

    await ctx.agentChatService.onAbortClicked();
    const shown = ctx.repository.chatViewModelRepository.messages().length;
    await handlers?.onEvent({
        kind: 'finished',
        message: 'опоздавший ответ',
        stopReason: 'Done',
    });
    handlers?.onClosed('closed');
    await settled();

    expect(ctx.repository.chatViewModelRepository.messages()).toHaveLength(
        shown
    );
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('idle');
});

test('abort-does-not-revert-what-the-agent-already-applied', async () => {
    const ctx = setup();
    ctx.rpi.deleteHunkRequest = jest.fn();
    await runningAgent(ctx);
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [segmentHunk('h1', 3, 1)] }));
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });

    await ctx.agentChatService.onAbortClicked();

    // прерывание останавливает агента, а не отменяет сделанное им
    expect(ctx.repository.ideViewModelRepository.hunks()).toHaveLength(1);
    expect(ctx.rpi.deleteHunkRequest).not.toHaveBeenCalled();
});

test('abort-before-the-run-starts-does-not-touch-the-project', async () => {
    const ctx = setup();
    editLocally(ctx);
    let releaseSave: () => void = () => {};
    ctx.rpi.saveProgramRequest = jest.fn().mockReturnValue(
        new Promise((resolve) => {
            releaseSave = () => resolve(okResult({}));
        })
    );
    ctx.repository.chatViewModelRepository.setInput('сделай таблицу');
    const submit = ctx.agentChatService.onPromptSubmit();
    await settled();
    ctx.rpi.getProjectRequest = jest.fn();

    await ctx.agentChatService.onAbortClicked();
    releaseSave();
    await submit;

    expect(ctx.agentSocketState.started).toBeNull();
    // сессии ещё не было: ответ сервера затёр бы то, что человек не успел сохранить
    expect(ctx.rpi.getProjectRequest).not.toHaveBeenCalled();
    expect(lastMessage(ctx)).toMatchObject({
        kind: 'notice',
        reason: 'aborted_nothing',
    });
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('idle');
});

test('abort-clicked-twice-writes-one-notice-with-the-list', async () => {
    const ctx = setup();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    await runningAgent(ctx);
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [segmentHunk('h1', 3, 1)] }));
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    const server = pending<unknown>();
    ctx.rpi.getProjectRequest = jest.fn().mockReturnValue(server.promise);

    const first = ctx.agentChatService.onAbortClicked();
    await settled();
    // досинхронизация ещё идёт, состояние 'running' и кнопка прерывания на экране
    await ctx.agentChatService.onAbortClicked();
    server.resolve(okResult({ program: emptyProgram }));
    await first;

    expect(lastMessage(ctx)).toMatchObject({
        kind: 'notice',
        reason: 'aborted',
        changes: [{ labelKey: 'segment', segmentId: 3 }],
    });
    expect(
        ctx.repository.chatViewModelRepository
            .messages()
            .filter((message) => message.kind === 'notice')
    ).toHaveLength(1);
    expect(
        onEvent.mock.calls.filter(
            ([name]) => name === Events.EVENT_AGENT_ABORTED
        )
    ).toHaveLength(1);
});

test('abort-during-a-drop-leaves-the-disconnect-error', async () => {
    const ctx = setup();
    await runningAgent(ctx);
    const server = pending<unknown>();
    ctx.rpi.getProjectRequest = jest.fn().mockReturnValue(server.promise);

    ctx.agentSocketState.handlers?.onClosed('closed');
    await settled();
    // обрыв уже разбирается, состояние ещё 'running' и кнопка прерывания на экране
    await ctx.agentChatService.onAbortClicked();
    server.resolve(okResult({ program: emptyProgram }));
    await settled();

    expect(lastMessage(ctx)).toMatchObject({
        kind: 'error',
        reason: 'disconnected',
    });
    expect(ctx.repository.chatViewModelRepository.requestState()).toBe('error');
    // прогон кончился сам, закрывать уже нечего
    expect(ctx.agentSocketState.closeCalls).toBe(0);
});

test('a-failed-hunk-reload-on-abort-makes-the-next-run-resync', async () => {
    const ctx = setup();
    await runningAgent(ctx);
    // правка ушла на сервер, а список на клиент не доехал ни на вызове, ни на прерывании
    ctx.rpi.listHunksRequest = jest.fn().mockResolvedValue(failedResult);
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });

    await ctx.agentChatService.onAbortClicked();

    expect(lastMessage(ctx)).toMatchObject({
        kind: 'notice',
        reason: 'aborted_unsynced',
    });
    ctx.rpi.getProjectRequest = jest
        .fn()
        .mockResolvedValue(okResult({ program: emptyProgram }));
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [segmentHunk('h1', 3, 1)] }));

    await runningAgent(ctx, 'ещё раз');

    // прошлый список остался неизвестным, поэтому второй прогон обязан свериться до старта
    expect(ctx.rpi.getProjectRequest).toHaveBeenCalled();
    expect(ctx.rpi.listHunksRequest).toHaveBeenCalled();
    ctx.rpi.listHunksRequest = jest.fn().mockResolvedValue(
        okResult({
            hunks: [segmentHunk('h1', 3, 1), segmentHunk('h2', 5, 1)],
        })
    );
    const shown = events(ctx).length;
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });

    // в ленте второго прогона только его собственная правка
    expect(events(ctx)).toHaveLength(shown + 1);
});

// Сборку агент запускает сам посреди прогона: результат ложится тем же разбором, что у кнопки Run, а вкладку не трогаем, иначе лента ушла бы за PDF

const RESULT_PDF =
    'https://files.labkeeper.io/generated/user-1/project-1/result7.pdf';
const UNFINISHED_PDF =
    'https://files.labkeeper.io/generated/user-1/project-1/result8.pdf';
const GUEST_PDF = 'https://files.labkeeper.io/incognito/7c1d.pdf';

/** Ошибка LaTeX в том виде, в каком её прислал препрод: строка на 1 меньше строки сегмента */
const LATEX_ERROR = {
    code: CompileError.LATEX_ERROR,
    payload: {
        line: 9,
        position: 0,
        segmentId: 1,
        latexErrorMessage: 'Undefined control sequence.',
    },
} as CompileErrorResult;

const FILE_ERROR = {
    code: CompileError.FILE_USAGE_NOT_ALLOWED,
    payload: { line: 1, position: 0, segmentId: 1 },
} as CompileErrorResult;

const CALCULATED: CompileSuccessResult = {
    segments: [
        {
            type: 'computational',
            statements: [
                { type: 'table', items: [['a', '10']] } as TableStatement,
            ],
        } as ComputationalOutputSegment,
    ],
};

async function compilingRun(
    ctx: ReturnType<typeof setup>,
    mode: ProjectType = 'latex'
) {
    ctx.repository.projectViewModelRepository.setProjectType(mode);
    ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();
    ctx.repository.settingsViewModelRepository.setMobileView = jest.fn();
    ctx.repository.chatViewModelRepository.setInput('собери документ');
    await ctx.agentChatService.onPromptSubmit();
}

/** Всё, чем интерфейс уводит на результат: счётчик для эффекта страницы и сами вкладки */
const resultShown = (ctx: ReturnType<typeof setup>) => ({
    pdfUpdated: ctx.repository.ideViewModelRepository.pdfUpdated(),
    viewerTab: (
        ctx.repository.settingsViewModelRepository.setViewerTab as jest.Mock
    ).mock.calls,
    mobileView: (
        ctx.repository.settingsViewModelRepository.setMobileView as jest.Mock
    ).mock.calls,
});

const NOTHING_SHOWN = { pdfUpdated: 0, viewerTab: [], mobileView: [] };

const eventLabels = (ctx: ReturnType<typeof setup>) =>
    ctx.repository.chatViewModelRepository
        .messages()
        .flatMap((message) =>
            message.kind === 'event' ? [message.labelKey] : []
        );

test('agent-compilation-puts-the-pdf-into-the-viewer-and-keeps-the-chat', async () => {
    const ctx = setup();
    ctx.repository.projectViewModelRepository.setCompileErrorResult({
        errors: [LATEX_ERROR],
    });
    await compilingRun(ctx);

    await emit(ctx, { kind: 'compilationStarted' });
    await emit(ctx, {
        kind: 'compilationFinished',
        pdfUri: RESULT_PDF,
        markdown: undefined,
    });

    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBe(RESULT_PDF);
    // сборка прошла, прежние ошибки уже не про этот документ
    expect(
        ctx.repository.projectViewModelRepository.compileErrorResult()
    ).toEqual({ errors: [] });
    expect(resultShown(ctx)).toEqual(NOTHING_SHOWN);
    expect(eventLabels(ctx)).toEqual(['compile_started', 'compile_finished']);
});

test.each([
    ['an-authorized-user', true],
    ['a-guest', false],
])(
    'agent-compilation-of-markdown-puts-the-result-into-segments-for-%s',
    async (_name, authenticated) => {
        const ctx = setup(authenticated);
        await compilingRun(ctx, 'markdown');

        // отсутствующее поле лежит ключом со значением undefined, так его отдаёт сокет
        await emit(ctx, {
            kind: 'compilationFinished',
            pdfUri: undefined,
            markdown: CALCULATED,
        });

        expect(
            ctx.repository.projectViewModelRepository.compileSuccessResult()
        ).toEqual(CALCULATED);
        expect(
            ctx.repository.projectViewModelRepository.pdfUri()
        ).toBeUndefined();
        expect(resultShown(ctx)).toEqual(NOTHING_SHOWN);
        expect(eventLabels(ctx)).toEqual(['compile_finished']);
    }
);

test('agent-compilation-errors-open-the-panel-with-the-unfinished-pdf', async () => {
    const ctx = setup();
    await compilingRun(ctx);

    await emit(ctx, { kind: 'compilationStarted' });
    await emit(ctx, {
        kind: 'compilationFailed',
        errors: {
            errors: [LATEX_ERROR, FILE_ERROR],
            unfinishedPdfUri: UNFINISHED_PDF,
        },
    });

    expect(
        ctx.repository.projectViewModelRepository.compileErrorResult()
    ).toEqual({
        errors: [
            LATEX_ERROR,
            // 308 говорит о входе, а не о месте: в панели он среди общих ошибок
            {
                code: FILE_ERROR.code,
                payload: expect.objectContaining({
                    segmentId: null,
                    latexFile: null,
                }),
            },
        ],
        unfinishedPdfUri: UNFINISHED_PDF,
    });
    expect(
        ctx.repository.settingsViewModelRepository.expandProblemViewer()
    ).toBe(true);
    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBe(
        UNFINISHED_PDF
    );
    // окно входа от кнопки Run перекрыло бы ленту посреди прогона
    expect(ctx.repository.authViewModelRepository.currentView()).toBe('closed');
    expect(resultShown(ctx)).toEqual(NOTHING_SHOWN);
    expect(eventLabels(ctx)).toEqual(['compile_started', 'compile_failed']);
});

test('agent-compilation-errors-without-an-unfinished-pdf-keep-the-last-pdf', async () => {
    const ctx = setup();
    ctx.repository.projectViewModelRepository.setPdfUri(RESULT_PDF);
    await compilingRun(ctx);

    await emit(ctx, {
        kind: 'compilationFailed',
        errors: { errors: [LATEX_ERROR], unfinishedPdfUri: undefined },
    });

    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBe(RESULT_PDF);
    expect(
        ctx.repository.projectViewModelRepository.compileErrorResult()
    ).toEqual({ errors: [LATEX_ERROR], unfinishedPdfUri: undefined });
});

test.each([
    [
        'finished',
        {
            kind: 'compilationFinished',
            pdfUri: RESULT_PDF,
            markdown: undefined,
        },
    ],
    [
        'failed',
        {
            kind: 'compilationFailed',
            errors: { errors: [LATEX_ERROR], unfinishedPdfUri: UNFINISHED_PDF },
        },
    ],
] as [string, AgentEvent][])(
    'agent-compilation-%s-refreshes-the-files-and-the-balance',
    async (_name, result) => {
        const ctx = setup();
        const pdf = {
            fileName: 'result7.pdf',
            url: RESULT_PDF,
            autogenerated: true,
        };
        ctx.rpi.listFilesRequest = jest
            .fn()
            .mockResolvedValue(okResult({ files: [pdf] }));
        await compilingRun(ctx);
        mockUserInfoWithDefaultUser(ctx.rpi);

        await emit(ctx, { kind: 'compilationStarted' });
        // до результата обновлять нечего
        expect(ctx.rpi.listFilesRequest).not.toHaveBeenCalled();
        expect(ctx.rpi.getUserInfoRequest).not.toHaveBeenCalled();

        await emit(ctx, result);

        // собранный pdf ложится в файлы проекта, а сборка стоит токенов
        expect(ctx.rpi.listFilesRequest).toHaveBeenCalledWith(PROJECT_ID);
        expect(ctx.repository.projectViewModelRepository.files()).toEqual([
            pdf,
        ]);
        expect(ctx.rpi.getUserInfoRequest).toHaveBeenCalledTimes(1);
        expect(ctx.repository.userViewModelRepository.tokenBalance()).toBe(0);
    }
);

test('agent-compilation-result-survives-the-next-edit-of-the-agent', async () => {
    const ctx = setup();
    const program = (text: string): Program => ({
        segments: [
            {
                id: 1,
                type: 'computational',
                text,
                parameters: { visible: true },
            },
        ],
        parameters: { roundStrategy: 'noRound' },
    });
    await compilingRun(ctx, 'markdown');
    await emit(ctx, {
        kind: 'compilationFinished',
        pdfUri: undefined,
        markdown: CALCULATED,
    });
    ctx.rpi.listHunksRequest = jest.fn().mockResolvedValue(
        okResult({
            hunks: [
                {
                    id: 'r1',
                    type: 'replaceTextInSegment',
                    segmentId: 1,
                    startLine: 1,
                    endLine: 1,
                    text: 'a = 10',
                },
            ],
        })
    );
    // любая правка агента обнуляет результат проекта на сервере
    ctx.rpi.getProjectRequest = jest
        .fn()
        .mockResolvedValue(
            okResult({ program: program('a = 20'), lastProgramResult: null })
        );

    await emit(ctx, { kind: 'toolCall', toolName: 'replace_text_in_segment' });

    expect(ctx.rpi.getProjectRequest).toHaveBeenCalled();
    expect(
        ctx.repository.projectViewModelRepository.currentProgram().segments[0]
            .text
    ).toBe('a = 20');
    expect(
        ctx.repository.projectViewModelRepository.compileSuccessResult()
    ).toEqual(CALCULATED);
});

test('agent-compilation-of-a-left-run-writes-nothing', async () => {
    const ctx = setup();
    await compilingRun(ctx);
    const leftRun = ctx.agentSocketState.handlers;
    await ctx.agentChatService.onAbortClicked();
    const shown = ctx.repository.chatViewModelRepository.messages().length;
    ctx.rpi.listFilesRequest = jest.fn();

    // кадры, которые успели встать в очередь до закрытия сокета
    await leftRun?.onEvent({ kind: 'compilationStarted' });
    await leftRun?.onEvent({
        kind: 'compilationFinished',
        pdfUri: RESULT_PDF,
        markdown: undefined,
    });
    await leftRun?.onEvent({
        kind: 'compilationFailed',
        errors: { errors: [LATEX_ERROR], unfinishedPdfUri: UNFINISHED_PDF },
    });

    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBeUndefined();
    expect(
        ctx.repository.projectViewModelRepository.compileErrorResult()
    ).toBeUndefined();
    expect(
        ctx.repository.settingsViewModelRepository.expandProblemViewer()
    ).toBe(false);
    expect(ctx.repository.chatViewModelRepository.messages()).toHaveLength(
        shown
    );
    expect(ctx.rpi.listFilesRequest).not.toHaveBeenCalled();
});

test('guest-agent-compilation-shows-the-pdf-of-a-latex-program', async () => {
    const ctx = setup(false);
    ctx.rpi.getUserInfoRequest = jest.fn();
    await compilingRun(ctx, 'latex');

    await emit(ctx, {
        kind: 'compilationFinished',
        pdfUri: GUEST_PDF,
        markdown: undefined,
    });

    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBe(GUEST_PDF);
    expect(resultShown(ctx)).toEqual(NOTHING_SHOWN);
    // у гостя нет ни файлов проекта на сервере, ни баланса
    expect(ctx.rpi.listFilesRequest).not.toHaveBeenCalled();
    expect(ctx.rpi.getUserInfoRequest).not.toHaveBeenCalled();
});

test('guest-agent-pdf-in-markdown-mode-is-not-shown', async () => {
    const ctx = setup(false);
    await compilingRun(ctx, 'markdown');
    jest.mocked(Sentry.addBreadcrumb).mockClear();

    await emit(ctx, {
        kind: 'compilationFinished',
        pdfUri: GUEST_PDF,
        markdown: undefined,
    });
    await emit(ctx, {
        kind: 'compilationFailed',
        errors: { errors: [LATEX_ERROR], unfinishedPdfUri: GUEST_PDF },
    });

    // вкладка результата в markdown рисует только сегменты, pdf там показать негде
    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBeUndefined();
    // ошибки относятся к сегментам и видны в любом режиме
    expect(
        ctx.repository.projectViewModelRepository.compileErrorResult()
    ).toEqual({ errors: [LATEX_ERROR] });
    expect(eventLabels(ctx)).toEqual(['compile_finished', 'compile_failed']);
    expect(
        jest
            .mocked(Sentry.addBreadcrumb)
            .mock.calls.filter(
                ([crumb]) =>
                    crumb.category === 'agent' &&
                    crumb.message === 'compilation result does not fit the mode'
            )
    ).toHaveLength(2);
});

test('agent-markdown-result-in-latex-mode-is-not-applied', async () => {
    const ctx = setup();
    ctx.repository.projectViewModelRepository.setPdfUri(RESULT_PDF);
    ctx.repository.projectViewModelRepository.setCompileErrorResult({
        errors: [LATEX_ERROR],
    });
    await compilingRun(ctx, 'latex');
    const segmentsBefore =
        ctx.repository.projectViewModelRepository.compileSuccessResult();
    jest.mocked(Sentry.addBreadcrumb).mockClear();

    await emit(ctx, {
        kind: 'compilationFinished',
        pdfUri: undefined,
        markdown: CALCULATED,
    });

    // сегменты latex не рисуют результат markdown, а ошибки и pdf остаются от прошлой сборки
    expect(
        ctx.repository.projectViewModelRepository.compileSuccessResult()
    ).toBe(segmentsBefore);
    expect(
        ctx.repository.projectViewModelRepository.compileErrorResult()
    ).toEqual({ errors: [LATEX_ERROR] });
    expect(ctx.repository.projectViewModelRepository.pdfUri()).toBe(RESULT_PDF);
    expect(resultShown(ctx)).toEqual(NOTHING_SHOWN);
    expect(eventLabels(ctx)).toEqual(['compile_finished']);
    expect(
        jest
            .mocked(Sentry.addBreadcrumb)
            .mock.calls.filter(
                ([crumb]) =>
                    crumb.category === 'agent' &&
                    crumb.message === 'compilation result does not fit the mode'
            )
    ).toHaveLength(1);
});

test('finished-run-tells-analytics-whether-the-agent-compiled', async () => {
    const ctx = setup();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    await compilingRun(ctx);
    await emit(ctx, {
        kind: 'compilationFailed',
        errors: { errors: [LATEX_ERROR], unfinishedPdfUri: undefined },
    });
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });

    // второй прогон: сборка началась, но результата не дала
    ctx.repository.chatViewModelRepository.setInput('ещё раз');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'compilationStarted' });
    await emit(ctx, {
        kind: 'finished',
        message: 'готово',
        stopReason: 'Done',
    });

    expect(
        onEvent.mock.calls
            .filter(([event]) => event === Events.EVENT_AGENT_FINISHED)
            .map(([, properties]) => properties?.compiled)
    ).toEqual([true, false]);
});

// После прогона со сборкой открывается результат, но только если прогон кончился сам и без отказа

const PDF_BUILT: AgentEvent = {
    kind: 'compilationFinished',
    pdfUri: RESULT_PDF,
    markdown: undefined,
};

const PDF_FAILED: AgentEvent = {
    kind: 'compilationFailed',
    errors: { errors: [LATEX_ERROR], unfinishedPdfUri: UNFINISHED_PDF },
};

const done = (stopReason: AgentStopReason = 'Done'): AgentEvent => ({
    kind: 'finished',
    message: 'готово',
    stopReason,
});

/** Телефон после конца прогона делает свой шаг, десктоп нет: так видно оба экрана */
async function phoneAfterRun(ctx: ReturnType<typeof setup>) {
    await ctx.agentChatService.onAgentFinishedOnPhone();
    return {
        ...resultShown(ctx),
        target: ctx.repository.ideViewModelRepository.editorNavigationTarget(),
    };
}

test.each([
    ['a-built-document', PDF_BUILT, 'Done'],
    ['build-errors', PDF_FAILED, 'Done'],
] as [string, AgentEvent, AgentStopReason][])(
    'finished-run-with-%s-opens-the-pdf-on-a-desktop',
    async (_name, result, stopReason) => {
        const ctx = setup();
        await compilingRun(ctx);
        await emit(ctx, { kind: 'compilationStarted' });
        await emit(ctx, result);

        // посреди прогона человек читает ленту
        expect(resultShown(ctx)).toEqual(NOTHING_SHOWN);

        await emit(ctx, done(stopReason));

        // вкладку ставит сервис, а не счётчик результата: на телефоне он гонялся бы с концом прогона
        expect(resultShown(ctx)).toEqual({
            pdfUpdated: 0,
            viewerTab: [['pdf']],
            mobileView: [],
        });
    }
);

// GH-165: недоделанный прогон оставляет человека в чате, там примечание о том, что делать дальше
test.each([
    'IterationLimit',
    'ContextOverflow',
    'Timeout',
    'QuotaExceeded',
] as const)(
    'run-stopped-short-by-%s-keeps-the-chat-after-a-compilation',
    async (stopReason) => {
        const ctx = phoneSetup();
        ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();
        ctx.repository.projectViewModelRepository.setProjectType('latex');
        ctx.rpi.listHunksRequest = jest
            .fn()
            .mockResolvedValue(okResult({ hunks: [segmentHunk('a', 2, 1)] }));
        ctx.repository.chatViewModelRepository.setInput('собери документ');
        await ctx.agentChatService.onPromptSubmit();
        await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
        await emit(ctx, PDF_BUILT);
        await emit(ctx, done(stopReason));

        const messages = ctx.repository.chatViewModelRepository.messages();
        expect(messages[messages.length - 1]).toMatchObject({
            kind: 'notice',
            reason: stopReason,
        });
        // ни вкладки PDF на десктопе, ни экрана результата или редактора на телефоне
        expect(await phoneAfterRun(ctx)).toEqual({
            ...NOTHING_SHOWN,
            target: { segmentIndex: 1, line: 1, focus: false },
        });
    }
);

test('run-stopped-short-without-a-compilation-keeps-the-chat-on-a-phone', async () => {
    const ctx = phoneSetup();
    ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [segmentHunk('a', 2, 1)] }));
    ctx.repository.chatViewModelRepository.setInput('сделай');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, done('IterationLimit'));

    // правка в редакторе подождёт: сначала человек читает, что агент не доделал
    expect(await phoneAfterRun(ctx)).toEqual({
        ...NOTHING_SHOWN,
        target: { segmentIndex: 1, line: 1, focus: false },
    });
});

test.each([
    [
        'latex-errors-without-a-pdf',
        'latex',
        {
            kind: 'compilationFailed',
            errors: { errors: [LATEX_ERROR], unfinishedPdfUri: undefined },
        },
    ],
    [
        'markdown-errors',
        'markdown',
        {
            kind: 'compilationFailed',
            errors: { errors: [LATEX_ERROR], unfinishedPdfUri: undefined },
        },
    ],
    [
        'a-result-of-the-other-mode',
        'markdown',
        {
            kind: 'compilationFinished',
            pdfUri: RESULT_PDF,
            markdown: undefined,
        },
    ],
] as [string, ProjectType, AgentEvent][])(
    'run-whose-last-compilation-gave-%s-does-not-open-an-empty-result',
    async (_name, mode, result) => {
        const ctx = phoneSetup();
        ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();
        ctx.repository.projectViewModelRepository.setProjectType(mode);
        ctx.rpi.listHunksRequest = jest
            .fn()
            .mockResolvedValue(okResult({ hunks: [segmentHunk('a', 2, 1)] }));
        ctx.repository.chatViewModelRepository.setInput('собери документ');
        await ctx.agentChatService.onPromptSubmit();
        await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
        await emit(ctx, PDF_BUILT);
        await emit(ctx, result);
        await emit(ctx, done());

        // решает последняя сборка: показать нечего, телефон идёт к правке, как без сборки
        expect(await phoneAfterRun(ctx)).toEqual({
            pdfUpdated: 0,
            viewerTab: [],
            mobileView: [['editor']],
            target: { segmentIndex: 1, line: 1, focus: false },
        });
    }
);

test('finished-run-with-a-compilation-on-a-phone-opens-the-pdf-instead-of-the-change', async () => {
    const ctx = phoneSetup();
    ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();
    ctx.repository.projectViewModelRepository.setProjectType('latex');
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValueOnce(okResult({ hunks: [segmentHunk('a', 2, 1)] }))
        .mockResolvedValue(
            okResult({
                hunks: [
                    segmentHunk('a', 2, 1),
                    segmentHunk('b', 3, 4),
                    segmentHunk('c', 1, 7),
                ],
            })
        );
    ctx.repository.chatViewModelRepository.setInput('поправь и собери');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, PDF_BUILT);
    await emit(ctx, done());

    // редактор остаётся там, куда его поставил шаг агента, а экран уходит на результат
    expect(await phoneAfterRun(ctx)).toEqual({
        pdfUpdated: 0,
        viewerTab: [['pdf']],
        mobileView: [['pdf']],
        target: { segmentIndex: 2, line: 4, focus: false },
    });
});

test.each([
    ['no-compilation', []],
    ['a-compilation-that-only-started', [{ kind: 'compilationStarted' }]],
] as [string, AgentEvent[]][])(
    'run-with-%s-opens-the-last-change-as-before',
    async (_name, frames) => {
        const ctx = phoneSetup();
        ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();
        ctx.rpi.listHunksRequest = jest
            .fn()
            .mockResolvedValue(okResult({ hunks: [segmentHunk('a', 2, 1)] }));
        ctx.repository.chatViewModelRepository.setInput('сделай');
        await ctx.agentChatService.onPromptSubmit();
        await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
        for (const frame of frames) {
            await emit(ctx, frame);
        }
        await emit(ctx, done());

        // без результата сборки показывать нечего: десктоп на чате, телефон в редакторе на правке
        expect(await phoneAfterRun(ctx)).toEqual({
            pdfUpdated: 0,
            viewerTab: [],
            mobileView: [['editor']],
            target: { segmentIndex: 1, line: 1, focus: false },
        });
    }
);

test.each([
    [
        'an-error',
        async (ctx: ReturnType<typeof setup>) => {
            await emit(ctx, {
                kind: 'finished',
                message: null,
                stopReason: 'UnknownError',
            });
        },
        'error',
    ],
    [
        'an-abort',
        async (ctx: ReturnType<typeof setup>) => {
            await ctx.agentChatService.onAbortClicked();
        },
        'idle',
    ],
    [
        'a-dropped-connection',
        async (ctx: ReturnType<typeof setup>) => {
            ctx.agentSocketState.handlers?.onClosed('closed');
            await settled();
        },
        'error',
    ],
] as const)(
    'run-with-a-compilation-that-ends-with-%s-keeps-the-chat',
    async (_name, end, state) => {
        const ctx = phoneSetup();
        ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();
        ctx.repository.projectViewModelRepository.setProjectType('latex');
        ctx.rpi.listHunksRequest = jest
            .fn()
            .mockResolvedValue(okResult({ hunks: [segmentHunk('a', 2, 1)] }));
        ctx.repository.chatViewModelRepository.setInput('собери документ');
        await ctx.agentChatService.onPromptSubmit();
        await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
        await emit(ctx, PDF_BUILT);

        await end(ctx);

        // в ленте ошибка или итог прерывания, их надо прочитать там
        expect(ctx.repository.chatViewModelRepository.requestState()).toBe(
            state
        );
        expect(await phoneAfterRun(ctx)).toEqual({
            ...NOTHING_SHOWN,
            target: { segmentIndex: 1, line: 1, focus: false },
        });
    }
);

test('next-run-forgets-the-compilation-of-the-previous-one', async () => {
    const ctx = phoneSetup();
    ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();
    ctx.repository.projectViewModelRepository.setProjectType('latex');
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [segmentHunk('a', 2, 1)] }));
    ctx.repository.chatViewModelRepository.setInput('собери документ');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, PDF_BUILT);
    await emit(ctx, done());
    await ctx.agentChatService.onAgentFinishedOnPhone();

    ctx.repository.chatViewModelRepository.setInput('поправь');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, done());

    // второй прогон без сборки: вкладка PDF только от первого, телефон идёт к правке
    expect(await phoneAfterRun(ctx)).toEqual({
        pdfUpdated: 0,
        viewerTab: [['pdf']],
        mobileView: [['pdf'], ['editor']],
        target: { segmentIndex: 1, line: 1, focus: false },
    });
});

test('run-left-during-the-final-sync-does-not-open-the-pdf', async () => {
    const ctx = setup();
    await compilingRun(ctx);
    // перечитать после правки не вышло: финал сверится с сервером и будет его ждать
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [addedLines(2, 'X')] }));
    ctx.rpi.getProjectRequest = jest.fn().mockResolvedValue(failedResult);
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, PDF_BUILT);
    const server = pending<unknown>();
    ctx.rpi.getProjectRequest = jest.fn().mockReturnValue(server.promise);

    const finished = emit(ctx, done());
    await settled();
    ctx.agentChatService.onProjectChanged();
    server.resolve(okResult({ program: oneSegment('a\nX') }));
    await finished;

    // прогон остался в прошлом проекте, а вкладку нового он менять не должен
    expect(ctx.rpi.getProjectRequest).toHaveBeenCalledTimes(1);
    expect(resultShown(ctx)).toEqual(NOTHING_SHOWN);
});

/*
 * GH-149: в агентском режиме редактора нет, и правку агента видно только в
 * PDF. После прогона со сборкой PDF встаёт на первую строку последней правки
 */

const PDF_POSITION = { page: 2, x: 72, y: 340 };

function agentModeSetup(path = `/project/${PROJECT_ID}/agent`) {
    const ctx = phoneSetup();
    ctx.repository.settingsViewModelRepository.setViewerTab = jest.fn();
    ctx.repository.projectViewModelRepository.setProjectType('latex');
    ctx.repository.setLocation(path);
    ctx.rpi.navigationDocToPdfRequest = jest
        .fn()
        .mockResolvedValue(okResult(PDF_POSITION));
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValueOnce(okResult({ hunks: [segmentHunk('a', 2, 1)] }))
        .mockResolvedValue(
            okResult({
                hunks: [
                    segmentHunk('a', 2, 1),
                    segmentHunk('b', 3, 4),
                    segmentHunk('c', 1, 7),
                ],
            })
        );
    return ctx;
}

/** Две правки агента, сборки из frames и конец прогона */
async function runWithChanges(
    ctx: ReturnType<typeof agentModeSetup>,
    frames: AgentEvent[] = [PDF_BUILT]
) {
    ctx.repository.chatViewModelRepository.setInput('поправь и собери');
    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
    for (const frame of frames) {
        await emit(ctx, frame);
    }
    await emit(ctx, done());
}

const scrollFailures = (onEvent: jest.SpyInstance) =>
    onEvent.mock.calls
        .filter(([event]) => event === Events.EVENT_AGENT_PDF_SCROLL_FAILED)
        .map(([, properties]) => ({
            code: properties?.code,
            target: properties?.target,
        }));

test('agent-mode-run-with-a-built-pdf-shows-the-last-change-in-the-pdf', async () => {
    const ctx = agentModeSetup();

    await runWithChanges(ctx);

    // последняя правка это сегмент 1, а не первая из последней пачки
    expect(ctx.rpi.navigationDocToPdfRequest).toHaveBeenCalledWith(PROJECT_ID, {
        segmentId: 1,
        line: 7,
    });
    expect(ctx.repository.ideViewModelRepository.pdfNavigationTarget()).toEqual(
        PDF_POSITION
    );
});

test('agent-mode-run-that-changed-a-file-finds-it-in-the-pdf-by-file-and-line', async () => {
    const ctx = agentModeSetup();
    const fileHunk: Hunk = {
        id: 'f',
        type: 'addLinesToFile',
        fileName: 'chapter.tex',
        startLine: 3,
        endLine: 3,
    };
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(
            okResult({ hunks: [segmentHunk('a', 2, 1), fileHunk] })
        );

    await runWithChanges(ctx);

    expect(ctx.rpi.navigationDocToPdfRequest).toHaveBeenCalledWith(PROJECT_ID, {
        file: 'chapter.tex',
        line: 3,
    });
});

test('failed-navigation-goes-to-analytics-and-not-to-the-user', async () => {
    const ctx = agentModeSetup();
    ctx.rpi.navigationDocToPdfRequest = jest.fn().mockResolvedValue({
        code: 500,
        body: undefined,
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    });
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');

    await runWithChanges(ctx);

    expect(
        ctx.repository.ideViewModelRepository.pdfNavigationTarget()
    ).toBeNull();
    // по ТЗ человеку ничего не говорим, PDF просто остаётся на месте
    expect(toasts(ctx)).toEqual([]);
    expect(scrollFailures(onEvent)).toEqual([{ code: 500, target: 'segment' }]);
});

test.each([
    ['editor-mode', `/project/${PROJECT_ID}`, [PDF_BUILT]],
    [
        'a-run-whose-last-build-failed',
        `/project/${PROJECT_ID}/agent`,
        [PDF_BUILT, PDF_FAILED],
    ],
    ['a-run-without-a-build', `/project/${PROJECT_ID}/agent`, []],
] as [string, string, AgentEvent[]][])(
    '%s-leaves-the-pdf-where-it-was',
    async (_name, path, frames) => {
        const ctx = agentModeSetup(path);
        const onEvent = jest.spyOn(ctx.observerService, 'onEvent');

        await runWithChanges(ctx, frames);

        expect(ctx.rpi.navigationDocToPdfRequest).not.toHaveBeenCalled();
        expect(
            ctx.repository.ideViewModelRepository.pdfNavigationTarget()
        ).toBeNull();
        // это не сбой навигации: её просто не было
        expect(scrollFailures(onEvent)).toEqual([]);
    }
);

// GH-179: под замком прогона программа отстаёт от ханков, и сверять их можно только после финала
test('agent-run-accepts-a-replace-back-to-the-same-text-after-it-ends', async () => {
    const ctx = setup();
    const sameText: Hunk = {
        id: 'same-text',
        type: 'replaceTextInSegment',
        segmentId: 1,
        startLine: 2,
        endLine: 2,
        text: 'МФТИ',
    };
    ctx.rpi.listHunksRequest = jest
        .fn()
        .mockResolvedValue(okResult({ hunks: [sameText] }));
    ctx.rpi.getProjectRequest = jest
        .fn()
        .mockResolvedValue(okResult({ program: oneSegment('title\nМФТИ') }));
    ctx.rpi.deleteHunkRequest = jest.fn().mockResolvedValue(okResult({}));
    ctx.repository.chatViewModelRepository.setInput('верни название');

    await ctx.agentChatService.onPromptSubmit();
    await emit(ctx, { kind: 'toolCall', toolName: 'replace_text_in_segment' });
    await settled();
    expect(ctx.rpi.deleteHunkRequest).not.toHaveBeenCalled();

    await emit(ctx, {
        kind: 'finished',
        message: 'Готово',
        stopReason: 'Done',
    });
    await settled();

    expect(ctx.rpi.deleteHunkRequest).toHaveBeenCalledWith(
        PROJECT_ID,
        'same-text',
        false
    );
});

/**
 * GH-189: откат и приём в агентском режиме. Граница отката ставится при
 * запуске, а запись истории привязывается к запросу ленты после прогона
 */
describe('agent checkpoints', () => {
    const HUNK: Hunk = {
        id: 'h1',
        type: 'addLinesToSegment',
        segmentId: 1,
        startLine: 1,
        endLine: 1,
    };
    const OLD = {
        id: 'old',
        request: 'старый',
        response: 'ответ',
        createdAt: '2026-10-20T10:00:00Z',
    };
    const NEW = {
        id: 'e1',
        request: 'добавь строку',
        response: 'готово',
        createdAt: '2026-10-21T10:00:00Z',
    };

    /** История на сервере меняется по ходу опыта: прогон дописывает запись к концу */
    type CheckpointCtx = ReturnType<typeof setup> & {
        server: { history: (typeof OLD)[] };
        compile: jest.Mock;
    };

    function checkpointSetup(
        path = `/project/${PROJECT_ID}/agent`
    ): CheckpointCtx {
        const ctx = setup();
        const server = { history: [OLD] };
        ctx.repository.setLocation(path);
        ctx.repository.chatViewModelRepository.setHistory([OLD]);
        ctx.repository.chatViewModelRepository.setHistoryRequestState('ok');
        ctx.rpi.getAgentHistoryRequest = jest.fn(() =>
            Promise.resolve(okResult({ history: [...server.history] }))
        );
        ctx.rpi.deleteHunkRequest = jest.fn().mockResolvedValue(okResult({}));
        ctx.rpi.deleteAgentHistoryEntryRequest = jest
            .fn()
            .mockResolvedValue(okResult({}));
        // откат в агентском режиме собирает документ
        const compile = jest.fn().mockResolvedValue(okResult({ segments: [] }));
        ctx.rpi.compileProjectRequest = compile;
        ctx.rpi.compileProjectPdfRequest = compile;
        mockUserInfoWithDefaultUser(ctx.rpi);
        return Object.assign(ctx, { server, compile });
    }

    async function runWithEntry(
        ctx: CheckpointCtx,
        entry = NEW,
        hunks: Hunk[] = [HUNK]
    ) {
        // правки прогона появляются на сервере только по ходу прогона
        ctx.rpi.listHunksRequest = jest
            .fn()
            .mockResolvedValue(okResult({ hunks: [] }));
        ctx.repository.chatViewModelRepository.setInput(entry.request);
        await ctx.agentChatService.onPromptSubmit();
        ctx.rpi.listHunksRequest = jest
            .fn()
            .mockResolvedValue(okResult({ hunks }));
        await emit(ctx, { kind: 'toolCall', toolName: 'add_lines_to_segment' });
        ctx.server.history.push(entry);
        await emit(ctx, {
            kind: 'finished',
            message: 'готово',
            stopReason: 'Done',
        });
    }

    const failed = {
        code: 500,
        body: {},
        isOk: false,
        isUnauth: false,
        isForbidden: false,
    };

    test('last-mode-accepts-old-changes-before-the-run-in-agent-mode', async () => {
        const ctx = checkpointSetup();
        ctx.repository.ideViewModelRepository.setHunks([HUNK]);
        ctx.repository.chatViewModelRepository.setInput('дальше');

        await ctx.agentChatService.onPromptSubmit();

        expect(ctx.rpi.deleteHunkRequest).toHaveBeenCalledWith(
            PROJECT_ID,
            'h1',
            false
        );
        expect(ctx.agentSocketState.started).toBeDefined();
        // правок не осталось: граница встала на последнюю запись
        expect(
            ctx.repository.persistenceViewModelRepository.agentCheckpointBase(
                PROJECT_ID
            )
        ).toEqual({ entryId: 'old', createdAt: OLD.createdAt });
        expect(
            ctx.repository.chatViewModelRepository.checkpointFromRequestId()
        ).toBe(1);
    });

    test('editor-mode-does-not-accept-changes-on-its-own', async () => {
        const ctx = checkpointSetup(`/project/${PROJECT_ID}`);
        ctx.repository.ideViewModelRepository.setHunks([HUNK]);
        ctx.repository.chatViewModelRepository.setInput('дальше');

        await ctx.agentChatService.onPromptSubmit();

        expect(ctx.rpi.deleteHunkRequest).not.toHaveBeenCalled();
        expect(
            ctx.repository.persistenceViewModelRepository.agentCheckpointBase(
                PROJECT_ID
            )
        ).toBeUndefined();
    });

    test('range-mode-keeps-changes-and-the-old-base', async () => {
        const ctx = checkpointSetup();
        const base = { entryId: null, createdAt: null };
        ctx.repository.persistenceViewModelRepository.setAgentCheckpointMode(
            'range'
        );
        ctx.repository.persistenceViewModelRepository.setAgentCheckpointBase(
            PROJECT_ID,
            base
        );
        ctx.repository.ideViewModelRepository.setHunks([HUNK]);
        ctx.repository.chatViewModelRepository.setInput('дальше');

        await ctx.agentChatService.onPromptSubmit();

        expect(ctx.rpi.deleteHunkRequest).not.toHaveBeenCalled();
        expect(
            ctx.repository.persistenceViewModelRepository.agentCheckpointBase(
                PROJECT_ID
            )
        ).toBe(base);
    });

    test('unknown-history-forgets-the-base-instead-of-lying', async () => {
        const ctx = checkpointSetup();
        ctx.repository.persistenceViewModelRepository.setAgentCheckpointBase(
            PROJECT_ID,
            { entryId: 'x', createdAt: '2026-01-01T00:00:00Z' }
        );
        ctx.rpi.getAgentHistoryRequest = jest.fn().mockResolvedValue(failed);
        ctx.repository.chatViewModelRepository.setInput('дальше');

        await ctx.agentChatService.onPromptSubmit();

        expect(
            ctx.repository.persistenceViewModelRepository.agentCheckpointBase(
                PROJECT_ID
            )
        ).toBeUndefined();
    });

    test('finished-run-gets-its-history-entry', async () => {
        const ctx = checkpointSetup();

        await runWithEntry(ctx);

        expect(ctx.repository.chatViewModelRepository.history()).toEqual([
            OLD,
            NEW,
        ]);
        expect(
            ctx.repository.chatViewModelRepository.entryIdByRequestId()
        ).toEqual({ 1: 'e1' });
        expect(ctx.agentChatService.checkpointView()).toEqual({
            entryIds: ['e1'],
            start: { kind: 'request', requestId: 1 },
            requestIds: [1],
            afterRequestId: null,
            afterEntryIds: [],
        });
    });

    describe('GH-363: запрос в режиме «Вопрос»', () => {
        const QUESTION = {
            id: 'q1',
            request: 'что ты поменял?',
            response: 'добавил строку',
            createdAt: '2026-10-21T10:30:00Z',
        };

        async function askWithEntry(ctx: CheckpointCtx) {
            const persistence = ctx.repository.persistenceViewModelRepository;
            persistence.setAgentRunMode('ask');
            ctx.repository.chatViewModelRepository.setInput(QUESTION.request);
            await ctx.agentChatService.onPromptSubmit();
            ctx.server.history.push(QUESTION);
            await emit(ctx, {
                kind: 'finished',
                message: QUESTION.response,
                stopReason: 'Done',
            });
            persistence.setAgentRunMode('agent');
        }

        const askRequestId = (ctx: CheckpointCtx) =>
            ctx.repository.chatViewModelRepository
                .messages()
                .find((m) => m.kind === 'request' && m.mode === 'ask')?.id;

        test('в редакторе вопрос не цепляет правки прошлого прогона и стоит под рамкой', async () => {
            const ctx = checkpointSetup(`/project/${PROJECT_ID}`);
            await runWithEntry(ctx);
            const baseBefore =
                ctx.repository.persistenceViewModelRepository.agentCheckpointBase(
                    PROJECT_ID
                );

            await askWithEntry(ctx);

            expect(ctx.rpi.deleteHunkRequest).not.toHaveBeenCalled();
            expect(
                ctx.repository.chatViewModelRepository.checkpointFromRequestId()
            ).toBe(1);
            expect(ctx.agentChatService.checkpointView()).toEqual({
                entryIds: ['e1'],
                start: { kind: 'request', requestId: 1 },
                requestIds: [1],
                afterRequestId: askRequestId(ctx),
                afterEntryIds: [],
            });
            // запись вопроса запомнена с прежней границей и переживёт перезагрузку
            expect(
                ctx.repository.persistenceViewModelRepository.agentCheckpointBase(
                    PROJECT_ID
                )
            ).toEqual({ ...baseBefore, askEntryIds: ['q1'] });
        });

        test('откат рамки не удаляет вопрос и его ответ', async () => {
            const ctx = checkpointSetup(`/project/${PROJECT_ID}`);
            await runWithEntry(ctx);
            await askWithEntry(ctx);
            ctx.rpi.listHunksRequest = jest
                .fn()
                .mockResolvedValue(okResult({ hunks: [] }));

            await ctx.agentChatService.onCheckpointRevert();

            expect(
                ctx.rpi.deleteAgentHistoryEntryRequest
            ).toHaveBeenCalledTimes(1);
            expect(ctx.rpi.deleteAgentHistoryEntryRequest).toHaveBeenCalledWith(
                PROJECT_ID,
                'e1'
            );
            expect(ctx.repository.chatViewModelRepository.history()).toEqual([
                OLD,
                QUESTION,
            ]);
            const requests = ctx.repository.chatViewModelRepository
                .messages()
                .filter((m) => m.kind === 'request');
            expect(requests).toEqual([
                expect.objectContaining({
                    text: QUESTION.request,
                    mode: 'ask',
                }),
            ]);
        });

        test('у вопроса без правок до него отката нет вовсе', async () => {
            const ctx = checkpointSetup(`/project/${PROJECT_ID}`);

            await askWithEntry(ctx);

            expect(ctx.agentChatService.checkpointView()).toBeNull();
        });

        // прогон шёл на другом устройстве: границы нет, а вопрос всё равно запоминается
        test('без известной границы вопрос запоминается с пометкой', async () => {
            const ctx = checkpointSetup(`/project/${PROJECT_ID}`);

            await askWithEntry(ctx);

            expect(
                ctx.repository.persistenceViewModelRepository.agentCheckpointBase(
                    PROJECT_ID
                )
            ).toEqual({
                entryId: null,
                createdAt: null,
                unknown: true,
                askEntryIds: ['q1'],
            });
        });

        test('в агентском режиме вопрос не принимает правки прошлого прогона', async () => {
            const ctx = checkpointSetup();
            await runWithEntry(ctx);

            await askWithEntry(ctx);

            expect(ctx.rpi.deleteHunkRequest).not.toHaveBeenCalled();
            expect(ctx.agentChatService.checkpointView()?.entryIds).toEqual([
                'e1',
            ]);
        });
    });

    test('revert-undoes-changes-then-deletes-entries-and-the-run', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        ctx.rpi.listHunksRequest = jest
            .fn()
            .mockResolvedValue(okResult({ hunks: [] }));

        await ctx.agentChatService.onCheckpointRevert();

        expect(ctx.rpi.deleteHunkRequest).toHaveBeenCalledWith(
            PROJECT_ID,
            'h1',
            true
        );
        expect(ctx.rpi.deleteAgentHistoryEntryRequest).toHaveBeenCalledWith(
            PROJECT_ID,
            'e1'
        );
        expect(ctx.repository.chatViewModelRepository.history()).toEqual([OLD]);
        expect(ctx.repository.chatViewModelRepository.messages()).toEqual([]);
    });

    test('failed-revert-keeps-the-history', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        ctx.rpi.deleteHunkRequest = jest.fn().mockResolvedValue(failed);

        await ctx.agentChatService.onCheckpointRevert();

        expect(ctx.rpi.deleteAgentHistoryEntryRequest).not.toHaveBeenCalled();
        expect(
            ctx.repository.chatViewModelRepository.messages().length
        ).toBeGreaterThan(0);
    });

    test('entry-that-could-not-be-deleted-keeps-its-run', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        ctx.rpi.listHunksRequest = jest
            .fn()
            .mockResolvedValue(okResult({ hunks: [] }));
        ctx.rpi.deleteAgentHistoryEntryRequest = jest
            .fn()
            .mockResolvedValue(failed);

        await ctx.agentChatService.onCheckpointRevert();

        expect(ctx.repository.chatViewModelRepository.history()).toEqual([
            OLD,
            NEW,
        ]);
        expect(
            ctx.repository.chatViewModelRepository
                .messages()
                .filter((m) => m.kind === 'request')
        ).toHaveLength(1);
        const shown = toasts(ctx);
        expect(shown[shown.length - 1]).toEqual({
            message:
                ctx.repository.dictionary.agent_chat.checkpoint.history_failed,
            type: 'error',
        });
    });

    test('accept-takes-every-change-and-keeps-the-history', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);

        await ctx.agentChatService.onCheckpointAccept();

        expect(ctx.rpi.deleteHunkRequest).toHaveBeenCalledWith(
            PROJECT_ID,
            'h1',
            false
        );
        expect(ctx.rpi.deleteAgentHistoryEntryRequest).not.toHaveBeenCalled();
    });

    // находка разбора: запись прерванного прогона сервер дописывает позже, и граница по ленте её не видит
    test('base-comes-from-fresh-history-not-from-the-feed', async () => {
        const ctx = checkpointSetup();
        const ABORTED = {
            id: 'eA',
            request: 'прерванный',
            response: 'готово',
            createdAt: '2026-10-21T09:00:00Z',
        };
        // запись прогона из другой вкладки или прерванного: лента о ней не знает
        ctx.server.history.push(ABORTED);

        await runWithEntry(ctx);

        expect(ctx.agentChatService.checkpointView()?.entryIds).toEqual(['e1']);
    });

    // находка разбора: следующий запрос сразу после конца прогона
    test('next-request-right-after-a-run-waits-for-the-history', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        const SECOND = {
            id: 'e2',
            request: 'ещё строку',
            response: 'готово',
            createdAt: '2026-10-21T11:00:00Z',
        };
        // лента ещё не знает e1: перечитывание после первого прогона не успело
        ctx.repository.chatViewModelRepository.applyHistoryRefresh([OLD], {});

        await runWithEntry(ctx, SECOND, [{ ...HUNK, id: 'h2' }]);

        // правки первого прогона приняты сами, его запись откат не трогает
        expect(ctx.agentChatService.checkpointView()?.entryIds).toEqual(['e2']);
    });

    test('revert-without-fresh-history-touches-nothing', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        ctx.rpi.getAgentHistoryRequest = jest.fn().mockResolvedValue(failed);
        (ctx.rpi.deleteHunkRequest as jest.Mock).mockClear();

        await ctx.agentChatService.onCheckpointRevert();

        expect(ctx.rpi.deleteHunkRequest).not.toHaveBeenCalled();
        expect(ctx.rpi.deleteAgentHistoryEntryRequest).not.toHaveBeenCalled();
        const shown = toasts(ctx);
        expect(shown[shown.length - 1]).toEqual({
            message:
                ctx.repository.dictionary.agent_chat.checkpoint
                    .history_unavailable,
            type: 'error',
        });
    });

    // по спеке пропавшую запись сервер пропускает с 200, а 404 значит, что нет проекта
    test('404-on-entry-delete-is-not-a-deleted-entry', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        ctx.rpi.listHunksRequest = jest
            .fn()
            .mockResolvedValue(okResult({ hunks: [] }));
        ctx.rpi.deleteAgentHistoryEntryRequest = jest
            .fn()
            .mockResolvedValue({ ...failed, code: 404 });

        await ctx.agentChatService.onCheckpointRevert();

        expect(
            ctx.repository.chatViewModelRepository.history().map((e) => e.id)
        ).toEqual(['old', 'e1']);
    });

    test('history-cleared-while-reloading-stays-cleared', async () => {
        const ctx = checkpointSetup();
        let answer: (value: unknown) => void = () => {};
        ctx.rpi.getAgentHistoryRequest = jest.fn(
            () =>
                new Promise((done) => {
                    answer = done as (value: unknown) => void;
                })
        ) as typeof ctx.rpi.getAgentHistoryRequest;
        ctx.repository.chatViewModelRepository.setInput('раз');
        const submit = ctx.agentChatService.onPromptSubmit();
        // запуск дошёл до перечитывания истории
        for (
            let i = 0;
            i < 50 &&
            (ctx.rpi.getAgentHistoryRequest as jest.Mock).mock.calls.length ===
                0;
            i++
        ) {
            await new Promise((done) => setTimeout(done, 0));
        }

        await ctx.agentChatService.onClearHistoryClicked();
        answer(okResult({ history: [OLD] }));
        await submit;

        expect(ctx.repository.chatViewModelRepository.history()).toEqual([]);
    });

    test('revert-button-waits-while-history-reloads', async () => {
        const ctx = checkpointSetup();
        let answer: (value: unknown) => void = () => {};
        ctx.rpi.getAgentHistoryRequest = jest.fn(
            () =>
                new Promise((done) => {
                    answer = done as (value: unknown) => void;
                })
        ) as typeof ctx.rpi.getAgentHistoryRequest;
        ctx.repository.chatViewModelRepository.setInput('раз');
        const submit = ctx.agentChatService.onPromptSubmit();
        // запуск дошёл до перечитывания истории
        for (
            let i = 0;
            i < 50 &&
            (ctx.rpi.getAgentHistoryRequest as jest.Mock).mock.calls.length ===
                0;
            i++
        ) {
            await new Promise((done) => setTimeout(done, 0));
        }

        expect(ctx.repository.chatViewModelRepository.historySyncing()).toBe(
            true
        );
        answer(okResult({ history: [OLD] }));
        await submit;
        expect(ctx.repository.chatViewModelRepository.historySyncing()).toBe(
            false
        );
    });

    /** Сборка после отката: без неё PDF показывал бы откаченные правки */
    function mockCompile(ctx: CheckpointCtx) {
        ctx.rpi.listHunksRequest = jest
            .fn()
            .mockResolvedValue(okResult({ hunks: [] }));
        ctx.compile.mockClear();
        return ctx.compile;
    }

    test('revert-in-agent-mode-compiles-the-document', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        const compile = mockCompile(ctx);

        await ctx.agentChatService.onCheckpointRevert();

        expect(compile).toHaveBeenCalledTimes(1);
        expect(compile).toHaveBeenCalledWith(PROJECT_ID);
    });

    // GH-219: сборку после отката запускает не человек, в аналитике это не нажатие «Выполнить»
    test('revert-build-is-tracked-as-an-auto-run', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        mockCompile(ctx);
        const onEvent = jest.spyOn(ctx.observerService, 'onEvent');

        await ctx.agentChatService.onCheckpointRevert();

        const runs = onEvent.mock.calls.filter(
            ([name]) => name === 'start_run' || name === 'auto_run'
        );
        expect(runs).toEqual([
            ['auto_run', expect.objectContaining({ reason: 'agent_rollback' })],
        ]);
    });

    // GH-310: на телефоне агентского режима нет, и PDF после отката оставался прежним
    test('revert-from-the-editor-compiles-the-document-too', async () => {
        const ctx = checkpointSetup(`/project/${PROJECT_ID}`);
        await runWithEntry(ctx);
        const compile = mockCompile(ctx);

        await ctx.agentChatService.onCheckpointRevert();

        expect(ctx.rpi.deleteAgentHistoryEntryRequest).toHaveBeenCalled();
        expect(compile).toHaveBeenCalledTimes(1);
        expect(compile).toHaveBeenCalledWith(PROJECT_ID);
    });

    test('failed-revert-does-not-compile', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        const compile = mockCompile(ctx);
        ctx.rpi.deleteHunkRequest = jest.fn().mockResolvedValue(failed);

        await ctx.agentChatService.onCheckpointRevert();

        expect(compile).not.toHaveBeenCalled();
    });

    // вопрос заказчика: второе нажатие, пока первое в сети, не шлёт запросы ещё раз
    test('double-revert-goes-to-the-server-once', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        mockCompile(ctx);
        (ctx.rpi.deleteHunkRequest as jest.Mock).mockClear();

        const first = ctx.agentChatService.onCheckpointRevert();
        expect(ctx.repository.chatViewModelRepository.checkpointAction()).toBe(
            'revert'
        );
        await ctx.agentChatService.onCheckpointRevert();
        await first;

        expect(ctx.rpi.deleteHunkRequest).toHaveBeenCalledTimes(1);
        expect(ctx.rpi.deleteAgentHistoryEntryRequest).toHaveBeenCalledTimes(1);
        expect(ctx.compile).toHaveBeenCalledTimes(1);
        expect(
            ctx.repository.chatViewModelRepository.checkpointAction()
        ).toBeNull();
    });

    test('accept-while-revert-is-going-does-nothing', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        mockCompile(ctx);
        (ctx.rpi.deleteHunkRequest as jest.Mock).mockClear();

        const revert = ctx.agentChatService.onCheckpointRevert();
        await ctx.agentChatService.onCheckpointAccept();
        await revert;

        expect(ctx.rpi.deleteHunkRequest).toHaveBeenCalledTimes(1);
        expect(ctx.rpi.deleteHunkRequest).toHaveBeenCalledWith(
            PROJECT_ID,
            'h1',
            true
        );
    });

    test('failed-action-frees-the-buttons', async () => {
        const ctx = checkpointSetup();
        await runWithEntry(ctx);
        ctx.rpi.getAgentHistoryRequest = jest
            .fn()
            .mockRejectedValue(new Error('network'));

        await expect(ctx.agentChatService.onCheckpointRevert()).rejects.toThrow(
            'network'
        );

        expect(
            ctx.repository.chatViewModelRepository.checkpointAction()
        ).toBeNull();
    });
});
