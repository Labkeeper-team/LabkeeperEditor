import {
    ListProjectsResponse,
    mockRpi,
    RequestResult,
    RichProject,
    Rpi,
} from '../../model/rpi';

global.structuredClone = (val) => {
    if (val === undefined) {
        return undefined;
    }
    return JSON.parse(JSON.stringify(val));
};

import { mockViewModelState } from '../../viewModel/repository';
import { headerHelpItems } from '../../model/help';
import {
    CompileError,
    CompileSuccessResult,
    ComputationalOutputSegment,
    LabkeeperFile,
    Program,
    Project,
    Statement,
    TextOutputSegment,
    UserInfo,
} from '../../model/domain.ts';
import { setupContext } from '../../viewModel/context.ts';
import { FakeVoiceRecorder, mockAgentSocket } from './common.ts';
import {
    mockObserver,
    ObserverService,
} from '../../model/service/ObserverService.ts';
import {
    mockListFilesRequestWithDefaultFile,
    mockListHunksRequestWithHunks,
} from './common.ts';

const defaultParams = {
    visible: true,
};

const mockContext = () => {
    const mvs = mockViewModelState();
    const rpi: Rpi = mockRpi();
    const observerService: ObserverService = mockObserver();

    return setupContext(
        rpi,
        mvs,
        observerService,
        mockAgentSocket().socket,
        new FakeVoiceRecorder()
    );
};

// Создает дефолтный пустой проект
function createDefaultProject(projectId: string, title: string): RichProject {
    return {
        projectId: projectId,
        userId: 1,
        title: title,
        lastProgramResult: undefined,
        lastModified: new Date().toISOString(),
        isPublic: false,
        program: {
            segments: [],
            parameters: {
                roundStrategy: 'noRound',
            },
        },
        projectType: 'latex',
    };
}

// Создает дефолтную информацию о юзере
function createDefaultUserInfo(
    isAuthenticated: boolean,
    tokenBalance = 0
): RequestResult<UserInfo> {
    return {
        code: 200,
        body: {
            isAuthenticated: isAuthenticated,
            email: 'a@gmail.com',
            id: 1,
            privacyPolicyAccepted: isAuthenticated,
            crossBorderDataTransferPolicyAccepted: true,
            tokenBalance,
        },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    };
}

test('startup-loads-billing-pricing-test', async () => {
    const { repository, rpi, startupService } = mockContext();
    const pricing = {
        servicePrices: {
            latexCompilationTokenCostPerSecond: 0,
            markdownCompilationTokenCostPerSecond: 0,
            gptTextPromptTokenCost: 1,
        },
        tokenPrices: [{ tokensToPurchase: 1, costRubles: 1 }],
        userRegularRefill: {
            refillTokensAmount: 1000,
            refillPeriodSeconds: 86400,
        },
        newUserInitialTokensCount: 1000,
    };
    rpi.getBillingPricingRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: pricing,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });
    rpi.getUserInfoRequest = jest
        .fn()
        .mockResolvedValue(createDefaultUserInfo(false));

    await startupService.onAppStartup();

    expect(rpi.getBillingPricingRequest).toHaveBeenCalledTimes(1);
    expect(repository.billingViewModelRepository.pricing()).toEqual(pricing);
    expect(repository.billingViewModelRepository.pricingRequestState()).toBe(
        'ok'
    );
});

test('compilation-refreshes-user-token-balance-test', async () => {
    const { repository, rpi, projectPageService } = mockContext();
    repository.userViewModelRepository.setUserInfo(
        createDefaultUserInfo(true, 10).body
    );
    repository.projectViewModelRepository.setProjectType('markdown');
    rpi.compilationRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: { segments: [] },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    } as RequestResult<CompileSuccessResult>);
    rpi.getUserInfoRequest = jest
        .fn()
        .mockResolvedValue(createDefaultUserInfo(true, 7));

    await projectPageService.onRunButtonClicked();

    expect(rpi.getUserInfoRequest).toHaveBeenCalledTimes(1);
    expect(repository.userViewModelRepository.tokenBalance()).toBe(7);
});

