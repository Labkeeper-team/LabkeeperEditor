import {
    CompileError,
    CompileErrorResult,
    FunctionErrorPayload,
    LatexErrorPayload,
    NoSuchVariablePayload,
    OperatorExpectedPayload,
    QuotaPayload,
} from '../../model/domain.ts';
import { Translations } from '../dictionaries';

export type CompileErrorGroup = {
    key: string;
    segmentId: number | null;
    latexFile?: string | null;
    errors: CompileErrorResult[];
};

const FUNCTION_ERRORS = [
    CompileError.INCORRECT_ARGUMENT_SIZE,
    CompileError.INCORRECT_ARGUMENTS_COUNT,
    CompileError.INCORRECT_ARGUMENT,
    CompileError.STRING_ARGUMENT_EXPECTED,
    CompileError.ARRAY_ARGUMENT_EXPECTED,
    CompileError.NO_SUCH_FUNCTION,
    CompileError.FUNCTION_HAS_NO_RETURN_VALUE,
];

/**
 * GH-278: ошибки пакетов, которые работают только в XeTeX: fontspec и
 * polyglossia, unicode-math, xunicode и xltxtra, fontsetup. Тексты сняты с
 * сервера сборки. LuaTeX здесь нет: на сервере его нет
 */
const XELATEX_REQUIRED =
    /requires either XeTeX or|Cannot be run with pdftex|works only with XeTeX|Use Unicode-compliant TeX-engines/;

/** Сборка упала потому, что документ требует XeLaTeX */
export const requiresXelatex = (
    errors: CompileErrorResult[] | undefined
): boolean =>
    (errors ?? []).some(
        ({ code, payload }) =>
            code === CompileError.LATEX_ERROR &&
            XELATEX_REQUIRED.test(
                (payload as unknown as Partial<LatexErrorPayload>)
                    .latexErrorMessage ?? ''
            )
    );

/**
 * Ошибки не о месте в документе, а о входе: 308 (файлы без входа) и 425
 * (кончились сборки без входа). Сервер ставит 308 `segmentId: 0` и строку, и
 * панель писала «Сегмент №0, строка 1.0». 308 может прийти и не один раз
 */
const LOGIN_ERRORS = [
    CompileError.FILE_USAGE_NOT_ALLOWED,
    CompileError.LOGIN_REQUIRED,
];

/**
 * Ошибки входа без места (в «Общих ошибках», без строки, щелчок никуда не
 * ведёт, сегмент не подсвечен) и по одной на код. Остальные как пришли
 */
export const withoutPlaceForLoginErrors = (
    errors: CompileErrorResult[]
): CompileErrorResult[] => {
    const seen = new Set<CompileError>();
    return errors.flatMap((error) => {
        if (!LOGIN_ERRORS.includes(error.code)) {
            return [error];
        }
        if (seen.has(error.code)) {
            return [];
        }
        seen.add(error.code);
        return [
            {
                ...error,
                payload: {
                    ...error.payload,
                    segmentId: null,
                    latexFile: null,
                    line: NaN,
                    position: NaN,
                },
            },
        ];
    });
};

/**
 * GH-401: сегменты в PDF при главном файле не попадают, поэтому ошибка LaTeX
 * без имени файла относится к нему, а не к сегменту
 */
export const inMainFile = (
    errors: CompileErrorResult[],
    mainFile: string | null
): CompileErrorResult[] =>
    mainFile === null
        ? errors
        : errors.map((error) =>
              error.code === CompileError.LATEX_ERROR &&
              !error.payload.latexFile
                  ? {
                        ...error,
                        payload: {
                            ...error.payload,
                            segmentId: null,
                            latexFile: mainFile,
                        },
                    }
                  : error
          );

