import {
    AGENT_DEFAULT_CHECKPOINT_MODE,
    AgentCheckpointBase,
    AgentCheckpointMode,
} from '../../../viewModel/utils/agentCheckpoint.ts';
import {
    AgentHistoryEntry,
    CompileErrorResultList,
    CompileSuccessResult,
    Hunk,
    LabkeeperFile,
    ProjectExportFormat,
    Program,
    Project,
    ProjectShort,
    ProjectTemplate,
    ProjectType,
    UserInfo,
    EditorConfig,
} from '../../../model/domain.ts';

import { Language } from '../../../viewModel/dictionaries';
import {
    DEFAULT_SORT,
    type ProjectsSort,
} from '../../../viewModel/domain/projectsFilter.ts';
import {
    AuthView,
    CloneRequestState,
    CodeRequestState,
    EmailRequestState,
    GetFilesRequestState,
    GetProjectRequestState,
    GetProjectsRequestState,
    CompileAfterLoginRequest,
    LoginReason,
    LoginRequestState,
    PasswordRequestState,
    PendingSegmentEditorCursor,
    QuotaNotice,
    SaveProjectRequestState,
    TemplatesRequestState,
    VoiceInputState,
} from '../../../viewModel/repository';
import { createEmptyProgram } from '../../../model/repository/ProgramRepository.ts';
import {
    AGENT_DEFAULT_ITERATIONS,
    AGENT_DEFAULT_MAX_TOKENS,
    AGENT_DEFAULT_RUN_MODE,
    AgentRunMode,
} from '../../../model/rpi/agentSocket.ts';
import { PdfPosition, QuotaViolation } from '../../../model/rpi';
import type { HunkMarks } from '../../../model/domain.ts';
import { BillingPricingResponse } from '../../../model/rpi';
import {
    AgentRequestState,
    ChatMessage,
    EditorNavigationTarget,
    EditorPane,
    HistoryRequestState,
    FilesToDeleteReason,
    MobileView,
    SearchCurrentMatch,
    StartupFailure,
    UploadConflict,
    ViewerTab,
} from '../../../viewModel/repository';

export type { MobileView, ViewerTab };

interface CallbackState {
    scrollEditorToBottom: boolean;
}

interface SettingsState {
    showTour: boolean;
    showFileManager: boolean;
    expandProblemViewer: boolean;
    showSearch: boolean;
    editModeForProjectTitle: boolean;
    editModeForFilename: boolean;
    isFileDraggedToManager: boolean;
    isCompiling: boolean;
    exportingProject: ProjectExportFormat | null;
    showShareModal: boolean;
    showHotkeysHelp: boolean;
    showContactModal: boolean;
    /** GH-322: окно о превышенной квоте */
    quotaNotice: QuotaNotice | null;
    /** GH-354: преамбулы и концовка LaTeX с сервера, пока не пришли null */
    editorConfig: EditorConfig | null;
    /** GH-322: письмо в поддержку, которое окно квоты кладёт в форму связи */
    contactDraft: { subject: string; body: string } | null;
    showPrivacyPolicyAcceptanceModal: boolean;
    showCrossBorderConsentModal: boolean;
    filesToDelete: LabkeeperFile[];
    /** GH-298: почему спрашиваем об удалении, от этого зависит текст окна */
    filesToDeleteReason: FilesToDeleteReason;
    captchaBypassToken: string | undefined;
    currentFolderPath: string;
    ephemeralFolders: string[];
    /** GH-401: раскрытые папки: менеджер файлов встаёт то в колонку, то на место редактора */
    expandedFolders: string[];
    /** GH-401: меню настроек проекта просят открыть: оно само снимет просьбу, когда появится */
    projectSettingsRequested: boolean;
    mobileView: MobileView;
    viewerTab: ViewerTab;
    /** Экран и вкладку выбрал человек: начальный выбор при открытии проекта их не меняет */
    mobileViewChosen: boolean;
    viewerTabChosen: boolean;
    /** GH-398: старт не получил данные пользователя, вместо страницы «Повторить» */
    startupFailure: StartupFailure | null;
    /** GH-394: вопрос «Заменить / Сохранить копию» при загрузке */
    uploadConflict: UploadConflict | null;
}

interface ProjectsState {
    projects: ProjectShort[];
    templates: ProjectTemplate[];
    templatesRequestState: TemplatesRequestState;
}

