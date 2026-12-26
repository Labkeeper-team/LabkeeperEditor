import '../../../../utils/pdfjsCompatibility.ts';
import pdfjsWorkerSrc from '../../../../utils/pdfjsWorkerCompatibility.ts?worker&url';
import { useDispatch, useSelector } from 'react-redux';
import { StorageState } from '../../../../store';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
    AnnotationLayer,
    AnnotationType,
    TextLayer,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PdfPosition } from '../../../../../model/rpi';
import {
    setPdfClickPosition,
    setPdfNavigationTarget,
} from '../../../../store/slices/ide';

import './style.scss';
import 'pdfjs-dist/legacy/web/pdf_viewer.css';
import { useDictionary } from '../../../../store/selectors/translations';
import { Typography } from '../../../../components/typography';
import { AppDispatch } from '../../../../store';
import {
    mostVisiblePageIndex,
    namedActionPageIndex,
    nearestRectIndex,
    resolvePdfDestination,
} from '../../../../utils/pdfLinks';
import { createPdfLinkService } from './linkService';
import {
    useAgentModeNavigation,
    useIsAgentMode,
} from '../../../../hooks/useAgentMode';
import { useIsMobile } from '../../../../hooks/useMobile';
import { setMobileView } from '../../../../store/slices/settings';
import { PdfTextSelection } from './textSelection';
import { controller } from '../../../../../main.tsx';
import {
    selectEditorScreen,
    useIsAgentRunning,
} from '../../../../store/selectors/program';
import {
    agentMarkRects,
    type PageTextBand,
    type PdfPageGeometry,
} from './agentMarkRects';
import type { HunkMark } from '../../../../../model/domain.ts';
import { AgentMarkHint, type AgentMarkHintHandle } from './AgentMarkHint.tsx';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    pdfjsWorkerSrc,
    import.meta.url
).toString();

/** API/SyncTeX y is the line baseline; shift up in PDF pt, then scale to CSS px. */
const SYNCTEX_BASELINE_OFFSET_PT = 10;

/** Gap between rendered PDF pages (matches wrapper marginBottom). */
const PDF_PAGE_GAP_PX = 4;

/** Насколько палец может промахнуться мимо ссылки на сенсорном экране: половина рекомендуемой зоны нажатия в 24 px */
const TOUCH_LINK_RADIUS_PX = 12;

type PdfLinkService = Parameters<AnnotationLayer['render']>[0]['linkService'];

/** Слой ссылок страницы: из аннотаций берём только Link, поля форм и примечания просмотрщику не нужны */
async function renderLinkLayer(
    page: pdfjs.PDFPageProxy,
    wrapper: HTMLDivElement,
    viewport: pdfjs.PageViewport,
    linkService: ReturnType<typeof createPdfLinkService>
) {
    const annotations = (
        await page.getAnnotations({ intent: 'display' })
    ).filter((annotation) => annotation.annotationType === AnnotationType.LINK);
    if (annotations.length === 0) {
        return;
    }
    // слой после текстового: правило pdf.js .textLayer.selecting ~ .annotationLayer пропускает протяжку выделения сквозь ссылки
    const div = document.createElement('div');
    div.className = 'annotationLayer';
    wrapper.appendChild(div);
    const linkViewport = viewport.clone({ dontFlip: true });
    await new AnnotationLayer({
        div,
        page,
        viewport: linkViewport,
        linkService,
        accessibilityManager: null,
        annotationCanvasMap: null,
        annotationEditorUIManager: null,
        structTreeLayer: null,
        commentManager: null,
        annotationStorage: null,
    }).render({
        annotations,
        div,
        page,
        viewport: linkViewport,
        linkService: linkService as unknown as PdfLinkService,
        renderForms: false,
    });
}

const NO_AGENT_MARKS: HunkMark[] = [];

/**
 * GH-419: ресурсы pdf.js, которые он качает по надобности. Без декодеров
 * картинки JPEG2000 и JBIG2 молча пропадали со страницы, хотя в скачанном
 * файле они есть. Папки кладёт в сборку vite.config.ts
 */
const pdfjsResource = (folder: string): string =>
    new URL(`/pdfjs/${folder}/`, window.location.origin).toString();
