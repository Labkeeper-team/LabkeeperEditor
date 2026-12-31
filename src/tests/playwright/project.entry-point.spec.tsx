import { expect, test, type Locator, type Page } from '@playwright/test';
import {
    closeButton,
    DOCUMENT,
    fileTitle,
    filler,
    openProject,
    PROJECT_ID,
    segments,
    serveProject,
    treeRow,
} from './entryPointServer.ts';

/** GH-401: точка входа проекта: главный файл .tex или сегменты */

const FILES = {
    'thesis.tex': DOCUMENT,
    'chapter.tex': 'Глава',
    'parts/intro.tex': 'Вступление',
    'fig.svg': null,
};

/** Как в редакторе: по платформе, которую видит страница */
const mod = (page: Page) =>
    page.evaluate(() =>
        /mac/i.test(navigator.userAgent) &&
        !/iphone|ipad|ipod/i.test(navigator.userAgent)
            ? 'Meta'
            : 'Control'
    );
const note = (page: Page) => page.locator('.tex-entry-note');
const openManager = (page: Page) =>
    page.locator('div.file-manager-button').click();
const openSettings = (page: Page) =>
    page.locator('.code-settings-anchor .dropdown-menu-container').click();
const entryPointSelect = (page: Page) =>
    page.getByTestId('project-entry-point');
const openMenuOf = (page: Page, name: string) =>
    treeRow(page, name).locator('.dropdown-menu-container').click();
const mainMark = (page: Page, name: string) =>
    treeRow(page, name).locator('.tree-main-file');
const runButton = (page: Page) =>
    page.locator('.editor-container').getByRole('button', { name: 'Run' });
const toast = (page: Page, text: string) =>
    page.locator('.Toastify__toast').filter({ hasText: text });