/** Текст ошибки без места, тот же, что в панели ошибок */
export const describeCompileError = (
    { code, payload }: CompileErrorResult,
    dictionary: Translations
): string => {
    const text = dictionary.compile_error[code];
    if (code === CompileError.QUOTA_EXCEEDED) {
        const quota = payload as unknown as QuotaPayload;
        return `${text}. ${dictionary.quota_definition[quota.quotaIndex]}. ${dictionary.error_common.now}: ${quota.value}; ${dictionary.error_common.max}: ${quota.limit}`;
    }
    if (code === CompileError.OPERATOR_EXPECTED) {
        const { operators } = payload as unknown as OperatorExpectedPayload;
        return `${text} ${typeof operators === 'string' ? operators : operators.join(' ')}`;
    }
    if (code === CompileError.NO_SUCH_VARIABLE) {
        return `${text} ${(payload as unknown as NoSuchVariablePayload).variable}`;
    }
    if (FUNCTION_ERRORS.includes(code)) {
        const functionPayload = payload as unknown as FunctionErrorPayload;
        const name = functionPayload.functionName ?? '';
        // GH-370: в русском имя стоит посреди фразы: «Функция f не существует»
        const base = text.includes('{function}')
            ? text.replace('{function}', name).replace(/\s+/g, ' ').trim()
            : `${text} ${name}`.trim();
        if (
            code === CompileError.INCORRECT_ARGUMENT &&
            functionPayload.description
        ) {
            return `${base}: ${functionPayload.description}`;
        }
        return base;
    }
    // GH-401: имя главного файла сервер присылает в описании
    if (code === CompileError.MAIN_FILE_NOT_FOUND) {
        return text.replace('{file}', () => payload.description ?? '');
    }
    if (code === CompileError.LATEX_ERROR) {
        return `${text}: ${(payload as unknown as LatexErrorPayload).latexErrorMessage}`;
    }
    return text;
};

/**
 * GH-397: служебные файлы, которые сборка пишет сама: оглавление, списки
 * рисунков и таблиц, библиография. В проекте их нет, перейти к ним нельзя,
 * а «Файл labkeeper-output-123.toc» ни о чём не говорит
 */
export type AuxiliaryFileKind = 'toc' | 'lof' | 'lot' | 'bbl' | 'aux';

export const auxiliaryFileKind = (
    latexFile: string | null | undefined
): AuxiliaryFileKind | null => {
    const extension = /\.([A-Za-z]+)$/
        .exec(latexFile ?? '')?.[1]
        ?.toLowerCase();
    switch (extension) {
        case 'toc':
        case 'lof':
        case 'lot':
        case 'bbl':
        case 'aux':
            return extension;
        case 'out':
        case 'nav':
        case 'snm':
        case 'idx':
        case 'ind':
        case 'glo':
        case 'gls':
            return 'aux';
        default:
            return null;
    }
};

/** «строка 3.2», или пусто, если строки у ошибки нет */
export const describeErrorLine = (
    payload: CompileErrorResult['payload'],
    dictionary: Translations
): string => {
    // null тоже без строки: +null это 0, и вышла бы «строка 1»
    if (payload.line == null || Number.isNaN(+payload.line)) {
        return '';
    }
    // GH-397: строка служебного файла человеку не поможет, файла у него нет
    if (auxiliaryFileKind(payload.latexFile)) {
        return '';
    }
    // в сегментах строки считаются с нуля, в файлах уже с единицы
    const line = payload.latexFile ? payload.line : payload.line + 1;
    const position =
        payload.position !== undefined ? `.${payload.position}` : '';
    return `${dictionary.error_common.line} ${line}${position}`;
};

export const describeErrorGroup = (
    group: Pick<CompileErrorGroup, 'segmentId' | 'latexFile'>,
    dictionary: Translations
): string => {
    const auxiliary = auxiliaryFileKind(group.latexFile);
    if (auxiliary) {
        return dictionary.error_common.aux_files[auxiliary];
    }
    if (group.latexFile) {
        return `${dictionary.error_common.file} ${group.latexFile}`;
    }
    return group.segmentId === null
        ? dictionary.error_common.common_errors
        : `${dictionary.error_common.segment} №${group.segmentId}`;
};

