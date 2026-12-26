import { ViewModelRepository } from '../repository';
import { ProgramService } from '../../model/service/ProgramService.ts';
import { createEmptyProgram } from '../../model/repository/ProgramRepository.ts';

export class ResetService {
    repository: ViewModelRepository;
    programService: ProgramService;
    /**
     * Что сделать перед сбросом проекта. Сюда подключается закрытие сокета агента:
     * очистить ленту мало, живой сокет продолжит писать в неё после логаута.
     * GH-401: и таймер автосохранения открытого файла
     */
    private beforeProjectReset: (() => void)[] = [];
    /** GH-401: какое по счёту открытие проекта: поздний ответ прежнего не нужен */
    private openings = 0;

    constructor(
        repository: ViewModelRepository,
        programService: ProgramService
    ) {
        this.repository = repository;
        this.programService = programService;
    }

    addBeforeProjectReset(hook: () => void): void {
        this.beforeProjectReset.push(hook);
    }

    /**
     * GH-401: открывается другой проект или уходим из этого. Проект запрашивают
     * список, «В редактор», вход и копия, и ответ, который обогнали, на экран
     * не попадает. Вместе с ним заканчивается и его загрузка на экране: иначе
     * индикатор крутился бы на месте проекта, который открыли вместо него
     */
    beginOpening(): number {
        this.openings += 1;
        const ide = this.repository.ideViewModelRepository;
        if (ide.getProjectRequestState() === 'loading') {
            ide.setGetProjectRequestState('unknown');
        }
        return this.openings;
    }

    currentOpening(): number {
        return this.openings;
    }

    isCurrentOpening(opening: number): boolean {
        return opening === this.openings;
    }

    resetAll(): void {
        this.resetProject();

        // Auth
        this.repository.authViewModelRepository.setCurrentView('closed');
        this.repository.authViewModelRepository.setCurrentEmail(null);
        this.repository.authViewModelRepository.setLastVerifiedCode(null);
        this.repository.authViewModelRepository.setLoginRequest('unknown');
        this.repository.authViewModelRepository.setEmailRequest('unknown');
        this.repository.authViewModelRepository.setPasswordRequest('unknown');
        this.repository.authViewModelRepository.setCodeCheckRequest('unknown');
        this.repository.authViewModelRepository.setIsRegistration(false);
        this.repository.authViewModelRepository.setLoginReason(null);

        // Ide
        this.repository.ideViewModelRepository.setCloneRequestState('unknown');
        this.repository.ideViewModelRepository.setGetProjectRequestState(
            'unknown'
        );
        this.repository.ideViewModelRepository.setGetFilesRequestState(
            'unknown'
        );
        this.repository.ideViewModelRepository.setGetProjectsRequestState(
            'unknown'
        );
        this.repository.ideViewModelRepository.setActiveSegmentIndex(-1);
        this.repository.ideViewModelRepository.setPreviousActiveSegmentIndex(
            -1
        );
        this.repository.ideViewModelRepository.setUndoEnabled(false);
        this.repository.ideViewModelRepository.setRedoEnabled(false);
        this.resetSearchState();
        this.repository.ideViewModelRepository.setHunks([]);
        this.repository.ideViewModelRepository.setPendingHunkIds([]);

        // Projects
        this.repository.projectsViewModelRepository.setProjects([]);

        // Settings
        this.repository.settingsViewModelRepository.setIsFileDraggedToFileManager(
            false
        );
        this.repository.settingsViewModelRepository.setEditModeForProjectTitle(
            false
        );
        this.repository.settingsViewModelRepository.setEditModeForFilename(
            false
        );
        this.repository.settingsViewModelRepository.setExpandProblemViewer(
            false
        );
        this.repository.settingsViewModelRepository.setShowFileManager(false);
        this.repository.settingsViewModelRepository.setTourVisibility(false);
        this.repository.settingsViewModelRepository.setIsCompiling(false);
        this.repository.settingsViewModelRepository.setShowSearch(false);
        this.repository.settingsViewModelRepository.setFilesToDelete([]);

        // User
        this.repository.userViewModelRepository.setUserInfo({
            isAuthenticated: false,
            email: '',
            id: -1,
            privacyPolicyAccepted: false,
            crossBorderDataTransferPolicyAccepted: false,
            tokenBalance: 0,
        });
    }

    resetFileManagerProjectState(): void {
        this.repository.settingsViewModelRepository.setCurrentFolderPath('');
        this.repository.settingsViewModelRepository.setEphemeralFolders([]);
        this.repository.settingsViewModelRepository.setExpandedFolders(['']);
    }

    resetProject(): void {
        this.beginOpening();
        this.beforeProjectReset.forEach((hook) => hook());
        this.programService.clearHistory();
        this.resetFileManagerProjectState();
        this.resetSearchState();

        this.repository.ideViewModelRepository.setGetProjectRequestState(
            'unknown'
        );
        this.repository.ideViewModelRepository.setGetFilesRequestState(
            'unknown'
        );
        this.repository.ideViewModelRepository.setSaveProjectRequestState(
            'unknown'
        );
        this.repository.ideViewModelRepository.setSaveTextFileRequestState(
            'unknown'
        );
        this.repository.ideViewModelRepository.resetProgramRevisions();
        this.repository.ideViewModelRepository.resetTextFileRevisions();
        this.repository.ideViewModelRepository.setLoadTextFileRequestState(
            'unknown'
        );
        this.repository.ideViewModelRepository.setActiveTextFile(null);
        this.repository.ideViewModelRepository.setActiveImageFile(null);
        this.repository.ideViewModelRepository.setEditorPane('main');
        this.repository.ideViewModelRepository.setTextFileContent('');
        this.repository.ideViewModelRepository.setHunks([]);
        this.repository.ideViewModelRepository.setPendingHunkIds([]);

        // Chat: лента и история привязаны к проекту, настройки агента переживают смену
        this.repository.chatViewModelRepository.reset();

        // Project
        this.repository.projectViewModelRepository.setProject(undefined);
        this.repository.projectViewModelRepository.setCurrentProgram(
            createEmptyProgram()
        );
        this.repository.projectViewModelRepository.setReadOnly(false);
        this.repository.projectViewModelRepository.setFiles([]);
        this.repository.projectViewModelRepository.setCompileResult({
            segments: [],
        });
        this.repository.projectViewModelRepository.setCompileErrorResult({
            errors: [],
        });
        this.repository.projectViewModelRepository.setPdfUri(undefined);
        this.repository.projectViewModelRepository.setProjectType('latex');
    }

    /** Смещения совпадения привязаны к сегментам открытого проекта, при смене сбрасываем */
    private resetSearchState(): void {
        this.repository.ideViewModelRepository.setSearch(undefined);
        this.repository.ideViewModelRepository.setSearchInput('');
        this.repository.ideViewModelRepository.setSearchNoMatch(false);
        this.repository.ideViewModelRepository.setSearchCurrentMatch(null);
        this.repository.settingsViewModelRepository.setShowSearch(false);
    }
}