interface BillingState {
    pricing?: BillingPricingResponse;
    pricingRequestState: BillingPricingRequestState;
    purchaseRequestState: BillingPurchaseRequestState;
    paymentWidgetToken?: string;
}

interface ProjectState {
    project?: Project;
    compileSuccessResult: CompileSuccessResult;
    compileErrorResult?: CompileErrorResultList;
    currentProgram: Program;
    projectIsReadonly: boolean;
    files: LabkeeperFile[];
    mode: ProjectType;
    pdfUri?: string;
}

interface AuthState {
    currentView: AuthView;
    currentEmail: string | null;
    lastVerifiedCode: string | null;
    emailRequest: EmailRequestState;
    codeCheckRequest: CodeRequestState;
    passwordSetRequest: PasswordRequestState;
    loginRequest: LoginRequestState;
    isRegistration: boolean;
    loginReason: LoginReason | null;
}

interface IdeState {
    search?: string;
    activeSegmentIndex: number;
    previousActiveSegmentIndex: number;
    pendingSegmentEditorCursor: PendingSegmentEditorCursor | null;
    undoEnabled: boolean;
    redoEnabled: boolean;
    cloneRequestState: CloneRequestState;
    getProjectRequestState: GetProjectRequestState;
    getFilesRequestState: GetFilesRequestState;
    getProjectsRequestState: GetProjectsRequestState;
    saveProjectRequestState: SaveProjectRequestState;
    saveTextFileRequestState: SaveProjectRequestState;
    /** GH-322: квоты, из-за которых последнее сохранение отклонено */
    saveProjectQuotas: QuotaViolation[] | null;
    saveTextFileQuotas: QuotaViolation[] | null;
    programChangeRevision: number;
    savedProgramRevision: number;
    textFileChangeRevision: number;
    savedTextFileRevision: number;
    loadTextFileRequestState: SaveProjectRequestState;
    activeTextFile: string | null;
    activeImageFile: string | null;
    /** GH-401: что в редакторе, когда не открыты ни файл, ни картинка */
    editorPane: EditorPane;
    /** GH-401: просьба поставить фокус на новый экран редактора: растёт на каждую */
    editorFocusRequest: number;
    textFileContent: string;
    /** GH-421: растёт с каждой правкой документа, чья бы она ни была */
    documentRevision: number;
    /** GH-421: какой документ собран в PDF на экране */
    builtDocumentRevision: number;
    /** GH-416: из какой правки вышли ошибки на экране; null, пока не собирали */
    checkedDocumentRevision: number | null;
    /** GH-428: подключённые файлы, в которых стоит лишний \end{document} */
    documentEndFiles: string[];
    pdfUpdated: number;
    activeEditorLine: number | null;
    /** Последняя позиция курсора для SyncTeX (сохраняется при blur). */
    synctexEditorPosition: EditorNavigationTarget | null;
    pdfClickPosition: PdfPosition | null;
    pdfNavigationTarget: PdfPosition | null;
    editorNavigationTarget: EditorNavigationTarget | null;
    /** Текст в поле. Подсветка идёт от search */
    searchInput: string;
    /** Последний Enter ничего не нашёл */
    searchNoMatch: boolean;
    /** Совпадение, к которому перешли последним Enter */
    searchCurrentMatch: SearchCurrentMatch | null;
    hunks: Hunk[];
    pendingHunkIds: string[];
    /** GH-190: места правок агента в PDF, по адресу PDF, для которого найдены */
    agentPdfMarks: HunkMarks | null;
    /** Места правок ищутся: на панели PDF плашка загрузки */
    agentPdfMarksLoading: boolean;
}

