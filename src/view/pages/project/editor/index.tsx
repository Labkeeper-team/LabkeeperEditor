import classNames from 'classnames';
import { ComponentType, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { Ide } from './ide';
import { ProblemViewer } from './problemViewer';
import { SyncButtons } from '../syncButtons';
import { TextFileEditor } from './textFileEditor';
import { ImageFilePreview } from './imageFilePreview';
import { NoFileOpen } from './noFileOpen';
import { MainFilePlaceholder } from './mainFilePlaceholder';
import { StorageState } from '../../../store';
import { selectEditorScreen } from '../../../store/selectors/program';
import { useIsMobile } from '../../../hooks/useMobile';
import type { EditorScreen } from '../../../../viewModel/utils/editorScreen.ts';

import './style.scss';
import './textFileEditor/style.scss';
import './imageFilePreview/style.scss';

/** GH-401: экран редактора. Сегменты рисует Ide вместе с загрузкой и ошибками проекта */
const PANELS: Record<EditorScreen, ComponentType> = {
    file: TextFileEditor,
    image: ImageFilePreview,
    segments: Ide,
    none: NoFileOpen,
    main_loading: MainFilePlaceholder,
    main_failed: MainFilePlaceholder,
    sign_in: MainFilePlaceholder,
};

export const Editor = () => {
    const screen = useSelector(selectEditorScreen);
    const focusRequest = useSelector(
        (state: StorageState) => state.ide.editorFocusRequest
    );
    const isMobile = useIsMobile();
    const containerRef = useRef<HTMLDivElement>(null);
    const Panel = PANELS[screen];

    // GH-401: закрытый экран унёс фокус с собой: ставим его на новый, иначе
    // клавиатурой пришлось бы начинать с начала страницы
    useEffect(() => {
        if (focusRequest === 0) {
            return;
        }
        const container = containerRef.current;
        // пока файл сохранялся, человек перешёл в чат: ввод там не прерываем
        const focused = document.activeElement;
        if (
            focused &&
            focused !== document.body &&
            !container?.contains(focused)
        ) {
            return;
        }
        const target =
            container?.querySelector<HTMLElement>('[data-segments-row]') ??
            container;
        target?.focus({ preventScroll: true });
    }, [focusRequest]);

    return (
        <div
            ref={containerRef}
            tabIndex={-1}
            className={classNames('editor-container', {
                'editor-container--text-file': screen === 'file',
            })}
        >
            {/* на телефоне пустого редактора нет: этот миг экран занимают файлы */}
            {screen === 'none' && isMobile ? null : <Panel />}
            <ProblemViewer />
            <SyncButtons />
        </div>
    );
};
