import { expect, test, type Page } from '@playwright/test';
import type { Hunk, Program } from '../../model/domain.ts';
import {
    IMAGE_RECT_PT,
    LINE_FROM_TOP_PT,
    LINK_RECT_PT,
    makePdf,
    PAGE_HEIGHT_PT,
    PAGE_WIDTH_PT,
} from './fixtures/makePdf.ts';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-381: просмотрщик рисовал все страницы целиком и только потом снимал
 * заставку «Загрузка PDF…». На 150 страницах гость ждал и закрывал вкладку
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';
const PAGES = 150;
/** Страница, к которой переходят из редактора и по ссылке, номер с единицы */
const FAR_PAGE = 120;
const LINK_TOP_PT = 700;

const pages = (count: number) =>
    makePdf(
        Array.from({ length: count }, (_, index) =>
            index === 0 && count >= FAR_PAGE
                ? { link: { page: FAR_PAGE, top: LINK_TOP_PT } }
                : {}
        )
    );
const LONG_PDF = pages(PAGES);

const PROGRAM: Program = {
    segments: [
        {
            id: 1,
            type: 'latex',
            text: 'Long document',
            parameters: { visible: true },
        },
    ],
    parameters: { roundStrategy: 'noRound' },
};

type PdfAnswer = Buffer | { failAfter: Promise<void> };

/** Каждая сборка отдаёт следующий PDF из списка, последний повторяется */
async function openProject(
    page: Page,
    answers: PdfAnswer[] = [LONG_PDF],
    hunks: Hunk[] = []
) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    routeSetup.setupLatexProject();
    await routeSetup.setupGetProjectRequest(200, 'default', PROGRAM);
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupHunkRequestsWithState(hunks);
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    let builds = 0;
    await page.route(`**/public/project/${uuid}/compile/pdf**`, (route) =>
        route.fulfill({ json: { pdfUri: `/files/long-${builds++}.pdf` } })
    );
    await page.route('**/files/long-*.pdf', async (route) => {
        const build = Number(/long-(\d+)/.exec(route.request().url())?.[1]);
        const answer = answers[Math.min(build, answers.length - 1)];
        if (Buffer.isBuffer(answer)) {
            await route.fulfill({
                contentType: 'application/pdf',
                body: answer,
            });
            return;
        }
        await answer.failAfter;
        await route.fulfill({ status: 500, body: '' });
    });
    await page.goto(`/project/${uuid}`);
}

async function build(page: Page) {
    await page
        .locator('[data-pdf-page]')
        .evaluateAll((nodes) =>
            nodes.forEach((node) => node.setAttribute('data-old', ''))
        );
    await page.locator('.run-button').click();
    await expect(page.locator('[data-pdf-page][data-old]')).toHaveCount(0);
    await expect(page.locator('[data-pdf-page]').first()).toBeAttached();
    await expect(page.getByText('Loading PDF…')).toHaveCount(0);
}

/** Документ из опыта вместо длинного */
async function openPdf(page: Page, pdf: Buffer) {
    await openProject(page, [pdf]);
    await expect(page.locator('#ide-segment-0 .cm-content')).toBeVisible({
        timeout: 20000,
    });
    await build(page);
}

async function openLongPdf(page: Page) {
    await openProject(page);
    await expect(page.locator('#ide-segment-0 .cm-content')).toBeVisible({
        timeout: 20000,
    });
    await build(page);
}

const scroller = (page: Page) => page.locator('.pdf-result-scroll');
const scrollTo = (page: Page, share: number) =>
    scroller(page).evaluate((node, part) => {
        node.scrollTop = node.scrollHeight * part;
    }, share);
/** Страница встаёт верхом к верхнему краю колонки */
const showPage = (page: Page, pageNumber: number) =>
    page.locator(`[data-pdf-page="${pageNumber - 1}"]`).evaluate((node) => {
        const view = node.parentElement!;
        view.scrollTop +=
            node.getBoundingClientRect().top - view.getBoundingClientRect().top;
    });
const canvasCount = (page: Page) =>
    page.locator('.pdf-result-scroll [data-pdf-page] canvas').count();

/** На холсте страницы есть краска: пустой холст прошёл бы проверку видимости */
const isPainted = (page: Page, pageNumber: number) =>
    page.evaluate((index) => {
        const canvas = document.querySelector<HTMLCanvasElement>(
            `[data-pdf-page="${index}"] canvas`
        );
        if (!canvas?.width) {
            return false;
        }
        const { data } = canvas
            .getContext('2d')!
            .getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] > 0 && data[i] < 128) {
                return true;
            }
        }
        return false;
    }, pageNumber - 1);
