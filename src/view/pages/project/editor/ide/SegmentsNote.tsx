import { useDispatch, useSelector } from 'react-redux';

import { controller } from '../../../../../main.tsx';
import { isProjectShown } from '../../../../../viewModel/utils/editorScreen.ts';
import { WarningIcon } from '../../../../icons';
import { AppDispatch, StorageState } from '../../../../store';
import {
    selectCanEditProject,
    selectMainFile,
} from '../../../../store/selectors/program';
import { useDictionary } from '../../../../store/selectors/translations';
import '../textFileEditor/style.scss';

/**
 * GH-401: сегменты открыты, а PDF собирается из главного файла. Раньше человек
 * правил сегменты и раз за разом собирал забытый main.tex (GH-292)
 */
export const SegmentsNote = () => {
    const dispatch = useDispatch<AppDispatch>();
    const texts = useSelector(useDictionary).entry_point;
    const mainFile = useSelector(selectMainFile);
    const canEdit = useSelector(selectCanEditProject);

    // проект загружается или не открылся, а в состоянии ещё прежний: полоса
    // была бы о нём, и кнопка меняла бы его
    const projectShown = useSelector(({ ide }: StorageState) =>
        isProjectShown(ide.getProjectRequestState)
    );

    if (!mainFile || !projectShown) {
        return null;
    }
    return (
        <div className="tex-entry-note tex-entry-note--segments" role="note">
            <span className="tex-entry-note__icon" aria-hidden>
                <WarningIcon />
            </span>
            <span className="tex-entry-note__text">
                {texts.segments_note.replace('{file}', () => mainFile)}
            </span>
            <span className="tex-entry-note__actions">
                <button
                    type="button"
                    className="tex-entry-note__action"
                    onClick={() => dispatch(controller.onMainScreenRequest())}
                >
                    {texts.open_file}
                </button>
                {canEdit ? (
                    <button
                        type="button"
                        className="tex-entry-note__action"
                        onClick={() =>
                            dispatch(
                                controller.onEntryPointSelectedRequest({
                                    fileName: null,
                                    source: 'segments_note',
                                })
                            )
                        }
                    >
                        {texts.build_segments}
                    </button>
                ) : null}
            </span>
        </div>
    );
};
