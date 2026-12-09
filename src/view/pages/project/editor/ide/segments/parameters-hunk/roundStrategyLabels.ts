import type { ProgramRoundStrategy } from '../../../../../../../model/domain.ts';
import type { Translations } from '../../../../../../../viewModel/dictionaries';

/** Подписи режимов округления: одни и те же в меню проекта и в карточке правки агента */
export const ROUND_STRATEGY_LABELS: Record<
    ProgramRoundStrategy,
    keyof Translations['rounding_mode']
> = {
    noRound: 'without_round',
    oneDigit: 'one_digit',
    twoDigits: 'two_digits',
    threeDigits: 'three_digits',
    fiveDigits: 'five_digits',
    firstMeaningDigit: 'first_digit',
    twoMeaningDigits: 'two_meaning_digits',
    threeMeaningDigits: 'three_meaning_digits',
};
