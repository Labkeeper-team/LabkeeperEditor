import { useDispatch, useSelector } from 'react-redux';

import { controller } from '../../../../main.tsx';
import { SEGMENTS_FILE_NAME } from '../../../../model/domain.ts';
import { DropdownMenu } from '../../../components/dropdownMenu';
import { useIsMobile } from '../../../hooks/useMobile';
import { FileIcon } from '../../../icons';
import { AppDispatch, StorageState } from '../../../store';
import {
    selectEditorScreen,
    selectMainFile,
    useIsProjectReadonly,
} from '../../../store/selectors/program.ts';
import {
    setMobileView,
    setShoFileManager,
} from '../../../store/slices/settings';
import { MainFileMark } from './MainFileMark.tsx';
import { MakeMainMenuItem } from './MakeMainMenuItem.tsx';

/**
 * GH-401: сегменты проекта строкой среди файлов. Это не настоящий файл: его
 * нельзя скачать, удалить или переименовать, а нажатие открывает сегменты
 */
export const SegmentsRow = () => {
    const dispatch = useDispatch<AppDispatch>();
    const isMobile = useIsMobile();
    const isReadonly = useSelector(useIsProjectReadonly);
    const isLatex = useSelector(
        (state: StorageState) => state.project.mode === 'latex'
    );
    const hasMainFile = useSelector(selectMainFile) !== null;
    const nothingOpen = useSelector(
        (state: StorageState) => selectEditorScreen(state) === 'none'
    );

    const open = () => {
        // менеджер, стоявший на месте редактора, сужается до обычной колонки
        if (nothingOpen) {
            dispatch(setShoFileManager(true));
        }
        dispatch(controller.onSegmentsOpenedRequest());
        if (isMobile) {
            dispatch(setMobileView('editor'));
        }
    };

    return (
        <div
            className="tree-row tree-row-segments"
            data-segments-row
            role="button"
            tabIndex={0}
            onClick={open}
            onKeyDown={(event) => {
                if (
                    event.target === event.currentTarget &&
                    (event.key === 'Enter' || event.key === ' ')
                ) {
                    event.preventDefault();
                    open();
                }
            }}
        >
            <span className="tree-toggle-placeholder" />
            <FileIcon className="tree-file-icon" />
            <div className="tree-row-label">{SEGMENTS_FILE_NAME}</div>
            {isLatex && !hasMainFile ? <MainFileMark /> : null}
            {isLatex && hasMainFile && !isReadonly ? (
                <div onClick={(event) => event.stopPropagation()}>
                    <DropdownMenu fullScreenOnMobile>
                        <MakeMainMenuItem fileName={null} />
                    </DropdownMenu>
                </div>
            ) : (
                <span className="tree-menu-spacer" />
            )}
        </div>
    );
};
