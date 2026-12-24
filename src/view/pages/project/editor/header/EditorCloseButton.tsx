import { useDispatch, useSelector } from 'react-redux';

import { controller } from '../../../../../main.tsx';
import { useIsMobile } from '../../../../hooks/useMobile';
import { PlusIcon } from '../../../../icons';
import { AppDispatch } from '../../../../store';
import { useDictionary } from '../../../../store/selectors/translations';

/**
 * GH-401: крестик в шапке файла, картинки и сегментов. Открытое поверх
 * основного экрана возвращает на него, а основной экран закрывает совсем
 */
export const EditorCloseButton = () => {
    const dispatch = useDispatch<AppDispatch>();
    const { close } = useSelector(useDictionary).entry_point;
    const isMobile = useIsMobile();

    return (
        <button
            type="button"
            className="text-file-editor-close"
            onClick={() =>
                dispatch(controller.onEditorCloseClickedRequest({ isMobile }))
            }
            aria-label={close}
            title={close}
        >
            <PlusIcon style={{ rotate: '45deg' }} />
        </button>
    );
};
