import { expect, test, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';
import type { Program } from '../../model/domain.ts';

/**
 * GH-322: сервер не сохранил документ, потому что он больше квоты. Окно
 * говорит, какая квота превышена, и открывает форму связи с готовым письмом
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

const program: Program = {
    segments: [
        { id: 1, type: 'md', text: 'текст', parameters: { visible: true } },
    ],
    parameters: { roundStrategy: 'noRound' },
};

const REOPEN = 'Not saved: quota exceeded. Click for details';

async function openProject(
    page: Page,
    /** Моки поверх обычных: последний подходящий маршрут главнее */
    extraRoutes?: (routeSetup: RouteSetup) => Promise<void>
) {
    const saves: number[] = [];
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    await routeSetup.setupGetProjectRequest(200, 'default', program);
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    await page.route(`**/public/project/${uuid}/program`, (route) => {
        saves.push(Date.now());
        return route.fulfill({
            status: 422,
            json: {
                quotas: [
                    { kind: 'Symbols', value: '1000512', limit: '1000000' },
                ],
            },
        });
    });
    await extraRoutes?.(routeSetup);
    await page.goto(`/project/${uuid}`);
    const editor = page.locator('#ide-segment-0 .cm-content');
    await expect(editor).toBeVisible({ timeout: 20_000 });
    return { editor, saves };
}

for (const viewport of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'phone', width: 390, height: 844 },
]) {
    test(`документ больше квоты: окно с квотой и письмо в поддержку (${viewport.name})`, async ({
        page,
    }) => {
        await page.setViewportSize(viewport);
        const { editor, saves } = await openProject(page);
        if (viewport.name === 'phone') {
            await page.locator('.mobile-view-switcher-bar__toggle').click();
            await page.getByRole('option', { name: 'Editor' }).click();
        }

        await editor.click();
        await page.keyboard.type(' ещё');

        const modal = page.locator('.quota-modal');
        await expect(modal).toBeVisible({ timeout: 10_000 });
        await expect(modal).toContainText('The document is not saved');
        await expect(modal).toContainText(
            'Characters in the document: 1,000,512 of 1,000,000'
        );
        // окно целиком на экране, кнопки достижимы
        const box = await modal.boundingBox();
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);

        await modal.getByRole('button', { name: 'Contact support' }).click();

        await expect(modal).toHaveCount(0);
        await expect(
            page.getByPlaceholder('Briefly describe the subject')
        ).toHaveValue('Raise my quota');
        const message = page.getByPlaceholder(
            'Describe your question or suggestion'
        );
        await expect(message).toHaveValue(
            /Characters in the document: 1,000,512 of 1,000,000/
        );
        await expect(message).toHaveValue(new RegExp(`Project: ${uuid}`));

        // окно закрыли, а автосохранение повторилось: второй раз окно не всплывает
        await page.getByRole('button', { name: 'Cancel' }).click();
        const before = saves.length;
        await editor.click();
        await page.keyboard.type('!');
        await expect.poll(() => saves.length).toBeGreaterThan(before);
        await expect(page.locator('.quota-modal')).toHaveCount(0);

        // но со значка сохранения открывается снова
        await page
            .locator('.save-status')
            .getByRole('button', { name: REOPEN })
            .click();
        await expect(modal).toContainText('The document is not saved');
        await expect(modal).toContainText(
            'Characters in the document: 1,000,512 of 1,000,000'
        );
        await modal.getByRole('button', { name: 'Got it' }).click();
        await expect(modal).toHaveCount(0);
    });
}

test('файл больше квоты: окно открывается снова со значка, пока файл не сохранён', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const FILE = { fileName: 'notes.txt', url: '/files/notes.txt' };
    let status = 422;
    await openProject(page, async (routeSetup) => {
        await routeSetup.setupListFilesCustom([FILE]);
        await routeSetup.setupEditableTextFile(
            FILE.fileName,
            FILE.url,
            'Текст'
        );
        await page.route(`**/public/project/${uuid}/file/upload**`, (route) =>
            route.fulfill({
                status,
                json:
                    status === 422
                        ? {
                              quotas: [
                                  {
                                      kind: 'FileSize',
                                      value: '26214400',
                                      limit: '20971520',
                                  },
                              ],
                          }
                        : {},
            })
        );
    });
    await page.locator('div.file-manager-button').click();
    await page
        .locator('.tree-row-label')
        .getByText(FILE.fileName, { exact: true })
        .click();
    const panel = page.locator('.text-file-editor-panel');
    await expect(panel.locator('.cm-content')).toContainText('Текст');
    await panel.locator('.cm-content').click();
    await page.keyboard.type('!');

    const modal = page.locator('.quota-modal');
    await expect(modal).toContainText('The file is not saved', {
        timeout: 10_000,
    });
    await modal.getByRole('button', { name: 'Got it' }).click();
    await expect(modal).toHaveCount(0);

    const reopen = panel.getByRole('button', { name: REOPEN });
    await reopen.click();
    await expect(modal).toContainText('File size: 25 MB of 20 MB');
    await modal.getByRole('button', { name: 'Got it' }).click();

    // сохранение упало не из-за квоты: значок остался, но открывать нечего
    status = 500;
    await panel.locator('.cm-content').click();
    await page.keyboard.type('!');
    await expect(reopen).toHaveCount(0);
    await expect(
        panel.locator('.text-file-editor-save-status svg path')
    ).toHaveCount(3);
    await expect(panel.locator('.text-file-editor-save-spinner')).toHaveCount(
        0
    );
    await expect(reopen).toHaveCount(0);
});

// GH-391: на ширине 460–770 px справа в окне оставалась пустая полоса
test('окно квоты без пустой полосы справа на ширине 460–770 px', async ({
    page,
}) => {
    await page.setViewportSize({ width: 740, height: 900 });
    const { editor } = await openProject(page);
    await page.locator('.mobile-view-switcher-bar__toggle').click();
    await page.getByRole('option', { name: 'Editor' }).click();
    await editor.click();
    await page.keyboard.type(' ещё');
    const modal = page.locator('.quota-modal');
    await expect(modal).toBeVisible({ timeout: 10_000 });

    for (const width of [460, 500, 600, 700, 740, 767, 768, 770]) {
        await page.setViewportSize({ width, height: 900 });
        const gap = await page.evaluate(() => {
            const content = document.querySelector('.quota-modal')!;
            const box = content.closest('.modal-contaier')!;
            const inner = content.getBoundingClientRect();
            const outer = box.getBoundingClientRect();
            return {
                right: outer.right - inner.right,
                left: inner.left - outer.left,
                fits: outer.left >= 0 && outer.right <= window.innerWidth,
            };
        });
        // содержимое во всю ширину окна, и окно не шире экрана
        expect(gap.right, `справа при ${width}px`).toBeLessThanOrEqual(1);
        expect(gap.left, `слева при ${width}px`).toBeLessThanOrEqual(1);
        expect(gap.fits, `окно на экране при ${width}px`).toBe(true);
    }
});
