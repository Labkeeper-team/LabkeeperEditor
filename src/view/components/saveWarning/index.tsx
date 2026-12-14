import { useDispatch, useSelector } from 'react-redux';

import { WarningIcon } from '../../icons';
import { AppDispatch, StorageState } from '../../store';
import { useDictionary } from '../../store/selectors/translations';
import { setQuotaNotice } from '../../store/slices/settings';
import './style.scss';

/**
 * Значок несохранённого документа. GH-322: если помешала квота, нажатие
 * снова открывает окно о ней: само оно при автосохранении всплывает один раз
 */
export const SaveWarning = ({ target }: { target: 'program' | 'file' }) => {
    const dispatch = useDispatch<AppDispatch>();
    const hint = useSelector(useDictionary).quota_modal.reopen;
    const quotas = useSelector((state: StorageState) =>
        target === 'file'
            ? state.ide.saveTextFileQuotas
            : state.ide.saveProjectQuotas
    );

    if (!quotas) {
        return <WarningIcon />;
    }
    return (
        <button
            type="button"
            className="save-warning"
            title={hint}
            aria-label={hint}
            onClick={() =>
                dispatch(
                    setQuotaNotice({
                        operation:
                            target === 'file' ? 'save_file' : 'save_program',
                        quotas,
                    })
                )
            }
        >
            <WarningIcon />
        </button>
    );
};
