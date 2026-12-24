import {
    mockContext,
    mockListFilesRequestWithDefaultFile,
    PROJECT_ID,
} from '../common.ts';
import { Events } from '../../../model/service/ObserverService.ts';
import { Program } from '../../../model/domain.ts';

/**
 * GH-338: гость в публичном проекте без файлов жмёт «Редактировать копию»:
 * программа проекта открывается у него для правки, окна входа нет. Проект с
 * файлами по-прежнему просит войти, а вошедший клонирует как раньше
 */

const PUBLIC_PROGRAM: Program = {
    segments: [
        {
            type: 'latex',
            text: '\\section{Введение}',
            parameters: { visible: true },
        },
        { type: 'md', text: 'Текст шаблона', parameters: { visible: false } },
    ],
    parameters: {
        roundStrategy: 'twoMeaningDigits',
        latexCompiler: 'xelatex',
    },
};

function onPublicProject({
    authenticated = false,
    hasFiles,
}: {
    authenticated?: boolean;
    hasFiles?: boolean;
}) {
    const ctx = mockContext();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    ctx.repository.userViewModelRepository.setUserInfo({
        isAuthenticated: authenticated,
        email: authenticated ? 'a@gmail.com' : '',
        id: authenticated ? 7 : 0,
        privacyPolicyAccepted: true,
        crossBorderDataTransferPolicyAccepted: true,
        tokenBalance: 0,
    });
    ctx.repository.projectViewModelRepository.setProject({
        projectId: 'template',
        userId: 1,
        title: 'Индивидуальный проект',
        lastModified: '2026-12-09T12:00:00Z',
        isPublic: true,
        projectType: 'latex',
        program: PUBLIC_PROGRAM,
        ...(hasFiles !== undefined ? { hasFiles } : {}),
    });
    ctx.repository.projectViewModelRepository.setReadOnly(true);
    ctx.repository.projectViewModelRepository.setPdfUri(
        'https://files.test/template.pdf'
    );
    ctx.programService.setNewProgram(structuredClone(PUBLIC_PROGRAM));
    ctx.repository.setLocation('/project/template');
    ctx.repository.persistenceViewModelRepository.setGuestAgentHunks([
        {
            id: 'h1',
            type: 'addLinesToSegment',
            segmentId: 1,
            startLine: 1,
            endLine: 1,
        },
    ]);
    ctx.rpi.cloneProjectRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {
            projectId: PROJECT_ID,
            userId: 7,
            title: 'Копия',
            lastModified: '2026-12-09T12:00:00Z',
            isPublic: false,
            projectType: 'latex',
            program: PUBLIC_PROGRAM,
        },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    ctx.rpi.getAllProjectsRequest = jest
        .fn()
        .mockResolvedValue({ code: 200, body: { projects: [] }, isOk: true });
    return { ...ctx, onEvent };
}

test('гость в проекте без файлов правит копию у себя, без окна входа', async () => {
    const { projectPageService, repository, rpi, onEvent } = onPublicProject({
        hasFiles: false,
    });

    await projectPageService.onCloneProject();

    expect(repository.authViewModelRepository.currentView()).not.toBe('login');
    expect(rpi.cloneProjectRequest).not.toHaveBeenCalled();
    expect(repository.location()).toBe('/project/default');
    const projects = repository.projectViewModelRepository;
    expect(projects.projectIsReadonly()).toBe(false);
    expect(projects.project()).toBeUndefined();
    expect(projects.mode()).toBe('latex');
    expect(projects.currentProgram()).toEqual(PUBLIC_PROGRAM);
    // программа стала программой гостя и переживёт перезагрузку
    expect(repository.persistenceViewModelRepository.lastProgram()).toEqual(
        PUBLIC_PROGRAM
    );
    // правки агента прежней программы гостя к копии не относятся
    expect(repository.persistenceViewModelRepository.guestAgentHunks()).toEqual(
        []
    );
    // PDF уже собран из этой программы
    expect(projects.pdfUri()).toBe('https://files.test/template.pdf');
    expect(onEvent).toHaveBeenCalledWith(
        Events.EVENT_PROJECT_GUEST_COPIED,
        expect.objectContaining({ source_project_id: 'template' })
    );
});

test('копия правится: текст сегмента меняется и сохраняется у гостя', async () => {
    const { projectPageService, programEditorService, repository } =
        onPublicProject({ hasFiles: false });
    await projectPageService.onCloneProject();

    await programEditorService.onSegmentTextEdited(0, '\\section{Мой текст}');
    // программа гостя пишется в хранилище, когда фокус уходит из сегмента
    await programEditorService.onBlurSegment(0);

    expect(
        repository.persistenceViewModelRepository.lastProgram()?.segments[0]
            .text
    ).toBe('\\section{Мой текст}');
});

test('гость в проекте с файлами клонирует только после входа', async () => {
    const { projectPageService, repository, rpi } = onPublicProject({
        hasFiles: true,
    });

    await projectPageService.onCloneProject();

    expect(repository.authViewModelRepository.currentView()).toBe('login');
    expect(rpi.cloneProjectRequest).not.toHaveBeenCalled();
    expect(repository.location()).toBe('/project/template');
    expect(repository.projectViewModelRepository.projectIsReadonly()).toBe(
        true
    );
});

test('вошедший клонирует проект без файлов как раньше', async () => {
    const { projectPageService, repository, rpi } = onPublicProject({
        authenticated: true,
        hasFiles: false,
    });
    mockListFilesRequestWithDefaultFile(rpi);

    await projectPageService.onCloneProject();

    expect(rpi.cloneProjectRequest).toHaveBeenCalledWith('template');
    expect(repository.location()).toBe(`/project/${PROJECT_ID}`);
});
