// Card strings (English and Spanish) and number/time formatting.

import { card as en } from './translations/en.json';
import { card as es } from './translations/es.json';
import type { Text } from './phrase';
import { hhmm, HOUR, MIN } from './time';

const DICT: Record<string, Record<string, string>> = { en, es };

export const langOf = (code: string | undefined): string =>
  (code || 'en').slice(0, 2) === 'es' ? 'es' : 'en';

/** "4 h 28 min", "28 min". */
export function duration(ms: number): string {
  const total = Math.max(0, Math.round(ms / MIN));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return (h ? h + ' h' : '') + (h && m ? ' ' : '') + (m || !h ? m + ' min' : '');
}

export function t(lang: string, key: string, args?: Record<string, string | number>): string {
  let s = (DICT[lang] || en)[key] || (en as Record<string, string>)[key] || key;
  if (args) for (const k in args) s = s.replace('{' + k + '}', String(args[k]));
  return s;
}

/** Render a phrase from phrase.ts. */
export function say(lang: string, text: Text, tz?: string): string {
  return t(lang, text.k, {
    t: text.t ? hhmm(text.t, tz) : '',
    d: text.d !== undefined ? duration(text.d) : '',
    p: text.p ?? '',
  });
}

const numbers = new Map<string, Intl.NumberFormat>();

/** Locale number with a fixed number of decimals. */
export function num(lang: string, value: number, decimals: number): string {
  if (isNaN(value)) return '–';
  const key = lang + decimals;
  let f = numbers.get(key);
  if (!f) {
    f = new Intl.NumberFormat(lang, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    numbers.set(key, f);
  }
  return f.format(value);
}

/** "03:15–03:30", or "04h" when compact and on the hour. */
export function range(start: number, end: number, tz?: string, compact?: boolean): string {
  const a = hhmm(start, tz);
  if (compact) return end - start >= HOUR && a.slice(3) === '00' ? a.slice(0, 2) + 'h' : a;
  return a + '–' + hhmm(end, tz);
}
