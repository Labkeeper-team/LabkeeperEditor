import { useDispatch, useSelector } from 'react-redux';

import { controller } from '../../../../../main.tsx';
import { EXPORT_MANIFEST_FILE_NAME } from '../../../../../model/domain.ts';
import { isExportManifestName } from '../../../../../viewModel/utils/entryPoint.ts';
import { WarningIcon } from '../../../../icons';
import { AppDispatch } from '../../../../store';
import { selectCanEditProject } from '../../../../store/selectors/program.ts';
import { useDictionary } from '../../../../store/selectors/translations.ts';

/**
 * GH-445: свой project.json мог лечь в проект раньше или от агента. О том, что
 * архив с ним не собрать, говорим сразу, а не ошибкой при экспорте
 */
export const ReservedNameNote = ({ file }: { file: string }) => {
    const dispatch = useDispatch<AppDispatch>();
    const texts = useSelector(useDictionary).project_export;
    const canEdit = useSelector(selectCanEditProject);

    if (!isExportManifestName(file)) {
        return null;
    }

    const [before, after] = texts.manifest_name_note.split('{file}');
    return (
        <div
            className="tex-entry-note tex-entry-note--reservedName"
            role="note"
        >
            <span className="tex-entry-note__icon" aria-hidden>
                <WarningIcon />
            </span>
            <span className="tex-entry-note__text">
                {before}
                <code className="tex-entry-note__code">
                    {EXPORT_MANIFEST_FILE_NAME}
                </code>
                {after}
            </span>
            {canEdit ? (
                <button
                    type="button"
                    className="tex-entry-note__action"
                    onClick={() =>
                        dispatch(controller.onReservedNameFreedRequest(file))
                    }
                >
                    {texts.manifest_rename}
                </button>
            ) : null}
        </div>
    );
};
