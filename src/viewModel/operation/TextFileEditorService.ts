import { Hunk } from '../../model/domain.ts';
import { EditorNavigationTarget, ViewModelRepository } from '../repository';
import { RequestResult, Rpi } from '../../model/rpi';
import { IdeService } from '../domain/IdeService.ts';
import { EditingLockService } from '../domain/EditingLockService.ts';
import {
    Events,
    ObserverService,
} from '../../model/service/ObserverService.ts';
import { fileExtension, trackEvent } from '../utils/observerContext.ts';
import {
    isImageFilePath,
    isTextFilePath,
} from '../../view/pages/project/fileManager/svarFileTreeAdapter.ts';
import {
    getFileContentFromHunks,
    hunksForFile,
} from '../utils/hunkGrouping.ts';
import { reportUnexpectedError } from '../utils/reportUnexpectedError.ts';
import { logBreadcrumb } from '../utils/logBreadcrumb.ts';
import { quotaExceededIn } from '../utils/quota.ts';
import { LoaderService } from '../domain/LoaderService.ts';
import { EntryPointService } from '../domain/EntryPointService.ts';
import {
    EditorScreen,
    editorScreenOf,
    isMainScreen,
} from '../utils/editorScreen.ts';
import { projectFilePathsMatch } from '../utils/projectFilePath.ts';
import { isInsideFolder } from '../utils/entryPoint.ts';
import { isBrokenUpload } from '../utils/uploadErrors.ts';
import {
    HTTP_LOCKED,
    LOCK_RETRY_DELAYS_MS,
    pause,
} from '../utils/retryWhileLocked.ts';

type OpenTextFileOptions = {
    silent?: boolean;
    hunksOverride?: Hunk[];
    /** GH-401: главный файл открывает приложение, а не человек: в аналитику не идёт */
    auto?: boolean;
    /** GH-401: прежний экран закрыли, и фокус переходит на новый */
    focus?: boolean;
};

/** Файл, который сейчас сохраняется или ждёт повтора */
interface FileSaving {
    projectId: string;
    fileName: string;
    /** Файл удалили или заменили: слать его больше нельзя */
    dropped: boolean;
    /** Отбросить, не дожидаясь конца паузы перед повтором */
    drop: () => void;
}

/** Файл или папка, которые прямо сейчас удаляют или заменяют */
interface FileHold {
    projectId: string;
    path: string;
    released: Promise<void>;
}

/**
 * Чем кончилось сохранение открытого файла. GH-401: раньше false значило и
 * отказ сервера, и текст, набранный во время сохранения, а сборке мешает
 * только отказ
 *
 * - saved: на сервере то же, что на экране, или сохранять нечего;
 * - changed: сохранилось, но за это время набрали ещё;
 * - failed: сервер не принял или не ответил
 */
export type FileSaveOutcome = 'saved' | 'changed' | 'failed';

/** GH-423: паузы перед повторами автосохранения после обрыва связи или сбоя сервера */
export const SAVE_RETRY_DELAYS_MS = [1000, 3000];

export const FILE_NOT_SAVED_TOAST_ID = 'file-not-saved';

/** Набирать быстрее, чем файл сохраняется, можно долго, а закрытие ждёт */
const MAX_SAVES_BEFORE_LEAVING = 5;

export class TextFileEditorService {
    repository: ViewModelRepository;
    rpi: Rpi;
    ideService: IdeService;
    observerService: ObserverService;
    editingLock: EditingLockService;
    private hunkService: import('./HunkService.ts').HunkService | null = null;
    private saveTimeout: ReturnType<typeof setTimeout> | null = null;
    private pendingSaveContent: string | null = null;
    private pendingSaveFileName: string | null = null;
    private savePromise: Promise<boolean> | null = null;
    private saveRequested = false;
    private loadRequestId = 0;
    /** Какой файл сейчас грузится: переименование меняет путь, а ответ тот же */
    private loadingFileName: string | null = null;
    /** Пока файл грузился, его мог поменять агент: после загрузки перечитать */
    private reloadAfterLoad = false;
    /** Проект, из которого открыт файл: сохраняется он только туда */
    private fileProjectId: string | null = null;
    /** Растёт, когда открытый файл сменился: поздний ответ к новому не относится */
    private fileSession = 0;
    /** Растёт с каждым переходом: пока файл сохранялся, могли уйти дальше */
    private navigation = 0;
    /**
     * GH-401: из проекта ушли, а новый ещё не пришёл. В хранилище до ответа
     * сервера лежит прежний, и открывать в нём уже нечего: набранное в таком
     * файле пропало бы вместе с ним
     */
    private projectClosed = false;
    /** Основной экран, который открывается сам, и номер перехода, с которого он начал */
    private mainScreenOpening: {
        promise: Promise<void>;
        navigation: number;
    } | null = null;
    /** Место в сегменте, с которого ушли в файл: туда же вернёт «К PDF» */
    private segmentPlace: {
        position: EditorNavigationTarget | null;
        line: number | null;
    } | null = null;
    private saving: FileSaving | null = null;
    private holds = new Set<FileHold>();

    constructor(
        repository: ViewModelRepository,
        rpi: Rpi,
        ideService: IdeService,
        observerService: ObserverService,
        editingLock: EditingLockService,
        private loaderService: LoaderService,
        private entryPoint: EntryPointService
    ) {
        this.repository = repository;
        this.rpi = rpi;
        this.ideService = ideService;
        this.observerService = observerService;
        this.editingLock = editingLock;
    }

