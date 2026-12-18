import classNames from 'classnames';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';

import { useDictionary } from '../../../store/selectors/translations';
import {
    useIsProjectReadonly,
    useMobileView,
} from '../../../store/selectors/program';
import { AppDispatch, StorageState } from '../../../store';
import { setMobileView, setViewerTab } from '../../../store/slices/settings';
import { MobileView } from '../../../store/slices';
import { controller } from '../../../../main.tsx';
import { Events } from '../../../../model/service/ObserverService.ts';
import { useIsMobile } from '../../../hooks/useMobile';

import './style.scss';

/** Показать экран: событие, вкладка общей колонки чата и PDF и сам экран */
function showView(dispatch: AppDispatch, id: MobileView, from: MobileView) {
    if (id !== from) {
        controller.trackUiEvent(Events.EVENT_MOBILE_VIEW_CHANGED, {
            from,
            to: id,
            is_mobile: true,
        });
    }
    if (id === 'files') {
        dispatch(controller.onFolderButtonClickedRequest());
    }
    // чат и результат делят одну колонку, поэтому синхронизируем таб внутри неё
    if (id === 'chat' || id === 'pdf') {
        dispatch(setViewerTab(id === 'chat' ? 'chat' : 'pdf'));
    }
    dispatch(setMobileView(id));
}

/**
 * GH-365: гостю файлы недоступны. Окно входа открывается, а экран остаётся
 * прежним: пустой менеджер файлов под окном был тупиком
 */
function showFiles(
    dispatch: AppDispatch,
    authenticated: boolean,
    from: MobileView
) {
    if (authenticated) {
        showView(dispatch, 'files', from);
    } else {
        dispatch(controller.onFolderButtonClickedRequest());
    }
}

export const MobileViewSwitcher = () => {
    const dispatch = useDispatch<AppDispatch>();
    const location = useLocation();
    const dictionary = useSelector(useDictionary);
    const mobileView = useSelector(useMobileView);
    const isReadonly = useSelector(useIsProjectReadonly);
    const userKnown = useSelector((state: StorageState) => state.user.known);
    const isAuthenticated = useSelector(
        (state: StorageState) => state.user.isAuthenticated
    );
    const isMobile = useIsMobile();
    const [open, setOpen] = useState(false);
    const barRef = useRef<HTMLDivElement>(null);
    // GH-365: «Файлы», выбранные до ответа сервера о пользователе. Гость это
    // или вошедший, ещё неизвестно, и выбор выполняется, когда ответ придёт
    const filesPending = useRef(false);

    useEffect(() => {
        if (!userKnown || !filesPending.current) {
            return;
        }
        filesPending.current = false;
        showFiles(dispatch, isAuthenticated, mobileView);
    }, [userKnown, isAuthenticated, mobileView, dispatch]);

    const isProjectPage = location.pathname.startsWith('/project/');

    useEffect(() => {
        if (!open) {
            return;
        }

        const onPointerDown = (event: PointerEvent) => {
            if (!barRef.current?.contains(event.target as Node)) {
                setOpen(false);
            }
        };

        document.addEventListener('pointerdown', onPointerDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
        };
    }, [open]);

    if (!isMobile || !isProjectPage) {
        return null;
    }

    // GH-279: агентского режима на телефоне нет, экранов всегда четыре
    const views = [
        { id: 'files' as const, label: dictionary.mobile_view.files },
        { id: 'editor' as const, label: dictionary.mobile_view.editor },
        { id: 'pdf' as const, label: dictionary.mobile_view.pdf },
        // на чужом проекте чата нет, как нет и вкладки в правой колонке
        ...(isReadonly
            ? []
            : [{ id: 'chat' as const, label: dictionary.mobile_view.chat }]),
    ];

    const currentView = views.find((view) => view.id === mobileView);

    const onSelectView = (id: MobileView) => {
        setOpen(false);
        filesPending.current = id === 'files' && !userKnown;
        if (filesPending.current) {
            return;
        }
        if (id === 'files') {
            showFiles(dispatch, isAuthenticated, mobileView);
            return;
        }
        showView(dispatch, id, mobileView);
    };

    return (
        <div className="mobile-view-switcher-bar" ref={barRef}>
            <button
                type="button"
                className="mobile-view-switcher-bar__toggle"
                aria-expanded={open}
                onClick={() => setOpen((value) => !value)}
            >
                <span className="mobile-view-switcher-bar__label">
                    {currentView?.label ?? dictionary.mobile_view.editor}
                </span>
                <span
                    className={classNames('mobile-view-switcher-bar__chevron', {
                        'mobile-view-switcher-bar__chevron--open': open,
                    })}
                    aria-hidden
                />
            </button>
            {open ? (
                <div
                    className="mobile-view-switcher-bar__options"
                    role="listbox"
                >
                    {views.map(({ id, label }) => (
                        <button
                            key={id}
                            type="button"
                            role="option"
                            aria-selected={currentView?.id === id}
                            className={classNames(
                                'mobile-view-switcher-bar__option',
                                {
                                    'mobile-view-switcher-bar__option--active':
                                        currentView?.id === id,
                                }
                            )}
                            onClick={() => onSelectView(id)}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            ) : null}
        </div>
    );
};
