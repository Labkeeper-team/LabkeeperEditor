import {
    UploadConflict,
    UploadConflictDecision,
    ViewModelRepository,
} from '../repository';
import {
    HTTP_CONFLICT,
    HTTP_QUOTA_EXCEEDED,
    RequestResult,
    Rpi,
} from '../../model/rpi';
import { ProgramService } from '../../model/service/ProgramService.ts';
import { LoaderService } from '../domain/LoaderService.ts';
import { IdeService } from '../domain/IdeService.ts';
import { EntryPointService } from '../domain/EntryPointService.ts';
import { FileService } from '../domain/FileService.ts';
import {
    joinFolderPath,
    normalizeFileTreeNodeName,
    svarIdToPath,
} from '../../view/pages/project/fileManager/svarFileTreeAdapter.ts';
import { TextFileEditorService } from './TextFileEditorService.ts';
import { EditingLockService } from '../domain/EditingLockService.ts';
import {
    Events,
    ObserverService,
} from '../../model/service/ObserverService.ts';
import { fileExtension, trackEvent } from '../utils/observerContext.ts';
import { openLoginWithReason } from '../utils/openLoginWithReason.ts';
import {
    HTTP_LOCKED,
    retryWhileLocked,
    UPLOAD_LOCK_DELAYS_MS,
} from '../utils/retryWhileLocked.ts';
import { RenamedPath, replaceFileReferences } from '../utils/fileReferences.ts';
import {
    canBeMainFile,
    isInsideFolder,
    isExportManifestName,
    isSegmentsFileName,
} from '../utils/entryPoint.ts';
import { hasDocumentClass } from '../utils/texEntryPoint.ts';
import { isBrokenUpload } from '../utils/uploadErrors.ts';
import { withKeptExtension } from '../utils/fileName.ts';
import type { ProjectPageService } from './ProjectPageService.ts';

/** Как файл попал в проект: выбор в окне, бросок или вставка из буфера (GH-244) */
export type FileUploadMethod = 'picker' | 'drop' | 'paste';

export class FileManagerService {
    repository: ViewModelRepository;
    rpi: Rpi;
    programService: ProgramService;
    loaderService: LoaderService;
    ideService: IdeService;
    fileService: FileService;
    textFileEditorService: TextFileEditorService;
    editingLock: EditingLockService;
    observerService: ObserverService;
    private hunkService: import('./HunkService.ts').HunkService | null = null;
    private projectPageService: ProjectPageService | null = null;

    constructor(
        repository: ViewModelRepository,
        rpi: Rpi,
        programService: ProgramService,
        loaderService: LoaderService,
        ideService: IdeService,
        fileService: FileService,
        textFileEditorService: TextFileEditorService,
        editingLock: EditingLockService,
        observerService: ObserverService,
        private entryPoint: EntryPointService
    ) {
        this.rpi = rpi;
        this.programService = programService;
        this.loaderService = loaderService;
        this.ideService = ideService;
        this.repository = repository;
        this.fileService = fileService;
        this.textFileEditorService = textFileEditorService;
        this.editingLock = editingLock;
        this.observerService = observerService;
    }

    setHunkService = (hunkService: import('./HunkService.ts').HunkService) => {
        this.hunkService = hunkService;
    };

    setProjectPageService = (projectPageService: ProjectPageService) => {
        this.projectPageService = projectPageService;
    };

    /**
     * GH-401: главный файл нельзя удалить или сделать не .tex: проекту стало бы
     * нечего собирать. Сервер ответил бы 409, а человеку надо сказать, что
     * делать. true, если отказали
     */
    private refuseForMainFile = (
        action: 'delete' | 'rename',
        touched: boolean
    ): boolean => {
        const mainFile = this.entryPoint.mainFile();
        if (!mainFile || !touched) {
            return false;
        }
        const texts = this.repository.dictionary.entry_point;
        this.repository.toast(
            (action === 'delete'
                ? texts.delete_main
                : texts.rename_main
            ).replace('{file}', () => mainFile),
            'error'
        );
        return true;
    };

    /**
     * Сервер отказал 409: файл главный, а эта вкладка об этом ещё не знала.
     * Узнаём и объясняем так же, как если бы знали
     */
    private explainMainFileConflict = async (
        action: 'delete' | 'rename'
    ): Promise<void> => {
        await this.entryPoint.refresh();
        if (!this.refuseForMainFile(action, true)) {
            const errors = this.repository.dictionary.filemanager.errors;
            this.repository.toast(
                action === 'delete'
                    ? errors.delete_file_failed
                    : errors.rename_file_failed,
                'error'
            );
        }
    };

    /** GH-427: загрузку не приняли, и человеку важно, временно ли это */
    private uploadFailedText = (code: number, fileName: string): string => {
        const errors = this.repository.dictionary.filemanager.errors;
        return code === HTTP_LOCKED
            ? errors.project_busy.replace('{file}', () => fileName)
            : errors.upload_failed;
    };

