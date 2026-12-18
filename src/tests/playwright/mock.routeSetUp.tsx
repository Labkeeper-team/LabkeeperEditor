import { Page, Route, WebSocketRoute } from '@playwright/test';
import {
    AgentHistoryEntry,
    CompileErrorResult,
    Hunk,
    Program,
    ProjectType,
    Statement,
} from '../../model/domain.ts';
import { PERSISTENCE_VERSION } from '../../view/store/persistMigrations.ts';

// Типы для заглушек

type BodyTypeForGetAndDefaultRequest =
    'default' | 'withTwoSegmentsBibaAndAEqualTen' | 'withSegmentBiba' | 'empty';

type BodyTypeForProjectCompileRequest =
    'defaultMd' | 'longExampleWithTableAndPlot' | 'status203' | 'empty';

type BodyTypeForFileListRequest = 'default' | 'emptyFiles' | 'empty';

type BodyTypeForSaveProgramRequest = 'default' | 'empty';

type BodyTypeForCompileRequest =
    'errorBody' | 'empty' | 'mdTypeBody' | 'computationalTypeBody';

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';
const version = 'v4';
const contentType = 'application/json';
const defaultUserId = 1;
const anotherUserId = 2;
const defaultId = 1;
const defaultEmail = 'a@gmail.com';
const defaultIsAuthenticated = true;

const isExpectedUploadFileName = (fileName: string | null) => {
    if (fileName === 'test.csv') {
        return true;
    }

    const prefix = 'test_';
    const extension = '.csv';

    if (!fileName?.startsWith(prefix) || !fileName.endsWith(extension)) {
        return false;
    }

    const suffix = fileName.slice(prefix.length, -extension.length);
    return suffix.length === 8 && /^[A-Za-z0-9_-]+$/.test(suffix);
};

export class RouteSetup {
    /** Свой проект по умолчанию уже собирали: экран при входе проверяется отдельно */
    private neverCompiled = false;
    private projectType: ProjectType = 'markdown';
    private projectTitle = 'Default Project';

    constructor(private page: Page) {}

    /**
     * The login form always shows SmartCaptcha. A screenshot must not depend
     * on the network and the real widget, so the script draws a fixed box
     */
    async setupStaticCaptcha() {
        await this.page.route(
            'https://smartcaptcha.cloud.yandex.ru/captcha.js*',
            (route) =>
                route.fulfill({
                    contentType: 'text/javascript',
                    body: `(function () {
    window.smartCaptcha = {
        render: function (container) {
            container.innerHTML = '<div class="static-captcha" style="height:100px;border:1px solid #ccc;border-radius:8px;"></div>';
            return 1;
        },
        subscribe: function () { return function () {}; },
        destroy: function () {},
        reset: function () {},
        execute: function () {},
        showError: function () {},
        setTheme: function () {},
        getResponse: function () { return ''; },
    };
    if (window.__onSmartCaptchaReady) { window.__onSmartCaptchaReady(); }
})();`,
                })
        );
    }

    /** Своё название проекта: обрезку длинного названия проверяют отдельно */
    setupProjectTitle(title: string) {
        this.projectTitle = title;
    }

    /** Проект без lastProgramResult, как у ни разу не собранного: он открывается на агенте */
    setupNeverCompiledProject() {
        this.neverCompiled = true;
    }

    /** Свой проект latex: PDF рисуется только у него */
    setupLatexProject() {
        this.projectType = 'latex';
    }

    private compiledState() {
        return this.neverCompiled
            ? {}
            : { lastProgramResult: { segments: [] } };
    }

    // Перехватываем запрос user-info
    async setupGetUserInfoRequest(
        isAuthenticated: boolean = defaultIsAuthenticated,
        email: string = defaultEmail,
        id: number = defaultId,
        tokenBalance: number = 0,
        privacyPolicyAccepted: boolean = isAuthenticated,
        crossBorderDataTransferPolicyAccepted: boolean = true
    ) {
        await this.page.route(
            `**/api/${version}/public/user-info**`,
            async (route) => {
                await route.fulfill({
                    status: 200,
                    contentType: contentType,
                    body: JSON.stringify({
                        isAuthenticated: isAuthenticated,
                        email: email,
                        id: id,
                        privacyPolicyAccepted: privacyPolicyAccepted,
                        crossBorderDataTransferPolicyAccepted:
                            crossBorderDataTransferPolicyAccepted,
                        tokenBalance: tokenBalance,
                    }),
                });
            }
        );
    }

