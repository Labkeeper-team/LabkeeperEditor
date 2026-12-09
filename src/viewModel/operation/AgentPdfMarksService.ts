import { ViewModelRepository } from '../repository';
import {
    Events,
    ObserverService,
} from '../../model/service/ObserverService.ts';
import type { HunkMarks } from '../../model/domain.ts';
import type { Rpi } from '../../model/rpi';
import { trackEvent } from '../utils/observerContext.ts';
import { agentChangeRanges } from '../utils/agentChangeRanges.ts';
import { retryWhileLocked } from '../utils/retryWhileLocked.ts';
import type { ProgramEditorService } from './ProgramEditorService.ts';

/** Кто открывает правку в редакторе: тот же переход, что из чата */
export type AgentChangeNavigator = Pick<
    ProgramEditorService,
    'navigateToAgentChange'
>;

/** navigation/hunks: для PDF на экране мест у сервера нет, нужна новая сборка */
const HTTP_GONE = 410;

/** Места правок, о которых уже спрашивали для этого PDF, остаются прежними, новые берутся из ответа */
const keepKnownMarks = (
    known: HunkMarks,
    answer: HunkMarks,
    knownIds: Set<string>
): HunkMarks => ({
    pdfUri: answer.pdfUri,
    marks: [
        ...known.marks,
        ...answer.marks.filter((mark) => !knownIds.has(mark.hunkId)),
    ],
});

/**
 * GH-190: правки агента отмечаются зелёным поверх PDF. Места всех правок
 * отдаёт сервер одним запросом. Спрашиваем после каждой сборки, при входе в
 * проект и после прогона агента. Принятая или откаченная правка пропадает из
 * отметок без запроса. Ошибку человеку не показываем: отметок просто нет, а
 * в аналитику уходит событие
 */
export class AgentPdfMarksService {
    /**
     * Места правок в PDF на экране и id правок, о которых уже спросили.
     * GH-323: место правки в собранном PDF не меняется, пока PDF тот же. Сервер
     * считает места по текущей программе, и после отклонения соседней правки
     * или сдвига строк он ставил отметку на чужой сегмент старого PDF
     */
    private fetched: {
        pdfUri: string;
        hunkIds: Set<string>;
        marks: HunkMarks;
    } | null = null;
    private running: Promise<void> = Promise.resolve();
    private queued: Promise<void> | null = null;

    constructor(
        private repository: ViewModelRepository,
        private rpi: Rpi,
        private observerService: ObserverService,
        private changeNavigator: AgentChangeNavigator
    ) {}

    /**
     * Звать при любой смене PDF, правок или прогона агента. Вызовы во время
     * запроса склеиваются в один следующий
     */
    refresh = (): Promise<void> => {
        if (this.queued) {
            return this.queued;
        }
        const run = this.running.then(() => {
            this.queued = null;
            return this.refreshOnce();
        });
        this.queued = run;
        this.running = run.catch(() => undefined);
        return run;
    };

    /** Настройка агента: скрытые отметки не рисуются и не запрашиваются */
    setHidden = async (hidden: boolean): Promise<void> => {
        this.repository.persistenceViewModelRepository.setAgentPdfMarksHidden(
            hidden
        );
        trackEvent(
            this.observerService,
            this.repository,
            Events.EVENT_AGENT_SETTINGS_CHANGED,
            { setting: 'pdf_marks_hidden', value: hidden }
        );
        await this.refresh();
    };

    /**
     * Щелчок по отметке в PDF открывает правку в редакторе, с первой её
     * строки. Правку могли принять, пока отметка ещё на экране: тогда ничего
     */
    openChange = async (hunkId: string): Promise<boolean> => {
        const range = agentChangeRanges(
            this.repository.ideViewModelRepository.hunks(),
            this.currentSegments()
        ).find((item) => item.hunkId === hunkId);
        if (!range) {
            return false;
        }
        return this.changeNavigator.navigateToAgentChange({
            segmentIndex: range.file ? -1 : (range.segmentId ?? 0) - 1,
            line: range.startLine,
            file: range.file,
            source: 'pdf_mark',
        });
    };

    private currentSegments = () =>
        this.repository.projectViewModelRepository.currentProgram()?.segments ??
        [];

