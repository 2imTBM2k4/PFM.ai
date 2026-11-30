export type MoneyKeypadKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '000'
  | '.'
  | 'backspace'
  | 'clear'
  | 'toggle-sign';

export interface MoneyKeypadOptions {
  currency?: 'VND' | 'USD';
  allowNegative?: boolean;
  maxDigits?: number;
}

const DEFAULT_MAX_DIGITS = 15;

/**
 * Applies a single custom numeric keypad action to a canonical money string.
 * Supports quick "000" thousands entry, USD decimals, optional sign toggling,
 * backspace, and clear while guarding against leading zeros and overflow.
 */
export function applyMoneyKeypadKey(
  currentValue: string,
  key: MoneyKeypadKey,
  options: MoneyKeypadOptions = {},
): string {
  const {
    currency = 'VND',
    allowNegative = false,
    maxDigits = DEFAULT_MAX_DIGITS,
  } = options;
  const trimmed = currentValue.trim();

  if (key === 'clear') return '';

  if (key === 'backspace') {
    if (!trimmed) return '';
    return trimmed.slice(0, -1);
  }

  if (key === 'toggle-sign') {
    if (!allowNegative) return trimmed;
    if (trimmed.startsWith('-')) return trimmed.slice(1);
    return `-${trimmed}`;
  }

  // If current value is malformed pasted text, start fresh on numeric entry.
  const isValidPartial =
    trimmed === '' ||
    trimmed === '-' ||
    (currency === 'USD'
      ? /^-?[0-9]*(?:\.[0-9]*)?$/.test(trimmed)
      : /^-?[0-9]*$/.test(trimmed));
  const base = isValidPartial ? trimmed : '';
  const negative = allowNegative && base.startsWith('-');
  const sign = negative ? '-' : '';
  const unsigned = base.startsWith('-') ? base.slice(1) : base;

  if (key === '.') {
    if (currency !== 'USD') return base;
    if (unsigned.includes('.')) return base;
    return unsigned === '' ? `${sign}0.` : `${sign}${unsigned}.`;
  }

  if (key === '000') {
    if (currency === 'USD' && unsigned.includes('.')) return base;
    if (!unsigned || unsigned === '0') return base;
    if (unsigned.length + 3 > maxDigits) return base;
    return `${sign}${unsigned}000`;
  }

  // Single digit '0'..'9'
  const dotIndex = unsigned.indexOf('.');
  if (currency === 'USD' && dotIndex >= 0) {
    const decimals = unsigned.slice(dotIndex + 1);
    if (decimals.length >= 2) return base;
    return `${sign}${unsigned}${key}`;
  }

  if (unsigned === '0') {
    return `${sign}${key}`;
  }
  if (unsigned.length + 1 > maxDigits) return base;
  return `${sign}${unsigned}${key}`;
}
