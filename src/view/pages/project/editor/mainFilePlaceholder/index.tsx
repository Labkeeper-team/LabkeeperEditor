import { useDispatch, useSelector } from 'react-redux';

import { controller } from '../../../../../main.tsx';
import { HunkGlobalButtons } from '../../../../components/hunkGlobalButtons';
import { AppDispatch } from '../../../../store';
import {
    selectEditorScreen,
    selectMainFile,
} from '../../../../store/selectors/program';
import { useDictionary } from '../../../../store/selectors/translations';
import { CloneProjectButton } from '../../cloneProjectButton';
import { EditorHeaderActions } from '../header/EditorHeaderActions.tsx';
import { FileTitle } from '../header/FileTitle.tsx';
import { FolderButton } from '../header/FolderButton.tsx';
import { RunButton } from '../runButton';
import '../ide/style.scss';
import '../ide/header/style.scss';
import './style.scss';

/**
 * GH-401: место главного файла, пока самого файла на экране нет: он грузится,
 * не загрузился или гостю его не показываем
 */
export const MainFilePlaceholder = () => {
    const dispatch = useDispatch<AppDispatch>();
    const texts = useSelector(useDictionary).entry_point;
    const screen = useSelector(selectEditorScreen);
    const mainFile = useSelector(selectMainFile) ?? '';

    if (screen === 'sign_in') {
        return (
            <div className="ide-container main-file-placeholder">
                <div className="ide-header">
                    <CloneProjectButton />
                </div>
                <div className="main-file-placeholder__body">
                    <p className="main-file-placeholder__text">
                        {texts.sign_in_to_view}
                    </p>
                    <button
                        type="button"
                        className="main-file-placeholder__button main-file-placeholder__button--primary"
                        onClick={() =>
                            dispatch(
                                controller.onAuthButtonClickedRequest(
                                    'main_file'
                                )
                            )
                        }
                    >
                        {texts.sign_in}
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="ide-container main-file-placeholder">
            <div className="ide-header">
                <div className="ide-wrapper">
                    <FolderButton />
                    <FileTitle path={mainFile} />
                </div>
                <EditorHeaderActions />
            </div>
            <div className="ide-flexibility-container">
                {screen === 'main_failed' ? (
                    <div className="main-file-placeholder__body" role="alert">
                        <p className="main-file-placeholder__text">
                            {texts.load_failed.replace(
                                '{file}',
                                () => mainFile
                            )}
                        </p>
                        <div className="main-file-placeholder__buttons">
                            <button
                                type="button"
                                className="main-file-placeholder__button main-file-placeholder__button--primary"
                                onClick={() =>
                                    dispatch(
                                        controller.onMainFileRetryRequest()
                                    )
                                }
                            >
                                {texts.try_again}
                            </button>
                            <button
                                type="button"
                                className="main-file-placeholder__button"
                                onClick={() =>
                                    dispatch(
                                        controller.onSegmentsOpenedRequest()
                                    )
                                }
                            >
                                {texts.open_segments}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="ide-loading-wrapper" aria-hidden>
                        <span className="ide-loading-spinner" />
                    </div>
                )}
                <HunkGlobalButtons />
                <RunButton enableHotkey />
            </div>
        </div>
    );
};
