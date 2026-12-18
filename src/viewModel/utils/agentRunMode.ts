import {
    Events,
    ObserverService,
} from '../../model/service/ObserverService.ts';
import { ViewModelRepository } from '../repository';
import { trackEvent } from './observerContext.ts';

/**
 * GH-358: режим «Вопрос» хранится между проектами и после входа. Гость
 * включал его случайно, а после входа или в новом проекте агент молча
 * отвечал без правок. При входе и создании проекта для агента режим
 * возвращается в «Агент»
 */
export function resetAgentRunMode(
    repository: ViewModelRepository,
    observer: ObserverService,
    source: 'sign_in' | 'new_project'
): void {
    const persistence = repository.persistenceViewModelRepository;
    if (persistence.agentRunMode() !== 'ask') {
        return;
    }
    persistence.setAgentRunMode('agent');
    trackEvent(observer, repository, Events.EVENT_AGENT_SETTINGS_CHANGED, {
        setting: 'mode',
        value: 'agent',
        source,
    });
}
