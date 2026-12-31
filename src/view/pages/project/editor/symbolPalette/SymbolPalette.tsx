import classNames from 'classnames';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { controller } from '../../../../../main.tsx';
import { Events } from '../../../../../model/service/ObserverService.ts';
import {
    LATEX_SYMBOLS,
    type LatexSymbol,
    latexSymbolById,
    searchLatexSymbols,
    SYMBOL_GROUPS,
    type SymbolGroup,
} from '../../../../../viewModel/utils/latexSymbols.ts';
import { CloseIcon } from '../../../../icons';
import type { AppDispatch, StorageState } from '../../../../store';
import { useIsEditingLocked } from '../../../../store/selectors/program';
import { useDictionary } from '../../../../store/selectors/translations';
import { addRecentSymbol } from '../../../../store/slices/persistence';
import { resetLockedViewportScrollAfterFocus } from '../../../../utils/resetLockedViewportScroll';
import { deactivateIdeSegment } from '../ide/segments/ideSegmentDeactivate';
import { insertSymbol } from './insertSymbol.ts';
import { usePaletteTarget } from './usePaletteTarget.ts';
import './style.scss';

/** x^{n} и x_{n} в клетке стоят степенью и индексом */
const Preview = ({ text }: { text: string }) =>
    text
        .split(/([_^]\{[^}]*\})/)
        .map((part, index) =>
            part.startsWith('^{') ? (
                <sup key={index}>{part.slice(2, -1)}</sup>
            ) : part.startsWith('_{') ? (
                <sub key={index}>{part.slice(2, -1)}</sub>
            ) : (
                part
            )
        );

/**
 * GH-450: палитра символов LaTeX. На компьютере окно под кнопкой «Ω», на
 * телефоне нижняя часть экрана: она стоит под редактором, а не поверх него,
 * и строка, в которую вставляют, остаётся видна
 */
export const SymbolPalette = ({
    isMobile,
    onClose,
}: {
    isMobile: boolean;
    onClose: () => void;
}) => {
    const dispatch = useDispatch<AppDispatch>();
    const dictionary = useSelector(useDictionary);
    const texts = dictionary.symbol_palette;
    const language = useSelector(
        (state: StorageState) => state.persistence.language
    );
    const recent = useSelector(
        (state: StorageState) => state.persistence.recentSymbols
    );
    const isEditingLocked = useSelector(useIsEditingLocked);
    const { target, getView } = usePaletteTarget();
    const [group, setGroup] = useState<SymbolGroup>('templates');
    const [query, setQuery] = useState('');
    const searchRef = useRef<HTMLInputElement>(null);

    // на телефоне поиск открыл бы клавиатуру раньше, чем человек увидел символы
    useEffect(() => {
        if (!isMobile) {
            searchRef.current?.focus();
        }
    }, [isMobile]);

    // клавиатура закрывается, редактор стал ниже: строка с курсором остаётся на виду
    useEffect(() => {
        if (!isMobile) {
            return;
        }
        getView()?.contentDOM.blur();
        const frame = requestAnimationFrame(() => {
            getView()?.dispatch({ scrollIntoView: true });
            resetLockedViewportScrollAfterFocus();
        });
        return () => cancelAnimationFrame(frame);
    }, [isMobile, getView]);

    const insert = (symbol: LatexSymbol, source: string) => {
        if (isEditingLocked) {
            dispatch(controller.onBlockedEditAttemptRequest());
            return;
        }
        const view = getView();
        if (!view) {
            return;
        }
        insertSymbol(view, symbol, target === 'md');
        dispatch(addRecentSymbol(symbol.id));
        controller.trackUiEvent(Events.EVENT_SYMBOL_INSERTED, {
            symbol: symbol.id,
            group: symbol.group,
            source,
        });
        // на телефоне фокус открыл бы клавиатуру поверх палитры. Шаблон заполняют
        // с неё, поэтому с ним палитра уступает место
        if (!isMobile) {
            view.focus();
        } else if (symbol.group === 'templates') {
            view.focus();
            onClose();
        }
    };

    // сегмент оставался активным ради вставки: без палитры он как любой другой без фокуса
    const activeSegment = useSelector(
        (state: StorageState) => state.ide.activeSegmentIndex
    );
    const closeAndLeave = () => {
        onClose();
        if (activeSegment >= 0) {
            deactivateIdeSegment(activeSegment, dispatch);
        }
    };

    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.stopPropagation();
            getView()?.focus();
            onClose();
        }
    };

    const found = searchLatexSymbols(query);
    const isSearching = query.trim() !== '';
    const shown = isSearching
        ? found
        : LATEX_SYMBOLS.filter((symbol) => symbol.group === group);
    const recentSymbols = recent
        .map(latexSymbolById)
        .filter((symbol) => symbol !== undefined);

    const cell = (symbol: LatexSymbol, source: string) => {
        const isTemplate = symbol.group === 'templates' && source !== 'recent';
        const [name] = symbol.names[language];
        return (
            <button
                key={symbol.id}
                type="button"
                className={classNames('symbol-palette__item', {
                    'symbol-palette__item--template': isTemplate,
                })}
                title={
                    symbol.group === 'templates'
                        ? name
                        : `${symbol.code}, ${name}`
                }
                aria-label={name}
                disabled={!target}
                onClick={() => insert(symbol, source)}
            >
                <span className="symbol-palette__preview" aria-hidden>
                    <Preview text={symbol.preview} />
                </span>
                {isTemplate ? (
                    <span className="symbol-palette__name">{name}</span>
                ) : null}
            </button>
        );
    };

    return (
        <div
            className={classNames('symbol-palette', {
                'symbol-palette--sheet': isMobile,
            })}
            role="dialog"
            aria-label={texts.title}
            onKeyDown={onKeyDown}
        >
            <div className="symbol-palette__top">
                <input
                    ref={searchRef}
                    className="symbol-palette__search"
                    type="text"
                    value={query}
                    placeholder={texts.search}
                    aria-label={texts.search}
                    enterKeyHint="done"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                            event.preventDefault();
                            if (found[0]) {
                                insert(found[0], 'enter');
                            }
                        }
                    }}
                />
                {isMobile ? (
                    <button
                        type="button"
                        className="symbol-palette__close"
                        aria-label={texts.close}
                        onClick={closeAndLeave}
                    >
                        <CloseIcon />
                    </button>
                ) : null}
            </div>
            {target ? null : (
                <div className="symbol-palette__note" role="status">
                    {texts.need_cursor}
                </div>
            )}
            {isSearching ? null : (
                <>
                    {recentSymbols.length ? (
                        <>
                            <div className="symbol-palette__caption">
                                {texts.recent}
                            </div>
                            <div className="symbol-palette__recent">
                                {recentSymbols.map((symbol) =>
                                    cell(symbol, 'recent')
                                )}
                            </div>
                        </>
                    ) : null}
                    <div className="symbol-palette__tabs" role="tablist">
                        {SYMBOL_GROUPS.map((name) => (
                            <button
                                key={name}
                                type="button"
                                role="tab"
                                aria-selected={name === group}
                                className="symbol-palette__tab"
                                onClick={() => setGroup(name)}
                            >
                                {texts.groups[name]}
                            </button>
                        ))}
                    </div>
                </>
            )}
            <div
                className="symbol-palette__list"
                role={isSearching ? undefined : 'tabpanel'}
            >
                {shown.length ? (
                    shown.map((symbol) =>
                        cell(symbol, isSearching ? 'search' : 'tab')
                    )
                ) : (
                    <div className="symbol-palette__empty">{texts.nothing}</div>
                )}
            </div>
        </div>
    );
};
