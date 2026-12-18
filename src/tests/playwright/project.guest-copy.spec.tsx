import { expect, test, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-338: гость в чужом публичном проекте без файлов открывает его копию у
 * себя и сразу правит и собирает, без окна входа. Проект с файлами по-прежнему
 * клонируется только после входа
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

async function openPublicProject(
    page: Page,
    hasFiles: boolean,
    projectType: 'markdown' | 'latex' = 'markdown'
) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(false);
    await page.route(`**/api/v4/public/project/${uuid}/get**`, (route) =>
        route.fulfill({
            json: {
                projectId: uuid,
                userId: 999,
                title: 'Шаблон',
                lastModified: '2026-12-09T12:00:00Z',
                isPublic: true,
                projectType,
                program: {
                    segments: [
                        {
                            id: 1,
                            type: projectType === 'latex' ? 'latex' : 'md',
                            text: '# Template',
                            parameters: { visible: true },
                        },
                    ],
                    parameters: { roundStrategy: 'noRound' },
                },
                lastProgramResult: { segments: [] },
                hasFiles,
            },
        })
    );
    const compiled: unknown[] = [];
    await page.route('**/api/v4/public/compile**', (route) => {
        compiled.push(route.request().postDataJSON());
        return route.fulfill({
            json: {
                segments: [
                    { id: 1, type: 'md', statements: null, text: '# Mine' },
                ],
            },
        });
    });
    await page.goto(`/project/${uuid}`);
    return compiled;
}

const actionButton = (page: Page) =>
    page.locator('.clone-project-panel button');

test('a guest edits a copy of a public project without files', async ({
    page,
}) => {
    await openPublicProject(page, false);
    await expect(actionButton(page)).toHaveText('Edit a copy', {
        timeout: 30_000,
    });

    await actionButton(page).click();

    await expect(page).toHaveURL(/\/project\/default$/);
    await expect(page.locator('.auth-modal')).toHaveCount(0);
    // копия своя: панели «только для чтения» нет, текст правится
    await expect(page.locator('.clone-project-panel')).toHaveCount(0);
    const editor = page.locator('#ide-segment-0 .cm-content');
    await expect(editor).toHaveText('# Template');
    await editor.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' mine');
    await expect(editor).toHaveText('# Template mine');
    // Markdown без вычислений рисуется сразу
    await expect(
        page.getByRole('heading', { name: 'Template mine' })
    ).toBeVisible();
});

test('a guest copy of a LaTeX template is built by Run without sign in', async ({
    page,
}) => {
    const compiled = await openPublicProject(page, false, 'latex');
    await actionButton(page).click();
    await expect(page).toHaveURL(/\/project\/default$/);
    const editor = page.locator('#ide-segment-0 .cm-content');
    await editor.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' mine');

    await page.locator('.run-button').click();

    await expect.poll(() => compiled.length).toBe(1);
    expect(JSON.stringify(compiled[0])).toContain('# Template mine');
    await expect(page.locator('.auth-modal')).toHaveCount(0);
});

test('a guest copy survives a reload', async ({ page }) => {
    await openPublicProject(page, false);
    await actionButton(page).click();
    await expect(page).toHaveURL(/\/project\/default$/);

    await page.reload();

    await expect(page.locator('#ide-segment-0 .cm-content')).toHaveText(
        '# Template',
        { timeout: 30_000 }
    );
});

test('a project with files still asks a guest to sign in', async ({ page }) => {
    await openPublicProject(page, true);
    await expect(actionButton(page)).toHaveText('Clone', { timeout: 30_000 });

    await actionButton(page).click();

    await expect(page.locator('.auth-modal')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/project/${uuid}$`));
});
