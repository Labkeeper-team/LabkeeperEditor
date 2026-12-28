import {
    PropsWithChildren,
    ReactNode,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import { createPortal } from 'react-dom';
import { DotssIcon, CloseModalIcon } from '../../icons';

import './style.scss';
import classNames from 'classnames';
import { useHotkeys } from 'react-hotkeys-hook';
import { useIsMobile } from '../../hooks/useMobile';
import { DropdownCloseContext } from './context';
import { useHoverIntentClose } from '../../hooks/useHoverIntentClose';
import { opensUpward } from '../../utils/dropdownDirection.ts';

/** Зазор между меню и краем колонки, которая его обрезает */
const MENU_EDGE_GAP = 8;

/** Ближайший предок, который обрезает содержимое по горизонтали */
function horizontalClipOf(element: HTMLElement): HTMLElement | null {
    for (
        let parent = element.parentElement;
        parent && parent !== document.body;
        parent = parent.parentElement
    ) {
        if (getComputedStyle(parent).overflowX !== 'visible') {
            return parent;
        }
    }
    return null;
}

/** Ближайший предок, который обрезает содержимое по вертикали */
function verticalClipOf(element: HTMLElement): HTMLElement | null {
    for (
        let parent = element.parentElement;
        parent && parent !== document.body;
        parent = parent.parentElement
    ) {
        if (getComputedStyle(parent).overflowY !== 'visible') {
            return parent;
        }
    }
    return null;
}

/** Меню стоит под кнопкой на этом расстоянии от верха её обёртки, как в style.scss */
const MENU_TOP_OFFSET = 24;

type FixedPlacement = { top: number; right: number; maxHeight: number };

const samePlacement = (a: FixedPlacement | null, b: FixedPlacement | null) =>
    a === b ||
    (a !== null &&
        b !== null &&
        a.top === b.top &&
        a.right === b.right &&
        a.maxHeight === b.maxHeight);

/**
 * GH-311: меню в колонке редактора, а колонка прокручивается и обрезает его.
 * При длинном списке ошибок колонка низкая, и меню параметров проекта уходило
 * под панель ошибок, а в колонке появлялась вторая прокрутка. Если меню не
 * помещается в колонку, оно встаёт поверх страницы на том же месте, а высоту
 * ему ограничивает окно: остальное прокручивается внутри меню. GH-437: у
 * нижнего края окна меню обрезалось колонкой, теперь оно растёт вверх, если
 * сверху места больше
 */
function fixedPlacementFor(
    root: HTMLElement,
    menu: HTMLElement
): FixedPlacement | null {
    const rootRect = root.getBoundingClientRect();
    const top = rootRect.top + MENU_TOP_OFFSET;
    const clip = verticalClipOf(root);
    const limit = clip
        ? Math.min(clip.getBoundingClientRect().bottom, window.innerHeight)
        : window.innerHeight;
    if (top + menu.scrollHeight <= limit - MENU_EDGE_GAP) {
        return null;
    }
    const right = document.documentElement.clientWidth - rootRect.right;
    const screen = {
        top: MENU_EDGE_GAP,
        bottom: window.innerHeight - MENU_EDGE_GAP,
    };
    if (opensUpward({ top, bottom: rootRect.top }, menu.scrollHeight, screen)) {
        const maxHeight = rootRect.top - screen.top;
        return {
            top: rootRect.top - Math.min(menu.scrollHeight, maxHeight),
            right,
            maxHeight,
        };
    }
    return { top, right, maxHeight: screen.bottom - top };
}

/**
 * GH-236: меню прижато правым краем к кнопке и растёт влево. Колонка
 * редактора с открытым менеджером файлов уже меню, и его левый край уходил
 * под обрезку колонки. Сколько места до её левого края, столько меню и
 * может занять, в пикселях раскладки: под масштабом окна они меньше экранных
 */
function availableMenuWidth(root: HTMLElement): number {
    const rootRect = root.getBoundingClientRect();
    const scale = root.offsetWidth > 0 ? rootRect.width / root.offsetWidth : 1;
    const clip = horizontalClipOf(root);
    const left = clip ? clip.getBoundingClientRect().left : 0;
    return (rootRect.right - left) / (scale || 1) - MENU_EDGE_GAP;
}

export const DropdownMenu = (
    props: PropsWithChildren<{
        icon?: ReactNode;
        inherit?: boolean;
        containerClassname?: string;
        clickable?: boolean;
        fullScreenOnMobile?: boolean;
        /** GH-401: меню просят открыть со стороны, например из сообщения */
        openRequested?: boolean;
        onOpenRequestHandled?: () => void;
    }>
) => {
    const [showMenu, setShowMenu] = useState(false);
    const { openRequested = false, onOpenRequestHandled } = props;
    // просьба открыть меню приходит пропом: состояние меняем прямо в рендере, а
    // эффект только сообщает, что просьба выполнена
    const [seenRequest, setSeenRequest] = useState(false);
    if (openRequested !== seenRequest) {
        setSeenRequest(openRequested);
        if (openRequested) {
            setShowMenu(true);
        }
    }
    useEffect(() => {
        if (openRequested) {
            onOpenRequestHandled?.();
        }
    }, [openRequested, onOpenRequestHandled]);
    const [widthOfStopDefaulKistener, setWidth] = useState(0);
    const ref = useRef<HTMLDivElement>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const fullscreenRef = useRef<HTMLDivElement>(null);
    const isMobile = useIsMobile();
    const useFullScreen = Boolean(props.fullScreenOnMobile && isMobile);

    useEffect(() => {
        if (showMenu && ref.current && !widthOfStopDefaulKistener) {
            setWidth(ref.current.clientWidth);
        }
    }, [showMenu, widthOfStopDefaulKistener]);

    useEffect(() => {
        if (!showMenu || !useFullScreen) {
            return;
        }

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        return () => {
            document.body.style.overflow = previousOverflow;
        };
    }, [showMenu, useFullScreen]);

    useEffect(() => {
        if (!showMenu) {
            return;
        }

        const onPointerDown = (event: PointerEvent) => {
            const target = event.target as Node;
            if (
                rootRef.current?.contains(target) ||
                fullscreenRef.current?.contains(target)
            ) {
                return;
            }
            setShowMenu(false);
        };

        document.addEventListener('pointerdown', onPointerDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
        };
    }, [showMenu]);

    const { scheduleClose, cancelClose } = useHoverIntentClose(() =>
        setShowMenu(false)
    );

    const onHide = () => {
        cancelClose();
        setShowMenu(false);
    };

    const isMenuVisible = showMenu && props.children;
    const isPopover = Boolean(isMenuVisible) && !useFullScreen;
    const [constrainedWidth, setConstrainedWidth] = useState<number | null>(
        null
    );
    // номер замера: окно или колонка поменяли ширину, пока меню открыто
    const [measureTick, setMeasureTick] = useState(0);
    const [fixedPlacement, setFixedPlacement] = useState<FixedPlacement | null>(
        null
    );

    // до отрисовки: меню, которое не влезает, сразу появляется суженным.
    // Замер идёт без ограничения: его сбрасывает тот же рендер, что заказал замер
    useLayoutEffect(() => {
        const root = rootRef.current;
        const menu = ref.current;
        if (!isPopover || !root || !menu) {
            setConstrainedWidth(null);
            return;
        }
        const available = Math.floor(availableMenuWidth(root));
        setConstrainedWidth(menu.offsetWidth > available ? available : null);
    }, [isPopover, measureTick]);

    // по высоте меряем после ширины: суженное меню выше
    useLayoutEffect(() => {
        const root = rootRef.current;
        const menu = ref.current;
        if (!isPopover || !root || !menu) {
            setFixedPlacement(null);
            return;
        }
        const next = fixedPlacementFor(root, menu);
        setFixedPlacement((current) =>
            samePlacement(current, next) ? current : next
        );
    }, [isPopover, measureTick, constrainedWidth]);

    // поверх страницы меню не едет вместе с колонкой: прокрутка снаружи меню ставит его заново
    const isFixed = fixedPlacement !== null;
    useEffect(() => {
        const root = rootRef.current;
        if (!isPopover || !isFixed || !root) {
            return;
        }
        const follow = (event: Event) => {
            if (
                event.target instanceof Node &&
                ref.current?.contains(event.target)
            ) {
                return;
            }
            const menu = ref.current;
            if (menu) {
                const next = fixedPlacementFor(root, menu);
                setFixedPlacement((current) =>
                    samePlacement(current, next) ? current : next
                );
            }
        };
        document.addEventListener('scroll', follow, true);
        return () => document.removeEventListener('scroll', follow, true);
    }, [isPopover, isFixed]);

    // GH-254: окно сузили при открытом меню, и оно оставалось прежней ширины,
    // а левый край уходил под обрезку колонки. Меряем заново на каждое изменение
    useEffect(() => {
        const root = rootRef.current;
        if (!isPopover || !root) {
            return;
        }
        const remeasure = () => {
            setConstrainedWidth(null);
            setMeasureTick((tick) => tick + 1);
        };
        window.addEventListener('resize', remeasure);
        const clip = horizontalClipOf(root);
        const observer =
            clip && typeof ResizeObserver !== 'undefined'
                ? new ResizeObserver(remeasure)
                : null;
        if (clip) {
            observer?.observe(clip);
        }
        return () => {
            window.removeEventListener('resize', remeasure);
            observer?.disconnect();
        };
    }, [isPopover]);

    useHotkeys(
        'esc',
        () => {
            if (!showMenu) {
                return;
            }
            onHide();
        },
        { enableOnFormTags: true }
    );

    const menuContent = (
        <DropdownCloseContext.Provider value={onHide}>
            <div
                ref={ref}
                className={classNames(
                    'dropdown-menu-content-container',
                    useFullScreen &&
                        'dropdown-menu-content-container--fullscreen',
                    constrainedWidth !== null &&
                        'dropdown-menu-content-container--constrained',
                    fixedPlacement !== null &&
                        'dropdown-menu-content-container--fixed',
                    props.containerClassname
                )}
                style={{
                    ...(constrainedWidth !== null
                        ? { maxWidth: constrainedWidth }
                        : {}),
                    ...(fixedPlacement !== null
                        ? {
                              top: fixedPlacement.top,
                              right: fixedPlacement.right,
                              maxHeight: fixedPlacement.maxHeight,
                          }
                        : {}),
                }}
            >
                {props.children}
            </div>
        </DropdownCloseContext.Provider>
    );

    const fullscreenOverlay =
        isMenuVisible && useFullScreen ? (
            <div ref={fullscreenRef} className="dropdown-menu-fullscreen">
                <div className="dropdown-menu-fullscreen__header">
                    <button
                        type="button"
                        className="dropdown-menu-fullscreen__close"
                        onClick={(event) => {
                            event.stopPropagation();
                            onHide();
                        }}
                        aria-label="Close"
                    >
                        <CloseModalIcon />
                    </button>
                </div>
                {menuContent}
            </div>
        ) : null;

    return (
        <div
            ref={rootRef}
            // GH-303: уход курсора закрывает меню не сразу, вернулся за 300 мс и меню на месте
            onMouseLeave={useFullScreen ? undefined : scheduleClose}
            onMouseEnter={useFullScreen ? undefined : cancelClose}
            style={{ position: 'relative' }}
        >
            <div
                style={{
                    position: 'absolute',
                    right: 0,
                    height: 40,
                    width:
                        isMenuVisible && props.children && !useFullScreen
                            ? widthOfStopDefaulKistener
                            : undefined,
                }}
            ></div>
            <div
                className={classNames('dropdown-menu-container', {
                    active: isMenuVisible && !props.inherit && !useFullScreen,
                    'active-inherit':
                        isMenuVisible && props.inherit && !useFullScreen,
                })}
                onClick={() => {
                    if (props.clickable === undefined || props.clickable) {
                        cancelClose();
                        setShowMenu(!showMenu);
                    }
                }}
            >
                {props.icon ? props.icon : <DotssIcon />}
            </div>
            {isMenuVisible
                ? useFullScreen
                    ? createPortal(fullscreenOverlay, document.body)
                    : menuContent
                : null}
        </div>
    );
};
