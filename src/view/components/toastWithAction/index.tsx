import './style.scss';

/** Сообщение с кнопкой. Закрывает его тот, кто показал: по нажатию и крестиком */
export const ToastWithAction = ({
    message,
    label,
    onClick,
}: {
    message: string;
    label: string;
    onClick: () => void;
}) => (
    <div className="toast-with-action">
        <span className="toast-with-action__text">{message}</span>
        <button
            type="button"
            className="toast-with-action__button"
            onClick={onClick}
        >
            {label}
        </button>
    </div>
);
