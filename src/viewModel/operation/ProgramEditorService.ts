import { ViewModelRepository } from '../repository';
import {
    Events,
    ObserverService,
} from '../../model/service/ObserverService.ts';
import { HTTP_QUOTA_EXCEEDED, Rpi } from '../../model/rpi';
import { ProgramService } from '../../model/service/ProgramService.ts';
import { LoaderService } from '../domain/LoaderService.ts';
import { IdeService } from '../domain/IdeService.ts';
import { FileService } from '../domain/FileService.ts';
import { EditorSelection } from '@codemirror/state';
import type { Annotation } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { ExternalChange } from '@uiw/react-codemirror';
import {
    CompileErrorResult,
    LatexCompiler,
    PdfWarningPlace,
    ProgramRoundStrategy,
    Segment,
    SegmentType,
    segmentAcceptsFiles,
} from '../../model/domain.ts';
import { UndoRedoCursorHint } from '../../model/service/ProgramService.ts';
import { getIdeSegmentEditorView } from '../../view/pages/project/editor/ide/segments/ideSegmentEditorView';
import { EditorNavigationTarget } from '../repository';
import { TextFileEditorService } from './TextFileEditorService.ts';
import { EditingLockService } from '../domain/EditingLockService.ts';
import {
    projectFilePathsMatch,
    resolveProjectFileName,
} from '../utils/projectFilePath.ts';
import { resolveSegmentId } from '../utils/segmentId.ts';
import {
    HTTP_LOCKED,
    retryWhileLocked,
    UPLOAD_LOCK_DELAYS_MS,
} from '../utils/retryWhileLocked.ts';
import { isBrokenUpload } from '../utils/uploadErrors.ts';
import { segmentCreateEvent, trackEvent } from '../utils/observerContext.ts';
import { createRateLimiter } from '../utils/rateLimit.ts';
import { texIncludeLine } from '../utils/texEntryPoint.ts';
import {
    bodyStartIfInPreamble,
    insertOnOwnLine,
    insertSegmentFile,
    segmentAcceptedFileKinds,
    segmentFileKind,
    type SegmentFileKind,
    type SegmentSelection,
} from '../utils/segmentFileInsertion.ts';
import { replaceFileReferences } from '../utils/fileReferences.ts';
import {
    addArraybackslash,
    addBibliographyStyle,
    addFragile,
    braceScripts,
    escapeCodeEscapes,
    replaceCodeQuotes,
    replaceEmptyChecks,
    dollarsToEnsuremath,
    escapeTextAmpersands,
    fboxToBoxed,
    hasCyrillic,
    inputToIncludegraphics,
    needsAmsmath,
    needsGraphicx,
    removeDvips,
    removeOuterMath,
    replaceNumero,
    useUtf8Inputenc,
    wrapTextScripts,
    addDocumentclass,
    closeDisplayMath,
    cutPreamble,
    moveTagsOut,
    removeBlankLinesInSetup,
    removeLineBreaks,
    takeHeaderText,
    addMacroArguments,
    addTikzLibrary,
    escapePercentComments,
    needsArrayPackage,
    replaceCommandTypos,
    replaceStraightQuotes,
    tikzLibraryLine,
    useExtClass,
    asbukCounterDefined,
    asbukCounterLines,
    BABEL_LINE,
    closeUnclosedEnvironment,
    needsBabel,
    removePolyglossia,
    escapeBracketsAfterBreak,
    insertBeforeBeginDocument,
    fontLines,
    latexCode,
    LatexHint,
    latexHintDetails,
    LISTINGS_CYRILLIC_LINE,
    missingCyrillicEncodingLines,
    needsListingsCyrillic,
    providesTextCommand,
    removeAmssymb,
    renameEnvironment,
    renewCommands,
    replaceFontCommands,
    replaceListingCharacters,
    replaceCyrillicLabels,
    replaceNonBreakingSpaces,
    replaceUnicodeCharacters,
    separatePrimesFromSuperscript,
    TIKZ_PACKAGE_LINE,
    wrapCyrillicIndexes,
    wrapMacrosInEnsuremath,
    addTableToXcolor,
    escapeTextUnderscores,
    removeBlankLinesInMath,
    XCOLOR_TABLE_LINE,
    COLORTBL_LINE,
    xcolorLoadedIndirectly,
    parenthesesToBraces,
    removeBabelLuatexOptions,
} from '../utils/latexHints.ts';

/** Вставок в сегмент в аналитике не больше трёх в минуту: зажатый Ctrl+V залил бы ленту событий */
const SEGMENT_PASTE_EVENTS_PER_MINUTE = 3;

/** Место в тексте после того, как его дописали: сдвигается вместе с тем, что стояло рядом */
const movedPosition = (before: string, after: string, at: number): number => {
    if (before.slice(0, at) === after.slice(0, at)) {
        return at;
    }
    const tail = before.slice(at);
    return after.endsWith(tail) ? after.length - tail.length : at;
};

export const REBUILD_TOAST_ID = 'rebuild-for-synctex';

/** Чем кончилась попытка показать в PDF последнюю правку агента */
export type AgentPdfScrollResult =
    | { outcome: 'scrolled' }
    | { outcome: 'skipped' }
    | { outcome: 'failed'; code: number };

const LATEX_DOCUMENT_END = '\\end{document}';

/** Сегмент в конец добавил сам человек кнопкой или сочетанием: он ждёт курсор в новом сегменте */
const SEGMENT_ADDED_BY_PERSON = ['add_block', 'hotkey'];

export class ProgramEditorService {
    repository: ViewModelRepository;
    rpi: Rpi;
    programService: ProgramService;
    loaderService: LoaderService;
    ideService: IdeService;
    observerService: ObserverService;
    fileService: FileService;
    textFileEditorService: TextFileEditorService;
    editingLock: EditingLockService;
    private hunkService: import('./HunkService.ts').HunkService | null = null;
    private projectPageService:
        import('./ProjectPageService.ts').ProjectPageService | null = null;

    constructor(
        repository: ViewModelRepository,
        rpi: Rpi,
        programService: ProgramService,
        loaderService: LoaderService,
        ideService: IdeService,
        observerService: ObserverService,
        fileService: FileService,
        textFileEditorService: TextFileEditorService,
        editingLock: EditingLockService
    ) {
        this.rpi = rpi;
        this.programService = programService;
        this.loaderService = loaderService;
        this.ideService = ideService;
        this.repository = repository;
        this.observerService = observerService;
        this.fileService = fileService;
        this.textFileEditorService = textFileEditorService;
        this.editingLock = editingLock;
    }

    setHunkService = (hunkService: import('./HunkService.ts').HunkService) => {
        this.hunkService = hunkService;
    };

    setProjectPageService = (
        service: import('./ProjectPageService.ts').ProjectPageService
    ) => {
        this.projectPageService = service;
    };

    private allowPasteEvent = createRateLimiter(
        SEGMENT_PASTE_EVENTS_PER_MINUTE,
        60_000
    );

    private track(event: string, properties?: Record<string, unknown>) {
        trackEvent(this.observerService, this.repository, event, properties);
    }

    private trackSegmentAdded(
        type: SegmentType,
        source: string,
        event: string = segmentCreateEvent(type)
    ) {
        this.track(event, {
            segment_type: type,
            source,
        });
    }

