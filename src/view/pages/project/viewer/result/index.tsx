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
import { SavePdfHelp, SavePdfHelpRequest } from './SavePdfHelp.tsx';
import {
    isInAppBrowser,
    isPhoneOrTablet,
} from '../../../../utils/saveBrowser.ts';
import { useDictionary } from '../../../../store/selectors/translations';
import { AppDispatch, StorageState } from '../../../../store';
import { controller } from '../../../../../main.tsx';
import {
    Events,
    SavePdfMethod,
} from '../../../../../model/service/ObserverService.ts';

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
    const [help, setHelp] = useState<SavePdfHelpRequest | null>(null);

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
        await savePdf(state.project.pdfUri, false);
    };

    /** GH-287: чем кончилось нажатие. Раньше в аналитике было только само нажатие */
    const trackResult = (
        method: SavePdfMethod,
        outcome:
            | 'downloaded'
            | 'opened'
            | 'printed'
            | 'failed'
            | 'blocked'
            | 'help_shown'
            | 'link_opened'
            | 'link_copied'
    ) =>
        controller.trackUiEvent(Events.EVENT_SAVE_PDF_RESULT, {
            mode,
            method,
            outcome,
            in_app_browser: isInAppBrowser(),
        });

    /**
     * GH-287: на телефоне PDF открывается по своей ссылке прямо в нажатии. Файл,
     * собранный скриптом, iOS и встроенные браузеры приложений молча теряют.
     * Если открыть не дали, окно показывает обычную ссылку
     */
    const openPdfOnPhone = (uri: string, inPress: boolean) => {
        const url = new URL(uri, window.location.href).href;
        dispatch(controller.onPrintButtonPressedRequest('open'));
        const inApp = isInAppBrowser();
        const opened = inPress && !inApp ? window.open(url, '_blank') : null;
        if (opened) {
            trackResult('open', 'opened');
            return;
        }
        trackResult('open', inPress && !inApp ? 'blocked' : 'help_shown');
        setHelp({ kind: inApp ? 'pdf_in_app' : 'pdf', url });
    };

    /** inPress: нажатие ещё длится, и браузер разрешает открыть вкладку. После сборки уже нет */
    const savePdf = async (uri: string | undefined, inPress: boolean) => {
        if (!uri || downloading) {
            return;
        }
        if (isPhoneOrTablet()) {
            openPdfOnPhone(uri, inPress);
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
            trackResult('download', 'downloaded');
        } catch {
            trackResult('download', 'failed');
            // GH-407: обрыв связи раньше проходил молча, и кнопку жали снова и снова
            dispatch(controller.onPdfDownloadFailedRequest());
        } finally {
            setDownloading(false);
        }
    };

    const save = () => {
        if (mode === 'latex') {
            void savePdf(pdfUri, true);
            return;
        }
        dispatch(controller.onPrintButtonPressedRequest('print'));
        if (isPhoneOrTablet()) {
            // GH-287: окно открываем сразу в нажатии: после ожидания формул
            // телефон его уже не даёт, и кнопка молча ничего не делала
            const newWindow = isInAppBrowser()
                ? null
                : window.open('', '_blank', 'width=800,height=600');
            if (!newWindow) {
                trackResult(
                    'print',
                    isInAppBrowser() ? 'help_shown' : 'blocked'
                );
                setHelp(
                    isInAppBrowser()
                        ? {
                              kind: 'print_in_app',
                              // проект гостя живёт только в этом браузере
                              ...(currentProject
                                  ? { url: window.location.href }
                                  : {}),
                          }
                        : { kind: 'print_blocked' }
                );
                return;
            }
            setTimeout(async () => {
                const mathElements =
                    document.querySelectorAll('#compile-result');
                try {
                    await window.MathJax.typesetPromise(mathElements);
                } catch {
                    // без набранных формул документ всё равно полезнее пустого окна
                }

                const content = contentRef.current;
                if (!content) {
                    newWindow.close();
                    trackResult('print', 'failed');
                    return;
                }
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
                trackResult('print', 'printed');
            }, 100);
            return;
        }

        setTimeout(() => {
            const print = async () => {
                const mathElements =
                    document.querySelectorAll('#compile-result');
                await window.MathJax.typesetPromise(mathElements);
                reactToPrintFn();
                trackResult('print', 'printed');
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
            <SavePdfHelp
                request={help}
                onAction={(action) =>
                    trackResult(
                        help?.kind.startsWith('print') ? 'print' : 'open',
                        action
                    )
                }
                onClose={() => setHelp(null)}
            />
        </div>
    );
};