const expectPainted = (page: Page, pageNumber: number) =>
    expect
        .poll(() => isPainted(page, pageNumber), {
            message: `страница ${pageNumber} нарисована`,
        })
        .toBe(true);

/** Насколько точка страницы (pt от её верха) отстоит от верхнего края колонки, px */
const pointOffset = (page: Page, pageNumber: number, fromTopPt: number) =>
    page
        .locator(`[data-pdf-page="${pageNumber - 1}"]`)
        .evaluate(
            (node, { fromTop, width }) => {
                const rect = node.getBoundingClientRect();
                const view = node.parentElement!.getBoundingClientRect();
                return rect.top - view.top + fromTop * (rect.width / width);
            },
            { fromTop: fromTopPt, width: PAGE_WIDTH_PT }
        )
        .then(Math.abs);

/** Холст страницы не отдаёт контекст заданное число раз: так падает отрисовка */
const breakPage = (page: Page, pageNumber: number, times: number) =>
    page.addInitScript(
        ({ index, count }) => {
            let left = count;
            const original = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (
                this: HTMLCanvasElement,
                ...args: unknown[]
            ) {
                if (this.parentElement?.dataset.pdfPage === index && left > 0) {
                    left -= 1;
                    throw new Error('no canvas context');
                }
                return Reflect.apply(original, this, args);
            } as typeof original;
        },
        { index: String(pageNumber - 1), count: times }
    );

type Frames = { holdFrames: () => void; releaseFrames: () => void };

/** pdf.js рисует холст по кадрам: без кадров страница застревает посреди отрисовки, а с ней и очередь */
const controlFrames = (page: Page) =>
    page.addInitScript(() => {
        const requestFrame = window.requestAnimationFrame.bind(window);
        const held: FrameRequestCallback[] = [];
        let holding = false;
        window.requestAnimationFrame = (callback) => {
            if (!holding) {
                return requestFrame(callback);
            }
            held.push(callback);
            return 0;
        };
        const frames: Frames = {
            holdFrames: () => {
                holding = true;
            },
            releaseFrames: () => {
                holding = false;
                held.splice(0).forEach((callback) => requestFrame(callback));
            },
        };
        Object.assign(window, frames);
    });

test.use({ viewport: { width: 1360, height: 900 } });

test('длинный PDF: заставка уходит после первых страниц, остальные рисуются у экрана', async ({
    page,
}) => {
    // сколько страниц готово в тот миг, когда заставка ушла
    await page.addInitScript(() => {
        let shown = false;
        new MutationObserver(() => {
            const now = document.body?.textContent?.includes('Loading PDF…');
            if (shown && !now) {
                Object.assign(window, {
                    readyPages: document.querySelectorAll(
                        '[data-pdf-page] .textLayer'
                    ).length,
                });
            }
            shown = Boolean(now);
        }).observe(document, { childList: true, subtree: true });
    });
    await openLongPdf(page);

    await expectPainted(page, 1);
    const readyPages = await page.evaluate(
        () => (window as unknown as { readyPages: number }).readyPages
    );
    expect(readyPages).toBeGreaterThan(0);
    expect(readyPages).toBeLessThan(10);
    // места есть у всех страниц, а холсты только у экрана
    await expect(
        page.locator('.pdf-result-scroll [data-pdf-page]')
    ).toHaveCount(PAGES);
    expect(await canvasCount(page)).toBeLessThan(20);
    // место страницы той же высоты, что и нарисованная: прокрутка не прыгает
    const heights = await page
        .locator('.pdf-result-scroll [data-pdf-page]')
        .evaluateAll((nodes) => [
            ...new Set(nodes.map((node) => (node as HTMLElement).offsetHeight)),
        ]);
    expect(heights).toHaveLength(1);

    // конец документа: последняя страница рисуется, первые отдают память
    await scrollTo(page, 1);
    await expectPainted(page, PAGES);
    await expect(page.locator('[data-pdf-page="0"] canvas')).toHaveCount(0);
    expect(await canvasCount(page)).toBeLessThan(20);

    // середина документа
    await showPage(page, PAGES / 2);
    await expectPainted(page, PAGES / 2);
});

