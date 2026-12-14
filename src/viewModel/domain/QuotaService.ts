import { QuotaViolation } from '../../model/rpi';
import {
    Events,
    ObserverService,
} from '../../model/service/ObserverService.ts';
import { QuotaOperation, ViewModelRepository } from '../repository';
import { logBreadcrumb } from '../utils/logBreadcrumb.ts';
import { trackEvent } from '../utils/observerContext.ts';

/**
 * GH-322: сервер отказал по квоте и ничего не сохранил. Человеку окно с тем,
 * какая квота превышена, со значением и пределом, и предложением написать в
 * поддержку, чтобы квоту подняли
 */
export class QuotaService {
    /**
     * Автосохранение повторяется на каждую правку, и окно всплывало бы после
     * каждой паузы в наборе. Для него окно показывается один раз, пока этот же
     * документ снова не сохранится. Открыть его заново можно со значка
     * сохранения
     */
    private shownUntilSaved = new Set<string>();

    constructor(
        private repository: ViewModelRepository,
        private observerService: ObserverService
    ) {}

    onQuotaExceeded = (
        operation: QuotaOperation,
        quotas: QuotaViolation[],
        /** Что сохранялось само; без него операцию начал человек, и окно нужно каждый раз */
        autosaved: string | null = null
    ): void => {
        const kinds = quotas.map((quota) => quota.kind);
        logBreadcrumb('quota', 'exceeded', { operation, kinds }, 'warning');
        trackEvent(
            this.observerService,
            this.repository,
            Events.EVENT_QUOTA_EXCEEDED,
            {
                operation,
                kinds: kinds.join(','),
                ...(quotas.length === 0 ? { unparsed: true } : {}),
            }
        );
        if (autosaved !== null) {
            if (this.shownUntilSaved.has(autosaved)) {
                return;
            }
            this.shownUntilSaved.add(autosaved);
        }
        this.repository.settingsViewModelRepository.setQuotaNotice({
            operation,
            quotas,
        });
    };

    /** Документ сохранился: следующий отказ снова покажет окно */
    onAutosaved = (autosaved: string): void => {
        this.shownUntilSaved.delete(autosaved);
    };
}
