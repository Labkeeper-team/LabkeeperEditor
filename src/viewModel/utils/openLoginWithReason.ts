import {
    Events,
    ObserverService,
} from '../../model/service/ObserverService.ts';
import { LoginReason, ViewModelRepository } from '../repository';
import { trackEvent } from './observerContext.ts';

/**
 * GH-224: гостю нужен вход, и окно входа открывается само. В окне сказано
 * зачем, а событие auth_modal_opened несёт reason ровно тогда, когда этот
 * текст показан. Причина ставится раньше окна, чтобы оно открылось уже с ней
 */
export const openLoginWithReason = (
    observer: ObserverService,
    repository: ViewModelRepository,
    source: string,
    reason: LoginReason
): void => {
    repository.authViewModelRepository.setLoginReason(reason);
    trackEvent(observer, repository, Events.EVENT_AUTH_MODAL_OPENED, {
        source,
        reason,
    });
    repository.authViewModelRepository.setCurrentView('login');
};
