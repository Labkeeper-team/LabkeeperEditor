import { PROJECT_ID } from '../common.ts';
import {
    answer,
    flush,
    openedProject,
    projectWith,
} from './entryPointHelpers.ts';

/** GH-401: главный файл и program.json в менеджере файлов, предложение после загрузки */

const DOCUMENT =
    '\\documentclass{article}\n\\begin{document}\nText\n\\end{document}';

const file = (name: string, text: string) => {
    const result = new File([text], name, { type: 'text/plain' });
    // в jsdom у File нет text()
    Object.defineProperty(result, 'text', { value: async () => text });
    return result;
};

describe('the main file is protected', () => {
    test('deleting it alone, with its folder or with other files is explained', async () => {
        const main = 'parts/thesis.tex';
        const context = openedProject({
            entryPoint: main,
            files: [main, 'a.png'],
        });
        const { fileManagerService: manager, rpi, repository } = context;
        rpi.deleteFileRequest = jest.fn(async () => answer(200, {}));
        rpi.deleteFolderRequest = jest.fn(async () => answer(200, {}));
        const explained = context.texts.delete_main.replace('{file}', main);

        await manager.onDeleteFile(main);
        await manager.onDeleteFolder('parts');
        expect(rpi.deleteFileRequest).not.toHaveBeenCalled();
        expect(rpi.deleteFolderRequest).not.toHaveBeenCalled();
        expect(context.toasts()).toEqual([explained, explained]);

        repository.settingsViewModelRepository.setFilesToDelete(
            context.projects.files()
        );
        await manager.onConfirmDeleteFiles();
        expect(
            (rpi.deleteFileRequest as jest.Mock).mock.calls.map(([n]) => n)
        ).toEqual(['a.png']);
        expect(context.toasts()).toHaveLength(3);
    });

    test('it can be renamed only to another .tex', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        context.rpi.renameFileRequest = jest.fn(async () => {
            context.server.project = projectWith('diploma.TEX');
            context.server.files = ['diploma.TEX'];
            return answer(200, {});
        });
        const { fileManagerService: manager } = context;

        await manager.onFileNameChanged('thesis.tex', 'thesis.txt');
        expect(context.rpi.renameFileRequest).not.toHaveBeenCalled();
        expect(context.toasts()).toEqual([
            context.texts.rename_main.replace('{file}', 'thesis.tex'),
        ]);

        await manager.onFileNameChanged('thesis.tex', 'diploma.TEX');
        expect(context.entryPoint()).toBe('diploma.TEX');
    });

    test('in a Markdown project nothing is forbidden', async () => {
        const context = openedProject({
            entryPoint: 'thesis.tex',
            project: { projectType: 'markdown' },
        });
        context.rpi.deleteFileRequest = jest.fn(async () => {
            context.server.project = projectWith(null, {
                projectType: 'markdown',
            });
            return answer(200, {});
        });
        await context.fileManagerService.onDeleteFile('thesis.tex');
        expect(context.rpi.deleteFileRequest).toHaveBeenCalled();
        expect(context.entryPoint()).toBeNull();
    });

    test('409 from the server is explained when the tab did not know', async () => {
        const context = openedProject({ entryPoint: null });
        context.server.project = projectWith('thesis.tex');
        context.rpi.deleteFileRequest = jest.fn(async () => answer(409, {}));

        await context.fileManagerService.onDeleteFile('thesis.tex');

        expect(context.entryPoint()).toBe('thesis.tex');
        expect(context.toasts()).toEqual([
            context.texts.delete_main.replace('{file}', 'thesis.tex'),
        ]);
    });

    // раздел 6: сначала точка входа, потом правки: имена в них тоже сменились
    test('after a rename the entry point is read first, then the files and the changes', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        context.rpi.renameFileRequest = jest.fn(async () => answer(200, {}));
        const order: string[] = [];
        for (const method of [
            'getProjectRequest',
            'listFilesRequest',
            'listHunksRequest',
        ] as const) {
            const original = context.rpi[method] as (
                ...args: unknown[]
            ) => unknown;
            context.rpi[method] = jest.fn((...args: unknown[]) => {
                order.push(method);
                return original(...args);
            }) as never;
        }
        await context.fileManagerService.onFileNameChanged(
            'thesis.tex',
            'new.tex'
        );
        expect(order).toEqual([
            'getProjectRequest',
            'listFilesRequest',
            'listHunksRequest',
        ]);
    });

    test('deleting the open file returns to the main file', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        await context.textFileEditorService.onTextFileOpened('chapter.tex');
        context.rpi.deleteFileRequest = jest.fn(async () => {
            context.server.files = ['thesis.tex'];
            return answer(200, {});
        });
        await context.fileManagerService.onDeleteFile('chapter.tex');
        await flush();
        expect(context.ide.activeTextFile()).toBe('thesis.tex');
    });
});

describe('the name program.json', () => {
    test('is taken in the root and free in a folder', async () => {
        const context = openedProject({ files: ['a.json'] });
        const { fileManagerService: manager, rpi } = context;
        rpi.renameFileRequest = jest.fn(async () => answer(200, {}));

        await manager.onUploadFiles([file('program.json', '{}')], '');
        await manager.onFileNameChanged('a.json', 'program.json');
        expect(rpi.uploadFileRequest).not.toHaveBeenCalled();
        expect(rpi.renameFileRequest).not.toHaveBeenCalled();
        expect(context.toasts()).toEqual([
            context.texts.name_taken,
            context.texts.name_taken,
        ]);

        await manager.onUploadFiles([file('program.json', '{}')], 'data');
        expect(rpi.uploadFileRequest).toHaveBeenCalledTimes(1);
    });
});

