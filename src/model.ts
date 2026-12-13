// Everything the views need, computed once per price series and shared by
// every view and layout. The static part depends only on the series; the
// "now" part is refreshed when the current slot changes.

import type { CardConfig, Day, HomeAssistant, PriceSeries } from './types';
import { readPrices } from './adapters';
import { buildDays, slotAt } from './timeline';
import { anomalies, type DayExtremes, type Extreme, extremes, levels, NO_LEVEL } from './compute';
import { headline, type PhraseInput, type Text, tomorrowText } from './phrase';
import type { Solar } from './solar';
import type { Win } from './windows';
import { MIN } from './time';

/**
 * Calculations that live in the lazy detail chunk (solar and appliance
 * windows). Without them the model simply has no solar data and no windows.
 */
export interface Extras {
  solar(
    days: Pair<Day | null>,
    cfg: CardConfig,
    hass: HomeAssistant,
    tz?: string,
  ): { key: string; sol: Pair<Solar | null> };
  windows(s: Static, cfg: CardConfig, now: number, tz?: string): (Win | undefined)[];
}

export type Pair<T> = [T, T];

/** Series-dependent data. A new object means the prices changed. */
export interface Static {
  key: string;
  days: Pair<Day | null>;
  lv: Pair<Uint8Array | null>;
  full: Pair<DayExtremes | undefined>;
  avg: Pair<number | undefined>;
  inj: Pair<Day | null>;
  injMax: Pair<Extreme | undefined>;
  anom: Pair<Int8Array | null>;
  /** Effective price and solar slots per day, when a forecast is configured. */
  sol: Pair<Solar | null>;
  currency: string;
  /** Highest value on the chart scale. */
  hi: number;
  /** Lowest value on the chart scale (0 unless prices go negative). */
  lo: number;
}

export interface Model extends Static {
  s: Static;
  now: number;
  /** Current slot of today, -1 when unknown. */
  idx: number;
  price: number;
  level: number;
  /** Next slot versus the current one: -1 cheaper, 0 same, 1 more expensive. */
  trend: number;
  anomaly: number;
  injPrice: number;
  ext: Pair<DayExtremes | undefined>;
  /** Best window per configured appliance. */
  wins: (Win | undefined)[];
  head: Text;
  sub: Text;
  /** Cheapest slot left today, when it is not the current one. */
  low?: Text;
}

export type History = Record<string, [number, number][]>;

const signature = (runs: PriceSeries[]): string =>
  runs.map((r) => r.start + ':' + r.resolutionMinutes + ':' + r.values.join()).join('|');

function at(day: Day | null, ts: number): number {
  if (!day) return NaN;
  const i = slotAt(day, ts);
  return i < 0 ? NaN : day.v[i];
}

export function buildStatic(
  cfg: CardConfig,
  hass: HomeAssistant,
  now: number,
  prev?: Static,
  fill?: (days: Pair<Day | null>, entity: string) => void,
  extras?: Extras,
): Static {
  const tz = hass.config && hass.config.time_zone;
  const fallback = (hass.config && hass.config.currency) || '€';
  const runs = readPrices(
    hass.states[cfg.entity],
    cfg.adapter,
    now,
    tz,
    cfg.generic,
    fallback === 'EUR' ? '€' : fallback,
  );
  const injRuns = cfg.entity_injection
    ? readPrices(
        hass.states[cfg.entity_injection],
        cfg.injection_adapter || cfg.adapter,
        now,
        tz,
        cfg.injection_generic || cfg.generic,
        fallback,
      )
    : [];
  const days = buildDays(runs, now, tz);
  const inj = buildDays(injRuns, now, tz);
  if (fill) {
    fill(days, cfg.entity);
    if (cfg.entity_injection) fill(inj, cfg.entity_injection);
  }
  const solar = extras ? extras.solar(days, cfg, hass, tz) : undefined;
  const key =
    (solar ? solar.key : '') +
    (days[0] ? days[0].start + ':' + days[0].res + ':' + days[0].v.join() : signature(runs)) +
    '#' +
    (days[1] ? days[1].v.join() : '') +
    '#' +
    inj.map((d) => (d ? d.v.join() : '')).join('#');
  if (prev && prev.key === key) return prev;

  const lv = days.map((d) => d && levels(d)) as Pair<Uint8Array | null>;
  const full = days.map((d) => (d ? extremes(d) : undefined)) as Pair<DayExtremes | undefined>;
  let hi = 0;
  let lo = 0;
  for (const d of [...days, ...inj])
    if (d)
      for (const x of d.v) {
        if (x > hi) hi = x;
        if (x < lo) lo = x;
      }
  const all = cfg.anomalies
    ? anomalies([...(days[0] ? days[0].v : []), ...(days[1] ? days[1].v : [])], cfg.anomaly_k)
    : null;
  const n0 = days[0] ? days[0].v.length : 0;
  return {
    key,
    days,
    lv,
    full,
    avg: [full[0] && full[0].avg, full[1] && full[1].avg],
    inj,
    injMax: inj.map((d) => {
      const e = d && extremes(d);
      return e ? e.max : undefined;
    }) as Pair<Extreme | undefined>,
    anom: [all && days[0] ? all.subarray(0, n0) : null, all && days[1] ? all.subarray(n0) : null],
    sol: solar ? solar.sol : [null, null],
    currency: (runs[0] && runs[0].currency) || fallback,
    hi: hi || 1,
    lo,
  };
}

/** Attach the time-dependent part. Returns `prev` when nothing visible changed slot-wise. */
/** The cheapest slot of today after the current one. */
function lowLeft(day: Day | null, idx: number): Text | undefined {
  if (!day || idx < 0) return;
  let best = idx;
  for (let i = idx + 1; i < day.v.length; i++) if (day.v[i] < day.v[best]) best = i;
  return best > idx ? { k: 'low_left', t: day.start + best * day.res * MIN } : undefined;
}

export function buildModel(
  s: Static,
  cfg: CardConfig,
  now: number,
  tz?: string,
  prev?: Model,
  extras?: Extras,
): Model {
  const today = s.days[0];
  const idx = today ? slotAt(today, now) : -1;
  const input: PhraseInput = {
    days: s.days,
    lv: s.lv,
    avg: s.avg,
    idx,
    now,
    publish: cfg.publish_time,
    tz,
  };
  const head = headline(input);
  const sub = tomorrowText(input);
  if (prev && prev.s === s && prev.idx === idx) {
    // Same slot: only the countdown texts move.
    prev.now = now;
    prev.head = head;
    prev.sub = sub;
    return prev;
  }
  const price = today && idx >= 0 ? today.v[idx] : NaN;
  let next = today && idx >= 0 ? today.v[idx + 1] : NaN;
  if (isNaN(next) && s.days[1] && today && idx === today.v.length - 1) next = s.days[1].v[0];
  const ext: Pair<DayExtremes | undefined> =
    cfg.today_scope === 'remaining' && today && idx > 0
      ? [extremes(today, idx), s.full[1]]
      : s.full;
  return {
    ...s,
    s,
    now,
    idx,
    wins: extras ? extras.windows(s, cfg, now, tz) : [],
    price,
    level: s.lv[0] && idx >= 0 ? s.lv[0][idx] : NO_LEVEL,
    trend: isNaN(next) || isNaN(price) || next === price ? 0 : next > price ? 1 : -1,
    anomaly: s.anom[0] && idx >= 0 ? s.anom[0][idx] : 0,
    injPrice: at(s.inj[0], now),
    ext,
    head,
    sub,
    low: lowLeft(today, idx),
  };
}
