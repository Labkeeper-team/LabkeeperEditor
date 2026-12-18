import { expect, test, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';
import { Program, Segment } from '../../model/domain.ts';

/**
 * GH-367: сегмент, добавленный кнопкой, сразу активен и с курсором, а пустой
 * сегмент подсказывает, что в него писать. Раньше активным ставился
 * несуществующий сегмент за последним, и гость жал «Выполнить» на пустом
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

function segmentOf(id: number, type: Segment['type'], text: string): Segment {
    return { id, type, text, parameters: { visible: true } };
}

async function openProject(page: Page, segments: Segment[]) {
    const routeSetup = new RouteSetup(page);
    routeSetup.setupLatexProject();
    await routeSetup.setupGetUserInfoRequest();
    await routeSetup.setupGetProjectRequest(200, 'default', {
        segments,
        parameters: { roundStrategy: 'noRound' },
    } as Program);
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    await page.goto(`/project/${uuid}`);
}

const editors = (page: Page) =>
    page.locator('.segment-editor-container .cm-content');

/** Номер сегмента, в редакторе которого фокус ввода, или null */
const focusedSegment = (page: Page) =>
    page.evaluate(() => {
        const host = document.activeElement?.closest('[id^="ide-segment-"]');
        return host ? Number(host.id.replace('ide-segment-', '')) : null;
    });

async function pickFromAddSelect(page: Page, label: RegExp) {
    await page
        .locator('.labkeeper_select.computation .select-header')
        .last()
        .click();
    await page
        .locator('.select-options:not(.select-width-measurer) li')
        .filter({ hasText: label })
        .click();
}

test.describe('GH-367: new segment', () => {
    test('a LaTeX segment added to an empty project gets the cursor and a hint', async ({
        page,
    }) => {
        await openProject(page, []);
        await page
            .locator('.empty-project-placeholder-container button')
            .first()
            .click();

        await expect(editors(page)).toHaveCount(1, { timeout: 30_000 });
        await expect(
            page.locator('.segment-editor-container').first()
        ).toHaveClass(/is-editor-focused/);
        await expect.poll(() => focusedSegment(page)).toBe(0);
        await expect(editors(page).first()).toHaveAttribute(
            'data-placeholder',
            /\\section\{Introduction\}/
        );
        // подсказку рисует CSS: в текст сегмента она не попадает
        await expect(editors(page).first()).toHaveText('');

        // ввод идёт сразу в новый сегмент, без щелчка по нему
        await page.keyboard.type('Hello');
        await expect(editors(page).first()).toHaveText('Hello');
        await expect(editors(page).first()).not.toHaveAttribute(
            'data-placeholder'
        );
    });

    test('an empty draw.io segment says which XML to paste', async ({
        page,
    }) => {
        await openProject(page, []);
        await pickFromAddSelect(page, /^draw\.io$/);

        await expect(editors(page)).toHaveCount(1, { timeout: 30_000 });
        await expect.poll(() => focusedSegment(page)).toBe(0);
        await expect(editors(page).first()).toHaveAttribute(
            'data-placeholder',
            /Extras → Edit Diagram/
        );
    });

    test('a segment added after others takes the cursor from the active one', async ({
        page,
    }) => {
        await openProject(page, [
            segmentOf(1, 'latex', 'first'),
            segmentOf(2, 'latex', 'second'),
        ]);
        await expect(editors(page)).toHaveCount(2, { timeout: 30_000 });
        await editors(page).first().click();
        await expect.poll(() => focusedSegment(page)).toBe(0);

        await pickFromAddSelect(page, /^Mermaid$/);

        await expect(editors(page)).toHaveCount(3);
        await expect.poll(() => focusedSegment(page)).toBe(2);
        await expect(
            page.locator('.segment-editor-container').nth(2)
        ).toHaveClass(/is-editor-focused/);
        await expect(
            page.locator('.segment-editor-container').first()
        ).not.toHaveClass(/is-editor-focused/);
        await expect(editors(page).nth(2)).toHaveAttribute(
            'data-placeholder',
            /flowchart LR/
        );
        await page.keyboard.type('graph TD');
        await expect(editors(page).nth(2)).toHaveText('graph TD');
        await expect(editors(page).first()).toHaveText('first');

        // фокус по щелчку работает как раньше: уходит в другой сегмент и обратно
        await editors(page).nth(1).click();
        await expect.poll(() => focusedSegment(page)).toBe(1);
        await page.keyboard.press('End');
        await page.keyboard.type('!');
        await expect(editors(page).nth(1)).toHaveText('second!');
        await expect(editors(page).nth(2)).toHaveText('graph TD');
    });

    test('only an empty segment shows the hint', async ({ page }) => {
        await openProject(page, [
            segmentOf(1, 'latex', 'text'),
            segmentOf(2, 'plantuml', ''),
        ]);
        await expect(editors(page)).toHaveCount(2, { timeout: 30_000 });
        await expect(editors(page).first()).not.toHaveAttribute(
            'data-placeholder'
        );
        await expect(editors(page).nth(1)).toHaveAttribute(
            'data-placeholder',
            /@startuml/
        );
    });
});
