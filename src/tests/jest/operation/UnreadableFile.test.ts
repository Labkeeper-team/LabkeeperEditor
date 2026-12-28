import { Events } from '../../../model/service/ObserverService.ts';
import { answer, openedProject } from './entryPointHelpers.ts';
import { toast } from 'react-toastify';

jest.mock('react-toastify', () => ({ toast: jest.fn() }));

/**
 * GH-429: файл удалили, переименовали или закрыли на чтение после выбора.
 * Запрос с ним обрывался до отправки, и человек проверял исправный интернет
 */

const unreadable = () =>
    jest
        .spyOn(FileReader.prototype, 'readAsArrayBuffer')
        .mockImplementation(function (this: FileReader) {
            setTimeout(() => this.onerror?.({} as never));
        });

const archive = (content: string) =>
    new File([content], 'Лаба.zip', { type: 'application/zip' });

const createFrom = async (file: File) => {
    const context = openedProject();
    context.rpi.importProjectRequest = jest.fn(async () =>
        answer(500, {})
    ) as never;
    const event = jest.spyOn(context.observerService, 'onEvent');
    const onFinished = jest.fn();
    await context.projectsPageService.onProjectCreate(
        {
            projectName: 'Лаба',
            projectType: 'latex',
            archive: file,
            agentMode: false,
        },
        onFinished
    );
    return { context, onFinished, event };
};

afterEach(() => jest.restoreAllMocks());

test('a file is not sent, the text is about the file', async () => {
    unreadable();
    const context = openedProject();
    const event = jest.spyOn(context.observerService, 'onEvent');

    const uploaded = await context.fileManagerService.onUploadFiles([
        new File(['a'], 'a.txt', { type: 'text/plain' }),
    ]);

    expect(uploaded).toEqual([]);
    expect(context.rpi.uploadFileRequest).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
        context.repository.dictionary.filemanager.errors.unreadable,
        { type: 'error' }
    );
    expect(event).toHaveBeenCalledWith(
        Events.EVENT_FILE_UPLOAD_REJECTED,
        expect.objectContaining({ reason: 'unreadable', extension: 'txt' })
    );
});

test.each([
    ['unreadable', 'PK'],
    ['empty', ''],
])('an %s archive is not sent', async (kind, content) => {
    if (kind === 'unreadable') {
        unreadable();
    }
    const { context, onFinished, event } = await createFrom(archive(content));

    expect(context.rpi.importProjectRequest).not.toHaveBeenCalled();
    expect(onFinished).toHaveBeenCalledWith(
        context.repository.dictionary.filemanager.errors.unreadable
    );
    expect(event).toHaveBeenCalledWith(
        Events.EVENT_PROJECT_CREATE_FAILED,
        expect.objectContaining({
            reason: 'archive_unreadable',
            archive_size: content.length,
        })
    );
});

test('a readable archive goes to the server', async () => {
    const { context } = await createFrom(archive('PK'));
    expect(context.rpi.importProjectRequest).toHaveBeenCalledTimes(1);
});
