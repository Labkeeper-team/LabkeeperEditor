import { toast } from 'react-toastify';
import { Translations } from '../dictionaries';
import { ViewModelRepository } from '../repository';
import {
    Events,
    ObserverService,
} from '../../model/service/ObserverService.ts';
import { fileExtension, trackEvent } from '../utils/observerContext.ts';
import {
    hasBinaryExtension,
    looksLikeTextFile,
} from './supportedFileExtensions.ts';
import { getPhantomFileNamesFromHunks } from '../utils/hunkGrouping.ts';
import { projectFilePathsMatch } from '../utils/projectFilePath.ts';
import { canReadFile } from '../utils/readableFile.ts';

const TOKEN_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const TOKEN_LENGTH = 6;

/** Шесть случайных символов: имя вставленного файла с ними не повторяется */
const randomFileToken = (): string =>
    Array.from(
        crypto.getRandomValues(new Uint8Array(TOKEN_LENGTH)),
        (byte) => TOKEN_ALPHABET[byte % TOKEN_ALPHABET.length]
    ).join('');

const ZIP_MIME_TYPES = ['application/zip', 'application/x-zip-compressed'];

/** Zip по расширению или по типу: Windows отдаёт свой тип, а у файла без расширения есть только тип */
export const isZipArchive = (file: Pick<File, 'name' | 'type'>): boolean =>
    /\.zip$/i.test(file.name) || ZIP_MIME_TYPES.includes(file.type);

export class FileService {
    repository: ViewModelRepository;
    observerService: ObserverService;
    /** Хвост имени вставленного файла, в опытах подменяется */
    createFileToken: () => string = randomFileToken;

    constructor(
        repository: ViewModelRepository,
        observerService: ObserverService
    ) {
        this.repository = repository;
        this.observerService = observerService;
    }

    /** segment: файл вставили в сегмент, где для него нет разметки (GH-230) */
    trackRejected = (
        file: Pick<File, 'name' | 'type' | 'size'>,
        reason: 'too_big' | 'format' | 'segment' | 'archive' | 'unreadable',
        segmentType?: string
    ) => {
        trackEvent(
            this.observerService,
            this.repository,
            Events.EVENT_FILE_UPLOAD_REJECTED,
            {
                reason,
                // расширение файла, а не имя: имя пользователя в аналитику не уходит
                extension: fileExtension(file.name) ?? '',
                mime_type: file.type,
                size: file.size,
                ...(segmentType ? { segment_type: segmentType } : {}),
            }
        );
    };

    /**
     * GH-321: лимит размера задаёт только конфиг сервера, на слишком большой файл
     * он отвечает 413. Отсюда и сообщение, и событие too_big
     */
    rejectTooBig = (file: Pick<File, 'name' | 'type' | 'size'>) => {
        this.trackRejected(file, 'too_big');
        this.repository.toast(
            this.repository.dictionary.filemanager.errors.tooBigFile,
            'error'
        );
    };

    /** Размер здесь не проверяется: его проверяет сервер (GH-321) */
    checkFile = async (
        file: File,
        dictionary: Translations
    ): Promise<boolean> => {
        // GH-429: иначе отправка обрывалась, и человек проверял исправный интернет
        if (!(await canReadFile(file))) {
            this.trackRejected(file, 'unreadable');
            toast(dictionary.filemanager.errors.unreadable, { type: 'error' });
            return false;
        }
        // GH-341: архив в проект не ложится, а проект из него создаётся отдельно.
        // Общий отказ формата не говорил об этом, и архивы распаковывали руками
        if (isZipArchive(file)) {
            this.trackRejected(file, 'archive');
            toast(dictionary.filemanager.errors.zipArchive, { type: 'info' });
            return false;
        }
        // GH-209: текст принимаем с любым расширением, двоичное только из списка
        const isSupported =
            file.type.startsWith('image/') ||
            hasBinaryExtension(file.name) ||
            (await looksLikeTextFile(file).catch(() => false));
        if (!isSupported) {
            this.trackRejected(file, 'format');
            toast(dictionary.filemanager.errors.notSupported, {
                type: 'error',
            });
            return false;
        }
        return true;
    };

    /*
    Если добавление происходит через Ctr+V, то segmentId is number(передается для названия),
    а в случае переименования или добавление через Add Files segmentId undefined(не передается)
    GH-173: у вставленного файла в имени случайный хвост. Иначе новая картинка получала
    имя удалённой, ссылка в тексте не менялась, и на странице оставалась старая картинка
     */
    calculateNumberFile = (
        segmentId: number | null,
        filename: string,
        folderPrefix?: string | null
    ) => {
        const pathPrefix =
            folderPrefix ??
            (filename.includes('/')
                ? filename.slice(0, filename.lastIndexOf('/'))
                : '');
        const basename = filename.includes('/')
            ? filename.slice(filename.lastIndexOf('/') + 1)
            : filename;

        const pastedName = () =>
            `file_seg${segmentId}_${this.createFileToken()}`;
        let ext = '';
        let name: string;
        const indexLastDot = basename.lastIndexOf('.');
        if (indexLastDot === -1) {
            name = segmentId == null ? basename : pastedName();
        } else {
            ext = basename.slice(indexLastDot);
            name =
                segmentId == null
                    ? basename.slice(0, indexLastDot)
                    : pastedName();
        }

        // GH-188: файл, удалённый или созданный агентом, держит имя, пока по правке не решили.
        // Иначе новый файл занял бы его, и правка агента повисла бы на чужом файле
        const heldByAgent = getPhantomFileNamesFromHunks(
            this.repository.ideViewModelRepository.hunks(),
            this.repository.projectViewModelRepository
                .files()
                .map((file) => file.fileName)
        );
        const prefix = folderPrefix || pathPrefix;
        const inFolder = (candidate: string) =>
            prefix ? `${prefix}/${candidate}` : candidate;
        const isHeld = (candidate: string) =>
            heldByAgent.some((held) =>
                projectFilePathsMatch(held, inFolder(candidate))
            );
        // GH-366: занято ли имя в той же папке. Раньше с файлами сравнивалось имя
        // без папки: fig2.jpg в корне занимал fig/fig2.jpg, а fig/fig2.jpg не мешал
        const isTaken = (candidate: string) =>
            this.repository.projectViewModelRepository
                .files()
                .some((file) =>
                    projectFilePathsMatch(file.fileName, inFolder(candidate))
                );
        let resName = name + ext;
        let count = 1;
        while (isTaken(resName) || isHeld(resName)) {
            resName = name + `(${count})` + ext;
            count += 1;
        }
        if (folderPrefix) {
            return `${folderPrefix}/${resName}`;
        }
        if (pathPrefix) {
            return `${pathPrefix}/${resName}`;
        }
        return resName;
    };

    /** GH-394: файл проекта по этому пути, если он уже есть */
    existingFile = (path: string): string | undefined =>
        this.repository.projectViewModelRepository
            .files()
            .find((file) => projectFilePathsMatch(file.fileName, path))
            ?.fileName;

    /**
     * GH-394: файл держит непринятая правка агента: агент его создал, удалил
     * или правил строки. Заменить его значило бы оставить правку на чужом тексте
     */
    heldByAgent = (path: string): boolean =>
        this.repository.ideViewModelRepository
            .hunks()
            .some(
                (hunk) =>
                    Boolean(hunk.fileName) &&
                    projectFilePathsMatch(hunk.fileName as string, path)
            );

    joinWithFolderPrefix = (
        folderPrefix: string | null | undefined,
        name: string
    ) => {
        if (!folderPrefix) {
            return name;
        }
        return `${folderPrefix}/${name}`;
    };
}
