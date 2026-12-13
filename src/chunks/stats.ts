// Long-term figures from recorder statistics, cached in memory. Hourly rows
// feed the 7-day trend and the heat map; the fixed tariff comparison uses
// daily rows for the current month and monthly rows for the rest of the year.

import type { HomeAssistant } from '../types';

export interface HourStat {
  /** Start of the period (hour, day or month), epoch ms. */
  t: number;
  /** Mean price of the period (entity unit), if known. */
  p?: number;
  /** Energy imported during the period in kWh, if known. */
  e?: number;
}

const cache = new Map<string, Promise<HourStat[]>>();

/** Price means and energy changes per period since `start`. */
export function loadStats(
  hass: HomeAssistant,
  price: string,
  energy: string | undefined,
  start: number,
  period: 'hour' | 'day' | 'month' = 'hour',
): Promise<HourStat[]> {
  const key = price + energy + start + period;
  let hit = cache.get(key);
  if (!hit) {
    const ids = [price, energy].filter(Boolean) as string[];
    hit = (
      hass.callWS
        ? hass.callWS<Record<string, { start: number | string; mean?: number; change?: number }[]>>(
            {
              type: 'recorder/statistics_during_period',
              start_time: new Date(start).toISOString(),
              statistic_ids: ids,
              period,
              types: ['mean', 'change'],
            },
          )
        : Promise.resolve({} as Record<string, never[]>)
    ).then((res) => {
      const by = new Map<number, HourStat>();
      const at = (raw: number | string): HourStat => {
        const t = typeof raw === 'number' ? raw : Date.parse(raw);
        let row = by.get(t);
        if (!row) by.set(t, (row = { t }));
        return row;
      };
      for (const r of (res && res[price]) || []) if (r.mean != null) at(r.start).p = r.mean;
      if (energy)
        for (const r of (res && res[energy]) || []) if (r.change != null) at(r.start).e = r.change;
      return [...by.values()].sort((a, b) => a.t - b.t);
    });
    hit.catch(() => cache.delete(key));
    if (cache.size > 8) cache.clear();
    cache.set(key, hit);
  }
  return hit;
}

/** Mean price over [from, to). */
export function meanPrice(rows: HourStat[], from: number, to: number): number {
  let sum = 0;
  let n = 0;
  for (const r of rows)
    if (r.p !== undefined && r.t >= from && r.t < to) {
      sum += r.p;
      n++;
    }
  return n ? sum / n : NaN;
}

/**
 * Cost difference of the dynamic tariff versus a fixed energy price over
 * [from, to): positive means the dynamic tariff cost more. Energy term only.
 */
export function versusFixed(
  rows: HourStat[],
  fixed: number,
  factor: number,
  from: number,
  to: number,
): number {
  let diff = 0;
  let any = false;
  for (const r of rows)
    if (r.p !== undefined && r.e !== undefined && r.e > 0 && r.t >= from && r.t < to) {
      diff += r.e * (r.p * factor - fixed);
      any = true;
    }
  return any ? diff : NaN;
}
