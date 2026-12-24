import { Hunk } from '../../../model/domain.ts';
import { Events } from '../../../model/service/ObserverService.ts';
import { PROJECT_ID, withoutLockPauses } from '../common.ts';
import {
    answer,
    deferred,
    flush,
    openedProject,
    projectWith,
} from './entryPointHelpers.ts';

/** GH-401: точка входа: выбор человека, обновление с сервера и правки агента */

const entryPointHunk = (previous: string, id = 'p'): Hunk => ({
    id,
    type: 'changeProjectParameters',
    previousParameters: { entryPoint: previous },
});

describe('choosing the entry point', () => {
    test('sends the file, keeps the open screen and reports where it was changed', async () => {
        const context = openedProject();
        const { projectPageService, rpi, ide, observerService } = context;
        const onEvent = jest.spyOn(observerService, 'onEvent');
        ide.setEditorPane('segments');

        await projectPageService.onEntryPointSelected('thesis.tex', 'settings');

        expect(rpi.setProjectEntryPointRequest).toHaveBeenCalledWith(
            PROJECT_ID,
            'thesis.tex'
        );
        expect(context.entryPoint()).toBe('thesis.tex');
        // экран не переключается: сегменты теперь открыты поверх главного файла
        expect(context.textFileEditorService.screen()).toBe('segments');
        const [, properties] =
            onEvent.mock.calls.find(
                ([event]) => event === Events.EVENT_ENTRY_POINT_CHANGED
            ) ?? [];
        expect(properties).toMatchObject({ to: 'file', source: 'settings' });
        expect(JSON.stringify(properties)).not.toContain('thesis');
    });

    test('segments are chosen without a file name', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });

        await context.projectPageService.onEntryPointSelected(
            null,
            'segments_note'
        );

        expect(context.rpi.setProjectEntryPointRequest).toHaveBeenCalledWith(
            PROJECT_ID,
            null
        );
        expect(context.entryPoint()).toBeNull();
    });

    test('a file that is gone is named, the project and the files are read again', async () => {
        const context = openedProject();
        context.rpi.setProjectEntryPointRequest = jest.fn(async () =>
            answer(404, {})
        );
        context.server.files = ['chapter.tex'];

        await context.projectPageService.onEntryPointSelected(
            'thesis.tex',
            'file_menu'
        );

        expect(context.toasts()).toEqual([
            context.texts.file_gone.replace('{file}', 'thesis.tex'),
        ]);
        expect(context.rpi.getProjectRequest).toHaveBeenCalled();
        expect(context.projects.files().map((f) => f.fileName)).toEqual([
            'chapter.tex',
        ]);
        expect(context.entryPoint()).toBeNull();
    });

    test('a short lock is waited out, a long one is explained', async () => {
        const short = openedProject();
        short.rpi.setProjectEntryPointRequest = jest
            .fn()
            .mockResolvedValueOnce(answer(423, {}))
            .mockResolvedValue(answer(200, {}));
        await withoutLockPauses(() =>
            short.projectPageService.onEntryPointSelected(
                'thesis.tex',
                'settings'
            )
        );
        expect(short.entryPoint()).toBe('thesis.tex');
        expect(short.toasts()).toEqual([]);

        const long = openedProject();
        long.rpi.setProjectEntryPointRequest = jest
            .fn()
            .mockResolvedValue(answer(423, {}));
        await withoutLockPauses(() =>
            long.projectPageService.onEntryPointSelected(
                'thesis.tex',
                'settings'
            )
        );
        expect(long.entryPoint()).toBeNull();
        expect(long.toasts()).toEqual([
            long.repository.dictionary.projects.errors.project_busy,
        ]);
    });

    test('is impossible in a foreign project and while the agent works', async () => {
        const foreign = openedProject({ readonly: true });
        await foreign.projectPageService.onEntryPointSelected(
            'thesis.tex',
            'tex_note'
        );
        const locked = openedProject();
        locked.repository.chatViewModelRepository.setRequestState('running');
        await locked.projectPageService.onEntryPointSelected(
            'thesis.tex',
            'tex_note'
        );
        expect(foreign.rpi.setProjectEntryPointRequest).not.toHaveBeenCalled();
        expect(locked.rpi.setProjectEntryPointRequest).not.toHaveBeenCalled();
    });

    // раздел 5: иначе «Откатить» затёрло бы выбор человека
    test('accepts the pending agent change of the project parameters', async () => {
        const context = openedProject({
            entryPoint: 'chapter.tex',
            hunks: [entryPointHunk('program.json')],
        });

        await context.projectPageService.onEntryPointSelected(
            'thesis.tex',
            'settings'
        );
        await flush();

        expect(context.rpi.deleteHunkRequest).toHaveBeenCalledWith(
            PROJECT_ID,
            'p',
            false
        );
        expect(context.ide.hunks()).toEqual([]);
    });
});

