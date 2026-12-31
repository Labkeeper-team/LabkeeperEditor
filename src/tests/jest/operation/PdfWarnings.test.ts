import {
    answer,
    flush,
    openedProject,
    projectWith,
} from './entryPointHelpers.ts';
import { USER_EMAIL, USER_ID } from '../common.ts';

/** GH-449: предупреждения о PDF из ответа сборки попадают в панель проблем */

const TEXT =
    '\\documentclass{article}\n\\begin{document}\nText \\cite{missing_key}.\n\\end{document}';

const WARNINGS = [
    {
        code: 'unresolved_reference',
        keys: ['missing_key'],
        places: [{ line: 2, segmentId: 1, file: null }],
    },
    { code: 'text_outside_page', keys: null, places: null },
];

const built = (warnings?: unknown) =>
    jest.fn(async () =>
        answer(200, { pdfUri: 'https://files/out.pdf', warnings })
    ) as never;

const setup = (options: Parameters<typeof openedProject>[0] = {}) => {
    const context = openedProject({
        ...options,
        project: {
            program: {
                segments: [
                    { id: 1, type: 'latex', text: TEXT, parameters: {} },
                ],
                parameters: { roundStrategy: 'noRound' },
            } as never,
        },
    });
    return {
        ...context,
        result: () => context.projects.compileErrorResult(),
        run: () => context.projectPageService.onRunButtonClicked(),
        expanded: () =>
            context.repository.settingsViewModelRepository.expandProblemViewer(),
    };
};

test('a build with warnings shows them, the PDF opens as usual', async () => {
    const context = setup();
    context.rpi.compileProjectPdfRequest = built(WARNINGS);
    await context.run();

    expect(context.projects.pdfUri()).toBe('https://files/out.pdf');
    expect(context.ide.pdfUpdated()).toBe(1);
    expect(context.result()).toEqual({
        errors: [],
        warnings: [
            {
                code: 'unresolved_reference',
                keys: [{ name: 'missing_key', place: { segment: 1, line: 3 } }],
                places: [],
            },
            { code: 'text_outside_page', keys: [], places: [] },
        ],
    });
    // ненавязчиво: панель сама не раскрывается, сообщений нет
    expect(context.expanded()).toBe(false);
    expect(context.toasts()).toEqual([]);
});

test('without warnings nothing appears, and the next build removes the old ones', async () => {
    const context = setup();
    context.rpi.compileProjectPdfRequest = built(WARNINGS);
    await context.run();
    context.rpi.compileProjectPdfRequest = built();
    await context.run();
    expect(context.result()).toEqual({ errors: [] });
});

test('a failed build replaces warnings with its errors', async () => {
    const context = setup();
    context.rpi.compileProjectPdfRequest = built(WARNINGS);
    await context.run();
    context.rpi.compileProjectPdfRequest = jest.fn(async () =>
        answer(203, { errors: [] })
    ) as never;
    await context.run();
    expect(context.result()?.warnings).toBeUndefined();
});

test('warnings do not follow into another project', async () => {
    const context = setup();
    context.rpi.compileProjectPdfRequest = built(WARNINGS);
    await context.run();
    const other = projectWith(null, { projectId: 'another-project' });
    context.rpi.getProjectRequest = jest.fn(async () =>
        answer(200, other)
    ) as never;
    await context.startupService.openProjectById(
        {
            isAuthenticated: true,
            id: USER_ID,
            email: USER_EMAIL,
            privacyPolicyAccepted: true,
            crossBorderDataTransferPolicyAccepted: true,
            tokenBalance: 1,
        },
        'another-project'
    );
    expect(context.result()).toEqual({ errors: [] });
});

test('with a main file the segments are not searched for the key', async () => {
    const context = setup({ entryPoint: 'thesis.tex' });
    context.rpi.compileProjectPdfRequest = built([
        {
            code: 'unresolved_reference',
            keys: ['missing_key'],
            places: [{ line: 7, segmentId: null, file: 'thesis.tex' }],
        },
    ]);
    await context.run();
    expect(context.result()?.warnings?.[0].keys).toEqual([
        { name: 'missing_key', place: { file: 'thesis.tex', line: 7 } },
    ]);
});

test('a build started by the agent shows them too', async () => {
    const context = setup();
    const { agentChatService, agentSocketState, repository } = context;
    context.rpi.getAgentHistoryRequest = jest.fn(async () =>
        answer(200, { history: [] })
    );
    repository.chatViewModelRepository.setInput('исправь');
    await agentChatService.onPromptSubmit();
    agentSocketState.handlers?.onEvent({
        kind: 'compilationFinished',
        pdfUri: 'https://files/agent.pdf',
        warnings: WARNINGS,
    });
    await flush();
    expect(context.result()?.warnings).toHaveLength(2);
});

describe('a click on the place', () => {
    test('leads to the line of the segment', async () => {
        const context = setup();
        await context.programEditorService.onPdfWarningPlaceClicked({
            segment: 1,
            line: 3,
        });
        expect(context.ide.editorNavigationTarget()).toMatchObject({
            segmentIndex: 0,
            line: 3,
        });
    });

    test('opens the file of the project', async () => {
        const context = setup({ entryPoint: 'thesis.tex' });
        await context.programEditorService.onPdfWarningPlaceClicked({
            file: 'chapter.tex',
            line: 7,
        });
        expect(context.ide.activeTextFile()).toBe('chapter.tex');
        expect(context.ide.editorNavigationTarget()).toMatchObject({ line: 7 });
    });
});
