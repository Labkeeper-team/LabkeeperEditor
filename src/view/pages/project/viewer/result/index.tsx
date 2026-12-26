import { useDispatch, useSelector, useStore } from 'react-redux';

import './style.scss';
import { EmptyResultContainer } from './empty';
import { ViewResult } from './view';
import { PdfResultViewer } from './pdf';
import { Button } from '../../../../components/button';
import { SavePdfIcon } from '../../../../icons';
import { InterfaceTourAnchorClassnames } from '../../../../components/tour/helpers';
import {
    selectPdfIsOutdated,
    useCompiledErrors,
    useCompiledSuccesInfo,
    useCurrentFullProject,
} from '../../../../store/selectors/program';
import { useReactToPrint } from 'react-to-print';
import { useRef, useState } from 'react';
import { SavePdfWarning, SavePdfWarningReason } from './SavePdfWarning.tsx';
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
    const store = useStore<StorageState>();
    const compileResult = useSelector(useCompiledSuccesInfo);
    const { project: currentProject, pdfUri } = useSelector(
        useCurrentFullProject
    );
    const mode = useSelector((state: StorageState) => state.project.mode);
    const dictionary = useSelector(useDictionary);
    const isCompiling = useSelector(
        (state: StorageState) => state.settings.isCompiling
    );
    const isOutdated = useSelector(selectPdfIsOutdated);
    const [downloading, setDownloading] = useState(false);
    // GH-407: во время сборки скачался бы прошлый PDF под тем же именем, а
    // второе нажатие, пока файл едет, скачало бы его ещё раз
    const isSaveToPdfDisabled =
        mode === 'latex'
            ? !pdfUri || isCompiling || downloading
            : compileResult === undefined ||
              compileResult.segments === undefined ||
              compileResult.segments.length === 0;

    const contentRef = useRef<HTMLDivElement>(null);
    const reactToPrintFn = useReactToPrint({
        contentRef: contentRef,
        documentTitle: currentProject?.title,
    });

    const compileErrors = useSelector(useCompiledErrors);
    const [warning, setWarning] = useState<SavePdfWarningReason | null>(null);

    const warn = (reason: SavePdfWarningReason) => {
        controller.trackUiEvent(Events.EVENT_SAVE_PDF_WARNING, {
            action: 'shown',
            reason,
            error_count: compileErrors?.length ?? 0,
            mode,
        });
        setWarning(reason);
    };

    const onPress = () => {
        // GH-421: PDF собран не из того текста, что на экране
        if (mode === 'latex' && isOutdated) {
            warn('outdated');
            return;
        }
        // GH-315: после сборки с ошибками сначала предупреждаем, что документ может быть неполным
        if (compileErrors?.length) {
            warn('errors');
            return;
        }
        save();
    };

    /**
     * GH-421: «Собрать и сохранить». Не собралось: сохранять нечего, об этом
     * скажет панель ошибок или сообщение. Набранное, пока шла сборка, не мешает:
     * просили сохранить то, что было на экране при нажатии
     */
    const buildAndSave = async () => {
        const asked = store.getState();
        await dispatch(controller.onRunButtonPressedRequest('save_pdf'));
        const state = store.getState();
        if (
            state.ide.builtDocumentRevision < asked.ide.documentRevision ||
            state.project.project?.projectId !==
                asked.project.project?.projectId
        ) {
            return;
        }
        if (state.project.compileErrorResult?.errors.length) {
            warn('errors');
            return;
        }
        await downloadPdf(state.project.pdfUri);
    };

    const downloadPdf = async (uri: string | undefined) => {
        if (!uri || downloading) {
            return;
        }
        dispatch(controller.onPrintButtonPressedRequest('download'));
        setDownloading(true);
        try {
            const response = await fetch(uri);
            if (!response.ok) {
                throw new Error(`pdf-download-${response.status}`);
            }
            const link = document.createElement('a');
            const objectUrl = URL.createObjectURL(await response.blob());
            link.href = objectUrl;
            link.download = `result.pdf`;
            link.click();
            // ссылку отзываем позже: Safari начинает скачивание не сразу после щелчка
            setTimeout(() => URL.revokeObjectURL(objectUrl), 60 * 1000);
        } catch {
            // GH-407: обрыв связи раньше проходил молча, и кнопку жали снова и снова
            dispatch(controller.onPdfDownloadFailedRequest());
        } finally {
            setDownloading(false);
        }
    };

    const save = () => {
        if (mode === 'latex') {
            void downloadPdf(pdfUri);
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
                reason={warning}
                onSave={save}
                onBuildAndSave={() => void buildAndSave()}
                onClose={() => setWarning(null)}
            />
        </div>
    );
};
