import { ProjectShort } from '../../model/domain.ts';
import { ViewModelRepository } from '../repository';
import { Rpi } from '../../model/rpi';
import { IdeService } from './IdeService.ts';
import { ProgramService } from '../../model/service/ProgramService.ts';
import { ProjectListWrites } from './ProjectListWrites.ts';
import { HTTP_LOCKED, retryWhileLocked } from '../utils/retryWhileLocked.ts';
import { quotaExceededIn } from '../utils/quota.ts';

export class LoaderService {
    rpi: Rpi;
    repository: ViewModelRepository;
    ideService: IdeService;
    programService: ProgramService;
    private saveProgramPromise: Promise<void> | null = null;
    /** Когда по часам правок ушёл запрос, чей список сейчас показан */
    private shownListRequestedAt = 0;
    private saveProgramRequested = false;
    /** GH-318: последнее сохранение программы не прошло, потому что проект держит агент */
    private programSaveLocked = false;

    constructor(
        rpi: Rpi,
        repository: ViewModelRepository,
        ideService: IdeService,
        programService: ProgramService,
        /** Правки полей проектов из списка: их поля ответ списка не трогает */
        private projectWrites: ProjectListWrites
    ) {
        this.rpi = rpi;
        this.repository = repository;
        this.ideService = ideService;
        this.programService = programService;
    }

    /** GH-401: номер последнего запроса списка файлов: ответ на прежний его не затирает */
    private filesRequest = 0;
    private lastFilesRequest: Promise<void> = Promise.resolve();
    /** Чем кончилась последняя загрузка списка */
    private filesOutcome: 'ok' | 'error' | 'forbidden' = 'ok';
    private onFilesLoaded: (() => void) | null = null;

    /**
     * GH-401: главный файл открывается, как только пришёл список, кто бы его ни
     * запросил. Иначе после сбоя список приходил, а на месте файла оставался
     * индикатор
     */
    setOnFilesLoaded = (onFilesLoaded: () => void) => {
        this.onFilesLoaded = onFilesLoaded;
    };

    loadFiles = (projectId: string): Promise<void> => {
        // GH-401: сборка или загрузка файла закончилась в проекте, из которого
        // уже ушли: список открытого проекта она не трогает
        if (
            this.repository.projectViewModelRepository.project()?.projectId !==
            projectId
        ) {
            return Promise.resolve();
        }
        this.lastFilesRequest = this.requestFiles(projectId);
        return this.lastFilesRequest;
    };

    /** GH-401: проект закрыт: его список не нужен, и тот, что ещё едет, тоже */
    forgetFiles = (): void => {
        this.filesRequest += 1;
        this.lastFilesRequest = Promise.resolve();
        this.filesOutcome = 'ok';
        this.repository.projectViewModelRepository.setFiles([]);
        this.repository.ideViewModelRepository.setGetFilesRequestState(
            'unknown'
        );
    };

    /**
     * Действие с файлом не удалось, а список на это время показывал загрузку.
     * GH-401: список, который и до того не загрузился, загруженным не
     * становится: на месте главного файла индикатор крутился бы вечно
     */
    restoreFilesState = (): void => {
        this.repository.ideViewModelRepository.setGetFilesRequestState(
            this.filesOutcome
        );
    };

    private finishFiles = (outcome: 'ok' | 'error' | 'forbidden'): void => {
        this.filesOutcome = outcome;
        this.restoreFilesState();
    };

