import {
    PDF_WARNING_CODES,
    PdfWarning,
    PdfWarningCode,
    PdfWarningPlace,
    Segment,
} from '../../model/domain.ts';
import type { Translations } from '../dictionaries';
import { latexCode } from './latexHints.ts';

/**
 * GH-449: предупреждения сервера о собранном PDF. Сборка удалась, а текст ушёл
 * за край листа, ссылка не нашлась или символы пропали
 */

const isKnown = (code: unknown): code is PdfWarningCode =>
    PDF_WARNING_CODES.includes(code as PdfWarningCode);

const listOf = (value: unknown): unknown[] =>
    Array.isArray(value) ? value : [];

/** Место так, как его видит человек: в сегментах сервер считает строки с нуля, в файлах с единицы */
function placeOf(value: unknown): PdfWarningPlace[] {
    const { line, segmentId, file } = (value ?? {}) as Record<string, unknown>;
    if (typeof line !== 'number') {
        return [];
    }
    if (typeof file === 'string' && file) {
        return [{ file, line }];
    }
    return typeof segmentId === 'number'
        ? [{ segment: segmentId, line: line + 1 }]
        : [];
}

/** \cite, \parencite, \ref, \autoref и похожие вместе с их скобками */
const REFERENCE =
    /\\[A-Za-z]*(?:cite|ref)[A-Za-z]*\*?((?:\s*(?:\[[^\]]*\]|\{[^{}]*\}))+)/gi;

/** Где в сегментах стоит ссылка на этот ключ: первое место, ненайденная она во всех */
function placeOfKey(
    key: string,
    segments: Segment[]
): PdfWarningPlace | undefined {
    for (const [index, segment] of segments.entries()) {
        if (segment.type !== 'latex') {
            continue;
        }
        const code = latexCode(segment.text);
        for (const match of code.matchAll(REFERENCE)) {
            // ключ целиком: в \cite{a,ab} есть и a, и ab
            const from = match.index + match[0].length - match[1].length;
            for (const word of match[1].matchAll(/[^[\]{},]+/g)) {
                if (word[0].trim() === key) {
                    const at = from + word.index + word[0].search(/\S/);
                    return {
                        segment: index + 1,
                        line: code.slice(0, at).split('\n').length,
                    };
                }
            }
        }
    }
    return undefined;
}

/**
 * Предупреждения из ответа сборки. Сервер присылает ключи и места двумя
 * отдельными списками: какое место к какому ключу, из них не узнать, и мест не
 * больше пяти. Поэтому место ключа ищем в коде сами. segments: null, если PDF
 * собран из главного файла, а не из сегментов
 */
export function readPdfWarnings(
    raw: unknown,
    segments: Segment[] | null
): PdfWarning[] {
    return listOf(raw).flatMap((value): PdfWarning[] => {
        const warning = (value ?? {}) as Record<string, unknown>;
        if (!isKnown(warning.code)) {
            return [];
        }
        const places = listOf(warning.places).flatMap(placeOf);
        const names =
            warning.code === 'unresolved_reference'
                ? listOf(warning.keys).filter((key) => typeof key === 'string')
                : [];
        const keys = names.map((name) => {
            const place =
                placeOfKey(name, segments ?? []) ??
                (names.length === 1 ? places[0] : undefined);
            return place ? { name, place } : { name };
        });
        return [
            {
                code: warning.code,
                keys,
                // у каждого ключа место своё, отдельно они нужны, только если не у каждого
                places:
                    keys.length > 0 && keys.every(({ place }) => place)
                        ? []
                        : places,
            },
        ];
    });
}

export type PdfWarningPart =
    | { kind: 'text' | 'code'; text: string }
    | { kind: 'place'; text: string; place: PdfWarningPlace };

/** Больше стольких ссылок в строке не читают, остальные найдутся следующей сборкой */
const SHOWN_KEYS = 12;

/** Текст предупреждения по частям: ключи кодом, места ссылками */
export function pdfWarningParts(
    warning: PdfWarning,
    dictionary: Pick<Translations, 'pdf_warnings' | 'latex_hints'>
): PdfWarningPart[] {
    const texts = dictionary.pdf_warnings;
    const { keys, places } = warning;
    const text = (value: string): PdfWarningPart => ({
        kind: 'text',
        text: value,
    });
    const placePart = (place: PdfWarningPlace): PdfWarningPart => ({
        kind: 'place',
        place,
        text: ('file' in place
            ? texts.place_file.replace('{file}', () => place.file)
            : dictionary.latex_hints.place.replace(
                  '{segment}',
                  String(place.segment)
              )
        ).replace('{line}', String(place.line)),
    });
    const inBrackets = (list: PdfWarningPlace[]): PdfWarningPart[] =>
        list.length
            ? [
                  text(' ('),
                  ...list.flatMap((place, index) => [
                      ...(index ? [text('; ')] : []),
                      placePart(place),
                  ]),
                  text(')'),
              ]
            : [];
    const rest = keys.length - SHOWN_KEYS;
    const values: Record<string, PdfWarningPart[]> = {
        '{keys}': [
            ...keys
                .slice(0, SHOWN_KEYS)
                .flatMap(({ name, place }, index) => [
                    ...(index ? [text(', ')] : []),
                    { kind: 'code' as const, text: name },
                    ...inBrackets(place ? [place] : []),
                ]),
            ...(rest > 0
                ? [
                      text(
                          dictionary.latex_hints.more_chars.replace(
                              '{count}',
                              String(rest)
                          )
                      ),
                  ]
                : []),
        ],
        '{places}': inBrackets(places),
    };
    const template =
        warning.code !== 'unresolved_reference'
            ? texts[warning.code]
            : keys.length === 0
              ? texts.unresolved_reference_unknown
              : keys.length === 1
                ? texts.unresolved_reference
                : texts.unresolved_references;
    return template
        .split(/(\{keys\}|\{places\}|`[^`]*`)/)
        .flatMap(
            (piece): PdfWarningPart[] =>
                values[piece] ??
                (piece.startsWith('`')
                    ? [{ kind: 'code', text: piece.slice(1, -1) }]
                    : [text(piece)])
        )
        .filter(({ text: value }) => value !== '');
}
