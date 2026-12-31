import {
    Prec,
    StateEffect,
    StateField,
    type Extension,
} from '@codemirror/state';
import {
    Decoration,
    EditorView,
    keymap,
    type Command,
    WidgetType,
} from '@codemirror/view';

/**
 * GH-450: места шаблона, по которым водит Tab. Свои, а не snippet из
 * CodeMirror: тот добавляет расширение на лету, а @uiw при любой смене
 * расширений собирает список заново, и места терялись на первой же букве
 */
interface Places {
    ranges: { from: number; to: number }[];
    active: number;
}

export const setTemplatePlaces = StateEffect.define<Places | null>();

class EmptyPlace extends WidgetType {
    toDOM() {
        const place = document.createElement('span');
        place.className = 'cm-template-place';
        return place;
    }
}

const field = StateField.define<Places | null>({
    create: () => null,
    update(value, transaction) {
        for (const effect of transaction.effects) {
            if (effect.is(setTemplatePlaces)) {
                return effect.value;
            }
        }
        if (!value || (!transaction.docChanged && !transaction.selection)) {
            return value;
        }
        const ranges = value.ranges.map(({ from, to }) => ({
            from: transaction.changes.mapPos(from, -1),
            to: transaction.changes.mapPos(to, 1),
        }));
        // курсор ушёл из шаблона или дошёл до последнего места: Tab снова отступ
        const { from, to } = transaction.newSelection.main;
        const active = ranges.findIndex(
            (range) => from >= range.from && to <= range.to
        );
        return active < 0 || active === ranges.length - 1
            ? null
            : { ranges, active };
    },
    provide: (places) =>
        EditorView.decorations.from(places, (value) =>
            Decoration.set(
                (value?.ranges.slice(0, -1) ?? []).map(({ from, to }) =>
                    from === to
                        ? Decoration.widget({
                              widget: new EmptyPlace(),
                              side: 1,
                          }).range(from)
                        : Decoration.mark({
                              class: 'cm-template-place-filled',
                          }).range(from, to)
                ),
                true
            )
        ),
});

const move =
    (step: 1 | -1): Command =>
    (view) => {
        const places = view.state.field(field, false);
        const next = places?.ranges[places.active + step];
        if (!places || !next) {
            return false;
        }
        view.dispatch({
            selection: { anchor: next.from, head: next.to },
            effects: setTemplatePlaces.of(
                places.active + step === places.ranges.length - 1
                    ? null
                    : { ...places, active: places.active + step }
            ),
            scrollIntoView: true,
        });
        return true;
    };

export const templatePlaces: Extension = [
    field,
    Prec.highest(keymap.of([{ key: 'Tab', run: move(1), shift: move(-1) }])),
    EditorView.baseTheme({
        '.cm-template-place': {
            display: 'inline-block',
            width: '0.6em',
            height: '1em',
            verticalAlign: 'text-bottom',
            border: '1px dashed #8c98b0',
            borderRadius: '2px',
        },
        '.cm-template-place-filled': { backgroundColor: '#d4def6' },
    }),
];
