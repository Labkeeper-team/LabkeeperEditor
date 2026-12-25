import { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { controller } from '../../main.tsx';
import { AppDispatch, StorageState } from '../store';
import { selectEditorScreen } from '../store/selectors/program.ts';
import { setMobileView, setShoFileManager } from '../store/slices/settings';
import { useIsMobile } from './useMobile';

/** GH-401: показать сегменты из файлового менеджера: строкой program.json и «Добавить сегмент» */
export const useOpenSegments = () => {
    const dispatch = useDispatch<AppDispatch>();
    const isMobile = useIsMobile();
    const nothingOpen = useSelector(
        (state: StorageState) => selectEditorScreen(state) === 'none'
    );

    return useCallback(() => {
        // менеджер, стоявший на месте редактора, сужается до обычной колонки
        if (nothingOpen) {
            dispatch(setShoFileManager(true));
        }
        dispatch(controller.onSegmentsOpenedRequest());
        if (isMobile) {
            dispatch(setMobileView('editor'));
        }
    }, [dispatch, isMobile, nothingOpen]);
};