interface PersistenceState {
    /** GH-320: после входа документ собирается сам, см. PersistenceViewModelRepository */
    compileAfterLoginRequest: CompileAfterLoginRequest | null;
    language: Language;
    lastProgram: Program;
    instructionExpanded: boolean;
    lastOpenedProjectUuid?: string;
    /** Сортировка списка проектов: запоминается между визитами, как просит ТЗ */
    projectsSort: ProjectsSort;
    /** Настройки агента переживают перезагрузку, история чата — нет */
    agentMaxTokens: number;
    agentIterations: number;
    /** Галка компиляции агентом; срез, сохранённый до неё, получит true из начального состояния */
    agentCompilationAllowed: boolean;
    /**
     * GH-190: правки агента не отмечаются в PDF, и места их не запрашиваются.
     * По умолчанию скрыты: заказчик сначала проверяет отметки на проде и
     * включает их у себя галкой в настройках агента
     */
    agentPdfMarksHidden: boolean;
    /** Режим прогона агента; срез, сохранённый до него, получит agent из начального состояния */
    agentRunMode: AgentRunMode;
    /**
     * Согласие на трансграничную передачу, данное до входа в аккаунт.
     * После входа уезжает на сервер, чтобы не спрашивать второй раз
     */
    crossBorderConsentAcceptedLocally: boolean;
    /** Галка «больше не спрашивать» в подтверждении очистки истории агента */
    skipClearHistoryConfirm: boolean;
    /** Высота панели запроса, выставленная ручкой; null значит авторост */
    agentPromptHeight: number | null;
    /** GH-450: недавние символы палитры, последний первым */
    recentSymbols: string[];
    /**
     * GH-256: правки и история агента гостя. Живут рядом с lastProgram, чтобы
     * пережить перезагрузку и уход на вход через OAuth, и уходят в проект при входе
     */
    guestAgentHunks: Hunk[];
    guestAgentHistory: AgentHistoryEntry[];
    /** GH-189: режим отката в агентском режиме; срез, сохранённый до него, получит last */
    agentCheckpointMode: AgentCheckpointMode;
    /** Галка «больше не спрашивать» в подтверждении отката */
    skipCheckpointRevertConfirm: boolean;
}

export interface ChatState {
    messages: ChatMessage[];
    nextMessageId: number;
    requestState: AgentRequestState;
    input: string;
    historyRequestState: HistoryRequestState;
    history: AgentHistoryEntry[];
    /** Прошлые прогоны, чьи шаги человек развернул, по id запроса. В localStorage не пишется */
    expandedStepRequestIds: number[];
    /** Файлы, загруженные из чата в этом проекте, свежие первыми: их ряд над запросом показывает раньше прочих */
    recentFiles: string[];
    /** GH-189: запрос ленты и запись истории, которая от него появилась */
    entryIdByRequestId: Record<number, string>;
    /** Запрос, отправленный, когда правок агента не было: с него начинается откат */
    checkpointFromRequestId: number | null;
    /** Граница отката открытого проекта. Хранится отдельным ключом localStorage, здесь копия для экрана */
    checkpointBase: AgentCheckpointBase | null;
    /** История перечитывается после прогона: до конца кнопки отката знают не все записи */
    historySyncing: boolean;
    /**
     * GH-337: проект держит прогон агента, который ведёт не эта вкладка: другая
     * вкладка, другое устройство или свой прогон после обрыва сокета. Правки
     * закрыты, как во время своего прогона
     */
    projectBusy: boolean;
    /** Какое действие рамки отката сейчас идёт: на его кнопке загрузка, обе кнопки выключены */
    checkpointAction: 'accept' | 'revert' | null;
    /** GH-271: голосовой ввод в поле агента */
    voice: VoiceInputState;
    /** GH-374: просьба поставить курсор в поле запроса: растёт на каждую */
    promptFocusRequest: number;
}

export const authInitialState: AuthState = {
    currentView: 'closed',
    currentEmail: null,
    lastVerifiedCode: null,
    emailRequest: 'unknown',
    codeCheckRequest: 'unknown',
    passwordSetRequest: 'unknown',
    loginRequest: 'unknown',
    isRegistration: false,
    loginReason: null,
};

export const ideInitialState: IdeState = {
    search: undefined,
    activeSegmentIndex: -1,
    previousActiveSegmentIndex: -1,
    pendingSegmentEditorCursor: null,
    undoEnabled: false,
    redoEnabled: false,
    cloneRequestState: 'unknown',
    getProjectRequestState: 'unknown',
    getFilesRequestState: 'unknown',
    getProjectsRequestState: 'unknown',
    saveProjectRequestState: 'unknown',
    saveTextFileRequestState: 'unknown',
    saveProjectQuotas: null,
    saveTextFileQuotas: null,
    programChangeRevision: 0,
    savedProgramRevision: 0,
    textFileChangeRevision: 0,
    savedTextFileRevision: 0,
    loadTextFileRequestState: 'unknown',
    activeTextFile: null,
    activeImageFile: null,
    editorPane: 'main',
    editorFocusRequest: 0,
    textFileContent: '',
    documentRevision: 0,
    builtDocumentRevision: 0,
    checkedDocumentRevision: null,
    documentEndFiles: [],
    pdfUpdated: 0,
    activeEditorLine: null,
    synctexEditorPosition: null,
    pdfClickPosition: null,
    pdfNavigationTarget: null,
    editorNavigationTarget: null,
    searchInput: '',
    searchNoMatch: false,
    searchCurrentMatch: null,
    hunks: [],
    pendingHunkIds: [],
    agentPdfMarks: null,
    agentPdfMarksLoading: false,
};

