import classNames from 'classnames';
import { useDispatch, useSelector } from 'react-redux';
import { useCurrentProgram } from '../../../../../../../store/selectors/program';

import './style.scss';
import { Typography } from '../../../../../../../components/typography';
import { colors } from '../../../../../../../styles/colors';
import { Radio } from '../../../../../../../components/radiobutton';
import { useDictionary } from '../../../../../../../store/selectors/translations';
import { AppDispatch, StorageState } from '../../../../../../../store';
import { controller } from '../../../../../../../../main.tsx';
import {
    LatexCompiler,
    ProgramRoundStrategy,
    ProjectExportFormat,
    ProjectType,
} from '../../../../../../../../model/domain.ts';
import { useAgentModeNavigation } from '../../../../../../../hooks/useAgentMode';
import {
    selectMainFile,
    useIsProjectReadonly,
} from '../../../../../../../store/selectors/program';
import { EntryPointSettings } from './EntryPointSettings.tsx';
import { useIsMobile } from '../../../../../../../hooks/useMobile';
import { HintTooltip } from '../../../../../../../components/hintTooltip';
import { ProjectParameterHunks } from '../../../segments/parameters-hunk';
import { ROUND_STRATEGY_LABELS } from '../../../segments/parameters-hunk/roundStrategyLabels.ts';

const EXPORT_HINT_TOOLTIP_ID = 'project-export-hint';
const LATEX_COMPILER_HINT_TOOLTIP_ID = 'project-latex-compiler-hint';

// GH-297: в меню все режимы, которые может поставить агент; id прежних пунктов не менялись
const ROUND_STRATEGY_OPTIONS: { strategy: ProgramRoundStrategy; id: string }[] =
    [
        { strategy: 'noRound', id: 'noRound' },
        { strategy: 'oneDigit', id: 'oneDigit' },
        { strategy: 'twoDigits', id: 'twoDigits' },
        { strategy: 'threeDigits', id: 'threeDigits' },
        { strategy: 'fiveDigits', id: 'fixedNumber' },
        { strategy: 'firstMeaningDigit', id: 'firstMeaningDigit' },
        { strategy: 'twoMeaningDigits', id: 'twoMeaningDigits' },
        { strategy: 'threeMeaningDigits', id: 'threeMeaningDigits' },
    ];

const LATEX_COMPILERS: LatexCompiler[] = ['pdflatex', 'xelatex'];
// у программ, сохранённых до выбора движка, поля нет: сервер собирает их pdflatex
const DEFAULT_LATEX_COMPILER: LatexCompiler = 'pdflatex';

const EXPORT_FORMATS: {
    format: ProjectExportFormat;
    title: 'labkeeper' | 'tex';
    hint: 'labkeeper_hint' | 'tex_hint';
}[] = [
    { format: 'labkeeper', title: 'labkeeper', hint: 'labkeeper_hint' },
    { format: 'tex', title: 'tex', hint: 'tex_hint' },
];

// GH-241: в LaTeX сервер выгружает только проект LaTeX, а Markdown нет
const exportFormatsFor = (mode: ProjectType) =>
    mode === 'markdown'
        ? EXPORT_FORMATS.filter(({ format }) => format !== 'tex')
        : EXPORT_FORMATS;

