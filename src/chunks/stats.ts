// Long-term figures from hourly recorder statistics, cached in memory. The
// fixed tariff comparison is always computed hour by hour; the sums of the
// months that are over are kept in localStorage so they are requested once.

import type { HomeAssistant } from '../types';
import { dayStart, wall } from '../time';

export interface HourStat {
  /** Start of the hour, epoch ms. */
  t: number;
  /** Mean price of the hour (entity unit), if known. */
  p?: number;
  /** Energy imported during the hour in kWh, if known. */
  e?: number;
}

const cache = new Map<string, Promise<HourStat[]>>();

/** Hourly price means and energy changes since `start`. */
export function loadStats(
  hass: HomeAssistant,
  price: string,
  energy: string | undefined,
  start: number,
): Promise<HourStat[]> {
  const key = price + energy + start;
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
              period: 'hour',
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

/** Forget the requests kept in memory, as a page reload does. */
export const resetStats = (): void => cache.clear();

/** Sum of energy x price (entity unit) and of energy over [from, to). */
export type Sums = [cost: number, energy: number];

export function sums(rows: HourStat[], from: number, to: number): Sums {
  const out: Sums = [0, 0];
  for (const r of rows)
    if (r.p !== undefined && r.e !== undefined && r.e > 0 && r.t >= from && r.t < to) {
      out[0] += r.e * r.p;
      out[1] += r.e;
    }
  return out;
}

/** Start of every month of the current year up to the current one, in the given zone. */
export function monthsOf(now: number, tz?: string): number[] {
  const d = wall(now, tz);
  const out: number[] = [];
  for (let i = 0; i <= d.getUTCMonth(); i++)
    out.push(dayStart(Date.UTC(d.getUTCFullYear(), i, 1, 12), tz));
  return out;
}

export interface FixedData {
  /** Sums of the months of the year that are over. */
  closed: Sums;
  /** Sums of the current month. */
  month: Sums;
}

/** Format version of the stored month sums. */
const FORMAT = 1;
/** A month is stored once its last hour has had time to reach the statistics. */
const SETTLE = 2 * 3600000;

/**
 * Hour-by-hour sums for the fixed tariff comparison. The months that are
 * over are read from localStorage, keyed by the entities, the fixed price
 * and the month; only the missing ones and the current month are requested,
 * in a single hourly request. Without localStorage everything is requested
 * on every load.
 */
export function loadFixed(
  hass: HomeAssistant,
  price: string,
  energy: string,
  fixed: number,
  months: number[],
  now: number,
): Promise<FixedData> {
  const key = `pricetide-fixed:${FORMAT}:${price}|${energy}|${fixed}`;
  let saved: Record<string, Sums> = {};
  try {
    saved = JSON.parse(localStorage.getItem(key) || '{}') || {};
  } catch {
    // No storage: every month is requested again.
  }
  const ok = (v: unknown): v is Sums =>
    Array.isArray(v) && v.length === 2 && isFinite(v[0]) && isFinite(v[1]);
  const month = months[months.length - 1];
  const past = months.slice(0, -1);
  const missing = past.filter((t) => !ok(saved[t]));
  return loadStats(hass, price, energy, missing.length ? missing[0] : month).then((rows) => {
    const closed: Sums = [0, 0];
    const keep: Record<string, Sums> = {};
    let fresh = false;
    past.forEach((t, i) => {
      const end = past[i + 1] || month;
      const hit = saved[t];
      const v = ok(hit) ? hit : sums(rows, t, end);
      closed[0] += v[0];
      closed[1] += v[1];
      // Months of other years drop out; a month is kept once it has settled.
      if (ok(hit)) keep[t] = hit;
      else if (now >= end + SETTLE) {
        keep[t] = v;
        fresh = true;
      }
    });
    if (fresh || Object.keys(saved).length !== Object.keys(keep).length)
      try {
        localStorage.setItem(key, JSON.stringify(keep));
      } catch {
        // Storage full or blocked.
      }
    return { closed, month: sums(rows, month, Infinity) };
  });
}
