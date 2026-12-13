// Headline generator. Pure: returns translation keys and arguments.

import type { Day } from './types';
import { MIN, parseHm, dayStart } from './time';
import { NO_LEVEL } from './compute';

export interface Text {
  /** Translation key. */
  k: string;
  /** Timestamp argument ({t}). */
  t?: number;
  /** Duration argument in ms ({d}). */
  d?: number;
  /** Percentage argument ({p}). */
  p?: number;
}

export interface PhraseInput {
  days: [Day | null, Day | null];
  lv: [Uint8Array | null, Uint8Array | null];
  /** Mean price of each day. */
  avg: [number | undefined, number | undefined];
  /** Current slot of today, -1 if unknown. */
  idx: number;
  now: number;
  publish: string;
  tz?: string;
}

/** Status of tomorrow's prices: comparison when known, countdown otherwise. */
export function tomorrowText(m: PhraseInput): Text {
  const [a, b] = m.avg;
  if (m.days[1] && b !== undefined) {
    if (!a) return { k: 'tomorrow_ready' };
    const p = Math.round(((b - a) / Math.abs(a)) * 100);
    return p
      ? { k: p < 0 ? 'tomorrow_cheaper' : 'tomorrow_pricier', p: Math.abs(p) }
      : { k: 'tomorrow_similar' };
  }
  const at = dayStart(m.now, m.tz) + (parseHm(m.publish) ?? 1230) * MIN;
  return at - m.now > MIN ? { k: 'tomorrow_in', d: at - m.now } : { k: 'tomorrow_waiting' };
}

/** Headline for the current moment. */
export function headline(m: PhraseInput): Text {
  const today = m.days[0];
  const lv = m.lv[0];
  if (!today || !lv || m.idx < 0 || lv[m.idx] === NO_LEVEL) return { k: 'no_data' };
  // Walk today from the current slot, then tomorrow.
  const seq: [number, number][] = [];
  for (let d = 0; d < 2; d++) {
    const day = m.days[d];
    const l = m.lv[d];
    if (!day || !l) break;
    for (let i = d ? 0 : m.idx; i < l.length; i++) {
      if (l[i] === NO_LEVEL) break;
      seq.push([day.start + i * day.res * MIN, l[i]]);
    }
  }
  const cur = seq[0][1];
  const find = (test: (l: number) => boolean): number | undefined => {
    const hit = seq.find((s) => test(s[1]));
    return hit && hit[0];
  };
  if (cur <= 1) {
    const end = find((l) => l > 1);
    return end ? { k: 'cheap_until', t: end } : { k: 'cheap_rest' };
  }
  if (cur >= 3) {
    const end = find((l) => l < 3);
    return end ? { k: 'expensive_until', t: end } : { k: 'expensive_rest' };
  }
  const peak = find((l) => l === 4);
  const cheap = find((l) => l <= 1);
  if (peak && (!cheap || peak < cheap)) return { k: 'peak_in', d: peak - m.now };
  return cheap ? { k: 'cheap_from', t: cheap } : { k: 'average_now' };
}
