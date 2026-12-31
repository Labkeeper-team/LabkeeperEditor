import {
    Hunk,
    PROJECT_PARAMETER_NAMES,
    SEGMENT_PARAMETER_NAMES,
} from '../../model/domain.ts';
import { AgentEvent, AgentToolName } from '../../model/rpi/agentSocket.ts';
import { AgentChangeSummary, ChatMessage } from '../repository';

type EventMessage = Extract<ChatMessage, { kind: 'event' }>;
export type AgentEventDraft = Omit<EventMessage, 'id'>;

// имена инструментов и типы hunk приходят с сервера как есть, поэтому Set и Map: объект по 'constructor' нашёл бы функцию

/** Инструменты, которые только читают проект и не порождают hunks. Подпись совпадает с именем */
const READ_ONLY_TOOLS = new Set<string>([
    'list_workspace',
    'read_segment',
    'read_segments',
    'search_segments',
    'read_file',
    'read_text_from_image',
    'read_wiki',
    'done',
] satisfies AgentToolName[]);

const HUNK_LABELS = new Map<string, string>([
    ['addSegment', 'add_segment'],
    ['addLinesToSegment', 'add_lines_to_segment'],
    ['deleteLinesFromSegment', 'delete_lines_from_segment'],
    ['addFile', 'add_file'],
    ['addLinesToFile', 'add_lines_to_file'],
    ['deleteLinesFromFile', 'delete_lines_from_file'],
    ['replaceTextInSegment', 'replace_text_in_segment'],
    ['replaceTextInFile', 'replace_text_in_file'],
    ['deleteSegment', 'delete_segment'],
    ['deleteFile', 'delete_file'],
    ['changeSegmentParameters', 'set_segment_parameters'],
    ['changeProjectParameters', 'set_project_parameters'],
]);

const SEGMENT_TOOLS = new Set<string>([
    'add_segment',
    'add_lines_to_segment',
    'delete_lines_from_segment',
    'replace_text_in_segment',
    'delete_segment',
    'set_segment_parameters',
] satisfies AgentToolName[]);

/** GH-284: инструменты, которые меняют параметры всего проекта */
const PROJECT_TOOLS = new Set<string>([
    'set_project_parameters',
] satisfies AgentToolName[]);

const FILE_TOOLS = new Set<string>([
    'add_file',
    'add_lines_to_file',
    'delete_lines_from_file',
    'replace_text_in_file',
    'delete_file',
] satisfies AgentToolName[]);

export type CompilationKind = Extract<
    AgentEvent['kind'],
    'compilationStarted' | 'compilationFinished' | 'compilationFailed'
>;

/** Строку ленты обновить нельзя, поэтому у сборки их две: начало и итог */
const COMPILATION_LABELS: Record<CompilationKind, string> = {
    compilationStarted: 'compile_started',
    compilationFinished: 'compile_finished',
    compilationFailed: 'compile_failed',
};

/** Общая строка ленты для инструмента, о котором фронт ничего не знает */
const UNKNOWN_TOOL_LABEL = 'unknown_tool';

const isKnownTool = (toolName: string) =>
    READ_ONLY_TOOLS.has(toolName) ||
    SEGMENT_TOOLS.has(toolName) ||
    PROJECT_TOOLS.has(toolName) ||
    FILE_TOOLS.has(toolName);

/** Незнакомую правку назвать нечем, поэтому подписываем её местом, как правку строк */
function unknownHunkLabel(hunk: Hunk): string {
    if (hunk.segmentId != null) {
        return 'add_lines_to_segment';
    }
    return hunk.fileName ? 'add_lines_to_file' : UNKNOWN_TOOL_LABEL;
}

const lineSpan = (hunk: Hunk) =>
    hunk.startLine == null
        ? null
        : (hunk.endLine ?? hunk.startLine) - hunk.startLine;

/**
 * Та же ли это правка. Сдвиг из-за правки выше не в счёт: сам hunk никто не трогал.
 * Удалённому сегменту сервер пересчитывает место, когда агент удаляет сегмент
 * выше, и без этого исключения лента написала бы про старое удаление второй раз
 */
const isSameChange = (a: Hunk, b: Hunk) =>
    a.type === b.type &&
    (a.type === 'deleteSegment' || a.segmentId === b.segmentId) &&
    a.fileName === b.fileName &&
    a.text === b.text &&
    lineSpan(a) === lineSpan(b) &&
    // GH-242: повторная смена параметров того же сегмента дописывается в прежний hunk
    sameParameters(a.previousParameters, b.previousParameters);

