import { useCallback } from 'react';
import { useSelector, useStore } from 'react-redux';
import type { EditorView } from '@codemirror/view';

import type { StorageState } from '../../../../store';
import { selectEditorScreen } from '../../../../store/selectors/program';
import { isLatexTextFilePath } from '../../fileManager/svarFileTreeAdapter.ts';
import { getIdeSegmentEditorView } from '../ide/segments/ideSegmentEditorView';
import { getTextFileEditorView } from '../textFileEditor/textFileEditorView.ts';

/** Сегмент, где курсор стоит или стоял последним. Фокус забирает сама палитра */
const selectSegmentIndex = ({ ide, project }: StorageState): number => {
    const count = project.currentProgram?.segments.length ?? 0;
    const index = [ide.activeSegmentIndex, ide.previousActiveSegmentIndex].find(
        (candidate) => candidate >= 0 && candidate < count
    );
    return index ?? -1;
};

type Target = 'file' | 'latex' | 'md' | null;

/** GH-450: символы вставляются в файл .tex, LaTeX и Markdown. null: курсор не там */
const selectTarget = (state: StorageState): Target => {
    if (selectEditorScreen(state) === 'file') {
        return isLatexTextFilePath(state.ide.activeTextFile ?? '')
            ? 'file'
            : null;
    }
    const type =
        state.project.currentProgram?.segments[selectSegmentIndex(state)]?.type;
    return type === 'latex' || type === 'md' ? type : null;
};

export const usePaletteTarget = () => {
    const store = useStore<StorageState>();
    const target = useSelector(selectTarget);
    const getView = useCallback(
        (): EditorView | null =>
            target === 'file'
                ? getTextFileEditorView()
                : target
                  ? getIdeSegmentEditorView(
                        selectSegmentIndex(store.getState())
                    )
                  : null,
        [store, target]
    );
    return { target, getView };
};
