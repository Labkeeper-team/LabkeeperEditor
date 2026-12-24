import { useDispatch, useSelector } from 'react-redux';

import { controller } from '../../../../../main.tsx';
import { useIsMobile } from '../../../../hooks/useMobile';
import { FolderIcon } from '../../../../icons';
import { AppDispatch } from '../../../../store';
import {
    useCurrentProject,
    useShowFileManager,
} from '../../../../store/selectors/program';
import { useDictionary } from '../../../../store/selectors/translations';
import { hotkeyHint } from '../../hotkeys/hint.ts';

/** Открывает менеджер файлов. На телефоне файлы это отдельный экран, кнопка ни к чему */
export const FolderButton = () => {
    const dispatch = useDispatch<AppDispatch>();
    const dictionary = useSelector(useDictionary);
    const project = useSelector(useCurrentProject);
    const showFileManager = useSelector(useShowFileManager);
    const isMobile = useIsMobile();

    if (!project || showFileManager || isMobile) {
        return null;
    }
    return (
        <div
            className="file-manager-button "
            {...hotkeyHint(
                'file_manager',
                dictionary.hotkeys.actions.file_manager
            )}
            onClick={() => dispatch(controller.onFolderButtonClickedRequest())}
        >
            <FolderIcon />
        </div>
    );
};