/** GH-445: сервер такой файл принимает, а архив проекта с ним уже не собирает */
describe('the name project.json', () => {
    const texts = (context: ReturnType<typeof openedProject>) =>
        context.repository.dictionary.project_export;

    test('cannot be uploaded, given or moved to the root', async () => {
        const context = openedProject({
            files: ['a.json', 'data/project.json'],
        });
        const { fileManagerService: manager, rpi } = context;
        rpi.renameFileRequest = jest.fn(async () => answer(200, {}));

        await manager.onUploadFiles([file('project.json', '{}')], '');
        await manager.onUploadFiles(
            [file('project.json', '{}')],
            '',
            'picker',
            'agent_chat'
        );
        await manager.onFileNameChanged('a.json', 'project.json');
        await manager.onSvarMoveFiles(['/data/project.json'], '/');

        expect(rpi.uploadFileRequest).not.toHaveBeenCalled();
        expect(rpi.renameFileRequest).not.toHaveBeenCalled();
        expect(context.toasts()).toEqual(
            Array(4).fill(texts(context).manifest_name_taken)
        );
    });

    // сервер экспортирует и папку, и другой регистр: лишнего не запрещаем
    test('is free in a folder and in another case', async () => {
        const context = openedProject({ files: [] });
        const { fileManagerService: manager, rpi } = context;
        await manager.onUploadFiles([file('project.json', '{}')], 'data');
        await manager.onUploadFiles([file('Project.json', '{}')], '');
        expect(rpi.uploadFileRequest).toHaveBeenCalledTimes(2);
        expect(context.toasts()).toEqual([]);
    });

    test('the file already in the project gets a free name by the button', async () => {
        const context = openedProject({
            files: ['project.json', 'project(1).json'],
        });
        context.rpi.renameFileRequest = jest.fn(async () => answer(200, {}));
        await context.fileManagerService.onReservedNameFreed('project.json');
        expect(context.rpi.renameFileRequest).toHaveBeenCalledWith(
            'project.json',
            'project(2).json',
            PROJECT_ID
        );
        expect(context.toasts()).toEqual([]);
    });

    test('the refused export names the file instead of an internal error', async () => {
        const context = openedProject({ files: ['project.json'] });
        const refused = "A file named 'project.json' is reserved";
        context.rpi.exportProjectRequest = jest.fn(async () =>
            answer(400, refused)
        ) as never;
        await context.projectPageService.onExportProject('labkeeper');
        context.repository.projectsViewModelRepository.setProjects([
            { projectId: PROJECT_ID, title: 'Диплом' } as never,
        ]);
        await context.projectsPageService.onDownloadProject(PROJECT_ID);
        expect(context.toasts()).toEqual(
            Array(2).fill(texts(context).manifest_conflict)
        );
    });
});

describe('offer to build from the uploaded document', () => {
    const upload = async (
        context: ReturnType<typeof openedProject>,
        files: File[],
        source?: 'agent_chat'
    ) => {
        context.server.files.push(...files.map((f) => f.name));
        await context.fileManagerService.onUploadFiles(
            files,
            '',
            'picker',
            source
        );
        await flush();
        return context.notice();
    };

    test('one whole document is offered, the button makes it the main file', async () => {
        const context = openedProject();
        const action = await upload(context, [
            file('article.tex', DOCUMENT),
            file('part.tex', '\\section{A}'),
        ]);
        expect(context.toasts()).toEqual([
            context.texts.upload_offer.replace('{file}', 'article.tex'),
        ]);
        action?.onClick();
        await flush();
        expect(context.rpi.setProjectEntryPointRequest).toHaveBeenCalledWith(
            PROJECT_ID,
            'article.tex'
        );
        // вопрос решён, сообщение убрано
        expect(context.notice()).toBeUndefined();
    });

    // прежний вопрос висел, а о новом файле не спрашивали
    test('the next document replaces the offer about the previous one', async () => {
        const context = openedProject();
        await upload(context, [file('a.tex', DOCUMENT)]);
        const action = await upload(context, [file('b.tex', DOCUMENT)]);

        expect(context.toasts()).toEqual(
            ['a.tex', 'b.tex'].map((name) =>
                context.texts.upload_offer.replace('{file}', name)
            )
        );
        action?.onClick();
        await flush();
        expect(context.entryPoint()).toBe('b.tex');
    });

    test('the offer goes away with the project and waits while the agent works', async () => {
        const context = openedProject();
        const action = await upload(context, [file('a.tex', DOCUMENT)]);
        // пока проект держит агент, кнопка недоступна, а не молчит
        expect(action?.editsProject).toBe(true);

        context.server.project = projectWith(null, { projectId: 'second' });
        await context.projectsPageService.onRowClickedInProjectsList('second');
        expect(context.notice()).toBeUndefined();
    });

    test('there is no offer when it is out of place', async () => {
        const article = () => file('article.tex', DOCUMENT);
        const chosen = openedProject({ entryPoint: 'thesis.tex' });
        expect(await upload(chosen, [article()])).toBeUndefined();

        const markdown = openedProject({
            project: { projectType: 'markdown' },
        });
        expect(await upload(markdown, [article()])).toBeUndefined();

        const chat = openedProject();
        expect(await upload(chat, [article()], 'agent_chat')).toBeUndefined();

        const several = openedProject();
        expect(
            await upload(several, [article(), file('other.tex', DOCUMENT)])
        ).toBeUndefined();

        const part = openedProject();
        expect(
            await upload(part, [file('part.tex', '% \\documentclass{a}')])
        ).toBeUndefined();

        const latex = openedProject();
        expect(
            await upload(latex, [file('article.ltx', DOCUMENT)])
        ).toBeUndefined();
    });
});
