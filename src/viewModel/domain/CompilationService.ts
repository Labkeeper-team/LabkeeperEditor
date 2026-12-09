import { ViewModelRepository } from '../repository';
import {
    CompilationResponse,
    RequestResult,
    Rpi,
    CompileSuccessPdfResponse,
    PdfCompilationResponse,
} from '../../model/rpi';
import {
    CompileError,
    CompileErrorResultList,
    CompileSuccessResult,
    Program,
} from '../../model/domain.ts';
import {
    Events,
    ObserverService,
} from '../../model/service/ObserverService.ts';
import { ProgramService } from '../../model/service/ProgramService.ts';
import { LoaderService } from './LoaderService.ts';
import { IdeService } from './IdeService.ts';
import { HunkService } from '../operation/HunkService.ts';
import { logBreadcrumb } from '../utils/logBreadcrumb.ts';
import { trackEvent } from '../utils/observerContext.ts';
import { requiresXelatex } from '../utils/compileErrors.ts';
import { unlessLeavingPage } from '../utils/unlessLeavingPage.ts';

/**
 * Сборка, которую запускает не человек: пример с сайта открылся, агент
 * откатил правки, проект создан из шаблона или из архива
 */
export type AutoCompileReason =
    | 'example'
    | 'agent_rollback'
    | 'template'
    | 'import'
    // GH-320: гость вошёл, чтобы собрать документ с файлами
    | 'after_login';

/**
 * GH-219: кто запустил сборку. Человек кнопкой «Выполнить» или сочетанием
 * клавиш, тогда уходит start_run. Остальные запуски автоматические и уходят
 * событием auto_run с причиной, иначе в аналитике они считались нажатиями
 */
export type CompileStart =
    | { trigger: 'button' | 'hotkey' | 'xelatex_hint' | 'latex_hint' }
    | { reason: AutoCompileReason };

export class CompilationService {
    repository: ViewModelRepository;
    rpi: Rpi;
    programService: ProgramService;
    loaderService: LoaderService;
    observerService: ObserverService;
    ideService: IdeService;
    private hunkService: HunkService | null = null;

    constructor(
        repository: ViewModelRepository,
        rpi: Rpi,
        programService: ProgramService,
        loaderService: LoaderService,
        observerService: ObserverService,
        ideService: IdeService
    ) {
        this.repository = repository;
        this.rpi = rpi;
        this.programService = programService;
        this.loaderService = loaderService;
        this.observerService = observerService;
        this.ideService = ideService;
    }

    setHunkService = (hunkService: HunkService) => {
        this.hunkService = hunkService;
    };

    private track(event: string, properties?: Record<string, unknown>) {
        trackEvent(this.observerService, this.repository, event, properties);
    }

    private trackStart = (start: CompileStart, program?: Program) => {
        const properties = {
            segment_count: program?.segments.length ?? 0,
            has_tex_file: this.repository.projectViewModelRepository
                .files()
                .some((file) => file.fileName.toLowerCase().endsWith('.tex')),
        };
        if ('trigger' in start) {
            this.track(Events.EVENT_RUN, {
                trigger: start.trigger,
                ...properties,
            });
        } else {
            this.track(Events.EVENT_AUTO_RUN, {
                reason: start.reason,
                ...properties,
            });
        }
    };

    private refreshProjectFiles = async (projectId: string) => {
        if (!this.repository.userViewModelRepository.isAuthenticated()) {
            return;
        }

        await this.loaderService.loadFiles(projectId);
        if (!this.repository.projectViewModelRepository.projectIsReadonly()) {
            await this.hunkService?.loadHunks();
        }
    };

    private refreshUserInfo = async () => {
        if (!this.repository.userViewModelRepository.isAuthenticated()) {
            return;
        }

        const result = await this.rpi.getUserInfoRequest();
        if (result.isOk) {
            this.repository.userViewModelRepository.setUserInfo(result.body);
            this.repository.settingsViewModelRepository.setShowPrivacyPolicyAcceptanceModal(
                result.body.isAuthenticated &&
                    result.body.privacyPolicyAccepted === false
            );
        }
    };

    /** Разбор общий у кнопки Run и агента, а показать результат просит только кнопка: агенту посреди прогона вкладку не переключают */
    applyPdfResult = (pdfUri: string) => {
        this.repository.projectViewModelRepository.setPdfUri(pdfUri);
        this.clearCompileErrors();
    };

    /** Как applyPdfResult, только результат ложится в сегменты */
    applyMarkdownResult = (result: CompileSuccessResult) => {
        this.repository.projectViewModelRepository.setCompileResult(result);
        this.clearCompileErrors();
    };

    /** Окно входа при запрещённом файле открывает только кнопка Run: посреди прогона агента оно перекрыло бы ленту */
    applyCompileErrors = (result: CompileErrorResultList) => {
        this.repository.projectViewModelRepository.setCompileErrorResult(
            result
        );
        this.repository.settingsViewModelRepository.setExpandProblemViewer(
            true
        );
        if (result.unfinishedPdfUri) {
            this.repository.projectViewModelRepository.setPdfUri(
                result.unfinishedPdfUri
            );
        }
    };

    private clearCompileErrors = () => {
        this.repository.projectViewModelRepository.setCompileErrorResult({
            errors: [],
        });
    };

    private showCompileResult = () => {
        this.repository.ideViewModelRepository.setPdfUpdated(
            this.repository.ideViewModelRepository.pdfUpdated() + 1
        );
    };

