import { ToastAction, ViewModelRepository } from '../repository';
import { Rpi } from '../../model/rpi';
import { mainFileOf } from '../utils/entryPoint.ts';
import { projectFilePathsMatch } from '../utils/projectFilePath.ts';

/** Когда и для какого проекта запрошен ответ с точкой входа */
export interface EntryPointTicket {
    projectId: string | undefined;
    choice: number;
    order: number;
}

/**
 * GH-401: из чего собирается PDF открытого проекта. Значение меняют человек,
 * агент, откат, переименование и другая вкладка, а ответы сервера приходят не
 * по порядку. Поэтому все изменения идут отсюда, и поздний ответ не
 * возвращает прежнее значение
 */
export class EntryPointService {
    /** Растёт с каждым выбором человека */
    private choice = 0;
    /** Порядок запросов проекта: ответ на более ранний новое значение не затирает */
    private requested = 0;
    private applied = 0;

    constructor(
        private repository: ViewModelRepository,
        private rpi: Rpi
    ) {}

    private get projects() {
        return this.repository.projectViewModelRepository;
    }

    private notices = 0;
    private shownNotice: string | null = null;

    /**
     * Сообщение о главном файле с кнопкой: предложение после загрузки и имя
     * файла после импорта. Оно висит, пока на него не ответят, поэтому новое
     * снимает прежнее. id каждый раз свой: сообщение с тем же id не
     * показалось бы, пока прежнее исчезает с экрана
     */
    showNotice = (message: string, action: ToastAction): void => {
        this.dismissNotice();
        this.notices += 1;
        this.shownNotice = `main-file-${this.notices}`;
        this.repository.toast(message, 'info', {
            id: this.shownNotice,
            sticky: true,
            action,
        });
    };

    /** Проект закрыли или PDF собирается уже из другого: сообщение было бы неправдой */
    dismissNotice = (): void => {
        if (this.shownNotice) {
            this.repository.dismissToast(this.shownNotice);
            this.shownNotice = null;
        }
    };

    /** Главный файл или null, если собираются сегменты */
    mainFile = (): string | null =>
        mainFileOf(this.projects.project(), this.projects.mode());

    isMainFile = (path: string | null | undefined): boolean =>
        projectFilePathsMatch(this.mainFile(), path);

    /** Берётся перед запросом проекта, чтобы потом узнать, не устарел ли ответ */
    ticket = (): EntryPointTicket => ({
        projectId: this.projects.project()?.projectId,
        choice: this.choice,
        order: ++this.requested,
    });

    /** Значение из ответа сервера. Устаревший ответ не применяется */
    applyFrom = (
        ticket: EntryPointTicket,
        project: { entryPoint?: string | null }
    ): void => {
        if (
            ticket.projectId !== this.projects.project()?.projectId ||
            ticket.choice !== this.choice ||
            ticket.order < this.applied
        ) {
            return;
        }
        this.applied = ticket.order;
        this.set(project.entryPoint ?? null);
    };

    /** Человек выбрал точку входа, и сервер её принял */
    choose = (entryPoint: string | null): void => {
        this.choice += 1;
        this.dismissNotice();
        this.set(entryPoint);
        // GH-421: PDF на экране собран из другого
        this.repository.ideViewModelRepository.markDocumentChanged();
    };

    /**
     * Точка входа заново с сервера: её могли сменить в другой вкладке, а
     * переименование и удаление файла меняют её на сервере. Из ответа берётся
     * только она: программа и история отмены остаются, иначе пропал бы текст,
     * набранный за это время. false, если узнать не удалось
     */
    refresh = async (): Promise<boolean> => {
        const projectId = this.projects.project()?.projectId;
        if (
            !projectId ||
            !this.repository.userViewModelRepository.isAuthenticated()
        ) {
            return false;
        }
        const ticket = this.ticket();
        const result = await this.rpi.getProjectRequest(projectId);
        if (!result.isOk) {
            return false;
        }
        this.applyFrom(ticket, result.body);
        return this.projects.project()?.projectId === projectId;
    };

    private set = (entryPoint: string | null): void => {
        const project = this.projects.project();
        if (!project || (project.entryPoint ?? null) === entryPoint) {
            return;
        }
        this.dismissNotice();
        this.projects.setProject({ ...project, entryPoint });
    };
}