test('help-items-add-test', async () => {
    const { repository, programEditorService, projectPageService } =
        mockContext();

    projectPageService.onHelpItemCreated(headerHelpItems[0]);
    let program = repository.projectViewModelRepository.currentProgram();
    expect(program).toEqual({
        parameters: {
            roundStrategy: 'threeDigits',
        },
        segments: [
            {
                id: 1,
                parameters: defaultParams,
                text: `my_array = [1, 2, 3, 4]`,
                type: 'computational',
            },
        ],
    } as Program);

    projectPageService.onHelpItemCreated(headerHelpItems[0]);
    program = repository.projectViewModelRepository.currentProgram();
    expect(program).toEqual({
        parameters: {
            roundStrategy: 'threeDigits',
        },
        segments: [
            {
                id: 1,
                parameters: defaultParams,
                text: `my_array = [1, 2, 3, 4]`,
                type: 'computational',
            },
            {
                id: 2,
                parameters: defaultParams,
                text: `my_array = [1, 2, 3, 4]`,
                type: 'computational',
            },
        ],
    } as Program);

    await programEditorService.onFocusSegment(0);
    projectPageService.onHelpItemCreated(headerHelpItems[0]);

    program = repository.projectViewModelRepository.currentProgram();
    expect(program).toEqual({
        parameters: {
            roundStrategy: 'threeDigits',
        },
        segments: [
            {
                id: 1,
                parameters: defaultParams,
                text: `my_array = [1, 2, 3, 4]\n\nmy_array = [1, 2, 3, 4]`,
                type: 'computational',
            },
            {
                id: 2,
                parameters: defaultParams,
                text: `my_array = [1, 2, 3, 4]`,
                type: 'computational',
            },
        ],
    } as Program);
});

test('add-segment-between-active-index-test', async () => {
    const { repository, programEditorService } = mockContext();

    programEditorService.onAddSegmentClicked('md');
    programEditorService.onAddSegmentClicked('md');
    programEditorService.onAddSegmentClicked('md');
    programEditorService.onAddSegmentClicked('md');

    // GH-367: активен последний из четырёх, а не несуществующий пятый
    expect(repository.ideViewModelRepository.activeSegmentIndex()).toBe(3);

    await programEditorService.onSegmentAddedViaDivider('computational', 2);

    expect(repository.ideViewModelRepository.activeSegmentIndex()).toBe(3);
    expect(repository.ideViewModelRepository.previousActiveSegmentIndex()).toBe(
        3
    );

    await programEditorService.onSegmentTextEdited(3, 'text');

    await programEditorService.onBlurSegment(3);

    expect(
        repository.projectViewModelRepository
            .currentProgram()
            .segments.map((s) => s.text)
    ).toStrictEqual(['', '', '', 'text', '']);
});

test('login-and-logout-history-test', async () => {
    const {
        repository,
        rpi,
        startupService,
        authService,
        programEditorService,
    } = mockContext();

    rpi.getUserInfoRequest = jest
        .fn()
        .mockResolvedValue(createDefaultUserInfo(false));
    rpi.formLoginRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });

    await startupService.onAppStartup();
    await authService.onFormLoginClicked('a@gmail.com', 'a', 'biba');

    programEditorService.onAddSegmentClicked('md');
    await programEditorService.onSegmentTextEdited(0, 'aaa');

    rpi.logoutRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {},
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    });

    await authService.onLogoutButtonClicked();

    programEditorService.onAddSegmentClicked('md');

    const currentProgram =
        repository.projectViewModelRepository.currentProgram();
    expect(currentProgram.segments.map((s) => s.text)).toStrictEqual(['']);
});

