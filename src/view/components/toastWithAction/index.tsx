import { useSelector } from 'react-redux';

import { useIsEditingLocked } from '../../store/selectors/program.ts';
import './style.scss';

/**
 * Сообщение с кнопкой. Закрывает его тот, кто показал: по нажатию и крестиком.
 * editsProject: пока проект держит агент, кнопка ждёт, а не пропадает вместе с
 * сообщением, ничего не сделав
 */
export const ToastWithAction = ({
    message,
    label,
    onClick,
    editsProject = false,
}: {
    message: string;
    label: string;
    onClick: () => void;
    editsProject?: boolean;
}) => {
    const locked = useSelector(useIsEditingLocked);
    return (
        <div className="toast-with-action">
            <span className="toast-with-action__text">{message}</span>
            <button
                type="button"
                className="toast-with-action__button"
                onClick={onClick}
                disabled={editsProject && locked}
            >
                {label}
            </button>
        </div>
    );
};
