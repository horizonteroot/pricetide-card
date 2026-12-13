// Pure price maths: percentile levels, extremes and anomalies.

import type { Day } from './types';
import { MIN } from './time';

export const NO_LEVEL = 9;

/** Five percentile levels (0 cheapest .. 4 most expensive) for each slot of a day. */
export function levels(day: Day): Uint8Array {
  const known = day.v.filter((x) => !isNaN(x)).sort((a, b) => a - b);
  const out = new Uint8Array(day.v.length).fill(NO_LEVEL);
  if (!known.length) return out;
  const cut = [0.2, 0.4, 0.6, 0.8].map(
    (q) => known[Math.min(known.length - 1, Math.floor(q * known.length))],
  );
  const flat = known[0] === known[known.length - 1];
  for (let i = 0; i < out.length; i++) {
    const x = day.v[i];
    if (isNaN(x)) continue;
    let l = 0;
    if (!flat) while (l < 4 && x >= cut[l]) l++;
    out[i] = flat ? 2 : l;
  }
  return out;
}

export interface Extreme {
  /** First slot of the extreme. */
  i: number;
  /** Price (mean price for hour extremes). */
  v: number;
  /** Other slots with exactly the same price. */
  ties: number;
  start: number;
  end: number;
}

export interface DayExtremes {
  min: Extreme;
  max: Extreme;
  /** Cheapest and most expensive full hour; only when slots are shorter than an hour. */
  hmin?: Extreme;
  hmax?: Extreme;
  avg: number;
}

function scan(day: Day, from: number, width: number): [Extreme, Extreme] | undefined {
  const step = day.res * MIN;
  let lo: Extreme | undefined;
  let hi: Extreme | undefined;
  let sum = 0;
  let bad = 0;
  const v = day.v;
  for (let i = from; i < v.length; i++) {
    const x = v[i];
    if (isNaN(x)) bad++;
    else sum += x;
    const out = i - width;
    if (out >= from) {
      if (isNaN(v[out])) bad--;
      else sum -= v[out];
    }
    const s = i - width + 1;
    if (s < from || bad) continue;
    // Round away float noise so equal windows tie.
    const m = Math.round((sum / width) * 1e7) / 1e7;
    const start = day.start + s * step;
    if (!lo || m < lo.v) lo = { i: s, v: m, ties: 0, start, end: start + width * step };
    else if (m === lo.v) lo.ties++;
    if (!hi || m > hi.v) hi = { i: s, v: m, ties: 0, start, end: start + width * step };
    else if (m === hi.v) hi.ties++;
  }
  return lo && hi ? [lo, hi] : undefined;
}

/**
 * Cheapest and most expensive slot of a day, plus the cheapest and most
 * expensive full hour when the day has sub-hourly slots. Ties keep the
 * earliest slot and count the rest. `from` skips slots before it.
 */
export function extremes(day: Day, from = 0): DayExtremes | undefined {
  const slot = scan(day, from, 1);
  if (!slot) return undefined;
  let sum = 0;
  let n = 0;
  for (let i = from; i < day.v.length; i++)
    if (!isNaN(day.v[i])) {
      sum += day.v[i];
      n++;
    }
  const out: DayExtremes = { min: slot[0], max: slot[1], avg: sum / n };
  if (day.res < 60) {
    const hour = scan(day, from, Math.round(60 / day.res));
    if (hour) {
      out.hmin = hour[0];
      out.hmax = hour[1];
    }
  }
  return out;
}

/**
 * Robust outliers: slots outside median +/- k * MAD of the values given.
 * Returns 1 for a spike, -1 for unusually cheap, 0 otherwise.
 */
export function anomalies(values: number[], k: number): Int8Array {
  const out = new Int8Array(values.length);
  const known = values.filter((x) => !isNaN(x)).sort((a, b) => a - b);
  if (known.length < 8) return out;
  const mid = (a: number[]): number => (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
  const med = mid(known);
  const mad = mid(known.map((x) => Math.abs(x - med)).sort((a, b) => a - b));
  if (!(mad > 0)) return out;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - med;
    if (d > k * mad) out[i] = 1;
    else if (d < -k * mad) out[i] = -1;
  }
  return out;
}