    /** GH-423: 400 на загрузку это плохое имя или отправка, оборванная по дороге */
    private badRequestText = (result: RequestResult<unknown>): string => {
        const { errors } = this.repository.dictionary.filemanager;
        return isBrokenUpload(result) ? errors.upload_failed : errors.bad_name;
    };

    /**
     * Занятые имена в корне проекта. GH-401: program.json это сегменты, второго
     * такого не заводим. GH-445: с project.json сервер не соберёт архив
     * проекта, и узнавали об этом только при экспорте
     */
    private refuseReservedName = (path: string): boolean => {
        const { entry_point, project_export } = this.repository.dictionary;
        const reason = isSegmentsFileName(path)
            ? entry_point.name_taken
            : isExportManifestName(path)
              ? project_export.manifest_name_taken
              : null;
        if (reason === null) {
            return false;
        }
        this.repository.toast(reason, 'error');
        return true;
    };

    /** GH-445: файл с занятым именем уже лежит в проекте: даём ему свободное */
    onReservedNameFreed = async (fileName: string): Promise<void> => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        await this.renameFilePath(
            fileName,
            this.fileService.calculateNumberFile(null, fileName)
        );
    };

    private track(event: string, properties?: Record<string, unknown>) {
        trackEvent(this.observerService, this.repository, event, properties);
    }

    onFolderButtonClicked = async () => {
        const project = this.repository.projectViewModelRepository.project();
        // GH-365: вошедший, нажавший «Файлы», пока проект грузится, видит
        // менеджер файлов, а не окно входа: файлы загрузит открытие проекта
        if (this.repository.userViewModelRepository.isAuthenticated()) {
            this.repository.settingsViewModelRepository.setShowFileManager(
                true
            );
            this.track(Events.EVENT_FILE_MANAGER_OPENED, {
                source: 'header',
            });
            if (project) {
                await this.loaderService.loadFiles(project.projectId);
            }
        } else {
            openLoginWithReason(
                this.observerService,
                this.repository,
                'file_manager',
                'file_manager'
            );
        }
    };

    /** GH-401: «Повторить» на месте списка файлов, который не загрузился */
    onFilesRetry = async (): Promise<void> => {
        const project = this.repository.projectViewModelRepository.project();
        if (!project) {
            return;
        }
        await this.loaderService.loadFiles(project.projectId);
    };

    onCrossButtonInFileManagerClicked = () => {
        this.repository.settingsViewModelRepository.setShowFileManager(false);
        this.track(Events.EVENT_FILE_MANAGER_CLOSED);
    };

    onCurrentFolderPathChanged = (path: string) => {
        this.repository.settingsViewModelRepository.setCurrentFolderPath(path);
    };

    onEphemeralFolderCreated = (folderPath: string) => {
        this.repository.settingsViewModelRepository.addEphemeralFolder(
            folderPath
        );
    };

    onCreateFolder = (name: string, parentPath: string) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        const normalized = normalizeFileTreeNodeName(name);
        if (!normalized) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.bad_name,
                'error'
            );
            return;
        }
        const folderPath = parentPath
            ? `${parentPath}/${normalized}`
            : normalized;
        this.onEphemeralFolderCreated(folderPath);
        this.track(Events.EVENT_FOLDER_CREATED);
    };

    onCreateFile = async () => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        if (this.repository.projectViewModelRepository.projectIsReadonly()) {
            return;
        }
        const project = this.repository.projectViewModelRepository.project();
        if (!project) {
            return;
        }

        const folderPrefix = this.resolveCurrentFolderPath();
        const fileName = this.fileService.calculateNumberFile(
            null,
            'new.txt',
            folderPrefix || null
        );
        const blob = new Blob([''], { type: 'text/plain' });
        const formData = new FormData();
        formData.append(
            'file',
            blob,
            fileName.slice(fileName.lastIndexOf('/') + 1)
        );

        this.repository.ideViewModelRepository.setGetFilesRequestState(
            'loading'
        );
        try {
            const result = await retryWhileLocked(
                () =>
                    this.rpi.uploadFileRequest(
                        formData,
                        project.projectId,
                        fileName
                    ),
                UPLOAD_LOCK_DELAYS_MS
            );

            if (result.code === 413) {
                this.fileService.rejectTooBig({
                    name: fileName,
                    type: blob.type,
                    size: blob.size,
                });
                this.restoreFilesReadyState();
                return;
            }
            if (result.code === 400) {
                this.repository.toast(this.badRequestText(result), 'error');
                this.restoreFilesReadyState();
                return;
            }
            if (result.code === 409) {
                this.repository.toast(
                    this.repository.dictionary.filemanager.errors.tooMuchFiles,
                    'error'
                );
                this.restoreFilesReadyState();
                return;
            }
            // GH-322: о квоте уже сказало окно
            if (result.code === HTTP_QUOTA_EXCEEDED) {
                this.restoreFilesReadyState();
                return;
            }
            if (result.isUnauth) {
                this.repository.toast(
                    this.repository.dictionary.filemanager.errors
                        .sessionExpired,
                    'error'
                );
                this.ideService.resetEditor();
                this.restoreFilesReadyState();
                return;
            }
            if (result.isOk) {
                this.track(Events.EVENT_FILE_CREATED, {
                    ext: fileExtension(fileName),
                });
                await this.loaderService.loadFiles(project.projectId);
                await this.textFileEditorService.openCreatedFile(fileName);
            } else if (
                result.code !== 413 &&
                result.code !== 400 &&
                result.code !== 409 &&
                !result.isUnauth
            ) {
                this.restoreFilesReadyState();
                this.repository.toast(
                    this.uploadFailedText(result.code, fileName),
                    'error'
                );
            }
        } catch (error) {
            this.restoreFilesReadyState();
            throw error;
        }
    };

    /** Возвращает имена загруженных файлов в проекте: по ним чат агента дописывает запрос */
    onUploadFiles = async (
        files: File[],
        folderPrefix?: string | null,
        method: FileUploadMethod = 'picker',
        source?: 'agent_chat'
    ): Promise<string[]> => {
        const uploaded: string[] = [];
        if (this.editingLock.rejectEdit()) {
            return uploaded;
        }
        this.repository.settingsViewModelRepository.setIsFileDraggedToFileManager(
            false
        );
        const project = this.repository.projectViewModelRepository.project();
        if (!project) {
            return uploaded;
        }
        const prefix =
            folderPrefix !== undefined && folderPrefix !== null
                ? folderPrefix
                : this.resolveCurrentFolderPath();
        // GH-394: сначала проверки и вопросы о занятых именах, потом загрузка
        const planned = await this.planUploads(files, prefix || null);
        // пока окно спрашивало, человек ушёл в другой проект
        if (
            planned.length === 0 ||
            this.repository.projectViewModelRepository.project()?.projectId !==
                project.projectId
        ) {
            return uploaded;
        }
        this.repository.ideViewModelRepository.setGetFilesRequestState(
            'loading'
        );
        let isResultOk = false;
        const replaced: string[] = [];
        try {
            for (const { file, name, replaces } of planned) {
                const formData = new FormData();
                formData.append('file', file);

                // GH-427: проект держит сборка или сохранение: ждём, как и при вставке в сегмент
                const upload = () =>
                    retryWhileLocked(
                        () =>
                            this.rpi.uploadFileRequest(
                                formData,
                                project.projectId,
                                name
                            ),
                        UPLOAD_LOCK_DELAYS_MS
                    );
                const result = replaces
                    ? await this.textFileEditorService.holdSavesWhile(
                          project.projectId,
                          name,
                          upload
                      )
                    : await upload();
                if (result.code === 413) {
                    this.fileService.rejectTooBig(file);
                }
                if (result.code === 400) {
                    this.repository.toast(this.badRequestText(result), 'error');
                }
                if (result.code === 409) {
                    this.repository.toast(
                        this.repository.dictionary.filemanager.errors
                            .tooMuchFiles,
                        'error'
                    );
                    break;
                }
                // GH-322: о квоте сказало окно, а остальные файлы упрутся в неё же
                if (result.code === HTTP_QUOTA_EXCEEDED) {
                    break;
                }
                if (result.isUnauth) {
                    this.repository.toast(
                        this.repository.dictionary.filemanager.errors
                            .sessionExpired,
                        'error'
                    );
                    this.ideService.resetEditor();
                    break;
                }
                if (result.isOk) {
                    isResultOk = true;
                    uploaded.push(name);
                    if (replaces) {
                        replaced.push(name);
                    }
                } else if (
                    result.code !== 413 &&
                    result.code !== 400 &&
                    result.code !== 409 &&
                    !result.isUnauth
                ) {
                    this.repository.toast(
                        this.uploadFailedText(result.code, name),
                        'error'
                    );
                }
            }
            if (isResultOk) {
                this.track(Events.EVENT_FILE_UPLOADED, {
                    file_count: files.length,
                    method,
                    ...(prefix ? { folder: prefix } : {}),
                    ...(source ? { source } : {}),
                });
                await this.loaderService.loadFiles(project.projectId);
                // открытый в редакторе файл заменили: на экране должен быть новый текст
                const active =
                    this.repository.ideViewModelRepository.activeTextFile();
                if (
                    active &&
                    replaced.includes(active) &&
                    this.isOpenProject(project.projectId)
                ) {
                    await this.textFileEditorService.reloadActiveTextFileAfterAgent();
                }
                if (!source) {
                    void this.offerMainFile(
                        project.projectId,
                        planned,
                        uploaded
                    );
                }
            } else {
                this.restoreFilesReadyState();
            }
        } catch (error) {
            this.restoreFilesReadyState();
            throw error;
        }
        return uploaded;
    };

    /**
     * GH-401: загрузили целый документ, а собираются сегменты: предлагаем
     * собирать PDF из него. Несколько таких документов человек выберет сам, а
     * уже выбранную точку входа не оспариваем
     */
    private offerMainFile = async (
        projectId: string,
        planned: { file: File; name: string }[],
        uploaded: string[]
    ): Promise<void> => {
        const projects = this.repository.projectViewModelRepository;
        const isWanted = () =>
            projects.project()?.projectId === projectId &&
            projects.mode() === 'latex' &&
            this.entryPoint.mainFile() === null &&
            !this.editingLock.isLocked();
        if (!isWanted()) {
            return;
        }
        const documents: string[] = [];
        for (const { file, name } of planned) {
            if (
                uploaded.includes(name) &&
                canBeMainFile(name) &&
                hasDocumentClass(await file.text())
            ) {
                documents.push(name);
            }
        }
        if (documents.length !== 1 || !isWanted()) {
            return;
        }
        const texts = this.repository.dictionary.entry_point;
        this.entryPoint.showNotice(
            texts.upload_offer.replace('{file}', () => documents[0]),
            {
                label: texts.make_main,
                editsProject: true,
                onClick: () => {
                    // вопрос мог провисеть, пока открывали другой проект
                    if (projects.project()?.projectId === projectId) {
                        void this.projectPageService?.onEntryPointSelected(
                            documents[0],
                            'upload_offer'
                        );
                    }
                },
            }
        );
    };

    /** Ответ на вопрос о занятом имени, пока окно открыто */
    private conflictAnswer:
        ((decision: UploadConflictDecision) => void) | null = null;
    /** Вопросы двух загрузок подряд идут по очереди, а не перебивают друг друга */
    private conflictQueue: Promise<unknown> = Promise.resolve();

    /**
     * GH-394: загруженный файл с занятым именем молча становился копией
     * part(1).tex, а \input брал старый part.tex. Теперь окно спрашивает:
     * заменить, сохранить копию или не загружать. Несколько таких файлов
     * можно заменить разом. Файл, который держит непринятая правка агента, не
     * заменяется: правка осталась бы на чужом тексте
     */
    private planUploads = async (
        files: File[],
        prefix: string | null
    ): Promise<{ file: File; name: string; replaces: boolean }[]> => {
        const checked: { file: File; target: string; normalized: string }[] =
            [];
        for (const file of files) {
            const normalized = normalizeFileTreeNodeName(file.name);
            if (!normalized) {
                this.repository.toast(
                    this.repository.dictionary.filemanager.errors.bad_name,
                    'error'
                );
                continue;
            }
            if (
                !(await this.fileService.checkFile(
                    file,
                    this.repository.dictionary
                ))
            ) {
                continue;
            }
            const target = this.fileService.joinWithFolderPrefix(
                prefix,
                normalized
            );
            // уже лежащий в проекте program.json остаётся обычным файлом, но
            // заменить его или добавить копию значит завести новый
            if (this.refuseReservedName(target)) {
                continue;
            }
            checked.push({ file, normalized, target });
        }
        let remaining = checked.filter(({ target }) =>
            this.fileService.existingFile(target)
        ).length;
        let replaceAll = false;
        const planned: { file: File; name: string; replaces: boolean }[] = [];
        for (const { file, target, normalized } of checked) {
            const existing = this.fileService.existingFile(target);
            const copyName = () =>
                this.fileService.calculateNumberFile(null, normalized, prefix);
            if (!existing) {
                // имя свободно, но его может держать правка агента: тогда копия, как раньше
                planned.push({ file, name: copyName(), replaces: false });
                continue;
            }
            const held = this.fileService.heldByAgent(existing);
            const decision =
                replaceAll && !held
                    ? 'replace'
                    : await this.askUploadConflict({
                          fileName: existing,
                          copyName: copyName(),
                          heldByAgent: held,
                          remaining,
                      });
            remaining -= 1;
            this.track(Events.EVENT_FILE_UPLOAD_CONFLICT, {
                decision,
                held_by_agent: held,
                ext: fileExtension(existing),
            });
            if (decision === 'replace_all') {
                replaceAll = true;
            }
            if (
                (decision === 'replace' || decision === 'replace_all') &&
                !held
            ) {
                planned.push({ file, name: existing, replaces: true });
            } else if (decision === 'copy') {
                planned.push({ file, name: copyName(), replaces: false });
            }
        }
        return planned;
    };

    private askUploadConflict = (
        conflict: Omit<UploadConflict, 'projectId'>
    ): Promise<UploadConflictDecision> => {
        const projectId =
            this.repository.projectViewModelRepository.project()?.projectId;
        const asked = this.conflictQueue.then(
            () =>
                new Promise<UploadConflictDecision>((resolve) => {
                    // пока ждали очереди, открыли другой проект: этот файл туда не грузим
                    if (
                        this.repository.projectViewModelRepository.project()
                            ?.projectId !== projectId
                    ) {
                        resolve('cancel');
                        return;
                    }
                    this.conflictAnswer = (decision) => {
                        this.conflictAnswer = null;
                        this.repository.settingsViewModelRepository.setUploadConflict(
                            null
                        );
                        resolve(decision);
                    };
                    this.repository.settingsViewModelRepository.setUploadConflict(
                        { ...conflict, projectId: projectId ?? '' }
                    );
                })
        );
        this.conflictQueue = asked;
        return asked;
    };

    /** GH-394: человек ответил в окне; закрытие окна считается отменой */
    onUploadConflictAnswered = (decision: UploadConflictDecision): void => {
        this.conflictAnswer?.(decision);
    };

    onSvarCreateFile = async (ev: {
        file: { name: string; type?: string; file?: File };
        parent: string;
        newId?: string;
    }) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        if (ev.file.type === 'folder') {
            const folderPath = ev.newId
                ? svarIdToPath(ev.newId)
                : joinFolderPath(svarIdToPath(ev.parent), ev.file.name);
            this.onEphemeralFolderCreated(folderPath);
            return;
        }
        if (ev.file.file) {
            const folderPrefix = svarIdToPath(ev.parent);
            await this.onUploadFiles([ev.file.file], folderPrefix, 'picker');
        }
    };

    onSvarDeleteFiles = async (ids: string[]) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        for (const id of ids) {
            await this.onDeleteFile(svarIdToPath(id));
        }
    };

    onSvarRenameFile = async (id: string, name: string) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        const oldPath = svarIdToPath(id);
        const parentPath = oldPath.includes('/')
            ? oldPath.slice(0, oldPath.lastIndexOf('/'))
            : '';
        const newPath = parentPath ? `${parentPath}/${name}` : name;
        await this.onFileNameChanged(oldPath, newPath);
    };

    /** TODO(3) move file → folder. Вариант A (без folder API, текущий): цикл renameFileRequest. */
    onSvarMoveFiles = async (ids: string[], targetId: string) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        const targetPrefix = svarIdToPath(targetId);
        for (const id of ids) {
            const oldPath = svarIdToPath(id);
            const fileName = oldPath.slice(oldPath.lastIndexOf('/') + 1);
            const newPath = targetPrefix
                ? `${targetPrefix}/${fileName}`
                : fileName;
            if (oldPath !== newPath) {
                await this.renameFilePath(oldPath, newPath);
            }
        }
        this.track(Events.EVENT_FILES_MOVED, { count: ids.length });
    };

    // TODO(3) onMoveFile(oldPath, targetFolder):
    // A) делегировать в onSvarMoveFiles (renameFileRequest на каждый файл).
    // B) rpi.moveFileRequest(oldPath, targetFolder, projectId) — один запрос, затем loadFiles.

    private folderHasFiles = (folderPath: string): boolean => {
        return this.repository.projectViewModelRepository
            .files()
            .some(
                (file) =>
                    file.fileName === folderPath ||
                    file.fileName.startsWith(`${folderPath}/`)
            );
    };

    private pruneEphemeralFolders = (folderPath: string) => {
        const folders =
            this.repository.settingsViewModelRepository.ephemeralFolders();
        const filtered = folders.filter(
            (folder) =>
                folder !== folderPath && !folder.startsWith(`${folderPath}/`)
        );
        this.repository.settingsViewModelRepository.setEphemeralFolders(
            filtered
        );
    };

    private remapCurrentFolderAfterDelete = (folderPath: string) => {
        const current =
            this.repository.settingsViewModelRepository.currentFolderPath();
        if (current === folderPath || current.startsWith(`${folderPath}/`)) {
            this.repository.settingsViewModelRepository.setCurrentFolderPath(
                ''
            );
        }
    };

    private remapCurrentFolderAfterRename = (
        oldPath: string,
        newPath: string
    ) => {
        const current =
            this.repository.settingsViewModelRepository.currentFolderPath();
        if (current === oldPath) {
            this.repository.settingsViewModelRepository.setCurrentFolderPath(
                newPath
            );
        } else if (current.startsWith(`${oldPath}/`)) {
            this.repository.settingsViewModelRepository.setCurrentFolderPath(
                `${newPath}${current.slice(oldPath.length)}`
            );
        }

        const folders =
            this.repository.settingsViewModelRepository.ephemeralFolders();
        const remapped = folders.map((folder) => {
            if (folder === oldPath) {
                return newPath;
            }
            if (folder.startsWith(`${oldPath}/`)) {
                return `${newPath}${folder.slice(oldPath.length)}`;
            }
            return folder;
        });
        this.repository.settingsViewModelRepository.setEphemeralFolders(
            remapped
        );
    };

    onRenameFolder = async (oldPath: string, newPath: string) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        if (!oldPath || oldPath === newPath) {
            return;
        }
        const oldParentPath = oldPath.includes('/')
            ? oldPath.slice(0, oldPath.lastIndexOf('/'))
            : '';
        const newParentPath = newPath.includes('/')
            ? newPath.slice(0, newPath.lastIndexOf('/'))
            : '';
        const newName = newPath.includes('/')
            ? newPath.slice(newPath.lastIndexOf('/') + 1)
            : newPath;
        const normalizedName = normalizeFileTreeNodeName(newName);
        if (!normalizedName || oldParentPath !== newParentPath) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.bad_name,
                'error'
            );
            return;
        }
        const normalizedNewPath = oldParentPath
            ? `${oldParentPath}/${normalizedName}`
            : normalizedName;
        if (oldPath === normalizedNewPath) {
            return;
        }

        if (!this.folderHasFiles(oldPath)) {
            this.remapCurrentFolderAfterRename(oldPath, normalizedNewPath);
            this.track(Events.EVENT_FOLDER_RENAMED);
            return;
        }

        const project = this.repository.projectViewModelRepository.project();
        if (!project) {
            return;
        }

        this.repository.ideViewModelRepository.setGetFilesRequestState(
            'loading'
        );
        const result = await this.rpi.renameFolderRequest(
            oldPath,
            normalizedNewPath,
            project.projectId
        );
        if (result.isUnauth) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.sessionExpired,
                'error'
            );
            this.ideService.resetEditor();
            this.restoreFilesReadyState();
            return;
        }
        if (result.isOk) {
            this.track(Events.EVENT_FOLDER_RENAMED);
            if (!this.isOpenProject(project.projectId)) {
                return;
            }
            this.saveRenamedReferences({
                from: oldPath,
                to: normalizedNewPath,
                kind: 'folder',
            });
            this.remapCurrentFolderAfterRename(oldPath, normalizedNewPath);
            await this.textFileEditorService.onOpenFilePathChanged(
                oldPath,
                normalizedNewPath
            );
            await this.refreshAfterRename(project.projectId);
        } else if (result.code === 400) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.bad_name,
                'error'
            );
            this.restoreFilesReadyState();
        } else if (result.code === 423) {
            // Папку держит другая операция, например сохранение программы.
            // Ответ штатный: сообщаем и даём повторить, в мониторинг не шлём
            this.restoreFilesReadyState();
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.folder_locked,
                'error'
            );
        } else {
            this.restoreFilesReadyState();
            this.repository.toast(
                this.repository.dictionary.filemanager.errors
                    .rename_folder_failed,
                'error'
            );
        }
    };

    onDeleteFolder = async (folderPath: string) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        if (!folderPath) {
            return;
        }

        if (!this.folderHasFiles(folderPath)) {
            this.pruneEphemeralFolders(folderPath);
            this.remapCurrentFolderAfterDelete(folderPath);
            this.track(Events.EVENT_FOLDER_DELETED, { count: 1 });
            return;
        }

        const project = this.repository.projectViewModelRepository.project();
        if (!project) {
            return;
        }
        const mainFile = this.entryPoint.mainFile();
        if (
            this.refuseForMainFile(
                'delete',
                mainFile !== null && isInsideFolder(mainFile, folderPath)
            )
        ) {
            return;
        }

        this.repository.ideViewModelRepository.setGetFilesRequestState(
            'loading'
        );
        const result = await this.textFileEditorService.holdSavesWhile(
            project.projectId,
            folderPath,
            () => this.rpi.deleteFolderRequest(folderPath, project.projectId)
        );
        if (
            this.repository.projectViewModelRepository.project()?.projectId !==
            project.projectId
        ) {
            return;
        }
        if (result.isUnauth) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.sessionExpired,
                'error'
            );
            this.ideService.resetEditor();
            this.restoreFilesReadyState();
            return;
        }
        if (result.isOk) {
            this.track(Events.EVENT_FOLDER_DELETED, { count: 1 });
            for (const fileName of [
                this.repository.ideViewModelRepository.activeTextFile(),
                this.repository.ideViewModelRepository.activeImageFile(),
            ]) {
                if (fileName?.startsWith(`${folderPath}/`)) {
                    this.textFileEditorService.onOpenFileDeleted(fileName);
                }
            }
            this.pruneEphemeralFolders(folderPath);
            this.remapCurrentFolderAfterDelete(folderPath);
            await this.refreshAfterDelete(project.projectId);
        } else {
            this.restoreFilesReadyState();
            if (result.code === HTTP_CONFLICT) {
                await this.explainMainFileConflict('delete');
            }
        }
    };

    /**
     * Ссылки на переименованный файл или папку правятся прямо в программе.
     * GH-295: сохранение отправляет только изменённую программу, поэтому
     * правка отмечается и уходит сразу, а не со следующей правкой человека
     */
    private saveRenamedReferences = (renamed: RenamedPath) => {
        const files = this.repository.projectViewModelRepository.files();
        const context = {
            projectId:
                this.repository.projectViewModelRepository.project()?.projectId,
            otherFilePaths: files.map((file) => file.fileName),
        };
        if (
            !this.programService.replaceInSegments((text) =>
                replaceFileReferences(text, renamed, context)
            )
        ) {
            return;
        }
        this.repository.ideViewModelRepository.markProgramChanged();
        this.ideService.onProgramUpdated();
        void this.loaderService.segmentEditorSaveProgram();
    };

    private restoreFilesReadyState = () => {
        this.loaderService.restoreFilesState();
    };

    private isOpenProject = (projectId: string): boolean =>
        this.repository.projectViewModelRepository.project()?.projectId ===
        projectId;

    /** Пока файл удалялся, могли открыть другой проект, а файл с таким именем есть и в нём */
    private closeDeleted = (fileName: string, projectId: string): void => {
        if (this.isOpenProject(projectId)) {
            this.textFileEditorService.onOpenFileDeleted(fileName);
        }
    };

    /** 423: проект держит сохранение программы или прогон агента */
    private deleteFile = (fileName: string, projectId: string) =>
        this.textFileEditorService.holdSavesWhile(projectId, fileName, () =>
            retryWhileLocked(() =>
                this.rpi.deleteFileRequest(fileName, projectId)
            )
        );

    onDeleteFile = async (fileName: string) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        const project = this.repository.projectViewModelRepository.project();
        if (!project) {
            return;
        }
        if (
            this.refuseForMainFile(
                'delete',
                this.entryPoint.isMainFile(fileName)
            )
        ) {
            return;
        }
        this.repository.ideViewModelRepository.setGetFilesRequestState(
            'loading'
        );
        const result = await this.deleteFile(fileName, project.projectId);
        if (result.isUnauth) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.sessionExpired,
                'error'
            );
            this.ideService.resetEditor();
            this.restoreFilesReadyState();
        }
        // 404: файла уже нет, например его удалили в другой вкладке
        if (result.isOk || result.code === 404) {
            if (result.isOk) {
                this.track(Events.EVENT_FILE_DELETED, {
                    count: 1,
                    ext: fileExtension(fileName),
                });
            }
            // сразу: таймер автосохранения загрузил бы удалённый файл обратно
            this.closeDeleted(fileName, project.projectId);
            await this.refreshAfterDelete(project.projectId);
        } else if (result.code === HTTP_CONFLICT) {
            this.restoreFilesReadyState();
            await this.explainMainFileConflict('delete');
        } else if (!result.isUnauth) {
            // раньше отказ проходил молча: файл оставался, а человек не знал почему
            this.restoreFilesReadyState();
            this.repository.toast(
                result.code === HTTP_LOCKED
                    ? this.repository.dictionary.projects.errors.project_busy
                    : this.repository.dictionary.filemanager.errors
                          .delete_file_failed,
                'error'
            );
        }
    };

    onConfirmDeleteFiles = async () => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        const asked =
            this.repository.settingsViewModelRepository.filesToDelete() ?? [];
        // GH-401: главный файл остаётся, остальные удаляем
        const files = asked.filter(
            (file) => !this.entryPoint.isMainFile(file.fileName)
        );
        this.refuseForMainFile('delete', files.length < asked.length);
        if (!files.length) {
            this.repository.settingsViewModelRepository.setFilesToDelete([]);
            return;
        }
        const project = this.repository.projectViewModelRepository.project();
        if (!project) {
            this.repository.settingsViewModelRepository.setFilesToDelete([]);
            return;
        }
        this.repository.ideViewModelRepository.setGetFilesRequestState(
            'loading'
        );
        let deleted = 0;
        let failed = false;
        let conflict = false;
        for (const file of files) {
            const result = await this.deleteFile(
                file.fileName,
                project.projectId
            );
            if (result.code === HTTP_LOCKED) {
                // часть файлов могла уже удалиться: список берём с сервера
                this.repository.toast(
                    this.repository.dictionary.projects.errors.project_busy,
                    'error'
                );
                break;
            }
            if (result.isUnauth) {
                this.repository.toast(
                    this.repository.dictionary.filemanager.errors
                        .sessionExpired,
                    'error'
                );
                this.ideService.resetEditor();
                this.repository.settingsViewModelRepository.setFilesToDelete(
                    []
                );
                this.restoreFilesReadyState();
                return;
            }
            if (result.code === 404) {
                this.repository.toast(
                    this.repository.dictionary.filemanager.errors.notFound,
                    'error'
                );
                this.repository.settingsViewModelRepository.setFilesToDelete(
                    []
                );
                this.restoreFilesReadyState();
                return;
            }
            if (result.isOk) {
                deleted++;
                this.closeDeleted(file.fileName, project.projectId);
            } else if (result.code === HTTP_CONFLICT) {
                conflict = true;
            } else {
                failed = true;
            }
        }
        // раньше отказ сервера проходил молча, а в аналитику шли все файлы
        if (failed) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors
                    .delete_file_failed,
                'error'
            );
        }
        if (conflict) {
            await this.explainMainFileConflict('delete');
        }
        if (deleted) {
            this.track(Events.EVENT_FILE_DELETED, { count: deleted });
        }
        await this.refreshAfterDelete(project.projectId);
        this.repository.settingsViewModelRepository.setFilesToDelete([]);
    };

    onCancelDeleteFiles = () => {
        this.repository.settingsViewModelRepository.setFilesToDelete([]);
    };

    /**
     * GH-401: вместе с файлом сервер переименовал его в точке входа и в
     * непринятых правках агента. Порядок важен: по точке входа сверяется правка
     * параметров проекта
     */
    private refreshAfterRename = async (projectId: string): Promise<void> => {
        await this.entryPoint.refresh();
        await this.loaderService.loadFiles(projectId);
        await this.hunkService?.loadHunks();
    };

    /**
     * GH-401: в Markdown-проекте вместе с файлом сбрасывается точка входа. На
     * месте удалённого открытого файла основной экран: главный файл ждёт список
     */
    private refreshAfterDelete = async (projectId: string): Promise<void> => {
        await this.entryPoint.refresh();
        await this.loaderService.loadFiles(projectId);
    };

    private renameFilePath = async (oldName: string, newName: string) => {
        const project = this.repository.projectViewModelRepository.project();
        if (!project || oldName === newName) {
            return;
        }
        // сам program.json, если он уже есть, переименовать можно, а получить нельзя
        if (this.refuseReservedName(newName)) {
            return;
        }
        if (
            this.refuseForMainFile(
                'rename',
                this.entryPoint.isMainFile(oldName) && !canBeMainFile(newName)
            )
        ) {
            return;
        }
        // GH-188: имя файла, удалённого агентом, человек занял сам, и удаление этим решено
        if (
            this.hunkService &&
            !(await this.hunkService.acceptDeletionOfFileName(newName))
        ) {
            return;
        }
        this.repository.ideViewModelRepository.setGetFilesRequestState(
            'loading'
        );
        const result = await this.rpi.renameFileRequest(
            oldName,
            newName,
            project.projectId
        );
        if (result.isUnauth) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.sessionExpired,
                'error'
            );
            this.ideService.resetEditor();
            this.restoreFilesReadyState();
        }
        if (result.isOk) {
            this.track(Events.EVENT_FILE_RENAMED, {
                ext: fileExtension(newName),
            });
            // пока сервер отвечал, открыли другой проект: в нём файл с прежним
            // именем свой, и ссылки на него тоже
            if (!this.isOpenProject(project.projectId)) {
                return;
            }
            this.saveRenamedReferences({
                from: oldName,
                to: newName,
                kind: 'file',
            });
            await this.textFileEditorService.onOpenFilePathChanged(
                oldName,
                newName
            );
            await this.refreshAfterRename(project.projectId);
        } else if (result.code === HTTP_CONFLICT) {
            this.restoreFilesReadyState();
            await this.explainMainFileConflict('rename');
        } else if (result.code === 400) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.bad_name,
                'error'
            );
            this.restoreFilesReadyState();
        } else if (result.code === 417) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.fileAlreadyExists,
                'error'
            );
            this.restoreFilesReadyState();
        } else if (!result.isUnauth) {
            this.restoreFilesReadyState();
            this.repository.toast(
                this.repository.dictionary.filemanager.errors
                    .rename_file_failed,
                'error'
            );
        }
    };

    onFileNameChanged = async (oldName: string, newName: string) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        this.repository.settingsViewModelRepository.setEditModeForFilename(
            false
        );
        const oldParentPath = oldName.includes('/')
            ? oldName.slice(0, oldName.lastIndexOf('/'))
            : '';
        const newParentPath = newName.includes('/')
            ? newName.slice(0, newName.lastIndexOf('/'))
            : '';
        const newFileName = newName.includes('/')
            ? newName.slice(newName.lastIndexOf('/') + 1)
            : newName;
        const normalizedName = normalizeFileTreeNodeName(newFileName);
        if (!normalizedName || oldParentPath !== newParentPath) {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.bad_name,
                'error'
            );
            return;
        }

        // GH-376: имя ввели без расширения, и картинка переставала открываться
        const fileName = withKeptExtension(
            oldName.slice(oldName.lastIndexOf('/') + 1),
            normalizedName
        );
        await this.renameFilePath(
            oldName,
            oldParentPath ? `${oldParentPath}/${fileName}` : fileName
        );
    };

    onFileRenameButtonClicked = () => {
        this.repository.settingsViewModelRepository.setEditModeForFilename(
            true
        );
    };

    private resolveCurrentFolderPath = (): string => {
        const current =
            this.repository.settingsViewModelRepository.currentFolderPath();
        if (!current) {
            return '';
        }
        const ephemeralFolders =
            this.repository.settingsViewModelRepository.ephemeralFolders();
        const folderExists =
            ephemeralFolders.includes(current) ||
            this.repository.projectViewModelRepository
                .files()
                .some(
                    (file) =>
                        file.fileName === current ||
                        file.fileName.startsWith(`${current}/`)
                );
        if (!folderExists) {
            this.repository.settingsViewModelRepository.setCurrentFolderPath(
                ''
            );
            return '';
        }
        return current;
    };
}