test('длинный PDF: текст всех страниц доступен поиску браузера', async ({
    page,
}) => {
    await openLongPdf(page);

    // слои текста дорисовываются фоном и без прокрутки
    await expect(
        page.locator(`[data-pdf-page="${PAGES - 1}"] .textLayer`)
    ).toContainText(`Page ${PAGES}`, { timeout: 30_000 });
    expect(await canvasCount(page)).toBeLessThan(20);
});

test('длинный PDF: ссылка ведёт точно в место на дальней странице', async ({
    page,
}) => {
    await openLongPdf(page);

    const first = await page.locator('[data-pdf-page="0"]').boundingBox();
    const scale = first!.width / PAGE_WIDTH_PT;
    const { left, right, top, bottom } = LINK_RECT_PT;
    await page.mouse.click(
        first!.x + ((left + right) / 2) * scale,
        first!.y + ((top + bottom) / 2) * scale
    );

    await expect
        .poll(() => pointOffset(page, FAR_PAGE, PAGE_HEIGHT_PT - LINK_TOP_PT))
        .toBeLessThan(3);
    await expectPainted(page, FAR_PAGE);
});

test('длинный PDF: переход из редактора точно ведёт на дальнюю страницу', async ({
    page,
}) => {
    await openLongPdf(page);
    await page.route(`**/public/project/${uuid}/navigation/pdf`, (route) =>
        route.fulfill({ json: { page: FAR_PAGE, x: 72, y: LINE_FROM_TOP_PT } })
    );

    await page.locator('#ide-segment-0 .cm-content').click();
    await page.getByRole('button', { name: 'Go to PDF' }).first().click();

    // просмотрщик встаёт на верх строки, на 10 pt выше её основания
    await expect
        .poll(() => pointOffset(page, FAR_PAGE, LINE_FROM_TOP_PT - 10), {
            timeout: 10_000,
        })
        .toBeLessThan(3);
    await expectPainted(page, FAR_PAGE);
});

test('длинный PDF: после пересборки открыт на том же месте', async ({
    page,
}) => {
    await openLongPdf(page);
    // один скачок, а не колесо: место помнилось предпоследнее, и документ открывался с начала
    await showPage(page, PAGES / 2);
    await expectPainted(page, PAGES / 2);
    const before = await scroller(page).evaluate((node) => node.scrollTop);

    await build(page);

    await expect
        .poll(() => scroller(page).evaluate((node) => node.scrollTop))
        .toBe(before);
    await expectPainted(page, PAGES / 2);
});

test('длинный PDF: смена масштаба браузера в середине рисует страницы на экране', async ({
    page,
}) => {
    await page.addInitScript(() => {
        let dpr = window.devicePixelRatio;
        Object.defineProperty(window, 'devicePixelRatio', {
            configurable: true,
            get: () => dpr,
        });
        Object.assign(window, {
            zoomBy: (value: number) => {
                dpr *= value;
                window.dispatchEvent(new Event('resize'));
            },
        });
    });
    await openLongPdf(page);
    await showPage(page, PAGES / 2);
    await expectPainted(page, PAGES / 2);
    const middle = page.locator(`[data-pdf-page="${PAGES / 2 - 1}"] canvas`);
    const width = () =>
        middle.evaluate((node) => (node as HTMLCanvasElement).width);
    const before = await width();

    await page.evaluate(() =>
        (window as unknown as { zoomBy: (value: number) => void }).zoomBy(2)
    );

    // холст той же страницы вдвое плотнее
    await expect.poll(width).toBeGreaterThan(before * 1.9);
    await expectPainted(page, PAGES / 2);
    expect(await canvasCount(page)).toBeLessThan(20);
});

test('страницы разного размера: место каждой своё и дальняя рисуется', async ({
    page,
}) => {
    const sizes = Array.from({ length: 60 }, (_, index) =>
        index % 2 ? { width: 842, height: 595 } : {}
    );
    await openProject(page, [makePdf(sizes)]);
    await build(page);

    const heights = await page.locator('[data-pdf-page]').evaluateAll((nodes) =>
        nodes.slice(0, 2).map((node) => {
            const { width, height } = node.getBoundingClientRect();
            return Math.round((height / width) * 100) / 100;
        })
    );
    expect(heights).toEqual([1.42, 0.71]);
    await scrollTo(page, 1);
    await expectPainted(page, 60);
    await expect(page.locator('[data-pdf-page="0"] canvas')).toHaveCount(0);
});

