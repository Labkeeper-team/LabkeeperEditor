import { formatTokenAmount } from '../../../view/pages/tokens/constant.ts';

/** GH-402: сборка стоит тысячные доли токена, а показывалось «0 токена» */

// Intl ставит неразрывные пробелы, в опыте они ни к чему
const plain = (text: string) => text.replace(/\s/g, ' ');

test.each([
    [0.002, '0,002 токена', '0.002 tokens', '0.002 个代币'],
    [0.001, '0,001 токена', '0.001 tokens', '0.001 个代币'],
    [0.0005, '0,0005 токена', '0.0005 tokens', '0.0005 个代币'],
    [0.3, '0,3 токена', '0.3 tokens', '0.3 个代币'],
    // остаток двоичной дроби лишних цифр не добавляет
    [0.1 + 0.2, '0,3 токена', '0.3 tokens', '0.3 个代币'],
    [1, '1 токен', '1 token', '1 个代币'],
    [12.345, '12,35 токена', '12.35 tokens', '12.35 个代币'],
    [0, '0 токенов', '0 tokens', '0 个代币'],
] as const)('%p is shown without rounding to zero', (amount, ru, en, zh) => {
    expect(plain(formatTokenAmount(amount, 'ru'))).toBe(ru);
    expect(plain(formatTokenAmount(amount, 'en'))).toBe(en);
    expect(plain(formatTokenAmount(amount, 'zh'))).toBe(zh);
});