    onAddedFilesToSegmentEditor = async (
        items: DataTransferItemList,
        segmentIndex: number,
        cursorPosition: number,
        /** GH-378: выделение в момент вставки. Его заменяет файл, но не в преамбуле */
        selection?: SegmentSelection
    ) => {
        const fileCount = Array.from(items).filter(
            (item) => item.kind === 'file'
        ).length;
        // Ctrl+V и вставка из меню приходят сюда одинаково, в том числе под замком агента
        if (this.allowPasteEvent()) {
            this.track(Events.EVENT_SEGMENT_PASTED, {
                segment_type:
                    this.programService.getCurrentProgram()?.segments[
                        segmentIndex
                    ]?.type,
                file_count: fileCount,
                has_text: Array.from(items).some(
                    (item) => item.kind === 'string'
                ),
            });
        }
        if (this.editingLock.rejectEdit()) {
            return;
        }
        if (fileCount > 0) {
            this.track(Events.EVENT_FILES_DROPPED_INTO_SEGMENT, {
                file_count: fileCount,
            });
        }
        // GH-213: в исходник формулы и схемы файл не вставить. Раньше он всё равно
        // уходил на сервер, и менеджер файлов оставался в загрузке навсегда
        const pastedInto =
            this.programService.getCurrentProgram()?.segments[segmentIndex]
                ?.type;
        if (fileCount > 0 && pastedInto && !segmentAcceptsFiles(pastedInto)) {
            const segmentNames = this.repository.dictionary.short_segment;
            this.repository.toast(
                this.repository.dictionary.segment.errors.paste_file_not_supported.replace(
                    '${replace1}',
                    segmentNames[pastedInto as keyof typeof segmentNames]
                ),
                'info'
            );
            return;
        }
        const acceptedKinds = segmentAcceptedFileKinds(
            pastedInto,
            this.repository.projectViewModelRepository.mode()
        );
        // GH-378: выделенный текст заменяет первый вставленный файл, если за время
        // загрузки текст не поменялся. Иначе смещения выделения уже врут
        const selectedText =
            selection && selection.from < selection.to
                ? this.programService
                      .getCurrentProgram()
                      ?.segments[segmentIndex]?.text.slice(
                          selection.from,
                          selection.to
                      )
                : undefined;
        let replaceSelection = selectedText !== undefined;
        const textAtPaste =
            this.programService.getCurrentProgram()?.segments[segmentIndex]
                ?.text ?? '';
        const placeFrom =
            selectedText !== undefined && selection
                ? selection.from
                : cursorPosition;
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        const thisCopy = this;
        let itemIndex = 0;
        // GH-209: проверка формата ждёт чтения файла, а после первого await вставка уже недоступна
        const entries = Array.from(items, (item) => ({
            kind: item.kind,
            file: item.kind === 'file' ? item.getAsFile() : null,
        }));
        for (const item of entries) {
            if (item.kind === 'file') {
                const project =
                    this.repository.projectViewModelRepository.project();
                if (
                    !project ||
                    this.repository.projectViewModelRepository.projectIsReadonly()
                ) {
                    // GH-328: класс вуза гость тоже бросает в сегмент, а текст был про картинки
                    const errors = this.repository.dictionary.segment.errors;
                    this.repository.toast(
                        item.file?.type.startsWith('image/')
                            ? errors.non_authorized_paste_image
                            : errors.non_authorized_paste_file,
                        'error'
                    );
                    return;
                }
                const file = item.file;
                if (!file) {
                    return;
                }
                const kind = segmentFileKind(file.name, file.type);
                if (!kind || !acceptedKinds.includes(kind)) {
                    this.rejectFileForSegment(file, kind, pastedInto);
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
                const finalItemIndex = itemIndex;
                const reader = new FileReader();
                reader.onload = async function () {
                    const fileToUpload = file;
                    // GH-328: класс и пакет LaTeX ищет по имени, оно остаётся своим,
                    // а новая версия того же класса заменяет прежнюю
                    const name =
                        kind === 'project_file'
                            ? file.name
                            : thisCopy.fileService.calculateNumberFile(
                                  segmentIndex + 1 + finalItemIndex,
                                  file.name
                              );
                    const formData = new FormData();
                    const filename = name ?? 'Файлнейм';
                    formData.append('file', fileToUpload);

                    if (!project.projectId) {
                        return;
                    }

                    thisCopy.repository.settingsViewModelRepository.setShowFileManager(
                        true
                    );
                    // загрузку показывает менеджер файлов. GH-351: редактор на это
                    // время не подменяется спиннером, иначе сегменты пересоздаются и
                    // список прыгает к началу и обратно
                    thisCopy.repository.ideViewModelRepository.setGetFilesRequestState(
                        'loading'
                    );
                    // GH-422: проект держит сборка или агент. Раньше картинка
                    // терялась молча, теперь ждём, пока он освободится
                    const res = await retryWhileLocked(
                        () =>
                            thisCopy.rpi.uploadFileRequest(
                                formData,
                                project.projectId,
                                name
                            ),
                        UPLOAD_LOCK_DELAYS_MS
                    );
                    // пока ждали, открыли другой проект: вставлять уже некуда
                    if (
                        thisCopy.repository.projectViewModelRepository.project()
                            ?.projectId !== project.projectId
                    ) {
                        return;
                    }

                    if (res.isOk && kind === 'project_file') {
                        await thisCopy.loaderService.loadFiles(
                            project.projectId
                        );
                        thisCopy.track(Events.EVENT_SEGMENT_FILE_INSERTED, {
                            kind,
                            segment_type: pastedInto,
                            placement: 'project_file',
                        });
                        thisCopy.repository.toast(
                            thisCopy.repository.dictionary.segment.errors.file_uploaded_to_project.replace(
                                '{file}',
                                name
                            ),
                            'info'
                        );
                    } else if (res.isOk) {
                        await thisCopy.loaderService.loadFiles(
                            project.projectId
                        );
                        const segments =
                            thisCopy.programService.getCurrentProgram()
                                ?.segments ?? [];
                        // GH-319: картинка в преамбуле роняет сборку, её место после \begin{document}.
                        // GH-378: выделение в преамбуле при этом остаётся: стирать его
                        // значит ломать преамбулу
                        const bodyStart =
                            kind === 'image' && pastedInto === 'latex'
                                ? bodyStartIfInPreamble(
                                      segments,
                                      segmentIndex,
                                      placeFrom
                                  )
                                : null;
                        const targetIndex =
                            bodyStart?.segmentIndex ?? segmentIndex;
                        let targetText = segments[targetIndex]?.text ?? '';
                        // пока файл загружался, сегмент могли дописать
                        let at =
                            bodyStart?.cursor ??
                            movedPosition(
                                textAtPaste,
                                targetText,
                                cursorPosition
                            );
                        if (replaceSelection && !bodyStart && selection) {
                            replaceSelection = false;
                            if (
                                targetText.slice(
                                    selection.from,
                                    selection.to
                                ) === selectedText
                            ) {
                                targetText =
                                    targetText.slice(0, selection.from) +
                                    targetText.slice(selection.to);
                                at = selection.from;
                            }
                        }
                        const inserted = insertSegmentFile(
                            kind,
                            pastedInto,
                            targetText,
                            at,
                            // по спеке тело ответа это адрес строкой, а не UploadFileResponse
                            String(res.body),
                            filename
                        );
                        await thisCopy.onSegmentTextEdited(
                            targetIndex,
                            inserted.text,
                            inserted.cursor
                        );
                        thisCopy.track(Events.EVENT_SEGMENT_FILE_INSERTED, {
                            kind,
                            segment_type: pastedInto,
                            placement: bodyStart
                                ? 'after_begin_document'
                                : inserted.placement,
                            ...(bodyStart &&
                            bodyStart.segmentIndex !== segmentIndex
                                ? { other_segment: true }
                                : {}),
                        });
                        if (bodyStart) {
                            thisCopy.repository.toast(
                                thisCopy.repository.dictionary.segment.errors
                                    .image_moved_out_of_preamble,
                                'info'
                            );
                        }
                    } else if (res.code === 413) {
                        thisCopy.repository.ideViewModelRepository.setGetFilesRequestState(
                            'ok'
                        );
                        thisCopy.fileService.rejectTooBig(file);
                    } else if (res.code === HTTP_LOCKED) {
                        thisCopy.repository.ideViewModelRepository.setGetFilesRequestState(
                            'ok'
                        );
                        // GH-427: что именно не удалось и что делать
                        thisCopy.repository.toast(
                            thisCopy.repository.dictionary.segment.errors.project_busy.replace(
                                '{file}',
                                () => file.name
                            ),
                            'error'
                        );
                    } else if (res.code === HTTP_QUOTA_EXCEEDED) {
                        // GH-322: о квоте уже сказало окно
                        thisCopy.repository.ideViewModelRepository.setGetFilesRequestState(
                            'ok'
                        );
                    } else if (res.code === 409) {
                        thisCopy.repository.ideViewModelRepository.setGetFilesRequestState(
                            'ok'
                        );
                        thisCopy.repository.toast(
                            thisCopy.repository.dictionary.filemanager.errors
                                .tooMuchFiles,
                            'error'
                        );
                    } else if (res.code === 400) {
                        thisCopy.repository.ideViewModelRepository.setGetFilesRequestState(
                            'ok'
                        );
                        thisCopy.repository.toast(
                            isBrokenUpload(res)
                                ? thisCopy.repository.dictionary.filemanager
                                      .errors.upload_failed
                                : thisCopy.repository.dictionary.filemanager
                                      .errors.bad_name,
                            'error'
                        );
                    } else if (res.isUnauth) {
                        thisCopy.repository.toast(
                            thisCopy.repository.dictionary.filemanager.errors
                                .sessionExpired,
                            'error'
                        );
                        thisCopy.ideService.resetEditor();
                    } else if (res.isForbidden) {
                        thisCopy.repository.ideViewModelRepository.setGetFilesRequestState(
                            'forbidden'
                        );
                        thisCopy.repository.toast(
                            thisCopy.repository.dictionary.filemanager.errors
                                .notEnoughRights,
                            'error'
                        );
                        thisCopy.ideService.resetEditor();
                    } else {
                        // GH-427: список файлов цел, не удалась только загрузка:
                        // «Внутренняя ошибка» на месте файлов была неправдой
                        thisCopy.loaderService.restoreFilesState();
                        // об обрыве связи уже сказало общее сообщение
                        if (!res.isNetworkError) {
                            thisCopy.repository.toast(
                                thisCopy.repository.dictionary.filemanager
                                    .errors.upload_failed,
                                'error'
                            );
                        }
                    }
                };
                reader.readAsDataURL(file);
                itemIndex++;
            }
        }
    };

    /**
     * GH-230: файл, которому в этом сегменте нет разметки, не загружаем.
     * Человек узнаёт, что сюда вставляется, и где добавить остальное
     */
    private rejectFileForSegment = (
        file: File,
        kind: SegmentFileKind | null,
        segmentType: SegmentType | undefined
    ) => {
        this.fileService.trackRejected(file, 'segment', segmentType);
        const dictionary = this.repository.dictionary.segment.errors;
        if (
            kind === 'tex' &&
            segmentType === 'latex' &&
            this.repository.projectViewModelRepository.mode() === 'markdown'
        ) {
            this.repository.toast(
                dictionary.paste_tex_markdown_project,
                'info'
            );
            return;
        }
        const kinds = segmentAcceptedFileKinds(
            segmentType,
            this.repository.projectViewModelRepository.mode()
        ).map((accepted) => dictionary.paste_file_kinds[accepted]);
        const segmentNames = this.repository.dictionary.short_segment;
        const segmentName =
            segmentNames[segmentType as keyof typeof segmentNames] ?? '';
        if (kinds.length === 0) {
            this.repository.toast(
                dictionary.paste_file_not_supported.replace(
                    '${replace1}',
                    segmentName
                ),
                'info'
            );
            return;
        }
        const allowed =
            kinds.length > 1
                ? `${kinds.slice(0, -1).join(', ')}${dictionary.paste_file_kinds.and}${kinds[kinds.length - 1]}`
                : kinds[0];
        this.repository.toast(
            dictionary.paste_file_unsupported
                .replace('${file}', file.name)
                .replace('${segment}', segmentName)
                .replace('${allowed}', allowed),
            'info'
        );
    };

    onPrevVersionButtonClicked = async () => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        const canUndo = this.programService.canUndo();
        const cursorHint = this.programService.undo();
        if (cursorHint) {
            this.ideService.setActiveSegmentIndexAndPreviousSegmentIndex(
                cursorHint.segmentIndex
            );
        }
        const editorSynced =
            this.syncMountedSegmentEditorAfterHistoryChange(cursorHint);
        this.ideService.onProgramUpdated();
        if (cursorHint && !editorSynced) {
            this.repository.ideViewModelRepository.setPendingSegmentEditorCursor(
                {
                    segmentIndex: cursorHint.segmentIndex,
                    offset: cursorHint.cursorOffset,
                }
            );
            // Страховка: если за 2 rAF-кадра pending не был применён слушателем CM
            // (например, CM не получил docChanged), сбрасываем его принудительно.
            this.scheduleStaleHintClear();
        }
        if (canUndo) {
            this.repository.ideViewModelRepository.markProgramChanged();
            await this.hunkService?.acceptAllForHistoryChange();
            await this.loaderService.segmentEditorSaveProgram();
        }
    };