/** Язык по браузеру: русский и китайский узнаём, иначе английский */
const detectBrowserLanguage = (): Language => {
    const browser = navigator.language.toLowerCase();
    if (browser.includes('ru')) {
        return 'ru';
    }
    if (browser.startsWith('zh')) {
        return 'zh';
    }
    return 'en';
};

export const persistenceInitialState: PersistenceState = {
    compileAfterLoginRequest: null,
    language: detectBrowserLanguage(),
    lastProgram: createEmptyProgram(),
    instructionExpanded: true,
    lastOpenedProjectUuid: undefined,
    projectsSort: DEFAULT_SORT,
    agentMaxTokens: AGENT_DEFAULT_MAX_TOKENS,
    agentIterations: AGENT_DEFAULT_ITERATIONS,
    agentCompilationAllowed: true,
    agentPdfMarksHidden: true,
    agentRunMode: AGENT_DEFAULT_RUN_MODE,
    crossBorderConsentAcceptedLocally: false,
    skipClearHistoryConfirm: false,
    agentPromptHeight: null,
    recentSymbols: [],
    agentCheckpointMode: AGENT_DEFAULT_CHECKPOINT_MODE,
    skipCheckpointRevertConfirm: false,
    guestAgentHunks: [],
    guestAgentHistory: [],
};

export const chatInitialState: ChatState = {
    messages: [],
    nextMessageId: 1,
    requestState: 'idle',
    input: '',
    historyRequestState: 'unknown',
    history: [],
    expandedStepRequestIds: [],
    recentFiles: [],
    entryIdByRequestId: {},
    checkpointFromRequestId: null,
    checkpointBase: null,
    historySyncing: false,
    projectBusy: false,
    checkpointAction: null,
    voice: { stage: 'idle' },
    promptFocusRequest: 0,
};

export const projectInitialState: ProjectState = {
    compileErrorResult: { errors: [] },
    projectIsReadonly: true,
    compileSuccessResult: { segments: [] },
    files: [],
    currentProgram: createEmptyProgram(),
    mode: 'latex',
    pdfUri: undefined,
};

export const projectsInitialState: ProjectsState = {
    projects: [],
    templates: [],
    templatesRequestState: 'unknown',
};

export type BillingPricingRequestState = 'unknown' | 'loading' | 'ok' | 'error';
export type BillingPurchaseRequestState = 'idle' | 'loading' | 'ok' | 'error';

export const billingInitialState: BillingState = {
    pricing: undefined,
    pricingRequestState: 'unknown',
    purchaseRequestState: 'idle',
    paymentWidgetToken: undefined,
};

export const settingsInitialState: SettingsState = {
    showTour: false,
    showFileManager: false,
    showSearch: false,
    editModeForProjectTitle: false,
    editModeForFilename: false,
    expandProblemViewer: false,
    isFileDraggedToManager: false,
    isCompiling: false,
    exportingProject: null,
    showShareModal: false,
    showHotkeysHelp: false,
    showContactModal: false,
    quotaNotice: null,
    editorConfig: null,
    contactDraft: null,
    showPrivacyPolicyAcceptanceModal: false,
    showCrossBorderConsentModal: false,
    filesToDelete: [],
    filesToDeleteReason: 'unused_links',
    captchaBypassToken: undefined,
    currentFolderPath: '',
    ephemeralFolders: [],
    expandedFolders: [''],
    projectSettingsRequested: false,
    mobileView: 'editor',
    viewerTab: 'pdf',
    mobileViewChosen: false,
    viewerTabChosen: false,
    startupFailure: null,
    uploadConflict: null,
};

/** known: сервер уже ответил, кто это. До ответа isAuthenticated ложно и у вошедшего */
export type UserState = UserInfo & { known: boolean };

export const userInitialState: UserState = {
    known: false,
    isAuthenticated: false,
    email: '',
    id: 0,
    privacyPolicyAccepted: false,
    crossBorderDataTransferPolicyAccepted: false,
    tokenBalance: 0,
};

export const callbackInitialState: CallbackState = {
    scrollEditorToBottom: false,
};
