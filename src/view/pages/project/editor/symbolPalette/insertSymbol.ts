import type { EditorView } from '@codemirror/view';

import {
    expandTemplate,
    planSymbolInsertion,
} from '../../../../../viewModel/utils/latexSymbolInsertion.ts';
import type { LatexSymbol } from '../../../../../viewModel/utils/latexSymbols.ts';
import { setTemplatePlaces } from './templatePlaces.ts';

/**
 * GH-450: символ на место курсора. У шаблона курсор встаёт в первое место, а
 * если туда попал выделенный текст, то во второе; Tab ведёт дальше
 */
export function insertSymbol(
    view: EditorView,
    { code, group }: LatexSymbol,
    markdown: boolean
): void {
    const { state } = view;
    const { from, to } = state.selection.main;
    const plan = planSymbolInsertion(
        state.doc.toString(),
        { from, to },
        code,
        markdown
    );
    const isTemplate = group === 'templates';
    const selected = isTemplate ? state.sliceDoc(from, to) : '';
    const { text, places } = expandTemplate(code, selected);
    const insert = `${plan.prefix}${text}${plan.suffix}`;
    const start = plan.from + plan.prefix.length;
    const end = plan.from + insert.length;
    const ranges = [
        ...places.map((place) => ({
            from: start + place.from,
            to: start + place.to,
        })),
        // последнее место за формулой: Tab из неё выводит
        { from: end, to: end },
    ];
    const active = selected ? 1 : 0;
    view.dispatch({
        changes: { from: plan.from, to: plan.to, insert },
        selection: { anchor: ranges[active].from, head: ranges[active].to },
        effects: setTemplatePlaces.of(
            active < ranges.length - 1 ? { ranges, active } : null
        ),
        scrollIntoView: true,
        userEvent: 'input.complete',
    });
}
