import { FILE_NOT_SAVED_TOAST_ID } from '../../../viewModel/operation/TextFileEditorService.ts';
import { NOT_SAVED_BEFORE_BUILD_TOAST_ID } from '../../../viewModel/operation/ProjectPageService.ts';
import { answer, deferred, openedProject } from './entryPointHelpers.ts';

/**
 * GH-401: сборка и экспорт берут проект с сервера. Если набранное туда не
 * попало, раньше молча собирался старый текст. GH-423: автосохранение повторяет
 * само и говорит, если не вышло
 */

const sentTexts = (upload: unknown): Promise<string[]> =>
    Promise.all(
        (upload as jest.Mock).mock.calls.map(
            ([form]) =>
                new Promise<string>((resolve) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(String(reader.result));
                    reader.readAsText((form as FormData).get('file') as Blob);
                })
        )
    );

const brokenBody = 'The multipart body is empty or broken.';

async function withOpenFile(typed: string | null = 'новый текст') {
    const context = openedProject({ entryPoint: 'thesis.tex' });
    await context.textFileEditorService.openMainScreen();
    if (typed !== null) {
        context.textFileEditorService.onTextFileContentChanged(typed);
    }
    return context;
}

/** Действие вместе со всеми паузами повторов */
async function run<T>(action: () => Promise<T>): Promise<T> {
    const running = action();
    await jest.advanceTimersByTimeAsync(20_000);
    return running;
}

beforeEach(() => {
    jest.useFakeTimers();
});

afterEach(() => {
    jest.useRealTimers();
});

describe('build and export', () => {
    test('run after the file and the segments are saved', async () => {
        const context = await withOpenFile();
        await context.programEditorService.onSegmentTextEdited(0, 'сегмент');

        await run(() => context.projectPageService.onRunButtonClicked());

        expect(context.rpi.uploadFileRequest).toHaveBeenCalledTimes(1);
        expect(context.rpi.saveProgramRequest).toHaveBeenCalledTimes(1);
        expect(context.rpi.compileProjectPdfRequest).toHaveBeenCalledTimes(1);
        expect(context.toasts()).toEqual([]);
    });

    test('do not start when the file was refused, «Try again» builds', async () => {
        const context = await withOpenFile();
        const { repository, rpi, projectPageService } = context;
        const accepted = rpi.uploadFileRequest;
        rpi.uploadFileRequest = jest.fn(async () => answer(500, {})) as never;

        await run(() => projectPageService.onRunButtonClicked());

        expect(rpi.compileProjectPdfRequest).not.toHaveBeenCalled();
        expect(context.toasts()).toEqual([context.texts.not_saved]);
        // набранное осталось на экране
        expect(context.ide.textFileContent()).toBe('новый текст');

        rpi.uploadFileRequest = accepted;
        const action = repository.toastAction(NOT_SAVED_BEFORE_BUILD_TOAST_ID);
        expect(action?.label).toBe(context.texts.try_again);
        await run(async () => action?.onClick());
        expect(rpi.compileProjectPdfRequest).toHaveBeenCalledTimes(1);
    });

    test('do not start when the segments were refused', async () => {
        const context = await withOpenFile(null);
        await context.programEditorService.onSegmentTextEdited(0, 'сегмент');
        context.rpi.saveProgramRequest = jest.fn(async () => answer(500, {}));

        await run(() => context.projectPageService.onRunButtonClicked());

        expect(context.rpi.compileProjectPdfRequest).not.toHaveBeenCalled();
        expect(context.toasts()).toEqual([context.texts.not_saved]);
    });

    test('export does not take the old text either', async () => {
        const context = await withOpenFile();
        context.rpi.uploadFileRequest = jest.fn(async () =>
            answer(500, {})
        ) as never;
        context.rpi.exportProjectTexRequest = jest.fn();

        await run(() => context.projectPageService.onExportProject('tex'));

        expect(context.rpi.exportProjectTexRequest).not.toHaveBeenCalled();
        expect(context.toasts()).toEqual([context.texts.not_saved]);
        expect(
            context.repository.settingsViewModelRepository.exportingProject()
        ).toBeNull();
    });

    test('409 on export says that the name main.tex is taken', async () => {
        const context = openedProject();
        context.rpi.exportProjectTexRequest = jest.fn(async () =>
            answer(409, '')
        ) as never;
        await run(() => context.projectPageService.onExportProject('tex'));
        expect(context.toasts()).toEqual([context.texts.export_conflict]);
    });

    test('text typed during the save does not stop the build and is not lost', async () => {
        const context = await withOpenFile('первый');
        const saving = deferred<ReturnType<typeof answer>>();
        context.rpi.uploadFileRequest = jest
            .fn()
            .mockReturnValueOnce(saving.promise)
            .mockResolvedValue(answer(201, {}));

        const building = context.projectPageService.onRunButtonClicked();
        await jest.advanceTimersByTimeAsync(0);
        context.textFileEditorService.onTextFileContentChanged('второй');
        saving.resolve(answer(201, {}));
        await run(() => building);

        expect(context.rpi.compileProjectPdfRequest).toHaveBeenCalledTimes(1);
        expect(context.ide.textFileContent()).toBe('второй');
        const sent = context.rpi.uploadFileRequest;
        jest.useRealTimers();
        expect(await sentTexts(sent)).toEqual(['первый', 'второй']);
    });

    // GH-393
    test('a main file is built without a single segment', async () => {
        const context = openedProject({
            entryPoint: 'thesis.tex',
            project: {
                program: {
                    segments: [],
                    parameters: { roundStrategy: 'noRound' },
                },
            },
        });
        const onEvent = jest.spyOn(context.observerService, 'onEvent');

        await run(() => context.projectPageService.onRunButtonClicked());

        expect(context.rpi.compileProjectPdfRequest).toHaveBeenCalledTimes(1);
        const flags = onEvent.mock.calls
            .filter(([event]) =>
                ['start_run', 'compile_succeeded'].includes(event)
            )
            .map(([, properties]) => properties?.main_file);
        expect(flags).toEqual([true, true]);
    });
});

