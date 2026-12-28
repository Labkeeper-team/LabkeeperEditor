import { useSelector } from 'react-redux';
import { toast } from 'react-toastify';

import { Modal } from '../../../../components/modal';
import { Button } from '../../../../components/button';
import { useDictionary } from '../../../../store/selectors/translations';
import { copyText } from '../../../../utils/copyText.ts';

/**
 * GH-287: чем помочь, когда телефон не сохранит документ сам
 * - pdf: PDF готов, но открыть его должен человек своим нажатием
 * - pdf_in_app: то же во встроенном браузере приложения
 * - print_in_app: напечатать страницу встроенный браузер не умеет
 * - print_blocked: обычный браузер не дал открыть окно печати
 */
export interface SavePdfHelpRequest {
    kind: 'pdf' | 'pdf_in_app' | 'print_in_app' | 'print_blocked';
    /** Что открывать и копировать. Проект гостя живёт только в этом браузере, ссылки на него нет */
    url?: string;
}

export const SavePdfHelp = ({
    request,
    onAction,
    onClose,
}: {
    /** null: окно закрыто */
    request: SavePdfHelpRequest | null;
    onAction: (action: 'link_opened' | 'link_copied') => void;
    onClose: () => void;
}) => {
    const texts = useSelector(useDictionary).save_pdf_help;
    const url = request?.url;
    const isPdf = request?.kind === 'pdf' || request?.kind === 'pdf_in_app';

    const copy = async () => {
        if (!url) {
            return;
        }
        try {
            await copyText(url);
            onAction('link_copied');
            toast(texts.link_copied, { type: 'success' });
        } catch {
            toast(texts.copy_failed, { type: 'error' });
        }
    };

    return (
        <Modal showModal={request !== null} onClose={onClose}>
            <div
                className="save-pdf-warning"
                role="dialog"
                aria-labelledby="save-pdf-help-title"
            >
                <h2
                    id="save-pdf-help-title"
                    className="save-pdf-warning__title"
                >
                    {isPdf ? texts.pdf_title : texts.print_title}
                </h2>
                <p className="save-pdf-warning__label">
                    {request ? texts[request.kind] : ''}
                </p>
                <div className="save-pdf-warning__actions">
                    {url && isPdf ? (
                        // обычная ссылка, а не window.open: её открывает любой браузер
                        <a
                            className="labkeeper-button blue-color rounded save-pdf-warning__link"
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => onAction('link_opened')}
                        >
                            {texts.open}
                        </a>
                    ) : null}
                    {url ? (
                        <Button
                            rounded
                            color="gray"
                            minimize={false}
                            title={texts.copy}
                            onPress={() => void copy()}
                        />
                    ) : null}
                </div>
            </div>
        </Modal>
    );
};