test.describe('desktop', () => {
    test.use({ viewport: { width: 1360, height: 850 } });

    test('settings change the entry point and keep the open screen', async ({
        page,
    }) => {
        const server = await serveProject(page, { files: FILES });
        await openProject(page);
        await expect(segments(page)).toBeVisible();

        await openSettings(page);
        const select = entryPointSelect(page);
        const chosen = select.locator('.selected-value');
        await expect(chosen).toHaveText('Segments (program.json)');
        await expect(select.locator('li')).toHaveCount(0);
        await chosen.click();
        await expect(select.locator('li')).toHaveText([
            'Segments (program.json)',
            'chapter.tex',
            'parts/intro.tex',
            'thesis.tex',
        ]);
        await select.locator('li').last().click();

        await expect.poll(() => server.entryPoint).toBe('thesis.tex');
        await expect(chosen).toHaveText('thesis.tex');
        await expect(select.locator('li')).toHaveCount(0);
        // сегменты остались на экране, над ними сказано, что PDF не из них
        await expect(segments(page)).toBeVisible();
        await expect(note(page)).toContainText(
            'The PDF is built from thesis.tex, the text of the segments does not get into it'
        );
        // меню настроек закрывается, когда курсор ушёл с него
        await page.locator('.viewer-container').hover();
        await note(page).getByRole('button', { name: 'Open the file' }).click();
        await expect(fileTitle(page)).toHaveText('thesis.tex');
    });

    test('the example of section 2: the build goes from the main file', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            segments: [],
        });
        await openProject(page);
        await expect(fileTitle(page)).toHaveText('thesis.tex');

        await expect(runButton(page)).toBeEnabled();
        await page.keyboard.press(`${await mod(page)}+Enter`);
        await expect.poll(() => server.compiles).toBe(1);
        await expect(
            page.locator('.viewer-container canvas').first()
        ).toBeVisible();
    });

    test('without segments and a main file there is nothing to run', async ({
        page,
    }) => {
        await serveProject(page, { files: FILES, segments: [] });
        await openProject(page);
        await expect(page.locator('.editor-container .run-button')).toHaveClass(
            /disabled/
        );
    });

    test('the file manager marks the main file and changes it', async ({
        page,
    }) => {
        const server = await serveProject(page, { files: FILES });
        await openProject(page);
        await openManager(page);
        await expect(mainMark(page, 'program.json')).toBeVisible();
        await expect(mainMark(page, 'thesis.tex')).toHaveCount(0);

        await openMenuOf(page, 'thesis.tex');
        await page.getByText('Make main', { exact: true }).click();
        await expect(mainMark(page, 'thesis.tex')).toHaveAttribute(
            'title',
            'Main file: the PDF is built from it'
        );
        await expect(mainMark(page, 'program.json')).toHaveCount(0);

        // картинку главной не сделать, а сегменты можно
        await openMenuOf(page, 'fig.svg');
        await expect(page.getByText('Delete', { exact: true })).toBeVisible();
        await expect(page.getByText('Make main', { exact: true })).toHaveCount(
            0
        );
        await openMenuOf(page, 'program.json');
        await page.getByText('Make main', { exact: true }).click();
        await expect.poll(() => server.entryPoint).toBeNull();
    });

    test('program.json is hidden while there are no segments and the PDF is built from a file', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            segments: [],
        });
        await openProject(page);
        await openManager(page);
        await expect(mainMark(page, 'thesis.tex')).toBeVisible();
        await expect(treeRow(page, 'program.json')).toHaveCount(0);

        // список файлов не загрузился: пустого места от строки не остаётся
        server.fail['GET /file/list'] = 500;
        await page.reload();
        await openManager(page);
        await expect(page.locator('.manager-retry')).toBeVisible();
        await expect(page.locator('.manager-body__segments')).toHaveCount(0);
        server.fail = {};
        await page.locator('.manager-retry').click();
        await expect(treeRow(page, 'thesis.tex')).toBeVisible();

        // PDF снова из сегментов: их надо где-то открыть, хотя пока их нет
        await openSettings(page);
        await entryPointSelect(page).locator('.selected-value').click();
        await entryPointSelect(page).locator('li').first().click();
        await expect.poll(() => server.entryPoint).toBeNull();
        await expect(mainMark(page, 'program.json')).toBeVisible();
    });

    test('segments deleted by the agent keep program.json until the decision', async ({
        page,
    }) => {
        await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            segments: [],
            hunks: [
                {
                    id: 'd',
                    type: 'deleteSegment',
                    segmentId: 1,
                    text: 'Введение',
                },
            ],
        });
        await openProject(page);
        await openManager(page);
        await treeRow(page, 'program.json').click();
        await expect(page.getByTestId('deleted-segment')).toContainText(
            'Введение'
        );
    });

    // GH-452: сегменты включают точкой входа, отдельной кнопки для них нет
    test('without segments the settings lead to them', async ({ page }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            segments: [],
        });
        await openProject(page);
        await openManager(page);
        await expect(page.locator('.file-tree-toolbar-button')).toHaveText([
            '+ Add files',
            '+ Create file',
            '+ New folder',
        ]);

        await openSettings(page);
        await entryPointSelect(page).locator('.selected-value').click();
        await entryPointSelect(page).locator('li').first().click();
        await expect.poll(() => server.entryPoint).toBeNull();
        await treeRow(page, 'program.json').click();
        // тот же выбор типа, что у пустого проекта из сегментов
        await page
            .locator('.ide-container')
            .getByText('Latex', { exact: true })
            .click();
        await expect.poll(() => server.segments.length).toBe(1);
    });

    test('the last segment deleted next to the main file can be returned', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
        });
        await openProject(page);
        await openManager(page);
        await treeRow(page, 'program.json').click();
        await page
            .locator('.segment-editor-container .dropdown-menu-container')
            .click();
        await page.locator('.delete-segment-container').click();
        await expect.poll(() => server.segments.length).toBe(0);
        await closeButton(page).click();
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        // удаление ещё можно отменить, а отмена живёт на экране сегментов
        await treeRow(page, 'program.json').click();
        await page.keyboard.press(`${await mod(page)}+z`);
        await expect.poll(() => server.segments.length).toBe(1);
    });

    // GH-447: рядом с program.json стояло «Файлов пока нет»
    test('an empty project shows program.json and does not say there are no files', async ({
        page,
    }) => {
        await serveProject(page, { files: {} });
        await openProject(page);
        await openManager(page);
        await expect(treeRow(page, 'program.json')).toBeVisible();
        await expect(page.locator('.file-tree-empty')).toHaveCount(0);
    });

    // GH-445: имя занято описанием проекта в архиве
    test('project.json already in the project is explained and renamed by the button', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            files: { ...FILES, 'project.json': '{}' },
        });
        await openProject(page);
        await openManager(page);
        await treeRow(page, 'project.json').click();
        const note = page.getByRole('note');
        await expect(note).toContainText('The name project.json is taken');
        await note.getByRole('button', { name: 'Rename' }).click();
        await expect(fileTitle(page)).toHaveText('project(1).json');
        await expect(note).toHaveCount(0);
        expect(Object.keys(server.files)).toContain('project(1).json');
        expect(Object.keys(server.files)).not.toContain('project.json');
    });

    test('a long path chosen in the settings does not stretch the menu', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1680, height: 900 });
        const long =
            'chapters/03-experimental-results/measurement-setup-and-calibration.tex';
        const server = await serveProject(page, {
            files: { ...FILES, [long]: DOCUMENT },
        });
        await openProject(page);
        await openManager(page);
        await openSettings(page);
        const menu = page.locator(
            '.code-settings-anchor .dropdown-menu-content-container'
        );
        const width = async () => (await menu.boundingBox())!.width;
        const before = await width();
        const select = entryPointSelect(page);
        await select.locator('.selected-value').click();
        await select.locator('li', { hasText: long }).click();
        await expect.poll(() => server.entryPoint).toBe(long);
        await expect(select.locator('.selected-value')).toHaveText(long);

        expect(await width()).toBe(before);
        const column = (await page.locator('.editor-container').boundingBox())!;
        expect((await menu.boundingBox())!.x).toBeGreaterThanOrEqual(column.x);
    });

    test('a whole document is not offered to be included while it loads', async ({
        page,
    }) => {
        await serveProject(page, {
            files: { ...FILES, 'article.tex': DOCUMENT },
            segments: ['\\input{chapter.tex}'],
        });
        await openProject(page);
        await openManager(page);
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => (release = resolve));
        await page.route('**/stored/article.tex', async (route) => {
            await held;
            await route.fallback();
        });
        await treeRow(page, 'article.tex').click();
        await expect(fileTitle(page)).toHaveText('article.tex');
        await expect(
            page.locator('.text-file-editor-body .ide-loading-spinner')
        ).toBeVisible();
        await expect(note(page)).toHaveCount(0);

        release();
        await expect(note(page)).toContainText('whole document');
        await expect(
            note(page).getByRole('button', { name: 'Include' })
        ).toHaveCount(0);
    });

    test('what is typed in the chat is not cut off by the closed file', async ({
        page,
    }) => {
        await serveProject(page, { entryPoint: 'thesis.tex', files: FILES });
        await openProject(page);
        await openManager(page);
        await treeRow(page, 'chapter.tex').click();
        await expect(fileTitle(page)).toHaveText('chapter.tex');
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => (release = resolve));
        await page.route('**/file/upload**', async (route) => {
            await held;
            await route.fallback();
        });
        await page.locator('.text-file-editor-panel .cm-content').click();
        await page.keyboard.type('правка');
        await closeButton(page).click();

        const chat = page.locator('.agent-chat__input .cm-content');
        await chat.click();
        // латиницей: кириллицу Playwright вставляет мимо фокуса
        await page.keyboard.type('Add an ');
        release();
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        await page.keyboard.type('introduction');
        await expect(chat).toHaveText('Add an introduction');
    });

    test('a project that did not open has no bar of the previous one', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
        });
        const second = '33333333-3333-4333-8333-333333333333';
        await page.route('**/api/v4/public/project/all**', (route) =>
            route.fulfill({
                contentType: 'application/json',
                body: JSON.stringify({
                    projects: [
                        { projectId: PROJECT_ID, title: 'Диплом' },
                        { projectId: second, title: 'Второй' },
                    ].map((project) => ({
                        ...project,
                        userId: 1,
                        projectType: 'latex',
                        lastModified: '2026-12-24T10:00:00Z',
                        creationTime: '2026-12-24T10:00:00Z',
                    })),
                }),
            })
        );
        await page.route(`**/project/${second}/get`, (route) =>
            route.fulfill({ status: 500, body: '' })
        );
        const row = (title: string) =>
            page.locator('tr').filter({ hasText: title });

        await page.goto('/projects');
        await row('Диплом').click();
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        await page.goBack();
        await row('Второй').click();
        await expect(page.locator('.ide-loading-caption')).toBeVisible();
        // на экране была бы полоса прежнего проекта, и её кнопка меняла бы его
        await expect(note(page)).toHaveCount(0);
        expect(server.entryPoint).toBe('thesis.tex');
    });

    /** Список из двух проектов. Второй сервер отдаёт, только когда его отпустят */
    async function withSecondProject(page: Page) {
        const second = '33333333-3333-4333-8333-333333333333';
        const listed = (projectId: string, title: string) => ({
            projectId,
            title,
            userId: 1,
            isPublic: false,
            projectType: 'latex',
            lastModified: '2026-12-24T10:00:00Z',
            creationTime: '2026-12-24T10:00:00Z',
        });
        await page.route('**/api/v4/public/project/all**', (route) =>
            route.fulfill({
                json: {
                    projects: [
                        listed(PROJECT_ID, 'Диплом'),
                        listed(second, 'Второй'),
                    ],
                },
            })
        );
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => (release = resolve));
        await page.route(`**/project/${second}/get`, async (route) => {
            await held;
            await route.fulfill({
                json: {
                    ...listed(second, 'Второй'),
                    entryPoint: 'thesis.tex',
                    program: {
                        segments: [],
                        parameters: { roundStrategy: 'noRound' },
                    },
                },
            });
        });
        const open = (title: string) =>
            page.locator('tr').filter({ hasText: title }).click();
        return { second, open, release };
    }

    test('a file pressed while another project loads is not saved into the previous one', async ({
        page,
    }) => {
        await serveProject(page, { entryPoint: 'thesis.tex', files: FILES });
        const { second, open, release } = await withSecondProject(page);
        const uploads: string[] = [];
        page.on('request', (request) => {
            if (request.url().includes('/file/upload')) {
                uploads.push(request.url());
            }
        });
        await page.goto('/projects');
        await open('Диплом');
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        await page.goBack();
        await open('Второй');
        await openManager(page);
        // списка второго проекта ещё нет, а файлов первого уже не видно
        await expect(
            page.locator('.manager-body .ide-loading-spinner')
        ).toBeVisible();
        await expect(treeRow(page, 'thesis.tex')).toHaveCount(0);
        release();
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        await page.locator('.text-file-editor-panel .cm-content').click();
        await page.keyboard.type('x');
        await expect.poll(() => uploads.length).toBe(1);
        expect(uploads[0]).toContain(second);
    });

    test('text that was not saved is there when the project is opened again', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
        });
        const { open } = await withSecondProject(page);
        await page.goto('/projects');
        await open('Диплом');
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        server.fail['PUT /file/upload'] = 500;
        const code = page.locator('.text-file-editor-panel .cm-content');
        await code.click();
        await page.keyboard.type('typed text ');
        await page.goBack();
        await open('Диплом');
        // пока файл пробует сохраниться, на его месте индикатор
        await expect(
            page.locator('.editor-container .ide-loading-spinner')
        ).toBeVisible();
        await expect(toast(page, 'Could not save the file')).toBeVisible({
            timeout: 15_000,
        });
        await expect(code).toContainText('typed text');

        delete server.fail['PUT /file/upload'];
        await code.click();
        await page.keyboard.type('more ');
        await expect
            .poll(() => server.files['thesis.tex'])
            .toContain('typed text');
    });

    test('an old copy of a project is not shown when the server does not answer', async ({
        page,
    }) => {
        const server = await serveProject(page, { segments: ['Старый текст'] });
        const open = () =>
            page.locator('tr').filter({ hasText: 'Диплом' }).click();
        await page.goto('/projects');
        await open();
        await expect(segments(page)).toContainText('Старый текст');
        await page.goBack();

        // тем временем проект изменили в другой вкладке
        server.segments = [{ ...server.segments[0], text: 'Новый текст' }];
        server.fail['GET /get'] = 500;
        await open();
        await expect(page.locator('.ide-loading-caption')).toContainText(
            'Internal error'
        );
        await expect(segments(page)).toHaveCount(0);

        await page.goBack();
        delete server.fail['GET /get'];
        await open();
        await expect(segments(page)).toContainText('Новый текст');
        expect(server.requests).not.toContain('POST /program');
    });

    test('«Editor» after a project that was not found opens the default one', async ({
        page,
    }) => {
        await serveProject(page, { entryPoint: 'thesis.tex', files: FILES });
        const missing = '99999999-9999-4999-8999-999999999999';
        await page.route(`**/project/${missing}/get`, (route) =>
            route.fulfill({ status: 404, json: {} })
        );
        // проект по умолчанию тот же, что отдаёт заглушка сервера
        await page.route('**/api/v4/public/project/default**', async (route) =>
            route.fulfill({
                json: await page.evaluate(
                    (id) =>
                        fetch(`/api/v4/public/project/${id}/get`).then(
                            (response) => response.json()
                        ),
                    PROJECT_ID
                ),
            })
        );
        await page.goto(`/project/${missing}`);
        await expect(page.locator('.ide-loading-caption')).toBeVisible();
        await page.locator('.header-tokens__add').click();
        await expect(page).toHaveURL('/tokens');
        await page
            .locator('.marketing-header__right')
            .getByRole('button', { name: 'Editor' })
            .click();

        await expect(page).toHaveURL(`/project/${PROJECT_ID}`);
        await expect(page.locator('.ide-loading-caption')).toHaveCount(0);
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        await openManager(page);
        await treeRow(page, 'chapter.tex').click();
        await expect(fileTitle(page)).toHaveText('chapter.tex');
    });

    test('«Run» explains every time why there is no build', async ({
        page,
    }) => {
        const server = await serveProject(page, { segments: ['Введение'] });
        await openProject(page);
        server.fail['POST /program'] = 500;
        await page.locator('#ide-segment-0 .cm-content').click();
        await page.keyboard.type('x');
        const message = toast(page, 'The changes are not saved');
        await runButton(page).click();
        await expect(message).toBeVisible();
        for (const again of [
            runButton(page),
            message.getByRole('button', { name: 'Try again' }),
        ]) {
            await message.evaluate((node) => node.setAttribute('data-old', ''));
            await again.click();
            await expect(
                page.locator('.Toastify__toast:not([data-old])')
            ).toBeVisible();
            // прежнее уходит, и сообщение на экране одно
            await expect(message).toHaveCount(1);
        }
        expect(server.compiles).toBe(0);
    });

    test('the keyboard scrolls the segments after a click beside the text', async ({
        page,
    }) => {
        await serveProject(page, {
            files: FILES,
            segments: Array.from({ length: 30 }, (_, i) => `Segment ${i + 1}`),
        });
        await openProject(page);
        await expect(page.locator('#ide-segment-0')).toBeVisible();
        const top = () => segments(page).evaluate((node) => node.scrollTop);
        const box = (await segments(page).boundingBox())!;
        await page.mouse.click(box.x + 2, box.y + 40);
        await page.keyboard.press('PageDown');
        await expect.poll(top).toBeGreaterThan(100);

        // и после того, как фокус на экран поставило само приложение
        await openManager(page);
        await treeRow(page, 'chapter.tex').click();
        await expect(fileTitle(page)).toHaveText('chapter.tex');
        await closeButton(page).click();
        await expect(segments(page)).toBeVisible();
        expect(await top()).toBe(0);
        const again = (await segments(page).boundingBox())!;
        await page.mouse.click(again.x + 2, again.y + 40);
        await page.keyboard.press('End');
        await expect.poll(top).toBeGreaterThan(100);
    });

    test('the code of a file looks like the code of a segment', async ({
        page,
    }) => {
        await serveProject(page, {
            files: { 'thesis.tex': DOCUMENT, 'notes.txt': 'Заметки' },
            segments: [DOCUMENT],
        });
        await openProject(page);
        /** Фон, на котором человек видит узел: первый непрозрачный снизу вверх */
        const look = (root: string) =>
            page
                .locator(`${root} .cm-line`)
                .first()
                .evaluate((line) => {
                    const backgroundOf = (node: Element | null): string => {
                        for (let at = node; at; at = at.parentElement) {
                            const color = getComputedStyle(at).backgroundColor;
                            if (color !== 'rgba(0, 0, 0, 0)') {
                                return color;
                            }
                        }
                        return '';
                    };
                    const { color, fontFamily, fontSize, lineHeight } =
                        getComputedStyle(line);
                    const editor = line.closest('.cm-editor')!;
                    return {
                        code: backgroundOf(line),
                        numbers: backgroundOf(
                            editor.querySelector('.cm-gutters')
                        ),
                        color,
                        fontFamily,
                        fontSize,
                        lineHeight,
                    };
                });
        await expect(segments(page)).toBeVisible();
        const segment = await look('.segment-editor-container');
        expect(segment.code).toBe('rgb(241, 245, 255)');

        await openManager(page);
        for (const name of ['thesis.tex', 'notes.txt']) {
            await treeRow(page, name).click();
            await expect(fileTitle(page)).toHaveText(name);
            await expect
                .poll(() => look('.text-file-editor-panel'))
                .toEqual(segment);
        }
        await page.locator('.text-file-editor-panel .cm-content').click();
        await expect(
            page.locator('.text-file-editor-panel .cm-editor')
        ).toHaveCSS('outline-style', 'none');
    });

    test('the main file cannot be deleted or renamed away from .tex', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
        });
        await openProject(page);
        await openManager(page);
        await openMenuOf(page, 'thesis.tex');
        await page.getByText('Delete', { exact: true }).click();
        await expect(
            toast(
                page,
                'thesis.tex is the main file, the PDF is built from it. Choose another entry point'
            )
        ).toBeVisible();

        await openMenuOf(page, 'thesis.tex');
        await page.locator('.tree-menu-item').last().click();
        await page.locator('.tree-row-label input').fill('thesis.txt');
        await page.keyboard.press('Enter');
        await expect(
            toast(page, 'has to keep the .tex extension')
        ).toBeVisible();
        expect(Object.keys(server.files)).toContain('thesis.tex');

        await openMenuOf(page, 'thesis.tex');
        await page.locator('.tree-menu-item').last().click();
        await page.locator('.tree-row-label input').fill('diploma.tex');
        await page.keyboard.press('Enter');
        await expect(mainMark(page, 'diploma.tex')).toBeVisible();
        await expect(fileTitle(page)).toHaveText('diploma.tex');
    });

    test('the cross and Esc follow the table of section 10', async ({
        page,
    }) => {
        await serveProject(page, { entryPoint: 'thesis.tex', files: FILES });
        await openProject(page);
        await openManager(page);

        await treeRow(page, 'chapter.tex').click();
        await expect(fileTitle(page)).toHaveText('chapter.tex');
        await closeButton(page).click();
        await expect(fileTitle(page)).toHaveText('thesis.tex');

        await treeRow(page, 'fig.svg').click();
        await expect(page.locator('.image-file-preview-image')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(fileTitle(page)).toHaveText('thesis.tex');

        await treeRow(page, 'program.json').click();
        await expect(segments(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(fileTitle(page)).toHaveText('thesis.tex');

        // основной экран Esc не закрывает, а менеджер закрывает, как раньше
        await page.keyboard.press('Escape');
        await expect(page.locator('.manager-container')).toHaveCount(0);
        await expect(fileTitle(page)).toHaveText('thesis.tex');
    });

    test('with nothing open the file manager takes the whole left half', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            built: true,
        });
        await openProject(page);
        await openManager(page);
        await treeRow(page, 'parts').click();
        await page.locator('.manager-container .close-icon-container').click();
        await closeButton(page).click();

        await expect(filler(page)).toBeVisible();
        await expect(treeRow(page, 'program.json')).toBeFocused();
        const box = await filler(page).boundingBox();
        expect(box?.x).toBeLessThan(30);
        expect(box?.width).toBeGreaterThan(560);
        // закрыть его нельзя ни крестиком, ни клавишами
        await expect(page.locator('.close-icon-container')).toHaveCount(0);
        await page.keyboard.press(`${await mod(page)}+Shift+E`);
        await page.keyboard.press('Escape');
        await expect(filler(page)).toBeVisible();
        await expect(page.locator('.manager-container')).toHaveCount(1);
        await expect(
            page.locator('.project-sync-bar .synctex-button').first()
        ).toHaveAttribute('title', 'Open a file or the segments first');

        // Ctrl+S собирает проект, как над сегментами
        await page.keyboard.press(`${await mod(page)}+s`);
        await expect.poll(() => server.compiles).toBe(1);

        // после выбора менеджер сужается до колонки, раскрытая папка остаётся
        await treeRow(page, 'intro.tex').click();
        await expect(fileTitle(page)).toHaveText('intro.tex');
        await expect(filler(page)).toHaveCount(0);
        const column = await page.locator('.manager-container').boundingBox();
        expect(column?.width).toBeLessThan(280);
        await expect(treeRow(page, 'intro.tex')).toBeVisible();
    });

    test('program.json opens from the keyboard', async ({ page }) => {
        await serveProject(page, { entryPoint: 'thesis.tex', files: FILES });
        await openProject(page);
        await closeButton(page).click();
        await expect(treeRow(page, 'program.json')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(segments(page)).toBeVisible();
    });

    test('the main file that does not load can be tried again or left for the segments', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
        });
        server.fail['FILE thesis.tex'] = 500;
        await openProject(page);
        const failure = page.locator('.main-file-placeholder [role="alert"]');
        await expect(failure).toContainText(
            'Could not load the main file thesis.tex'
        );

        server.fail = {};
        await failure.getByRole('button', { name: 'Try again' }).click();
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        await expect(page.locator('.text-file-editor-panel')).toBeVisible();
    });

    test('segments stay reachable when the file list does not load', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
        });
        server.fail['GET /file/list'] = 500;
        await openProject(page);
        await expect(
            page.locator('.main-file-placeholder [role="alert"]')
        ).toBeVisible();
        await openManager(page);
        const retry = page.locator('.manager-retry');
        await expect(retry).toBeVisible();
        await treeRow(page, 'program.json').click();
        await expect(segments(page)).toBeVisible();

        server.fail = {};
        await retry.click();
        await expect(treeRow(page, 'thesis.tex')).toBeVisible();
        // сегменты открыл сам человек: главный файл поверх не открывается
        await expect(segments(page)).toBeVisible();
    });

    test('the entry point changed in another tab is seen after a build', async ({
        page,
    }) => {
        const server = await serveProject(page, { files: FILES });
        await openProject(page);
        await openManager(page);
        server.entryPoint = 'thesis.tex';
        await runButton(page).click();
        await expect(mainMark(page, 'thesis.tex')).toBeVisible();
        await expect(note(page)).toContainText('The PDF is built from');
    });

    test('a build without the main file explains error 701', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
        });
        await openProject(page);
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        delete server.files['thesis.tex'];
        await runButton(page).click();
        await expect(page.locator('.problem-list')).toContainText(
            'The main file thesis.tex is not found. Choose another entry point in the project settings'
        );
    });

    test('the text is not built from the old version when the save fails', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
        });
        await openProject(page);
        await page.locator('.text-file-editor-panel .cm-content').click();
        await page.keyboard.type('Новое ');
        server.fail['PUT /file/upload'] = 500;
        await page.keyboard.press(`${await mod(page)}+Enter`);
        const message = toast(
            page,
            'The changes are not saved, the PDF would be built from the old text'
        );
        // сначала сохранение повторяет само
        await expect(message).toBeVisible({ timeout: 15_000 });
        expect(server.compiles).toBe(0);

        server.fail = {};
        await message.getByRole('button', { name: 'Try again' }).click();
        await expect.poll(() => server.compiles).toBe(1);
        expect(server.files['thesis.tex']).toContain('Новое');
    });

    test('an uploaded document is offered as the main file', async ({
        page,
    }) => {
        const server = await serveProject(page, { files: {} });
        await openProject(page);
        await openManager(page);
        await page.locator('.file-tree-toolbar input').setInputFiles({
            name: 'article.tex',
            mimeType: 'text/x-tex',
            buffer: Buffer.from(DOCUMENT),
        });
        const offer = toast(
            page,
            'article.tex is a whole document. Build the PDF from it?'
        );
        const button = offer.getByRole('button', { name: 'Make main' });
        await expect(button).toBeEnabled();

        // проект взял агент: кнопка ждёт, а не закрывает вопрос впустую
        const look = async (running: boolean) => {
            await page.unroute('**/agent/status**');
            await page.route('**/agent/status**', (route) =>
                route.fulfill({ json: { running } })
            );
            await page.evaluate(() =>
                document.dispatchEvent(new Event('visibilitychange'))
            );
        };
        await look(true);
        await expect(button).toBeDisabled();
        await look(false);
        await expect(button).toBeEnabled({ timeout: 15_000 });

        await button.click();
        await expect.poll(() => server.entryPoint).toBe('article.tex');
        await expect(offer).toHaveCount(0);
        await expect(mainMark(page, 'article.tex')).toBeVisible();
    });

    test('a new «Classic LaTeX» project opens on its document', async ({
        page,
    }) => {
        const server = await serveProject(page, { files: {} });
        await page.goto('/projects/new');
        await page.locator('.new-project__name input').fill('Diploma');
        await page.getByRole('button', { name: 'Create project' }).click();

        await expect(fileTitle(page)).toHaveText('main.tex');
        expect(server.entryPoint).toBe('main.tex');
        expect(server.segments).toEqual([]);
        await expect(
            page.locator('.text-file-editor-panel .cm-content')
        ).toContainText('New document');
        await expect(runButton(page)).toBeEnabled();
    });

    test('after an import the main file is named and can be changed', async ({
        page,
    }) => {
        await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            segments: [],
        });
        await page.goto('/projects/new');
        await page.locator('.new-project__archive-input').setInputFiles({
            name: 'Diploma.zip',
            mimeType: 'application/zip',
            buffer: Buffer.from('zip'),
        });
        await page.locator('.new-project__agent input').check();
        await page.getByRole('button', { name: 'Create project' }).click();
        await expect(page).toHaveURL(/\/agent$/);

        const message = toast(page, 'The PDF is built from thesis.tex');
        await message.getByRole('button', { name: 'Change' }).click();
        await expect(page).not.toHaveURL(/\/agent$/);
        await expect(entryPointSelect(page)).toBeVisible();
    });

    test('an agent change of the entry point is decided over the file', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            hunks: [
                {
                    id: 'p',
                    type: 'changeProjectParameters',
                    previousParameters: { entryPoint: 'program.json' },
                },
            ],
        });
        await openProject(page);
        const card = page
            .locator('.text-file-editor-panel')
            .getByTestId('project-parameters-hunk');
        await expect(card.locator('[data-parameter="entryPoint"]')).toHaveText(
            'Entry point: Segments (program.json) → thesis.tex'
        );
        await card.getByRole('button', { name: 'Accept' }).click();
        await expect(card).toHaveCount(0);
        expect(server.hunks).toEqual([]);
    });

    test('a guest is asked to sign in and has nothing to run', async ({
        page,
    }) => {
        const server = await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            viewer: 'guest',
        });
        await openProject(page);
        const editor = page.locator('.editor-container');
        await expect(editor).toContainText('Sign in to view the source code');
        await expect(page.locator('.viewer-container')).toContainText(
            'The PDF has not been built yet'
        );
        await expect(editor.locator('.run-button')).toHaveCount(0);
        await page.keyboard.press(`${await mod(page)}+Enter`);
        await editor
            .getByRole('button', { name: 'Sign in', exact: true })
            .click();
        await expect(page.locator('.auth-modal')).toBeVisible();
        expect(server.compiles).toBe(0);
    });

    test('a signed-in reader sees the main file but cannot change it', async ({
        page,
    }) => {
        await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            viewer: 'reader',
        });
        await openProject(page);
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        await expect(
            page.locator('.editor-container .code-settings-anchor')
        ).toHaveCount(0);
        await openManager(page);
        await expect(mainMark(page, 'thesis.tex')).toBeVisible();
        await expect(
            page.locator('.tree-row .dropdown-menu-container')
        ).toHaveCount(0);
        await treeRow(page, 'program.json').click();
        await expect(note(page).getByRole('button')).toHaveText([
            'Open the file',
        ]);
    });

    test('a reader sees the name of the file and can close it in a narrow column', async ({
        page,
    }) => {
        await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            viewer: 'reader',
            language: 'ru',
        });
        await openProject(page);
        await openManager(page);
        for (const width of [1100, 1280, 1440]) {
            await page.setViewportSize({ width, height: 850 });
            await treeRow(page, 'chapter.tex').click();
            await expect(fileTitle(page)).toHaveText('chapter.tex');
            const title = (await fileTitle(page).boundingBox())!;
            expect(title.width).toBeGreaterThan(50);
            await expect(
                page
                    .locator('.editor-container')
                    .getByRole('button', { name: 'Клонировать' })
            ).toBeInViewport({ ratio: 1 });
            // нажатие проходит, только если крестик ничем не закрыт
            await closeButton(page).click({ timeout: 3000 });
            await expect(fileTitle(page)).toHaveText('thesis.tex');
        }
    });
});