test('высокий контраст: место страницы без холста остаётся белым', async ({
    page,
}) => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark' });
    await openLongPdf(page);

    await expect(page.locator(`[data-pdf-page="${PAGES - 1}"]`)).toHaveCSS(
        'background-color',
        'rgb(255, 255, 255)'
    );
});

test('скрытая колонка не теряет нарисованные страницы', async ({ page }) => {
    await openLongPdf(page);
    // не начало документа: у скрытой колонки прокрутка читается нулём
    await showPage(page, PAGES / 2);
    await expectPainted(page, PAGES / 2);
    const canvas = await page
        .locator(`[data-pdf-page="${PAGES / 2 - 1}"] canvas`)
        .elementHandle();

    await page.getByRole('tab', { name: 'AI agent' }).click();
    await expect(page.locator('.result-container')).toBeHidden();
    // события колонки приходят со следующим кадром
    await page.waitForTimeout(300);
    await page.getByRole('tab', { name: 'Final document' }).click();
    await expect(page.locator('.result-container')).toBeVisible();

    // тот же холст: PDF не мигает белым
    expect(await canvas?.evaluate((node) => node.isConnected)).toBe(true);
    expect(await isPainted(page, PAGES / 2)).toBe(true);
    // и прокрутка после возврата рисует страницы как раньше
    await scrollTo(page, 1);
    await expectPainted(page, PAGES);
});

test('сбой одной страницы не мешает остальным', async ({ page }) => {
    await breakPage(page, 2, Number.MAX_SAFE_INTEGER);
    await openLongPdf(page);

    await expectPainted(page, 1);
    // вторая страница не рисуется никогда, а очередь идёт дальше
    await expect(
        page.locator(`[data-pdf-page="${PAGES - 1}"] .textLayer`)
    ).toContainText(`Page ${PAGES}`, { timeout: 30_000 });
    await showPage(page, 3);
    await expectPainted(page, 3);
    expect(await isPainted(page, 2)).toBe(false);
});

for (const pageNumber of [1, 2]) {
    test(`разовый сбой страницы ${pageNumber} проходит сам`, async ({
        page,
    }) => {
        await breakPage(page, pageNumber, 1);
        await openLongPdf(page);

        await expectPainted(page, pageNumber);
    });
}

test('отрисовка страницы, с которой ушли, не держит остальные', async ({
    page,
}) => {
    await controlFrames(page);
    await openLongPdf(page);
    await expectPainted(page, 1);
    await page.evaluate(() => (window as unknown as Frames).holdFrames());
    await showPage(page, PAGES / 2);
    await expect(
        page.locator(`[data-pdf-page="${PAGES / 2 - 1}"] canvas`)
    ).toBeAttached();

    await scrollTo(page, 1);

    // очередь бросила её и взялась за конец документа
    await expect(
        page.locator(`[data-pdf-page="${PAGES - 1}"] canvas`)
    ).toBeAttached();
    await expect(
        page.locator(`[data-pdf-page="${PAGES / 2 - 1}"] canvas`)
    ).toHaveCount(0);
});

test('пересборки не копят воркеры pdf.js', async ({ page }) => {
    await openLongPdf(page);
    await build(page);
    await build(page);
    await expectPainted(page, 1);

    await expect
        .poll(
            () =>
                page.workers().filter((worker) => /pdf/i.test(worker.url()))
                    .length
        )
        .toBe(1);
});

test('сбой загрузки прежнего PDF не прячет новый', async ({ page }) => {
    let failFirst = () => {};
    const failAfter = new Promise<void>((resolve) => (failFirst = resolve));
    await openProject(page, [{ failAfter }, pages(5)]);
    const firstRequest = page.waitForRequest('**/files/long-0.pdf');
    await page.locator('.run-button').click();
    await firstRequest;
    await expect(page.locator('.run-button')).toBeEnabled();
    await page.locator('.run-button').click();
    await expectPainted(page, 1);

    failFirst();

    await page.waitForTimeout(500);
    expect(await isPainted(page, 1)).toBe(true);
});

