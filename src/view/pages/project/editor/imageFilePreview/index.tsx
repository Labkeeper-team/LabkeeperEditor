import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { StorageState } from '../../../../store';
import { EditorHeaderActions } from '../header/EditorHeaderActions.tsx';
import { FileTitle } from '../header/FileTitle.tsx';
import { FolderButton } from '../header/FolderButton.tsx';
import '../ide/style.scss';
import '../ide/header/style.scss';
import './style.scss';

export const ImageFilePreview = () => {
    const activeImageFile = useSelector(
        (state: StorageState) => state.ide.activeImageFile
    );
    const files = useSelector((state: StorageState) => state.project.files);

    const file = useMemo(
        () => files.find((item) => item.fileName === activeImageFile),
        [activeImageFile, files]
    );

    if (!activeImageFile || !file) {
        return null;
    }

    const fileLabel = activeImageFile.includes('/')
        ? activeImageFile.slice(activeImageFile.lastIndexOf('/') + 1)
        : activeImageFile;

    return (
        <div className="ide-container">
            <div className="ide-header">
                <div className="ide-wrapper">
                    <FolderButton />
                    <FileTitle path={activeImageFile} />
                </div>
                <EditorHeaderActions />
            </div>
            <div className="ide-flexibility-container image-file-preview-body">
                <img
                    className="image-file-preview-image"
                    src={file.url}
                    alt={fileLabel}
                    draggable={false}
                />
            </div>
        </div>
    );
};
