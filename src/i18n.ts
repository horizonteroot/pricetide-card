// Card strings (English and Spanish).

import { card as en } from './translations/en.json';
import { card as es } from './translations/es.json';
import type { Text } from './phrase';
import { hhmm } from './time';
import { duration, fill } from './format';

const DICT: Record<string, Record<string, string>> = { en, es };

export const langOf = (code: string | undefined): string =>
  (code || 'en').slice(0, 2) === 'es' ? 'es' : 'en';

export function t(lang: string, key: string, args?: Record<string, string | number>): string {
  return fill((DICT[lang] || en)[key] || (en as Record<string, string>)[key] || key, args);
}

/** Render a phrase from phrase.ts. `short` picks the compact wording when there is one. */
export function say(lang: string, text: Text, tz?: string, short?: boolean): string {
  const dict = DICT[lang] || en;
  return t(lang, short && dict[text.k + '_s'] ? text.k + '_s' : text.k, {
    t: text.t ? hhmm(text.t, tz) : '',
    d: text.d !== undefined ? duration(text.d) : '',
    p: text.p ?? '',
  });
}
