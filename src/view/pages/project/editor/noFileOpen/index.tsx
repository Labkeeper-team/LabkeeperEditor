import { HunkGlobalButtons } from '../../../../components/hunkGlobalButtons';
import { FileManager } from '../../fileManager';
import { RunButton } from '../runButton';
import '../ide/style.scss';
import './style.scss';

/**
 * GH-401: ничего не открыто: менеджер файлов на всю левую половину, а снизу то
 * же, что под сегментами. Только на компьютере: на телефоне вместо пустого
 * редактора показываются файлы
 */
export const NoFileOpen = () => (
    <div className="ide-container no-file-open">
        <FileManager fill />
        <div className="no-file-open__footer">
            <HunkGlobalButtons />
            <RunButton enableHotkey />
        </div>
    </div>
);