describe('autosave of an open file', () => {
    test('423 is waited out like for the program', async () => {
        const context = await withOpenFile();
        context.rpi.uploadFileRequest = jest
            .fn()
            .mockResolvedValueOnce(answer(423, {}))
            .mockResolvedValue(answer(201, {}));

        await jest.advanceTimersByTimeAsync(20_000);

        expect(context.rpi.uploadFileRequest).toHaveBeenCalledTimes(2);
        expect(context.ide.saveTextFileRequestState()).toBe('ok');
        expect(context.toasts()).toEqual([]);
    });

    test.each([
        ['500', answer(500, {})],
        ['обрыв связи', { ...answer(0, {}), isNetworkError: true }],
        ['оборванное тело', answer(400, { message: brokenBody })],
        ['оборванное тело строкой', answer(400, brokenBody)],
    ])('%s then 201: saved without a message', async (_name, failure) => {
        const context = await withOpenFile();
        context.rpi.uploadFileRequest = jest
            .fn()
            .mockResolvedValueOnce(failure)
            .mockResolvedValue(answer(201, {}));

        await jest.advanceTimersByTimeAsync(20_000);

        expect(context.rpi.uploadFileRequest).toHaveBeenCalledTimes(2);
        expect(context.ide.saveTextFileRequestState()).toBe('ok');
        expect(context.ide.savedTextFileRevision()).toBe(
            context.ide.textFileChangeRevision()
        );
        expect(context.toasts()).not.toContain(
            context.repository.dictionary.filemanager.errors.file_not_saved
        );
    });

    test('all attempts failed: there is a message, the file stays unsaved', async () => {
        const context = await withOpenFile();
        context.rpi.uploadFileRequest = jest.fn(async () =>
            answer(500, {})
        ) as never;

        await jest.advanceTimersByTimeAsync(20_000);

        expect(context.rpi.uploadFileRequest).toHaveBeenCalledTimes(3);
        expect(context.toasts()).toEqual([
            context.repository.dictionary.filemanager.errors.file_not_saved,
        ]);
        expect(context.ide.saveTextFileRequestState()).toBe('error');
        expect(context.ide.savedTextFileRevision()).not.toBe(
            context.ide.textFileChangeRevision()
        );
        expect(FILE_NOT_SAVED_TOAST_ID).toBeTruthy();
    });

    test('a bad name is not repeated', async () => {
        const context = await withOpenFile();
        context.rpi.uploadFileRequest = jest.fn(async () =>
            answer(400, { message: 'Invalid file name.' })
        ) as never;
        await jest.advanceTimersByTimeAsync(20_000);
        expect(context.rpi.uploadFileRequest).toHaveBeenCalledTimes(1);
    });

    test('the newest text is sent when it changed between the attempts', async () => {
        const context = await withOpenFile('первый');
        const upload = jest
            .fn()
            .mockResolvedValueOnce(answer(500, {}))
            .mockResolvedValue(answer(201, {}));
        context.rpi.uploadFileRequest = upload;
        // автосохранение ушло и упало, идёт пауза перед повтором
        await jest.advanceTimersByTimeAsync(1500);
        context.textFileEditorService.onTextFileContentChanged('второй');
        await jest.advanceTimersByTimeAsync(20_000);

        expect(context.ide.savedTextFileRevision()).toBe(
            context.ide.textFileChangeRevision()
        );
        jest.useRealTimers();
        expect(await sentTexts(upload)).toEqual(['первый', 'второй']);
    });
});