describe('refreshing the entry point', () => {
    test('takes nothing but the entry point from the project', async () => {
        const context = openedProject();
        const { programEditorService, entryPointService, server } = context;
        await programEditorService.onSegmentTextEdited(0, 'набрано только что');
        server.project = projectWith('thesis.tex', { title: 'другое имя' });

        expect(await entryPointService.refresh()).toBe(true);

        expect(context.entryPoint()).toBe('thesis.tex');
        expect(context.projects.project()?.title).toBe('Диплом');
        expect(
            context.programService.getCurrentProgram().segments[0].text
        ).toBe('набрано только что');
        expect(context.ide.undoEnabled()).toBe(true);
    });

    test('an answer requested before the choice does not undo it', async () => {
        const context = openedProject();
        const late = deferred<ReturnType<typeof answer>>();
        context.rpi.getProjectRequest = jest.fn(() => late.promise) as never;
        const refreshing = context.entryPointService.refresh();

        await context.projectPageService.onEntryPointSelected(
            'thesis.tex',
            'settings'
        );
        late.resolve(answer(200, projectWith(null)));
        await refreshing;

        expect(context.entryPoint()).toBe('thesis.tex');
    });

    test('an older answer does not replace a newer one or another project', async () => {
        const context = openedProject();
        const first = deferred<ReturnType<typeof answer>>();
        const second = deferred<ReturnType<typeof answer>>();
        context.rpi.getProjectRequest = jest
            .fn()
            .mockReturnValueOnce(first.promise)
            .mockReturnValueOnce(second.promise);
        const refreshing = [
            context.entryPointService.refresh(),
            context.entryPointService.refresh(),
        ];
        second.resolve(answer(200, projectWith('thesis.tex')));
        await flush();
        first.resolve(answer(200, projectWith('chapter.tex')));
        await Promise.all(refreshing);
        expect(context.entryPoint()).toBe('thesis.tex');

        const foreign = deferred<ReturnType<typeof answer>>();
        context.rpi.getProjectRequest = jest.fn(() => foreign.promise) as never;
        const late = context.entryPointService.refresh();
        context.projects.setProject(
            projectWith(null, { projectId: 'another' })
        );
        foreign.resolve(answer(200, projectWith('thesis.tex')));
        expect(await late).toBe(false);
        expect(context.entryPoint()).toBeNull();
    });

    test('happens after a build: another tab could change it', async () => {
        const context = openedProject();
        context.server.project = projectWith('thesis.tex');

        await context.projectPageService.onRunButtonClicked();

        expect(context.entryPoint()).toBe('thesis.tex');
    });

    test('happens after the project type is changed', async () => {
        const context = openedProject({
            project: { projectType: 'markdown' },
        });
        context.server.project = projectWith('thesis.tex');
        context.rpi.setProjectTypeRequest = jest.fn(async () =>
            answer(200, {})
        );

        await context.projectPageService.setProjectType('latex');

        expect(context.entryPoint()).toBe('thesis.tex');
        expect(context.entryPointService.mainFile()).toBe('thesis.tex');
    });

    // раньше поле project запоминали до запроса, и ответ возвращал прежнюю точку входа
    test('changing visibility does not bring the old value back', async () => {
        const context = openedProject();
        const visibility = deferred<ReturnType<typeof answer>>();
        context.rpi.setProjectVisibilityRequest = jest.fn(
            () => visibility.promise
        ) as never;
        const changing =
            context.projectPageService.onProjectVisibilityChange(true);
        context.entryPointService.choose('thesis.tex');
        visibility.resolve(answer(200, {}));
        await changing;

        expect(context.projects.project()).toMatchObject({
            isPublic: true,
            entryPoint: 'thesis.tex',
        });
    });

    test('has no effect in a Markdown project but the value is kept', () => {
        const context = openedProject({
            entryPoint: 'thesis.tex',
            project: { projectType: 'markdown' },
        });
        expect(context.entryPointService.mainFile()).toBeNull();
        expect(context.entryPoint()).toBe('thesis.tex');
    });
});

