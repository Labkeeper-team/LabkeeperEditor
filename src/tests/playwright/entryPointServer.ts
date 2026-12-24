import { expect, type Page, type Route } from '@playwright/test';
import { Hunk, ProjectType, Segment } from '../../model/domain.ts';
import { PERSISTENCE_VERSION } from '../../view/store/persistMigrations.ts';
import { makePdf } from './fixtures/makePdf.ts';

/**
 * GH-401: проект на сервере с точкой входа. Держит состояние и правила задачи:
 * главный файл не удалить и не сделать не .tex, переименование меняет точку
 * входа, без главного файла сборка отвечает ошибкой 701
 */

export const PROJECT_ID = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';
const OWNER = 1;
const API = '/api/v4/public';

export const DOCUMENT =
    '\\documentclass{article}\n\\begin{document}\nГлавный файл\n\\end{document}\n';

export interface ServerOptions {
    entryPoint?: string | null;
    /** Путь и текст файла; null это картинка */
    files?: Record<string, string | null>;
    segments?: string[];
    projectType?: ProjectType;
    hunks?: Hunk[];
    /** Кто смотрит: владелец, другой вошедший или гость */
    viewer?: 'owner' | 'reader' | 'guest';
    /** Собран ли PDF до открытия */
    built?: boolean;
    language?: 'en' | 'ru' | 'zh';
}