test.describe('phone', () => {
    test.use({
        viewport: { width: 390, height: 760 },
        hasTouch: true,
        isMobile: true,
    });

    const switcher = (page: Page) =>
        page.locator('.mobile-view-switcher-bar__toggle');
    const show = async (page: Page, view: string) => {
        await switcher(page).click();
        await page.getByRole('option', { name: view, exact: true }).click();
    };

    test('the cross goes to the main file and then to the files', async ({
        page,
    }) => {
        await serveProject(page, { entryPoint: 'thesis.tex', files: FILES });
        await openProject(page);
        await show(page, 'Files');
        // крестик в «Файлах» возвращал бы в редактор, для этого есть переключатель
        await expect(treeRow(page, 'chapter.tex')).toBeVisible();
        await expect(page.locator('.close-icon-container')).toHaveCount(0);
        await treeRow(page, 'chapter.tex').click();
        await expect(switcher(page)).toHaveText('Editor');
        await expect(fileTitle(page)).toHaveText('chapter.tex');

        await closeButton(page).click();
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        await expect(switcher(page)).toHaveText('Editor');

        await closeButton(page).click();
        await expect(switcher(page)).toHaveText('Files');
        // «Редактор» пустым не бывает
        await show(page, 'Editor');
        await expect(fileTitle(page)).toHaveText('thesis.tex');
    });

    for (const [name, opened] of [
        ['program.json', '.editor-container .segments-container'],
        ['fig.svg', '.image-file-preview-image'],
    ] as const) {
        test(`${name} opens at the first press after the main file was closed`, async ({
            page,
        }) => {
            await serveProject(page, {
                entryPoint: 'thesis.tex',
                files: FILES,
            });
            await openProject(page);
            // «Файлы» через переключатель ещё не открывали
            await show(page, 'Editor');
            await closeButton(page).click();
            await treeRow(page, name).click();
            await expect(page.locator(opened)).toBeVisible();
            await expect(fileTitle(page).getByText('thesis.tex')).toHaveCount(
                0
            );

            // и после другого файла, открытого с пустого экрана
            await closeButton(page).click();
            await expect(fileTitle(page)).toHaveText('thesis.tex');
            await closeButton(page).click();
            await treeRow(page, 'chapter.tex').click();
            await expect(fileTitle(page)).toHaveText('chapter.tex');
            await show(page, 'Files');
            await treeRow(page, name).click();
            await expect(page.locator(opened)).toBeVisible();
            await page.waitForTimeout(300);
            await expect(page.locator(opened)).toBeVisible();
        });
    }

    test('a message that waits for an answer covers no buttons', async ({
        page,
    }) => {
        await serveProject(page, { files: {}, built: true });
        await openProject(page);
        await show(page, 'Files');
        await page.locator('.file-tree-toolbar input').setInputFiles({
            name: 'thesis.tex',
            mimeType: 'text/x-tex',
            buffer: Buffer.from(DOCUMENT),
        });
        const offer = page.locator('.Toastify__toast');
        await expect(offer).toBeVisible();
        const back = page.locator('.labkeeper_header button').first();
        const free = async (...buttons: Locator[]) => {
            for (const button of [back, switcher(page), ...buttons]) {
                // щелчок «вхолостую»: кнопка видна, и её ничто не закрывает
                await button.click({ trial: true });
            }
            await expect(offer).toBeVisible();
        };

        await free(page.locator('.file-tree-toolbar button').first());
        await treeRow(page, 'thesis.tex').click();
        await expect(fileTitle(page)).toHaveText('thesis.tex');
        await free(
            closeButton(page),
            note(page).getByRole('button', { name: 'Make main' }),
            runButton(page)
        );
        await show(page, 'PDF');
        await free(page.getByRole('button', { name: 'Save to PDF' }));
        await show(page, 'AI agent');
        await page.locator('.agent-chat__input .cm-content').click();
        await page.keyboard.type('Fix it');
        await free(page.locator('.agent-chat__submit'));
    });

    test('a long name leaves the buttons on the screen', async ({ page }) => {
        const name = `${'very-long-name-'.repeat(5)}.tex`;
        await serveProject(page, {
            entryPoint: name,
            files: { [name]: DOCUMENT },
            built: true,
        });
        await openProject(page);
        await show(page, 'Editor');
        for (const button of [
            closeButton(page),
            page.locator('.editor-container .code-settings-anchor'),
            page.locator('.text-file-editor-panel .synctex-button'),
        ]) {
            const box = await button.boundingBox();
            expect(box).not.toBeNull();
            expect(box!.x + box!.width).toBeLessThanOrEqual(385);
        }
    });

    test('«To PDF» over the segments says why it does not work', async ({
        page,
    }) => {
        await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            built: true,
        });
        await openProject(page);
        await show(page, 'Files');
        await treeRow(page, 'program.json').click();
        await expect(segments(page)).toBeVisible();
        await page.locator('.ide-header .synctex-button').click();
        await expect(
            toast(page, 'The text of the segments does not get into the PDF')
        ).toBeVisible();
        await expect(switcher(page)).toHaveText('Editor');
    });

    test('the file can be made main, the mark is explained in words', async ({
        page,
    }) => {
        const server = await serveProject(page, { files: FILES });
        await openProject(page);
        await show(page, 'Files');
        await openMenuOf(page, 'thesis.tex');
        await page.getByText('Make main', { exact: true }).click();
        await expect.poll(() => server.entryPoint).toBe('thesis.tex');
        await expect(treeRow(page, 'thesis.tex')).toContainText(
            'Main file: the PDF is built from it'
        );
    });

    test('the entry point is chosen from a list on a low screen too', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 390, height: 560 });
        const chapters = Object.fromEntries(
            Array.from({ length: 15 }, (_, i) => [`chapter-${i}.tex`, 'Глава'])
        );
        const server = await serveProject(page, {
            files: { ...FILES, ...chapters },
        });
        await openProject(page);
        await show(page, 'Editor');
        await openSettings(page);
        const select = entryPointSelect(page);
        await select.locator('.selected-value').click();
        const last = select.locator('li').last();
        await expect(last).toHaveText('thesis.tex');
        await last.scrollIntoViewIfNeeded();
        await expect(last).toBeInViewport({ ratio: 1 });
        await last.click();
        await expect.poll(() => server.entryPoint).toBe('thesis.tex');
        await expect(select.locator('.selected-value')).toHaveText(
            'thesis.tex'
        );
    });

    test('widening the window keeps what is open, narrowing never leaves it empty', async ({
        page,
    }) => {
        await serveProject(page, { entryPoint: 'thesis.tex', files: FILES });
        await openProject(page);
        await show(page, 'Editor');
        await closeButton(page).click();
        await expect(switcher(page)).toHaveText('Files');
        await page.setViewportSize({ width: 1360, height: 850 });
        await expect(filler(page)).toBeVisible();
        await page.setViewportSize({ width: 390, height: 760 });
        await show(page, 'Editor');
        await expect(fileTitle(page)).toHaveText('thesis.tex');
    });

    test('a guest sees the request to sign in', async ({ page }) => {
        await serveProject(page, {
            entryPoint: 'thesis.tex',
            files: FILES,
            viewer: 'guest',
        });
        await openProject(page);
        await expect(page.locator('.editor-container')).toContainText(
            'Sign in to view the source code'
        );
        await show(page, 'Files').catch(() => undefined);
        await expect(page.locator('.auth-modal')).toBeVisible();
    });
});
