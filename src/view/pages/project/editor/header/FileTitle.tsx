/** Имя файла в шапке: без папок, путь целиком всплывает */
export const FileTitle = ({ path }: { path: string }) => (
    <span className="text-file-editor-title" title={path}>
        {path.slice(path.lastIndexOf('/') + 1)}
    </span>
);