    private track(event: string, properties?: Record<string, unknown>) {
        trackEvent(this.observerService, this.repository, event, properties);
    }

    setHunkService = (hunkService: import('./HunkService.ts').HunkService) => {
        this.hunkService = hunkService;
    };

    private get ide() {
        return this.repository.ideViewModelRepository;
    }

    /** GH-401: гостю чужой проект с главным файлом показывается без исходника */
    private isGuestReader = (): boolean =>
        this.repository.projectViewModelRepository.projectIsReadonly() &&
        !this.repository.userViewModelRepository.isAuthenticated();

    /** GH-401: что сейчас на месте редактора */
    screen = (): EditorScreen =>
        editorScreenOf({
            activeTextFile: this.ide.activeTextFile(),
            activeImageFile: this.ide.activeImageFile(),
            pane: this.ide.editorPane(),
            mainFile: this.entryPoint.mainFile(),
            isGuestReader: this.isGuestReader(),
            projectState: this.ide.getProjectRequestState(),
            filesState: this.ide.getFilesRequestState(),
            fileState: this.ide.loadTextFileRequestState(),
        });

    private isMainScreenShown = (): boolean =>
        isMainScreen(
            this.screen(),
            this.entryPoint.isMainFile(this.ide.activeTextFile()),
            this.entryPoint.mainFile() !== null
        );

    /**
     * Поиск живёт в шапке сегментов. Уйдя с них с открытым поиском, человек
     * первым Esc закрывал бы невидимое поле, а меню настроек было бы пустым
     */
    private closeSearch = (): void => {
        const settings = this.repository.settingsViewModelRepository;
        if (!settings.showSearch()) {
            return;
        }
        this.ide.setSearch('');
        this.ide.setSearchInput('');
        this.ide.setSearchNoMatch(false);
        this.ide.setSearchCurrentMatch(null);
        settings.setShowSearch(false);
    };

    /**
     * GH-401: основной экран это главный файл, а без него сегменты. Сюда ведут
     * крестик и Esc у всего, что открыто поверх, и исчезновение файла. Фокус
     * переходит сразу, как сменился экран: пока файл грузится, человек уже
     * может печатать в чате
     */
    openMainScreen = async ({
        focus = false,
    }: { focus?: boolean } = {}): Promise<void> => {
        const mainFile = this.entryPoint.mainFile();
        if (!mainFile) {
            if ((await this.openSegments()) && focus) {
                this.ide.requestEditorFocus();
            }
            return;
        }
        const file = this.findProjectFile(mainFile);
        if (file && !this.isGuestReader()) {
            await this.onTextFileOpened(file.fileName, { auto: true, focus });
            return;
        }
        if (!(await this.leaveOpenFile())) {
            return;
        }
        this.closeSearch();
        this.ide.setActiveImageFile(null);
        this.ide.setEditorPane('main');
        if (focus) {
            this.ide.requestEditorFocus();
        }
        if (this.isGuestReader()) {
            return;
        }
        // список ещё едет: файл откроется, когда он придёт
        if (this.ide.getFilesRequestState() === 'ok') {
            await this.recoverMainFile(null);
        }
    };

    /**
     * Проект открылся или пришёл список его файлов. Если человек сам
     * открыл файл или сегменты или всё закрыл, поверх ничего не открываем
     */
    openMainScreenIfUntouched = async (): Promise<void> => {
        const running = this.mainScreenOpening;
        if (running?.navigation === this.navigation) {
            await running.promise;
            return;
        }
        if (
            this.ide.editorPane() !== 'main' ||
            this.ide.activeTextFile() ||
            this.ide.activeImageFile()
        ) {
            return;
        }
        // без списка файлов главный файл не открыть: на экране «Повторить»
        if (
            this.entryPoint.mainFile() &&
            this.ide.getFilesRequestState() !== 'ok'
        ) {
            return;
        }
        const promise = this.openMainScreen();
        const opening = { promise, navigation: this.navigation };
        this.mainScreenOpening = opening;
        await promise;
        if (this.mainScreenOpening === opening) {
            this.mainScreenOpening = null;
        }
    };

    /** Список файлов пришёл, кто бы его ни запросил */
    onFilesLoaded = (): void => {
        // главный файл не загрузился и уже перечитывается: по кругу не ходим
        if (this.rereading === 0) {
            void this.openMainScreenIfUntouched();
        }
    };

    /** Сколько перечитываний главного файла сейчас идёт */
    private rereading = 0;

    /**
     * Человек открывает что-то с пустого экрана. Экран перестаёт быть пустым
     * сразу, до первого ожидания: на телефоне «пустого редактора не бывает»
     * открыло бы вместо выбранного главный файл
     */
    private leaveEmptyScreen = (pane: 'main' | 'segments' = 'main'): void => {
        if (this.ide.editorPane() === 'none') {
            this.ide.setEditorPane(pane);
        }
    };

    /** Строка program.json и переходы к месту в сегменте. false, если открытый файл не сохранился */
    openSegments = async (): Promise<boolean> => {
        this.leaveEmptyScreen('segments');
        if (!(await this.leaveOpenFile())) {
            return false;
        }
        this.ide.setActiveImageFile(null);
        this.ide.setEditorPane('segments');
        return true;
    };

