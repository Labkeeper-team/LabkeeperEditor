import { PROJECT_ID, USER_EMAIL, USER_ID } from '../common.ts';
import {
    answer,
    deferred,
    flush,
    openedProject,
    projectWith,
    urlOf,
} from './entryPointHelpers.ts';

/** GH-401: что стоит в редакторе, куда ведут крестик и Esc, и гонки при смене проекта */

const user = {
    isAuthenticated: true,
    email: USER_EMAIL,
    id: USER_ID,
    privacyPolicyAccepted: true,
    crossBorderDataTransferPolicyAccepted: true,
    tokenBalance: 10,
};

const failingFetch = (status: number) =>
    jest.fn(async () => ({
        ok: false,
        status,
        text: async () => '',
    })) as never;

describe('closing: the table of section 10', () => {
    test('another file and an image return to the main file, it closes to nothing', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        const { textFileEditorService: editor, ide } = context;
        await editor.openMainScreen();
        expect(ide.activeTextFile()).toBe('thesis.tex');

        await editor.onTextFileOpened('chapter.tex');
        await editor.onCloseClicked();
        expect(ide.activeTextFile()).toBe('thesis.tex');

        await editor.onImageFileOpened('fig.png');
        expect(editor.screen()).toBe('image');
        await editor.onCloseClicked();
        expect(editor.screen()).toBe('file');
        expect(ide.activeTextFile()).toBe('thesis.tex');

        await editor.openSegments();
        expect(editor.screen()).toBe('segments');
        await editor.onCloseClicked();
        expect(ide.activeTextFile()).toBe('thesis.tex');

        await editor.onCloseClicked();
        expect(editor.screen()).toBe('none');
        expect(context.repository.editorFocusRequests()).toBe(4);
    });

    test('without an entry point the segments are the main screen', async () => {
        const { textFileEditorService: editor } = openedProject();
        await editor.onTextFileOpened('thesis.tex');
        await editor.onCloseClicked();
        expect(editor.screen()).toBe('segments');
        await editor.onCloseClicked();
        expect(editor.screen()).toBe('none');
    });

    test('in a Markdown project the segments are the main screen too', async () => {
        const { textFileEditorService: editor } = openedProject({
            entryPoint: 'thesis.tex',
            project: { projectType: 'markdown' },
        });
        await editor.openMainScreen();
        expect(editor.screen()).toBe('segments');
    });

    test('Esc returns to the main screen but never closes it', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        const { textFileEditorService: editor, projectPageService } = context;
        const settings = context.repository.settingsViewModelRepository;
        settings.setShowFileManager(true);
        await editor.onTextFileOpened('chapter.tex');

        projectPageService.onProjectPageEscButtonPressed();
        await flush();
        expect(context.ide.activeTextFile()).toBe('thesis.tex');
        expect(settings.showFileManager()).toBe(true);

        // на основном экране Esc закрывает менеджер файлов, как раньше
        projectPageService.onProjectPageEscButtonPressed();
        await flush();
        expect(context.ide.activeTextFile()).toBe('thesis.tex');
        expect(settings.showFileManager()).toBe(false);
    });

    test('Esc does nothing when nothing is open', async () => {
        const context = openedProject();
        const settings = context.repository.settingsViewModelRepository;
        settings.setShowFileManager(true);
        context.ide.setEditorPane('none');

        context.projectPageService.onProjectPageEscButtonPressed();
        await flush();

        expect(context.textFileEditorService.screen()).toBe('none');
        expect(settings.showFileManager()).toBe(true);
    });

    test('Esc in the agent mode keeps what is open', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        await context.textFileEditorService.onTextFileOpened('chapter.tex');
        context.repository.setLocation(`/project/${PROJECT_ID}/agent`);

        context.projectPageService.onProjectPageEscButtonPressed();
        await flush();

        expect(context.ide.activeTextFile()).toBe('chapter.tex');
    });

    test('on a phone the main screen closes to the files', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        const settings = context.repository.settingsViewModelRepository;
        await context.textFileEditorService.onTextFileOpened('chapter.tex');
        await context.textFileEditorService.onCloseClicked(true);
        expect(settings.mobileView()).toBe('editor');
        expect(context.ide.activeTextFile()).toBe('thesis.tex');

        await context.textFileEditorService.onCloseClicked(true);
        expect(settings.mobileView()).toBe('files');
    });

    test('leaving the segments closes the search', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        const settings = context.repository.settingsViewModelRepository;
        await context.textFileEditorService.openSegments();
        settings.setShowSearch(true);
        context.ide.setSearchInput('слово');

        await context.textFileEditorService.onTextFileOpened('chapter.tex');

        expect(settings.showSearch()).toBe(false);
        expect(context.ide.searchInput()).toBe('');
    });

    test('a file that was not saved stays open', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        const { textFileEditorService: editor } = context;
        await editor.onTextFileOpened('chapter.tex');
        context.rpi.uploadFileRequest = jest.fn(async () =>
            answer(422, {})
        ) as never;
        editor.onTextFileContentChanged('правка');

        await editor.onCloseClicked();

        expect(context.ide.activeTextFile()).toBe('chapter.tex');
        expect(context.ide.textFileContent()).toBe('правка');
    });

    test('a jump to a segment opens the segments over an image and the main file', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        await context.textFileEditorService.onImageFileOpened('fig.png');

        await context.programEditorService.navigateToAgentChange({
            segmentIndex: 0,
            line: 1,
        });

        expect(context.ide.activeImageFile()).toBeNull();
        expect(context.textFileEditorService.screen()).toBe('segments');
    });
});