    //вспомогательная функция для default project и project get
    private getProjectBodyForGetAndDefault(
        typeBody: BodyTypeForGetAndDefaultRequest,
        programOverride?: Program
    ) {
        // готовая программа вместо сборки сегментов кликами по UI
        if (programOverride) {
            return {
                projectId: uuid,
                userId: defaultUserId,
                title: this.projectTitle,
                lastModified: new Date().toISOString(),
                isPublic: false,
                program: programOverride,
                projectType: this.projectType,
                ...this.compiledState(),
            };
        }
        if (typeBody == 'withTwoSegmentsBibaAndAEqualTen') {
            return {
                projectId: uuid,
                userId: anotherUserId,
                isPublic: true,
                title: this.projectTitle,
                lastModified: new Date().toISOString(),
                program: {
                    segments: [
                        {
                            id: 1,
                            type: 'md',
                            parameters: {
                                visible: true,
                            },
                            text: '# biba\n\n',
                        },
                        {
                            id: 2,
                            type: 'computational',
                            parameters: {
                                visible: true,
                            },
                            text: 'a = 10\n\n',
                        },
                    ],
                    parameters: {
                        roundStrategy: 'noRound',
                    },
                },
                projectType: 'markdown',
            };
        } else if (typeBody == 'default') {
            return {
                projectId: uuid,
                userId: defaultUserId,
                title: this.projectTitle,
                lastModified: new Date().toISOString(),
                program: {
                    segments: [],
                    parameters: {
                        roundStrategy: 'noRound',
                    },
                },
                projectType: this.projectType,
                ...this.compiledState(),
            };
        } else if (typeBody == 'empty') {
            return {};
        } else {
            return {
                projectId: uuid,
                userId: anotherUserId,
                title: this.projectTitle,
                lastModified: new Date().toISOString(),
                isPublic: true,
                program: {
                    segments: [
                        {
                            type: 'md',
                            text: '# Biba',
                            parameters: { visible: true },
                        } as Segment,
                    ],
                    parameters: {
                        roundStrategy: 'noRound',
                    },
                },
                projectType: 'markdown',
            };
        }
    }

