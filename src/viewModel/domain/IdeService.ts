import { ViewModelRepository } from '../repository';
import { ProgramService } from '../../model/service/ProgramService.ts';
import {
    CompileSuccessResult,
    ComputationalOutputSegment,
    LabkeeperFile,
    Program,
    Project,
    isDiagramSegmentType,
    Segment,
    SegmentType,
    TextOutputSegment,
} from '../../model/domain.ts';
import { ResetService } from './ResetService.ts';
import { EntryPointService, EntryPointTicket } from './EntryPointService.ts';
import { isImageFilePath } from '../../view/pages/project/fileManager/svarFileTreeAdapter.ts';
import { isFileLinkedInProgram } from '../utils/fileLinks.ts';

const dollarPattern = /\$\{[\w|\p{Script=Cyrillic}]+\}/u;

const PREVIEW_DEBOUNCE_MS = 200;

export class IdeService {
    repository: ViewModelRepository;
    programService: ProgramService;
    resetService: ResetService;

    private previewTimer: ReturnType<typeof setTimeout> | null = null;
    private pendingPreviewApply: (() => void) | null = null;

    private onNewProgram: (() => void) | null = null;

    constructor(
        repository: ViewModelRepository,
        programService: ProgramService,
        resetService: ResetService,
        private entryPoint: EntryPointService
    ) {
        this.repository = repository;
        this.programService = programService;
        this.resetService = resetService;
    }

    /** Кого известить, что на экране другой документ */
    setOnNewProgram = (listener: () => void): void => {
        this.onNewProgram = listener;
    };

    private schedulePreviewUpdate(apply: () => void) {
        if (this.previewTimer) clearTimeout(this.previewTimer);
        this.pendingPreviewApply = apply;
        this.previewTimer = setTimeout(() => {
            this.previewTimer = null;
            const fn = this.pendingPreviewApply;
            this.pendingPreviewApply = null;
            fn?.();
        }, PREVIEW_DEBOUNCE_MS);
    }

    private flushPreviewUpdate() {
        if (this.previewTimer) {
            clearTimeout(this.previewTimer);
            this.previewTimer = null;
            const fn = this.pendingPreviewApply;
            this.pendingPreviewApply = null;
            fn?.();
        }
    }

    setActiveSegmentIndexAndPreviousSegmentIndex = (activeIndex: number) => {
        if (
            this.repository.ideViewModelRepository.activeSegmentIndex() !== -1
        ) {
            this.repository.ideViewModelRepository.setPreviousActiveSegmentIndex(
                this.repository.ideViewModelRepository.activeSegmentIndex()
            );
        } else if (activeIndex !== -1) {
            this.repository.ideViewModelRepository.setPreviousActiveSegmentIndex(
                activeIndex
            );
        }
        this.repository.ideViewModelRepository.setActiveSegmentIndex(
            activeIndex
        );
    };

    resetEditor = () => {
        this.flushPreviewUpdate();
        this.resetService.resetAll();
        // сброс бывает только при выходе и истёкшей сессии: список проектов
        // без входа не загрузить, и его страница должна сказать это, а не
        // крутить загрузку
        this.repository.ideViewModelRepository.setGetProjectsRequestState(
            'unauth'
        );
    };

    private isRenderedOnServer(segment: Segment): boolean {
        return segment.type === 'latex' || segment.type === 'computational';
    }

    onSegmentUpdate = (segmentIndex: number, segmentText: string) => {
        if (
            !this.isRenderedOnServer(
                this.programService.getCurrentProgram().segments[segmentIndex]
            )
        ) {
            const segmentType =
                this.programService.getCurrentProgram().segments[segmentIndex]
                    .type;
            if (this.hasReplaceableDollars(segmentText, segmentType)) {
                this.schedulePreviewUpdate(() => {
                    this.repository.projectViewModelRepository.setCompileResultForSegment(
                        segmentIndex,
                        {
                            type: 'computational',
                            statements: [{ type: 'no_result' }],
                        } as ComputationalOutputSegment
                    );
                });
            } else {
                this.schedulePreviewUpdate(() => {
                    this.repository.projectViewModelRepository.setCompileResultForSegment(
                        segmentIndex,
                        {
                            text: segmentText,
                            type: segmentType,
                        } as TextOutputSegment
                    );
                });
            }
        }

        this.repository.ideViewModelRepository.setUndoEnabled(
            this.programService.canUndo()
        );
        this.repository.ideViewModelRepository.setRedoEnabled(
            this.programService.canRedo()
        );
    };

    private findUnusedFileLinks = (
        program: Program,
        files: LabkeeperFile[]
    ) => {
        return files.filter(
            (file) =>
                !file.autogenerated &&
                isImageFilePath(file.fileName) &&
                !isFileLinkedInProgram(program, file.fileName)
        );
    };

    calculateFilesToDelete = (program: Program) => {
        if (
            this.repository.userViewModelRepository.isAuthenticated() &&
            this.repository.projectViewModelRepository.project() &&
            this.repository.projectViewModelRepository.mode() === 'markdown' &&
            !this.repository.projectViewModelRepository.projectIsReadonly()
        ) {
            return this.findUnusedFileLinks(
                program,
                this.repository.projectViewModelRepository.files()
            );
        }
        return [];
    };