describe('opening the project', () => {
    /** Открытие по адресу; server.files и entryPoint задаёт опыт */
    function opening(entryPoint: string | null) {
        const context = openedProject({ entryPoint });
        context.repository.projectViewModelRepository.setProject(undefined);
        return {
            ...context,
            open: (id = PROJECT_ID) =>
                context.startupService.openProjectById(user, id),
        };
    }

    test('opens the main file and does not count it as opened by the person', async () => {
        const context = opening('thesis.tex');
        const onEvent = jest.spyOn(context.observerService, 'onEvent');

        await context.open();

        expect(context.ide.activeTextFile()).toBe('thesis.tex');
        expect(context.ide.textFileContent()).toBe(
            `text of ${urlOf('thesis.tex')}`
        );
        expect(onEvent.mock.calls.map(([event]) => event)).not.toContain(
            'file_opened'
        );
    });

    test('without an entry point the segments are shown', async () => {
        const context = opening(null);
        await context.open();
        expect(context.textFileEditorService.screen()).toBe('segments');
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('while the files are on the way there is a placeholder, not the segments', async () => {
        const context = opening('thesis.tex');
        const files = deferred<ReturnType<typeof answer>>();
        context.rpi.listFilesRequest = jest.fn(() => files.promise) as never;
        const opened = context.open();
        await flush();
        expect(context.textFileEditorService.screen()).toBe('main_loading');

        files.resolve(answer(500, {}));
        await opened;
        expect(context.textFileEditorService.screen()).toBe('main_failed');
    });

    test('what the person opened meanwhile is not covered by the main file', async () => {
        const context = opening('thesis.tex');
        const files = deferred<ReturnType<typeof answer>>();
        const listed = context.projects.files();
        context.rpi.listFilesRequest = jest.fn(() => files.promise) as never;
        const opened = context.open();
        await flush();

        await context.textFileEditorService.openSegments();
        files.resolve(answer(200, { files: listed }));
        await opened;
        expect(context.textFileEditorService.screen()).toBe('segments');
        expect(context.ide.activeTextFile()).toBeNull();
    });

    test('the same project opens on the main screen again', async () => {
        const context = opening('thesis.tex');
        await context.open();
        await context.textFileEditorService.onTextFileOpened('chapter.tex');
        await context.open();
        expect(context.ide.activeTextFile()).toBe('thesis.tex');
    });

    test('a guest sees a request to sign in instead of the source', async () => {
        const context = openedProject({
            entryPoint: 'thesis.tex',
            readonly: true,
            authenticated: false,
        });
        await context.textFileEditorService.openMainScreen();
        expect(context.textFileEditorService.screen()).toBe('sign_in');
        expect(global.fetch).not.toHaveBeenCalled();
        // и сегменты от него тоже скрыты
        await context.textFileEditorService.openSegments();
        expect(context.textFileEditorService.screen()).toBe('sign_in');
    });

    test('a signed-in reader sees the main file', async () => {
        const context = openedProject({
            entryPoint: 'thesis.tex',
            readonly: true,
        });
        await context.textFileEditorService.openMainScreen();
        expect(context.ide.activeTextFile()).toBe('thesis.tex');
    });
});

describe('the main file does not load', () => {
    test('the error stays in its place, «Try again» loads the list and the file', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        const working = global.fetch;
        global.fetch = failingFetch(500);

        await context.textFileEditorService.openMainScreen();

        expect(context.textFileEditorService.screen()).toBe('main_failed');
        // об этом говорит сам экран, сообщение поверх него лишнее
        expect(context.toasts()).toEqual([]);

        global.fetch = working;
        (context.rpi.listFilesRequest as jest.Mock).mockClear();
        await context.textFileEditorService.onMainFileRetry();
        expect(context.rpi.listFilesRequest).toHaveBeenCalledTimes(1);
        expect(context.ide.activeTextFile()).toBe('thesis.tex');
    });

    // раздел 9: точку входа сменили в другой вкладке, а прежний файл удалили
    test('a main file replaced in another tab opens the new one', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        context.server.project = projectWith('chapter.tex');
        context.server.files = ['chapter.tex'];
        const working = global.fetch as jest.Mock;
        global.fetch = jest.fn(async (url: string) =>
            url === urlOf('thesis.tex')
                ? { ok: false, status: 404, text: async () => '' }
                : working(url)
        ) as never;

        await context.textFileEditorService.openMainScreen();

        expect(context.entryPoint()).toBe('chapter.tex');
        expect(context.ide.activeTextFile()).toBe('chapter.tex');
    });

    test('the project is read again once, not in a circle', async () => {
        const context = openedProject({ entryPoint: 'gone.tex' });
        await context.textFileEditorService.openMainScreen();
        expect(context.textFileEditorService.screen()).toBe('main_failed');
        expect(context.rpi.getProjectRequest).toHaveBeenCalledTimes(1);
    });

    test('another file that does not load leaves the main screen', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        const working = global.fetch as jest.Mock;
        global.fetch = jest.fn(async (url: string) =>
            url === urlOf('chapter.tex')
                ? { ok: false, status: 500, text: async () => '' }
                : working(url)
        ) as never;

        await context.textFileEditorService.onTextFileOpened('chapter.tex');

        expect(context.toasts()).toHaveLength(1);
        expect(context.ide.activeTextFile()).toBe('thesis.tex');
    });

    // раздел 14: тихое перечитывание отменяло загрузку, и индикатор крутился вечно
    test('a silent reload during the load does not cancel it', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        const load = deferred<unknown>();
        global.fetch = jest.fn(() => load.promise) as never;
        const opening = context.textFileEditorService.openMainScreen();
        await flush();

        await context.textFileEditorService.reloadActiveTextFileIfOpen();
        expect(global.fetch).toHaveBeenCalledTimes(1);

        load.resolve({ ok: false, status: 500, text: async () => '' });
        await opening;
        expect(context.textFileEditorService.screen()).toBe('main_failed');
    });

    test('a file the agent changed during the load is read again after it', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        const load = deferred<unknown>();
        const working = global.fetch;
        global.fetch = jest
            .fn()
            .mockReturnValueOnce(load.promise)
            .mockImplementation(working as never) as never;
        const opening = context.textFileEditorService.openMainScreen();
        await flush();
        context.server.texts['thesis.tex'] = 'правка агента';
        await context.textFileEditorService.reloadActiveTextFileIfOpen([
            { id: 'h', type: 'addLinesToFile', fileName: 'thesis.tex' },
        ]);
        load.resolve({ ok: true, status: 200, text: async () => 'старое' });
        await opening;

        expect(context.ide.textFileContent()).toBe('правка агента');
    });

    test('a file renamed during the load still opens', async () => {
        const context = openedProject();
        const load = deferred<unknown>();
        global.fetch = jest.fn(() => load.promise) as never;
        const opening =
            context.textFileEditorService.onTextFileOpened('chapter.tex');
        await flush();
        await context.textFileEditorService.onOpenFilePathChanged(
            'chapter.tex',
            'part.tex'
        );
        load.resolve({ ok: true, status: 200, text: async () => 'глава' });
        await opening;

        expect(context.ide.activeTextFile()).toBe('part.tex');
        expect(context.ide.textFileContent()).toBe('глава');
        expect(context.ide.loadTextFileRequestState()).toBe('ok');
    });
});

