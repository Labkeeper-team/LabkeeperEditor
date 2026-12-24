import { useSelector } from 'react-redux';

import { useIsMobile } from '../../../hooks/useMobile';
import { MainFileIcon } from '../../../icons';
import { useDictionary } from '../../../store/selectors/translations';

/** GH-401: из этой строки собирается PDF. На телефоне наведения нет, и подсказка стоит текстом */
export const MainFileMark = () => {
    const { main_icon } = useSelector(useDictionary).entry_point;
    const isMobile = useIsMobile();
    return (
        <span
            className="tree-main-file"
            title={main_icon}
            role="img"
            aria-label={main_icon}
        >
            <MainFileIcon />
            {isMobile ? (
                <span className="tree-main-file__text">{main_icon}</span>
            ) : null}
        </span>
    );
};