const PDFJS_RESOURCES = {
    wasmUrl: pdfjsResource('wasm'),
    cMapUrl: pdfjsResource('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: pdfjsResource('standard_fonts'),
    iccUrl: pdfjsResource('iccs'),
};

/** Место страницы под её размер на экране; за масштабом тянутся слои текста и ссылок */
const fitPage = (wrapper: HTMLElement, viewport: pdfjs.PageViewport) => {
    wrapper.style.width = `${viewport.width}px`;
    wrapper.style.height = `${viewport.height}px`;
    // вне PDFViewer pdf_viewer.css не задаёт масштаб, без него span текста получают шрифт страницы и промахиваются мимо букв
    wrapper.style.setProperty(
        '--total-scale-factor',
        String(viewport.scale * viewport.userUnit)
    );
};

/** Столько места справа от страницы занимает полоса прокрутки, см. App.scss */
const SCROLLBAR_PX = 8;

/**
 * Ширина страницы в колонке. От того, поместилась ли страница без прокрутки,
 * она не зависит: иначе полоса сужала бы страницу, от этого пропадала, и
 * страница дёргалась бы без остановки
 */
const pageWidthIn = (container: HTMLElement): number =>
    container.offsetWidth -
    Math.max(SCROLLBAR_PX, container.offsetWidth - container.clientWidth);

/** GH-381: страница документа: место на экране есть всегда, холст только у экрана */
type PageSlot = {
    page: pdfjs.PDFPageProxy;
    wrapper: HTMLDivElement;
    viewport: pdfjs.PageViewport;
    scaledViewport: pdfjs.PageViewport;
    canvas: HTMLCanvasElement | null;
    /** GH-420: для какого размера нарисован холст: колонку сузили, и его рисуют заново */
    drawnFor: pdfjs.PageViewport | null;
    /** Идущая отрисовка холста: её отменяют, когда страницу унесли от экрана */
    renderTask: pdfjs.RenderTask | null;
    /** Текстовый слой и ссылки уже есть: их не снимаем, они нужны поиску и переходам */
    textLoaded: boolean;
    /** Сбои подряд, отдельно у холста и у текста */
    canvasFailures: number;
    textFailures: number;
};

/** Сбой страницы бывает разовым, а постоянный не должен крутить очередь вечно */
const PAGE_ATTEMPTS = 2;

/** Нулевой размер сразу отдаёт память холста: Safari держит её и у снятого элемента */
const freeCanvas = (canvas: HTMLCanvasElement) => {
    canvas.width = 0;
    canvas.height = 0;
    canvas.remove();
};

const dropCanvas = (slot: PageSlot) => {
    if (!slot.canvas) {
        return;
    }
    freeCanvas(slot.canvas);
    slot.canvas = null;
    slot.drawnFor = null;
};

/**
 * GH-420: предел холста в браузерах. Больше него холст остаётся пустым без
 * ошибки: так пропадал лист A0 после маленькой первой страницы. У iPad и
 * iPhone предел вдвое ниже
 */
const MAX_CANVAS_SIDE_PX = 16384;
const MAX_CANVAS_AREA_PX = 2 ** 25;
const MAX_IOS_CANVAS_AREA_PX = 2 ** 24;

const isAppleTouchDevice = (): boolean =>
    navigator.maxTouchPoints > 1 &&
    /iphone|ipad|ipod|mac/i.test(navigator.userAgent);

/** Размер холста страницы. Слишком большой лист рисуется мельче и растягивается через CSS */
const canvasViewport = (
    page: pdfjs.PDFPageProxy,
    scale: number
): pdfjs.PageViewport => {
    const wanted = page.getViewport({ scale });
    const area = isAppleTouchDevice()
        ? MAX_IOS_CANVAS_AREA_PX
        : MAX_CANVAS_AREA_PX;
    const shrink = Math.min(
        1,
        MAX_CANVAS_SIDE_PX / Math.max(wanted.width, wanted.height),
        Math.sqrt(area / (wanted.width * wanted.height))
    );
    return shrink === 1 ? wanted : page.getViewport({ scale: scale * shrink });
};

/** GH-420: пока колонку тянут, страницы растягиваются сразу, а рисуются заново, когда её отпустили */
const REDRAW_AFTER_RESIZE_MS = 150;

/**
 * Строки текста страницы в pt от её верха: к ним прижимается отметка правки,
 * край которой вышел за страницу
 */
function textBandsOf(
    textContent: Awaited<ReturnType<pdfjs.PDFPageProxy['getTextContent']>>,
    viewport: pdfjs.PageViewport
): PageTextBand[] {
    const pageTop = viewport.viewBox[3];
    return textContent.items.flatMap((item) => {
        if (!('str' in item) || !item.str.trim() || item.height <= 0) {
            return [];
        }
        const baseline = pageTop - item.transform[5];
        return [
            {
                top: baseline - item.height,
                bottom: baseline + item.height / 4,
            },
        ];
    });
}

/** Страницы из DOM: ссылка срабатывает и до того, как эффект перенесёт их в pageElementsRef */
const renderedPages = (container: HTMLElement) =>
    Array.from(
        container.querySelectorAll<HTMLDivElement>(':scope > [data-pdf-page]')
    );

/**
 * Верх страницы внутри контейнера прокрутки. Высоты страниц дробные, и сумма
 * округлённых offsetHeight к странице 120 промахивалась на строку-две
 */
const pageTopOf = (container: HTMLElement, page: HTMLElement) =>
    page.getBoundingClientRect().top -
    container.getBoundingClientRect().top +
    container.scrollTop;

/** Сдвиг указателя между нажатием и отпусканием, после которого это уже протяжка, а не щелчок, px */
const CLICK_SLOP_PX = 4;

/**
 * GH-333: к какому PDF относится выбранное щелчком место. Щелчок по отметке в
 * агентском режиме уводит в обычный, и просмотрщик монтируется заново: место
 * стирается только вместе со сменой самого PDF, а не при каждой загрузке
 */
let clickPositionPdfUri: string | undefined;

/** GH-190: отметка правки агента под указателем. Она лежит под текстовым слоем, поэтому ищется по координатам */
const agentMarkAt = (
    target: EventTarget,
    clientX: number,
    clientY: number
): HTMLElement | null => {
    const page =
        target instanceof Element ? target.closest('[data-pdf-page]') : null;
    if (!page) {
        return null;
    }
    for (const mark of page.querySelectorAll<HTMLElement>(
        ':scope > .pdf-agent-mark'
    )) {
        const rect = mark.getBoundingClientRect();
        if (
            clientX >= rect.left &&
            clientX <= rect.right &&
            clientY >= rect.top &&
            clientY <= rect.bottom
        ) {
            return mark;
        }
    }
    return null;
};

export const PdfResultViewer = () => {
    const dispatch = useDispatch<AppDispatch>();
    const pdfUri = useSelector((state: StorageState) => state.project.pdfUri);
    // GH-401: гость в проекте с главным файлом: собрать PDF ему нечем
    const signInNeeded = useSelector(
        (state: StorageState) => selectEditorScreen(state) === 'sign_in'
    );
    // щелчок запоминает, к какому PDF относится его место
    const pdfUriRef = useRef(pdfUri);
    useEffect(() => {
        pdfUriRef.current = pdfUri;
    }, [pdfUri]);
    const dictionary = useSelector(useDictionary);
    const isAgentMode = useIsAgentMode();
    const { leaveAgentMode } = useAgentModeNavigation();
    const isMobile = useIsMobile();
    const isCompiling = useSelector(
        (state: StorageState) => state.settings.isCompiling
    );
    const pdfNavigationTarget = useSelector(
        (state: StorageState) => state.ide.pdfNavigationTarget
    );
    const agentPdfMarks = useSelector(
        (state: StorageState) => state.ide.agentPdfMarks
    );
    const agentPdfMarksLoading = useSelector(
        (state: StorageState) => state.ide.agentPdfMarksLoading
    );
    const hunks = useSelector((state: StorageState) => state.ide.hunks);
    const isAgentRunning = useSelector(useIsAgentRunning);
    const projectMode = useSelector(
        (state: StorageState) => state.project.mode
    );
    const isAuthenticated = useSelector(
        (state: StorageState) => state.user.isAuthenticated
    );

    const containerRef = useRef<HTMLDivElement>(null);
    const pdfRef = useRef<pdfjs.PDFDocumentProxy | null>(null);
    const pdfDisplayScaleRef = useRef<number>(1);

    const scrollTopRef = useRef<number>(0);
    const isRestoringRef = useRef<boolean>(true);

    /** Колонка была скрыта в момент отрисовки, ждём, когда её покажут */
    const waitingForWidthRef = useRef(false);
    const [widthEpoch, setWidthEpoch] = useState(0);
    const [isPdfLoadingError, setIsPdfLoadingError] = useState<boolean>(false);
    const [isPdfRendering, setIsPdfRendering] = useState<boolean>(false);
    const [pageElements, setPageElements] = useState<HTMLDivElement[]>([]);
    const pageElementsRef = useRef<HTMLDivElement[]>([]);
    const textSelectionRef = useRef<PdfTextSelection | null>(null);
    /** Высота и строки текста каждой страницы в pt: по ним встают отметки правок агента */
    const pageGeometryRef = useRef<PdfPageGeometry[]>([]);
    /** GH-381: страницы текущего документа */
    const slotsRef = useRef<PageSlot[]>([]);
    /** Дорисовать страницы у экрана и снять холсты дальних: после прокрутки и смены размера колонки */
    const refreshPagesRef = useRef<(() => void) | null>(null);
    /** GH-420: страницы под новую ширину колонки, без повторной загрузки файла */
    const resizePagesRef = useRef<(() => void) | null>(null);
    /** Строки текста страницы пришли позже её места: отметки агента встают заново */
    const [geometryEpoch, setGeometryEpoch] = useState(0);
    /** Страницы с отметками агента, с нуля: строки их текста ждут отметки */
    const markPagesRef = useRef<Set<number>>(new Set());

    useEffect(() => {
        pageElementsRef.current = pageElements;
    }, [pageElements]);

    const scrollToPdfPosition = useCallback(
        async (position: PdfPosition): Promise<boolean> => {
            const pdf = pdfRef.current;
            const container = containerRef.current;
            const pages = pageElementsRef.current;
            if (!pdf || !container || pages.length === 0) {
                return false;
            }

            const pageIndex = position.page - 1;
            if (pageIndex < 0 || pageIndex >= pages.length) {
                return false;
            }

            const pageEl = pages[pageIndex];
            if (!pageEl.isConnected) {
                return false;
            }

            const currentPage = await pdf.getPage(position.page);
            if (!containerRef.current || pdfRef.current !== pdf) {
                return false;
            }

            await new Promise<void>((resolve) => {
                requestAnimationFrame(() => resolve());
            });

            const viewport = currentPage.getViewport({
                scale: pdfDisplayScaleRef.current,
            });
            const pageCSSHeight = pageEl.getBoundingClientRect().height;
            if (pageCSSHeight <= 0) {
                return false;
            }

            const pdfPageHeight = viewport.viewBox[3] - viewport.viewBox[1];
            if (pdfPageHeight <= 0) {
                return false;
            }

            const scaleBetweenPdfAndCss = pageCSSHeight / pdfPageHeight;

            const pageTop = pageTopOf(containerRef.current, pageEl);

            const offsetFromTopOnPage =
                Math.max(0, position.y - SYNCTEX_BASELINE_OFFSET_PT) *
                scaleBetweenPdfAndCss;

            const scrollTop = Math.max(0, pageTop + offsetFromTopOnPage);

            containerRef.current.scrollTo({
                top: scrollTop,
                behavior: 'smooth',
            });
            scrollTopRef.current = scrollTop;
            return true;
        },
        []
    );

    /** Переход по ссылке PDF: точка назначения встаёт к верхнему краю колонки, как в pdf.js */
    const scrollToPdfPoint = useCallback(
        async (pageIndex: number, left: number | null, top: number | null) => {
            const pdf = pdfRef.current;
            const container = containerRef.current;
            if (!pdf || !container) {
                return;
            }
            const pages = renderedPages(container);
            if (!pages[pageIndex]) {
                return;
            }
            const page = await pdf.getPage(pageIndex + 1);
            if (containerRef.current !== container || pdfRef.current !== pdf) {
                return;
            }
            const viewport = page.getViewport({
                scale: pdfDisplayScaleRef.current,
            });
            const [, y] = viewport.convertToViewportPoint(
                left ?? viewport.viewBox[0],
                top ?? viewport.viewBox[3]
            );
            const scrollTop =
                pageTopOf(container, pages[pageIndex]) + Math.max(0, y);
            container.scrollTo({ top: scrollTop });
            scrollTopRef.current = scrollTop;
        },
        []
    );

    /** Ссылка PDF на именованное или явное назначение */
    const goToPdfDestination = useCallback(
        async (pdf: pdfjs.PDFDocumentProxy, dest: string | unknown[]) => {
            const target = await resolvePdfDestination(dest, pdf);
            if (target && pdfRef.current === pdf) {
                await scrollToPdfPoint(
                    target.pageIndex,
                    target.left,
                    target.top
                );
            }
        },
        [scrollToPdfPoint]
    );

    /** Именованное действие PDF вроде NextPage считается от страницы, которая сейчас на экране */
    const runPdfNamedAction = useCallback(
        (action: string) => {
            const container = containerRef.current;
            if (!container) {
                return;
            }
            const pages = renderedPages(container);
            if (pages.length === 0) {
                return;
            }
            const current = mostVisiblePageIndex(
                pages.map((page) => ({
                    top: pageTopOf(container, page),
                    height: page.offsetHeight,
                })),
                container.scrollTop,
                container.clientHeight
            );
            const pageIndex = namedActionPageIndex(
                action,
                current,
                pages.length
            );
            if (pageIndex !== null) {
                void scrollToPdfPoint(pageIndex, null, null);
            }
        },
        [scrollToPdfPoint]
    );

    /** Скролл после ответа API; повтор при появлении страниц PDF. */
    useEffect(() => {
        if (!pdfNavigationTarget || isPdfRendering) {
            return;
        }
        void (async () => {
            const ok = await scrollToPdfPosition(pdfNavigationTarget);
            if (ok) {
                dispatch(setPdfNavigationTarget(null));
            }
        })();
    }, [
        pdfNavigationTarget,
        scrollToPdfPosition,
        dispatch,
        pageElements.length,
        isPdfRendering,
    ]);

    // GH-190: после сборки, при входе в проект и после прогона агента места его правок ищутся заново
    useEffect(() => {
        void dispatch(controller.onAgentPdfMarksRequest());
    }, [dispatch, pdfUri, hunks, isAgentRunning, projectMode, isAuthenticated]);

    const agentMarks = useMemo(
        () =>
            agentPdfMarks && agentPdfMarks.pdfUri === pdfUri
                ? agentPdfMarks.marks
                : NO_AGENT_MARKS,
        [agentPdfMarks, pdfUri]
    );

    // GH-190: отметка под указателем ярче, курсор над ней «рука», рядом подсказка
    const hoveredMarkRef = useRef<HTMLElement | null>(null);
    const markHintRef = useRef<AgentMarkHintHandle>(null);

    const hoverAgentMark = useCallback(
        (mark: HTMLElement | null, clientX = 0, clientY = 0) => {
            if (hoveredMarkRef.current !== mark) {
                hoveredMarkRef.current?.classList.remove(
                    'pdf-agent-mark--hover'
                );
                mark?.classList.add('pdf-agent-mark--hover');
                containerRef.current?.classList.toggle(
                    'pdf-result-scroll--agent-mark',
                    Boolean(mark)
                );
                hoveredMarkRef.current = mark;
            }
            if (mark) {
                markHintRef.current?.show(clientX, clientY);
            } else {
                markHintRef.current?.hide();
            }
        },
        []
    );

    const handlePdfMouseMove = useCallback(
        (event: React.MouseEvent<HTMLDivElement>) => {
            // касание тоже шлёт mousemove, а наведения на телефоне нет
            if (window.matchMedia('(hover: none)').matches) {
                return;
            }
            const mark = agentMarkAt(
                event.target,
                event.clientX,
                event.clientY
            );
            hoverAgentMark(mark, event.clientX, event.clientY);
        },
        [hoverAgentMark]
    );

    const handlePdfMouseLeave = useCallback(
        () => hoverAgentMark(null),
        [hoverAgentMark]
    );

    // где нажали кнопку: протяжка выделяет текст, а не открывает правку
    const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
    const handlePdfMouseDown = useCallback(
        (event: React.MouseEvent<HTMLDivElement>) => {
            pointerDownRef.current = { x: event.clientX, y: event.clientY };
        },
        []
    );

    /** Щелчок по отметке открывает правку в редакторе, а редактора нет в агентском режиме и на экране PDF телефона */
    const openAgentChange = useCallback(
        (hunkId: string) => {
            leaveAgentMode('agent_pdf_mark');
            if (isMobile) {
                dispatch(setMobileView('editor'));
            }
            void dispatch(controller.onAgentPdfMarkClickedRequest({ hunkId }));
        },
        [dispatch, isMobile, leaveAgentMode]
    );

    // GH-381: строк текста у страниц без отрисовки ещё нет, а по ним отметка
    // прижимается к тексту: страницам с отметками строки берутся заранее
    useEffect(() => {
        if (isPdfRendering || agentMarks.length === 0) {
            markPagesRef.current = new Set();
            return;
        }
        const wanted = new Set<number>();
        for (const mark of agentMarks) {
            wanted.add(mark.top.page - 1);
            wanted.add(mark.bottom.page - 1);
        }
        markPagesRef.current = wanted;
        const missing = [...wanted]
            .map((index) => slotsRef.current[index])
            .filter(
                (slot): slot is PageSlot =>
                    Boolean(slot) &&
                    !slot.textLoaded &&
                    pageGeometryRef.current[slot.page.pageNumber - 1]?.text
                        .length === 0
            );
        if (missing.length === 0) {
            return;
        }
        let cancelled = false;
        void Promise.all(
            missing.map(async (slot) => {
                const textContent = await slot.page.getTextContent();
                // за это время могли собрать другой PDF
                if (cancelled) {
                    return;
                }
                pageGeometryRef.current[slot.page.pageNumber - 1] = {
                    height: slot.viewport.viewBox[3] - slot.viewport.viewBox[1],
                    text: textBandsOf(textContent, slot.viewport),
                };
            })
        )
            .then(() => {
                if (!cancelled) {
                    setGeometryEpoch((epoch) => epoch + 1);
                }
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [agentMarks, isPdfRendering]);

    // отметки ложатся под текстовый слой: выделение текста и ссылки работают сквозь них
    useEffect(() => {
        hoverAgentMark(null);
        for (const page of pageElements) {
            page.querySelectorAll(':scope > .pdf-agent-mark').forEach((mark) =>
                mark.remove()
            );
        }
        if (isPdfRendering || agentMarks.length === 0) {
            return;
        }
        const geometry = pageGeometryRef.current;
        for (const rect of agentMarkRects(agentMarks, geometry)) {
            const page = pageElements[rect.pageIndex];
            const pageGeometry = geometry[rect.pageIndex];
            if (!page?.isConnected || !pageGeometry) {
                continue;
            }
            // GH-323: в долях страницы, а не в пикселях: у скрытой вкладки PDF и
            // скрытого экрана телефона высоты нет, и отметки сжимались к верху
            const percent = (pt: number) => (pt / pageGeometry.height) * 100;
            const mark = document.createElement('div');
            mark.className = 'pdf-agent-mark';
            mark.dataset.hunkId = rect.hunkId;
            mark.style.top = `${percent(rect.top)}%`;
            mark.style.height = `${percent(rect.bottom - rect.top)}%`;
            page.insertBefore(mark, page.querySelector(':scope > .textLayer'));
        }
    }, [
        agentMarks,
        pageElements,
        isPdfRendering,
        hoverAgentMark,
        geometryEpoch,
    ]);

    const handlePdfClick = useCallback(
        (event: React.MouseEvent<HTMLDivElement>) => {
            // страницы уже в DOM, даже если эффект ещё не перенёс их в pageElementsRef: ранний клик не должен теряться
            const pdf = pdfRef.current;
            if (!pdf) {
                return;
            }

            const target = event.target;
            if (!(target instanceof Element)) {
                return;
            }
            // нажатие на ссылку это переход, а не выбор места для «в редактор»
            if (target.closest('.annotationLayer .linkAnnotation')) {
                return;
            }

            const pageWrapper = target.closest('[data-pdf-page]');
            if (!(pageWrapper instanceof HTMLElement)) {
                return;
            }

            // ссылка вроде цифры \pageref на телефоне занимает несколько пикселей, поэтому нажатие рядом с ней тоже переход
            if (window.matchMedia('(pointer: coarse)').matches) {
                const links = [
                    ...pageWrapper.querySelectorAll<HTMLAnchorElement>(
                        '.annotationLayer .linkAnnotation > a'
                    ),
                ];
                const nearest = nearestRectIndex(
                    links.map((link) => link.getBoundingClientRect()),
                    event.clientX,
                    event.clientY,
                    TOUCH_LINK_RADIUS_PX
                );
                if (nearest !== null) {
                    links[nearest].click();
                    return;
                }
            }

            // выделение текста мышью тоже кончается щелчком, правку оно не открывает
            const down = pointerDownRef.current;
            const dragged =
                down !== null &&
                Math.hypot(event.clientX - down.x, event.clientY - down.y) >
                    CLICK_SLOP_PX;
            const pageIndex = Number(pageWrapper.dataset.pdfPage);
            const rect = pageWrapper.getBoundingClientRect();
            const clickX = event.clientX - rect.left;
            const clickY = event.clientY - rect.top;
            // место щелчка для «из PDF в редактор»
            const rememberPosition = async () => {
                if (!Number.isFinite(pageIndex) || pageIndex < 0) {
                    return;
                }
                const currentPage = await pdf.getPage(pageIndex + 1);
                const viewport = currentPage.getViewport({
                    scale: pdfDisplayScaleRef.current,
                });
                const pdfPageWidth = viewport.viewBox[2] - viewport.viewBox[0];
                const pdfPageHeight = viewport.viewBox[3] - viewport.viewBox[1];
                const x = Math.round(clickX * (pdfPageWidth / rect.width));
                const y = Math.round(clickY * (pdfPageHeight / rect.height));

                clickPositionPdfUri = pdfUriRef.current;
                dispatch(
                    setPdfClickPosition({
                        page: pageIndex + 1,
                        x,
                        y,
                    })
                );
            };

            const mark = agentMarkAt(target, event.clientX, event.clientY);
            if (mark?.dataset.hunkId && !dragged) {
                hoverAgentMark(null);
                // GH-333: щелчок по отметке тоже щелчок по PDF, стрелка «в редактор» после него работает
                void rememberPosition();
                openAgentChange(mark.dataset.hunkId);
                return;
            }
            void rememberPosition();
        },
        [dispatch, hoverAgentMark, openAgentChange]
    );

    // eslint-disable-next-line react-hooks/exhaustive-deps
    const onScroll = () => {
        const container = containerRef.current;
        if (!container) return;
        hoverAgentMark(null);
        refreshPagesRef.current?.();
        if (isRestoringRef.current) return;
        scrollTopRef.current = container.scrollTop;
    };
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        container.addEventListener('scroll', onScroll);
        return () => container.removeEventListener('scroll', onScroll);
    }, [onScroll, isPdfLoadingError]);

    useEffect(() => {
        let lastDpr = window.devicePixelRatio;
        let cancelled = false;
        let latestRun = 0;
        let loadingTask: pdfjs.PDFDocumentLoadingTask | null = null;
        // вместе с документом уходит его воркер: без этого после каждой сборки оставался ещё один
        let redrawTimer: number | undefined;
        const closeDocument = () => {
            window.clearTimeout(redrawTimer);
            refreshPagesRef.current = null;
            resizePagesRef.current = null;
            pdfRef.current = null;
            loadingTask?.destroy().catch(() => undefined);
            loadingTask = null;
        };

        const loadPdf = async () => {
            // смена масштаба браузера запускает новый прогон, и прежний должен остановиться, иначе он дорисовывает страницы поверх нового
            const run = ++latestRun;
            const isStale = () => cancelled || run !== latestRun;
            if (!pdfUri) {
                setIsPdfRendering(false);
                setIsPdfLoadingError(false);
                return;
            }
            closeDocument();
            // прокрутка от замены страниц не место чтения
            isRestoringRef.current = true;
            setIsPdfRendering(true);
            setIsPdfLoadingError(false);
            if (clickPositionPdfUri !== pdfUri) {
                dispatch(setPdfClickPosition(null));
            }
            try {
                const dpr = window.devicePixelRatio || 1;
                loadingTask = pdfjs.getDocument({
                    url: pdfUri,
                    ...PDFJS_RESOURCES,
                });
                const pdf = await loadingTask.promise;
                // здесь и ниже отменённый прогон не гасит заставку: ей уже управляет новый, иначе ссылку нажмут до конца его отрисовки
                if (isStale()) {
                    return;
                }

                const container = containerRef.current;
                if (!container) {
                    setIsPdfRendering(false);
                    setIsPdfLoadingError(true);
                    return;
                }

                const containerWidth = pageWidthIn(container);

                // на скрытой вкладке ширина нулевая, масштаб вышел бы отрицательным
                if (containerWidth <= 0) {
                    waitingForWidthRef.current = true;
                    setIsPdfRendering(false);
                    return;
                }
                waitingForWidthRef.current = false;

                const pdfPages = await Promise.all(
                    Array.from({ length: pdf.numPages }, (_, i) =>
                        pdf.getPage(i + 1)
                    )
                );
                if (isStale()) {
                    return;
                }
                const unscaledViewport = pdfPages[0].getViewport({ scale: 1 });

                let scale = containerWidth / unscaledViewport.width;
                pdfDisplayScaleRef.current = scale;
                pdfRef.current = pdf;
                const restoreScrollTop = scrollTopRef.current;
                const hideUntilScrolled = restoreScrollTop > 0;
                container.style.visibility = hideUntilScrolled ? 'hidden' : '';
                const linkService = createPdfLinkService({
                    goToDestination: (dest) =>
                        void goToPdfDestination(pdf, dest),
                    executeNamedAction: runPdfNamedAction,
                });
                const textSelection = (textSelectionRef.current ??=
                    new PdfTextSelection());
                textSelection.clear();
                slotsRef.current.forEach(dropCanvas);
                container.innerHTML = '';
                pageGeometryRef.current = [];

                // GH-381: страницы получают места нужной высоты сразу, а
                // рисуются только у экрана. Раньше заставка ждала, пока
                // отрисуются все страницы, и на 150 страницах держалась минутами,
                // а холсты всех страниц занимали память разом
                const slots: PageSlot[] = pdfPages.map((page, index) => {
                    const viewport = page.getViewport({ scale });
                    const wrapper = document.createElement('div');
                    wrapper.dataset.pdfPage = String(index);
                    wrapper.style.position = 'relative';
                    wrapper.style.marginBottom = `${PDF_PAGE_GAP_PX}px`;
                    wrapper.style.background = '#fff';
                    wrapper.style.borderRadius = '4px';
                    wrapper.style.boxShadow = '0 1px 4px rgba(0,0,0,0.1)';
                    // текст страниц вдали от экрана браузер не раскладывает: на
                    // длинном PDF каждая смена ширины колонки занимала секунды
                    wrapper.style.contentVisibility = 'auto';
                    fitPage(wrapper, viewport);
                    container.appendChild(wrapper);
                    // высота известна сразу: по ней встают отметки правок, строки текста придут с отрисовкой
                    pageGeometryRef.current[index] = {
                        height: viewport.viewBox[3] - viewport.viewBox[1],
                        text: [],
                    };
                    return {
                        page,
                        wrapper,
                        viewport,
                        scaledViewport: canvasViewport(page, scale * dpr),
                        canvas: null,
                        drawnFor: null,
                        renderTask: null,
                        textLoaded: false,
                        canvasFailures: 0,
                        textFailures: 0,
                    };
                });
                slotsRef.current = slots;
                const pages = slots.map((slot) => slot.wrapper);
                // верх каждой страницы в контейнере: высоты меняются только вместе с шириной колонки
                const tops: number[] = [];
                const measureTops = () => {
                    tops.length = 0;
                    slots.reduce((top, slot) => {
                        tops.push(top);
                        return top + slot.viewport.height + PDF_PAGE_GAP_PX;
                    }, 0);
                };
                measureTops();
                const topOf = (slot: PageSlot) =>
                    tops[slot.page.pageNumber - 1] ?? 0;

                const maxScroll = Math.max(
                    0,
                    container.scrollHeight - container.clientHeight
                );
                const clampedScroll = Math.min(restoreScrollTop, maxScroll);
                container.scrollTop = clampedScroll;
                scrollTopRef.current = clampedScroll;

                const renderCanvas = async (slot: PageSlot) => {
                    const canvas = document.createElement('canvas');
                    const drawnFor = slot.scaledViewport;
                    canvas.width = drawnFor.width;
                    canvas.height = drawnFor.height;
                    // размер в процентах: ширина страницы меняется, а холст едет за ней
                    canvas.style.width = '100%';
                    canvas.style.height = '100%';
                    // GH-420: прежний холст остаётся на экране, пока рисуется новый
                    const previous = slot.canvas;
                    if (!previous) {
                        // холст под текстовым слоем и отметками: они ложатся поверх него
                        slot.wrapper.insertBefore(
                            canvas,
                            slot.wrapper.firstChild
                        );
                        slot.canvas = canvas;
                    }
                    try {
                        slot.renderTask = slot.page.render({
                            canvas,
                            viewport: drawnFor,
                        });
                        await slot.renderTask.promise;
                        slot.canvasFailures = 0;
                        // пока рисовали, прежний холст могли снять вместе со страницей
                        if (previous && slot.canvas === previous) {
                            previous.replaceWith(canvas);
                            freeCanvas(previous);
                            slot.canvas = canvas;
                        }
                        if (slot.canvas === canvas) {
                            slot.drawnFor = drawnFor;
                        } else {
                            freeCanvas(canvas);
                        }
                    } catch (e) {
                        if (previous) {
                            freeCanvas(canvas);
                        } else {
                            dropCanvas(slot);
                        }
                        // страницу унесли от экрана, вернётся и нарисуется заново
                        if (e instanceof pdfjs.RenderingCancelledException) {
                            return;
                        }
                        slot.canvasFailures += 1;
                        // pdf.js помнит неудачу страницы и повторил бы её без отрисовки
                        slot.page.cleanup();
                        throw e;
                    } finally {
                        slot.renderTask = null;
                    }
                };

                const renderTextAndLinks = async (slot: PageSlot) => {
                    const { page, wrapper, viewport } = slot;
                    const index = page.pageNumber - 1;
                    const textLayer = document.createElement('div');
                    textLayer.className = 'textLayer';
                    textLayer.style.position = 'absolute';
                    textLayer.style.left = '0';
                    textLayer.style.top = '0';
                    textLayer.style.width = '100%';
                    textLayer.style.height = '100%';
                    wrapper.appendChild(textLayer);
                    try {
                        const textContent = await page.getTextContent({
                            includeMarkedContent: true,
                            disableNormalization: true,
                        });
                        // строки уже от другого документа
                        if (isStale()) {
                            return;
                        }
                        // строки пришли фоном, а на странице уже стоят отметки агента.
                        // Если строки были, отметки на месте: заново они сбросили бы подсказку под мышью
                        const marksWaitForText =
                            markPagesRef.current.has(index) &&
                            pageGeometryRef.current[index]?.text.length === 0;
                        pageGeometryRef.current[index] = {
                            height: viewport.viewBox[3] - viewport.viewBox[1],
                            text: textBandsOf(textContent, viewport),
                        };
                        if (marksWaitForText) {
                            setGeometryEpoch((epoch) => epoch + 1);
                        }
                        await new TextLayer({
                            textContentSource: textContent,
                            container: textLayer,
                            viewport,
                        }).render();
                    } catch (e) {
                        textLayer.remove();
                        slot.textFailures += 1;
                        throw e;
                    }
                    // слой снятой страницы в выделении путает признак Firefox, а после размонтирования оставил бы обработчики на document
                    if (isStale()) {
                        return;
                    }
                    slot.textLoaded = true;
                    textSelection.add(textLayer);
                    try {
                        await renderLinkLayer(
                            page,
                            wrapper,
                            viewport,
                            linkService
                        );
                    } catch (e) {
                        // без ссылок PDF всё равно читается, поэтому страницу не роняем
                        console.log(e);
                    }
                };

                /** Страницы на экране колонки и в полосе margin над ним и под ним */
                const slotsWithin = (margin: number) => {
                    const top = container.scrollTop - margin;
                    const bottom =
                        container.scrollTop + container.clientHeight + margin;
                    return slots.filter(
                        (slot) =>
                            topOf(slot) < bottom &&
                            topOf(slot) + slot.viewport.height > top
                    );
                };

                const visible = slotsWithin(0);
                let near = visible;
                const canvasPending = (slot: PageSlot) =>
                    slot.drawnFor !== slot.scaledViewport &&
                    slot.canvasFailures < PAGE_ATTEMPTS;
                const textPending = (slot: PageSlot) =>
                    !slot.textLoaded && slot.textFailures < PAGE_ATTEMPTS;
                // сначала холсты у экрана, потом текст и ссылки там же и у
                // остальных: без них не работают поиск браузера и переходы по
                // ссылкам PDF
                const nextTask = (): (() => Promise<void>) | null => {
                    const centre =
                        container.scrollTop + container.clientHeight / 2;
                    const distance = (slot: PageSlot) =>
                        Math.abs(
                            topOf(slot) + slot.viewport.height / 2 - centre
                        );
                    const nearest = [...near].sort(
                        (a, b) => distance(a) - distance(b)
                    );
                    const canvasWanted = nearest.find(canvasPending);
                    if (canvasWanted) {
                        return () => renderCanvas(canvasWanted);
                    }
                    const textWanted =
                        nearest.find(textPending) ?? slots.find(textPending);
                    return textWanted
                        ? () => renderTextAndLinks(textWanted)
                        : null;
                };
                let pumping = false;
                const pump = async () => {
                    if (pumping) {
                        return;
                    }
                    pumping = true;
                    for (
                        let task = nextTask();
                        task && !isStale();
                        task = nextTask()
                    ) {
                        try {
                            await task();
                        } catch (e) {
                            // страница не отрисовалась: остальные всё равно читаются
                            console.log(e);
                        }
                    }
                    pumping = false;
                };

                // заставка ждёт только страницы на экране
                for (const slot of visible) {
                    while (canvasPending(slot) && !isStale()) {
                        await renderCanvas(slot).catch(console.log);
                    }
                }
                if (!isStale() && visible[0] === slots[0] && !slots[0].canvas) {
                    throw new Error('PDF: the first page is not drawn');
                }
                for (const slot of visible) {
                    while (textPending(slot) && !isStale()) {
                        await renderTextAndLinks(slot).catch(console.log);
                    }
                }
                if (isStale()) {
                    return;
                }

                // у экрана с запасом в экран рисуем, а дальше нескольких экранов
                // холст отдаём: память нужна под те страницы, что видно
                refreshPagesRef.current = () => {
                    // скрытая колонка не прокрутка: холсты ждут, пока её покажут
                    if (container.clientWidth === 0) {
                        return;
                    }
                    const screen = Math.max(container.clientHeight, 400);
                    near = slotsWithin(screen);
                    const kept = new Set(slotsWithin(screen * 4));
                    for (const slot of slots) {
                        if (!near.includes(slot)) {
                            slot.renderTask?.cancel();
                            slot.canvasFailures = 0;
                        }
                        if (slot.canvas && !kept.has(slot)) {
                            dropCanvas(slot);
                            slot.page.cleanup();
                        }
                    }
                    void pump();
                };

                /**
                 * GH-420: колонку сузили или расширили. Раньше страница
                 * оставалась прежней: край обрезан или сбоку серая полоса, и так
                 * до следующей сборки. Текст и ссылки растягивает масштаб
                 * страницы, рисовать заново надо только холсты
                 */
                resizePagesRef.current = () => {
                    const width = pageWidthIn(container);
                    const nextScale = width / unscaledViewport.width;
                    if (width <= 0 || Math.abs(nextScale / scale - 1) < 0.001) {
                        return;
                    }
                    // место чтения: страница у верхнего края и доля её высоты
                    const top = container.scrollTop;
                    const reading =
                        [...slots]
                            .reverse()
                            .find((slot) => topOf(slot) <= top) ?? slots[0];
                    const part =
                        (top - topOf(reading)) / reading.viewport.height;
                    scale = nextScale;
                    pdfDisplayScaleRef.current = scale;
                    for (const slot of slots) {
                        slot.viewport = slot.page.getViewport({ scale });
                        fitPage(slot.wrapper, slot.viewport);
                    }
                    measureTops();
                    container.scrollTop =
                        topOf(reading) + part * reading.viewport.height;
                    scrollTopRef.current = container.scrollTop;
                    window.clearTimeout(redrawTimer);
                    redrawTimer = window.setTimeout(() => {
                        const ratio = window.devicePixelRatio || 1;
                        for (const slot of slots) {
                            slot.scaledViewport = canvasViewport(
                                slot.page,
                                scale * ratio
                            );
                            slot.canvasFailures = 0;
                            slot.renderTask?.cancel();
                        }
                        refreshPagesRef.current?.();
                    }, REDRAW_AFTER_RESIZE_MS);
                };

                setIsPdfLoadingError(false);
                setPageElements(pages);
                refreshPagesRef.current();

                const finishRestore = () => {
                    if (isStale()) return;
                    isRestoringRef.current = false;
                    setIsPdfRendering(false);
                };

                if (hideUntilScrolled) {
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => {
                            if (isStale() || !containerRef.current) return;
                            containerRef.current.style.visibility = '';
                            finishRestore();
                        });
                    });
                } else {
                    finishRestore();
                }
            } catch (e) {
                // сбой прежней загрузки: на экране уже новый PDF
                if (isStale()) {
                    return;
                }
                console.log(e);
                if (containerRef.current) {
                    containerRef.current.style.visibility = '';
                }
                isRestoringRef.current = false;
                setIsPdfRendering(false);
                setIsPdfLoadingError(true);
            }
        };

        const onResize = () => {
            const currentDpr = window.devicePixelRatio;
            if (currentDpr !== lastDpr) {
                lastDpr = currentDpr;
                loadPdf();
            }
        };

        loadPdf();
        window.addEventListener('resize', onResize);

        return () => {
            window.removeEventListener('resize', onResize);
            cancelled = true;
            closeDocument();
            textSelectionRef.current?.clear();
            setIsPdfRendering(false);
        };
    }, [pdfUri, dispatch, widthEpoch, goToPdfDestination, runPdfNamedAction]);

    useEffect(() => () => slotsRef.current.forEach(dropCanvas), []);

    // колонку показали обратно: пересобираем страницы под настоящую ширину
    useEffect(() => {
        const container = containerRef.current;
        if (!container || typeof ResizeObserver === 'undefined') {
            return;
        }
        const observer = new ResizeObserver(() => {
            if (waitingForWidthRef.current && container.clientWidth > 0) {
                waitingForWidthRef.current = false;
                setWidthEpoch((epoch) => epoch + 1);
                return;
            }
            resizePagesRef.current?.();
            refreshPagesRef.current?.();
        });
        observer.observe(container);
        return () => observer.disconnect();
        // контейнер существует только когда есть что показывать
    }, [pdfUri, isPdfLoadingError]);

    const showHelpText = !pdfUri || isPdfLoadingError;
    const showPdfLoading = Boolean(
        pdfUri && !isPdfLoadingError && isPdfRendering
    );
    return (
        <div
            style={{
                flex: 1,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                position: 'relative',
                background: 'gray',
            }}
        >
            {showHelpText ? (
                <div
                    style={{
                        display: 'flex',
                        flex: 1,
                        justifyContent: 'center',
                        alignItems: 'center',
                        height: '100%',
                        width: '100%',
                    }}
                >
                    {/* в агентском режиме кнопки «Выполнить» нет, PDF собирает агент */}
                    <Typography
                        text={
                            isCompiling
                                ? dictionary.viewer.compiling
                                : isAgentMode
                                  ? dictionary.agent_mode.no_pdf
                                  : signInNeeded
                                    ? dictionary.entry_point.pdf_not_built
                                    : dictionary.viewer.no_pdf
                        }
                    />
                </div>
            ) : (
                <>
                    <AgentMarkHint
                        ref={markHintRef}
                        text={dictionary.viewer.agent_mark_hint}
                    />
                    {/* GH-380: старый PDF на экране, а новая сборка уже идёт */}
                    {isCompiling && !showPdfLoading ? (
                        <div className="pdf-compile-status" role="status">
                            <span
                                className="pdf-compile-status__spinner"
                                aria-hidden
                            />
                            {dictionary.viewer.compiling}
                        </div>
                    ) : agentPdfMarksLoading && !showPdfLoading ? (
                        <div className="pdf-agent-marks-loading" role="status">
                            <span
                                className="pdf-agent-marks-loading__spinner"
                                aria-hidden
                            />
                            {dictionary.viewer.agent_marks_loading}
                        </div>
                    ) : null}
                    {showPdfLoading ? (
                        <div
                            style={{
                                position: 'absolute',
                                inset: 0,
                                zIndex: 1,
                                display: 'flex',
                                justifyContent: 'center',
                                alignItems: 'center',
                                pointerEvents: 'auto',
                                touchAction: 'none',
                            }}
                        >
                            <Typography text={dictionary.viewer.pdf_loading} />
                        </div>
                    ) : null}
                    <div
                        ref={containerRef}
                        onClick={handlePdfClick}
                        onMouseDown={handlePdfMouseDown}
                        onMouseMove={handlePdfMouseMove}
                        onMouseLeave={handlePdfMouseLeave}
                        className="pdf-result-scroll"
                        style={{
                            overflowX: 'auto',
                            // место под полосу есть всегда, см. pageWidthIn
                            overflowY: 'scroll',
                            height: '100%',
                            width: '100%',
                            flex: 1,
                            minHeight: 0,
                        }}
                    />
                </>
            )}
        </div>
    );
};
