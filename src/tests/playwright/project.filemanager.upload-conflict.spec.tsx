import { expect, test, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-394: файл с занятым именем молча становился копией example(1).txt, а
 * подключённый в документе файл оставался старым
 */

test.use({ viewport: { width: 1360, height: 900 } });

/** Имена, с которыми ушли запросы на загрузку */
function recordUploads(page: Page) {
    const names: string[] = [];
    page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.pathname.endsWith('/file/upload')) {
            names.push(url.searchParams.get('name') ?? '');
        }
    });
    return names;
}

// в проекте уже лежит example.txt
async function openFileManager(page: Page) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.setupGetDefaultProjectRequest();
    await routeSetup.setupGetProjectRequest();
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest(200, 'default');
    await routeSetup.setupListFilesRequest(200, 'default');
    await page.route(
        (url) => url.pathname.endsWith('/file/upload'),
        async (route) => route.fulfill({ status: 200 })
    );
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    await page.locator('div.file-manager-button').click();
    await page.getByText('Add files').waitFor();
}

async function pickFiles(page: Page, names: string[]) {
    const chooser = page.waitForEvent('filechooser');
    await page.getByText('Add files').click();
    await (
        await chooser
    ).setFiles(
        names.map((name) => ({
            name,
            mimeType: 'text/plain',
            buffer: Buffer.from(`новый ${name}`),
        }))
    );
}

const dialog = (page: Page) => page.getByRole('alertdialog');

test('занятое имя: «Заменить» грузит файл под тем же именем', async ({
    page,
}) => {
    const uploads = recordUploads(page);
    await openFileManager(page);

    await pickFiles(page, ['example.txt']);

    await expect(dialog(page)).toContainText(
        'The file example.txt already exists'
    );
    await expect(dialog(page)).toContainText('example(1).txt');
    // один файл: «Заменить все» не нужно
    await expect(
        dialog(page).getByRole('button', { name: /Replace all/ })
    ).toHaveCount(0);
    await dialog(page).getByRole('button', { name: 'Replace' }).click();

    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(() => uploads).toEqual(['example.txt']);
});

test('занятое имя: «Сохранить копию» грузит example(1).txt', async ({
    page,
}) => {
    const uploads = recordUploads(page);
    await openFileManager(page);

    await pickFiles(page, ['example.txt']);
    await dialog(page).getByRole('button', { name: 'Save a copy' }).click();

    await expect.poll(() => uploads).toEqual(['example(1).txt']);
});

test('занятое имя: «Отмена» ничего не грузит, свободное имя без вопроса', async ({
    page,
}) => {
    const uploads = recordUploads(page);
    await openFileManager(page);

    await pickFiles(page, ['example.txt', 'free.txt']);
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();

    await expect.poll(() => uploads).toEqual(['free.txt']);
    await expect(dialog(page)).toHaveCount(0);
});
