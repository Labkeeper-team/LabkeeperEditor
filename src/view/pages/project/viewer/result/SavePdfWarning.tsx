import { useDispatch, useSelector } from 'react-redux';

import { Modal } from '../../../../components/modal';
import { Button } from '../../../../components/button';
import { AppDispatch, StorageState } from '../../../../store';
import { useDictionary } from '../../../../store/selectors/translations';
import {
    useCompiledErrors,
    useIsProjectReadonly,
} from '../../../../store/selectors/program';
import {
    setExpandProblemViewer,
    setMobileView,
} from '../../../../store/slices/settings';
import { controller } from '../../../../../main.tsx';
import { useAgentModeNavigation } from '../../../../hooks/useAgentMode';
import { Events } from '../../../../../model/service/ObserverService.ts';
import {
    describeCompileError,
    describeErrorGroup,
    describeErrorLine,
    groupCompileErrors,
} from '../../../../../viewModel/utils/compileErrors.ts';

export type SavePdfWarningAction =
    'save' | 'show_errors' | 'fix_with_agent' | 'dismissed';

/**
 * GH-315: PDF собрался, но сборка была с ошибками, и в нём может не быть
 * рисунка или шапки. Особенно на телефоне, где панели ошибок рядом с PDF нет,
 * его скачивали и уходили. Перед сохранением окно говорит об ошибках и
 * показывает первую, как в панели ошибок
 */
export const SavePdfWarning = ({
    show,
    onSave,
    onClose,
}: {
    show: boolean;
    onSave: () => void;
    onClose: () => void;
}) => {
    const dispatch = useDispatch<AppDispatch>();
    const dictionary = useSelector(useDictionary);
    const errors = useSelector(useCompiledErrors) ?? [];
    const isReadonly = useSelector(useIsProjectReadonly);
    const mode = useSelector((state: StorageState) => state.project.mode);
    const texts = dictionary.save_pdf_warning;
    const { isAgentMode, leaveAgentMode } = useAgentModeNavigation();

    const firstGroup = groupCompileErrors(errors)[0];
    const firstError = firstGroup?.errors[0];
    const place = firstGroup
        ? [
              describeErrorGroup(firstGroup, dictionary),
              firstError
                  ? describeErrorLine(firstError.payload, dictionary)
                  : '',
          ]
              .filter(Boolean)
              .join(', ')
        : '';

    const finish = (action: SavePdfWarningAction) => {
        controller.trackUiEvent(Events.EVENT_SAVE_PDF_WARNING, {
            action,
            error_count: errors.length,
            mode,
        });
        onClose();
    };

    return (
        <Modal showModal={show} onClose={() => finish('dismissed')}>
            <div
                className="save-pdf-warning"
                role="alertdialog"
                aria-labelledby="save-pdf-warning-title"
            >
                <h2
                    id="save-pdf-warning-title"
                    className="save-pdf-warning__title"
                >
                    {texts.title.replace('{count}', String(errors.length))}
                </h2>
                {firstError ? (
                    <div className="save-pdf-warning__error">
                        <span className="save-pdf-warning__label">
                            {texts.first_error}
                            {place ? ` (${place})` : ''}
                        </span>
                        <code className="save-pdf-warning__message">
                            {describeCompileError(firstError, dictionary)}
                        </code>
                    </div>
                ) : null}
                <div className="save-pdf-warning__actions">
                    <Button
                        rounded
                        color="blue"
                        minimize={false}
                        title={texts.show_errors}
                        onPress={() => {
                            finish('show_errors');
                            // в агентском режиме панели ошибок нет: она в полном редакторе
                            if (isAgentMode) {
                                leaveAgentMode('save_pdf_warning');
                            }
                            // на телефоне ошибки живут на экране кода
                            dispatch(setExpandProblemViewer(true));
                            dispatch(setMobileView('editor'));
                        }}
                    />
                    {isReadonly ? null : (
                        <Button
                            rounded
                            color="gray"
                            minimize={false}
                            title={texts.fix_with_agent}
                            onPress={() => {
                                finish('fix_with_agent');
                                // GH-374: кнопка обещает исправление, запрос уходит сразу
                                dispatch(
                                    controller.onFixErrorsWithAgentRequest()
                                );
                            }}
                        />
                    )}
                    <Button
                        rounded
                        color="gray"
                        minimize={false}
                        title={texts.save_anyway}
                        onPress={() => {
                            finish('save');
                            onSave();
                        }}
                    />
                </div>
            </div>
        </Modal>
    );
};