    /** Отмечать можно то же, к чему ведёт навигация: свой LaTeX-проект, собранный в PDF */
    private projectToMark = (): {
        projectId: string;
        pdfUri: string;
    } | null => {
        const projects = this.repository.projectViewModelRepository;
        const projectId = projects.project()?.projectId;
        const pdfUri = projects.pdfUri();
        if (
            this.repository.persistenceViewModelRepository.agentPdfMarksHidden() ||
            !this.repository.userViewModelRepository.isAuthenticated() ||
            projects.projectIsReadonly() ||
            projects.mode() !== 'latex' ||
            !projectId ||
            !pdfUri
        ) {
            return null;
        }
        return { projectId, pdfUri };
    };

    /** Места тех правок, что ещё не приняты и не откачены */
    private publish = (): void => {
        const fetched = this.fetched;
        const ids = new Set(
            this.repository.ideViewModelRepository
                .hunks()
                .map((hunk) => hunk.id)
        );
        this.repository.ideViewModelRepository.setAgentPdfMarks(
            fetched
                ? {
                      pdfUri: fetched.marks.pdfUri,
                      marks: fetched.marks.marks.filter((mark) =>
                          ids.has(mark.hunkId)
                      ),
                  }
                : null
        );
    };

    private refreshOnce = async (): Promise<void> => {
        const target = this.projectToMark();
        if (!target) {
            this.fetched = null;
            this.publish();
            return;
        }
        const hunks = this.repository.ideViewModelRepository.hunks();
        const ids = hunks.map((hunk) => hunk.id);
        const fetched =
            this.fetched?.pdfUri === target.pdfUri ? this.fetched : null;
        // те же правки или часть их для того же PDF: места уже известны
        const known =
            fetched !== null && ids.every((id) => fetched.hunkIds.has(id));
        // удаления, параметры и новые файлы в PDF не видны: спрашивать не о чем
        const nothingToMark =
            agentChangeRanges(hunks, this.currentSegments()).length === 0;
        // во время прогона проект занят и PDF вот-вот сменится: спрашиваем после него
        const requestState =
            this.repository.chatViewModelRepository.requestState();
        const agentRunning =
            requestState === 'connecting' || requestState === 'running';
        if (known || nothingToMark || agentRunning) {
            this.publish();
            return;
        }

        const ide = this.repository.ideViewModelRepository;
        ide.setAgentPdfMarksLoading(true);
        let result;
        try {
            // сразу после прогона агента сервер ещё держит сессию LaTeX и отвечает 423
            result = await retryWhileLocked(() =>
                this.rpi.hunkMarksRequest(target.projectId)
            );
        } finally {
            ide.setAgentPdfMarksLoading(false);
        }
        const projects = this.repository.projectViewModelRepository;
        // пока шёл запрос, сменился проект или PDF: этот ответ уже ни к чему
        if (
            projects.pdfUri() !== target.pdfUri ||
            projects.project()?.projectId !== target.projectId
        ) {
            return;
        }
        if (!result.isOk || !result.body) {
            trackEvent(
                this.observerService,
                this.repository,
                Events.EVENT_PDF_HUNK_REQUEST_FAILED,
                { code: result.code }
            );
            // GH-323: 410 значит, что для PDF на экране сервер мест не посчитает:
            // собранного документа у него нет (так же он может отвечать, когда
            // программа с тех пор менялась). Известные места в этом PDF верны и
            // дальше, а о тех же правках до новой сборки не спрашиваем
            this.fetched =
                result.code === HTTP_GONE
                    ? {
                          pdfUri: target.pdfUri,
                          hunkIds: new Set([
                              ...ids,
                              ...(fetched?.hunkIds ?? []),
                          ]),
                          marks: fetched?.marks ?? {
                              pdfUri: target.pdfUri,
                              marks: [],
                          },
                      }
                    : null;
            this.publish();
            return;
        }
        this.fetched = {
            pdfUri: target.pdfUri,
            // сервер мог прислать места правок, которых клиент ещё не знает: они тоже известны
            hunkIds: new Set([
                ...ids,
                ...(fetched?.hunkIds ?? []),
                ...result.body.marks.map((mark) => mark.hunkId),
            ]),
            marks: fetched
                ? keepKnownMarks(fetched.marks, result.body, fetched.hunkIds)
                : result.body,
        };
        this.publish();
    };
}