test('remove-readonly-when-project-is-create-test', async () => {
    const {
        repository,
        rpi,
        startupService,
        projectPageService,
        projectsPageService,
    } = mockContext();
    const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';
    mockListFilesRequestWithDefaultFile(rpi);
    mockListHunksRequestWithHunks(rpi);

    rpi.getUserInfoRequest = jest
        .fn()
        .mockResolvedValue(createDefaultUserInfo(true));
    rpi.getDefaultProjectRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: createDefaultProject(uuid, 'Default Project'),
    } as RequestResult<RichProject>);
    rpi.getAllProjectsRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: {
            projects: [],
        },
    } as RequestResult<ListProjectsResponse>);
    rpi.createProjectRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: createDefaultProject(uuid, 'Default Project2'),
    } as RequestResult<Project>);
    rpi.setProjectTypeRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    } as RequestResult);

    await startupService.onAppStartup();

    await projectPageService.onBackButtonClicked();

    await projectsPageService.onProjectCreate(
        {
            projectName: 'biba',
            projectType: 'markdown',
            agentMode: false,
        },
        () => {}
    );

    expect(repository.projectViewModelRepository.projectIsReadonly()).toBe(
        false
    );
});

test('help-items-create-new-test', async () => {
    const {
        repository,
        rpi,
        startupService,
        projectPageService,
        programEditorService,
    } = mockContext();

    rpi.getUserInfoRequest = jest
        .fn()
        .mockResolvedValue(createDefaultUserInfo(false));

    const item = headerHelpItems[1];

    await startupService.onAppStartup(); // приложение запустилось
    projectPageService.onHelpItemCreated(item); // нажали на подсказку
    await programEditorService.onFocusSegment(0); // нажали на сегмент
    await programEditorService.deleteSegment(0); // удалили сегмент
    expect(
        repository.projectViewModelRepository.currentProgram().segments.length
    ).toBe(0);
    projectPageService.onHelpItemCreated(item); // снова нажали на подсказку
    // должен остаться один сегмент
    expect(
        repository.projectViewModelRepository.currentProgram().segments.length
    ).toBe(1);
});

/* функция проверяет корректность отображения нового проекта
1. Заходит в дефолтный проект
2. Заходит на страницу со всеми проектами
3. Создает новый проект
4. Возвращается обратно на страницу со всеми проектами
5. Сравнивается список проектов с предыдущим списком + новым проектом
 */
test('display-name-new-project-test', async () => {
    const {
        repository,
        rpi,
        startupService,
        projectPageService,
        projectsPageService,
    } = mockContext();
    mockListFilesRequestWithDefaultFile(rpi);
    mockListHunksRequestWithHunks(rpi);

    rpi.getUserInfoRequest = jest
        .fn()
        .mockResolvedValue(createDefaultUserInfo(true)); // залогиниться

    rpi.setProjectTypeRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    } as RequestResult);
    rpi.getDefaultProjectRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: createDefaultProject(
            '2ce18705-6c4f-48cb-96f1-9a923931f8cd',
            'Last Project'
        ),
    } as RequestResult<RichProject>); //запрос дефолтного проекта

    const alloldprojects = [
        createDefaultProject(
            '2ce18705-6c4f-48cb-96f1-9a923931f8cd',
            'Last Project'
        ),
        createDefaultProject(
            '2ae18705-6c5f-48cb-96f1-9a923931f0cd',
            'First Project'
        ),
        createDefaultProject(
            '2cd18705-7c4f-48cb-90f1-9a923931f8cd',
            'Second Project'
        ),
    ];

    const allprojects = [
        ...alloldprojects,
        createDefaultProject(
            '2ce18705-5c4f-45cb-96f1-9a953951f5ed',
            'New Project'
        ),
    ];

    rpi.getAllProjectsRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: {
            projects: alloldprojects,
        },
    } as RequestResult<ListProjectsResponse>); //запрос остальных проектов

    rpi.createProjectRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: createDefaultProject(
            '2ce18705-5c4f-45cb-96f1-9a953951f5ed',
            'New Project'
        ),
    } as RequestResult<Project>); // создание нового проекта

    await startupService.onAppStartup(); // приложение запустилось
    await projectPageService.onBackButtonClicked(); // перейти на экран с проектами
    rpi.getAllProjectsRequest = jest.fn().mockResolvedValue({
        code: 200,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
        body: {
            projects: allprojects,
        },
    } as RequestResult<ListProjectsResponse>); //запрос остальных проектов
    await projectsPageService.onProjectCreate(
        {
            projectName: 'New Project',
            projectType: 'markdown',
            agentMode: false,
        },
        () => {}
    ); // создать новый проект
    await projectPageService.onBackButtonClicked(); // перейти на экран с проектами
    // сервер отдаёт старые проекты первыми, в списке сначала новые
    expect(
        repository.projectsViewModelRepository
            .projects()
            .map((p) => p.projectId + p.title)
    ).toStrictEqual(
        [...allprojects].reverse().map((p) => p.projectId + p.title)
    );
});

