import type {
    EditorPane,
    GetFilesRequestState,
    GetProjectRequestState,
    SaveProjectRequestState,
} from '../repository';

/**
 * GH-401: что стоит на месте редактора.
 *
 * - file, image: открытый файл или картинка;
 * - segments: сегменты, они же program.json;
 * - none: ничего не открыто, на этом месте файловый менеджер;
 * - main_loading, main_failed: главный файл ещё не открыт или не загрузился;
 * - sign_in: гость в чужом проекте с главным файлом, исходник ему не показываем
 */
export type EditorScreen =
    | 'file'
    | 'image'
    | 'segments'
    | 'none'
    | 'main_loading'
    | 'main_failed'
    | 'sign_in';

export interface EditorScreenState {
    activeTextFile: string | null;
    activeImageFile: string | null;
    pane: EditorPane;
    mainFile: string | null;
    /** Гость смотрит чужой публичный проект */
    isGuestReader: boolean;
    projectState: GetProjectRequestState;
    filesState: GetFilesRequestState;
    fileState: SaveProjectRequestState;
}

/**
 * Проект открыт, а не едет и не отказал. unknown бывает у документа гостя и у
 * проекта по умолчанию при первом входе
 */
export const isProjectShown = (state: GetProjectRequestState): boolean =>
    state === 'ok' || state === 'unknown';

export const editorScreenOf = (state: EditorScreenState): EditorScreen => {
    // проект ещё едет или не открылся: об этом говорит экран сегментов. Файл
    // прежнего проекта, пока он дописывается, выглядел бы файлом нового
    if (!isProjectShown(state.projectState)) {
        return 'segments';
    }
    if (state.activeTextFile) {
        return 'file';
    }
    if (state.activeImageFile) {
        return 'image';
    }
    if (state.mainFile && state.isGuestReader) {
        return 'sign_in';
    }
    if (state.pane !== 'main') {
        return state.pane;
    }
    if (!state.mainFile) {
        return 'segments';
    }
    return state.fileState === 'error' ||
        state.filesState === 'error' ||
        state.filesState === 'forbidden'
        ? 'main_failed'
        : 'main_loading';
};

/** Основной экран: главный файл, а без него сегменты. Остальное открывается поверх него */
export const isMainScreen = (
    screen: EditorScreen,
    activeFileIsMain: boolean,
    hasMainFile: boolean
): boolean => {
    switch (screen) {
        case 'file':
            return activeFileIsMain;
        case 'segments':
            return !hasMainFile;
        case 'main_loading':
        case 'main_failed':
        case 'sign_in':
            return true;
        default:
            return false;
    }
};
