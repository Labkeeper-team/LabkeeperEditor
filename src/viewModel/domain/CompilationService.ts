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
    PdfWarning,
    Program,
} from '../../model/domain.ts';
import {
    Events,
    ObserverService,
} from '../../model/service/ObserverService.ts';
import { ProgramService } from '../../model/service/ProgramService.ts';
import { LoaderService } from './LoaderService.ts';
import { IdeService } from './IdeService.ts';
import { EntryPointService } from './EntryPointService.ts';
import { HunkService } from '../operation/HunkService.ts';
import { logBreadcrumb } from '../utils/logBreadcrumb.ts';
import { trackEvent } from '../utils/observerContext.ts';
import { openLoginWithReason } from '../utils/openLoginWithReason.ts';
import {
    inMainFile,
    requiresXelatex,
    withoutPlaceForLoginErrors,
} from '../utils/compileErrors.ts';
import { hasStrayDocumentEnd, includedTexFiles } from '../utils/latexHints.ts';
import { readPdfWarnings } from '../utils/pdfWarnings.ts';
import { unlessLeavingPage } from '../utils/unlessLeavingPage.ts';
import { notifyNetworkError } from '../utils/networkErrorNotice.ts';
import { retryWhileLocked } from '../utils/retryWhileLocked.ts';

/**
 * GH-383: паузы, пока повтор сборки после обрыва получает 423. Это ещё идёт
 * первая сборка: сервер держит сессию LaTeX до её конца
 */
