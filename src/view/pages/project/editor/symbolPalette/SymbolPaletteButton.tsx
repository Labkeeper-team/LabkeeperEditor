import classNames from 'classnames';
import {
    type CSSProperties,
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useDispatch, useSelector, useStore } from 'react-redux';

import { controller } from '../../../../../main.tsx';
import { Events } from '../../../../../model/service/ObserverService.ts';
import { useIsMobile } from '../../../../hooks/useMobile';
import type { AppDispatch, StorageState } from '../../../../store';
import { useDictionary } from '../../../../store/selectors/translations';
import { deactivateIdeSegment } from '../ide/segments/ideSegmentDeactivate';
import { SymbolPalette } from './SymbolPalette.tsx';

/** Место нижней палитры на телефоне: последним под редактором */
export const SYMBOL_PALETTE_SLOT_ID = 'symbol-palette-slot';

const WIDTH = 360;
const GAP = 8;

/** Окно под кнопкой, а у правого края экрана левее, чтобы поместилось целиком */
function placeUnder(button: HTMLElement): CSSProperties {
    const rect = button.getBoundingClientRect();
    const top = rect.bottom + GAP;
    return {
        top,
        left: Math.max(
            GAP,
            Math.min(rect.left, window.innerWidth - WIDTH - GAP)
        ),
        width: WIDTH,
        maxHeight: window.innerHeight - top - GAP,
    };
}

/**
 * GH-450: кнопка «Ω» в шапке сегментов и файла .tex. Щелчок по коду палитру не
 * закрывает: курсор ставят в нужное место, пока она открыта
 */
export const SymbolPaletteButton = () => {
    const { title } = useSelector(useDictionary).symbol_palette;
    const dispatch = useDispatch<AppDispatch>();
    const store = useStore<StorageState>();
    const isMobile = useIsMobile();
    const [open, setOpen] = useState(false);
    const [place, setPlace] = useState<CSSProperties>({});
    const buttonRef = useRef<HTMLButtonElement>(null);
    const windowRef = useRef<HTMLDivElement>(null);
    const close = useCallback(() => setOpen(false), []);

    useLayoutEffect(() => {
        const button = buttonRef.current;
        if (!open || isMobile || !button) {
            return;
        }
        const update = () => setPlace(placeUnder(button));
        update();
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, [open, isMobile]);

    useEffect(() => {
        if (!open || isMobile) {
            return;
        }
        const onPointerDown = ({ target }: PointerEvent) => {
            if (
                target instanceof Element &&
                !windowRef.current?.contains(target) &&
                !buttonRef.current?.contains(target) &&
                !target.closest('.cm-editor')
            ) {
                close();
                // сегмент оставался активным ради вставки, а человек ушёл в другое место
                const { activeSegmentIndex } = store.getState().ide;
                if (activeSegmentIndex >= 0) {
                    deactivateIdeSegment(activeSegmentIndex, dispatch);
                }
            }
        };
        document.addEventListener('pointerdown', onPointerDown);
        return () => document.removeEventListener('pointerdown', onPointerDown);
    }, [open, isMobile, close, store, dispatch]);

    const slot = document.getElementById(SYMBOL_PALETTE_SLOT_ID);
    const palette = <SymbolPalette isMobile={isMobile} onClose={close} />;

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                className={classNames('symbol-palette-button', {
                    'symbol-palette-button--open': open,
                })}
                title={title}
                aria-label={title}
                aria-expanded={open}
                // фокус остаётся в редакторе: иначе выделение снялось бы раньше вставки
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                    if (!open) {
                        controller.trackUiEvent(
                            Events.EVENT_SYMBOL_PALETTE_OPENED
                        );
                    }
                    setOpen(!open);
                }}
            >
                Ω
            </button>
            {!open
                ? null
                : isMobile
                  ? slot && createPortal(palette, slot)
                  : createPortal(
                        <div
                            ref={windowRef}
                            className="symbol-palette-window"
                            style={place}
                        >
                            {palette}
                        </div>,
                        document.body
                    )}
        </>
    );
};