describe('agent changes of the entry point', () => {
    // раздел 6: значение этой вкладки устарело, и настоящая правка кажется пустой
    test('is not accepted by itself when the tab is behind the server', async () => {
        const context = openedProject({ entryPoint: null });
        context.server.project = projectWith('thesis.tex');
        context.server.hunks = [entryPointHunk('program.json')];

        await context.hunkService.loadHunks();
        await flush();

        expect(context.entryPoint()).toBe('thesis.tex');
        expect(context.rpi.deleteHunkRequest).not.toHaveBeenCalled();
        expect(context.ide.hunks()).toHaveLength(1);
    });

    test('waits for the person when the project cannot be read', async () => {
        const context = openedProject({ entryPoint: null });
        context.server.hunks = [entryPointHunk('program.json')];
        context.rpi.getProjectRequest = jest.fn(async () =>
            answer(500, {})
        ) as never;

        await context.hunkService.loadHunks();
        await flush();

        expect(context.rpi.deleteHunkRequest).not.toHaveBeenCalled();
        expect(context.ide.hunks()).toHaveLength(1);
    });

    test('an empty change is accepted after the server confirms it', async () => {
        const context = openedProject({ entryPoint: null });
        context.server.hunks = [entryPointHunk('program.json')];

        await context.hunkService.loadHunks();
        await flush();

        expect(context.rpi.deleteHunkRequest).toHaveBeenCalledWith(
            PROJECT_ID,
            'p',
            false
        );
    });

    test('«Revert all» goes in the order the server needs', async () => {
        const hunks: Hunk[] = [
            { id: 'add', type: 'addFile', fileName: 'new.tex' },
            entryPointHunk('old.tex'),
            { id: 'gone', type: 'deleteFile', fileName: 'old.tex', text: 'a' },
            {
                id: 'segment',
                type: 'changeSegmentParameters',
                segmentId: 1,
                previousParameters: { visible: false },
            },
        ];
        const context = openedProject({
            entryPoint: 'new.tex',
            files: ['new.tex'],
            hunks,
        });

        await context.hunkService.revertAll();

        expect(
            (context.rpi.deleteHunkRequest as jest.Mock).mock.calls.map(
                ([, id, revert]) => [id, revert]
            )
        ).toEqual([
            ['segment', true],
            ['gone', true],
            ['p', true],
            ['add', true],
        ]);
    });

    test('409 on revert is explained, the other changes are still reverted', async () => {
        const context = openedProject({
            entryPoint: 'new.tex',
            files: ['new.tex'],
            hunks: [
                entryPointHunk('old.tex'),
                { id: 'x', type: 'deleteSegment', segmentId: 1, text: 'a' },
            ],
        });
        const accepted = context.rpi.deleteHunkRequest;
        context.rpi.deleteHunkRequest = jest.fn(async (project, id, revert) =>
            id === 'p' ? answer(409, {}) : accepted(project, id, revert)
        );

        expect(await context.hunkService.revertAll()).toBe(false);

        expect(context.rpi.deleteHunkRequest).toHaveBeenCalledTimes(2);
        expect(context.toasts()).toEqual([context.texts.revert_conflict]);
        expect(context.ide.hunks().map((hunk) => hunk.id)).toEqual(['p']);
    });

    test('404 on revert is still a success', async () => {
        const context = openedProject({
            entryPoint: 'new.tex',
            files: ['new.tex'],
            hunks: [entryPointHunk('old.tex')],
        });
        context.rpi.deleteHunkRequest = jest.fn(async () => answer(404, {}));
        expect(await context.hunkService.revertAll()).toBe(true);
    });

    // раньше созданный агентом файл оставался на экране, и первая правка
    // загружала его обратно
    test('reverting the open file the agent made opens the main screen', async () => {
        const context = openedProject({
            entryPoint: 'new.tex',
            files: ['new.tex', 'thesis.tex'],
            hunks: [
                { id: 'add', type: 'addFile', fileName: 'new.tex' },
                entryPointHunk('thesis.tex'),
            ],
        });
        await context.textFileEditorService.onTextFileOpened('new.tex');
        const { deleteHunkRequest } = context.rpi;
        context.rpi.deleteHunkRequest = jest.fn(async (project, id, revert) => {
            context.server.project = projectWith('thesis.tex');
            context.server.files = ['thesis.tex'];
            return deleteHunkRequest(project, id, revert);
        });

        await context.hunkService.revertAll();
        await flush();

        expect(context.entryPoint()).toBe('thesis.tex');
        expect(context.ide.activeTextFile()).toBe('thesis.tex');
    });
});