    /**
     * GH-401: крестик в шапке. Всё, что открыто поверх основного экрана,
     * возвращает на него, а сам он закрывается совсем. На телефоне вместо
     * пустого редактора показываются файлы
     */
    onCloseClicked = async (isMobile = false): Promise<void> => {
        if (!this.isMainScreenShown()) {
            await this.openMainScreen({ focus: true });
            return;
        }
        if (!(await this.leaveOpenFile())) {
            return;
        }
        this.closeSearch();
        // экран меняется до закрытия: пустого редактора на телефоне не бывает
        if (isMobile) {
            this.repository.settingsViewModelRepository.setMobileView('files');
        }
        this.ide.setActiveImageFile(null);
        this.ide.setEditorPane('none');
        this.ide.requestEditorFocus();
    };

    /** Esc возвращает на основной экран, а его самого не закрывает. true, если было что закрыть */
    onEscape = (): boolean => {
        if (this.screen() === 'none') {
            return true;
        }
        if (this.isMainScreenShown()) {
            return false;
        }
        void this.openMainScreen({ focus: true });
        return true;
    };

    /** «Повторить» на месте главного файла: сначала точка входа и список, потом сам файл */
    onMainFileRetry = async (): Promise<void> => {
        const projectId =
            this.repository.projectViewModelRepository.project()?.projectId;
        if (!projectId) {
            return;
        }
        this.ide.setLoadTextFileRequestState('loading');
        await this.entryPoint.refresh();
        await this.loaderService.loadFiles(projectId);
        await this.openMainScreenIfUntouched();
    };

    /**
     * Главного файла нет или он не загрузился. Его могли сменить, удалить или
     * загрузить заново в другой вкладке, поэтому один раз перечитываем проект и
     * список. Поменялось что-то: открываем новый основной экран. Нет:
     * показываем ошибку с «Повторить»
     */
    private recoverMainFile = async (
        failed: { fileName: string; url: string } | null
    ): Promise<void> => {
        const projectId =
            this.repository.projectViewModelRepository.project()?.projectId;
        if (!projectId) {
            return;
        }
        const navigation = this.navigation;
        this.ide.setLoadTextFileRequestState('loading');
        await this.entryPoint.refresh();
        this.rereading += 1;
        try {
            await this.loaderService.loadFiles(projectId);
        } finally {
            this.rereading -= 1;
        }
        // проект сменился или человек уже открыл другое
        if (
            navigation !== this.navigation ||
            this.repository.projectViewModelRepository.project()?.projectId !==
                projectId
        ) {
            return;
        }
        const mainFile = this.entryPoint.mainFile();
        const file = mainFile ? this.findProjectFile(mainFile) : undefined;
        if (
            !mainFile ||
            (file &&
                (file.fileName !== failed?.fileName || file.url !== failed.url))
        ) {
            this.recovering = true;
            try {
                await this.openMainScreen();
            } finally {
                this.recovering = false;
            }
            return;
        }
        this.ide.setLoadTextFileRequestState('error');
        // файл на месте, а хранилище его не отдаёт. Файл, которого уже нет, не сбой
        if (failed && file) {
            this.reportLoadFailure();
        }
    };

    private reportLoadFailure = (): void =>
        reportUnexpectedError(
            this.observerService,
            'textFile.load',
            new Error('Failed to load project text file')
        );

    /** Второй раз подряд проект не перечитываем: иначе при сбое хранилища вышел бы круг */
    private recovering = false;

    private findProjectFile = (path: string) =>
        this.repository.projectViewModelRepository
            .files()
            .find((file) => projectFilePathsMatch(file.fileName, path));

    /**
     * GH-401: открытый проект меняется. С этой минуты в прежнем ничего не
     * открывается, а его файл дописывается и уходит с экрана. Не сохранился:
     * текст ждёт, пока не станет ясно, какой проект откроется (enterProject)
     */
    leaveProject = async (): Promise<void> => {
        this.projectClosed = true;
        await this.saveBeforeLeaving();
        if (!this.hasUnsavedText()) {
            this.clearScreen();
            return;
        }
        // о квоте, размере и истёкшей сессии уже сказано отдельно
        if (
            this.lastSaveUnexplained ||
            this.lastSaveLocked ||
            !this.canFlush()
        ) {
            this.sayFileNotSaved();
        }
    };

    /**
     * Проект на экране, зовётся вместе с setProject. Тот же проект, а файл в
     * нём так и не сохранился: он остаётся на экране с набранным текстом
     */
    enterProject = (projectId: string): void => {
        if (this.fileProjectId !== projectId || !this.hasUnsavedText()) {
            this.clearScreen();
        }
        this.projectClosed = false;
        // загрузка и ошибка были о проекте, который открывали до этого. unknown
        // остаётся: с ok гостя после входа с телефона уводило бы на PDF
        if (this.ide.getProjectRequestState() !== 'unknown') {
            this.ide.setGetProjectRequestState('ok');
        }
    };

    /** Сброс без сохранения: проекта больше нет или сессия кончилась */
    forgetProject = (): void => {
        this.clearScreen();
        this.projectClosed = false;
    };

    /** От прежнего проекта на экране ничего не остаётся */
    private clearScreen = (): void => {
        this.navigation += 1;
        // место в сегментах прежнего проекта к новому не относится
        this.segmentPlace = null;
        this.resetOpenFile();
        this.ide.setActiveImageFile(null);
        this.ide.setEditorPane('main');
        this.loaderService.forgetFiles();
        this.entryPoint.dismissNotice();
        // GH-421: PDF нового проекта считаем собранным из его документа
        this.ide.markDocumentBuilt(this.ide.documentRevision());
        this.ide.markDocumentChecked(null);
        this.ide.setDocumentEndFiles([]);
    };