export const ProjectSettings = () => {
    const activeProgram = useSelector(useCurrentProgram);
    const dictionary = useSelector(useDictionary);
    const mode = useSelector((state: StorageState) => state.project.mode);

    const isReadonly = useSelector(useIsProjectReadonly);
    const exporting = useSelector(
        (state: StorageState) => state.settings.exportingProject
    );
    const isMobile = useIsMobile();
    const { enterAgentMode } = useAgentModeNavigation();

    const mainFile = useSelector(selectMainFile);
    const exportHint = (hint: 'labkeeper_hint' | 'tex_hint') =>
        // GH-401: с главным файлом main.tex из сегментов в архиве нет
        hint === 'tex_hint' && mainFile
            ? dictionary.project_export.tex_main_hint.replace(
                  '{file}',
                  () => mainFile
              )
            : dictionary.project_export[hint];

    const dispatch = useDispatch<AppDispatch>();
    const onTypeChange = (projectType: ProjectType) => {
        dispatch(
            controller.onProjectModeChangeRequest({
                type: projectType,
            })
        );
    };

    return (
        <div className="project-settings-dropdown">
            {/* GH-284: точка на кнопке ведёт сюда: правку агента видно рядом с самими параметрами */}
            {isReadonly ? null : <ProjectParameterHunks />}
            <Typography
                type="body-large"
                text={dictionary.viewer.mode.label}
                color={colors.gray10}
            />
            <div className="project-settings-dropdown__section">
                <Radio
                    id="markdown"
                    checked={mode === 'markdown'}
                    onChange={() => onTypeChange('markdown')}
                    title={dictionary.viewer.mode.markdown}
                />
                <Radio
                    id="latex"
                    checked={mode === 'latex'}
                    onChange={() => onTypeChange('latex')}
                    title={dictionary.viewer.mode.latex}
                />
            </div>
            <EntryPointSettings />
            <Typography
                type="body-large"
                text={dictionary.rounding_mode.label}
                color={colors.gray10}
            />
            <div className="project-settings-dropdown__section">
                {ROUND_STRATEGY_OPTIONS.map(({ strategy, id }) => (
                    <Radio
                        key={strategy}
                        id={id}
                        checked={
                            activeProgram?.parameters.roundStrategy === strategy
                        }
                        onChange={() =>
                            dispatch(
                                controller.onRoundStrategySetRequest({
                                    strategy,
                                })
                            )
                        }
                        title={
                            dictionary.rounding_mode[
                                ROUND_STRATEGY_LABELS[strategy]
                            ]
                        }
                    />
                ))}
            </div>
            {/* Labkeeper-team/LabkeeperServer#669: markdown-проект PDF не собирает, движок ему не нужен */}
            {mode === 'latex' ? (
                <>
                    <Typography
                        type="body-large"
                        text={dictionary.latex_compiler.label}
                        color={colors.gray10}
                    />
                    {/* радиокнопки, как у типа проекта и округления: выпадающий список внутри меню наезжал на экспорт */}
                    <div
                        className="project-settings-dropdown__section project-latex-compiler"
                        data-testid="project-latex-compiler"
                    >
                        {LATEX_COMPILERS.map((compiler) => (
                            // на компьютере зачем нужен движок, всплывает; на телефоне наведения нет — текст под пунктом
                            <div
                                key={compiler}
                                className="project-latex-compiler__option"
                                data-latex-compiler={compiler}
                                data-tooltip-content={
                                    isMobile
                                        ? undefined
                                        : dictionary.latex_compiler[
                                              `${compiler}_hint`
                                          ]
                                }
                                data-tooltip-id={
                                    isMobile
                                        ? undefined
                                        : LATEX_COMPILER_HINT_TOOLTIP_ID
                                }
                            >
                                <Radio
                                    id={`latex-compiler-${compiler}`}
                                    checked={
                                        (activeProgram?.parameters
                                            .latexCompiler ??
                                            DEFAULT_LATEX_COMPILER) === compiler
                                    }
                                    onChange={() =>
                                        dispatch(
                                            controller.onLatexCompilerSetRequest(
                                                { compiler }
                                            )
                                        )
                                    }
                                    title={dictionary.latex_compiler[compiler]}
                                />
                                {isMobile ? (
                                    <small className="project-latex-compiler__hint">
                                        {
                                            dictionary.latex_compiler[
                                                `${compiler}_hint`
                                            ]
                                        }
                                    </small>
                                ) : null}
                            </div>
                        ))}
                        {isMobile ? null : (
                            <HintTooltip
                                id={LATEX_COMPILER_HINT_TOOLTIP_ID}
                                isMobile={false}
                                place="right"
                                variant="dark"
                                maxWidth={300}
                            />
                        )}
                    </div>
                </>
            ) : null}
            {/* GH-211: у каждого формата описание, что окажется в архиве */}
            <Typography
                type="body-large"
                text={dictionary.project_export.label}
                color={colors.gray10}
            />
            <div className="project-settings-dropdown__section project-export">
                {exportFormatsFor(mode).map(({ format, title, hint }) => (
                    <button
                        key={format}
                        type="button"
                        className={classNames('project-export__option', {
                            'project-export__option--busy':
                                exporting === format,
                        })}
                        data-export-format={format}
                        // на компьютере описание всплывает, чтобы кнопки не занимали полменю
                        data-tooltip-content={
                            isMobile ? undefined : exportHint(hint)
                        }
                        data-tooltip-id={
                            isMobile ? undefined : EXPORT_HINT_TOOLTIP_ID
                        }
                        disabled={exporting !== null}
                        onClick={() =>
                            dispatch(controller.onExportProjectRequest(format))
                        }
                    >
                        <strong className="project-export__title">
                            {exporting === format
                                ? dictionary.project_export.preparing
                                : dictionary.project_export[title]}
                        </strong>
                        {/* на телефоне наведения нет, а меню во весь экран: описание прямо под названием */}
                        {isMobile ? (
                            <small className="project-export__hint">
                                {exportHint(hint)}
                            </small>
                        ) : null}
                    </button>
                ))}
                {isMobile ? null : (
                    <HintTooltip
                        id={EXPORT_HINT_TOOLTIP_ID}
                        isMobile={false}
                        place="right"
                        // тёмная, как подсказки с сочетаниями: светлая сливается с редактором
                        variant="dark"
                        maxWidth={300}
                    />
                )}
            </div>
            {/* на чужом проекте агента запускать некуда, как и на вкладке агента.
                GH-279: на телефоне режима нет, агент там отдельный экран */}
            {isReadonly || isMobile ? null : (
                <button
                    type="button"
                    className="project-settings-dropdown__agent-mode"
                    title={dictionary.agent_mode.enter_hint}
                    onClick={() => enterAgentMode('project_settings')}
                >
                    {dictionary.agent_mode.enter}
                </button>
            )}
        </div>
    );
};
