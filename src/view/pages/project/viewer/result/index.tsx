import { useDispatch, useSelector } from 'react-redux';

import './style.scss';
import { EmptyResultContainer } from './empty';
import { ViewResult } from './view';
import { PdfResultViewer } from './pdf';
import { Button } from '../../../../components/button';
import { SavePdfIcon } from '../../../../icons';
import { InterfaceTourAnchorClassnames } from '../../../../components/tour/helpers';
import {
    useCompiledErrors,
    useCompiledSuccesInfo,
    useCurrentFullProject,
} from '../../../../store/selectors/program';
import { useReactToPrint } from 'react-to-print';
import { useRef, useState } from 'react';
import { SavePdfWarning } from './SavePdfWarning.tsx';
import { useDictionary } from '../../../../store/selectors/translations';
import { AppDispatch, StorageState } from '../../../../store';
import { controller } from '../../../../../main.tsx';
import { Events } from '../../../../../model/service/ObserverService.ts';

declare global {
    interface Window {
        MathJax: {
            typesetPromise: (elements: NodeListOf<Element>) => Promise<void>;
        };
    }
}

export const Result = () => {
    const dispatch = useDispatch<AppDispatch>();
    const compileResult = useSelector(useCompiledSuccesInfo);
    const { project: currentProject, pdfUri } = useSelector(
        useCurrentFullProject
    );
    const mode = useSelector((state: StorageState) => state.project.mode);
    const dictionary = useSelector(useDictionary);
    const isSaveToPdfDisabled =
        mode === 'latex'
            ? !pdfUri
            : compileResult === undefined ||
              compileResult.segments === undefined ||
              compileResult.segments.length === 0;

    const contentRef = useRef<HTMLDivElement>(null);
    const reactToPrintFn = useReactToPrint({
        contentRef: contentRef,
        documentTitle: currentProject?.title,
    });

    const compileErrors = useSelector(useCompiledErrors);
    const [warningShown, setWarningShown] = useState(false);

    // GH-315: после сборки с ошибками сначала предупреждаем, что документ может быть неполным
    const onPress = () => {
        if (compileErrors?.length) {
            controller.trackUiEvent(Events.EVENT_SAVE_PDF_WARNING, {
                action: 'shown',
                error_count: compileErrors.length,
                mode,
            });
            setWarningShown(true);
            return;
        }
        save();
    };

    const save = () => {
        if (mode === 'latex') {
            if (!pdfUri) {
                return;
            }
            dispatch(controller.onPrintButtonPressedRequest('download'));
            fetch(pdfUri)
                .then((res) => res.blob())
                .then((blob) => {
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = `result.pdf`;
                    a.click();
                });
            return;
        }
        dispatch(controller.onPrintButtonPressedRequest('print'));
        const isMobile =
            /Android|iPhone|iPad|iPod|Opera Mini|IEMobile|WPDesktop/i.test(
                navigator.userAgent
            );

        if (isMobile) {
            setTimeout(async () => {
                const mathElements =
                    document.querySelectorAll('#compile-result');
                await window.MathJax.typesetPromise(mathElements);

                const content = contentRef.current;
                if (!content) return;

                const newWindow = window.open(
                    '',
                    '_blank',
                    'width=800,height=600'
                );
                if (!newWindow) return;
                const collectStyles = () => {
                    const links = Array.from(
                        document.querySelectorAll('link[rel="stylesheet"]')
                    );
                    const styles = Array.from(
                        document.querySelectorAll('style')
                    );

                    const linkTags = links
                        .map(
                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                            (link: any) =>
                                `<link rel="stylesheet" href="${link.href}" />`
                        )
                        .join('\n');

                    const styleTags = styles
                        .map((style) => `<style>${style.innerHTML}</style>`)
                        .join('\n');

                    return linkTags + styleTags;
                };

                const html = `
                <html>
                  <head>
                    <meta charset="UTF-8">
                    <title>${currentProject?.title ?? 'Document'}</title>
                    ${collectStyles()}
                  </head>
                  <body>
                    ${content.innerHTML}
                  </body>
                </html>
              `;

                newWindow.document.open();
                newWindow.document.write(html);
                newWindow.document.close();

                newWindow.focus();
                newWindow.print();
            }, 100);
            return;
        }

        setTimeout(() => {
            const print = async () => {
                const mathElements =
                    document.querySelectorAll('#compile-result');
                await window.MathJax.typesetPromise(mathElements);
                reactToPrintFn();
            };
            print();
        }, 100);
    };

    return (
        <div className="result-container">
            {mode === 'latex' && <PdfResultViewer />}
            {mode !== 'latex' && compileResult?.segments?.length ? (
                <ViewResult ref={contentRef} />
            ) : null}
            {mode !== 'latex' && !compileResult?.segments?.length ? (
                <EmptyResultContainer />
            ) : null}
            <Button
                classname={`save-to-pdf-button ${InterfaceTourAnchorClassnames.SavePdf}`}
                title={dictionary.label_save_to_pdf}
                onPress={onPress}
                disabled={isSaveToPdfDisabled}
                titleIcon={() => <SavePdfIcon />}
                color="blue"
                minimize={false}
            />
            <SavePdfWarning
                show={warningShown}
                onSave={save}
                onClose={() => setWarningShown(false)}
            />
        </div>
    );
};