function sameParameters(
    a: Hunk['previousParameters'],
    b: Hunk['previousParameters']
): boolean {
    return [...SEGMENT_PARAMETER_NAMES, ...PROJECT_PARAMETER_NAMES].every(
        (name) => (a?.[name] ?? null) === (b?.[name] ?? null)
    );
}

/**
 * Та же правка, только сегмент сменил номер, потому что в этом же вызове
 * агент удалил или добавил сегмент выше: номер это позиция. Сдвиг, который
 * ничем не объяснён, остаётся новой правкой, как и раньше
 */
function isRenumberedBy(before: Hunk, after: Hunk, added: Hunk[]): boolean {
    const was = before.segmentId;
    const now = after.segmentId;
    if (was == null || now == null || was === now) {
        return false;
    }
    if (!isSameChange(before, { ...after, segmentId: was })) {
        return false;
    }
    return added.some((hunk) => {
        if (hunk.segmentId == null) {
            return false;
        }
        // удалённый сегмент стоял выше: все ниже него поднялись на один
        if (hunk.type === 'deleteSegment') {
            return hunk.segmentId < was && now === was - 1;
        }
        // новый сегмент встал на это место или выше: все с этого места опустились на один
        if (hunk.type === 'addSegment') {
            return hunk.segmentId <= was && now === was + 1;
        }
        return false;
    });
}

/** Сколько мест перечисляем в итоге прерывания: остальное человек найдёт в самой ленте */
const CHANGE_SUMMARY_LIMIT = 5;

/** Типы, к которым осмысленно скроллить: удалённых строк на месте уже нет, а новые строки замены есть */
const NAVIGABLE_HUNK_TYPES = new Set([
    'addSegment',
    'addLinesToSegment',
    'replaceTextInSegment',
    // карточка с параметрами стоит под сегментом, к нему и прокручиваем
    'changeSegmentParameters',
    'addFile',
    'addLinesToFile',
    'replaceTextInFile',
]);

function formatLines(hunk: Hunk): string | undefined {
    const { startLine, endLine, type } = hunk;
    if (startLine == null) {
        return undefined;
    }
    const isDelete =
        type === 'deleteLinesFromFile' || type === 'deleteLinesFromSegment';
    if (endLine == null || endLine === startLine) {
        return `#L${startLine}`;
    }
    // удаление в макете перечислением, добавление диапазоном
    return isDelete
        ? `#L${startLine}, #${endLine}`
        : `#L${startLine}-${endLine}`;
}

export class AgentEventService {
    /**
     * Hunks, которые вызов добавил или поменял, в исходном порядке. Повторную
     * правку того же места сервер дописывает в прежний hunk с тем же id
     */
    changedHunks(previous: Hunk[], next: Hunk[]): Hunk[] {
        const known = new Map(previous.map((hunk) => [hunk.id, hunk]));
        const added = next.filter((hunk) => !known.has(hunk.id));
        return next.filter((hunk) => {
            const before = known.get(hunk.id);
            return (
                !before ||
                !(
                    isSameChange(before, hunk) ||
                    isRenumberedBy(before, hunk, added)
                )
            );
        });
    }

    /**
     * Строки ленты для одного toolCall. Само событие несёт только имя инструмента,
     * поэтому детали (файл, сегмент, диапазон строк) берём из свежих hunks.
     */
    describeToolCall(toolName: string, fresh: Hunk[]): AgentEventDraft[] {
        if (READ_ONLY_TOOLS.has(toolName)) {
            return [{ kind: 'event', labelKey: toolName }];
        }
        if (fresh.length === 0) {
            // инструмент пишущий, но hunks не приехали (упал запрос либо неавторизованный):
            // показываем сам факт вызова отдельным текстом, без имени файла и номера сегмента
            const labelKey = isKnownTool(toolName)
                ? `${toolName}_plain`
                : UNKNOWN_TOOL_LABEL;
            return [{ kind: 'event', labelKey }];
        }
        return fresh.map((hunk) => this.describeHunk(hunk));
    }

    describeHunk(hunk: Hunk): AgentEventDraft {
        return {
            kind: 'event',
            labelKey: HUNK_LABELS.get(hunk.type) ?? unknownHunkLabel(hunk),
            file: hunk.fileName,
            segmentId: hunk.segmentId,
            lines: formatLines(hunk),
            target: this.navigationTarget(hunk),
        };
    }