export async function serveProject(page: Page, options: ServerOptions = {}) {
    const viewer = options.viewer ?? 'owner';
    const state = {
        projectId: PROJECT_ID,
        entryPoint: options.entryPoint ?? null,
        files: { ...(options.files ?? {}) } as Record<string, string | null>,
        projectType: options.projectType ?? ('latex' as ProjectType),
        segments: (options.segments ?? ['Введение']).map(
            (text, index): Segment => ({
                id: index + 1,
                type: 'latex',
                text,
                parameters: { visible: true },
            })
        ),
        hunks: [...(options.hunks ?? [])],
        built: options.built ?? false,
        /** Что отвечать вместо обычного: ключ это метод и хвост адреса */
        fail: {} as Record<string, number>,
        requests: [] as string[],
        compiles: 0,
        deletedProjects: 0,
        title: 'Диплом',
    };

    // только моки: страница не ходит наружу
    await page.route(
        (url) => url.hostname !== 'localhost',
        (route) => route.abort()
    );
    await page.addInitScript(
        ([version, language]) => {
            if (!localStorage.getItem('persist:PERSISTENCE')) {
                localStorage.setItem(
                    'persist:PERSISTENCE',
                    JSON.stringify({
                        language: JSON.stringify(language),
                        instructionExpanded: 'false',
                        _persist: JSON.stringify({
                            version,
                            rehydrated: true,
                        }),
                    })
                );
            }
        },
        [PERSISTENCE_VERSION, options.language ?? 'en'] as const
    );

    const json = (route: Route, body: unknown, status = 200) =>
        route.fulfill({
            status,
            contentType: 'application/json',
            body: JSON.stringify(body),
        });
    const project = () => ({
        projectId: state.projectId,
        userId: OWNER,
        title: state.title,
        lastModified: '2026-12-24T10:00:00Z',
        creationTime: '2026-12-24T10:00:00Z',
        isPublic: viewer !== 'owner',
        projectType: state.projectType,
        program: {
            segments: state.segments,
            parameters: { roundStrategy: 'noRound' },
        },
        entryPoint: state.entryPoint,
        hasFiles: Object.keys(state.files).length > 0,
        lastProgramResult: { segments: [] },
        ...(state.built ? { lastPdf: '/pdf/out.pdf' } : {}),
    });

    await page.route('**/pdf/out.pdf', (route) =>
        route.fulfill({
            contentType: 'application/pdf',
            body: makePdf([{}, {}]),
        })
    );
    await page.route('**/stored/**', (route) => {
        const name = decodeURIComponent(
            new URL(route.request().url()).pathname.slice('/stored/'.length)
        );
        if (state.fail[`FILE ${name}`]) {
            return route.fulfill({ status: state.fail[`FILE ${name}`] });
        }
        const text = state.files[name];
        if (text === undefined) {
            return route.fulfill({ status: 404 });
        }
        return text === null
            ? route.fulfill({
                  contentType: 'image/svg+xml',
                  body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="teal"/></svg>',
              })
            : route.fulfill({
                  contentType: 'text/plain; charset=utf-8',
                  body: text,
              });
    });

    await page.route(`**${API}/**`, async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname.slice(API.length);
        const inProject = path.replace(/^\/project\/[0-9a-f-]{36}/, '');
        const key = `${request.method()} ${inProject}`;
        const query = (name: string) =>
            (url.searchParams.get(name) ?? '').replace(/^\//, '');
        state.requests.push(`${key}${url.search}`);
        if (state.fail[key]) {
            return json(route, {}, state.fail[key]);
        }
        const isLatexMain = (name: string) =>
            state.projectType === 'latex' && state.entryPoint === name;
        switch (key) {
            case 'GET /user-info':
                return json(route, {
                    isAuthenticated: viewer !== 'guest',
                    email: viewer === 'guest' ? '' : 'a@gmail.com',
                    id: viewer === 'owner' ? OWNER : viewer === 'guest' ? 0 : 2,
                    privacyPolicyAccepted: true,
                    crossBorderDataTransferPolicyAccepted: true,
                    tokenBalance: 10,
                });
            case 'GET /get':
                return json(route, project());
            case 'GET /project/all':
                return json(route, { projects: [project()] });
            case 'GET /file/list':
                return json(route, {
                    files: Object.keys(state.files).map((fileName) => ({
                        autogenerated: false,
                        fileName,
                        url: `/stored/${encodeURIComponent(fileName)}`,
                    })),
                });
            case 'GET /hunk':
                return json(route, { hunks: state.hunks });
            case 'GET /history':
                return json(route, { history: [] });
            case 'GET /agent/status':
                return json(route, { running: false });
            case 'POST /entry-point': {
                const name = url.searchParams.get('fileName');
                if (name !== null && !(name in state.files)) {
                    return json(route, {}, 404);
                }
                state.entryPoint = name;
                return json(route, {});
            }
            case 'POST /type':
                state.projectType = query('type') as ProjectType;
                return json(route, {});
            case 'POST /program':
                state.segments = request.postDataJSON().segments;
                return json(route, {});
            case 'PUT /file/upload': {
                const boundary =
                    request.headers()['content-type']?.split('boundary=')[1] ??
                    '';
                const raw = request.postDataBuffer()?.toString('utf8') ?? '';
                const part = raw.split(`--${boundary}`)[1] ?? '';
                state.files[query('name')] = part.slice(
                    part.indexOf('\r\n\r\n') + 4,
                    -2
                );
                return json(route, {}, 201);
            }
            case 'DELETE /file/delete':
                if (isLatexMain(query('name'))) {
                    return json(route, {}, 409);
                }
                delete state.files[query('name')];
                return json(route, {});
            case 'POST /file/rename': {
                const [from, to] = [query('old'), query('new')];
                state.files[to] = state.files[from];
                delete state.files[from];
                if (state.entryPoint === from) {
                    state.entryPoint = to;
                }
                return json(route, {});
            }
            case 'POST /compile/pdf':
                state.compiles += 1;
                if (
                    state.entryPoint !== null &&
                    !(state.entryPoint in state.files)
                ) {
                    return json(
                        route,
                        {
                            errors: [
                                {
                                    code: 701,
                                    payload: {
                                        segmentId: null,
                                        description: state.entryPoint,
                                    },
                                },
                            ],
                        },
                        203
                    );
                }
                state.built = true;
                return json(route, { pdfUri: '/pdf/out.pdf' });
            case 'PUT /project/create':
                state.title = query('name') || state.title;
                state.segments = [];
                state.files = {};
                state.entryPoint = null;
                state.built = false;
                return json(route, project(), 201);
            case 'POST /project/import':
                return json(route, project(), 201);
            case 'POST /title':
                return json(route, {});
            case 'DELETE /delete':
                state.deletedProjects += 1;
                return json(route, {});
            case 'GET /templates':
                return json(route, { templates: [] });
            case 'GET /billing/pricing':
                return json(route, {}, 500);
            default: {
                const hunkId = /^DELETE \/hunk\/(.+)$/.exec(key)?.[1];
                if (hunkId) {
                    state.hunks = state.hunks.filter(({ id }) => id !== hunkId);
                    return json(route, {});
                }
                return json(route, {}, 404);
            }
        }
    });
    return state;
}

export const openProject = async (page: Page) => {
    await page.goto(`/project/${PROJECT_ID}`);
    await expect(page.locator('.editor-container')).toBeAttached({
        timeout: 20_000,
    });
};

/** Экран редактора: заголовок шапки файла, сегменты или менеджер на их месте */
export const fileTitle = (page: Page) =>
    page.locator('.editor-container .text-file-editor-title');
export const segments = (page: Page) =>
    page.locator('.editor-container .segments-container');
export const filler = (page: Page) => page.locator('.no-file-open');
export const closeButton = (page: Page) =>
    page.locator('.editor-container .text-file-editor-close');
export const treeRow = (page: Page, name: string) =>
    page.locator('.tree-row', {
        has: page.locator('.tree-row-label').getByText(name, { exact: true }),
    });