describe('changing the project with a file open', () => {
    test('the file is saved to its own project and leaves the screen', async () => {
        const context = openedProject();
        const { textFileEditorService: editor, rpi } = context;
        await editor.onTextFileOpened('chapter.tex');
        editor.onTextFileContentChanged('последние слова');
        context.server.project = projectWith(null, { projectId: 'second' });

        await context.projectsPageService.onRowClickedInProjectsList('second');

        expect(rpi.uploadFileRequest).toHaveBeenCalledTimes(1);
        expect(rpi.uploadFileRequest).toHaveBeenCalledWith(
            expect.anything(),
            PROJECT_ID,
            'chapter.tex',
            true
        );
        expect(context.projects.project()?.projectId).toBe('second');
        expect(context.ide.activeTextFile()).toBeNull();
        expect(editor.screen()).toBe('segments');
    });

    test('a copy opens its own files', async () => {
        const context = openedProject({ readonly: true });
        await context.textFileEditorService.onTextFileOpened('chapter.tex');
        context.server.project = projectWith('copy.tex', {
            projectId: 'copy',
        });
        context.server.files = ['copy.tex'];
        context.rpi.cloneProjectRequest = jest.fn(async () =>
            answer(200, context.server.project)
        );

        await context.projectPageService.onCloneProject();

        expect(context.projects.files().map((f) => f.fileName)).toEqual([
            'copy.tex',
        ]);
        expect(context.ide.activeTextFile()).toBe('copy.tex');
        expect(context.projects.projectIsReadonly()).toBe(false);
    });

    test('the answer of the project opened first does not replace the second', async () => {
        const context = openedProject();
        const slow = deferred<ReturnType<typeof answer>>();
        context.rpi.getProjectRequest = jest.fn((id: string) =>
            id === 'slow'
                ? slow.promise
                : Promise.resolve(
                      answer(200, projectWith(null, { projectId: id }))
                  )
        ) as never;
        const first = context.startupService.openProjectById(user, 'slow');
        // запрос первого проекта уже ушёл, и только потом открывают второй
        await flush();
        await context.startupService.openProjectById(user, 'fast');
        expect(context.rpi.getProjectRequest).toHaveBeenCalledWith('slow');
        slow.resolve(answer(200, projectWith(null, { projectId: 'slow' })));
        await first;

        expect(context.projects.project()?.projectId).toBe('fast');
    });

    test('who waits for an overtaken list of files gets the newest one', async () => {
        const context = openedProject();
        const lists = [
            deferred<ReturnType<typeof answer>>(),
            deferred<ReturnType<typeof answer>>(),
        ];
        let call = 0;
        context.rpi.listFilesRequest = jest.fn(
            () => lists[call++].promise
        ) as never;
        const listed = (fileName: string) => ({
            autogenerated: false,
            fileName,
            url: urlOf(fileName),
        });
        const seen: string[][] = [];
        const names = () => context.projects.files().map((f) => f.fileName);
        const first = context.loaderService
            .loadFiles(PROJECT_ID)
            .then(() => seen.push(names()));
        const second = context.loaderService.loadFiles(PROJECT_ID);

        lists[0].resolve(answer(200, { files: [listed('old.tex')] }));
        await flush();
        // прежний список уже пришёл, но ждать надо новый
        expect(seen).toEqual([]);
        lists[1].resolve(answer(200, { files: [listed('new.tex')] }));
        await Promise.all([first, second]);
        expect(seen).toEqual([['new.tex']]);
    });

    test('the file list of the previous project is dropped', async () => {
        const context = openedProject();
        const slow = deferred<ReturnType<typeof answer>>();
        context.rpi.listFilesRequest = jest.fn(() => slow.promise) as never;
        const loading = context.loaderService.loadFiles(PROJECT_ID);
        context.projects.setProject(projectWith(null, { projectId: 'second' }));
        context.projects.setFiles([]);
        slow.resolve(
            answer(200, {
                files: [{ autogenerated: false, fileName: 'a.tex', url: 'a' }],
            })
        );
        await loading;
        expect(context.projects.files()).toEqual([]);
    });

    test('an open file that is gone is dropped with its unsaved text', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        await context.textFileEditorService.onTextFileOpened('chapter.tex');
        context.textFileEditorService.onTextFileContentChanged('не сохранено');
        context.projects.setFiles(
            context.projects.files().filter((f) => f.fileName !== 'chapter.tex')
        );

        context.textFileEditorService.closeActiveTextFileIfGone();
        await flush();

        expect(context.ide.activeTextFile()).toBe('thesis.tex');
        expect(context.rpi.uploadFileRequest).not.toHaveBeenCalled();
    });

    test('opening a file puts «To PDF» at its first line', async () => {
        const context = openedProject();
        await context.textFileEditorService.onTextFileOpened('thesis.tex');
        context.ide.setActiveEditorLine(120);
        await context.textFileEditorService.onTextFileOpened('chapter.tex');

        expect(context.ide.activeEditorLine()).toBe(1);
        expect(context.ide.synctexEditorPosition()).toEqual({
            segmentIndex: -1,
            line: 1,
            file: 'chapter.tex',
        });
    });
});
