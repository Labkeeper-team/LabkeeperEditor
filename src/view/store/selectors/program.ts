import { createSelector } from '@reduxjs/toolkit';
import { StorageState } from '../index.ts';
import { mainFileOf } from '../../../viewModel/utils/entryPoint.ts';
import { projectFilePathsMatch } from '../../../viewModel/utils/projectFilePath.ts';
import {
    EditorScreen,
    editorScreenOf,
    isMainScreen,
} from '../../../viewModel/utils/editorScreen.ts';

export const useProjects = createSelector(
    (state: StorageState) => state.projects,
    (p) => p.projects
);
export const useCurrentProject = createSelector(
    (state: StorageState) => state.project,
    (p) => p.project
);
export const useCurrentFullProject = createSelector(
    (state: StorageState) => state.project,
    (p) => p
);
export const useCompiledSuccesInfo = createSelector(
    (state: StorageState) => state.project,
    (s) => s.compileSuccessResult
);
export const useCompiledSegments = createSelector(
    (state: StorageState) => state.project,
    (s) => s.compileSuccessResult?.segments
);
export const useCompiledSegmentsSize = createSelector(
    (state: StorageState) => state.project,
    (s) => s.compileSuccessResult?.segments?.length
);
export const useCompiledErrors = createSelector(
    (state: StorageState) => state.project,
    (e) => e.compileErrorResult?.errors
);
/** GH-449: предупреждения о PDF последней удачной сборки */
export const selectPdfWarnings = (state: StorageState) =>
    state.project.compileErrorResult?.warnings;
export const useInputSegmentsSize = createSelector(
    (state: StorageState) => state.project.currentProgram,
    (p) => p?.segments?.length
);
export const useCurrentProgram = createSelector(
    (state: StorageState) => state.project,
    (state) => state.currentProgram
);
export const useUser = createSelector(
    (state: StorageState) => state,
    (state) => state.user
);
export const useBillingPricing = createSelector(
    (state: StorageState) => state.billing,
    (billing) => billing
);
export const useBillingPaymentWidgetToken = createSelector(
    (state: StorageState) => state.billing.paymentWidgetToken,
    (paymentWidgetToken) => paymentWidgetToken
);
export const useActiveElement = createSelector(
    (state: StorageState) => state.ide,
    (index) => index.activeSegmentIndex
);
export const useSearch = createSelector(
    (state: StorageState) => state.ide,
    (s) => s.search
);
// примитивы читаем напрямую, createSelector тут только мешает мемоизации
export const useSearchInput = (state: StorageState) => state.ide.searchInput;
export const useSearchNoMatch = (state: StorageState) =>
    state.ide.searchNoMatch;
export const useIsSegmentIsActive = (id: number) =>
    createSelector(
        (state: StorageState) => state.ide.activeSegmentIndex,
        (index) => index === id
    );

export const useSegment = (id: number) =>
    createSelector(
        [
            (state: StorageState) =>
                state.project.compileSuccessResult?.segments,
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            (_: StorageState) => id,
        ],
        (segments, id) => segments?.find((_, i) => i === id)
    );
export const useShowTour = createSelector(
    (state: StorageState) => state.settings,
    (s) => s.showTour
);

export const useShowFileManager = createSelector(
    (state: StorageState) => state.settings,
    (settings) => settings.showFileManager
);

export const useMobileView = createSelector(
    (state: StorageState) => state.settings,
    (settings) => settings.mobileView
);

export const useInstructionsExpanded = createSelector(
    (state: StorageState) => state.persistence.instructionExpanded,
    (s) => s
);
export const useIsDraggedToFileManager = createSelector(
    (state: StorageState) => state.settings.isFileDraggedToManager,
    (s) => s
);
export const useIsProjectReadonly = createSelector(
    (state: StorageState) => state.project.projectIsReadonly,
    (s) => s
);
/** Пока агент работает, сервер не принимает изменения проекта, правки блокируем */
const agentIsRunning = (requestState: StorageState['chat']['requestState']) =>
    requestState === 'connecting' || requestState === 'running';
