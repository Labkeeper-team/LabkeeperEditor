import { Fragment, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import classNames from 'classnames';
import { AppDispatch, StorageState } from '../../../../store';
import { controller } from '../../../../../main.tsx';
import { useDictionary } from '../../../../store/selectors/translations.ts';
import {
    selectCanEditProject,
    selectMainFile,
    useCurrentProgram,
} from '../../../../store/selectors/program.ts';
import { InfoIcon, WarningIcon } from '../../../../icons';
import { canBeMainFile } from '../../../../../viewModel/utils/entryPoint.ts';
import {
    segmentsHaveOwnDocument,
    splitTexDocument,
    texEntryNoteKind,
    texIncludeLine,
} from '../../../../../viewModel/utils/texEntryPoint.ts';

const BEGIN_DOCUMENT = '\\begin{document}';
const DOCUMENT_CLASS = '\\documentclass';

/** Текст словаря, где {input}, {begin} и {class} показываются кодом */
const withCode = (text: string, input: string) =>
    text.split(/(\{input\}|\{begin\}|\{class\})/).map((part, index) =>
        part === '{input}' || part === '{begin}' || part === '{class}' ? (
            <code key={index} className="tex-entry-note__code">
                {part === '{input}'
                    ? input
                    : part === '{begin}'
                      ? BEGIN_DOCUMENT
                      : DOCUMENT_CLASS}
            </code>
        ) : (
            <Fragment key={index}>{part}</Fragment>
        )
    );

/**
 * GH-246: полоса над файлом .tex для новичка, который правит файл и не
 * понимает, почему PDF не меняется. GH-401: файл предлагаем сделать главным, а
 * часть документа ещё и подключить к сегментам
 */
export const TexEntryNote = ({ file }: { file: string }) => {
    const dispatch = useDispatch<AppDispatch>();
    const dictionary = useSelector(useDictionary);
    const program = useSelector(useCurrentProgram);
    const mainFile = useSelector(selectMainFile);
    const isLatexMode = useSelector(
        (state: StorageState) => state.project.mode === 'latex'
    );
    const canEdit = useSelector(selectCanEditProject);
    const fileText = useSelector(
        (state: StorageState) => state.ide.textFileContent
    );

    const kind = useMemo(
        () =>
            texEntryNoteKind(program?.segments ?? [], mainFile, file, fileText),
        [program, mainFile, file, fileText]
    );
    // GH-319: перенести документ можно, только если у сегментов нет своей преамбулы.
    // GH-343: и если в файле есть, что переносить: с одним \documentclass без
    // \begin{document} тела нет. Такому файлу свой текст: своего \begin{document}
    // у сегментов может и не быть
    const ownDocument = useMemo(
        () => segmentsHaveOwnDocument(program?.segments ?? []),
        [program]
    );
    const hasBody = useMemo(
        () => splitTexDocument(fileText) !== null,
        [fileText]
    );
    const canMove = !ownDocument && hasBody;

    // в проекте Markdown LaTeX не компилируется, сегментам там нечего подключать
    if (!isLatexMode || !kind) {
        return null;
    }

    const texts = dictionary.tex_entry_note;
    const input = texIncludeLine(file);
    // у .ltx, .latex и .tikz кнопки нет: главным бывает только .tex
    const canBeMain = canBeMainFile(file);

    return (
        <div
            className={classNames('tex-entry-note', `tex-entry-note--${kind}`)}
            role="note"
        >
            <span className="tex-entry-note__icon" aria-hidden>
                {kind === 'fullDocument' ? <WarningIcon /> : <InfoIcon />}
            </span>
            <span className="tex-entry-note__text">
                {withCode(
                    kind === 'suggestInclude'
                        ? texts.not_included
                        : !canBeMain
                          ? texts.full_document_not_tex
                          : canMove
                            ? texts.full_document
                            : ownDocument
                              ? texts.full_document_conflict
                              : texts.full_document_preamble,
                    input
                )}
            </span>
            {canEdit ? (
                <span className="tex-entry-note__actions">
                    {kind === 'suggestInclude' ? (
                        <button
                            type="button"
                            className="tex-entry-note__action"
                            title={texts.include_hint.replace('{input}', input)}
                            onClick={() =>
                                dispatch(
                                    controller.onIncludeTextFileInSegmentsRequest(
                                        { file }
                                    )
                                )
                            }
                        >
                            {texts.include}
                        </button>
                    ) : null}
                    {canBeMain ? (
                        <button
                            type="button"
                            className="tex-entry-note__action"
                            onClick={() =>
                                dispatch(
                                    controller.onEntryPointSelectedRequest({
                                        fileName: file,
                                        source: 'tex_note',
                                    })
                                )
                            }
                        >
                            {dictionary.entry_point.make_main}
                        </button>
                    ) : null}
                    {kind === 'fullDocument' && canMove ? (
                        <button
                            type="button"
                            className="tex-entry-note__action"
                            title={texts.move_hint.replace('{input}', input)}
                            onClick={() =>
                                dispatch(
                                    controller.onMoveTexDocumentToSegmentsRequest(
                                        { file }
                                    )
                                )
                            }
                        >
                            {texts.move}
                        </button>
                    ) : null}
                </span>
            ) : null}
        </div>
    );
};
