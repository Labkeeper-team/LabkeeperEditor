import { useSelector } from 'react-redux';
import './style.scss';
import { AddBlock } from '../addBlock';
import { HistoryButtons } from './historyButtons';
import {
    useCurrentProgram,
    useIsProjectReadonly,
} from '../../../../../store/selectors/program';
import { SettingsButton } from './settingsButtons';
import { StorageState } from '../../../../../store';
import { useIsMobile } from '../../../../../hooks/useMobile';
import { SynctexButton } from '../../../syncButtons';
import { CloneProjectButton } from '../../../cloneProjectButton';
import { FolderButton } from '../../header/FolderButton.tsx';
import { EditorCloseButton } from '../../header/EditorCloseButton.tsx';

export const IdeHeader = () => {
    const program = useSelector(useCurrentProgram);
    const isReadonly = useSelector(useIsProjectReadonly);
    const isMobile = useIsMobile();
    // GH-401: сегменты закрываются, когда вместо них есть что показать: у гостя
    // и в документе без проекта менеджера файлов нет
    const canClose = useSelector(
        (state: StorageState) =>
            state.user.isAuthenticated &&
            Boolean(state.project.project) &&
            state.ide.getProjectRequestState === 'ok'
    );

    return (
        <div className="ide-header">
            <div className="ide-wrapper">
                <FolderButton />
                {!isReadonly && <HistoryButtons />}
                {isMobile ? <SynctexButton direction="toPdf" /> : null}
            </div>
            {program?.segments.length && !isReadonly ? (
                <AddBlock isFirst={false} />
            ) : isReadonly ? null : (
                <div />
            )}
            <div className="ide-header__right">
                {isReadonly ? <CloneProjectButton /> : <SettingsButton />}
                {canClose ? <EditorCloseButton /> : null}
            </div>
        </div>
    );
};
