import { RequestResult } from '../../model/rpi';

/** Так сервер отвечает на тело, которое оборвалось по дороге (LabkeeperServer#763) */
const BROKEN_BODY = 'The multipart body is empty or broken.';

/**
 * GH-423: у загрузки файла два ответа 400, и различает их только текст: плохое
 * имя и оборванная отправка. На обрыв раньше отвечали «недопустимые символы в
 * названии». Как именно сервер заворачивает текст, в спеке не сказано, поэтому
 * ищем его во всём теле ответа
 */
export const isBrokenUpload = (
    result: Pick<RequestResult<unknown>, 'code' | 'body'>
): boolean =>
    result.code === 400 &&
    (typeof result.body === 'string'
        ? result.body
        : (JSON.stringify(result.body ?? '') ?? '')
    ).includes(BROKEN_BODY);
