import { CompileError, Project } from '../../../model/domain.ts';
import { USER_EMAIL, USER_ID } from '../common.ts';
import {
    answer,
    deferred,
    flush,
    openedProject,
    projectWith,
} from './entryPointHelpers.ts';

/**
 * GH-431: сборка, начатая в одном проекте, кончается, когда открыт уже другой.
 * Её PDF, ошибки, сегменты и сообщения к открытому проекту не относятся
 */

const OTHER_ID = 'b0000000-0000-4000-8000-000000000000';
const OWN_PDF = 'https://files/b.pdf';

const error = (line: number) => ({
    code: CompileError.LATEX_ERROR,
    payload: {
        line,
        position: 0,
        segmentId: 1,
        latexErrorMessage: 'Undefined control sequence',
    },
});

const user = {
    isAuthenticated: true,
    id: USER_ID,
    email: USER_EMAIL,
    privacyPolicyAccepted: true,
    crossBorderDataTransferPolicyAccepted: true,
    tokenBalance: 1,
};

const setup = (
    other: Partial<Project> & Record<string, unknown> = {},
    first: Partial<Project> = {}
) => {
    const context = openedProject({ project: first });
    const own = context.server.project;
    const another = {
        ...projectWith(null, {
            projectId: OTHER_ID,
            title: 'Другой',
            ...other,
        }),
        lastPdf: OWN_PDF,
        ...other,
    };
    context.rpi.getProjectRequest = jest.fn(async (id: string) =>
        answer(200, id === OTHER_ID ? another : own)
    ) as never;
    const settings = context.repository.settingsViewModelRepository;
    return {
        ...context,
        settings,
        isCompiling: () => context.repository.mockState().isAutocompleteLoading,
        own,
        open: (id: string) => context.startupService.openProjectById(user, id),
        errors: () => context.projects.compileErrorResult()?.errors ?? [],
        run: () => context.projectPageService.onRunButtonClicked(),
    };
};

/** Сборка, которую опыт заканчивает сам */
const heldBuild = (
    context: ReturnType<typeof setup>,
    method:
        | 'compileProjectPdfRequest'
        | 'compileProjectRequest' = 'compileProjectPdfRequest'
) => {
    const held = deferred<ReturnType<typeof answer>>();
    context.rpi[method] = jest.fn(() => held.promise) as never;
    return held;
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
});

describe('a build finished after another project was opened', () => {
    test('its PDF does not replace the PDF of the open project', async () => {
        const context = setup();
        const build = heldBuild(context);
        const running = context.run();
        await flush();
        await context.open(OTHER_ID);
        const updated = context.ide.pdfUpdated();

        build.resolve(answer(200, { pdfUri: 'https://files/a.pdf' }));
        await running;

        expect(context.projects.pdfUri()).toBe(OWN_PDF);
        expect(context.ide.pdfUpdated()).toBe(updated);
    });

    test('its errors and unfinished PDF stay out too', async () => {
        const context = setup();
        const build = heldBuild(context);
        const running = context.run();
        await flush();
        await context.open(OTHER_ID);

        build.resolve(
            answer(203, {
                errors: [error(40)],
                unfinishedPdfUri: 'https://files/a.pdf',
            })
        );
        await running;

        expect(context.errors()).toEqual([]);
        expect(context.projects.pdfUri()).toBe(OWN_PDF);
        expect(context.settings.expandProblemViewer()).toBe(false);
    });

    test.each([401, 402, 403, 423, 425, 500])(
        'code %i says nothing over the open project',
        async (code) => {
            const context = setup();
            const build = heldBuild(context);
            const running = context.run();
            await flush();
            await context.open(OTHER_ID);

            build.resolve(answer(code, {}));
            await running;

            expect(context.toasts()).toEqual([]);
            expect(context.errors()).toEqual([]);
            expect(context.projects.project()?.projectId).toBe(OTHER_ID);
        }
    );

    test('segments of a markdown project keep their own result', async () => {
        const program = {
            segments: [
                { id: 1, type: 'computational', text: 'a = 1', parameters: {} },
            ],
            parameters: { roundStrategy: 'noRound' },
        } as never;
        const result = (value: string) => ({
            segments: [
                {
                    type: 'computational',
                    statements: [{ type: 'latex', text: value }],
                },
            ],
        });
        const context = setup(
            {
                projectType: 'markdown',
                program,
                lastProgramResult: result('b'),
            },
            { projectType: 'markdown', program }
        );
        const build = heldBuild(context, 'compileProjectRequest');
        const running = context.run();
        await flush();
        await context.open(OTHER_ID);
        const before = structuredClone(context.projects.compileSuccessResult());

        build.resolve(answer(200, result('a')));
        await running;

        expect(context.projects.compileSuccessResult()).toEqual(before);
    });

    test('back in the first project before the end, its PDF is shown', async () => {
        const context = setup();
        const build = heldBuild(context);
        const running = context.run();
        await flush();
        await context.open(OTHER_ID);
        await context.open(context.own.projectId);
        // сборка этого проекта ещё идёт
        expect(context.isCompiling()).toBe(true);

        build.resolve(answer(200, { pdfUri: 'https://files/a.pdf' }));
        await running;

        expect(context.projects.pdfUri()).toBe('https://files/a.pdf');
        expect(context.isCompiling()).toBe(false);
    });
});

