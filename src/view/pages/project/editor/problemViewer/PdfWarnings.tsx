import { useDispatch, useSelector } from 'react-redux';

import { controller } from '../../../../../main.tsx';
import { pdfWarningParts } from '../../../../../viewModel/utils/pdfWarnings.ts';
import { WarningIcon } from '../../../../icons';
import { AppDispatch } from '../../../../store';
import { selectPdfWarnings } from '../../../../store/selectors/program';
import { useDictionary } from '../../../../store/selectors/translations';

/**
 * GH-449: что сервер заметил в собранном PDF. Сборка удалась, и панель сама не
 * раскрывается, поэтому полосы видны и в свёрнутой, как подсказки LaTeX
 */
export const PdfWarnings = () => {
    const dispatch = useDispatch<AppDispatch>();
    const dictionary = useSelector(useDictionary);
    const warnings = useSelector(selectPdfWarnings) ?? [];

    return warnings.map((warning) => (
        <div
            key={warning.code}
            className="problem-viewer-hint"
            role="status"
            data-pdf-warning={warning.code}
        >
            <WarningIcon className="problem-viewer-hint__icon" />
            <span className="problem-viewer-hint__text">
                {pdfWarningParts(warning, dictionary).map((part, index) =>
                    part.kind === 'place' ? (
                        <button
                            key={index}
                            type="button"
                            className="problem-viewer-hint__place"
                            onClick={() =>
                                dispatch(
                                    controller.onPdfWarningPlaceClickedRequest(
                                        part.place
                                    )
                                )
                            }
                        >
                            {part.text}
                        </button>
                    ) : part.kind === 'code' ? (
                        <code key={index} className="problem-viewer-hint__code">
                            {part.text}
                        </code>
                    ) : (
                        part.text
                    )
                )}
            </span>
        </div>
    ));
};
