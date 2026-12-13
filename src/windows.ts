// Best time windows for appliances.

import type { Appliance, Day } from './types';
import { MIN, minuteOfDay, parseHm } from './time';

export interface Timeline {
  t0: number;
  /** Slot length in ms. */
  step: number;
  /** Price per slot, NaN where unknown. */
  p: number[];
  /** Effective price with solar (same as `p` without a forecast). */
  e: number[];
}

/** Single-resolution timeline from `from` to the end of the known prices (at most `cap` ms). */
export function timeline(
  days: (Day | null)[],
  eff: (number[] | null | undefined)[],
  from: number,
  cap = 36 * 60 * MIN,
): Timeline {
  let res = 60;
  for (const d of days) if (d) res = Math.min(res, d.res);
  const step = res * MIN;
  const t0 = Math.floor(from / step) * step;
  const p: number[] = [];
  const e: number[] = [];
  days.forEach((d, di) => {
    if (!d) return;
    const k = d.res / res;
    const ef = eff[di];
    for (let i = 0; i < d.v.length; i++)
      for (let j = 0; j < k; j++) {
        const ts = d.start + i * d.res * MIN + j * step;
        const n = Math.round((ts - t0) / step);
        if (n < 0 || ts - t0 >= cap) continue;
        p[n] = d.v[i];
        e[n] = ef ? ef[i] : d.v[i];
      }
  });
  for (let i = 0; i < p.length; i++) if (p[i] === undefined) p[i] = e[i] = NaN;
  return { t0, step, p, e };
}

export interface Win {
  start: number;
  end: number;
  /** Mean (effective) price over the window. */
  avg: number;
  /** Time ranges; more than one only for split windows. */
  parts: [number, number][];
  /** True when solar makes the window almost free. */
  free: boolean;
  /** Money saved versus starting right now, when energy_kwh is set. */
  save?: number;
}

/**
 * Cheapest window for an appliance. Contiguous windows use a sliding sum
 * (O(n)); split windows take the cheapest allowed slots.
 */
export function bestWindow(tl: Timeline, app: Appliance, tz?: string): Win | undefined {
  const stepMin = tl.step / MIN;
  const k = Math.max(1, Math.ceil(app.duration / stepMin));
  const cost = app.use_solar ? tl.e : tl.p;
  const n = cost.length;
  if (n < k) return undefined;
  const a = parseHm(app.earliest);
  const b = parseHm(app.latest);
  const ok = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (isNaN(cost[i])) continue;
    if (a === undefined && b === undefined) {
      ok[i] = 1;
      continue;
    }
    const m = minuteOfDay(tl.t0 + i * tl.step, tz);
    const lo = a ?? 0;
    const hi = b ?? 1440;
    // The slot must end by "latest"; the range may wrap past midnight.
    ok[i] = (lo < hi ? m >= lo && m + stepMin <= hi : m >= lo || m + stepMin <= hi) ? 1 : 0;
  }
  let pick: number[] | undefined;
  let sum = 0;
  if (app.contiguous === false) {
    const idx = [];
    for (let i = 0; i < n; i++) if (ok[i]) idx.push(i);
    if (idx.length < k) return undefined;
    pick = idx
      .sort((x, y) => cost[x] - cost[y] || x - y)
      .slice(0, k)
      .sort((x, y) => x - y);
    for (const i of pick) sum += cost[i];
  } else {
    let run = 0;
    let bad = 0;
    let best = -1;
    let bestSum = Infinity;
    for (let i = 0; i < n; i++) {
      if (ok[i]) run += cost[i];
      else bad++;
      if (i >= k) {
        if (ok[i - k]) run -= cost[i - k];
        else bad--;
      }
      if (i >= k - 1 && !bad && run < bestSum - 1e-9) {
        bestSum = run;
        best = i - k + 1;
      }
    }
    if (best < 0) return undefined;
    pick = Array.from({ length: k }, (_, j) => best + j);
    sum = bestSum;
  }
  const parts: [number, number][] = [];
  let raw = 0;
  for (const i of pick) {
    const s = tl.t0 + i * tl.step;
    const last = parts[parts.length - 1];
    if (last && last[1] === s) last[1] = s + tl.step;
    else parts.push([s, s + tl.step]);
    raw += tl.p[i];
  }
  const win: Win = {
    start: parts[0][0],
    end: parts[parts.length - 1][1],
    avg: sum / k,
    parts,
    free: !!app.use_solar && raw > 0 && sum < raw * 0.25,
  };
  if (app.energy_kwh) {
    let now = 0;
    for (let i = 0; i < k; i++) now += cost[i];
    if (!isNaN(now)) win.save = ((now - sum) / k) * app.energy_kwh;
  }
  return win;
}

/** Runs of the most expensive level from slot `from` on, as time ranges (at most `max`). */
export function avoidRanges(
  day: Day | null,
  lv: Uint8Array | null,
  from: number,
  max = 2,
): [number, number][] {
  const out: [number, number][] = [];
  if (!day || !lv) return out;
  const step = day.res * MIN;
  for (let i = Math.max(0, from); i < lv.length; i++) {
    if (lv[i] !== 4) continue;
    const s = day.start + i * step;
    const last = out[out.length - 1];
    if (last && last[1] === s) last[1] = s + step;
    else out.push([s, s + step]);
  }
  return out.slice(0, max);
}