describe('the sign of a running build', () => {
    test('belongs to the open project and survives the end of the other build', async () => {
        const context = setup();
        const first = heldBuild(context);
        const firstRun = context.run();
        await flush();
        expect(context.isCompiling()).toBe(true);

        await context.open(OTHER_ID);
        // чужая сборка новый проект не занимает
        expect(context.isCompiling()).toBe(false);

        const second = heldBuild(context);
        const secondRun = context.run();
        await flush();
        first.resolve(answer(200, { pdfUri: 'https://files/a.pdf' }));
        await firstRun;
        jest.advanceTimersByTime(2000);
        expect(context.isCompiling()).toBe(true);

        second.resolve(answer(200, { pdfUri: 'https://files/new-b.pdf' }));
        await secondRun;
        expect(context.isCompiling()).toBe(false);
        expect(context.projects.pdfUri()).toBe('https://files/new-b.pdf');
    });

    test('is released a second later when the build did not start', async () => {
        const context = setup();
        context.rpi.saveProgramRequest = jest.fn(async () =>
            answer(500, {})
        ) as never;
        context.ide.markProgramChanged();
        await context.run();
        expect(context.rpi.compileProjectPdfRequest).not.toHaveBeenCalled();
        expect(context.isCompiling()).toBe(true);
        jest.advanceTimersByTime(1000);
        expect(context.isCompiling()).toBe(false);
    });
});

describe('opening another project', () => {
    test('errors of the previous build do not stay over it', async () => {
        const context = setup();
        context.rpi.compileProjectPdfRequest = jest.fn(async () =>
            answer(203, { errors: [error(3)] })
        ) as never;
        await context.run();
        expect(context.errors()).toHaveLength(1);

        await context.open(OTHER_ID);
        expect(context.errors()).toEqual([]);
    });

    test('neither does the result of its segments', async () => {
        const program = {
            segments: [
                { id: 1, type: 'computational', text: 'a = 1', parameters: {} },
            ],
            parameters: { roundStrategy: 'noRound' },
        } as never;
        const context = setup(
            { projectType: 'markdown', program },
            { projectType: 'markdown', program }
        );
        context.projects.setCompileResult({
            segments: [
                {
                    type: 'computational',
                    statements: [{ type: 'latex', text: 'a = 1' }],
                } as never,
            ],
        });
        await context.open(OTHER_ID);
        expect(
            JSON.stringify(context.projects.compileSuccessResult())
        ).not.toContain('a = 1');
    });
});

describe('the program of a guest has no project id', () => {
    const guest = () => {
        const context = openedProject({ authenticated: false });
        context.projects.setProject(undefined);
        const held = deferred<ReturnType<typeof answer>>();
        context.rpi.pdfCompilationRequest = jest.fn(
            () => held.promise
        ) as never;
        return { context, held };
    };

    test('its build shows its PDF', async () => {
        const { context, held } = guest();
        const running = context.projectPageService.onRunButtonClicked();
        await flush();
        held.resolve(answer(200, { pdfUri: 'https://files/guest.pdf' }));
        await running;
        expect(context.projects.pdfUri()).toBe('https://files/guest.pdf');
    });

    test('its build does not reach a public project opened meanwhile', async () => {
        const { context, held } = guest();
        const running = context.projectPageService.onRunButtonClicked();
        await flush();
        context.projects.setProject(projectWith(null, { projectId: OTHER_ID }));
        context.projects.setPdfUri(OWN_PDF);
        held.resolve(answer(200, { pdfUri: 'https://files/guest.pdf' }));
        await running;
        expect(context.projects.pdfUri()).toBe(OWN_PDF);
    });

    test('its build does not reach the copy that replaced the program', async () => {
        const { context, held } = guest();
        const running = context.projectPageService.onRunButtonClicked();
        await flush();
        context.projects.setProject(
            projectWith(null, { projectId: OTHER_ID, hasFiles: false })
        );
        context.projects.setPdfUri(OWN_PDF);
        await context.projectPageService.onCloneProject();
        expect(context.projects.project()).toBeUndefined();
        held.resolve(answer(200, { pdfUri: 'https://files/guest.pdf' }));
        await running;
        expect(context.projects.pdfUri()).toBe(OWN_PDF);
    });
});