    onNextVersionButtonClicked = async () => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        const canRedo = this.programService.canRedo();
        const cursorHint = this.programService.redo();
        if (cursorHint) {
            this.ideService.setActiveSegmentIndexAndPreviousSegmentIndex(
                cursorHint.segmentIndex
            );
        }
        const editorSynced =
            this.syncMountedSegmentEditorAfterHistoryChange(cursorHint);
        this.ideService.onProgramUpdated();
        if (cursorHint && !editorSynced) {
            this.repository.ideViewModelRepository.setPendingSegmentEditorCursor(
                {
                    segmentIndex: cursorHint.segmentIndex,
                    offset: cursorHint.cursorOffset,
                }
            );
            this.scheduleStaleHintClear();
        }
        if (canRedo) {
            this.repository.ideViewModelRepository.markProgramChanged();
            await this.hunkService?.acceptAllForHistoryChange();
            await this.loaderService.segmentEditorSaveProgram();
        }
    };

    private syncMountedSegmentEditorAfterHistoryChange = (
        cursorHint: UndoRedoCursorHint | undefined
    ): boolean => {
        if (!cursorHint) {
            return false;
        }
        const view = getIdeSegmentEditorView(cursorHint.segmentIndex);
        if (!view) {
            return false;
        }
        const segment =
            this.programService.getCurrentProgram().segments[
                cursorHint.segmentIndex
            ];
        if (!segment) {
            return false;
        }

        const nextText = segment.text;
        const currentText = view.state.doc.toString();
        const changes =
            currentText === nextText
                ? undefined
                : view.state.changes({
                      from: 0,
                      to: view.state.doc.length,
                      insert: nextText,
                  });
        // Длина документа, а не строки: CodeMirror сводит \r\n и \r к \n, и
        // курсор в конце текста с такими переводами строк выпадал за документ
        const docLength = changes ? changes.newLength : view.state.doc.length;
        const cursorOffset = Math.max(
            0,
            Math.min(cursorHint.cursorOffset, docLength)
        );
        const externalChangeAnnotations = [
            ExternalChange.of(true),
        ] as unknown as Annotation<unknown>[];

        view.dispatch({
            changes,
            selection: EditorSelection.cursor(cursorOffset),
            effects: EditorView.scrollIntoView(cursorOffset, {
                y: 'nearest',
                x: 'nearest',
            }),
            annotations: externalChangeAnnotations,
        });

        if (
            this.repository.ideViewModelRepository.activeSegmentIndex() ===
            cursorHint.segmentIndex
        ) {
            view.focus();
        }
        return true;
    };

    /** Сбрасывает pendingSegmentEditorCursor через 2 rAF-кадра, если CM-слушатель не успел его применить. */
    private scheduleStaleHintClear = () => {
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                const still =
                    this.repository.ideViewModelRepository.pendingSegmentEditorCursor();
                if (still) {
                    this.repository.ideViewModelRepository.setPendingSegmentEditorCursor(
                        null
                    );
                }
            });
        });
    };

    onRoundStrategySet = async (strategy: ProgramRoundStrategy) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        this.track(Events.EVENT_ROUND_STRATEGY_CHANGED, { strategy });
        this.programService.changeRoundStrategy(strategy);
        // GH-284: свой выбор человека важнее отката правки агента
        this.hunkService?.acceptProjectParameterHunks();
        this.repository.ideViewModelRepository.markProgramChanged();
        this.ideService.onProgramUpdated();
        await this.loaderService.segmentEditorSaveProgram();
    };

    onLatexCompilerSet = async (compiler: LatexCompiler) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        this.track(Events.EVENT_LATEX_COMPILER_CHANGED, { compiler });
        this.programService.changeLatexCompiler(compiler);
        this.hunkService?.acceptProjectParameterHunks();
        this.repository.ideViewModelRepository.markProgramChanged();
        this.ideService.onProgramUpdated();
        await this.loaderService.segmentEditorSaveProgram();
    };

    onProgramSaveTimeout = async () => {
        // висящий таймер не должен выстрелить в середине работы агента
        if (this.editingLock.isLocked()) {
            return;
        }
        await this.loaderService.segmentEditorSaveProgram();
    };

    segmentEditorChangeSegmentPosition = async (
        direction: 'up' | 'down',
        segmentIndex: number
    ): Promise<void> => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        this.track(Events.EVENT_MOVE_SEGMENT, {
            direction,
            from_index: segmentIndex,
        });
        this.programService.moveSegment(segmentIndex, direction);
        this.repository.ideViewModelRepository.markProgramChanged();
        this.ideService.onProgramUpdated();
        await this.loaderService.segmentEditorSaveProgram();
    };

    segmentEditorChangeSegmentVisibility = async (
        visible: boolean,
        parameterName: string,
        segmentIndex: number
    ) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        this.track(Events.EVENT_SEGMENT_VISIBILITY_CHANGED, {
            parameter: parameterName,
            visible,
            segment_index: segmentIndex,
        });
        this.hunkService?.acceptParameterHunksForSegment(
            resolveSegmentId(
                this.programService.getCurrentProgram().segments,
                segmentIndex
            )
        );
        this.programService.changeSegmentVisibility(
            visible,
            parameterName,
            segmentIndex
        );
        this.repository.ideViewModelRepository.markProgramChanged();
        this.ideService.onProgramUpdated();
        void this.loaderService.segmentEditorSaveProgram();
    };

    /**
     * GH-342: человек согласился сделать сегмент с кодом LaTeX LaTeX-сегментом.
     * Правку можно отменить, как любую другую
     */
    onSegmentTypeChanged = async (
        segmentIndex: number,
        type: SegmentType,
        source: string
    ) => {
        if (
            this.repository.projectViewModelRepository.projectIsReadonly() ||
            this.editingLock.rejectEdit()
        ) {
            return;
        }
        const from =
            this.programService.getCurrentProgram().segments[segmentIndex]
                ?.type;
        if (!this.programService.changeSegmentType(segmentIndex, type)) {
            return;
        }
        this.track(Events.EVENT_SEGMENT_TYPE_CHANGED, {
            from,
            to: type,
            source,
            segment_index: segmentIndex,
        });
        this.repository.ideViewModelRepository.markProgramChanged();
        this.ideService.onProgramUpdated();
        await this.loaderService.segmentEditorSaveProgram();
    };

    deleteSegment = async (segmentIndex: number) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        this.hunkService?.acceptAllHunksInBackground();
        const segmentType =
            this.programService.getCurrentProgram().segments[segmentIndex]
                ?.type;
        this.track(Events.EVENT_SEGMENT_DELETED, {
            segment_type: segmentType,
            segment_index: segmentIndex,
        });
        const filesBefore = this.ideService.calculateFilesToDelete(
            this.programService.getCurrentProgram()
        );
        this.programService.deleteSegmentByIndex(segmentIndex);
        this.repository.ideViewModelRepository.markProgramChanged();
        const filesAfter = this.ideService.calculateFilesToDelete(
            this.programService.getCurrentProgram()
        );

        if (filesAfter.length > filesBefore.length) {
            this.repository.settingsViewModelRepository.setFilesToDelete(
                filesAfter
            );
        }

        await this.loaderService.segmentEditorSaveProgram();
        this.ideService.onProgramUpdated();
    };

    onSegmentAddedViaDivider = async (
        segmentType: SegmentType,
        after: number,
        source: string = 'divider'
    ) => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        this.hunkService?.acceptAllHunksInBackground();
        this.trackSegmentAdded(
            segmentType,
            source,
            Events.EVENT_INSERT_SEGMENT_BETWEEN
        );
        this.programService.addSegmentAfterIndex(segmentType, after);
        this.repository.ideViewModelRepository.markProgramChanged();
        this.ideService.setActiveSegmentIndexAndPreviousSegmentIndex(after + 1);
        this.repository.ideViewModelRepository.setEditorNavigationTarget({
            segmentIndex: after + 1,
            line: 1,
        });
        await this.loaderService.segmentEditorSaveProgram();
        this.ideService.onProgramUpdated();
    };

    /**
     * GH-316: кнопка подсказки к ошибке LaTeX правит код сама. header это
     * шапка документа под движок проекта: у документа без своей преамбулы
     * пакет некуда дописать, и шапку с ним ставим первым сегментом.
     * false, если править было нечего или нельзя
     */
    applyLatexHintFix = async (
        hint: Pick<
            LatexHint,
            | 'fix'
            | 'commands'
            | 'chars'
            | 'environment'
            | 'suggestion'
            | 'fonts'
            | 'file'
            | 'package'
            | 'lines'
            | 'replacements'
            | 'segment'
            | 'line'
        >,
        header: string
    ): Promise<boolean> => {
        const { fix } = hint;
        if (
            !fix ||
            this.repository.projectViewModelRepository.projectIsReadonly() ||
            this.editingLock.rejectEdit()
        ) {
            return false;
        }
        const segments = this.programService.getCurrentProgram().segments;
        // GH-313: документ написан для pdfLaTeX, под XeLaTeX у шрифта нет кириллицы
        if (fix === 'use_pdflatex') {
            this.track(Events.EVENT_LATEX_COMPILER_CHANGED, {
                compiler: 'pdflatex',
                source: 'error_hint',
            });
            this.programService.changeLatexCompiler('pdflatex');
            this.hunkService?.acceptProjectParameterHunks();
            this.repository.ideViewModelRepository.markProgramChanged();
            this.ideService.onProgramUpdated();
            return true;
        }
        if (fix === 'replace_polyglossia') {
            const changed = await this.rewriteSegments(
                segments,
                removePolyglossia,
                ['latex']
            );
            const current = this.programService.getCurrentProgram().segments;
            const inPreamble = needsBabel(current)
                ? insertBeforeBeginDocument(current, BABEL_LINE)
                : null;
            if (inPreamble) {
                await this.onSegmentTextEdited(
                    inPreamble.index,
                    inPreamble.text
                );
            }
            return changed || inPreamble !== null;
        }
        // GH-328: строки в свою преамбулу, без неё их некуда поставить
        if (
            fix === 'add_cyrillic_encoding' ||
            fix === 'use_utf8' ||
            fix === 'set_cyrillic_fonts'
        ) {
            const fonts = hint.fonts ?? [];
            // GH-382: чужая кодировка заменяется, а не остаётся рядом с utf8
            const recoded =
                fix === 'use_utf8' &&
                (await this.rewriteSegments(segments, useUtf8Inputenc, [
                    'latex',
                ]));
            if (fix === 'set_cyrillic_fonts') {
                await this.rewriteSegments(
                    segments,
                    (text) => replaceFontCommands(text, fonts),
                    ['latex']
                );
            }
            const current = this.programService.getCurrentProgram().segments;
            const lines =
                fix === 'set_cyrillic_fonts'
                    ? fontLines(current, fonts)
                    : hasCyrillic(current)
                      ? missingCyrillicEncodingLines(current)
                      : '';
            const inPreamble = lines
                ? insertBeforeBeginDocument(current, lines)
                : null;
            if (inPreamble) {
                await this.onSegmentTextEdited(
                    inPreamble.index,
                    inPreamble.text
                );
            }
            return (
                fix === 'set_cyrillic_fonts' || recoded || inPreamble !== null
            );
        }
        if (fix === 'fix_listings') {
            let changed = await this.rewriteSegments(
                segments,
                replaceListingCharacters,
                ['latex']
            );
            const current = this.programService.getCurrentProgram().segments;
            if (needsListingsCyrillic(current)) {
                // \lstset работает и в теле документа: без своей преамбулы встаёт в начало
                const inPreamble = insertBeforeBeginDocument(
                    current,
                    LISTINGS_CYRILLIC_LINE
                );
                const first = current.findIndex(
                    (segment) => segment.type === 'latex'
                );
                if (inPreamble) {
                    await this.onSegmentTextEdited(
                        inPreamble.index,
                        inPreamble.text
                    );
                    changed = true;
                } else if (first >= 0) {
                    await this.onSegmentTextEdited(
                        first,
                        insertOnOwnLine(
                            current[first].text,
                            0,
                            LISTINGS_CYRILLIC_LINE
                        ).text
                    );
                    changed = true;
                }
            }
            return changed;
        }
        // GH-424: класс такой же, как в шапке сервера
        if (fix === 'add_documentclass') {
            const withClass = addDocumentclass(segments, header);
            if (!withClass) {
                return false;
            }
            await this.onSegmentTextEdited(withClass.index, withClass.text);
            return true;
        }
        // GH-406: текст остаётся как есть, меняется только тип сегмента
        if (fix === 'make_markdown') {
            const index = (hint.segment ?? 0) - 1;
            if (segments[index]?.type !== 'latex') {
                return false;
            }
            await this.onSegmentTypeChanged(index, 'md', 'latex_hint');
            return true;
        }
        // GH-462
        if (fix === 'add_bibliography_style') {
            const index = (hint.segment ?? 0) - 1;
            const text = addBibliographyStyle(
                segments[index]?.text ?? '',
                hint.suggestion ?? 'plain'
            );
            if (text === null) {
                return false;
            }
            await this.onSegmentTextEdited(index, text);
            return true;
        }
        if (fix === 'move_text_below_header') {
            return this.moveTextBelowHeader(segments, hint);
        }
        if (fix === 'move_preamble_up') {
            return this.movePreambleUp(segments, hint);
        }
        // GH-340: \end встаёт перед \end внешнего окружения или \end{document}
        if (fix === 'close_environment') {
            const closed = closeUnclosedEnvironment(segments);
            if (!closed) {
                return false;
            }
            await this.onSegmentTextEdited(closed.index, closed.text);
            return true;
        }
        // GH-349: \а в label= становится \asbuk*, а счётчик встаёт в преамбулу
        if (fix === 'use_asbuk') {
            let changed = await this.rewriteSegments(
                segments,
                replaceCyrillicLabels,
                ['latex']
            );
            const current = this.programService.getCurrentProgram().segments;
            const inPreamble = asbukCounterDefined(current)
                ? null
                : insertBeforeBeginDocument(
                      current,
                      asbukCounterLines(current)
                  );
            if (inPreamble) {
                await this.onSegmentTextEdited(
                    inPreamble.index,
                    inPreamble.text
                );
                changed = true;
            }
            return changed;
        }
        // GH-375: у xcolor в сегментах появляется опция table, а без xcolor он
        // подключается с ней, как пакет. xcolor из списка пакетов или от tikz
        // второй строкой дал бы Option clash: тогда подключается colortbl
        const tableColorsByColortbl =
            fix === 'add_xcolor_table' && xcolorLoadedIndirectly(segments);
        if (fix === 'add_xcolor_table' && !tableColorsByColortbl) {
            const changed = await this.rewriteSegments(
                segments,
                (text) => addTableToXcolor(text) ?? text,
                ['latex']
            );
            if (changed) {
                return true;
            }
        }
        // GH-384: библиотека дописывается в имеющийся \\usetikzlibrary, а без него встаёт строкой
        if (fix === 'add_tikz_library') {
            const library = hint.package;
            if (!library) {
                return false;
            }
            const changed = await this.rewriteSegments(
                segments,
                (text) => addTikzLibrary(text, library) ?? text,
                ['latex']
            );
            if (changed) {
                return true;
            }
        }
        // GH-396: \\arraybackslash описан в пакете array: без него кнопка не поможет
        if (fix === 'add_arraybackslash') {
            const changed = await this.rewriteSegments(
                segments,
                addArraybackslash,
                ['latex']
            );
            const current = this.programService.getCurrentProgram().segments;
            if (!needsArrayPackage(current, header)) {
                return changed;
            }
            return (
                (await this.addPreambleLines(
                    current,
                    '\\usepackage{array}',
                    header
                )) || changed
            );
        }
        // GH-433, GH-438: новой команде нужен пакет, которого в своей преамбуле может не быть
        if (fix === 'fbox_to_boxed' || fix === 'input_to_includegraphics') {
            const isBox = fix === 'fbox_to_boxed';
            const changed = await this.rewriteSegments(
                segments,
                isBox ? fboxToBoxed : inputToIncludegraphics,
                ['latex']
            );
            const current = this.programService.getCurrentProgram().segments;
            if (changed && (isBox ? needsAmsmath : needsGraphicx)(current)) {
                await this.addPreambleLines(
                    current,
                    `\\usepackage{${isBox ? 'amsmath' : 'graphicx'}}`,
                    header
                );
            }
            return changed;
        }
        if (
            fix === 'add_tikz' ||
            fix === 'add_asbuk_counter' ||
            fix === 'add_package' ||
            fix === 'add_xcolor_table' ||
            fix === 'add_tikz_library'
        ) {
            if (
                (fix === 'add_package' || fix === 'add_tikz_library') &&
                !hint.package
            ) {
                return false;
            }
            const lines =
                fix === 'add_tikz'
                    ? TIKZ_PACKAGE_LINE
                    : fix === 'add_package'
                      ? `\\usepackage{${hint.package}}`
                      : fix === 'add_tikz_library'
                        ? tikzLibraryLine(hint.package ?? '')
                        : fix === 'add_xcolor_table'
                          ? tableColorsByColortbl
                              ? COLORTBL_LINE
                              : XCOLOR_TABLE_LINE
                          : asbukCounterLines(segments);
            const inPreamble = insertBeforeBeginDocument(segments, lines);
            if (inPreamble) {
                await this.onSegmentTextEdited(
                    inPreamble.index,
                    inPreamble.text
                );
                return true;
            }
            if (fix === 'add_asbuk_counter') {
                return false;
            }
            // своей преамбулы нет: ставим шапку с пакетом и, если нужно, концовку
            const withPackage = header.replace(
                /\\begin\{document\}/,
                `${lines}\n\\begin{document}`
            );
            const hasEnd = segments.some(
                (segment) =>
                    segment.type === 'latex' &&
                    /\\end\s*\{document\}/.test(latexCode(segment.text))
            );
            await this.addLatexBoundarySegment(withPackage, 'start');
            if (!hasEnd) {
                await this.addLatexBoundarySegment(this.documentEnd(), 'end');
            }
            return true;
        }
        // без amsmath в своей преамбуле \text нет, а \textrm в формуле работает всегда
        const textCommand = providesTextCommand(segments)
            ? '\\text'
            : '\\textrm';
        const commands = hint.commands ?? [];
        // только строки с ошибкой: верный код в другом месте не трогаем
        const linesOf = (index: number) =>
            (hint.lines ?? [])
                .filter((place) => place.segment === index + 1)
                .map((place) => place.line);
        const rewrites: Partial<
            Record<
                NonNullable<LatexHint['fix']>,
                (text: string, type: SegmentType, index: number) => string
            >
        > = {
            escape_bracket: escapeBracketsAfterBreak,
            wrap_cyrillic_index: (text) =>
                wrapCyrillicIndexes(text, textCommand),
            replace_nbsp: replaceNonBreakingSpaces,
            // GH-336
            renewcommand: (text) => renewCommands(text, commands),
            remove_amssymb: removeAmssymb,
            ensuremath: (text) => wrapMacrosInEnsuremath(text, commands),
            // GH-328
            replace_unicode: (text, type) =>
                replaceUnicodeCharacters(text, hint.chars ?? [], type === 'md'),
            fix_double_superscript: separatePrimesFromSuperscript,
            rename_environment: (text) =>
                hint.environment && hint.suggestion
                    ? renameEnvironment(text, hint.environment, hint.suggestion)
                    : text,
            // GH-387
            add_macro_arguments: (text) =>
                commands[0] ? addMacroArguments(text, commands[0]) : text,
            replace_command_typos: (text) =>
                replaceCommandTypos(text, hint.replacements ?? []),
            use_ext_class: useExtClass,
            // GH-397
            escape_percent: escapePercentComments,
            replace_straight_quotes: replaceStraightQuotes,
            // GH-457
            replace_code_quotes: replaceCodeQuotes,
            // GH-458
            brace_scripts: braceScripts,
            escape_code_escapes: escapeCodeEscapes,
            replace_empty_check: replaceEmptyChecks,
            // GH-375
            escape_underscore: (text, _type, index) =>
                escapeTextUnderscores(text, linesOf(index)),
            remove_blank_lines_in_math: removeBlankLinesInMath,
            // GH-424
            remove_blank_lines_in_setup: removeBlankLinesInSetup,
            close_display_math: (text, _type, index) =>
                closeDisplayMath(text, linesOf(index)),
            // GH-408
            remove_line_break: (text, _type, index) =>
                removeLineBreaks(text, linesOf(index)),
            // GH-416
            move_tag_out: moveTagsOut,
            // GH-415
            remove_outer_math: removeOuterMath,
            replace_numero: replaceNumero,
            escape_ampersand: (text, _type, index) =>
                escapeTextAmpersands(text, linesOf(index)),
            wrap_scripts: (text, _type, index) =>
                wrapTextScripts(text, linesOf(index)),
            // GH-433
            add_fragile: addFragile,
            dollars_to_ensuremath: (text) =>
                dollarsToEnsuremath(text, commands),
            remove_dvips: removeDvips,
            // GH-379
            input_braces: parenthesesToBraces,
            remove_babel_luatex_options: removeBabelLuatexOptions,
            replace_file_name: (text) =>
                hint.file && hint.suggestion
                    ? replaceFileReferences(text, {
                          from: hint.file,
                          to: hint.suggestion,
                          kind: 'file',
                      })
                    : text,
        };
        const rewrite = rewrites[fix];
        if (!rewrite) {
            return false;
        }
        // символы, которых нет в pdfLaTeX, бывают и в Markdown: его сервер тоже собирает LaTeX-ом
        return this.rewriteSegments(
            segments,
            rewrite,
            fix === 'replace_unicode' || fix === 'replace_file_name'
                ? ['latex', 'md']
                : ['latex']
        );
    };

    /**
     * GH-408: текст из карточки заголовка встаёт в начало LaTeX-сегмента под
     * ней, а без такого сегмента в новый. Сначала вставка, потом удаление:
     * файлы, на которые ссылается текст, не должны ни на миг стать лишними
     */
    private moveTextBelowHeader = async (
        segments: Segment[],
        { segment = 0, line = 0 }: Pick<LatexHint, 'segment' | 'line'>
    ): Promise<boolean> => {
        const taken = takeHeaderText(segments, { segment, line });
        if (!taken) {
            return false;
        }
        const below = taken.index + 1;
        if (segments[below]?.type === 'latex') {
            const next = segments[below].text;
            await this.onSegmentTextEdited(
                below,
                next.trim() ? `${taken.text}\n\n${next}` : taken.text
            );
        } else {
            await this.onSegmentAddedViaDivider(
                'latex',
                taken.index,
                'latex_hint'
            );
            await this.onSegmentTextEdited(below, taken.text);
        }
        await this.onSegmentTextEdited(taken.index, taken.header);
        return true;
    };

    /** GH-408: преамбула встаёт первым сегментом, остальное остаётся на месте */
    private movePreambleUp = async (
        segments: Segment[],
        { segment = 0 }: Pick<LatexHint, 'segment'>
    ): Promise<boolean> => {
        const cut = cutPreamble(segments[segment - 1]?.text ?? '');
        if (!cut) {
            return false;
        }
        await this.addLatexBoundarySegment(cut.preamble, 'start');
        // преамбула встала первой, и прежний сегмент сдвинулся на один вниз
        if (cut.rest) {
            await this.onSegmentTextEdited(segment, cut.rest);
        } else {
            await this.deleteSegment(segment);
        }
        return true;
    };

    /**
     * Строки в преамбулу: перед \\begin{document} своей преамбулы, а без неё
     * шапкой сервера с этими строками первым сегментом и концовкой
     */
    private addPreambleLines = async (
        segments: Segment[],
        lines: string,
        header: string
    ): Promise<boolean> => {
        const inPreamble = insertBeforeBeginDocument(segments, lines);
        if (inPreamble) {
            await this.onSegmentTextEdited(inPreamble.index, inPreamble.text);
            return true;
        }
        // шапки ещё нет: ставить нечего
        if (!/\\begin\{document\}/.test(header)) {
            return false;
        }
        const withLines = header.replace(
            /\\begin\{document\}/,
            `${lines}\n\\begin{document}`
        );
        const hasEnd = segments.some(
            (segment) =>
                segment.type === 'latex' &&
                /\\end\s*\{document\}/.test(latexCode(segment.text))
        );
        await this.addLatexBoundarySegment(withLines, 'start');
        if (!hasEnd) {
            await this.addLatexBoundarySegment(this.documentEnd(), 'end');
        }
        return true;
    };

    /** Правка текста сегментов нужных типов: true, если что-то поменялось */
    private rewriteSegments = async (
        segments: Segment[],
        rewrite: (text: string, type: SegmentType, index: number) => string,
        types: SegmentType[]
    ): Promise<boolean> => {
        let changed = false;
        for (const [index, segment] of segments.entries()) {
            if (!types.includes(segment.type)) {
                continue;
            }
            const text = rewrite(segment.text, segment.type, index);
            if (text !== segment.text) {
                await this.onSegmentTextEdited(index, text);
                changed = true;
            }
        }
        return changed;
    };

    /** GH-354: концовка документа, как у сервера; до ответа настроек своя */
    private documentEnd = (): string =>
        this.repository.settingsViewModelRepository.editorConfig()?.latex
            .footer ?? LATEX_DOCUMENT_END;

    addLatexBoundarySegment = async (
        text: string,
        placement: 'start' | 'end'
    ) => {
        if (
            this.repository.projectViewModelRepository.projectIsReadonly() ||
            this.editingLock.rejectEdit()
        ) {
            return;
        }
        if (placement === 'start') {
            await this.onSegmentAddedViaDivider('latex', -1, 'latex_boundary');
            await this.onSegmentTextEdited(0, text);
            return;
        }

        this.onAddSegmentClicked('latex', 'latex_boundary');
        const targetSegmentIndex =
            this.programService.getCurrentProgram().segments.length - 1;
        if (targetSegmentIndex < 0) {
            return;
        }
        await this.onSegmentTextEdited(targetSegmentIndex, text);
    };

    /**
     * GH-246: подключает файл .tex к документу строкой \input. Она встаёт перед
     * \end{document}, если он есть в сегментах, иначе в конец последнего
     * LaTeX-сегмента, а без них новым сегментом в конце. Человек остаётся в файле,
     * а подсказка над ним пропадает: сегменты теперь подключают файл
     */
    includeTextFileInSegments = async (filePath: string) => {
        await this.insertInclude(filePath);
        // правку сегмента сохраняет таймер самого сегмента, а над открытым файлом
        // сегментов на экране нет, и строка оставалась бы только в этой вкладке
        await this.loaderService.segmentEditorSaveProgram();
    };

    private insertInclude = async (filePath: string) => {
        if (
            this.repository.projectViewModelRepository.projectIsReadonly() ||
            this.editingLock.rejectEdit()
        ) {
            return;
        }
        const line = texIncludeLine(filePath);
        const segments = this.programService.getCurrentProgram().segments;
        const withEnd = segments.findIndex(
            (segment) =>
                segment.type === 'latex' &&
                segment.text.includes(LATEX_DOCUMENT_END)
        );
        const lastLatex = segments
            .map((segment) => segment.type)
            .lastIndexOf('latex');
        const target = withEnd >= 0 ? withEnd : lastLatex;
        if (target < 0) {
            this.onAddSegmentClicked('latex', 'tex_entry_note');
            await this.onSegmentTextEdited(
                this.programService.getCurrentProgram().segments.length - 1,
                line
            );
            return;
        }
        const text = segments[target].text;
        const end = text.lastIndexOf(LATEX_DOCUMENT_END);
        const inserted = insertOnOwnLine(
            text,
            end >= 0 ? end : text.length,
            line
        );
        await this.onSegmentTextEdited(target, inserted.text, inserted.cursor);
    };

    onFocusSegment = async (segmentIndex: number) => {
        this.ideService.setActiveSegmentIndexAndPreviousSegmentIndex(
            segmentIndex
        );
        const view = getIdeSegmentEditorView(segmentIndex);
        if (view) {
            const from = view.state.selection.main.from;
            const line = view.state.doc.lineAt(from).number;
            this.repository.ideViewModelRepository.setActiveEditorLine(line);
            this.repository.ideViewModelRepository.setSynctexEditorPosition({
                segmentIndex,
                line,
            });
        }
    };

    onBlurSegment = async (segmentIndex: number) => {
        const view = getIdeSegmentEditorView(segmentIndex);
        if (view) {
            const from = view.state.selection.main.from;
            const line = view.state.doc.lineAt(from).number;
            this.repository.ideViewModelRepository.setSynctexEditorPosition({
                segmentIndex,
                line,
            });
        }

        if (
            this.repository.ideViewModelRepository.activeSegmentIndex() ===
            segmentIndex
        ) {
            this.ideService.setActiveSegmentIndexAndPreviousSegmentIndex(-1);
        }

        this.ideService.onProgramUpdated();
    };

    onSegmentTextEdited = async (
        segmentIndex: number,
        segmentText: string,
        cursorHead?: number
    ) => {
        // редактор при блокировке readOnly, сюда правка дойти не должна
        if (this.editingLock.isLocked()) {
            return;
        }
        const programBefore = this.programService.getCurrentProgram();
        const segmentId = resolveSegmentId(
            programBefore.segments,
            segmentIndex
        );
        this.hunkService?.acceptHunksForSegment(segmentId);

        this.ideService.setActiveSegmentIndexAndPreviousSegmentIndex(
            segmentIndex
        );
        const previousText = programBefore.segments[segmentIndex]?.text;
        const filesBefore =
            this.ideService.calculateFilesToDelete(programBefore);
        this.programService.changeSegmentTextByPositionIndex(
            segmentIndex,
            segmentText,
            cursorHead
        );
        if (previousText !== segmentText) {
            this.repository.ideViewModelRepository.markProgramChanged();
        }
        const programAfter = this.programService.getCurrentProgram();
        const filesAfter = this.ideService.calculateFilesToDelete(programAfter);

        if (filesAfter.length > filesBefore.length) {
            this.repository.settingsViewModelRepository.setFilesToDelete(
                filesAfter
            );
        }

        this.ideService.onSegmentUpdate(segmentIndex, segmentText);
        this.repository.projectViewModelRepository.setInputSegmentText(
            segmentIndex,
            segmentText
        );
    };

    private canUseSynctexNavigation = (): boolean => {
        if (!this.repository.userViewModelRepository.isAuthenticated()) {
            return false;
        }
        if (this.repository.projectViewModelRepository.projectIsReadonly()) {
            return false;
        }
        if (this.repository.projectViewModelRepository.mode() !== 'latex') {
            return false;
        }
        const project = this.repository.projectViewModelRepository.project();
        return Boolean(project?.projectId);
    };

    private getSegmentIdForNavigation = (segmentIndex: number): number => {
        const program =
            this.repository.projectViewModelRepository.currentProgram();
        return resolveSegmentId(program?.segments ?? [], segmentIndex);
    };

    private resolveSynctexEditorPosition =
        (): EditorNavigationTarget | null => {
            const activeLine =
                this.repository.ideViewModelRepository.activeEditorLine();
            const activeTextFile =
                this.repository.ideViewModelRepository.activeTextFile();

            if (activeTextFile && activeLine != null && activeLine >= 1) {
                return {
                    segmentIndex: -1,
                    line: activeLine,
                    file: activeTextFile,
                };
            }

            const activeIndex =
                this.repository.ideViewModelRepository.activeSegmentIndex();

            if (activeIndex >= 0 && activeLine != null && activeLine >= 1) {
                return { segmentIndex: activeIndex, line: activeLine };
            }

            const saved =
                this.repository.ideViewModelRepository.synctexEditorPosition();
            if (saved && saved.line >= 1) {
                if (saved.file) {
                    return saved;
                }
                if (saved.segmentIndex >= 0) {
                    return saved;
                }
            }

            const previousIndex =
                this.repository.ideViewModelRepository.previousActiveSegmentIndex();
            if (previousIndex >= 0) {
                const view = getIdeSegmentEditorView(previousIndex);
                if (view) {
                    const from = view.state.selection.main.from;
                    const line = view.state.doc.lineAt(from).number;
                    return { segmentIndex: previousIndex, line };
                }
            }

            return null;
        };

    private navigateToProjectFile = async (
        requestedFile: string,
        line: number,
        focus: boolean = true
    ): Promise<boolean> => {
        const files = this.repository.projectViewModelRepository.files();
        const fileName = resolveProjectFileName(files, requestedFile);
        if (!fileName) {
            return false;
        }
        const active = this.repository.ideViewModelRepository.activeTextFile();
        if (!projectFilePathsMatch(active, fileName)) {
            await this.textFileEditorService.onTextFileOpened(fileName);
        }
        if (
            !projectFilePathsMatch(
                this.repository.ideViewModelRepository.activeTextFile(),
                fileName
            )
        ) {
            return false;
        }
        this.repository.ideViewModelRepository.setEditorNavigationTarget({
            segmentIndex: -1,
            line,
            file: fileName,
            focus,
        });
        return true;
    };

    private navigateToSegmentLine = async (
        segmentId: number,
        line: number,
        focus: boolean = true
    ): Promise<boolean> => {
        const program =
            this.repository.projectViewModelRepository.currentProgram();
        const segments = program?.segments ?? [];
        let segmentIndex = segments.findIndex(
            (s) => (s as Segment & { id?: number }).id === segmentId
        );
        if (segmentIndex < 0) {
            segmentIndex = segmentId - 1;
        }
        if (segmentIndex < 0 || segmentIndex >= segments.length) {
            return false;
        }
        // GH-401: сегменты открываются явно и тогда, когда поверх стоит главный
        // файл или картинка: раньше картинка оставалась на экране
        if (!(await this.textFileEditorService.openSegments())) {
            return false;
        }
        this.ideService.setActiveSegmentIndexAndPreviousSegmentIndex(
            segmentIndex
        );
        this.repository.ideViewModelRepository.setEditorNavigationTarget({
            segmentIndex,
            line,
            focus,
        });
        return true;
    };

    /**
     * GH-307: на телефоне стрелка в шапке без собранного PDF молчала и
     * выглядела рабочей. Теперь говорит, что сначала нужна сборка
     */
    onSyncWithoutPdf = (direction: 'toPdf' | 'toEditor') => {
        this.track(
            direction === 'toPdf'
                ? Events.EVENT_SYNC_TO_PDF
                : Events.EVENT_SYNC_TO_EDITOR,
            { direction, outcome: 'no_pdf' }
        );
        this.repository.toast(
            this.repository.dictionary.synctex.errors.no_pdf,
            'info'
        );
    };

    /** GH-401: из этого места в PDF не перейти: говорим почему, экран не меняем */
    onSyncBlocked = (reason: string) => {
        this.track(Events.EVENT_SYNC_TO_PDF, {
            direction: 'toPdf',
            outcome: 'blocked',
        });
        this.repository.toast(reason, 'info');
    };

    onSyncEditorToPdf = async () => {
        this.track(Events.EVENT_SYNC_TO_PDF, { direction: 'toPdf' });
        if (!this.canUseSynctexNavigation()) {
            return;
        }
        const project = this.repository.projectViewModelRepository.project();
        if (!project?.projectId) {
            return;
        }
        if (!this.repository.projectViewModelRepository.pdfUri()) {
            this.repository.toast(
                this.repository.dictionary.synctex.errors.no_pdf,
                'error'
            );
            return;
        }
        const position = this.resolveSynctexEditorPosition();
        if (!position) {
            this.repository.toast(
                this.repository.dictionary.synctex.errors.no_cursor,
                'error'
            );
            return;
        }
        const requestBody = position.file
            ? { file: position.file, line: position.line }
            : {
                  segmentId: this.getSegmentIdForNavigation(
                      position.segmentIndex
                  ),
                  line: position.line,
              };
        const result = await this.rpi.navigationDocToPdfRequest(
            project.projectId,
            requestBody
        );
        if (result.code === 423) {
            this.repository.toast(
                this.repository.dictionary.synctex.errors.locked,
                'error'
            );
            return;
        }
        // Собранного PDF нет: проект ещё не компилировали или сборку вытеснили.
        // Это штатный ответ, а не сбой, поэтому подсказываем собрать заново
        if (result.code === 410) {
            this.askToRebuild('toPdf');
            return;
        }
        if (!result.isOk || !result.body) {
            this.repository.toast(
                this.repository.dictionary.synctex.errors.failed,
                'error'
            );
            return;
        }
        this.repository.ideViewModelRepository.setPdfNavigationTarget(
            result.body
        );
    };

    /**
     * GH-149: после прогона агента со сборкой PDF встаёт на правку агента.
     * Человек об этом не просил, поэтому ошибок ему не показываем, а
     * возвращаем причину: её отправит в аналитику сервис агента
     */
    scrollPdfToAgentChange = async (
        target: EditorNavigationTarget
    ): Promise<AgentPdfScrollResult> => {
        if (!this.canUseSynctexNavigation()) {
            return { outcome: 'skipped' };
        }
        const project = this.repository.projectViewModelRepository.project();
        if (
            !project?.projectId ||
            !this.repository.projectViewModelRepository.pdfUri()
        ) {
            return { outcome: 'skipped' };
        }
        const requestBody = target.file
            ? { file: target.file, line: target.line }
            : {
                  segmentId: this.getSegmentIdForNavigation(
                      target.segmentIndex
                  ),
                  line: target.line,
              };
        // сразу после прогона сервер ещё держит сессию LaTeX и отвечает 423
        const result = await retryWhileLocked(() =>
            this.rpi.navigationDocToPdfRequest(project.projectId, requestBody)
        );
        // пока шёл запрос, человек мог уйти в другой проект: его PDF не трогаем
        const current = this.repository.projectViewModelRepository.project();
        if (current?.projectId !== project.projectId) {
            return { outcome: 'skipped' };
        }
        if (!result.isOk || !result.body) {
            return { outcome: 'failed', code: result.code };
        }
        this.repository.ideViewModelRepository.setPdfNavigationTarget(
            result.body
        );
        return { outcome: 'scrolled' };
    };

    /**
     * Сервер хранит данные сборки недолго. GH-399: через несколько часов PDF
     * ещё на экране, а «Собранного PDF нет» было неправдой: говорим, что
     * сделать, и даём собрать прямо из сообщения
     */
    private askToRebuild = (direction: 'toPdf' | 'toEditor'): void => {
        const { errors } = this.repository.dictionary.synctex;
        if (!this.repository.projectViewModelRepository.pdfUri()) {
            this.repository.toast(errors.missing, 'error');
            return;
        }
        this.repository.toast(
            direction === 'toPdf'
                ? errors.rebuild_to_pdf
                : errors.rebuild_to_editor,
            'info',
            {
                id: REBUILD_TOAST_ID,
                action: {
                    label: this.repository.dictionary.run,
                    onClick: () =>
                        void this.projectPageService?.onRunButtonClicked(
                            'synctex'
                        ),
                },
            }
        );
    };

    onSyncPdfToEditor = async () => {
        this.track(Events.EVENT_SYNC_TO_EDITOR, { direction: 'toEditor' });
        if (!this.canUseSynctexNavigation()) {
            return;
        }
        const project = this.repository.projectViewModelRepository.project();
        if (!project?.projectId) {
            return;
        }
        const pdfPosition =
            this.repository.ideViewModelRepository.pdfClickPosition();
        if (!pdfPosition) {
            this.repository.toast(
                this.repository.dictionary.synctex.errors.no_pdf_selection,
                'error'
            );
            return;
        }
        const result = await this.rpi.navigationPdfToDocRequest(
            project.projectId,
            pdfPosition
        );
        if (result.code === 423) {
            this.repository.toast(
                this.repository.dictionary.synctex.errors.locked,
                'error'
            );
            return;
        }
        // Собранного PDF нет, как и при переходе в обратную сторону
        if (result.code === 410) {
            this.askToRebuild('toEditor');
            return;
        }
        if (!result.isOk || !result.body) {
            this.repository.toast(
                this.repository.dictionary.synctex.errors.failed,
                'error'
            );
            return;
        }
        if (result.body.file) {
            await this.navigateToProjectFile(
                result.body.file,
                result.body.line
            );
            return;
        }
        if (result.body.segmentId == null) {
            return;
        }
        await this.navigateToSegmentLine(
            result.body.segmentId,
            result.body.line
        );
    };

    /**
     * Скролл к изменению агента. Из чата focus не трогаем: фокус должен
     * остаться в поле промпта. GH-190: щелчок по отметке в PDF ставит курсор
     * в начало правки, source отличает его в аналитике
     */
    navigateToAgentChange = async (target: {
        segmentIndex: number;
        line: number;
        file?: string;
        source?: 'pdf_mark';
    }): Promise<boolean> => {
        this.track(Events.EVENT_AGENT_CHANGE_CLICKED, {
            has_file: Boolean(target.file),
            segment_index: target.segmentIndex,
            ...(target.source ? { source: target.source } : {}),
        });
        const focus = target.source === 'pdf_mark';
        if (target.file) {
            return this.navigateToProjectFile(target.file, target.line, focus);
        }
        // id сегмента всегда равен позиции в списке (см. withSegmentIds)
        return this.navigateToSegmentLine(
            target.segmentIndex + 1,
            target.line,
            focus
        );
    };

    /** Клик по ошибке: скролл к строке сегмента или открытие файла. */
    onCompileErrorClicked = async (error: CompileErrorResult) => {
        const { line, segmentId, latexFile } = error.payload;
        this.track(Events.EVENT_COMPILE_ERROR_CLICKED, {
            error_code: error.code,
            has_file: Boolean(latexFile),
            has_segment: segmentId != null,
        });
        if (Number.isNaN(+line)) {
            return;
        }
        if (latexFile) {
            // В файлах line уже 1-based
            await this.navigateToProjectFile(latexFile, line);
            return;
        }
        if (segmentId == null) {
            return;
        }
        // В сегментах line 0-based → CodeMirror 1-based
        await this.navigateToSegmentLine(segmentId, line + 1);
    };

    /** GH-439: щелчок по месту в тексте подсказки. Строки в ней с единицы, как в редакторе */
    onLatexHintPlaceClicked = async (hint: LatexHint) => {
        const { segment, line } = hint;
        if (segment == null || line == null) {
            return;
        }
        this.track(
            Events.EVENT_LATEX_HINT_PLACE_CLICKED,
            latexHintDetails(hint)
        );
        await this.navigateToSegmentLine(segment, line);
    };

    /** GH-449: щелчок по месту в предупреждении о PDF */
    onPdfWarningPlaceClicked = async (
        place: PdfWarningPlace
    ): Promise<void> => {
        const inFile = 'file' in place;
        this.track(Events.EVENT_PDF_WARNING_CLICKED, { has_file: inFile });
        await (inFile
            ? this.navigateToProjectFile(place.file, place.line)
            : this.navigateToSegmentLine(place.segment, place.line));
    };

    onAddSegmentClicked = (type: SegmentType, source: string = 'add_block') => {
        if (this.editingLock.rejectEdit()) {
            return;
        }
        this.hunkService?.acceptAllHunksInBackground();
        this.trackSegmentAdded(type, source);
        this.programService.addSegmentToLastPosition(type);
        this.repository.ideViewModelRepository.markProgramChanged();
        // GH-367: новый сегмент последний. Раньше активным ставился несуществующий
        // за ним, и пустой сегмент оставался без курсора
        const added =
            this.programService.getCurrentProgram().segments.length - 1;
        this.ideService.setActiveSegmentIndexAndPreviousSegmentIndex(added);
        this.ideService.onProgramUpdated();
        if (SEGMENT_ADDED_BY_PERSON.includes(source)) {
            // курсор в новый сегмент, как у кнопки между сегментами: прокрутку к нему ведёт фокус
            this.repository.ideViewModelRepository.setEditorNavigationTarget({
                segmentIndex: added,
                line: 1,
            });
            return;
        }
        // сегмент добавила правка, а человек остаётся там, где работал
        this.repository.scrollEditorToBottom();
    };
}
