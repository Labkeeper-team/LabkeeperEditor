import { useDispatch, useSelector } from 'react-redux';

import { controller } from '../../../../main.tsx';
import { useDropdownClose } from '../../../components/dropdownMenu/context';
import { Typography } from '../../../components/typography';
import { MainFileIcon } from '../../../icons';
import { AppDispatch } from '../../../store';
import { useDictionary } from '../../../store/selectors/translations';
import { colors } from '../../../styles/colors';

/** GH-401: «Сделать главным» в меню файла; fileName null это сегменты. Во время работы агента откажет сервис */
export const MakeMainMenuItem = ({ fileName }: { fileName: string | null }) => {
    const dispatch = useDispatch<AppDispatch>();
    const { make_main } = useSelector(useDictionary).entry_point;
    const closeMenu = useDropdownClose();
    return (
        <div
            className="tree-menu-item tree-menu-item-main"
            onClick={() => {
                dispatch(
                    controller.onEntryPointSelectedRequest({
                        fileName,
                        source: 'file_menu',
                    })
                );
                closeMenu?.();
            }}
        >
            <MainFileIcon />
            <Typography color={colors.gray10} text={make_main} />
        </div>
    );
};
