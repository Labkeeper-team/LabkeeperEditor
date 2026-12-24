import { withKeptExtension } from '../../../viewModel/utils/fileName.ts';
import { answer, openedProject } from './entryPointHelpers.ts';

/**
 * GH-376: расширение при переименовании; GH-423: чем кончилась загрузка;
 * GH-422: картинка, вставленная, пока проект занят
 */

describe('renaming a file', () => {
    test.each([
        ['diagram.png', 'schema', 'schema.png'],
        ['diagram.png', 'schema.jpg', 'schema.jpg'],
        ['thesis.tex', 'diploma', 'diploma.tex'],
        ['Makefile', 'Build', 'Build'],
        ['notes.txt', '.latexmkrc', '.latexmkrc'],
        ['archive.tar.gz', 'backup', 'backup.gz'],
    ])('%s renamed to %s becomes %s', (from, typed, expected) => {
        expect(withKeptExtension(from, typed)).toBe(expected);
    });

    test('the service sends the name with the extension', async () => {
        const context = openedProject({ files: ['img/diagram.png'] });
        context.rpi.renameFileRequest = jest.fn(async () => answer(200, {}));
        await context.fileManagerService.onFileNameChanged(
            'img/diagram.png',
            'img/schema'
        );
        expect(context.rpi.renameFileRequest).toHaveBeenCalledWith(
            'img/diagram.png',
            'img/schema.png',
            expect.anything()
        );
    });
});

describe('400 on upload has two reasons', () => {
    test.each([
        ['Invalid file name.', 'bad_name'],
        ['The multipart body is empty or broken.', 'upload_failed'],
    ] as const)('%s', async (message, text) => {
        const context = openedProject();
        context.rpi.uploadFileRequest = jest.fn(async () =>
            answer(400, { message })
        ) as never;
        await context.fileManagerService.onUploadFiles([
            new File(['a'], 'a.txt', { type: 'text/plain' }),
        ]);
        expect(context.toasts()).toEqual([
            context.repository.dictionary.filemanager.errors[text],
        ]);
    });
});

describe('an image pasted while the project is busy', () => {
    const paste = (context: ReturnType<typeof openedProject>) => {
        const image = new File(['png'], 'plot.png', { type: 'image/png' });
        return context.programEditorService.onAddedFilesToSegmentEditor(
            [
                { kind: 'file', type: image.type, getAsFile: () => image },
            ] as unknown as DataTransferItemList,
            0,
            'Введение'.length
        );
    };
    const segmentText = (context: ReturnType<typeof openedProject>) =>
        context.programService.getCurrentProgram().segments[0].text;

    // чтение файла в jsdom идёт по настоящим часам, а паузы повторов по подменённым
    const realTimeout = global.setTimeout;
    beforeEach(() => jest.useFakeTimers());
    const uploaded = async (context: ReturnType<typeof openedProject>) => {
        const upload = context.rpi.uploadFileRequest as jest.Mock;
        while (upload.mock.calls.length === 0) {
            await jest.advanceTimersByTimeAsync(0);
            await new Promise((resolve) => realTimeout(resolve, 1));
        }
    };
    afterEach(() => jest.useRealTimers());

    test('appears when the project is free, after the text typed meanwhile', async () => {
        const context = openedProject();
        context.rpi.uploadFileRequest = jest
            .fn()
            .mockResolvedValueOnce(answer(423, {}))
            .mockResolvedValueOnce(answer(423, {}))
            .mockResolvedValue(answer(201, 'https://files/plot.png'));
        await paste(context);
        await uploaded(context);
        await jest.advanceTimersByTimeAsync(500);
        await context.programEditorService.onSegmentTextEdited(
            0,
            'Новое Введение'
        );
        await jest.advanceTimersByTimeAsync(30_000);

        expect(context.rpi.uploadFileRequest).toHaveBeenCalledTimes(3);
        expect(segmentText(context)).toMatch(
            /^Новое Введение[\s\S]*\\includegraphics/
        );
        expect(context.toasts()).toEqual([]);
    });

    test('a project that stays busy is named', async () => {
        const context = openedProject();
        context.rpi.uploadFileRequest = jest.fn(async () =>
            answer(423, {})
        ) as never;
        await paste(context);
        await uploaded(context);
        await jest.advanceTimersByTimeAsync(60_000);

        expect(segmentText(context)).toBe('Введение');
        expect(context.toasts()).toEqual([
            context.repository.dictionary.projects.errors.project_busy,
        ]);
        expect(context.ide.getFilesRequestState()).toBe('ok');
    });
});
