// Energy and cost per slot for today, from a daily energy counter.

import type { Day } from '../types';
import { MIN } from '../time';

export interface Track {
  /** Start of the tracked day. */
  day: number;
  /** kWh per slot of the day. */
  e: number[];
  /** Last counter reading. */
  last: number;
  /** When the counter last changed. */
  at: number;
  /** True once recorder history has been merged. */
  hist?: boolean;
}

const KEY = 'pricetide-energy:';

export function load(entity: string, day: Day): Track {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + entity) || 'null');
    if (raw && raw.day === day.start && raw.e.length === day.v.length) return raw;
  } catch {
    // No storage: start empty and rely on history.
  }
  return { day: day.start, e: new Array(day.v.length).fill(0), last: NaN, at: 0 };
}

export function store(entity: string, track: Track): void {
  try {
    localStorage.setItem(KEY + entity, JSON.stringify(track));
  } catch {
    // Storage is optional.
  }
}

/** Add a new counter reading taken at `now`. Returns true when energy was added. */
export function feed(track: Track, day: Day, reading: number, now: number): boolean {
  if (isNaN(reading)) return false;
  // A lower reading means the daily counter was reset.
  const delta = isNaN(track.last) ? 0 : reading >= track.last ? reading - track.last : reading;
  track.last = reading;
  if (!delta) return false;
  const i = Math.floor((now - day.start) / (day.res * MIN));
  if (i >= 0 && i < track.e.length) track.e[i] += delta;
  track.at = now;
  return true;
}

/** Rebuild the whole day from recorder history ([timestamp, reading] pairs). */
export function rebuild(track: Track, day: Day, points: [number, number][]): void {
  if (!points.length) return;
  const fresh: Track = { day: day.start, e: new Array(day.v.length).fill(0), last: NaN, at: 0 };
  for (const [ts, v] of points) if (ts >= day.start) feed(fresh, day, v, ts);
  // History can lag a little behind the live value: keep what came after it.
  const lastTs = points[points.length - 1][0];
  const i0 = Math.max(0, Math.floor((lastTs - day.start) / (day.res * MIN)) + 1);
  for (let i = i0; i < track.e.length; i++) fresh.e[i] = track.e[i];
  track.e = fresh.e;
  track.hist = true;
}

/** Cost and energy totals; `mask` selects the slots counted in `part` (for example off-peak). */
export function totals(
  track: Track,
  prices: number[],
  mask?: (i: number) => boolean,
): { cost: number; kwh: number; part: number } {
  let cost = 0;
  let kwh = 0;
  let part = 0;
  for (let i = 0; i < track.e.length; i++) {
    const e = track.e[i];
    if (!e) continue;
    kwh += e;
    if (!isNaN(prices[i])) cost += e * prices[i];
    if (mask && mask(i)) part += e;
  }
  return { cost, kwh, part };
}
