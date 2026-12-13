// Spanish 2.0TD time-of-use periods. Kept in its own module so the card can
// run without it outside Spain (tariff_periods: none).

import { wall } from './time';

export const VALLEY = 0;
export const FLAT = 1;
export const PEAK = 2;

/** National fixed-date holidays that count as valley all day (MM-DD). */
export const NATIONAL_HOLIDAYS = [
  '01-01',
  '01-06',
  '05-01',
  '08-15',
  '10-12',
  '11-01',
  '12-06',
  '12-08',
  '12-25',
];

export interface TariffOptions {
  weekends: boolean;
  holidays: boolean;
  /** Extra holidays as "MM-DD" or "YYYY-MM-DD". */
  extra: string[];
}

const two = (n: number): string => (n < 10 ? '0' : '') + n;

/** Period of the hour that contains `ts`: 0 valley, 1 flat, 2 peak. */
export function period(ts: number, tz: string | undefined, o: TariffOptions): number {
  const d = wall(ts, tz);
  const h = d.getUTCHours();
  if (h < 8) return VALLEY;
  const dow = d.getUTCDay();
  if (o.weekends && (dow === 0 || dow === 6)) return VALLEY;
  const md = two(d.getUTCMonth() + 1) + '-' + two(d.getUTCDate());
  if (o.holidays && NATIONAL_HOLIDAYS.includes(md)) return VALLEY;
  if (o.extra.length && (o.extra.includes(md) || o.extra.includes(d.getUTCFullYear() + '-' + md)))
    return VALLEY;
  return (h >= 10 && h < 14) || (h >= 18 && h < 22) ? PEAK : FLAT;
}
