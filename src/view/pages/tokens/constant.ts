import { TokenPrice } from '../../../model/rpi';
import { Language } from '../../../viewModel/dictionaries';

const NUMBER_LOCALES: Record<Language, string> = {
    ru: 'ru-RU',
    en: 'en-US',
    zh: 'zh-CN',
};

export type TokenPackage = {
    key: string;
    tokenPriceId: string;
    amount: number;
    price: number;
};

export const formatTokenPackagePrice = (
    price: number,
    language: Language
): string =>
    new Intl.NumberFormat(NUMBER_LOCALES[language], {
        style: 'currency',
        currency: 'RUB',
        maximumFractionDigits: 0,
    }).format(price);

/**
 * GH-402: сборка стоит тысячные доли токена, и с двумя знаками после запятой
 * цена показывалась нулём. Меньше единицы считаем значащие цифры, а не знаки
 */
const formatPrice = (amount: number, language: Language): string =>
    new Intl.NumberFormat(
        NUMBER_LOCALES[language],
        Math.abs(amount) < 1
            ? { maximumSignificantDigits: 3 }
            : { maximumFractionDigits: 2 }
    ).format(amount);

export const formatTokenAmount = (
    amount: number,
    language: Language
): string => {
    const formattedAmount = formatPrice(amount, language);

    if (language === 'en') {
        return `${formattedAmount} ${amount === 1 ? 'token' : 'tokens'}`;
    }

    if (language === 'zh') {
        return `${formattedAmount} 个代币`;
    }

    if (!Number.isInteger(amount)) {
        return `${formattedAmount} токена`;
    }

    const absAmount = Math.abs(amount);
    const lastTwoDigits = absAmount % 100;
    const lastDigit = absAmount % 10;

    if (lastTwoDigits >= 11 && lastTwoDigits <= 14) {
        return `${formattedAmount} токенов`;
    }
    if (lastDigit === 1) {
        return `${formattedAmount} токен`;
    }
    if (lastDigit >= 2 && lastDigit <= 4) {
        return `${formattedAmount} токена`;
    }
    return `${formattedAmount} токенов`;
};

export const formatTokenNumber = (amount: number, language: Language): string =>
    new Intl.NumberFormat(NUMBER_LOCALES[language], {
        maximumFractionDigits: 2,
    }).format(amount);

const pluralRu = (
    value: number,
    one: string,
    few: string,
    many: string
): string => {
    const abs = Math.abs(value);
    const lastTwo = abs % 100;
    const last = abs % 10;
    if (lastTwo >= 11 && lastTwo <= 14) {
        return many;
    }
    if (last === 1) {
        return one;
    }
    if (last >= 2 && last <= 4) {
        return few;
    }
    return many;
};

/** Human-readable refill interval from API seconds (e.g. 30d → "30 дней"). */
export const formatRefillPeriod = (
    periodSeconds: number,
    language: Language
): string => {
    if (!Number.isFinite(periodSeconds) || periodSeconds <= 0) {
        return { ru: 'регулярно', en: 'regularly', zh: '定期' }[language];
    }

    const minute = 60;
    const hour = 60 * minute;
    const day = 24 * hour;
    const units: {
        seconds: number;
        en: [string, string];
        ru: [string, string, string];
        zh: string;
    }[] = [
        {
            seconds: day,
            en: ['day', 'days'],
            ru: ['день', 'дня', 'дней'],
            zh: '天',
        },
        {
            seconds: hour,
            en: ['hour', 'hours'],
            ru: ['час', 'часа', 'часов'],
            zh: '小时',
        },
        {
            seconds: minute,
            en: ['minute', 'minutes'],
            ru: ['минуту', 'минуты', 'минут'],
            zh: '分钟',
        },
    ];

    for (const unit of units) {
        if (periodSeconds % unit.seconds === 0) {
            const count = periodSeconds / unit.seconds;
            if (language === 'zh') {
                return `${count} ${unit.zh}`;
            }
            if (language === 'en') {
                const word = count === 1 ? unit.en[0] : unit.en[1];
                return `${count} ${word}`;
            }
            return `${count} ${pluralRu(count, ...unit.ru)}`;
        }
    }

    const days = Math.max(1, Math.round(periodSeconds / day));
    if (language === 'zh') {
        return `${days} 天`;
    }
    if (language === 'en') {
        return `${days} ${days === 1 ? 'day' : 'days'}`;
    }
    return `${days} ${pluralRu(days, 'день', 'дня', 'дней')}`;
};

export const mapTokenPricesToPackages = (
    tokenPrices: TokenPrice[] = []
): TokenPackage[] =>
    tokenPrices.map((tokenPrice, index) => ({
        key: `${tokenPrice.tokensToPurchase}-${tokenPrice.costRubles}-${index}`,
        tokenPriceId: tokenPrice.id,
        amount: tokenPrice.tokensToPurchase,
        price: tokenPrice.costRubles,
    }));

/** Placeholder targets until real legal pages are published. */
export const TOKEN_LEGAL_LINKS = {
    publicOffer: '/oferta',
    personalData: '/soglas',
    privacyPolicy: '/privacy',
} as const;
