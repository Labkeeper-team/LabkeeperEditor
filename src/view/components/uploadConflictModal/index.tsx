import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { Modal } from '../modal';
import { Typography } from '../typography';
import { Button } from '../button';
import { colors } from '../../styles/colors';
import { useDictionary } from '../../store/selectors/translations';
import { AppDispatch, StorageState } from '../../store';
import { controller } from '../../../main.tsx';
import type { UploadConflictDecision } from '../../../viewModel/repository';
import './style.scss';

/**
 * GH-394: загружаемый файл с занятым именем. Раньше он молча становился
 * копией part(1).tex, и \input продолжал брать старый файл
 */
export const UploadConflictModal = () => {
    const dispatch = useDispatch<AppDispatch>();
    const conflict = useSelector(
        (state: StorageState) => state.settings.uploadConflict
    );
    const texts = useSelector(useDictionary).upload_conflict;
    const projectId = useSelector(
        (state: StorageState) => state.project.project?.projectId
    );
    const answer = (decision: UploadConflictDecision) =>
        dispatch(controller.onUploadConflictAnsweredRequest(decision));
    const foreign = Boolean(conflict) && conflict?.projectId !== projectId;
    // открыт другой проект: вопрос о файле прежнего снимается сам
    useEffect(() => {
        if (foreign) {
            void dispatch(controller.onUploadConflictAnsweredRequest('cancel'));
        }
    }, [dispatch, foreign]);
    if (!conflict || foreign) {
        return null;
    }
    const name = conflict.fileName.slice(
        conflict.fileName.lastIndexOf('/') + 1
    );
    const copy = conflict.copyName.slice(
        conflict.copyName.lastIndexOf('/') + 1
    );
    return (
        <Modal
            showModal
            onClose={() => answer('cancel')}
            containerClassName="upload-conflict-modal-container"
        >
            <div
                className="upload-conflict-modal"
                role="alertdialog"
                aria-label={texts.title.replace('{file}', name)}
            >
                <Typography
                    text={texts.title.replace('{file}', name)}
                    type="h2"
                    color={colors.gray10}
                />
                <p className="upload-conflict-modal__text">
                    {(conflict.heldByAgent
                        ? texts.held
                        : texts.question
                    ).replace('{copy}', copy)}
                </p>
                <div className="upload-conflict-modal__actions">
                    {conflict.heldByAgent ? null : (
                        <Button
                            classname="upload-conflict-modal__button"
                            onPress={() => answer('replace')}
                            title={texts.replace}
                            color="blue"
                            rounded
                            minimize={false}
                        />
                    )}
                    {!conflict.heldByAgent && conflict.remaining > 1 ? (
                        <Button
                            classname="upload-conflict-modal__button"
                            onPress={() => answer('replace_all')}
                            title={texts.replace_all.replace(
                                '{count}',
                                String(conflict.remaining)
                            )}
                            color="blue"
                            rounded
                            minimize={false}
                        />
                    ) : null}
                    <Button
                        classname="upload-conflict-modal__button"
                        onPress={() => answer('copy')}
                        title={texts.copy}
                        color={conflict.heldByAgent ? 'blue' : 'gray'}
                        rounded
                        minimize={false}
                    />
                    <Button
                        classname="upload-conflict-modal__button"
                        onPress={() => answer('cancel')}
                        title={texts.cancel}
                        color="gray"
                        rounded
                        minimize={false}
                    />
                </div>
            </div>
        </Modal>
    );
};
