import { useDispatch, useSelector } from 'react-redux';
import './style.scss';
import { useMemo } from 'react';
import { SectorHeader } from '../../../../components/littleSectorHeader';
import classNames from 'classnames';
import { InterfaceTourAnchorClassnames } from '../../../../components/tour/helpers';
import {
    selectPdfWarnings,
    useCompiledErrors,
    useIsProjectReadonly,
} from '../../../../store/selectors/program';
import { colors } from '../../../../styles/colors';
import { useDictionary } from '../../../../store/selectors/translations';
import { groupCompileErrors } from '../../../../../viewModel/utils/compileErrors.ts';
import { ErrorGroupedItem } from './errorGroupItem';
import { AppDispatch, StorageState } from '../../../../store';
import { controller } from '../../../../../main.tsx';
import { hotkeyHint } from '../../hotkeys/hint.ts';
import { XelatexHint } from './XelatexHint.tsx';
import { LatexHints } from './LatexHints.tsx';
import { PdfWarnings } from './PdfWarnings.tsx';

export const ProblemViewer = () => {
    const dispatch = useDispatch<AppDispatch>();
    const errors = useSelector(useCompiledErrors);
    const warningCount = useSelector(selectPdfWarnings)?.length ?? 0;
    const expanded = useSelector(
        (state: StorageState) => state.settings.expandProblemViewer
    );
    const dictionary = useSelector(useDictionary);
    // на чужом проекте чата нет, отправлять ошибки некуда
    const isReadonly = useSelector(useIsProjectReadonly);
    const canSendToAgent = Boolean(errors?.length) && !isReadonly;

    const errorGroupedByLocation = useMemo(
        () => groupCompileErrors(errors),
        [errors]
    );

    return (
        <div
            className={classNames(
                'labkeeper-problem-viewer-container',
                InterfaceTourAnchorClassnames.Problems
            )}
        >
            <SectorHeader
                expanded={expanded}
                onPressExpanded={() =>
                    dispatch(controller.onExpandErrorsClickedRequest())
                }
                actions={
                    canSendToAgent ? (
                        <button
                            type="button"
                            className="problem-viewer-send-to-agent"
                            {...hotkeyHint('send_errors_to_agent')}
                            onClick={() =>
                                dispatch(
                                    controller.onSendErrorsToAgentRequest()
                                )
                            }
                        >
                            {dictionary.agent_chat.send_errors}
                        </button>
                    ) : undefined
                }
                title={
                    <span className="header-problem-title">
                        {dictionary.label_problems}
                        <span
                            style={{
                                color: errors?.length
                                    ? colors.red10
                                    : undefined,
                            }}
                        >
                            ({errors?.length})
                        </span>
                        {warningCount ? (
                            <span className="header-problem-warnings">
                                {dictionary.pdf_warnings.title} ({warningCount})
                            </span>
                        ) : null}
                    </span>
                }
            />
            {/* GH-435: одна прокрутка на всё: длинные подсказки над списком
                ошибок оставляли от редактора узкую полосу */}
            <div className="problem-viewer-body">
                <XelatexHint />
                <LatexHints />
                <PdfWarnings />
                <div
                    className={classNames('problem-list', {
                        'problem-list-container-expanded': expanded,
                    })}
                >
                    {expanded
                        ? errorGroupedByLocation.map((erroGroupItem) => {
                              return (
                                  <ErrorGroupedItem
                                      key={erroGroupItem.key}
                                      segmentId={erroGroupItem.segmentId}
                                      latexFile={erroGroupItem.latexFile}
                                      errors={erroGroupItem.errors}
                                  />
                              );
                          })
                        : null}
                </div>
            </div>
        </div>
    );
};
