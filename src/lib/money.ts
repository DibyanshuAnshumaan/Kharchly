// Every amount is a whole number of paise, so sums are always exact.
export type Paise = number;

export const MAX_RUPEE_DIGITS = 8; // up to ₹9,99,99,999

/** '1234567' -> '12,34,567' */
export function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  return digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + digits.slice(-3);
}

/** ₹1,23,456, with paise only when there are any. */
export function formatINR(paise: Paise): string {
  const abs = Math.abs(Math.round(paise));
  const rupees = groupIndian(String(Math.floor(abs / 100)));
  const rest = abs % 100;
  return `${paise < 0 && abs > 0 ? '−' : ''}₹${rupees}${rest ? '.' + String(rest).padStart(2, '0') : ''}`;
}

/** Text the person has typed so far, e.g. '1234.5' -> '1,234.5'. Keeps a trailing dot. */
export function formatTyped(raw: string): string {
  const [whole = '', frac] = raw.split('.');
  return groupIndian(whole || '0') + (frac === undefined ? '' : '.' + frac);
}

export function typedToPaise(raw: string): Paise {
  const [whole = '', frac = ''] = raw.split('.');
  return Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
}

export function paiseToTyped(paise: Paise): string {
  if (!paise) return '';
  const rest = paise % 100;
  return String(Math.floor(paise / 100)) + (rest ? '.' + String(rest).padStart(2, '0') : '');
}

/** Turns anything typed or pasted into a clean amount string: digits, one dot, two decimals. */
export function cleanTyped(text: string): string {
  const kept = text.replace(/[^\d.]/g, '');
  const dot = kept.indexOf('.');
  const whole = (dot < 0 ? kept : kept.slice(0, dot)).replace(/^0+(?=\d)/, '').slice(0, MAX_RUPEE_DIGITS);
  if (dot < 0) return whole;
  return `${whole || '0'}.${kept.slice(dot + 1).replace(/\./g, '').slice(0, 2)}`;
}

export type PadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'back';
export function pressKey(raw: string, key: PadKey): string {
  if (key === 'back') return raw === '0.' ? '' : raw.slice(0, -1);
  if (key === '.' && raw.includes('.')) return raw;
  const [whole = '', frac] = raw.split('.');
  if (key !== '.' && frac === undefined && whole.length >= MAX_RUPEE_DIGITS) return raw;
  return cleanTyped(raw + key);
}
