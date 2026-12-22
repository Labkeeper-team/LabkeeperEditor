/* eslint-disable react-hooks/exhaustive-deps */
import { Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { Header } from '../header';
import { InterfaceTour } from '../tour';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setIsFileDraggedToFileManager } from '../../store/slices/settings';
import { AppDispatch, StorageState } from '../../store';
import { StartupFailureScreen } from '../startupFailure';
import { Routes } from '../../../viewModel/routes.ts';
import { OpenParams } from '../../../model/domain.ts';

import './style.scss';
import {
    useIsDraggedToFileManager,
    useIsProjectReadonly,
} from '../../store/selectors/program';
import { controller } from '../../../main.tsx';
import { Events } from '../../../model/service/ObserverService.ts';
import classNames from 'classnames';
import { VIEWPORT_RESCALE_EVENT } from '../../hooks/viewportScale';

let loaded = false;

export const BaseLayout = () => {
    const dispatch = useDispatch<AppDispatch>();
    const [searchParams] = useSearchParams();
    const location = useLocation();
    const state = searchParams.get('state') || '';
    const code = searchParams.get('code') || '';
    const dragCounter = useRef(0);
    const captcha = searchParams.get('captcha') || undefined;
    const isLandingPage =
        location.pathname === Routes.Tokens || location.pathname === Routes.Pay;
    const open = (searchParams.get('open') as OpenParams) || undefined;
    const example = searchParams.get('example') ?? undefined;

    /*
    GLOBAL STATE
     */
    const isReadonly = useSelector(useIsProjectReadonly);
    const isDragging = useSelector(useIsDraggedToFileManager);
    const startupFailed = useSelector(
        (state: StorageState) => state.settings.startupFailure !== null
    );

    /*
    Логика перетаскивания файлов
     */
    const handleDrageEnd = useCallback(() => {
        dragCounter.current = 0;
        dispatch(setIsFileDraggedToFileManager(false));
    }, [dispatch, dragCounter]);
    const handleDragOver = useCallback(
        (e) => {
            e.preventDefault();
            if (!isDragging) {
                dispatch(setIsFileDraggedToFileManager(true));
            }
        },
        [dispatch, isDragging]
    );
    const handleDragEnter = useCallback(
        (e) => {
            e.preventDefault();
            dragCounter.current += 1;
            dispatch(setIsFileDraggedToFileManager(true));
        },
        [dispatch, dragCounter]
    );
    const handleDragLeave = useCallback(
        (e) => {
            e.preventDefault();
            dragCounter.current -= 1;
            if (dragCounter.current === 0) {
                dispatch(setIsFileDraggedToFileManager(false));
            }
        },
        [dispatch, dragCounter]
    );

    useEffect(() => {
        if (!loaded) {
            if (location.pathname.includes(Routes.CodePage)) {
                dispatch(
                    controller.onAppEnterWithOauthCodeRequest({
                        code: code,
                        state: state,
                    })
                );
            } else {
                dispatch(
                    controller.onAppEnterRequest({
                        captcha,
                        open,
                        example,
                    })
                );
            }
            loaded = true;
        }
    }, [dispatch]);

    useEffect(() => {
        const cls = 'tokens-route';
        if (isLandingPage) {
            document.documentElement.classList.add(cls);
            document.body.classList.add(cls);
        } else {
            document.documentElement.classList.remove(cls);
            document.body.classList.remove(cls);
        }
        return () => {
            document.documentElement.classList.remove(cls);
            document.body.classList.remove(cls);
        };
    }, [isLandingPage]);

    useLayoutEffect(() => {
        window.dispatchEvent(new Event(VIEWPORT_RESCALE_EVENT));
    }, [location.pathname]);

    useEffect(() => {
        controller.trackUiEvent(Events.EVENT_PAGE_VIEWED, {
            path: location.pathname,
        });
    }, [location.pathname]);

    return (
        <div
            className="layout-root"
            onDragEnter={isReadonly ? undefined : handleDragEnter}
            onDrop={isReadonly ? undefined : handleDrageEnd}
            onDragEnd={isReadonly ? undefined : handleDrageEnd}
            onDragLeave={isReadonly ? undefined : handleDragLeave}
            onDragOver={isReadonly ? undefined : handleDragOver}
        >
            <Header />
            <div
                className={classNames('layout-outlet-container', {
                    'layout-outlet-container--landing': isLandingPage,
                })}
            >
                {/* GH-398: без данных пользователя страница не загрузится, вместо неё «Повторить» */}
                {startupFailed ? <StartupFailureScreen /> : <Outlet />}
            </div>
            <InterfaceTour />
        </div>
    );
};
