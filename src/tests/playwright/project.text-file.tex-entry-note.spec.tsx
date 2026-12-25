import { expect, test, type Page } from '@playwright/test';
import { Program } from '../../model/domain.ts';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-246: над файлом .tex подсказка для новичка. GH-392: она решается для
 * каждого файла отдельно, по тому, подключают ли его сегменты
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

test.use({
    viewport: { width: 1280, height: 900 },
});

const CHAPTER = { fileName: 'chapter.tex', url: '/files/chapter.tex' };
const MAIN = { fileName: 'main.tex', url: '/files/main.tex' };

const program = (text: string): Program => ({
    segments: [{ id: 1, type: 'latex', text, parameters: { visible: true } }],
    parameters: { roundStrategy: 'noRound' },
});

async function openProject(
    page: Page,
    segmentText: string,
    files: (typeof CHAPTER)[],
    /** Текст файла, если он не «Текст <имя>» */
    contents: Record<string, string> = {}
) {
    // только моки: страница не ходит наружу
    await page.route(
        (url) => url.hostname !== 'localhost',
        (route) => route.abort()
    );
    const saved: Program[] = [];
    const routeSetup = new RouteSetup(page);
    routeSetup.setupLatexProject();
    await routeSetup.setupGetUserInfoRequest();
    await routeSetup.setupGetProjectRequest(
        200,
        'default',
        program(segmentText)
    );
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest(200, 'empty', (route) => {
        saved.push(route.request().postDataJSON() as Program);
    });
    await routeSetup.setupListFilesCustom(files);
    for (const file of files) {
        await routeSetup.setupEditableTextFile(
            file.fileName,
            file.url,
            contents[file.fileName] ?? `Текст ${file.fileName}`
        );
    }
    await routeSetup.setupHunkRequestsWithState([]);

    await page.goto(`/project/${uuid}`);
    await expect(page.locator('.cm-content').first()).toBeVisible({
        timeout: 15_000,
    });
    await page.locator('div.file-manager-button').click();
    return saved;
}

/** Открывает файл и ждёт его текст: только после этого можно судить, что полосы нет */
async function openFile(page: Page, file: string) {
    await page
        .locator('.tree-row-label')
        .getByText(file, { exact: true })
        .click();
    await expect(
        page.locator('.text-file-editor-panel .cm-content')
    ).toContainText(`Текст ${file}`);
}

const note = (page: Page) => page.locator('.tex-entry-note');

test('tex-entry-note-offers-a-beginner-to-include-the-file', async ({
    page,
}) => {
    const saved = await openProject(page, 'Введение\n\\end{document}', [
        CHAPTER,
    ]);
    await openFile(page, CHAPTER.fileName);

    await expect(note(page)).toContainText(
        'The PDF is built from the segments, and they do not include this file.'
    );
    await expect(note(page).locator('code')).toHaveText('\\input{chapter.tex}');

    // дольше таймера сохранения у сегмента, которого на экране уже нет
    await page.waitForTimeout(1500);
    await note(page).getByRole('button', { name: 'Include' }).click();

    // сегменты теперь подключают файл: человек остаётся в нём, полоса уходит
    await expect(note(page)).toHaveCount(0);
    await expect(page.locator('.text-file-editor-panel')).toBeVisible();
    await expect
        .poll(() => saved[saved.length - 1]?.segments[0].text)
        .toBe('Введение\n\\input{chapter.tex}\n\\end{document}');
});

// GH-392: один \input на любой файл прятал полосу у всех файлов
test('tex-entry-note-stays-over-files-the-segments-do-not-include', async ({
    page,
}) => {
    await openProject(page, 'Введение\n\\input{chapter}\n\\input{no-such}', [
        CHAPTER,
        MAIN,
    ]);
    await openFile(page, CHAPTER.fileName);
    await expect(note(page)).toHaveCount(0);

    // GH-401: main.tex обычный файл, пока его не выбрали точкой входа
    await openFile(page, MAIN.fileName);
    await expect(note(page)).toContainText('they do not include this file');
    await expect(note(page).getByRole('button')).toHaveText([
        'Include',
        'Make main',
    ]);
});

// GH-319: целый документ через \input ломал сборку
const ARTICLE = { fileName: 'article.tex', url: '/files/article.tex' };
const ARTICLE_TEXT =
    '\\documentclass{article}\n\\usepackage{amsmath}\n\\begin{document}\nТекст статьи\n\\end{document}';

// GH-401: документ делают главным, перенести его в сегменты больше не предлагаем
for (const [name, segmentText] of [
    ['the segments include it', 'Введение\n\\input{article.tex}'],
    [
        'the segments have their own document',
        '\\documentclass{report}\n\\begin{document}\nОтчёт\n\\end{document}',
    ],
] as const) {
    test(`tex-entry-note over a whole document offers only to make it main: ${name}`, async ({
        page,
    }) => {
        await openProject(page, segmentText, [ARTICLE], {
            [ARTICLE.fileName]: ARTICLE_TEXT,
        });
        await page
            .locator('.tree-row-label')
            .getByText(ARTICLE.fileName, { exact: true })
            .click();

        await expect(note(page)).toContainText(
            'this file is a whole document with its own preamble'
        );
        await expect(note(page)).toContainText('Make it the main file.');
        await expect(note(page)).not.toContainText(/move/i);
        await expect(note(page).getByRole('button')).toHaveText(['Make main']);
    });
}

// GH-343: в файле одна преамбула без \begin{document}, а у сегментов своего документа нет
test('tex-entry-note-explains-a-preamble-without-begin-document', async ({
    page,
}) => {
    const PREAMBLE = { fileName: 'preamble.tex', url: '/files/preamble.tex' };
    await openProject(page, 'Введение\n\\input{preamble.tex}', [PREAMBLE], {
        [PREAMBLE.fileName]: '\\documentclass{article}\n\\usepackage{amsmath}',
    });
    await page
        .locator('.tree-row-label')
        .getByText(PREAMBLE.fileName, { exact: true })
        .click();

    await expect(note(page)).toContainText(
        'This file has \\documentclass but no \\begin{document}: it is a preamble without text'
    );
    await expect(note(page)).not.toContainText('already have their own');
    await expect(note(page).getByRole('button')).toHaveText(['Make main']);
});

// GH-401: .ltx, .latex и .tikz главными не сделать, пока они не переименованы
for (const [name, fileText, advice] of [
    ['a whole document', ARTICLE_TEXT, 'the main one: rename this file.'],
    [
        'nothing but the preamble',
        '\\documentclass{article}\n\\usepackage{amsmath}',
        'the main one: add the text and rename the file.',
    ],
] as const) {
    test(`tex-entry-note over .ltx advises to rename it: ${name}`, async ({
        page,
    }) => {
        const file = { fileName: 'article.ltx', url: '/files/article.ltx' };
        await openProject(page, 'Введение', [file], {
            [file.fileName]: fileText,
        });
        await page
            .locator('.tree-row-label')
            .getByText(file.fileName, { exact: true })
            .click();
        await expect(note(page)).toContainText(advice);
        await expect(note(page).getByRole('button')).toHaveCount(0);
    });
}
