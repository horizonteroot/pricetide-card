// Turns adapter output into per-day slot arrays.

import type { Day, PriceSeries } from './types';
import { dayStart, MIN, nextDay } from './time';

function makeDay(runs: PriceSeries[], start: number, end: number): Day | null {
  let res = 0;
  for (const r of runs) {
    const rEnd = r.start + r.values.length * r.resolutionMinutes * MIN;
    if (rEnd > start && r.start < end)
      res = res ? Math.min(res, r.resolutionMinutes) : r.resolutionMinutes;
  }
  if (!res) return null;
  const step = res * MIN;
  const len = Math.round((end - start) / step);
  const v: number[] = new Array(len).fill(NaN);
  let n = 0;
  for (const r of runs) {
    const rStep = r.resolutionMinutes * MIN;
    for (let j = 0; j < r.values.length; j++) {
      const t = r.start + j * rStep;
      if (t + rStep <= start || t >= end) continue;
      const from = Math.max(0, Math.round((t - start) / step));
      const to = Math.min(len, Math.round((t + rStep - start) / step));
      for (let i = from; i < to; i++) {
        if (isNaN(v[i])) n++;
        v[i] = r.values[j];
      }
    }
  }
  return n ? { start, end, res, v, n } : null;
}

/** Today and tomorrow (local days of `tz`) from the adapter runs. */
export function buildDays(runs: PriceSeries[], now: number, tz?: string): [Day | null, Day | null] {
  const t0 = dayStart(now, tz);
  const t1 = nextDay(t0, tz);
  return [makeDay(runs, t0, t1), makeDay(runs, t1, nextDay(t1, tz))];
}

/**
 * Fill unknown slots that are already in the past from recorder history
 * (`points` are [timestamp, price] state changes sorted by time).
 */
export function fillPast(day: Day, points: [number, number][], now: number): boolean {
  let changed = false;
  let p = 0;
  let last = NaN;
  const step = day.res * MIN;
  for (let i = 0; i < day.v.length; i++) {
    const t = day.start + i * step;
    if (t > now) break;
    // Price in force during the slot: the last change before its end.
    while (p < points.length && points[p][0] < t + step) last = points[p++][1];
    if (isNaN(day.v[i]) && !isNaN(last) && p > 0 && points[p - 1][0] >= day.start - step) {
      day.v[i] = last;
      day.n++;
      changed = true;
    }
  }
  return changed;
}

/** Index of the slot that contains `ts`, or -1 outside the day. */
export const slotAt = (day: Day, ts: number): number =>
  ts < day.start || ts >= day.end ? -1 : Math.floor((ts - day.start) / (day.res * MIN));

/** Start timestamp of slot `i`. */
export const slotStart = (day: Day, i: number): number => day.start + i * day.res * MIN;