    /** Открытого файла больше нет на экране, а набранное и недогруженное к новому не относится */
    private resetOpenFile = (): void => {
        this.stopAutosaveTimer();
        this.pendingSaveContent = null;
        this.pendingSaveFileName = null;
        this.saveRequested = false;
        this.loadRequestId += 1;
        this.loadingFileName = null;
        this.reloadAfterLoad = false;
        this.fileProjectId = null;
        this.fileSession += 1;
        // место в файле к сегментам не относится: «К PDF» увела бы к файлу.
        // Возвращается то, на котором стояли в сегментах до него
        if (this.ide.synctexEditorPosition()?.file) {
            this.ide.setSynctexEditorPosition(
                this.segmentPlace?.position ?? null
            );
            this.ide.setActiveEditorLine(this.segmentPlace?.line ?? null);
        }
        this.ide.setActiveTextFile(null);
        this.ide.setTextFileContent('');
        this.ide.setLoadTextFileRequestState('unknown');
        this.ide.setSaveTextFileRequestState('unknown');
        this.ide.resetTextFileRevisions();
    };

    /** До первого щелчка в файле «К PDF» ведёт к его началу, а не к строке, на которой стояли раньше */
    private startAtFileBeginning = (fileName: string): void => {
        const position = this.ide.synctexEditorPosition();
        if (!position?.file) {
            this.segmentPlace = { position, line: this.ide.activeEditorLine() };
        }
        this.ide.setActiveEditorLine(1);
        this.ide.setSynctexEditorPosition({
            segmentIndex: -1,
            line: 1,
            file: fileName,
        });
    };

    private stopAutosaveTimer = (): void => {
        if (this.saveTimeout) {
            clearTimeout(this.saveTimeout);
            this.saveTimeout = null;
        }
    };

    /** Дописывает файл перед уходом с него, вместе с тем, что набрали по ходу. false: сервер отказал */
    private saveBeforeLeaving = async (): Promise<boolean> => {
        this.stopAutosaveTimer();
        for (let i = 0; i < MAX_SAVES_BEFORE_LEAVING; i += 1) {
            if (
                !this.canFlush() ||
                !(this.hasUnsavedTextFile() || this.savePromise)
            ) {
                return true;
            }
            const outcome = await this.flushSave();
            this.stopAutosaveTimer();
            if (outcome !== 'changed') {
                return outcome === 'saved';
            }
        }
        return false;
    };

    /**
     * Уводит с открытого файла, не решая, что покажется вместо него. false:
     * файл не сохранился и остаётся открытым, пока он сохранялся, человек
     * ушёл дальше сам или проект уже закрыт
     */
    private leaveOpenFile = async (): Promise<boolean> => {
        if (this.projectClosed) {
            return false;
        }
        const navigation = ++this.navigation;
        if (!this.ide.activeTextFile()) {
            return true;
        }
        if (!(await this.saveBeforeLeaving())) {
            this.explainStaying();
            return false;
        }
        if (navigation !== this.navigation) {
            return false;
        }
        this.resetOpenFile();
        return true;
    };

    /** Файл не сохранился и остался открытым: без объяснения крестик, Esc и другой файл выглядели бы сломанными */
    private explainStaying = (): void => {
        if (this.lastSaveLocked) {
            this.repository.toast(
                this.repository.dictionary.projects.errors.project_busy,
                'error',
                { id: FILE_NOT_SAVED_TOAST_ID }
            );
            return;
        }
        this.reportSaveFailure();
    };

    reloadActiveTextFileIfOpen = async (
        hunksOverride?: Hunk[]
    ): Promise<void> => {
        const fileName =
            this.repository.ideViewModelRepository.activeTextFile();
        if (!fileName) {
            return;
        }
        // GH-401: перечитывание отменило бы загрузку, а о своей ошибке молчит,
        // и индикатор крутился бы вечно. Если файл мог поменять агент, прочитаем
        // его ещё раз после загрузки
        if (
            this.loadingFileName !== null &&
            this.ide.loadTextFileRequestState() === 'loading'
        ) {
            this.reloadAfterLoad ||=
                this.editingLock.isLocked() ||
                hunksForFile(hunksOverride ?? this.ide.hunks(), fileName)
                    .length > 0;
            return;
        }
        // набранное ещё не на сервере, и перечитанный файл стёр бы его с экрана
        if (
            this.saveTimeout ||
            this.savePromise ||
            (this.canSaveTextFile() && this.hasUnsavedTextFile())
        ) {
            return;
        }
        await this.onTextFileOpened(fileName, {
            silent: true,
            hunksOverride,
        });
    };

    /**
     * GH-337: проект освободился после прогона агента, который вела не эта
     * вкладка. Агент мог переписать открытый файл, а сохранение, упавшее под
     * замком, сервер уже не примет как было: файл перечитывается с сервера,
     * а ненаписанное на сервер отбрасывается
     */
    reloadActiveTextFileAfterAgent = async (): Promise<void> => {
        this.stopAutosaveTimer();
        if (this.savePromise) {
            await this.savePromise.catch(() => undefined);
        }
        this.pendingSaveContent = null;
        this.pendingSaveFileName = null;
        this.saveRequested = false;
        const fileName =
            this.repository.ideViewModelRepository.activeTextFile();
        if (!fileName) {
            return;
        }
        this.repository.ideViewModelRepository.resetTextFileRevisions();
        this.repository.ideViewModelRepository.setSaveTextFileRequestState(
            'ok'
        );
        await this.onTextFileOpened(fileName, { silent: true });
    };

