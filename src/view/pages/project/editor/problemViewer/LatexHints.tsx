import { useEffect, useMemo, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { AppDispatch, StorageState } from '../../../../store';
import {
    useCompiledErrors,
    useCurrentProgram,
    useIsProjectReadonly,
} from '../../../../store/selectors/program';
import { useDictionary } from '../../../../store/selectors/translations';
import { controller } from '../../../../../main.tsx';
import { Events } from '../../../../../model/service/ObserverService.ts';
import {
    describeLatexHint,
    detectLatexHints,
} from '../../../../../viewModel/utils/latexHints.ts';
import { latexHeaderFor } from '../ide/segments/latex-boundary-card/latexHeader.ts';

const FIX_LABEL = {
    escape_bracket: 'fix_escape_bracket',
    add_tikz: 'fix_add_tikz',
    add_asbuk_counter: 'fix_add_asbuk_counter',
    wrap_cyrillic_index: 'fix_wrap_cyrillic_index',
    replace_nbsp: 'fix_replace_nbsp',
    renewcommand: 'fix_renewcommand',
    remove_amssymb: 'fix_remove_amssymb',
    ensuremath: 'fix_ensuremath',
    add_cyrillic_encoding: 'fix_add_cyrillic_encoding',
    replace_unicode: 'fix_replace_unicode',
    fix_double_superscript: 'fix_double_superscript',
    fix_listings: 'fix_listings',
    open_files: 'fix_open_files',
    rename_environment: 'fix_rename_environment',
    set_cyrillic_fonts: 'fix_set_cyrillic_fonts',
    use_pdflatex: 'fix_use_pdflatex',
    replace_polyglossia: 'fix_replace_polyglossia',
} as const;

/**
 * GH-316: подсказки к частым ошибкам LaTeX. Полосы видны и при свёрнутой
 * панели, как подсказка XeLaTeX: иначе человек видит только непонятную
 * ошибку. Где можно, кнопка чинит код и собирает документ заново
 */
export const LatexHints = () => {
    const dispatch = useDispatch<AppDispatch>();
    const texts = useSelector(useDictionary).latex_hints;
    const errors = useSelector(useCompiledErrors);
    const program = useSelector(useCurrentProgram);
    const isReadonly = useSelector(useIsProjectReadonly);
    const isLatex = useSelector(
        (state: StorageState) => state.project.mode === 'latex'
    );
    const isCompiling = useSelector(
        (state: StorageState) => state.settings.isCompiling
    );

    const hints = useMemo(
        () =>
            isLatex && program
                ? detectLatexHints({
                      segments: program.segments,
                      errors: errors ?? [],
                      compiler: program.parameters.latexCompiler,
                  })
                : [],
        [isLatex, program, errors]
    );

    // в аналитику каждая подсказка один раз на сборку, а не на каждую букву
    const shown = useRef<{ errors: unknown; kinds: Set<string> }>({
        errors: undefined,
        kinds: new Set(),
    });
    useEffect(() => {
        if (shown.current.errors !== errors) {
            shown.current = { errors, kinds: new Set() };
        }
        for (const hint of hints) {
            if (!shown.current.kinds.has(hint.kind)) {
                shown.current.kinds.add(hint.kind);
                controller.trackUiEvent(Events.EVENT_LATEX_HINT_SHOWN, {
                    kind: hint.kind,
                    error_count: errors?.length ?? 0,
                });
            }
        }
    }, [hints, errors]);

    if (hints.length === 0) {
        return null;
    }

    return (
        <div className="problem-viewer-hints">
            {hints.map((hint) => (
                <div
                    key={hint.kind}
                    className="problem-viewer-hint"
                    role="status"
                    data-hint={hint.kind}
                >
                    <span className="problem-viewer-hint__text">
                        {describeLatexHint(hint, texts)}
                    </span>
                    {hint.fix && !isReadonly ? (
                        <button
                            type="button"
                            className="problem-viewer-hint__fix"
                            disabled={isCompiling}
                            onClick={() =>
                                // GH-328: файла нет в проекте, чинить код нечем: открываем файлы
                                hint.fix === 'open_files'
                                    ? dispatch(
                                          controller.onFolderButtonClickedRequest()
                                      )
                                    : dispatch(
                                          controller.onLatexHintFixRequest({
                                              hint,
                                              header: latexHeaderFor(
                                                  program?.parameters
                                                      .latexCompiler
                                              ),
                                          })
                                      )
                            }
                        >
                            {texts[FIX_LABEL[hint.fix]].replace(
                                '{suggestion}',
                                hint.suggestion ?? ''
                            )}
                        </button>
                    ) : null}
                </div>
            ))}
        </div>
    );
};