test('back-button-resets-forbidden-project-error-for-unauthorized-user', async () => {
    const { repository, projectPageService, rpi } = mockContext();

    rpi.getAllProjectsRequest = jest.fn().mockResolvedValue({
        code: 401,
        body: {},
        isOk: false,
        isUnauth: true,
        isForbidden: false,
    });

    repository.userViewModelRepository.setUserInfo({
        isAuthenticated: false,
        email: '',
        id: 0,
        privacyPolicyAccepted: false,
        crossBorderDataTransferPolicyAccepted: true,
        tokenBalance: 0,
    });
    repository.ideViewModelRepository.setGetProjectRequestState('forbidden');
    repository.projectViewModelRepository.setReadOnly(true);
    repository.projectViewModelRepository.setCompileErrorResult({
        errors: [
            {
                code: CompileError.UNKNOWN_SYMBOL,
                payload: {
                    segmentId: 0,
                    line: 0,
                    position: 0,
                },
            },
        ],
    });

    await projectPageService.onBackButtonClicked();

    expect(repository.location()).toBe('/project/default');
    expect(repository.ideViewModelRepository.getProjectRequestState()).toBe(
        'unknown'
    );
    expect(repository.projectViewModelRepository.projectIsReadonly()).toBe(
        false
    );
    expect(
        repository.projectViewModelRepository.compileErrorResult()?.errors
    ).toHaveLength(0);
});

/*
Тест на проверку создания 1 файла в сегменте через Ctrl+V(не имеющий до этого схожего названия)
Сценарий:
1. Новый файл вставленный через Ctr+V должен быть назван file_seg${segment_id}_${хвост}.png,
где хвост из шести случайных символов (GH-173: имя удалённой картинки не достаётся новой)
 */
test('add-new-file-via-CtrV-test_1', () => {
    const { fileService } = mockContext();
    const segment_id = 3;
    expect(fileService.calculateNumberFile(segment_id, 'vghvgvh.png')).toMatch(
        /^file_seg3_[0-9a-z]{6}\.png$/
    );
});

/*
GH-173: вставка после удаления картинки даёт новое имя, а не имя удалённой.
Иначе ссылка в тексте сегмента не менялась, и на странице оставалась старая картинка
 */
test('add-new-file-via-CtrV-does-not-reuse-a-deleted-name', () => {
    const { fileService } = mockContext();
    const segment_id = 3;
    // файлов в проекте нет: первую картинку удалили вместе со ссылкой
    const first = fileService.calculateNumberFile(segment_id, 'image.png');
    expect(fileService.calculateNumberFile(segment_id, 'image.png')).not.toBe(
        first
    );
});

/*
Тест на проверку создания еще 1 файла в том же сегменте через Ctrl+V
Сценарий:
1. У пользователя в сегменте под номером ${segment_id} уже есть 1 файл, названный по правилам
вставки file_seg${segment_id}_${хвост}.png, и хвост выпал тот же
2. Новый файл вставленный через Ctr+V должен быть назван также, но следующей
версией file_seg${segment_id}_${хвост}(1).png
 */
