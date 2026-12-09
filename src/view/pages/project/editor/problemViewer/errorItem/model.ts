import { CompileErrorResult } from '../../../../../../model/domain';

export interface ErrorItemProps extends CompileErrorResult {
    /** GH-328: сколько раз подряд пришла та же ошибка */
    count?: number;
}