    onProgramUpdated = () => {
        this.flushPreviewUpdate();
        const program = this.programService.getCurrentProgram();

        this.repository.projectViewModelRepository.setCurrentProgram(program);
        if (
            !this.repository.userViewModelRepository.isAuthenticated() &&
            !this.repository.projectViewModelRepository.projectIsReadonly()
        ) {
            this.repository.persistenceViewModelRepository.setLastProgram(
                structuredClone(program)
            );
        } else {
            this.repository.persistenceViewModelRepository.clearLastProgram();
        }

        this.repository.projectViewModelRepository.setCompileResultSegmentsSize(
            program.segments.length
        );
        for (let i = 0; i < program.segments.length; i++) {
            let output =
                this.repository.projectViewModelRepository.compileSuccessResult()
                    .segments[i];
            if (
                !this.repository.projectViewModelRepository.compileSuccessResult()
                    .segments[i]
            ) {
                if (
                    this.isRenderedOnServer(program.segments[i]) ||
                    this.hasReplaceableDollars(
                        program.segments[i].text,
                        program.segments[i].type
                    )
                ) {
                    if (program.segments[i].parameters.visible) {
                        output = {
                            type: 'computational',
                            statements: [{ type: 'no_result' }],
                        } as ComputationalOutputSegment;
                    } else {
                        output = {
                            type: 'empty',
                        };
                    }
                } else {
                    output = {
                        type: program.segments[i].type,
                        text: program.segments[i].text,
                    } as TextOutputSegment;
                }
            } else if (
                !this.isRenderedOnServer(program.segments[i]) &&
                !this.hasReplaceableDollars(
                    program.segments[i].text,
                    program.segments[i].type
                )
            ) {
                output = {
                    type: program.segments[i].type,
                    text: program.segments[i].text,
                } as TextOutputSegment;
            } else if (
                ((program.segments[i].type === 'computational' &&
                    this.repository.projectViewModelRepository.compileSuccessResult()
                        .segments[i].type !== 'computational') ||
                    (program.segments[i].type === 'latex' &&
                        this.repository.projectViewModelRepository.compileSuccessResult()
                            .segments[i].type !== 'md')) &&
                program.segments[i].parameters.visible
            ) {
                output = {
                    type: 'computational',
                    statements: [{ type: 'no_result' }],
                } as ComputationalOutputSegment;
            } else if (!program.segments[i].parameters.visible) {
                output = {
                    type: 'empty',
                };
            }

            if (
                JSON.stringify(output) !==
                JSON.stringify(
                    this.repository.projectViewModelRepository.compileSuccessResult()
                        .segments[i]
                )
            ) {
                this.repository.projectViewModelRepository.setCompileResultForSegment(
                    i,
                    output
                );
            }
        }

        this.repository.ideViewModelRepository.setUndoEnabled(
            this.programService.canUndo()
        );
        this.repository.ideViewModelRepository.setRedoEnabled(
            this.programService.canRedo()
        );
    };

    setNewProgram = (program: Program, result?: CompileSuccessResult) => {
        this.flushPreviewUpdate();
        this.programService.setNewProgram(program);
        this.repository.ideViewModelRepository.resetProgramRevisions();
        if (result) {
            this.repository.projectViewModelRepository.setCompileResult(result);
        }
        this.onProgramUpdated();
        this.onNewProgram?.();
    };

    /**
     * Проект, перечитанный с сервера после правок агента или их отката.
     * GH-284: агент меняет и тип проекта, а он лежит не в программе.
     * GH-401: и точку входа. ticket взят перед запросом: пока ответ ехал, её
     * мог сменить сам человек
     */
    applyServerProject = (
        project: Pick<Project, 'program' | 'projectType' | 'entryPoint'> & {
            lastProgramResult?: CompileSuccessResult;
        },
        ticket: EntryPointTicket
    ) => {
        this.setNewProgram(project.program, project.lastProgramResult);
        this.entryPoint.applyFrom(ticket, project);
        const projects = this.repository.projectViewModelRepository;
        // старые заглушки и ответы без типа проект не переключают
        if (!project.projectType || projects.mode() === project.projectType) {
            return;
        }
        projects.setProjectType(project.projectType);
        const current = projects.project();
        if (current) {
            projects.setProject({
                ...current,
                projectType: project.projectType,
            });
        }
    };

    replaceProgram = (program: Program) => {
        this.flushPreviewUpdate();
        this.programService.replaceWithNewProgram(program);
        this.onProgramUpdated();
    };

    hasReplaceableDollars = (text: string, type?: SegmentType) => {
        // GH-171: исходник схемы не Markdown, и $ в нём не переменная вычисления
        if (isDiagramSegmentType(type)) {
            return false;
        }
        return (
            this.programService
                .getCurrentProgram()
                .segments.find(
                    (segment) => segment.type === 'computational'
                ) !== undefined && dollarPattern.test(text)
        );
    };
}