test('add-new-file-via-CtrV-test_2', () => {
    const { repository, fileService } = mockContext();
    fileService.createFileToken = () => 'k9x2ab';
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: 'file_seg5_k9x2ab.png', url: '25' },
    ];
    repository.projectViewModelRepository.setFiles(files);
    const segment_id = 5;

    expect(fileService.calculateNumberFile(segment_id, 'vghvgvh.png')).toBe(
        'file_seg5_k9x2ab(1).png'
    );
});

/*
Тест на проверку создания еще 1 файла в том же сегменте через Ctrl+V
Сценарий:
1. У пользователя в сегменте под номером ${segment_id} уже есть 5 файлв, названных по правилам
вставки file_seg${segment_id}_${хвост}.png, file_seg${segment_id}_${хвост}(1).png, ... (4).png
2. Новый файл вставленный через Ctr+V должен быть назван также, но следующей
версией file_seg${segment_id}_${хвост}(5).png
 */
test('add-new-file-via-CtrV-test_3', () => {
    const { repository, fileService } = mockContext();
    fileService.createFileToken = () => 'k9x2ab';
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: 'file_seg5_k9x2ab.png', url: '25' },
        {
            autogenerated: true,
            fileName: 'file_seg5_k9x2ab(1).png',
            url: '25',
        },
        {
            autogenerated: true,
            fileName: 'file_seg5_k9x2ab(2).png',
            url: '25',
        },
        {
            autogenerated: true,
            fileName: 'file_seg5_k9x2ab(3).png',
            url: '25',
        },
        {
            autogenerated: true,
            fileName: 'file_seg5_k9x2ab(4).png',
            url: '25',
        },
    ];
    repository.projectViewModelRepository.setFiles(files);
    const segment_id = 5;

    const result = fileService.calculateNumberFile(segment_id, 'vgh87ygvh.png');

    expect(result).toBe('file_seg5_k9x2ab(5).png');
});

/*
Тест на проверку создания еще 1 файла в том же сегменте через Ctrl+V
Сценарий:
1. У пользователя в сегменте под номером ${segment_id} уже есть 4 файлa, названных по правилам
вставки file_seg${segment_id}_${хвост}(i).png, но i это не {0, ... 3}
2. Новый файл вставленный через Ctr+V должен быть назван с использованием ближайшего к нулю целого числа,
 не использованного до этого
Пример: имеем file_seg${segment_id}_${хвост}.png, (1).png, (3).png, (7).png
Вывод: file_seg${segment_id}_${хвост}(2).png
 */
test('add-new-file-via-CtrV-test_4', () => {
    const { repository, fileService } = mockContext();
    fileService.createFileToken = () => 'k9x2ab';
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: 'file_seg5_k9x2ab.png', url: '25' },
        {
            autogenerated: true,
            fileName: 'file_seg5_k9x2ab(1).png',
            url: '25',
        },
        {
            autogenerated: true,
            fileName: 'file_seg5_k9x2ab(7).png',
            url: '25',
        },
        {
            autogenerated: true,
            fileName: 'file_seg5_k9x2ab(3).png',
            url: '25',
        },
    ];
    repository.projectViewModelRepository.setFiles(files);
    const segment_id = 5;

    const result = fileService.calculateNumberFile(segment_id, 'vgh87ygvh.png');

    expect(result).toBe('file_seg5_k9x2ab(2).png');
});

/*
Тест на добавление файла с уже существующим названием a.b.c.png (c большим кол-вом точек) и первый файл без суффикса
 */
test('add-file_with_exist_name-with-dots-from-add-file', () => {
    const { repository, fileService } = mockContext();
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: 'a.b.c.png', url: '25' },
    ];
    repository.projectViewModelRepository.setFiles(files);
    const segment_id = null;
    expect(fileService.calculateNumberFile(segment_id, 'a.b.c.png')).toBe(
        'a.b.c(1).png'
    );
});

/*
Тест на добавление файла с уже существующим названием a.b.c.png (c большим кол-вом точек) и первый файл с таким же суффиксом
 */
