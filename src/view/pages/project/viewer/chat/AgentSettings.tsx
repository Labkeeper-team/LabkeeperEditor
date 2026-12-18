import classNames from 'classnames';
import {
    useCallback,
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    useState,
    type KeyboardEvent,
    type ReactNode,
    type RefObject,
} from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { AppDispatch, StorageState } from '../../../../store';
import { useDictionary } from '../../../../store/selectors/translations';
import { controller } from '../../../../../main.tsx';
import {
    AGENT_ITERATION_OPTIONS,
    AGENT_TOKEN_OPTIONS,
    GUEST_AGENT_ITERATIONS,
    GUEST_AGENT_MAX_TOKENS,
} from '../../../../../model/rpi/agentSocket.ts';
import { SegmentedControl } from '../../../../components/segmentedControl';
import { CloseIcon, CodeSettingsIcon } from '../../../../icons';
import { setSkipCheckpointRevertConfirm } from '../../../../store/slices/persistence';
import { AgentCheckpointMode } from '../../../../../viewModel/utils/agentCheckpoint.ts';

const PANEL_ID = 'agent-chat-settings';
/** Зазор между панелью и рядом кнопок */
const PANEL_GAP = 8;

type PanelPlace = { bottom: number; maxHeight: number };

/** Верх области, которую не срезают предки колонки чата с overflow: такой предок бывает прокручен фокусом или scrollIntoView, и тогда его верх ниже верха чата */
const clipTop = (chat: HTMLElement, scale: number) => {
    let top = -Infinity;
    for (
        let el = chat.parentElement;
        el && el !== document.body;
        el = el.parentElement
    ) {
        if (getComputedStyle(el).overflowY !== 'visible') {
            top = Math.max(
                top,
                el.getBoundingClientRect().top / scale + el.clientTop
            );
        }
    }
    return top;
};

/** Панель над рядом кнопок растёт вверх не выше колонки чата и обрезающих её предков, потому что выше её срезал бы их overflow hidden; счёт в пикселях вёрстки, потому что между 768 и 1024 шелл уменьшен через transform: scale */
const measurePanelPlace = (
    field: HTMLElement,
    controls: HTMLElement
): PanelPlace => {
    const chat = field.parentElement as HTMLElement;
    const scale =
        field.getBoundingClientRect().height / field.offsetHeight || 1;
    const chatTop =
        chat.getBoundingClientRect().top / scale +
        parseFloat(getComputedStyle(chat).paddingTop);
    // при открытой клавиатуре iOS видимая часть окна может начинаться ниже верха чата
    const viewportTop = (window.visualViewport?.offsetTop ?? 0) / scale;
    const controlsTop = controls.getBoundingClientRect().top / scale;
    return {
        bottom: field.clientHeight - controls.offsetTop + PANEL_GAP,
        maxHeight: Math.max(
            0,
            Math.floor(
                controlsTop -
                    PANEL_GAP -
                    Math.max(chatTop, viewportTop, clipTop(chat, scale))
            )
        ),
    };
};

const SettingsSection = ({
    title,
    hint,
    children,
}: {
    title: string;
    hint: string;
    children: ReactNode;
}) => (
    <section className="agent-settings__section">
        <div className="agent-settings__section-title">{title}</div>
        {/* значения выше подсказки: на низком экране их видно без прокрутки панели */}
        {children}
        {/* на сенсорном экране title не показывается, поэтому подсказка написана текстом */}
        <p className="agent-settings__hint">{hint}</p>
    </section>
);

