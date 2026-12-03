import { useDispatch, useSelector } from 'react-redux';

import { AppDispatch, StorageState } from '../../../store';
import { useDictionary } from '../../../store/selectors/translations';
import { useIsProjectReadonly } from '../../../store/selectors/program';
import { setMobileView, setViewerTab } from '../../../store/slices/settings';
import { controller } from '../../../../main.tsx';
import { Events } from '../../../../model/service/ObserverService.ts';
import { SparkleIcon } from '../../../icons';

/**
 * GH-307: на телефоне стрелка в шапке PDF ведёт только к коду, и кто работает
 * одним агентом, возвращался к нему через список экранов. Кнопка рядом ведёт к агенту
 */
export const MobileAgentButton = () => {
    const dispatch = useDispatch<AppDispatch>();
    const dictionary = useSelector(useDictionary);
    const isReadonly = useSelector(useIsProjectReadonly);
    const mobileView = useSelector(
        (state: StorageState) => state.settings.mobileView
    );

    // на чужом проекте агента нет, а с экрана агента идти к нему незачем
    if (isReadonly || mobileView !== 'pdf') {
        return null;
    }

    return (
        <button
            type="button"
            className="mobile-agent-button"
            aria-label={dictionary.mobile_view.to_agent}
            title={dictionary.mobile_view.to_agent}
            onClick={() => {
                controller.trackUiEvent(Events.EVENT_MOBILE_VIEW_CHANGED, {
                    from: mobileView,
                    to: 'chat',
                    is_mobile: true,
                    source: 'viewer_header',
                });
                dispatch(setViewerTab('chat'));
                dispatch(setMobileView('chat'));
            }}
        >
            <SparkleIcon aria-hidden />
        </button>
    );
};