test('отметка агента на дальней странице стоит у своей строки', async ({
    page,
}) => {
    await controlFrames(page);
    // очередь застревает на второй странице, она за нижним краем экрана: текст
    // дальней страницы не придёт, пока её не отпустят
    await page.addInitScript(() => {
        new MutationObserver((_, observer) => {
            if (document.querySelector('[data-pdf-page="1"] canvas')) {
                observer.disconnect();
                (window as unknown as Frames).holdFrames();
            }
        }).observe(document, { childList: true, subtree: true });
    });
    await new RouteSetup(page).showAgentPdfMarks();
    const mark = (hunkId: string, pageNumber: number) => ({
        hunkId,
        top: { page: pageNumber, y: LINE_FROM_TOP_PT - 30 },
        bottom: { page: pageNumber, y: LINE_FROM_TOP_PT + 5 },
    });
    await page.route(`**/public/project/${uuid}/navigation/hunks`, (route) =>
        route.fulfill({
            json: {
                pdfUri: '/files/long-0.pdf',
                marks: [mark('near', 1), mark('far', FAR_PAGE)],
            },
        })
    );
    await openProject(
        page,
        [LONG_PDF],
        ['near', 'far'].map((id) => ({
            id,
            type: 'addLinesToSegment',
            segmentId: 1,
            startLine: 1,
            endLine: 1,
        }))
    );
    await build(page);

    const far = page.locator(
        `[data-pdf-page="${FAR_PAGE - 1}"] > .pdf-agent-mark`
    );
    await expect(far).toBeAttached();
    // строки дальней страницы берутся заранее, и отметки встают второй раз
    await page.waitForTimeout(500);
    // страницу ещё не рисовали, а отметка уже на месте: в долях высоты страницы
    const top = await far.evaluate(
        (node) =>
            (node as HTMLElement).offsetTop /
            (node.parentElement as HTMLElement).offsetHeight
    );
    expect(top).toBeGreaterThan((LINE_FROM_TOP_PT - 45) / PAGE_HEIGHT_PT);
    expect(top).toBeLessThan(LINE_FROM_TOP_PT / PAGE_HEIGHT_PT);

    // текст дальней страницы не пересоздаёт отметки: иначе пропадала подсказка под мышью
    const near = await page
        .locator('[data-pdf-page="0"] > .pdf-agent-mark')
        .elementHandle();
    const farText = page.locator(
        `[data-pdf-page="${FAR_PAGE - 1}"] .textLayer`
    );
    await expect(farText).toHaveCount(0);
    await page.evaluate(() => (window as unknown as Frames).releaseFrames());
    await expect(farText).toContainText(`Page ${FAR_PAGE}`, {
        timeout: 30_000,
    });
    expect(await near?.evaluate((node) => node.isConnected)).toBe(true);
});

test.describe('телефон', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('возврат с экрана редактора не теряет нарисованные страницы', async ({
        page,
    }) => {
        const show = async (view: string) => {
            await page.locator('.mobile-view-switcher-bar__toggle').click();
            await page.getByRole('option', { name: view, exact: true }).click();
        };
        await openProject(page);
        await show('Editor');
        await page.getByRole('button', { name: /Run/i }).click();
        await show('PDF');
        await showPage(page, PAGES / 2);
        await expectPainted(page, PAGES / 2);
        const canvas = await page
            .locator(`[data-pdf-page="${PAGES / 2 - 1}"] canvas`)
            .elementHandle();

        await show('Editor');
        await expect(page.locator('.result-container')).toBeHidden();
        await page.waitForTimeout(300);
        await show('PDF');
        await expect(page.locator('.result-container')).toBeVisible();

        expect(await canvas?.evaluate((node) => node.isConnected)).toBe(true);
    });
});

/** Краска в точке страницы (pt от верха и левого края): красный, зелёный и синий */
const colorAt = (page: Page, pageNumber: number, x: number, y: number) =>
    page.evaluate(
        ({ index, x, y, width }) => {
            const canvas = document.querySelector<HTMLCanvasElement>(
                `[data-pdf-page="${index}"] canvas`
            );
            if (!canvas?.width) {
                return null;
            }
            const scale = canvas.width / width;
            return [
                ...canvas
                    .getContext('2d')!
                    .getImageData(x * scale, y * scale, 1, 1).data,
            ].slice(0, 3);
        },
        { index: pageNumber - 1, x, y, width: PAGE_WIDTH_PT }
    );

