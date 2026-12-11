import { expect, test, type Page } from '@playwright/test';
import { RouteSetup } from './mock.routeSetUp.tsx';
import { Program, Segment } from '../../model/domain.ts';

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';

function computationalSegment(id: number, text: string): Segment {
    return { id, type: 'computational', text, parameters: { visible: true } };
}

function programOf(segments: Segment[]): Program {
    return { segments, parameters: { roundStrategy: 'noRound' } };
}

async function openProject(page: Page, segments: Segment[]) {
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest();
    await routeSetup.setupGetProjectRequest(
        200,
        'default',
        programOf(segments)
    );
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest();
    await routeSetup.setupListFilesRequest(200, 'emptyFiles');
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    await page.goto(`/project/${uuid}`);
    const editors = page.locator('.segment-editor-container .cm-content');
    // первое открытие на холодном dev-сервере под нагрузкой бывает дольше пяти секунд
    await expect(editors).toHaveCount(segments.length, { timeout: 30_000 });
    return editors;
}

// Список подсказок открывается под строкой с курсором. Если это последняя
// строка сегмента, список целиком ниже неё, и нажатие в нём выглядит для
// сегмента как нажатие под текстом
test('autocomplete-option-below-the-last-line-is-applied-by-click', async ({
    page,
}) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const editors = await openProject(page, [
        computationalSegment(1, 'x = su'),
    ]);
    await editors.first().click();
    await editors.first().press('End');
    await editors.first().press('Control+Space');
    const option = page
        .locator('.cm-tooltip-autocomplete li')
        .filter({ hasText: /^sum$/ });
    await expect(option).toBeVisible();

    await option.click();

    await expect(editors.first()).toHaveText('x = sum()');
    await expect(page.locator('.cm-tooltip-autocomplete')).toHaveCount(0);
    expect(pageErrors).toEqual([]);
});