export const useIsAgentRunning = createSelector(
    (state: StorageState) => state.chat.requestState,
    agentIsRunning
);
/**
 * То же условие, но читается прямо в момент вопроса, а не на отрисовке.
 * Нужно блокировщику переходов: приложение гасит агента прямо перед своим же
 * переходом, и значение с прошлой отрисовки к этому моменту уже врёт.
 */
export const readIsAgentRunning = (state: StorageState) =>
    agentIsRunning(state.chat.requestState);
/** GH-337: проект держит прогон агента, который ведёт не эта вкладка */
export const useIsProjectBusy = (state: StorageState) => state.chat.projectBusy;
/**
 * GH-337: правки, сборка и новый запрос закрыты и во время своего прогона, и
 * пока проект держит чужой. Уход со страницы при чужом прогоне не держим:
 * для этого useIsAgentRunning
 */
export const useIsEditingLocked = createSelector(
    [
        (state: StorageState) => state.chat.requestState,
        (state: StorageState) => state.chat.projectBusy,
    ],
    (requestState, projectBusy) => agentIsRunning(requestState) || projectBusy
);
export const useHasUnsavedChanges = createSelector(
    [
        (state: StorageState) => state.ide,
        (state: StorageState) => state.user.isAuthenticated,
        (state: StorageState) => state.project.projectIsReadonly,
    ],
    (ide, isAuthenticated, projectIsReadonly) =>
        isAuthenticated &&
        !projectIsReadonly &&
        (ide.programChangeRevision !== ide.savedProgramRevision ||
            ide.textFileChangeRevision !== ide.savedTextFileRevision)
);

export const useFileInFileManager = createSelector(
    (state: StorageState) => state.project.files,
    (files) => files
);

/** GH-401: файл, из которого собирается PDF, или null, если собираются сегменты */
export const selectMainFile = (state: StorageState): string | null =>
    mainFileOf(state.project.project, state.project.mode);

/** GH-401: гость смотрит чужой публичный проект */
const isGuestReader = (state: StorageState): boolean =>
    state.project.projectIsReadonly && !state.user.isAuthenticated;

/** GH-401: что стоит на месте редактора */
export const selectEditorScreen = (state: StorageState): EditorScreen =>
    editorScreenOf({
        activeTextFile: state.ide.activeTextFile,
        activeImageFile: state.ide.activeImageFile,
        pane: state.ide.editorPane,
        mainFile: selectMainFile(state),
        isGuestReader: isGuestReader(state),
        projectState: state.ide.getProjectRequestState,
        filesState: state.ide.getFilesRequestState,
        fileState: state.ide.loadTextFileRequestState,
    });

/** GH-401: открыт основной экран, крестик закроет его совсем */
export const selectIsMainScreen = (state: StorageState): boolean =>
    isMainScreen(
        selectEditorScreen(state),
        projectFilePathsMatch(selectMainFile(state), state.ide.activeTextFile),
        selectMainFile(state) !== null
    );

/** GH-401: менять проект можно: он свой, сохранён, и его не держит агент */
export const selectCanEditProject = (state: StorageState): boolean =>
    Boolean(state.project.project) &&
    state.user.isAuthenticated &&
    !state.project.projectIsReadonly &&
    !agentIsRunning(state.chat.requestState) &&
    !state.chat.projectBusy;

/**
 * GH-416: документ менялся после сборки, от которой ошибки на экране: причины в
 * новом тексте к старым ошибкам не относятся. До первой сборки сверять не с чем
 */
export const selectErrorsAreOutdated = (state: StorageState): boolean =>
    state.ide.checkedDocumentRevision !== null &&
    state.ide.documentRevision !== state.ide.checkedDocumentRevision;

/** GH-421: PDF на экране собран не из того документа, что сейчас в редакторе */
export const selectPdfIsOutdated = (state: StorageState): boolean =>
    Boolean(state.project.pdfUri) &&
    state.ide.documentRevision !== state.ide.builtDocumentRevision;