    private requestFiles = async (projectId: string): Promise<void> => {
        this.repository.ideViewModelRepository.setGetFilesRequestState(
            'loading'
        );
        const request = ++this.filesRequest;
        const result = await this.rpi.listFilesRequest(projectId);
        // GH-401: открыт уже другой проект
        if (
            this.repository.projectViewModelRepository.project()?.projectId !==
            projectId
        ) {
            return;
        }
        // список запросили ещё раз: кто ждал этот, дождётся нового, а не
        // посмотрит на прежний
        if (request !== this.filesRequest) {
            await this.lastFilesRequest;
            return;
        }

        if (result.isOk) {
            this.repository.projectViewModelRepository.setFiles(
                result.body.files
            );
            this.finishFiles('ok');
            this.onFilesLoaded?.();
        } else if (result.isUnauth) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.sessionExpired,
                'error'
            );
            this.ideService.resetEditor();
        } else {
            this.finishFiles(result.isForbidden ? 'forbidden' : 'error');
        }
    };

    /** false, если сервер программу не принял: на нём осталась прежняя */
    segmentEditorSaveProgram = async (): Promise<boolean> => {
        if (this.repository.projectViewModelRepository.projectIsReadonly()) {
            return true;
        }
        this.saveProgramRequested = true;
        const savePromise =
            this.saveProgramPromise ?? this.flushProgramSaveRequests();
        this.saveProgramPromise = savePromise;

        try {
            await savePromise;
        } finally {
            if (this.saveProgramPromise === savePromise) {
                this.saveProgramPromise = null;
            }
        }
        return (
            this.repository.ideViewModelRepository.saveProjectRequestState() !==
            'error'
        );
    };

    private flushProgramSaveRequests = async (): Promise<void> => {
        while (this.saveProgramRequested) {
            this.saveProgramRequested = false;
            await this.saveCurrentProgram();
        }
    };

    /** GH-318: сохранение отклонено кодом 423, пока проект держит прогон агента */
    programSaveWasLocked = () => this.programSaveLocked;

    private saveCurrentProgram = async (): Promise<void> => {
        this.programService.gap();
        const savedProgram = structuredClone(
            this.programService.getCurrentProgram()
        );
        const ide = this.repository.ideViewModelRepository;
        const savingRevision = ide.programChangeRevision();
        const project = this.repository.projectViewModelRepository.project();
        if (
            !project &&
            !this.repository.userViewModelRepository.isAuthenticated()
        ) {
            this.repository.persistenceViewModelRepository.setLastProgram(
                savedProgram
            );
            return;
        }
        if (project) {
            this.programSaveLocked = false;
            // GH-295: сервер заменяет программу целиком и версию не сверяет. Копия без
            // своих правок могла устареть (второе окно, правки агента), и её отправка
            // затёрла бы то, что уже лежит на сервере
            if (savingRevision === ide.savedProgramRevision()) {
                if (ide.saveProjectRequestState() === 'error') {
                    ide.setSaveProjectRequestState('ok');
                }
                return;
            }
            ide.setSaveProjectRequestState('loading');
            // короткий замок снимается за доли секунды, прогон агента держит дольше
            const result = await retryWhileLocked(() =>
                this.rpi.saveProgramRequest(project.projectId, savedProgram)
            );
            this.programSaveLocked = result.code === HTTP_LOCKED;
            if (result.isUnauth) {
                this.repository.toast(
                    this.repository.dictionary.filemanager.errors
                        .sessionExpired,
                    'error'
                );
                this.ideService.resetEditor();
            }
            if (!result.isOk) {
                this.repository.ideViewModelRepository.setSaveProjectRequestState(
                    'error',
                    quotaExceededIn(result)
                );
                return;
            }
            this.repository.ideViewModelRepository.setSaveProjectRequestState(
                'ok'
            );
            this.repository.ideViewModelRepository.markProgramRevisionSaved(
                savingRevision
            );
        }
    };

    /**
     * О текущем отказе сессии уже сказали. Сбрасывается, как только список
     * снова загрузился: человек вошёл заново, и следующий отказ уже новый
     */
    private sessionReported = false;

    sessionWasReported = () =>
        this.sessionReported &&
        this.repository.ideViewModelRepository.getProjectsRequestState() ===
            'unauth';

    /**
     * Отказ сессии: true, если о нём ещё не говорили, и тогда это делает
     * вызвавший. Отказ, который сама загрузка списка получила молча, не в
     * счёт: о нём не сказали
     */
    claimSessionReport = () => {
        if (this.sessionWasReported()) {
            return false;
        }
        this.sessionReported = true;
        return true;
    };

    /**
     * Списки, запрошенные до этого момента, уже устарели: например, в них
     * есть только что удалённый проект или они пришли после истечения сессии
     */
    discardEarlierLists = () => {
        this.shownListRequestedAt = this.projectWrites.tick();
    };

    /**
     * Список проектов. silent не показывает загрузку и при ошибке оставляет
     * прежний список. Ответ, который пришёл позже ответа на более новый
     * запрос, отбрасывается
     */
    loadProjects = async ({ silent = false }: { silent?: boolean } = {}) => {
        const requestedAt = this.projectWrites.tick();
        const state = this.repository.ideViewModelRepository;
        if (!silent) {
            state.setGetProjectsRequestState('loading');
        }
        const result = await this.rpi.getAllProjectsRequest();
        if (result.isOk) {
            this.sessionReported = false;
        }
        if (requestedAt < this.shownListRequestedAt) {
            // список новее уже показан или прежние отброшены; но спиннер этой
            // загрузки должен закончиться, даже если новые шли без него
            if (!silent && state.getProjectsRequestState() === 'loading') {
                state.setGetProjectsRequestState(
                    result.isOk ? 'ok' : result.isUnauth ? 'unauth' : 'error'
                );
            }
            return result;
        }
        if (result.isOk) {
            this.shownListRequestedAt = requestedAt;
            this.repository.projectsViewModelRepository.setProjects(
                this.projectWrites.keepLocalFields(
                    [
                        ...(result.body as { projects: ProjectShort[] })
                            .projects,
                    ].reverse(),
                    requestedAt
                )
            );
            state.setGetProjectsRequestState('ok');
        } else if (result.isUnauth) {
            this.shownListRequestedAt = requestedAt;
            state.setGetProjectsRequestState('unauth');
        } else if (!silent) {
            state.setGetProjectsRequestState('error');
        }
        return result;
    };
}
