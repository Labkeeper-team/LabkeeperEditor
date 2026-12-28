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
            'The file plot.png is not inserted: the project is busy with a build or another operation. Paste it again in a minute',
        ]);
        expect(context.ide.getFilesRequestState()).toBe('ok');
    });

    // GH-427: список файлов цел, а на его месте стояла «Внутренняя ошибка»
    test('a failed upload does not break the list of files', async () => {
        const context = openedProject();
        context.rpi.uploadFileRequest = jest.fn(async () =>
            answer(500, {})
        ) as never;
        await paste(context);
        await uploaded(context);
        await jest.advanceTimersByTimeAsync(0);

        expect(context.ide.getFilesRequestState()).toBe('ok');
        expect(context.toasts()).toEqual([
            context.repository.dictionary.filemanager.errors.upload_failed,
        ]);
    });
});

describe('GH-427: the file manager while the project is busy', () => {
    const busy = (times: number) => {
        const upload = jest.fn(async () =>
            upload.mock.calls.length > times ? answer(201, '') : answer(423, {})
        );
        return upload;
    };
    const run = async (action: () => Promise<unknown>, upload: jest.Mock) => {
        const realTimeout = global.setTimeout;
        jest.useFakeTimers();
        try {
            const done = action();
            while (upload.mock.calls.length === 0) {
                await jest.advanceTimersByTimeAsync(0);
                await new Promise((resolve) => realTimeout(resolve, 1));
            }
            await jest.advanceTimersByTimeAsync(60_000);
            await done;
        } finally {
            jest.useRealTimers();
        }
    };

    test('an upload waits for the project', async () => {
        const context = openedProject();
        const upload = busy(2);
        context.rpi.uploadFileRequest = upload as never;
        await run(
            () =>
                context.fileManagerService.onUploadFiles([
                    new File(['a'], 'a.txt', { type: 'text/plain' }),
                ]),
            upload
        );
        expect(upload).toHaveBeenCalledTimes(3);
        expect(context.toasts()).toEqual([]);
    });

    test.each([
        [
            'a.txt',
            (context: ReturnType<typeof openedProject>) =>
                context.fileManagerService.onUploadFiles([
                    new File(['a'], 'a.txt', { type: 'text/plain' }),
                ]),
        ],
        [
            'new.txt',
            (context: ReturnType<typeof openedProject>) =>
                context.fileManagerService.onCreateFile(),
        ],
    ])('%s: the reason is named', async (name, action) => {
        const context = openedProject();
        const upload = busy(Infinity);
        context.rpi.uploadFileRequest = upload as never;
        await run(() => action(context), upload);
        expect(context.toasts()).toEqual([
            `The file ${name} is not uploaded: the project is busy with a build or another operation. Try again in a minute`,
        ]);
        expect(context.ide.getFilesRequestState()).toBe('ok');
    });
});
