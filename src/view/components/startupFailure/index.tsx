import { useDispatch, useSelector } from 'react-redux';
import { AppDispatch, StorageState } from '../../store';
import { useDictionary } from '../../store/selectors/translations';
import { Button } from '../button';
import { controller } from '../../../main.tsx';
import './style.scss';

/**
 * GH-398: старт не получил данные пользователя. Раньше редактор уводил на
 * пустую страницу и терял адрес проекта. Адрес остаётся, а здесь причина и
 * «Повторить»: повтор запускает тот же старт
 */
export const StartupFailureScreen = () => {
    const dispatch = useDispatch<AppDispatch>();
    const failure = useSelector(
        (state: StorageState) => state.settings.startupFailure
    );
    const texts = useSelector(useDictionary).startup_failure;
    if (!failure) {
        return null;
    }
    return (
        <div className="startup-failure" role="alert">
            <p className="startup-failure__text">{texts[failure]}</p>
            <Button
                title={texts.retry}
                color="blue"
                rounded
                minimize={false}
                onPress={() => dispatch(controller.onStartupRetryRequest())}
            />
        </div>
    );
};