test('add-file_with_exist_name-with-dots-from-add-file-with-suffix', () => {
    const { repository, fileService } = mockContext();
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: 'a.b.c(1).png', url: '25' },
    ];
    repository.projectViewModelRepository.setFiles(files);
    const segment_id = null;
    expect(fileService.calculateNumberFile(segment_id, 'a.b.c.png')).toBe(
        'a.b.c.png'
    );
});

/*
Тест на добавление файла с уже существующим названием (((.png
 */
test('add-file_with_exist_name-with-brackets-from-add-file', () => {
    const { repository, fileService } = mockContext();
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: '(((.png', url: '25' },
    ];
    repository.projectViewModelRepository.setFiles(files);
    const segment_id = null;
    expect(fileService.calculateNumberFile(segment_id, '(((.png')).toBe(
        '((((1).png'
    );
});

/*
Тест на добавление файла с уже существующим названием ((((1).png
 */
test('add-file_with_exist_name-with-brackets-from-add-file-with-suffix', () => {
    const { repository, fileService } = mockContext();
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: '(((1).png', url: '25' },
    ];
    repository.projectViewModelRepository.setFiles(files);
    const segment_id = null;
    expect(fileService.calculateNumberFile(segment_id, '(((.png')).toBe(
        '(((.png'
    );
});

/*
Тест на добавление файла без расширения "abc"
 */
test('add_new-file-without-ext-from-add-file', () => {
    const { fileService } = mockContext();
    const segment_id = null;
    expect(fileService.calculateNumberFile(segment_id, 'abc')).toBe('abc');
});

/*
Тест на добавление уже существующего файла без расширения "abc" и без суффикса
В результате получаем название с суффиксом, без индекса
 */
test('add-file-with-exist-name-from-add-file-without-ext', () => {
    const { repository, fileService } = mockContext();
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: 'abc', url: '25' },
    ];
    repository.projectViewModelRepository.setFiles(files);
    expect(fileService.calculateNumberFile(null, 'abc')).toBe('abc(1)');
});

/*
Тест на добавление уже существующего файла без расширения "abc" и с коллизией суффиксов
В результате получаем название с суффиксом и индексом
 */
test('add-file-with-exist-name-from-add-file-with-suffixes-and-without-ext', () => {
    const { repository, fileService } = mockContext();
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: 'abc(1)', url: '25' },
    ];
    repository.projectViewModelRepository.setFiles(files);
    expect(fileService.calculateNumberFile(null, 'abc')).toBe('abc');
});

/*
Тест на добавление уже существующего файла без суффикса
 */
test('add-file-with-exist-name-from-add-file-without-suffix', () => {
    const { repository, fileService } = mockContext();
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: 'a.png', url: '25' },
    ];
    repository.projectViewModelRepository.setFiles(files);
    expect(fileService.calculateNumberFile(null, 'a.png')).toBe('a(1).png');
});

/*
Тест на добавление уже существующего файла с коллизией суффиксов
 */
test('add-file-with-exist-name-from-add-file-with-suffix-collision', () => {
    const { repository, fileService } = mockContext();
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: 'a(1).png', url: '25' },
    ];
    repository.projectViewModelRepository.setFiles(files);
    expect(fileService.calculateNumberFile(null, 'a.png')).toBe('a.png');
});

/*
Тест на добавление уже существующего файла с разными суффиксами
 */
test('add-file-with-exist-name-from-add-file-with-suffix', () => {
    const { repository, fileService } = mockContext();
    const files: LabkeeperFile[] = [
        { autogenerated: true, fileName: 'a_22222222.png', url: '25' },
    ];

    repository.projectViewModelRepository.setFiles(files);
    expect(fileService.calculateNumberFile(null, 'a.png')).toBe('a.png');
});

/*
Тест на то, не продублируется ли маркдаун при нажатии на стрелку смещения сегмента.
Сценарий:
1. Юзер не залогинен
2. создаем три сегмента (comp, md, comp)
3. заполняем сегменты текстом
4. компилируем
5. двигаем второй сегмент наверх (comp, md, comp) -> (md, comp, comp)
6. результат компиляции для первого вычислительного сегмента должен быть не определен
 */