const numberOr = (value: number, fallback: number) =>
    Number.isNaN(+value) ? fallback : value;

const compareErrors = (a: CompileErrorResult, b: CompileErrorResult) => {
    const lineA = numberOr(a.payload.line, Number.POSITIVE_INFINITY);
    const lineB = numberOr(b.payload.line, Number.POSITIVE_INFINITY);
    if (lineA !== lineB) {
        return lineA - lineB;
    }
    return numberOr(a.payload.position, 0) - numberOr(b.payload.position, 0);
};

// сегменты по номеру, потом файлы по пути, общие в конце
const compareGroups = (a: CompileErrorGroup, b: CompileErrorGroup) => {
    if (a.segmentId != null && b.segmentId != null) {
        return a.segmentId - b.segmentId;
    }
    if (a.segmentId != null) {
        return -1;
    }
    if (b.segmentId != null) {
        return 1;
    }
    if (a.latexFile && b.latexFile) {
        return a.latexFile.localeCompare(b.latexFile);
    }
    if (a.latexFile) {
        return -1;
    }
    if (b.latexFile) {
        return 1;
    }
    return 0;
};

/** Ошибки по местам в том порядке, в каком их показывает панель */
export const groupCompileErrors = (
    errors: CompileErrorResult[] | undefined
): CompileErrorGroup[] => {
    const groups = new Map<string, CompileErrorGroup>();
    for (const error of errors ?? []) {
        const latexFile = error.payload.latexFile || null;
        const segmentId = latexFile ? null : error.payload.segmentId;
        const key = latexFile
            ? `file:${latexFile}`
            : segmentId == null
              ? 'common'
              : `segment:${segmentId}`;
        const existing = groups.get(key);
        if (existing) {
            existing.errors.push(error);
        } else {
            groups.set(key, { key, segmentId, latexFile, errors: [error] });
        }
    }
    return Array.from(groups.values())
        .map((group) => ({
            ...group,
            errors: [...group.errors].sort(compareErrors),
        }))
        .sort(compareGroups);
};

/**
 * GH-328: одна причина даёт сотни одинаковых ошибок LaTeX, и за ними не видно
 * остальных. Одинаковые ошибки одного места идут одной строкой с числом
 * повторов, на месте первой
 */
export const collapseRepeatedErrors = (
    errors: CompileErrorResult[]
): { error: CompileErrorResult; count: number }[] => {
    const rows: { error: CompileErrorResult; count: number }[] = [];
    const byMessage = new Map<string, { count: number }>();
    for (const error of errors) {
        const message =
            error.code === CompileError.LATEX_ERROR
                ? (error.payload as unknown as Partial<LatexErrorPayload>)
                      .latexErrorMessage
                : undefined;
        const seen = message !== undefined ? byMessage.get(message) : undefined;
        if (seen) {
            seen.count += 1;
            continue;
        }
        const row = { error, count: 1 };
        rows.push(row);
        if (message !== undefined) {
            byMessage.set(message, row);
        }
    }
    return rows;
};

/**
 * Текст для поля запроса агента: по строке на ошибку, с местом. GH-355:
 * повторы схлопываются, как в панели: одна строка на месте первой и число
 * повторов. Каскад из десятков одинаковых ошибок раздувал запрос и его цену
 */
export const compileErrorsPrompt = (
    errors: CompileErrorResult[],
    dictionary: Translations
): string => {
    const lines = groupCompileErrors(errors).flatMap((group) =>
        collapseRepeatedErrors(group.errors).map(({ error, count }) => {
            const place = [
                describeErrorGroup(group, dictionary),
                describeErrorLine(error.payload, dictionary),
            ]
                .filter(Boolean)
                .join(', ');
            const repeats = count > 1 ? ` (×${count})` : '';
            return `- ${place}: ${describeCompileError(error, dictionary)}${repeats}`;
        })
    );
    return [dictionary.agent_chat.errors_prompt, ...lines].join('\n');
};