/** Кнопка настроек агента в ряду поля и панель над рядом. Новые параметры добавляются секциями */
export const AgentSettings = ({
    fieldRef,
    controlsRef,
    isRunning,
}: {
    fieldRef: RefObject<HTMLDivElement | null>;
    controlsRef: RefObject<HTMLDivElement | null>;
    isRunning: boolean;
}) => {
    const dispatch = useDispatch<AppDispatch>();
    const dictionary = useSelector(useDictionary);
    const savedIterations = useSelector(
        (state: StorageState) => state.persistence.agentIterations
    );
    // GH-348: гостю сервер даёт свои лимиты, их и показываем, а большие после входа
    const isAuthenticated = useSelector(
        (state: StorageState) => state.user.isAuthenticated
    );
    const iterations = isAuthenticated
        ? savedIterations
        : GUEST_AGENT_ITERATIONS;
    const iterationOptions = isAuthenticated
        ? AGENT_ITERATION_OPTIONS
        : [GUEST_AGENT_ITERATIONS];
    const formatTokens = (value: number) => `${Math.round(value / 1000)}k`;
    const iterationsHint = isAuthenticated
        ? dictionary.agent_chat.max_iterations_hint
        : dictionary.agent_chat.guest_limits_hint
              .replace('{iterations}', String(GUEST_AGENT_ITERATIONS))
              .replace('{tokens}', formatTokens(GUEST_AGENT_MAX_TOKENS))
              .replace(
                  '{maxIterations}',
                  String(Math.max(...AGENT_ITERATION_OPTIONS))
              )
              .replace(
                  '{maxTokens}',
                  formatTokens(Math.max(...AGENT_TOKEN_OPTIONS))
              );
    const compilationAllowed = useSelector(
        (state: StorageState) => state.persistence.agentCompilationAllowed
    );
    const checkpointMode = useSelector(
        (state: StorageState) => state.persistence.agentCheckpointMode
    );
    const runMode = useSelector((state: StorageState) =>
        state.persistence.agentRunMode === 'ask' ? 'ask' : 'agent'
    );
    const pdfMarksShown = useSelector(
        (state: StorageState) => !state.persistence.agentPdfMarksHidden
    );
    const isMarkdownProject = useSelector(
        (state: StorageState) => state.project.mode === 'markdown'
    );
    const askBeforeRevert = useSelector(
        (state: StorageState) => !state.persistence.skipCheckpointRevertConfirm
    );
    const [open, setOpen] = useState(false);
    const [place, setPlace] = useState<PanelPlace | null>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const titleId = useId();

    const close = useCallback((returnFocus: boolean) => {
        setOpen(false);
        if (returnFocus) {
            buttonRef.current?.focus({ preventScroll: true });
        }
    }, []);

    useLayoutEffect(() => {
        const field = fieldRef.current;
        const controls = controlsRef.current;
        const chat = field?.parentElement;
        if (!open || !field || !controls || !chat) {
            return;
        }
        const update = () => {
            const next = measurePanelPlace(field, controls);
            setPlace((prev) =>
                prev &&
                prev.bottom === next.bottom &&
                prev.maxHeight === next.maxHeight
                    ? prev
                    : next
            );
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(chat);
        observer.observe(field);
        observer.observe(controls);
        return () => observer.disconnect();
    }, [open, fieldRef, controlsRef]);

    // фокус в панель: клавиатура телефона прячется, а Esc и Tab работают сразу
    useEffect(() => {
        if (open) {
            panelRef.current?.focus({ preventScroll: true });
        }
    }, [open]);

    useEffect(() => {
        if (!open) {
            return;
        }
        // клик мимо панели закрывает её и оставляет фокус там, куда кликнули, как у popover в браузере
        const onPointerDown = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) {
                close(false);
            }
        };
        // в фазе захвата: обработчики внутри страницы не должны проглотить клик мимо
        document.addEventListener('pointerdown', onPointerDown, true);
        return () =>
            document.removeEventListener('pointerdown', onPointerDown, true);
    }, [open, close]);

    const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
        if (!open || event.key !== 'Escape') {
            return;
        }
        // Esc страницы закрыл бы заодно поиск или менеджер файлов
        event.stopPropagation();
        event.preventDefault();
        close(true);
    };

    return (
        <div ref={rootRef} className="agent-settings" onKeyDown={onKeyDown}>
            <button
                ref={buttonRef}
                type="button"
                className="agent-settings__toggle"
                aria-label={dictionary.agent_chat.settings}
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-controls={open ? PANEL_ID : undefined}
                onClick={() => (open ? close(true) : setOpen(true))}
            >
                <CodeSettingsIcon />
            </button>
            {open && (
                <div
                    ref={panelRef}
                    id={PANEL_ID}
                    role="dialog"
                    aria-labelledby={titleId}
                    tabIndex={-1}
                    className="agent-settings__panel"
                    // до замера стиля нет: useLayoutEffect перерисует панель раньше, чем браузер её покажет
                    style={
                        place
                            ? {
                                  bottom: place.bottom,
                                  maxHeight: place.maxHeight,
                              }
                            : undefined
                    }
                >
                    <div className="agent-settings__header">
                        <div id={titleId} className="agent-settings__title">
                            {dictionary.agent_chat.settings}
                        </div>
                        <button
                            type="button"
                            className="agent-settings__close"
                            aria-label={dictionary.agent_chat.settings_close}
                            onClick={() => close(true)}
                        >
                            <CloseIcon />
                        </button>
                    </div>
                    <div className="agent-settings__body">
                        {/* GH-358: режим ищут в настройках, на телефоне у кнопки в поле нет подписи */}
                        <SettingsSection
                            title={dictionary.agent_chat.mode_setting}
                            hint={dictionary.agent_chat.mode_setting_hint}
                        >
                            <SegmentedControl<'agent' | 'ask'>
                                ariaLabel={dictionary.agent_chat.mode_setting}
                                options={[
                                    {
                                        value: 'agent',
                                        label: dictionary.agent_chat.mode_agent,
                                    },
                                    {
                                        value: 'ask',
                                        label: dictionary.agent_chat.mode_ask,
                                    },
                                ]}
                                value={runMode}
                                disabled={isRunning}
                                onChange={(value) => {
                                    if (value !== runMode) {
                                        dispatch(
                                            controller.onAgentRunModeToggledRequest()
                                        );
                                    }
                                }}
                            />
                        </SettingsSection>
                        <SettingsSection
                            title={dictionary.agent_chat.max_iterations}
                            hint={iterationsHint}
                        >
                            <SegmentedControl
                                ariaLabel={dictionary.agent_chat.max_iterations}
                                options={iterationOptions.map((value) => ({
                                    value,
                                    label: String(value),
                                }))}
                                value={iterations}
                                disabled={isRunning}
                                onChange={(value) =>
                                    dispatch(
                                        controller.onAgentIterationsChangedRequest(
                                            { value }
                                        )
                                    )
                                }
                            />
                        </SettingsSection>
                        <SettingsSection
                            title={dictionary.agent_chat.compilation}
                            hint={
                                dictionary.agent_chat.compilation_allowed_hint
                            }
                        >
                            {/* нативная галка внутри label: роль, фокус, пробел и клик по подписи браузер даёт сам */}
                            <label
                                className={classNames('agent-settings__check', {
                                    'agent-settings__check--disabled':
                                        isRunning,
                                })}
                            >
                                <input
                                    type="checkbox"
                                    checked={compilationAllowed}
                                    disabled={isRunning}
                                    onChange={(event) =>
                                        dispatch(
                                            controller.onAgentCompilationAllowedChangedRequest(
                                                { value: event.target.checked }
                                            )
                                        )
                                    }
                                />
                                <span>
                                    {dictionary.agent_chat.compilation_allowed}
                                </span>
                            </label>
                        </SettingsSection>
                        {/* GH-190: отметки правок агента поверх PDF, без них места правок не запрашиваются */}
                        <SettingsSection
                            title={dictionary.agent_chat.pdf_marks}
                            hint={
                                // GH-323: Markdown собирается не в PDF, и отметок у него нет
                                isMarkdownProject
                                    ? dictionary.agent_chat
                                          .pdf_marks_hint_markdown
                                    : dictionary.agent_chat.pdf_marks_hint
                            }
                        >
                            <label className="agent-settings__check">
                                <input
                                    type="checkbox"
                                    checked={pdfMarksShown}
                                    onChange={(event) =>
                                        dispatch(
                                            controller.onAgentPdfMarksHiddenChangedRequest(
                                                { value: !event.target.checked }
                                            )
                                        )
                                    }
                                />
                                <span>
                                    {dictionary.agent_chat.pdf_marks_shown}
                                </span>
                            </label>
                        </SettingsSection>
                        {/* GH-189: откат правок агентского режима */}
                        <SettingsSection
                            title={
                                dictionary.agent_chat.checkpoint.settings_title
                            }
                            hint={dictionary.agent_chat.checkpoint.mode_hint}
                        >
                            <SegmentedControl<AgentCheckpointMode>
                                ariaLabel={
                                    dictionary.agent_chat.checkpoint
                                        .settings_title
                                }
                                options={[
                                    {
                                        value: 'last',
                                        label: dictionary.agent_chat.checkpoint
                                            .mode_last,
                                    },
                                    {
                                        value: 'range',
                                        label: dictionary.agent_chat.checkpoint
                                            .mode_range,
                                    },
                                ]}
                                value={checkpointMode}
                                disabled={isRunning}
                                onChange={(value) =>
                                    dispatch(
                                        controller.onAgentCheckpointModeChangedRequest(
                                            { value }
                                        )
                                    )
                                }
                            />
                            {/* здесь возвращают вопрос, снятый галкой «больше не спрашивать» */}
                            <label className="agent-settings__check">
                                <input
                                    type="checkbox"
                                    checked={askBeforeRevert}
                                    onChange={(event) =>
                                        dispatch(
                                            setSkipCheckpointRevertConfirm(
                                                !event.target.checked
                                            )
                                        )
                                    }
                                />
                                <span>
                                    {
                                        dictionary.agent_chat.checkpoint
                                            .confirm_setting
                                    }
                                </span>
                            </label>
                        </SettingsSection>
                    </div>
                </div>
            )}
        </div>
    );
};