    onTextFileOpened = async (
        fileName: string,
        options?: OpenTextFileOptions
    ) => {
        if (!isTextFilePath(fileName) || this.projectClosed) {
            return;
        }
        if (!options?.silent && !options?.auto) {
            this.track(Events.EVENT_FILE_OPENED, {
                kind: 'text',
                ext: fileExtension(fileName),
            });
        }
        const hunks = options?.hunksOverride ?? this.ide.hunks();
        // GH-401: файл, который ещё не загрузился, перечитываем как открытие:
        // молчаливая загрузка о своей ошибке не сказала бы
        const silent =
            options?.silent === true &&
            this.ide.activeTextFile() === fileName &&
            this.ide.loadTextFileRequestState() !== 'loading';

        if (!silent) {
            this.leaveEmptyScreen();
            const navigation = ++this.navigation;
            if (this.ide.activeTextFile()) {
                if (!(await this.saveBeforeLeaving())) {
                    this.explainStaying();
                    return;
                }
                // пока файл сохранялся, человек открыл что-то другое
                if (navigation !== this.navigation) {
                    return;
                }
            }

            this.resetOpenFile();
            this.closeSearch();
            this.ide.setActiveImageFile(null);
            this.fileProjectId =
                this.repository.projectViewModelRepository.project()
                    ?.projectId ?? null;
            this.ide.setActiveTextFile(fileName);
            this.ide.setSaveTextFileRequestState('ok');
            this.startAtFileBeginning(fileName);
            if (options?.focus) {
                this.ide.requestEditorFocus();
            }
        }

        const loadRequestId = ++this.loadRequestId;
        const changeRevision = this.ide.textFileChangeRevision();
        const file = this.repository.projectViewModelRepository
            .files()
            .find((item) => item.fileName === fileName);

        if (!file) {
            const hunkContent = getFileContentFromHunks(hunks, fileName);
            if (hunkContent === null) {
                if (!silent) {
                    this.resetOpenFile();
                    await this.openMainScreen();
                }
                return;
            }
            this.ide.setTextFileContent(hunkContent);
            this.ide.resetTextFileRevisions();
            this.ide.setLoadTextFileRequestState('ok');
            return;
        }

        if (!silent) {
            this.loadingFileName = fileName;
            this.ide.setLoadTextFileRequestState('loading');
        }
        // ответ нужен, пока на экране тот же файл, хотя бы и переименованный
        const isStale = () =>
            loadRequestId !== this.loadRequestId ||
            this.ide.activeTextFile() !==
                (silent ? fileName : this.loadingFileName);

        // fetch отклоняется, когда до хранилища не достучаться: это сеть человека, а не ошибка редактора
        let unreachable = false;
        try {
            logBreadcrumb('file', `load ${fileName}`, { fileName });
            const response = await fetch(file.url, { cache: 'no-store' }).catch(
                (error: unknown) => {
                    unreachable = true;
                    throw error;
                }
            );
            if (!response.ok) {
                logBreadcrumb(
                    'file',
                    `load failed ${fileName}`,
                    { fileName, status: response.status },
                    'warning'
                );
                throw new Error(`file-load-${response.status}`);
            }
            const content = await response.text();
            if (isStale()) {
                return;
            }
            // пока файл ехал, в нём набрали текст: ответ старше экрана
            if (
                silent &&
                changeRevision !== this.ide.textFileChangeRevision()
            ) {
                return;
            }
            // GH-400: набранное поверх пустого поля, пока файл ехал, к файлу не относится
            if (!silent) {
                this.pendingSaveContent = null;
                this.pendingSaveFileName = null;
                this.loadingFileName = null;
            }
            // правки агента сервер уже записал в файл, hunks их только размечают, как у сегментов
            this.ide.setTextFileContent(content);
            this.ide.resetTextFileRevisions();
            this.ide.setLoadTextFileRequestState('ok');
            // GH-179: текст файла теперь известен, и замену на тот же текст видно
            this.hunkService?.settleNoOpHunks();
            if (this.reloadAfterLoad) {
                this.reloadAfterLoad = false;
                await this.reloadActiveTextFileIfOpen();
            }
        } catch {
            if (isStale() || silent) {
                return;
            }
            if (unreachable) {
                logBreadcrumb(
                    'file',
                    `load unreachable ${fileName}`,
                    { fileName },
                    'warning'
                );
            }
            await this.failTextFileLoad(file, unreachable);
        }
    };

    private failTextFileLoad = async (
        file: { fileName: string; url: string },
        unreachable: boolean
    ): Promise<void> => {
        const failedMain = this.entryPoint.isMainFile(
            this.ide.activeTextFile()
        );
        this.navigation += 1;
        this.resetOpenFile();
        if (failedMain) {
            // GH-401: на месте главного файла ошибка с «Повторить», сообщение ни к чему
            this.ide.setEditorPane('main');
            if (unreachable || this.recovering) {
                this.ide.setLoadTextFileRequestState('error');
                if (!unreachable) {
                    this.reportLoadFailure();
                }
                return;
            }
            await this.recoverMainFile(file);
            return;
        }
        if (!unreachable) {
            this.reportLoadFailure();
        }
        const errors = this.repository.dictionary.filemanager.errors;
        this.repository.toast(
            unreachable ? errors.noNetwork : errors.internalError,
            'error'
        );
        await this.openMainScreen();
    };