    runCompilation = async (start: CompileStart) => {
        const projectId =
            this.repository.projectViewModelRepository.project()?.projectId;
        const program = this.programService.getCurrentProgram();
        this.trackStart(start, program);

        if (!program) {
            return;
        }

        this.repository.settingsViewModelRepository.setIsCompiling(true);

        const mode = this.repository.projectViewModelRepository.mode();
        logBreadcrumb('compile', `start ${mode}`, {
            mode,
            hasProject: Boolean(projectId),
        });

        let result:
            | RequestResult<CompilationResponse>
            | RequestResult<PdfCompilationResponse>;
        if (projectId) {
            if (mode === 'latex') {
                result = await this.rpi.compileProjectPdfRequest(projectId);
            } else {
                result = await this.rpi.compileProjectRequest(projectId);
            }
        } else {
            if (mode === 'latex') {
                result = await this.rpi.pdfCompilationRequest(program);
            } else {
                result = await this.rpi.compilationRequest(program);
            }
        }
        await this.refreshUserInfo();

        this.repository.settingsViewModelRepository.setIsCompiling(false);
        logBreadcrumb('compile', `${mode} ${result.code}`, {
            mode,
            code: result.code,
            isOk: result.isOk,
        });

        if (result.code === 401 || result.code === 403) {
            this.track(Events.EVENT_COMPILE_FAILED, {
                mode,
                http_code: result.code,
                error_count: 0,
            });
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.sessionExpired,
                'error'
            );
            this.ideService.resetEditor();
        } else if (result.code === 200) {
            if (mode === 'latex') {
                this.applyPdfResult(
                    (result.body as CompileSuccessPdfResponse).pdfUri
                );
            } else {
                this.applyMarkdownResult(result.body as CompileSuccessResult);
            }
            // и для PDF, и для markdown: сигнал UI переключить вид на результат
            this.showCompileResult();
            this.track(Events.EVENT_COMPILE_SUCCEEDED, {
                mode,
                http_code: 200,
                error_count: 0,
            });
            if (projectId) {
                await this.refreshProjectFiles(projectId);
            }
        } else if (result.code === 203) {
            const compileResult = result.body as CompileErrorResultList;
            this.applyCompileErrors(compileResult);
            this.track(Events.EVENT_COMPILE_FAILED, {
                mode,
                http_code: 203,
                error_count: compileResult.errors.length,
                // GH-278: сколько сборок падает на пакетах, которым нужен XeLaTeX
                requires_xelatex: requiresXelatex(compileResult.errors),
            });
            if (
                compileResult.errors.some(
                    (error) =>
                        error.code === CompileError.FILE_USAGE_NOT_ALLOWED
                )
            ) {
                this.track(Events.EVENT_AUTH_MODAL_OPENED, {
                    source: 'compile',
                    reason: 'files',
                });
                // GH-224: окно входа само говорит, зачем открылось. GH-320: после
                // входа документ соберётся сам, и человеку не надо искать «Выполнить»
                if (
                    !this.repository.userViewModelRepository.isAuthenticated()
                ) {
                    this.repository.authViewModelRepository.setLoginReason(
                        'files'
                    );
                    this.repository.persistenceViewModelRepository.setCompileAfterLoginRequest(
                        {
                            at: Date.now(),
                            // гость смотрит чужой публичный проект или свою программу без проекта
                            projectId:
                                this.repository.projectViewModelRepository.project()
                                    ?.projectId ?? null,
                        }
                    );
                }
                this.repository.authViewModelRepository.setCurrentView('login');
            }
            if (compileResult.unfinishedPdfUri) {
                this.showCompileResult();
            }
            if (projectId) {
                await this.refreshProjectFiles(projectId);
            }
        } else if (result.code === 402) {
            this.repository.toast(
                this.repository.dictionary.prompt_modal.errors.payment_required,
                'error'
            );
            this.track(Events.EVENT_PAYMENT_REQUIRED, { source: 'compile' });
        } else if (mode === 'latex' && result.code === 423) {
            this.track(Events.EVENT_COMPILE_FAILED, {
                mode,
                http_code: 423,
                error_count: 0,
            });
            this.repository.toast(
                this.repository.dictionary.synctex.errors.locked,
                'error'
            );
        } else if (result.code === 425) {
            this.repository.projectViewModelRepository.setCompileErrorResult({
                errors: [
                    {
                        payload: {
                            line: NaN,
                            position: NaN,
                            segmentId: 1,
                        },
                        code: CompileError.LOGIN_REQUIRED,
                    },
                ],
            });
            this.repository.settingsViewModelRepository.setExpandProblemViewer(
                true
            );
            this.track(Events.EVENT_COMPILE_FAILED, {
                mode,
                http_code: 425,
                error_count: 1,
            });
            this.track(Events.EVENT_AUTH_MODAL_OPENED, { source: 'compile' });
            this.repository.authViewModelRepository.setCurrentView('login');
        } else if (result.isNetworkError) {
            // GH-326: ответа нет, связь оборвалась. Об этом уже сказало общее
            // сообщение, а «Внутренняя ошибка» и 500 в аналитике были бы неправдой.
            // Сборку, оборванную уходом со страницы, не считаем
            unlessLeavingPage(() =>
                this.track(Events.EVENT_COMPILE_FAILED, {
                    mode,
                    network_error: true,
                    error_count: 0,
                })
            );
        } else {
            this.repository.toast(
                this.repository.dictionary.filemanager.errors.internalError,
                'error'
            );
            this.track(Events.EVENT_COMPILE_FAILED, {
                mode,
                http_code: result.code,
                error_count: 0,
            });
            this.track(Events.EVENT_ERROR);
            this.track(Events.FRONTEND_ERROR, { source: 'compile' });
        }
    };
}