// GH-419: без декодера из ресурсов pdf.js картинка молча пропадала со страницы
test('a JPEG2000 image is drawn', async ({ page }) => {
    await openPdf(page, makePdf([{ jpeg2000: true }]));
    const middle = IMAGE_RECT_PT.size / 2;
    await expect
        .poll(async () => {
            const color = await colorAt(
                page,
                1,
                IMAGE_RECT_PT.left + middle,
                IMAGE_RECT_PT.top + middle
            );
            return color && color[0] > 150 && color[1] < 90 && color[2] < 90;
        })
        .toBe(true);
});

/** Ширина страницы и колонки без полосы прокрутки */
const widths = (page: Page, pageNumber = 1) =>
    page.locator(`[data-pdf-page="${pageNumber - 1}"]`).evaluate((node) => ({
        page: node.getBoundingClientRect().width,
        column: node.parentElement!.clientWidth - 8,
    }));
/** Сколько пикселей холста приходится на пиксель страницы: один холст растянуть мало */
const sharpness = (page: Page, pageNumber: number) =>
    page
        .locator(`[data-pdf-page="${pageNumber - 1}"] canvas`)
        .evaluate(
            (canvas) =>
                (canvas as HTMLCanvasElement).width /
                canvas.getBoundingClientRect().width /
                window.devicePixelRatio
        );

// GH-420: размер страниц считался один раз, при загрузке PDF
test('pages follow the width of the column and keep the reading place', async ({
    page,
}) => {
    let downloads = 0;
    page.on('request', (request) => {
        downloads += /long-\d+\.pdf/.test(request.url()) ? 1 : 0;
    });
    await page.setViewportSize({ width: 1360, height: 800 });
    await openLongPdf(page);
    await showPage(page, 60);
    await expectPainted(page, 60);
    const loaded = downloads;

    for (const width of [1000, 1500]) {
        const before = await widths(page, 60);
        await page.setViewportSize({ width, height: 800 });
        await expect
            .poll(async () => {
                const now = await widths(page, 60);
                return (
                    now.column !== before.column &&
                    Math.abs(now.page - now.column) < 1
                );
            })
            .toBe(true);
        // та же страница у верхнего края, и холст нарисован под новую ширину
        expect(Math.abs(await pointOffset(page, 60, 0))).toBeLessThan(3);
        await expect.poll(() => sharpness(page, 60)).toBeCloseTo(1, 1);
        await expectPainted(page, 60);
        // текст едет вместе со страницей
        const line = page
            .locator('[data-pdf-page="59"] .textLayer span')
            .filter({ hasText: 'Page 60' });
        const box = await line.boundingBox();
        const column = await scroller(page).boundingBox();
        const { page: pageWidth } = await widths(page, 60);
        expect(
            Math.abs(box!.x - column!.x - (72 / PAGE_WIDTH_PT) * pageWidth)
        ).toBeLessThan(4);
    }
    expect(downloads).toBe(loaded);
});

// GH-420: каждая смена ширины раскладывала заново текст всех страниц, и на
// длинном документе редактор подвисал на секунды
test('the text far from the screen is found but not laid out', async ({
    page,
}) => {
    await openLongPdf(page);
    const laidOut = (pageNumber: number) =>
        page
            .locator(`[data-pdf-page="${pageNumber - 1}"] .textLayer span`)
            .filter({ hasText: `Page ${pageNumber}` })
            .evaluate((node) =>
                node.checkVisibility({ contentVisibilityAuto: true })
            );
    await expect.poll(() => laidOut(1), { timeout: 20_000 }).toBe(true);
    await expect.poll(() => laidOut(FAR_PAGE), { timeout: 20_000 }).toBe(false);
    await showPage(page, FAR_PAGE);
    await expect.poll(() => laidOut(FAR_PAGE)).toBe(true);
});

// GH-420: холст больше предела браузера остаётся белым без ошибки
test('a huge sheet after a tiny first page is drawn', async ({ page }) => {
    await openPdf(
        page,
        makePdf([
            { width: 100, height: 140 },
            { width: 2384, height: 3370 },
        ])
    );
    await showPage(page, 2);
    await expectPainted(page, 2);
    const size = await page
        .locator('[data-pdf-page="1"] canvas')
        .evaluate((canvas) => {
            const { width, height } = canvas as HTMLCanvasElement;
            return { side: Math.max(width, height), area: width * height };
        });
    expect(size.side).toBeLessThanOrEqual(16384);
    expect(size.area).toBeLessThanOrEqual(2 ** 25 + 16384);
});
