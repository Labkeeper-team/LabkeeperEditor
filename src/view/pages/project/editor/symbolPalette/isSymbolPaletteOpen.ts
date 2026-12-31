/** GH-450: открыта ли палитра символов. Спрашивает сегмент, когда теряет фокус */
export const isSymbolPaletteOpen = (): boolean =>
    document.querySelector('.symbol-palette') !== null;
