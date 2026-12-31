import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { Program } from '../../model/domain.ts';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-449: сборка удалась, а сервер заметил в PDF ненайденную ссылку или текст
 * за краем листа. Ответы сняты с сервера сборки 31.12.2026
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';
const pdf = readFileSync(
    new URL('./fixtures/pdf-links-selection.pdf', import.meta.url)
);

const PROGRAM: Program = {
    segments: [
        {
            id: 1,
            type: 'latex',
            text: '\\documentclass{article}\n\\begin{document}\nText \\cite{missing_key}.\n\nMore \\cite{other}.\n\\end{document}',
            parameters: { visible: true },
        },
    ],
    parameters: { roundStrategy: 'noRound' },
};

const place = (line: number) => ({ line, segmentId: 1, file: null });

async function build(page: Page, answers: object[]) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    routeSetup.setupLatexProject();
    await routeSetup.setupGetProjectRequest(200, 'default', PROGRAM);
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    let builds = 0;
    await page.route(`**/public/project/${uuid}/compile/pdf**`, (route) =>
        route.fulfill({
            json: { pdfUri: '/files/result.pdf', ...answers[builds++] },
        })
    );
    await page.route('**/files/*.pdf', (route) =>
        route.fulfill({ contentType: 'application/pdf', body: pdf })
    );
    await page.goto(`/project/${uuid}`);
    await expect(page.locator('#ide-segment-0 .cm-content')).toBeVisible({
        timeout: 20000,
    });
    await page.locator('.run-button').click();
}

const warning = (page: Page, code: string) =>
    page.locator(`[data-pdf-warning="${code}"]`);

test.use({ viewport: { width: 1360, height: 900 } });

test('a missing reference is named after the build and leads to its line', async ({
    page,
}) => {
    await build(page, [
        {
            warnings: [
                {
                    code: 'unresolved_reference',
                    keys: ['missing_key', 'other'],
                    places: [place(2), place(4)],
                },
                { code: 'text_outside_page', keys: null, places: null },
            ],
        },
    ]);

    // PDF открылся как обычно, ошибок нет, панель свёрнута
    await expect(
        page.locator('.pdf-viewer canvas, canvas').first()
    ).toBeVisible();
    await expect(page.locator('.header-problem-title')).toHaveText(
        'Problems(0)Warnings (2)'
    );
    await expect(page.locator('.problem-list-container-expanded')).toHaveCount(
        0
    );
    await expect(warning(page, 'unresolved_reference')).toHaveText(
        'References missing_key (segment 1, line 3), other (segment 1, line 5) were not found. The PDF shows [?] or ?? instead.'
    );
    await expect(warning(page, 'text_outside_page')).toBeVisible();

    await warning(page, 'unresolved_reference')
        .getByRole('button', { name: 'segment 1, line 5' })
        .click();
    await expect(page.locator('#ide-segment-0 .cm-content')).toBeFocused();
    await page.keyboard.type('X');
    await expect(page.locator('#ide-segment-0 .cm-line').nth(4)).toHaveText(
        'XMore \\cite{other}.'
    );
});

test('the next clean build removes the warnings', async ({ page }) => {
    await build(page, [
        {
            warnings: [{ code: 'text_outside_page', keys: null, places: null }],
        },
        {},
    ]);
    await expect(warning(page, 'text_outside_page')).toBeVisible();
    await expect(page.locator('.run-button')).toBeEnabled();
    await page.locator('.run-button').click();
    await expect(warning(page, 'text_outside_page')).toHaveCount(0);
    await expect(page.locator('.header-problem-title')).toHaveText(
        'Problems(0)'
    );
});