    onImageFileOpened = async (fileName: string) => {
        if (!isImageFilePath(fileName)) {
            return;
        }
        const file = this.repository.projectViewModelRepository
            .files()
            .find((item) => item.fileName === fileName);
        if (!file) {
            return;
        }
        this.leaveEmptyScreen();
        if (!(await this.leaveOpenFile())) {
            return;
        }
        this.closeSearch();
        this.track(Events.EVENT_FILE_OPENED, {
            kind: 'image',
            ext: fileExtension(fileName),
        });
        this.ide.setActiveImageFile(fileName);
    };

    /** Файл только что создан пустым: загружать нечего, можно сразу писать */
    openCreatedFile = async (fileName: string): Promise<void> => {
        this.leaveEmptyScreen();
        if (!(await this.leaveOpenFile())) {
            return;
        }
        this.closeSearch();
        this.ide.setActiveImageFile(null);
        this.fileProjectId =
            this.repository.projectViewModelRepository.project()?.projectId ??
            null;
        this.ide.setActiveTextFile(fileName);
        this.ide.setTextFileContent('');
        this.ide.setLoadTextFileRequestState('ok');
        this.ide.setSaveTextFileRequestState('ok');
        this.startAtFileBeginning(fileName);
    };

    onTextFileContentChanged = (content: string) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        const activeFile = this.ide.activeTextFile();
        if (activeFile && this.hunkService) {
            this.hunkService.acceptHunksForFile(activeFile);
        }
        this.ide.markTextFileChanged();
        this.ide.setTextFileContent(content);
        this.stopAutosaveTimer();
        this.pendingSaveContent = content;
        this.pendingSaveFileName = this.ide.activeTextFile();
        this.saveTimeout = setTimeout(() => {
            this.saveTimeout = null;
            void this.saveAndReport();
        }, 1000);
    };

    /** Сохранение, которого никто не ждёт: об отказе после повторов говорит оно само */
    private saveAndReport = async (): Promise<void> => {
        if ((await this.flushSave()) === 'failed') {
            this.reportSaveFailure();
        }
    };

    /**
     * GH-423: значок ошибки в шапке легко не заметить и потерять последние
     * правки. Об истёкшей сессии, лимите размера и квоте уже сказано отдельно,
     * а проект под замком освободится сам
     */
    private reportSaveFailure = (): void => {
        if (this.lastSaveUnexplained) {
            this.sayFileNotSaved();
        }
    };

    private sayFileNotSaved = (): void =>
        this.repository.toast(
            this.repository.dictionary.filemanager.errors.file_not_saved,
            'error',
            { id: FILE_NOT_SAVED_TOAST_ID }
        );
    private lastSaveUnexplained = false;
    /** Последнее сохранение не прошло, потому что проект занят: сборкой или другой вкладкой */
    private lastSaveLocked = false;

    onTextFileSaveTimeout = async () => {
        // сюда приходит Ctrl+S, поэтому отказ объясняем, а не молчим
        if (this.editingLock.rejectEdit()) {
            return;
        }
        await this.saveAndReport();
    };

    /**
     * GH-401: сборка и экспорт берут файл с сервера. false: набранное туда не
     * попало, и PDF вышел бы из старого текста. Текст, который набрали во время
     * самого сохранения, сборке не мешает
     */
    saveForBuild = async (): Promise<boolean> => {
        if (!this.ide.activeTextFile() || !this.canFlush()) {
            return true;
        }
        this.stopAutosaveTimer();
        return (await this.flushSave()) !== 'failed';
    };

    /**
     * Дописать висящее и снять таймер автосохранения. Зовётся перед запуском
     * агента: обычный путь сохранения к этому моменту уже заблокирован, а
     * оставленный таймер выстрелил бы в середине прогона.
     */
    flushAndStopAutosave = async (): Promise<boolean> => {
        this.stopAutosaveTimer();
        for (let i = 0; i < MAX_SAVES_BEFORE_LEAVING; i += 1) {
            const outcome = await this.flushSave();
            this.stopAutosaveTimer();
            if (outcome !== 'changed') {
                return outcome === 'saved';
            }
        }
        return false;
    };

    /**
     * Файла больше нет в проекте. Несохранённое в нём отбрасывается: сохранение
     * загрузило бы его обратно. GH-401: на его месте основной экран
     */
    onOpenFileDeleted = (fileName: string) => {
        const project = this.repository.projectViewModelRepository.project();
        if (project) {
            this.dropUnsaved(project.projectId, fileName);
        }
        if (this.ide.activeTextFile() === fileName) {
            this.navigation += 1;
            this.resetOpenFile();
        } else if (this.ide.activeImageFile() !== fileName) {
            return;
        }
        this.ide.setActiveImageFile(null);
        this.ide.setEditorPane('main');
        void this.openMainScreenIfUntouched();
    };

    /**
     * GH-401: файл или папку удаляют либо заменяют загруженным файлом. Повтор
     * автосохранения вернул бы удалённое и затёр бы замену, поэтому, пока
     * сервер не ответил, оно ждёт. Удалось: набранное отбрасывается. Нет:
     * сохраняется, как и сохранялось бы
     */
    holdSavesWhile = async <T>(
        projectId: string,
        path: string,
        request: () => Promise<RequestResult<T>>
    ): Promise<RequestResult<T>> => {
        let release: () => void = () => undefined;
        const hold: FileHold = {
            projectId,
            path,
            released: new Promise((resolve) => {
                release = resolve;
            }),
        };
        this.holds.add(hold);
        try {
            const result = await request();
            // 404: файла уже нет, например его удалили в другой вкладке
            if (result.isOk || result.code === 404) {
                this.dropUnsaved(projectId, path);
            }
            return result;
        } finally {
            this.holds.delete(hold);
            release();
        }
    };

    private isAtPath = (fileName: string, path: string): boolean =>
        projectFilePathsMatch(fileName, path) || isInsideFolder(fileName, path);

    /** Файла или папки с этим путём больше нет, или там уже другой текст: набранное туда не шлём */
    private dropUnsaved = (projectId: string, path: string): void => {
        if (
            this.saving?.projectId === projectId &&
            this.isAtPath(this.saving.fileName, path)
        ) {
            this.saving.drop();
        }
        if (this.fileProjectId !== projectId) {
            return;
        }
        if (
            this.pendingSaveFileName &&
            this.isAtPath(this.pendingSaveFileName, path)
        ) {
            this.stopAutosaveTimer();
            this.pendingSaveContent = null;
            this.pendingSaveFileName = null;
        }
        const active = this.ide.activeTextFile();
        if (active && this.isAtPath(active, path)) {
            this.ide.markTextFileRevisionSaved(
                this.ide.textFileChangeRevision()
            );
        }
    };

    /** Ждёт, чем кончится удаление или замена файла. true: слать его больше нельзя */
    private wasDropped = async (saving: FileSaving): Promise<boolean> => {
        for (;;) {
            const hold = [...this.holds].find(
                ({ projectId, path }) =>
                    projectId === saving.projectId &&
                    this.isAtPath(saving.fileName, path)
            );
            if (saving.dropped || !hold) {
                return saving.dropped;
            }
            await hold.released;
        }
    };

    /** Открытого файла нет ни в списке, ни в hunks, значит агент удалил или переименовал его, а сохранение загрузило бы его обратно */
    closeActiveTextFileIfGone = (): void => {
        const fileName =
            this.ide.activeTextFile() ?? this.ide.activeImageFile();
        if (!fileName) {
            return;
        }
        const listed = this.repository.projectViewModelRepository
            .files()
            .some((item) => item.fileName === fileName);
        // как при открытии: созданный агентом файл может быть виден только по hunks
        if (
            listed ||
            getFileContentFromHunks(this.ide.hunks(), fileName) !== null
        ) {
            return;
        }
        this.onOpenFileDeleted(fileName);
    };

    onOpenFilePathChanged = async (oldPath: string, newPath: string) => {
        const renamed = (path: string | null): string | null =>
            path === oldPath
                ? newPath
                : path?.startsWith(`${oldPath}/`)
                  ? `${newPath}${path.slice(oldPath.length)}`
                  : null;
        if (this.saving) {
            this.saving.fileName =
                renamed(this.saving.fileName) ?? this.saving.fileName;
        }
        const activeText = renamed(this.ide.activeTextFile());
        if (activeText) {
            this.stopAutosaveTimer();
            this.pendingSaveFileName =
                renamed(this.pendingSaveFileName) ?? this.pendingSaveFileName;
            this.loadingFileName =
                renamed(this.loadingFileName) ?? this.loadingFileName;
            this.ide.setActiveTextFile(activeText);
            const position = this.ide.synctexEditorPosition();
            if (position?.file) {
                this.ide.setSynctexEditorPosition({
                    ...position,
                    file: activeText,
                });
            }
            await this.saveAndReport();
            return;
        }

        const activeImage = renamed(this.ide.activeImageFile());
        if (activeImage) {
            this.ide.setActiveImageFile(activeImage);
        }
    };

    /** Под замком сервер правок не примет, а дописывать всё равно нечего. */
    private canFlush = (): boolean => !this.editingLock.isLocked();

    /** Условия saveCurrentTextFile: у гостя и в чужом проекте набранное не сохранится никогда, ждать этого нельзя */
    private canSaveTextFile = (): boolean =>
        !this.repository.projectViewModelRepository.projectIsReadonly() &&
        this.repository.projectViewModelRepository.project() != null;

    private hasUnsavedTextFile = (): boolean => {
        if (this.pendingSaveContent != null) {
            return true;
        }
        return (
            this.ide.textFileChangeRevision() !==
            this.ide.savedTextFileRevision()
        );
    };

    private flushSave = async (): Promise<FileSaveOutcome> => {
        this.saveRequested = true;
        const savePromise = this.savePromise ?? this.flushSaveRequests();
        this.savePromise = savePromise;

        let accepted: boolean;
        try {
            accepted = await savePromise;
        } finally {
            if (this.savePromise === savePromise) {
                this.savePromise = null;
            }
        }
        if (!accepted) {
            return 'failed';
        }
        return this.hasUnsavedText() ? 'changed' : 'saved';
    };

    /**
     * На экране текст, которого нет на сервере. GH-400: незагруженный файл не
     * сохраняется, и ждать тут нечего: на сервере его прежний текст, с ним и
     * работают сборка, экспорт и агент
     */
    hasUnsavedText = (): boolean =>
        this.ide.activeTextFile() !== null &&
        this.ide.loadTextFileRequestState() === 'ok' &&
        this.ide.textFileChangeRevision() !== this.ide.savedTextFileRevision();

    /** false, если последнее сохранение сервер не принял */
    private flushSaveRequests = async (): Promise<boolean> => {
        let accepted = true;
        while (this.saveRequested) {
            this.saveRequested = false;
            accepted = await this.saveCurrentTextFile();
        }
        return accepted;
    };

    /** Связь оборвалась, сервер не справился или получил запрос обрезанным: повтор может помочь */
    private failedByAccident = (result: RequestResult<unknown>): boolean =>
        result.isNetworkError === true ||
        result.code >= 500 ||
        isBrokenUpload(result);

    private uploadText = (
        projectId: string,
        fileName: string,
        content: string
    ) => {
        const formData = new FormData();
        formData.append(
            'file',
            new Blob([content], { type: 'text/plain' }),
            fileName.slice(fileName.lastIndexOf('/') + 1)
        );
        return this.rpi.uploadFileRequest(formData, projectId, fileName, true);
    };

    private saveCurrentTextFile = async (): Promise<boolean> => {
        const ide = this.ide;
        const fileName = this.pendingSaveFileName ?? ide.activeTextFile();
        let content = this.pendingSaveContent ?? ide.textFileContent();
        const changed =
            this.pendingSaveContent != null ||
            ide.textFileChangeRevision() !== ide.savedTextFileRevision();
        this.pendingSaveContent = null;
        this.pendingSaveFileName = null;
        let savingRevision = ide.textFileChangeRevision();

        if (
            !fileName ||
            this.repository.projectViewModelRepository.projectIsReadonly()
        ) {
            return true;
        }
        // GH-400: пока файл грузится или не загрузился, в поле пусто, а не его
        // текст, и сохранение затёрло бы файл на сервере. Без правок слать
        // нечего: сборка, экспорт и агент берут файл с сервера как есть
        if (ide.loadTextFileRequestState() !== 'ok' || !changed) {
            return true;
        }

        const projectId =
            this.fileProjectId ??
            this.repository.projectViewModelRepository.project()?.projectId;
        if (!projectId) {
            return true;
        }

        ide.setSaveTextFileRequestState('loading');
        const session = this.fileSession;
        const saving: FileSaving = {
            projectId,
            fileName,
            dropped: false,
            drop: () => undefined,
        };
        const droppedNow = new Promise<void>((resolve) => {
            saving.drop = () => {
                saving.dropped = true;
                resolve();
            };
        });
        this.saving = saving;
        // пока ждали, файл дописали или переименовали: шлём то, что на экране
        const takeLatest = () => {
            const active = ide.activeTextFile();
            if (session === this.fileSession && active) {
                saving.fileName = active;
                content = ide.textFileContent();
                savingRevision = ide.textFileChangeRevision();
                this.pendingSaveContent = null;
                this.pendingSaveFileName = null;
            }
        };
        const abandon = () => {
            this.saving = null;
            this.lastSaveUnexplained = false;
            this.lastSaveLocked = false;
            if (session === this.fileSession) {
                ide.setSaveTextFileRequestState('ok');
            }
            return true;
        };
        if (this.holds.size > 0) {
            if (await this.wasDropped(saving)) {
                return abandon();
            }
            takeLatest();
        }
        const upload = () =>
            this.uploadText(projectId, saving.fileName, content);
        let result = await upload();
        // GH-401: короткий замок снимается за доли секунды, как у программы.
        // GH-423: обрыв и сбой сервера тоже часто проходят сами
        const pauses = {
            locked: [...LOCK_RETRY_DELAYS_MS],
            accident: [...SAVE_RETRY_DELAYS_MS],
        };
        for (;;) {
            const delay =
                result.code === HTTP_LOCKED
                    ? pauses.locked.shift()
                    : this.failedByAccident(result)
                      ? pauses.accident.shift()
                      : undefined;
            if (delay === undefined) {
                break;
            }
            await Promise.race([pause(delay), droppedNow]);
            if (await this.wasDropped(saving)) {
                return abandon();
            }
            takeLatest();
            result = await upload();
        }
        this.saving = null;

        this.lastSaveUnexplained = false;
        this.lastSaveLocked = result.code === HTTP_LOCKED;
        if (result.isUnauth) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.sessionExpired,
                'error'
            );
            this.ideService.resetEditor();
            ide.setSaveTextFileRequestState('error');
            return false;
        }

        // GH-321: лимит размера знает только сервер
        if (result.code === 413) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.tooBigFile,
                'error'
            );
        }
        const quotas = quotaExceededIn(result);
        this.lastSaveUnexplained =
            !result.isOk &&
            result.code !== 413 &&
            result.code !== HTTP_LOCKED &&
            quotas === null;

        // GH-401: на экране уже другой файл, его состояние этот ответ не меняет
        if (session !== this.fileSession) {
            return result.isOk;
        }
        if (result.isOk) {
            ide.setSaveTextFileRequestState('ok');
            ide.markTextFileRevisionSaved(savingRevision);
        } else {
            ide.setSaveTextFileRequestState('error', quotas);
        }
        return result.isOk;
    };
}
