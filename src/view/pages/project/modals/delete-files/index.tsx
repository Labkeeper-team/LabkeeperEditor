import { useDispatch, useSelector } from 'react-redux';
import './style.scss';
import { Button } from '../../../../components/button';
import { Typography } from '../../../../components/typography';
import { Modal } from '../../../../components/modal';
import { AppDispatch, StorageState } from '../../../../store';
import { useDictionary } from '../../../../store/selectors/translations.ts';
import { controller } from '../../../../../main.tsx';
import { FileIcon } from '../../../../icons';
import { isFileLinkedInProgram } from '../../../../../viewModel/utils/fileLinks.ts';

export const DeleteFilesModal = () => {
    const dispatch = useDispatch<AppDispatch>();
    const dictionary = useSelector(useDictionary);
    const filesToDelete = useSelector(
        (state: StorageState) => state.settings.filesToDelete
    );
    const reason = useSelector(
        (state: StorageState) => state.settings.filesToDeleteReason
    );
    // GH-298: крестик у файла агента спрашивает о файле, который может быть в коде.
    // Окно говорит, как есть: используется файл или нет
    const fileIsUsed = useSelector(
        (state: StorageState) =>
            reason === 'agent_files' &&
            (filesToDelete ?? []).some((file) =>
                isFileLinkedInProgram(
                    state.project.currentProgram,
                    file.fileName
                )
            )
    );
    const getFilesRequestState = useSelector(
        (state: StorageState) => state.ide.getFilesRequestState
    );
    const isDeleting = getFilesRequestState === 'loading';
    const texts = dictionary.delete_files_modal;
    const askedByAgentFiles = reason === 'agent_files';

    const onClose = () => {
        dispatch(controller.onDeleteFilesCancelRequest());
    };

    const onConfirm = () => {
        dispatch(controller.onDeleteFilesConfirmRequest());
    };

    const show = (filesToDelete?.length ?? 0) > 0;

    return (
        <Modal showModal={show} onClose={onClose}>
            <div className="delete-files-modal">
                <Typography
                    type="h2"
                    text={askedByAgentFiles ? texts.agent_title : texts.title}
                    color="#0d0d0d"
                />
                <div className="delete-files-list">
                    {filesToDelete?.map((f, index) => (
                        <div className="delete-files-item" key={index}>
                            <span className="delete-files-item__icon">
                                <FileIcon />
                            </span>
                            <span className="delete-files-item__name">
                                {f.fileName}
                            </span>
                        </div>
                    ))}
                </div>
                {askedByAgentFiles ? (
                    <p
                        className="delete-files-explanation"
                        data-testid="delete-files-explanation"
                    >
                        {fileIsUsed
                            ? texts.agent_file_used
                            : texts.agent_file_unused}{' '}
                        {texts.agent_irreversible}
                    </p>
                ) : null}
                <div className="delete-files-actions">
                    <Button
                        rounded
                        color="blue"
                        minimize={false}
                        title={
                            askedByAgentFiles ? texts.delete : dictionary.yes
                        }
                        disabled={isDeleting}
                        titleIcon={
                            isDeleting
                                ? () => (
                                      <span className="delete-files-spinner" />
                                  )
                                : undefined
                        }
                        onPress={onConfirm}
                    />
                    <Button
                        rounded
                        color="gray"
                        minimize={false}
                        title={askedByAgentFiles ? texts.cancel : dictionary.no}
                        disabled={isDeleting}
                        onPress={onClose}
                    />
                </div>
            </div>
        </Modal>
    );
};