    /**
     * Короткий список мест, которые агент успел поправить: по строке на цель,
     * в порядке первого появления. Счётчиков правок в строках нет, иначе
     * понадобились бы склонения на двух языках, а лента и так перечисляет каждую
     */
    describeChanges(
        hunks: Hunk[],
        limit: number = CHANGE_SUMMARY_LIMIT
    ): AgentChangeSummary[] {
        const targets = new Map<string, AgentChangeSummary>();
        for (const hunk of hunks) {
            if (hunk.segmentId != null) {
                targets.set(`segment:${hunk.segmentId}`, {
                    labelKey: 'segment',
                    segmentId: hunk.segmentId,
                });
            } else if (hunk.fileName) {
                targets.set(`file:${hunk.fileName}`, {
                    labelKey: 'file',
                    file: hunk.fileName,
                });
            } else if (hunk.type === 'changeProjectParameters') {
                targets.set('project', { labelKey: 'project' });
            } else {
                // место назвать нечем, но умолчать о правке нельзя: список бы соврал
                targets.set('other', { labelKey: 'other' });
            }
        }
        const list = [...targets.values()];
        return list.length > limit
            ? [...list.slice(0, limit), { labelKey: 'more' }]
            : list;
    }

    describeModelCall(): AgentEventDraft {
        return { kind: 'event', labelKey: 'model_call' };
    }

    describeCompilation(kind: CompilationKind): AgentEventDraft {
        return { kind: 'event', labelKey: COMPILATION_LABELS[kind] };
    }

    /** Куда прокрутить редактор. undefined, если прыгать некуда. */
    navigationTarget(hunk: Hunk): EventMessage['target'] {
        if (!NAVIGABLE_HUNK_TYPES.has(hunk.type)) {
            return undefined;
        }
        const line = hunk.startLine ?? 1;
        if (hunk.fileName) {
            // focus: false, иначе редактор украдёт фокус из поля промпта
            return {
                segmentIndex: -1,
                line,
                file: hunk.fileName,
                focus: false,
            };
        }
        if (hunk.segmentId == null) {
            return undefined;
        }
        return { segmentIndex: hunk.segmentId - 1, line, focus: false };
    }

    /** Первая цель среди свежих hunks: прыгать по всем бессмысленно. */
    firstNavigationTarget(fresh: Hunk[]): EventMessage['target'] {
        for (const hunk of fresh) {
            const target = this.navigationTarget(hunk);
            if (target) {
                return target;
            }
        }
        return undefined;
    }

    /** Последняя цель среди свежих hunks: туда агент правил позже всего */
    lastNavigationTarget(fresh: Hunk[]): EventMessage['target'] {
        return this.firstNavigationTarget([...fresh].reverse());
    }

    /** GH-421: после этого инструмента документ уже не тот, что собран в PDF */
    changesDocument(toolName: string): boolean {
        return (
            SEGMENT_TOOLS.has(toolName) ||
            PROJECT_TOOLS.has(toolName) ||
            FILE_TOOLS.has(toolName)
        );
    }

    /**
     * Что перечитать после вызова. Пишущий инструмент меняет проект, даже если
     * hunks не поменялись: агент мог убрать то, что сам добавил. Незнакомый
     * инструмент мог поменять что угодно, поэтому после него перечитываем всё
     */
    reloadScope(
        toolName: string,
        fresh: Hunk[]
    ): { program: boolean; files: boolean } {
        const unknown = !isKnownTool(toolName);
        // параметры проекта лежат в программе, а тип проекта приходит вместе с ней
        let program =
            unknown ||
            SEGMENT_TOOLS.has(toolName) ||
            PROJECT_TOOLS.has(toolName) ||
            // GH-401: вместе с удалённым файлом могла смениться точка входа
            toolName === 'delete_file';
        let files = unknown || FILE_TOOLS.has(toolName);
        for (const hunk of fresh) {
            // сервер сливает соседние правки, и тип hunk не обязан совпадать с вызванным инструментом
            if (
                hunk.type === 'addSegment' ||
                hunk.type === 'addLinesToSegment' ||
                hunk.type === 'deleteLinesFromSegment' ||
                hunk.type === 'replaceTextInSegment' ||
                hunk.type === 'deleteSegment' ||
                hunk.type === 'changeSegmentParameters' ||
                hunk.type === 'changeProjectParameters'
            ) {
                program = true;
            }
            if (
                hunk.type === 'addFile' ||
                hunk.type === 'addLinesToFile' ||
                hunk.type === 'deleteLinesFromFile' ||
                hunk.type === 'replaceTextInFile' ||
                hunk.type === 'deleteFile'
            ) {
                files = true;
            }
            if (hunk.type === 'deleteFile') {
                program = true;
            }
        }
        return { program, files };
    }
}
