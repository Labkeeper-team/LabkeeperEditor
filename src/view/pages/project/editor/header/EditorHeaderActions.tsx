import { PropsWithChildren } from 'react';
import { useSelector } from 'react-redux';

import { useIsProjectReadonly } from '../../../../store/selectors/program';
import { CloneProjectButton } from '../../cloneProjectButton';
import { EditorCloseButton } from './EditorCloseButton.tsx';
import { ProjectSettingsMenu } from './ProjectSettingsMenu.tsx';

/** GH-401: правая часть шапки файла и картинки: в чужом проекте вместо настроек «Клонировать» */
export const EditorHeaderActions = ({ children }: PropsWithChildren) => {
    const isReadonly = useSelector(useIsProjectReadonly);
    return (
        <div className="text-file-editor-header-actions">
            {children}
            {isReadonly ? (
                <CloneProjectButton compact />
            ) : (
                <ProjectSettingsMenu />
            )}
            <EditorCloseButton />
        </div>
    );
};