export const COMPILE_RETRY_LOCK_DELAYS_MS = [1000, 2000, 4000, 8000];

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
    | {
          trigger:
              | 'button'
              | 'hotkey'
              | 'xelatex_hint'
              | 'latex_hint'
              // GH-421: «Собрать и сохранить»: документ менялся после сборки
              | 'save_pdf'
              // GH-399: данных прошлой сборки на сервере уже нет
              | 'synctex';
      }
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
        ideService: IdeService,
        private entryPoint: EntryPointService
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

    /** Сколько раз документ на экране сбрасывали: у гостя нет id проекта, и по нему программы не различить */
    private resets = 0;
    /** Идущие сборки: каждая знает, её ли документ сейчас на экране */
    private running = new Set<() => boolean>();

    onProjectReset = (): void => {
        this.resets += 1;
    };

    /** GH-431: проверка, тот ли документ на экране, что был при её создании */
    private watchDocument = (): (() => boolean) => {
        const projects = this.repository.projectViewModelRepository;
        const projectId = projects.project()?.projectId;
        const resets = this.resets;
        return () =>
            projects.project()?.projectId === projectId &&
            (projectId !== undefined || resets === this.resets);
    };

    /**
     * GH-431: признак «идёт сборка» только о документе на экране. Конец сборки
     * прежнего проекта его не снимает, а сама она не мешает собирать новый
     */
    syncIsCompiling = (): void =>
        this.repository.settingsViewModelRepository.setIsCompiling(
            [...this.running].some((isShown) => isShown())
        );

    /** Сборка началась. Возвращает её конец, второй вызов ничего не делает */
    holdCompiling = (): (() => void) => {
        const isShown = this.watchDocument();
        this.running.add(isShown);
        this.syncIsCompiling();
        return () => {
            if (this.running.delete(isShown)) {
                this.syncIsCompiling();
            }
        };
    };

    /**
     * Сборке нужен вход: документу нужны файлы (308) или кончились сборки
     * гостя на сегодня (425). GH-224: окно входа само говорит, зачем открылось.
     * GH-320: после входа документ соберётся сам, и искать «Выполнить» не надо
     */
    private askLoginToCompile = (reason: 'files' | 'compile_limit') => {
        if (this.repository.userViewModelRepository.isAuthenticated()) {
            this.track(Events.EVENT_AUTH_MODAL_OPENED, { source: 'compile' });
            this.repository.authViewModelRepository.setCurrentView('login');
            return;
        }
        this.repository.persistenceViewModelRepository.setCompileAfterLoginRequest(
            {
                at: Date.now(),
                // гость смотрит чужой публичный проект или свою программу без проекта
                projectId:
                    this.repository.projectViewModelRepository.project()
                        ?.projectId ?? null,
            }
        );
        openLoginWithReason(
            this.observerService,
            this.repository,
            'compile',
            reason
        );
    };

    private trackStart = (start: CompileStart, program?: Program) => {
        const properties = {
            segment_count: program?.segments.length ?? 0,
            has_tex_file: this.repository.projectViewModelRepository
                .files()
                .some((file) => file.fileName.toLowerCase().endsWith('.tex')),
            main_file: this.entryPoint.mainFile() !== null,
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

    /**
     * GH-401: точка входа уже перечитана: её могли сменить в другой вкладке, а
     * по ней сверяются правки параметров проекта
     */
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
    applyPdfResult = (
        { pdfUri, warnings }: CompileSuccessPdfResponse,
        builtRevision = this.repository.ideViewModelRepository.documentRevision()
    ) => {
        this.repository.projectViewModelRepository.setPdfUri(pdfUri);
        this.repository.ideViewModelRepository.markDocumentBuilt(builtRevision);
        this.repository.ideViewModelRepository.markDocumentChecked(
            builtRevision
        );
        this.clearCompileErrors(
            readPdfWarnings(
                warnings,
                this.entryPoint.mainFile() === null
                    ? this.programService.getCurrentProgram().segments
                    : null
            )
        );
        void this.checkIncludedFiles();
    };

    /**
     * GH-428: \end{document} в подключённом файле кончает весь документ, и то,
     * что стоит в сегментах ниже, пропадает из PDF. Сборка при этом удачна, и
     * узнать об этом можно, только заглянув в сами файлы. Не вышло прочитать:
     * подсказки не будет, а сборке это не мешает
     */
    private includedFilesCheck = 0;
    private checkIncludedFiles = async (): Promise<void> => {
        const check = ++this.includedFilesCheck;
        const ide = this.repository.ideViewModelRepository;
        ide.setDocumentEndFiles([]);
        const program = this.programService.getCurrentProgram();
        if (!program || this.entryPoint.mainFile() !== null) {
            return;
        }
        const files = this.repository.projectViewModelRepository
            .files()
            .filter((file) => !file.autogenerated);
        const included = includedTexFiles(
            program.segments,
            files.map((file) => file.fileName)
        );
        const texts = await Promise.all(
            included.map(async (name) => {
                const url = files.find((file) => file.fileName === name)?.url;
                try {
                    const response = await fetch(url ?? '', {
                        cache: 'no-store',
                    });
                    return response.ok ? await response.text() : '';
                } catch {
                    return '';
                }
            })
        );
        // пока файлы ехали, прошла другая сборка
        if (check === this.includedFilesCheck) {
            ide.setDocumentEndFiles(
                included.filter((_, index) => hasStrayDocumentEnd(texts[index]))
            );
        }
    };

    /** Как applyPdfResult, только результат ложится в сегменты */
    applyMarkdownResult = (result: CompileSuccessResult) => {
        this.repository.projectViewModelRepository.setCompileResult(result);
        this.clearCompileErrors();
    };

    /** Окно входа при запрещённом файле открывает только кнопка Run: посреди прогона агента оно перекрыло бы ленту */
    applyCompileErrors = (
        result: CompileErrorResultList,
        builtRevision = this.repository.ideViewModelRepository.documentRevision()
    ) => {
        this.repository.projectViewModelRepository.setCompileErrorResult({
            ...result,
            errors: inMainFile(
                withoutPlaceForLoginErrors(result.errors),
                this.entryPoint.mainFile()
            ),
        });
        // GH-416: подсказки ищут причину в коде, и сверять их можно только с тем
        // текстом, который собирали
        this.repository.ideViewModelRepository.markDocumentChecked(
            builtRevision
        );
        this.repository.settingsViewModelRepository.setExpandProblemViewer(
            true
        );
        void this.checkIncludedFiles();
        if (result.unfinishedPdfUri) {
            this.repository.projectViewModelRepository.setPdfUri(
                result.unfinishedPdfUri
            );
            this.repository.ideViewModelRepository.markDocumentBuilt(
                builtRevision
            );
        }
    };

    /** GH-449: предупреждения лежат рядом с ошибками: их сменит следующая сборка, а другой проект уберёт */
    private clearCompileErrors = (warnings: PdfWarning[] = []) => {
        this.repository.projectViewModelRepository.setCompileErrorResult({
            errors: [],
            ...(warnings.length ? { warnings } : {}),
        });
    };

    private showCompileResult = () => {
        this.repository.ideViewModelRepository.setPdfUpdated(
            this.repository.ideViewModelRepository.pdfUpdated() + 1
        );
    };

    /** builtRevision: какой документ собираем, если его перед сборкой сохраняли */
    runCompilation = async (
        start: CompileStart,
        // GH-421: набранное во время сборки в этот PDF уже не попадёт
        builtRevision = this.repository.ideViewModelRepository.documentRevision()
    ) => {
        const projectId =
            this.repository.projectViewModelRepository.project()?.projectId;
        const program = this.programService.getCurrentProgram();
        this.trackStart(start, program);

        if (!program) {
            return;
        }

        const isShown = this.watchDocument();
        const release = this.holdCompiling();

        const mode = this.repository.projectViewModelRepository.mode();
        // GH-401: признак в событиях итога тот же, что был у старта
        const main_file = this.entryPoint.mainFile() !== null;
        logBreadcrumb('compile', `start ${mode}`, {
            mode,
            hasProject: Boolean(projectId),
        });

        const request = (): Promise<
            RequestResult<CompilationResponse | PdfCompilationResponse>
        > => {
            if (projectId) {
                return mode === 'latex'
                    ? this.rpi.compileProjectPdfRequest(projectId)
                    : this.rpi.compileProjectRequest(projectId);
            }
            return mode === 'latex'
                ? this.rpi.pdfCompilationRequest(program)
                : this.rpi.compilationRequest(program);
        };
        let result = await request();
        // GH-383: ответ сборки приходит одним куском в конце, и долгая сборка
        // молчит десятки секунд. Если связь оборвалась, PDF на сервере может
        // быть уже готов: один раз спрашиваем снова. Сборка, которая ещё
        // идёт, держит сессию LaTeX, и тогда ждём её конца
        if (result.isNetworkError) {
            result = await retryWhileLocked(
                request,
                COMPILE_RETRY_LOCK_DELAYS_MS
            );
            const retried = {
                mode,
                main_file,
                ok: result.isOk,
                network_error: Boolean(result.isNetworkError),
                ...(result.isNetworkError ? {} : { http_code: result.code }),
            };
            // уходя со страницы, браузер обрывает и повтор: это не случай для аналитики
            if (result.isNetworkError) {
                unlessLeavingPage(() =>
                    this.track(Events.EVENT_COMPILE_RETRIED, retried)
                );
            } else {
                this.track(Events.EVENT_COMPILE_RETRIED, retried);
            }
        }
        await Promise.all([
            this.refreshUserInfo(),
            // GH-401: ошибка без файла относится к главному файлу, а его могли
            // сменить в другой вкладке: узнаём до разбора ошибок
            result.code === 203 && isShown()
                ? this.entryPoint.refresh()
                : undefined,
        ]);

        release();
        logBreadcrumb('compile', `${mode} ${result.code}`, {
            mode,
            code: result.code,
            isOk: result.isOk,
        });

        // GH-431: открыт уже другой документ: PDF, ошибки и сообщения этой
        // сборки к нему не относятся, а в своём проекте PDF отдаст сервер
        if (!isShown()) {
            return;
        }

        if (result.code === 401 || result.code === 403) {
            this.track(Events.EVENT_COMPILE_FAILED, {
                mode,
                main_file,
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
                    result.body as CompileSuccessPdfResponse,
                    builtRevision
                );
            } else {
                this.applyMarkdownResult(result.body as CompileSuccessResult);
            }
            // и для PDF, и для markdown: сигнал UI переключить вид на результат
            this.showCompileResult();
            this.track(Events.EVENT_COMPILE_SUCCEEDED, {
                mode,
                main_file,
                http_code: 200,
                error_count: 0,
            });
            if (projectId) {
                await this.entryPoint.refresh();
                if (isShown()) {
                    await this.refreshProjectFiles(projectId);
                }
            }
        } else if (result.code === 203) {
            const compileResult = result.body as CompileErrorResultList;
            this.applyCompileErrors(compileResult, builtRevision);
            this.track(Events.EVENT_COMPILE_FAILED, {
                mode,
                main_file,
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
                this.askLoginToCompile('files');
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
                main_file,
                http_code: 423,
                error_count: 0,
            });
            this.repository.toast(
                this.repository.dictionary.synctex.errors.locked,
                'error'
            );
        } else if (result.code === 425) {
            this.applyCompileErrors({
                errors: [
                    {
                        payload: {
                            line: NaN,
                            position: NaN,
                            segmentId: null,
                        },
                        code: CompileError.LOGIN_REQUIRED,
                    },
                ],
            });
            this.track(Events.EVENT_COMPILE_FAILED, {
                mode,
                main_file,
                http_code: 425,
                error_count: 1,
            });
            this.askLoginToCompile('compile_limit');
        } else if (result.isNetworkError) {
            // GH-326: ответа нет, связь оборвалась. «Внутренняя ошибка» и 500 в
            // аналитике были бы неправдой. GH-383: о сети говорим только теперь,
            // когда не помог и повтор. Сборку, оборванную уходом со страницы,
            // не считаем
            notifyNetworkError(this.repository);
            unlessLeavingPage(() =>
                this.track(Events.EVENT_COMPILE_FAILED, {
                    mode,
                    main_file,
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
                main_file,
                http_code: result.code,
                error_count: 0,
            });
            this.track(Events.EVENT_ERROR);
            this.track(Events.FRONTEND_ERROR, { source: 'compile' });
        }
    };
}
