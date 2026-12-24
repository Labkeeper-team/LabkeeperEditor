import classNames from 'classnames';
import { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { DropdownMenu } from '../../../../components/dropdownMenu';
import { InterfaceTourAnchorClassnames } from '../../../../components/tour/helpers';
import { CodeSettingsIcon } from '../../../../icons';
import { AppDispatch, StorageState } from '../../../../store';
import { selectHasProjectParameterChanges } from '../../../../store/selectors/hunks.ts';
import { useDictionary } from '../../../../store/selectors/translations';
import { requestProjectSettings } from '../../../../store/slices/settings';
import { ProjectSettings } from '../ide/header/settingsButtons/projectSettings';
import '../ide/header/settingsButtons/style.scss';

/**
 * Меню настроек проекта. GH-401: оно нужно не только над сегментами, но и над
 * открытым файлом и в менеджере файлов, когда не открыто ничего
 */
export const ProjectSettingsMenu = () => {
    const dispatch = useDispatch<AppDispatch>();
    const dictionary = useSelector(useDictionary);
    const projectChanged = useSelector(selectHasProjectParameterChanges);
    const showSearch = useSelector(
        (state: StorageState) => state.settings.showSearch
    );
    const requested = useSelector(
        (state: StorageState) => state.settings.projectSettingsRequested
    );
    const onOpenRequestHandled = useCallback(
        () => dispatch(requestProjectSettings(false)),
        [dispatch]
    );

    return (
        <div
            className={classNames(
                'action-button',
                InterfaceTourAnchorClassnames.CodeSettings
            )}
        >
            <DropdownMenu
                icon={
                    <span className="project-settings-icon">
                        <CodeSettingsIcon />
                        {/* GH-284: агент сменил параметры проекта, решение ждёт в меню */}
                        {projectChanged ? (
                            <span
                                className="project-settings-icon__badge"
                                title={
                                    dictionary.hunks.project_parameters_badge
                                }
                                aria-label={
                                    dictionary.hunks.project_parameters_badge
                                }
                                role="status"
                            />
                        ) : null}
                    </span>
                }
                fullScreenOnMobile
                openRequested={requested}
                onOpenRequestHandled={onOpenRequestHandled}
            >
                {showSearch ? null : <ProjectSettings />}
            </DropdownMenu>
        </div>
    );
};