test('segments-move-with-result-test', async () => {
    const {
        rpi,
        repository,
        programEditorService,
        projectPageService,
        startupService,
    } = mockContext();

    rpi.getUserInfoRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {
            isAuthenticated: false,
            email: 'a@gmail.com',
            id: 1,
            privacyPolicyAccepted: false,
            crossBorderDataTransferPolicyAccepted: true,
            tokenBalance: 0,
        },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    } as RequestResult<UserInfo>);

    rpi.compilationRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {
            segments: [
                {
                    type: 'computational',
                    statements: [
                        {
                            type: 'latex',
                            latex: 'a1 = 10',
                        } as Statement,
                    ],
                } as ComputationalOutputSegment,
                {
                    type: 'md',
                    text: 'md1',
                } as TextOutputSegment,
                {
                    type: 'computational',
                    statements: [
                        {
                            type: 'latex',
                            latex: 'a2 = 10',
                        } as Statement,
                    ],
                } as ComputationalOutputSegment,
            ],
        } as CompileSuccessResult,
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    } as RequestResult<CompileSuccessResult>);

    await startupService.onAppStartup();

    await projectPageService.setProjectType('markdown');

    programEditorService.onAddSegmentClicked('computational');
    await programEditorService.onSegmentTextEdited(0, 'a1 = 10');

    programEditorService.onAddSegmentClicked('md');
    await programEditorService.onSegmentTextEdited(1, 'md1');

    programEditorService.onAddSegmentClicked('computational');
    await programEditorService.onSegmentTextEdited(2, 'a2 = 10');

    await projectPageService.onRunButtonClicked();

    await programEditorService.segmentEditorChangeSegmentPosition('up', 1);

    const segments =
        repository.projectViewModelRepository.compileSuccessResult().segments;

    expect(segments).toStrictEqual([
        {
            type: 'md',
            text: 'md1',
        } as TextOutputSegment,
        {
            type: 'computational',
            statements: [
                {
                    type: 'no_result',
                } as Statement,
            ],
        } as ComputationalOutputSegment,
        {
            type: 'computational',
            statements: [
                {
                    type: 'latex',
                    latex: 'a2 = 10',
                } as Statement,
            ],
        } as ComputationalOutputSegment,
    ]);
});

/*
https://github.com/Labkeeper-team/TypeThree/issues/303
Тест про то, как подсказки перезатирают сегменты.
Сценарий:
1. создаем выч сегмент
2. пишем в него текст
3. создаем md сегмент
4. пишем в него текст
5. выделяем последний сегмент
6. отменяем выделение последнего сегмента
7. добавляем подсказку
8. проверяем, что все ок
 */
test('hint-erase-other-segments-test', async () => {
    const { rpi, repository, programEditorService, projectPageService } =
        mockContext();

    rpi.getUserInfoRequest = jest.fn().mockResolvedValue({
        code: 200,
        body: {
            isAuthenticated: false,
            email: 'a@gmail.com',
            id: 1,
            privacyPolicyAccepted: false,
            crossBorderDataTransferPolicyAccepted: true,
            tokenBalance: 0,
        },
        isOk: true,
        isUnauth: false,
        isForbidden: false,
    } as RequestResult<UserInfo>);

    programEditorService.onAddSegmentClicked('computational');
    await programEditorService.onSegmentTextEdited(0, 'a = 19');
    programEditorService.onAddSegmentClicked('md');
    await programEditorService.onSegmentTextEdited(1, 'biba');

    await programEditorService.onFocusSegment(1);
    await programEditorService.onBlurSegment(1);

    projectPageService.onHelpItemCreated(headerHelpItems[0]);

    const segments =
        repository.projectViewModelRepository.currentProgram().segments;
    expect(segments.map((s) => s.text)).toStrictEqual([
        'a = 19',
        'my_array = [1, 2, 3, 4]',
        'biba',
    ]);
});
