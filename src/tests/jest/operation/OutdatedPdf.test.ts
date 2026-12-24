import { answer, deferred, flush, openedProject } from './entryPointHelpers.ts';

/**
 * GH-421: PDF на экране собран не из того документа, что в редакторе. GH-399:
 * данных прошлой сборки на сервере уже нет, а PDF ещё открыт
 */

const outdated = ({ ide }: ReturnType<typeof openedProject>) =>
    ide.documentRevision() !== ide.builtDocumentRevision();

const build = (context: ReturnType<typeof openedProject>) =>
    context.projectPageService.onRunButtonClicked();

describe('the PDF is behind the document', () => {
    test('after an edit of a segment, not right after a build', async () => {
        const context = openedProject();
        await build(context);
        expect(outdated(context)).toBe(false);

        await context.programEditorService.onSegmentTextEdited(0, 'правка');
        expect(outdated(context)).toBe(true);

        await build(context);
        expect(outdated(context)).toBe(false);
    });

    test('after an edit of a file and another entry point', async () => {
        const context = openedProject({ entryPoint: 'thesis.tex' });
        await context.textFileEditorService.openMainScreen();
        await build(context);
        context.textFileEditorService.onTextFileContentChanged('правка');
        expect(outdated(context)).toBe(true);

        await build(context);
        expect(outdated(context)).toBe(false);
        await context.projectPageService.onEntryPointSelected(null, 'settings');
        expect(outdated(context)).toBe(true);
    });

    test('what was typed during the build is not in this PDF', async () => {
        const context = openedProject();
        const compiled = deferred<ReturnType<typeof answer>>();
        context.rpi.compileProjectPdfRequest = jest.fn(
            () => compiled.promise
        ) as never;
        const building = build(context);
        await flush();
        await context.programEditorService.onSegmentTextEdited(0, 'позже');
        compiled.resolve(answer(200, { pdfUri: 'https://files/new.pdf' }));
        await building;
        expect(outdated(context)).toBe(true);
    });

    test('a failed build without a PDF leaves it outdated', async () => {
        const context = openedProject();
        await context.programEditorService.onSegmentTextEdited(0, 'правка');
        context.rpi.compileProjectPdfRequest = jest.fn(async () =>
            answer(203, { errors: [] })
        ) as never;
        await build(context);
        expect(outdated(context)).toBe(true);
    });

    // GH-416: подсказки сверяют ошибки с кодом, и код должен быть тем же
    test('errors belong to the text that was built, not to the one typed meanwhile', async () => {
        const context = openedProject();
        const checked = jest.spyOn(context.ide, 'markDocumentChecked');
        const compiled = deferred<ReturnType<typeof answer>>();
        context.rpi.compileProjectPdfRequest = jest.fn(
            () => compiled.promise
        ) as never;
        const built = context.ide.documentRevision();
        const building = build(context);
        await flush();
        await context.programEditorService.onSegmentTextEdited(0, 'позже');
        compiled.resolve(answer(203, { errors: [] }));
        await building;
        expect(checked).toHaveBeenLastCalledWith(built);
        expect(context.ide.documentRevision()).not.toBe(built);
    });

    test('a clean build and leaving the project are taken into account too', async () => {
        const context = openedProject();
        const checked = jest.spyOn(context.ide, 'markDocumentChecked');
        await build(context);
        expect(checked).toHaveBeenLastCalledWith(
            context.ide.documentRevision()
        );
        await context.textFileEditorService.leaveProject();
        expect(checked).toHaveBeenLastCalledWith(null);
    });

    // случай из задачи: сборки кончились, а агент внёс ещё одну правку
    test('after the agent changed the document and did not build it', async () => {
        const context = openedProject();
        const { agentChatService, agentSocketState, repository } = context;
        context.rpi.getAgentHistoryRequest = jest.fn(async () =>
            answer(200, { history: [] })
        );
        repository.chatViewModelRepository.setInput('исправь');
        await agentChatService.onPromptSubmit();
        const { handlers } = agentSocketState;

        const send = async (event: object) => {
            handlers?.onEvent(event as never);
            await flush();
        };
        await send({ kind: 'toolCall', toolName: 'read_segment' });
        expect(outdated(context)).toBe(false);
        await send({ kind: 'toolCall', toolName: 'add_lines_to_segment' });
        expect(outdated(context)).toBe(true);
        await send({
            kind: 'compilationFinished',
            pdfUri: 'https://files/agent.pdf',
        });
        expect(outdated(context)).toBe(false);
        await send({ kind: 'toolCall', toolName: 'add_lines_to_file' });
        expect(outdated(context)).toBe(true);
    });

    test('the PDF of another project is not outdated by the edits of the previous one', async () => {
        const context = openedProject();
        await context.programEditorService.onSegmentTextEdited(0, 'правка');
        await context.textFileEditorService.leaveProject();
        expect(outdated(context)).toBe(false);
    });
});

describe('410: the build data is gone', () => {
    test('with the PDF open the message builds the project again', async () => {
        const context = openedProject();
        const { repository, projects, rpi, ide } = context;
        projects.setPdfUri('https://files/old.pdf');
        ide.setPdfClickPosition({ page: 1, x: 1, y: 1 });
        rpi.navigationPdfToDocRequest = jest.fn(async () =>
            answer(410, {})
        ) as never;

        await context.programEditorService.onSyncPdfToEditor();

        expect(context.toasts()).toEqual([
            repository.dictionary.synctex.errors.rebuild_to_editor,
        ]);
        const action = repository.toastAction('rebuild-for-synctex');
        expect(action?.label).toBe(repository.dictionary.run);
        action?.onClick();
        await flush();
        expect(rpi.compileProjectPdfRequest).toHaveBeenCalledTimes(1);
    });

    test('without a PDF the message is the same as before', async () => {
        const context = openedProject();
        context.ide.setPdfClickPosition({ page: 1, x: 1, y: 1 });
        context.rpi.navigationPdfToDocRequest = jest.fn(async () =>
            answer(410, {})
        ) as never;
        await context.programEditorService.onSyncPdfToEditor();
        expect(context.toasts()).toEqual([
            context.repository.dictionary.synctex.errors.missing,
        ]);
    });
});
