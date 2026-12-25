import { CompileError, Project } from '../../../model/domain.ts';
import {
    describeCompileError,
    inMainFile,
} from '../../../viewModel/utils/compileErrors.ts';
import { newLatexDocument } from '../../../viewModel/utils/latexFileTemplate.ts';
import { ru } from '../../../viewModel/dictionaries/ru.ts';
import {
    answer,
    flush,
    openedProject,
    projectWith,
} from './entryPointHelpers.ts';

/** GH-401: новый проект «Классический LaTeX», импорт архива и ошибки сборки главного файла */

const request = {
    projectName: 'Диплом',
    projectType: 'latex',
    latexCompiler: 'xelatex',
    latexFile: true,
    agentMode: false,
} as const;

function creation() {
    const context = openedProject({ files: [] });
    const created: Project = projectWith(null, { projectId: 'new' });
    const { rpi, server } = context;
    rpi.createProjectRequest = jest.fn(async () => {
        server.project = created;
        return answer(201, created);
    });
    rpi.uploadFileRequest = jest.fn(async (_form, _project, name) => {
        server.files = [name];
        return answer(201, {});
    }) as never;
    rpi.deleteProjectRequest = jest.fn(async () => answer(200, {}));
    return { ...context, onFinished: jest.fn() };
}

describe('a new project made of main.tex', () => {
    test('is created, gets the file, builds from it and opens on it', async () => {
        const context = creation();
        const { rpi, projectsPageService, onFinished } = context;

        await projectsPageService.onProjectCreate(request, onFinished);

        const [title, program, type] = (rpi.createProjectRequest as jest.Mock)
            .mock.calls[0];
        expect([title, type]).toEqual(['Диплом', 'latex']);
        expect(program.segments).toEqual([]);
        expect(program.parameters.latexCompiler).toBe('xelatex');
        expect(rpi.uploadFileRequest).toHaveBeenCalledWith(
            expect.anything(),
            'new',
            'main.tex'
        );
        expect(rpi.setProjectEntryPointRequest).toHaveBeenCalledWith(
            'new',
            'main.tex'
        );
        expect(onFinished).toHaveBeenCalledWith();
        expect(context.entryPoint()).toBe('main.tex');
        expect(context.ide.activeTextFile()).toBe('main.tex');
        expect(rpi.compileProjectPdfRequest).not.toHaveBeenCalled();
    });

    test.each(['uploadFileRequest', 'setProjectEntryPointRequest'] as const)(
        'a failed %s removes the project and shows the error',
        async (step) => {
            const context = creation();
            context.rpi[step] = jest.fn(async () => answer(500, {})) as never;

            await context.projectsPageService.onProjectCreate(
                request,
                context.onFinished
            );

            expect(context.rpi.deleteProjectRequest).toHaveBeenCalledWith(
                'new'
            );
            expect(context.onFinished).toHaveBeenCalledWith(
                context.repository.dictionary.new_project.error.failed
            );
            // открытый до этого проект остаётся на месте
            expect(context.projects.project()?.projectId).not.toBe('new');
        }
    );

    test.each(['pdflatex', 'xelatex'] as const)(
        'the %s document has a line of text, or the first build has no pages',
        (compiler) => {
            for (const language of ['ru', 'en', 'zh'] as const) {
                const text = newLatexDocument(compiler, language);
                const body = /\\begin\{document\}([\s\S]*)\\end\{document\}/
                    .exec(text)?.[1]
                    .trim();
                expect(body).toBeTruthy();
                expect(text.includes('inputenc')).toBe(compiler === 'pdflatex');
                expect(text.includes('fontspec')).toBe(compiler === 'xelatex');
            }
            expect(newLatexDocument(compiler, 'ru')).toContain('russian');
        }
    );
});

describe('import of an archive', () => {
    const importWith = async (entryPoint: string | null) => {
        const context = openedProject({ files: [] });
        context.server.project = projectWith(entryPoint, {
            projectId: 'imported',
            title: 'Архив',
        });
        context.server.files = entryPoint ? [entryPoint] : [];
        context.rpi.importProjectRequest = jest.fn(async () =>
            answer(201, context.server.project)
        );
        await context.projectsPageService.onProjectCreate(
            {
                ...request,
                latexFile: false,
                projectName: 'Архив',
                archive: new File(['zip'], 'a.zip'),
                agentMode: true,
            },
            jest.fn()
        );
        await flush();
        return context;
    };

    test('names the main file chosen by the server, «Change» opens the settings', async () => {
        const context = await importWith('thesis.tex');
        const { repository } = context;
        expect(context.ide.activeTextFile()).toBe('thesis.tex');
        expect(context.toasts()).toContain(
            context.texts.built_from.replace('{file}', 'thesis.tex')
        );
        expect(repository.location()).toBe('/project/imported/agent');

        context.notice()?.onClick();

        expect(repository.location()).toBe('/project/imported');
        expect(repository.settingsViewModelRepository.mobileView()).toBe(
            'editor'
        );
        expect(repository.projectSettingsRequests()).toBe(1);
    });

    test.each([['main.tex'], [null]])(
        'says nothing when it is %s',
        async (entryPoint) => {
            const context = await importWith(entryPoint);
            expect(context.notice()).toBeUndefined();
        }
    );

    test('another entry point takes the message away: it would be untrue', async () => {
        const context = await importWith('thesis.tex');
        expect(context.notice()).toBeDefined();
        await context.projectPageService.onEntryPointSelected(null, 'settings');
        expect(context.notice()).toBeUndefined();
    });

    test('the second import has its own message', async () => {
        const context = await importWith('thesis.tex');
        context.server.project = projectWith('paper.tex', {
            projectId: 'second',
            title: 'Архив',
        });
        context.server.files = ['paper.tex'];
        await context.projectsPageService.onProjectCreate(
            {
                ...request,
                latexFile: false,
                projectName: 'Архив',
                archive: new File(['zip'], 'b.zip'),
                agentMode: false,
            },
            jest.fn()
        );
        expect(context.toasts()).toContain(
            context.texts.built_from.replace('{file}', 'paper.tex')
        );
        context.notice()?.onClick();
        expect(context.repository.projectSettingsRequests()).toBe(1);
    });
});

describe('errors of the build from the main file', () => {
    const latexError = (payload: object) => ({
        code: CompileError.LATEX_ERROR,
        payload: { line: 3, position: 0, segmentId: 1, ...payload },
    });

    test('a LaTeX error without a file belongs to the main file', () => {
        const other = latexError({ latexFile: 'chapter.tex' });
        const calculation = {
            code: CompileError.NO_SUCH_VARIABLE,
            payload: { line: 1, position: 0, segmentId: 1 },
        };
        const errors = [latexError({}), other, calculation];

        expect(inMainFile(errors, 'thesis.tex')).toEqual([
            latexError({ segmentId: null, latexFile: 'thesis.tex' }),
            other,
            calculation,
        ]);
        expect(inMainFile(errors, null)).toBe(errors);
    });

    test('701 names the missing file', () => {
        expect(
            describeCompileError(
                {
                    code: CompileError.MAIN_FILE_NOT_FOUND,
                    payload: {
                        line: NaN,
                        position: NaN,
                        segmentId: null,
                        description: 'thesis.tex',
                    },
                },
                ru
            )
        ).toBe(
            'Главный файл thesis.tex не найден. Выберите другую точку входа в настройках проекта'
        );
    });
});