    async setupGetProjectRequest(
        status: number = 200,
        bodyType: BodyTypeForGetAndDefaultRequest = 'default',
        programOverride?: Program
    ) {
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/get**`,
            async (route) => {
                await route.fulfill({
                    status: status,
                    contentType: contentType,
                    body: JSON.stringify(
                        this.getProjectBodyForGetAndDefault(
                            bodyType,
                            programOverride
                        )
                    ),
                });
            }
        );
        await this.setupListHunksRequest();
    }

    async setupListHunksRequest(hunks: Hunk[] = []) {
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/hunk`,
            async (route) => {
                if (route.request().method() === 'GET') {
                    await route.fulfill({
                        status: 200,
                        contentType: contentType,
                        body: JSON.stringify({ hunks }),
                    });
                    return;
                }
                await route.continue();
            }
        );
    }

    async setupDeleteHunkRequest(
        onDelete?: (hunkId: string, revert: boolean) => void
    ) {
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/hunk/*`,
            async (route) => {
                if (route.request().method() !== 'DELETE') {
                    await route.continue();
                    return;
                }
                const url = route.request().url();
                const hunkId = url.split('/hunk/')[1]?.split('?')[0] ?? '';
                const revert = url.includes('revert=true');
                onDelete?.(hunkId, revert);
                await route.fulfill({
                    status: 200,
                    contentType: contentType,
                    body: JSON.stringify({}),
                });
            }
        );
    }

    // ханки с состоянием: DELETE убирает ханк, и следующий GET его уже не отдаёт
    async setupHunkRequestsWithState(
        hunks: Hunk[] = [],
        options?: {
            deleteDelayMs?: number;
            onDelete?: (hunkId: string, revert: boolean) => void;
        }
    ) {
        const state = [...hunks];
        const deleted: string[] = [];
        let inFlight = 0;
        let maxInFlight = 0;
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/hunk`,
            async (route) => {
                if (route.request().method() !== 'GET') {
                    await route.continue();
                    return;
                }
                await route.fulfill({
                    status: 200,
                    contentType: contentType,
                    body: JSON.stringify({ hunks: state }),
                });
            }
        );
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/hunk/*`,
            async (route) => {
                if (route.request().method() !== 'DELETE') {
                    await route.continue();
                    return;
                }
                const url = route.request().url();
                const hunkId = url.split('/hunk/')[1]?.split('?')[0] ?? '';
                inFlight += 1;
                maxInFlight = Math.max(maxInFlight, inFlight);
                // задержка нужна, чтобы одновременные удаления успели наложиться
                await new Promise((resolve) =>
                    setTimeout(resolve, options?.deleteDelayMs ?? 0)
                );
                const index = state.findIndex((hunk) => hunk.id === hunkId);
                if (index >= 0) {
                    state.splice(index, 1);
                }
                deleted.push(hunkId);
                options?.onDelete?.(hunkId, url.includes('revert=true'));
                inFlight -= 1;
                await route.fulfill({
                    status: 200,
                    contentType: contentType,
                    body: JSON.stringify({}),
                });
            }
        );
        return {
            deleted: () => [...deleted],
            maxInFlight: () => maxInFlight,
        };
    }

    /**
     * История чата с агентом. Мок с состоянием: DELETE чистит список,
     * следующий GET уже отдаёт пустую историю, как это делает сервер.
     */
    async setupAgentHistoryRequest(entries: AgentHistoryEntry[] = []) {
        const history = [...entries];
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/history`,
            async (route) => {
                if (route.request().method() === 'DELETE') {
                    history.length = 0;
                    await route.fulfill({
                        status: 200,
                        contentType: contentType,
                        body: JSON.stringify({}),
                    });
                    return;
                }
                await route.fulfill({
                    status: 200,
                    contentType: contentType,
                    body: JSON.stringify({ history }),
                });
            }
        );
        return history;
    }

    /** Канал агента, где у каждого прогона свои кадры: n-й startAgent получает runs[n], а прогону без кадров сокет ничего не шлёт, и он идёт, пока его не прервут */
    async setupAgentSocketRuns(runs: Record<string, unknown>[][]) {
        const received: Record<string, unknown>[] = [];
        await this.page.routeWebSocket(
            `**/api/${version}/ws/**`,
            async (ws) => {
                ws.onMessage((message) => {
                    const frames = runs[received.length] ?? [];
                    received.push(JSON.parse(String(message)));
                    for (const frame of frames) {
                        ws.send(JSON.stringify(frame));
                    }
                });
            }
        );
        return received;
    }

    /** Канал агента, где кадры шлёт сам тест, по одному и когда нужно: так видно экран посреди прогона и после его конца. send ждёт первого кадра от страницы и пишет в сокет, приславший последний кадр, поэтому помощник рассчитан на один прогон */
    async setupAgentSocketByHand() {
        const received: Record<string, unknown>[] = [];
        let socket: WebSocketRoute | undefined;
        let started: () => void = () => {};
        const start = new Promise<void>((done) => (started = done));
        await this.page.routeWebSocket(
            `**/api/${version}/ws/**`,
            async (ws) => {
                ws.onMessage((message) => {
                    received.push(JSON.parse(String(message)));
                    socket = ws;
                    started();
                });
            }
        );
        return {
            received,
            send: async (frame: Record<string, unknown>) => {
                await start;
                socket?.send(JSON.stringify(frame));
            },
        };
    }

    /**
     * Канал агента. connectToServer не зовём, поэтому сокет замокан целиком
     * и наружу ничего не уходит. Хендлер живёт в процессе теста, так что
     * отправленные страницей кадры просто копятся в массиве. В closes ложатся
     * коды, с которыми сокет закрыла сама страница.
     */
    async setupAgentSocket(
        frames: Record<string, unknown>[] = [],
        options: { dropConnection?: boolean; closes?: number[] } = {}
    ) {
        const received: Record<string, unknown>[] = [];
        await this.page.routeWebSocket(
            `**/api/${version}/ws/**`,
            async (ws) => {
                ws.onClose((code) => options.closes?.push(code ?? 0));
                ws.onMessage((message) => {
                    received.push(JSON.parse(String(message)));
                    for (const frame of frames) {
                        ws.send(JSON.stringify(frame));
                    }
                    if (options.dropConnection) {
                        ws.close({ code: 1011 });
                    }
                });
            }
        );
        return received;
    }

    /**
     * Отмечает согласие на трансграничную передачу так, как его кладёт само
     * приложение: срезом redux-persist. Иначе плашка перехватит первый запрос
     */
    async acceptCrossBorderConsentLocally() {
        await this.page.addInitScript((version) => {
            // скрипт срабатывает на каждой навигации: без слияния перезагрузка теряла бы остальной срез
            const saved = window.localStorage.getItem('persist:PERSISTENCE');
            const slice = saved ? JSON.parse(saved) : {};
            window.localStorage.setItem(
                'persist:PERSISTENCE',
                JSON.stringify({
                    ...slice,
                    crossBorderConsentAcceptedLocally: 'true',
                    // записанную версию не трогаем, а новый срез приложение само кладёт с текущей: иначе шла бы миграция
                    _persist:
                        slice._persist ??
                        JSON.stringify({ version, rehydrated: true }),
                })
            );
        }, PERSISTENCE_VERSION);
    }

    /** Программа гостя: без входа документ живёт в срезе redux-persist, а не на сервере */
    async setupGuestProgram(program: Program) {
        await this.page.addInitScript(
            ({ version, program }) => {
                const saved = window.localStorage.getItem(
                    'persist:PERSISTENCE'
                );
                const slice = saved ? JSON.parse(saved) : {};
                window.localStorage.setItem(
                    'persist:PERSISTENCE',
                    JSON.stringify({
                        ...slice,
                        lastProgram: JSON.stringify(program),
                        _persist:
                            slice._persist ??
                            JSON.stringify({ version, rehydrated: true }),
                    })
                );
            },
            { version: PERSISTENCE_VERSION, program }
        );
    }

    /** GH-190: отметки правок агента в PDF включены галкой в настройках агента, по умолчанию они скрыты */
    async showAgentPdfMarks() {
        await this.page.addInitScript((version) => {
            const saved = window.localStorage.getItem('persist:PERSISTENCE');
            const slice = saved ? JSON.parse(saved) : {};
            window.localStorage.setItem(
                'persist:PERSISTENCE',
                JSON.stringify({
                    ...slice,
                    agentPdfMarksHidden: 'false',
                    _persist:
                        slice._persist ??
                        JSON.stringify({ version, rehydrated: true }),
                })
            );
        }, PERSISTENCE_VERSION);
    }

    /** Помощь под результатом свёрнута: опыту про геометрию колонки она не должна отнимать высоту */
    async collapseHelp() {
        await this.page.addInitScript((version) => {
            const saved = window.localStorage.getItem('persist:PERSISTENCE');
            const slice = saved ? JSON.parse(saved) : {};
            window.localStorage.setItem(
                'persist:PERSISTENCE',
                JSON.stringify({
                    ...slice,
                    instructionExpanded: 'false',
                    _persist:
                        slice._persist ??
                        JSON.stringify({ version, rehydrated: true }),
                })
            );
        }, PERSISTENCE_VERSION);
    }

    /** Ручка приёма согласия на трансграничную передачу */
    async setupCrossBorderDataTransferPolicyRequest(status: number = 200) {
        const calls: string[] = [];
        await this.page.route(
            `**/api/${version}/public/cross-border-data-transfer-policy/accept**`,
            async (route) => {
                calls.push(route.request().method());
                await route.fulfill({
                    status: status,
                    contentType: contentType,
                    body: '{}',
                });
            }
        );
        return calls;
    }

    async setupSetProjectTypeRequest() {
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/type**`,
            async (route) => {
                await route.fulfill({
                    status: 200,
                    contentType: contentType,
                    body: '{}',
                });
            }
        );
    }

    async setupGetDefaultProjectRequest(
        status: number = 200,
        bodyType: BodyTypeForGetAndDefaultRequest = 'default',
        onRoute?: () => void,
        programOverride?: Program
    ) {
        await this.page.route(
            `**/api/${version}/public/project/default**`,
            async (route) => {
                if (onRoute) {
                    onRoute();
                }
                await route.fulfill({
                    status: status,
                    contentType: contentType,
                    body: JSON.stringify(
                        this.getProjectBodyForGetAndDefault(
                            bodyType,
                            programOverride
                        )
                    ),
                });
            }
        );
    }

    //вспомогательная функция для project compile
    private getProjectBodyForProjectCompile(
        typeBody: BodyTypeForProjectCompileRequest,
        countStatements?: number,
        textMd?: string,
        code?: number
    ) {
        if (typeBody == 'longExampleWithTableAndPlot') {
            const statements = [
                {
                    type: 'latex',
                    legendVisible: false,
                    latex: '\\begin{equation}\n\\normalsize\na\n\\ = \\\n\\text{range} \\left ( 10 \\right )\n\\ = \\\n\\left[\n\\begin{array}{c}\n\\normalsize\n0\n, \\ \n1\n, \\ \n2\n, \\ \n3\n, \\ \n4\n, \\ \n5\n, \\ \n6\n, \\ \n7\n, \\ \n8\n, \\ \n9\n\\end{array}\n\\right]\n\\end{equation}\n',
                },
                {
                    type: 'latex',
                    legendVisible: false,
                    latex: '\\begin{equation}\n\\normalsize\nb\n\\ = \\\na^{2}\n\\ = \\\n\\left[\n\\begin{array}{c}\n\\normalsize\n0^{2}\n, \\ \n1^{2}\n, \\ \n2^{2}\n\\\\\n\\normalsize\n...\n\\end{array}\n\\right]\n\\ = \\\n\\left[\n\\begin{array}{c}\n\\normalsize\n0\n, \\ \n1\n, \\ \n4\n, \\ \n9\n, \\ \n16\n, \\ \n25\n, \\ \n36\n, \\ \n49\n, \\ \n64\n, \\ \n81\n\\end{array}\n\\right]\n\\end{equation}\n',
                },
                {
                    type: 'table',
                    items: [['a', '0', '1', '2', '3', '4', '5', '6', '7', '8']],
                    legendVisible: false,
                },
                {
                    type: 'plot',
                    plotName: 'Plot',
                    plotXAxisName: 'x',
                    plotYAxisName: 'y',
                    plots: [
                        {
                            x: [
                                '0',
                                '1',
                                '2',
                                '3',
                                '4',
                                '5',
                                '6',
                                '7',
                                '8',
                                '9',
                            ],
                            y: [
                                '0',
                                '1',
                                '2',
                                '3',
                                '4',
                                '5',
                                '6',
                                '7',
                                '8',
                                '9',
                            ],
                            name: 'plot',
                            type: 'scatter',
                            color: 'blue',
                            xInfl: [],
                            yInfl: [],
                        },
                    ],
                    legendVisible: false,
                },
            ];
            if (countStatements == 3) {
                statements.splice(1, 1);
            }
            return {
                segments: [
                    {
                        id: 1,
                        type: 'computational',
                        statements: statements,
                    },
                ],
            };
        } else if (typeBody == 'defaultMd') {
            return {
                segments: [
                    {
                        id: 1,
                        type: 'md',
                        statements: null,
                        text: textMd,
                    },
                ],
            };
        } else if (typeBody == 'status203') {
            return {
                errors: [
                    {
                        code: code,
                        payload: {
                            segmentId: 1,
                            line: 2,
                            variable: null,
                            operators: null,
                            quotaIndex: 0,
                            value: null,
                            limit: null,
                            position: 0,
                        },
                    },
                ],
            };
        } else {
            return {};
        }
    }

    async setupCompileProjectRequest(
        status: number,
        bodyType: BodyTypeForProjectCompileRequest,
        countStatements?: number,
        textMd?: string,
        code?: number,
        onRoute?: () => void
    ) {
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/compile**`,
            async (route) => {
                if (onRoute) {
                    onRoute();
                }
                await route.fulfill({
                    status: status,
                    contentType: contentType,
                    body: JSON.stringify(
                        this.getProjectBodyForProjectCompile(
                            bodyType,
                            countStatements,
                            textMd,
                            code
                        )
                    ),
                });
            }
        );
    }

    async setupCompileProjectPdfRequest(status: number) {
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/compile/pdf**`,
            async (route) => {
                await route.fulfill({
                    status,
                    contentType: contentType,
                    body: JSON.stringify({}),
                });
            }
        );
    }

    //вспомогательная функция для file list
    private getProjectBodyForFileList(
        typeBody: BodyTypeForFileListRequest,
        fileName?: string
    ) {
        if (typeBody == 'default') {
            return {
                files: [
                    {
                        autogenerated: false,
                        fileName: fileName,
                        url: '/files/example.txt',
                    },
                ],
            };
        } else if (typeBody == 'empty') {
            return {};
        } else if (typeBody == 'emptyFiles') {
            return { files: [] };
        }
    }

    async setupListFilesCustom(
        files: { fileName: string; url: string; autogenerated?: boolean }[]
    ) {
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/file/list**`,
            async (route) => {
                await route.fulfill({
                    status: 200,
                    contentType: contentType,
                    body: JSON.stringify({
                        files: files.map((file) => ({
                            autogenerated: file.autogenerated ?? false,
                            fileName: file.fileName,
                            url: file.url,
                        })),
                    }),
                });
            }
        );
    }

    async setupStaticFileContent(urlPath: string, content: string) {
        await this.page.route(
            (url) => url.pathname === urlPath,
            async (route) => {
                await route.fulfill({
                    status: 200,
                    contentType: 'text/plain; charset=utf-8',
                    body: content,
                });
            }
        );
    }

    /**
     * Текстовый файл с изменяемым содержимым: отдаёт то, что лежит сейчас,
     * а загрузка из редактора его переписывает, как на сервере
     */
    async setupEditableTextFile(
        fileName: string,
        urlPath: string,
        content: string
    ) {
        let current = content;
        let fetches = 0;
        let fetchDelayMs = 0;
        const uploads: string[] = [];
        await this.page.route(
            (url) => url.pathname === urlPath,
            async (route) => {
                fetches += 1;
                // содержимое на момент запроса: задержанный ответ несёт уже старый текст
                const body = current;
                await new Promise((resolve) =>
                    setTimeout(resolve, fetchDelayMs)
                );
                await route.fulfill({
                    status: 200,
                    contentType: 'text/plain; charset=utf-8',
                    body,
                });
            }
        );
        await this.page.route(
            (url) =>
                url.pathname ===
                    `/api/${version}/public/project/${uuid}/file/upload` &&
                url.searchParams.get('name') === fileName,
            async (route) => {
                const request = route.request();
                const boundary =
                    request.headers()['content-type']?.split('boundary=')[1] ??
                    '';
                const raw = request.postDataBuffer()?.toString('utf8') ?? '';
                const part = raw.split(`--${boundary}`)[1] ?? '';
                // тело части идёт после пустой строки заголовков и до \r\n перед границей
                current = part.slice(part.indexOf('\r\n\r\n') + 4, -2);
                uploads.push(current);
                await route.fulfill({ status: 200 });
            }
        );
        return {
            setContent: (next: string) => {
                current = next;
            },
            setFetchDelayMs: (ms: number) => {
                fetchDelayMs = ms;
            },
            fetches: () => fetches,
            uploads: () => [...uploads],
        };
    }

    // Перехватываем запрос на список файлов
    async setupListFilesRequest(
        status: number = 200,
        bodyType: BodyTypeForFileListRequest = 'default',
        getIsAfterCompilation?: () => boolean,
        onRoute?: () => void
    ) {
        let fileName: string;
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/file/list**`,
            async (route) => {
                if (onRoute) {
                    onRoute();
                }
                if (bodyType == 'default') {
                    const isAfterCompilation = getIsAfterCompilation
                        ? getIsAfterCompilation()
                        : undefined;
                    if (isAfterCompilation == undefined) {
                        fileName = 'example.txt';
                    } else if (!isAfterCompilation) {
                        fileName = 'first.txt';
                    } else {
                        fileName = 'second.txt';
                    }
                }
                await route.fulfill({
                    status: status,
                    contentType: contentType,
                    body: JSON.stringify(
                        this.getProjectBodyForFileList(bodyType, fileName)
                    ),
                });
            }
        );
    }

    //вспомогательная функция для save program
    private getProjectBodyForSaveProgram(
        typeBody: BodyTypeForSaveProgramRequest
    ) {
        if (typeBody == 'default') {
            return {
                projectId: uuid,
                userId: defaultUserId,
                title: 'Default Project',
                lastModified: new Date().toISOString(),
                program: {
                    segments: [],
                    parameters: {
                        roundStrategy: 'noRound',
                    },
                },
                projectType: 'markdown',
            };
        } else if (typeBody == 'empty') {
            return {};
        }
    }

    async setupSaveProgramRequest(
        status: number = 200,
        bodyType: BodyTypeForSaveProgramRequest = 'empty',
        onRoute?: (route: Route) => void
    ) {
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/program**`,
            async (route) => {
                if (onRoute) {
                    onRoute(route);
                }
                await route.fulfill({
                    status: status,
                    contentType: contentType,
                    body: JSON.stringify(
                        this.getProjectBodyForSaveProgram(bodyType)
                    ),
                });
            }
        );
    }

    async setupGetTitleRequest(onRoute?: () => void) {
        await this.page.route(
            `**/api/${version}/public/project/${uuid}/title**`,
            async (route) => {
                if (onRoute) {
                    onRoute();
                }
                await route.fulfill({
                    status: 200,
                    contentType: contentType,
                    body: JSON.stringify({
                        isOk: true,
                    }),
                });
            }
        );
    }

    async setupGetAllProjectsRequest(title = 'Тестовый проект') {
        await this.page.route(
            `**/api/${version}/public/project/all**`,
            async (route) => {
                await route.fulfill({
                    status: 200,
                    contentType: contentType,
                    body: JSON.stringify({
                        projects: [
                            {
                                projectId: uuid,
                                userId: defaultUserId,
                                title,
                                lastModified: '2024-03-20T12:00:00',
                                projectType: 'markdown',
                            },
                        ],
                    }),
                });
            }
        );
    }

    // вспомогательная функция для Compile
    private getProjectBodyForCompile(
        typeBody: BodyTypeForCompileRequest,
        errors?: CompileErrorResult[],
        statements?: Statement[],
        text?: string
    ) {
        if (typeBody == 'errorBody') {
            return {
                errors: errors,
            };
        } else if (typeBody == 'empty') {
            return {};
        } else if (typeBody == 'computationalTypeBody') {
            return {
                segments: [
                    {
                        id: 0,
                        type: 'computational',
                        statements: statements,
                    },
                ],
            };
        } else if (typeBody == 'mdTypeBody') {
            return {
                segments: [
                    {
                        id: 1,
                        type: 'md',
                        statements: null,
                        text: text,
                    },
                ],
            };
        }
    }

    // перехватываем запрос на компиляцию
    async setupCompilationRequest(
        status: number = 200,
        bodyType: BodyTypeForCompileRequest,
        errors?: CompileErrorResult[],
        statements?: Statement[],
        text?: string
    ) {
        const fulfillCompilation = async (route: Route) => {
            await route.fulfill({
                status: status,
                contentType: contentType,
                body: JSON.stringify(
                    this.getProjectBodyForCompile(
                        bodyType,
                        errors,
                        statements,
                        text
                    )
                ),
            });
        };

        await this.page.route(
            `**/api/${version}/public/compile**`,
            fulfillCompilation
        );
        await this.page.route(
            `**/api/${version}/public/project/*/compile**`,
            fulfillCompilation
        );
    }

    async setupProject() {
        await this.page.route(
            `**/api/${version}/public/project/**`,
            async (route) => {
                await route.fulfill({
                    status: 200,
                    contentType: contentType,
                    body: JSON.stringify({
                        projectId: uuid,
                        userId: defaultUserId,
                        title: 'Default Project',
                        lastModified: new Date().toISOString(),
                        program: {
                            segments: [],
                            parameters: {
                                roundStrategy: 'noRound',
                            },
                        },
                        projectType: 'markdown',
                    }),
                });
            }
        );
    }

    // Блокируем все запросы по умолчанию
    async setupApi(onRoute?: () => void) {
        await this.page.route('**/api/**', async (route) => {
            if (onRoute) {
                onRoute();
            }
            await route.abort();
        });
        // GH-354: старт всегда просит настройки редактора; без ответа карточки берут свои тексты
        await this.page.route(
            `**/api/${version}/public/editor/config**`,
            async (route) => {
                await route.fulfill({ status: 404, body: '' });
            }
        );
        // Allowlist: startup always calls billing/pricing.
        // Registered after the abort route so it takes precedence.
        await this.page.route(
            `**/api/${version}/public/billing/pricing**`,
            async (route) => {
                await route.fulfill({
                    status: 200,
                    contentType: contentType,
                    body: JSON.stringify({
                        servicePrices: {
                            latexCompilationTokenCostPerSecond: 1,
                            markdownCompilationTokenCostPerSecond: 1,
                            gptTextPromptTokenCost: 1,
                        },
                        tokenPrices: [],
                    }),
                });
            }
        );
    }

    async setupUploadFileRequest(status: number = 200) {
        await this.page.route(
            (url) =>
                url.pathname ===
                    `/api/${version}/public/project/${uuid}/file/upload` &&
                isExpectedUploadFileName(url.searchParams.get('name')),
            async (route) => {
                await route.fulfill({
                    status: status,
                });
            }
        );
    }
}
