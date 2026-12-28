import { useDispatch, useSelector } from 'react-redux';
import './style.scss';
import { IdeHeader } from './header';
import { SegmentsNote } from './SegmentsNote.tsx';
import { AddBlock } from './addBlock';
import { Segments } from './segments';
import { ProjectParameterHunks } from './segments/parameters-hunk';
import {
    useCurrentProgram,
    useIsProjectReadonly,
} from '../../../../store/selectors/program';
import classNames from 'classnames';
import { InterfaceTourAnchorClassnames } from '../../../../components/tour/helpers';

import { AppDispatch, StorageState } from '../../../../store';
import { Button } from '../../../../components/button';
import { controller } from '../../../../../main.tsx';
import { useDictionary } from '../../../../store/selectors/translations.ts';
import { RunButton } from '../runButton';
import { HunkGlobalButtons } from '../../../../components/hunkGlobalButtons';
import { selectDeletedSegmentsByPosition } from '../../../../store/selectors/hunks.ts';

export const Ide = () => {
    /*
    STATE
     */
    const dispatch = useDispatch<AppDispatch>();
    const program = useSelector(useCurrentProgram);
    const isReadonly = useSelector(useIsProjectReadonly);
    const dictionary = useSelector(useDictionary);
    const getProjectRequestState = useSelector(
        (state: StorageState) => state.ide.getProjectRequestState
    );
    // GH-430: владелец без входа видит отказ на своём же проекте: зовём войти
    const isGuestOutside = useSelector(
        (state: StorageState) =>
            state.ide.getProjectRequestState === 'forbidden' &&
            !state.user.isAuthenticated
    );
    // агент удалил последний сегмент: заглушка пустого проекта спрятала бы карточку удаления, а с ней принятие и откат
    const hasDeletedSegments = useSelector(
        (state: StorageState) => selectDeletedSegmentsByPosition(state).size > 0
    );

    return (
        <div className="ide-container">
            <IdeHeader />
            <SegmentsNote />

            <div
                className={classNames('ide-flexibility-container', {
                    [InterfaceTourAnchorClassnames.Ide]: true,
                })}
            >
                {getProjectRequestState === 'loading' ? (
                    <div className="ide-loading-wrapper" aria-hidden>
                        <span className="ide-loading-spinner" />
                    </div>
                ) : getProjectRequestState !== 'ok' &&
                  getProjectRequestState !== 'unknown' ? (
                    <div className="ide-loading-wrapper">
                        <div className="ide-loading-icon-with-text">
                            <span className="ide-loading-warning" />
                            <div className="ide-loading-caption">
                                {(() => {
                                    switch (getProjectRequestState) {
                                        case 'forbidden':
                                            return isGuestOutside
                                                ? dictionary.filemanager.errors
                                                      .closed_project
                                                : dictionary.filemanager.errors
                                                      .notEnoughRights;
                                        case 'not_found':
                                            return dictionary.filemanager.errors
                                                .notFound;
                                        default:
                                            return dictionary.filemanager.errors
                                                .internalError;
                                    }
                                })()}
                            </div>
                            {isGuestOutside ? (
                                <Button
                                    rounded
                                    color="blue"
                                    minimize={false}
                                    title={dictionary.authorization.login}
                                    onPress={() =>
                                        dispatch(
                                            controller.onAuthButtonClickedRequest(
                                                'closed_project'
                                            )
                                        )
                                    }
                                />
                            ) : null}
                        </div>
                    </div>
                ) : !program?.segments.length &&
                  !isReadonly &&
                  !hasDeletedSegments ? (
                    <>
                        {/* GH-284: у пустого документа нет списка сегментов, а правка параметров проекта есть */}
                        <div className="ide-project-parameters">
                            <ProjectParameterHunks />
                        </div>
                        <AddBlock isFirst />
                    </>
                ) : (
                    <Segments />
                )}
                <HunkGlobalButtons />
                <RunButton enableHotkey />
            </div>
        </div>
    );
};
