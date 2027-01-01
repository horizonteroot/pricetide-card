// Data adapters: turn the attributes of a price entity into PriceSeries runs.

import type { AdapterName, GenericOptions, HassEntity, PriceSeries } from './types';
import { dayStart, HOUR, MIN, nextDay } from './time';

/** Attribute lists read by each list-based adapter, in order. */
const LISTS: Record<string, string[][]> = {
  // Each inner list is a set of alternatives; the first one found wins.
  nordpool: [
    ['raw_today', 'today'],
    ['raw_tomorrow', 'tomorrow'],
  ],
  entsoe: [['prices', 'prices_today'], ['prices_tomorrow']],
  epex_spot: [['data']],
  tibber: [['today'], ['tomorrow']],
};

const START_KEYS = ['start', 'start_time', 'startsAt', 'time', 'datetime', 'from'];
const END_KEYS = ['end', 'end_time', 'to'];
/** Price keys with the factor that converts them to currency per kWh (0 = entity unit). */
const PRICE_KEYS: [string, number][] = [
  ['price_per_kwh', 1],
  ['price_ct_per_kwh', 0.01],
  ['price_eur_per_mwh', 0.001],
  ['value', 0],
  ['price', 0],
  ['total', 0],
];

const CENTS: Record<string, string> = {
  'c€': '€',
  ct: '€',
  cent: '€',
  '¢': '$',
  öre: 'kr',
  øre: 'kr',
  p: '£',
};

/** Factor to currency/kWh and the display currency for a unit such as "€/MWh". */
export function parseUnit(unit: string | undefined, fallback = '€'): [number, string] {
  const [money = '', energy = ''] = (unit || '').split('/');
  let factor = /mwh/i.test(energy) ? 0.001 : 1;
  let currency = money.trim() || fallback;
  const cents = CENTS[currency] || CENTS[currency.toLowerCase()];
  if (cents) {
    factor *= 0.01;
    currency = cents;
  }
  if (currency === 'EUR') currency = '€';
  return [factor, currency];
}

/**
 * Adapter of an entity that is a price sensor beyond doubt. Of the PVPC sensors only
 * the PVPC one has `tariff`: the injection, MAG and OMIE sensors share `price_00h`.
 * Tibber and generic lists use attribute names that are too common to tell.
 */
export function detect(entity: HassEntity | undefined): AdapterName | undefined {
  const a = (entity && entity.attributes) || {};
  const first = (k: string): any => (Array.isArray(a[k]) && a[k][0]) || undefined;
  const d = first('data');
  return a.price_00h !== undefined && a.tariff !== undefined
    ? 'pvpc'
    : first('raw_today')
      ? 'nordpool'
      : first('prices_today')
        ? 'entsoe'
        : d && (d.price_per_kwh != null || d.price_ct_per_kwh != null)
          ? 'epex_spot'
          : undefined;
}

interface Point {
  t: number;
  e: number;
  v: number;
}

function pushRun(out: PriceSeries[], pts: Point[], currency: string): void {
  pts.sort((a, b) => a.t - b.t);
  let run: PriceSeries | undefined;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const next = pts[i + 1];
    const span =
      p.e > p.t
        ? p.e - p.t
        : next && next.t > p.t
          ? next.t - p.t
          : run
            ? run.resolutionMinutes * MIN
            : HOUR;
    const res = Math.round(span / MIN);
    if (
      !run ||
      run.resolutionMinutes !== res ||
      run.start + run.values.length * res * MIN !== p.t
    ) {
      run = { start: p.t, resolutionMinutes: res, values: [], currency, unit: currency + '/kWh' };
      out.push(run);
    }
    run.values.push(p.v);
  }
}

function readList(
  list: unknown,
  dayAt: number,
  factor: number,
  pts: Point[],
  opt?: GenericOptions,
): void {
  if (!Array.isArray(list) || !list.length) return;
  if (typeof list[0] !== 'object') {
    // Plain numbers: 23/24/25 values are hourly, 92/96/100 quarter-hourly.
    const res =
      (opt && opt.resolution) ||
      (list.length > 30 ? 15 : list.length > 12 ? 60 : 1440 / list.length);
    list.forEach((raw, i) => {
      const v = parseFloat(raw);
      if (!isNaN(v))
        pts.push({ t: dayAt + i * res * MIN, e: dayAt + (i + 1) * res * MIN, v: v * factor });
    });
    return;
  }
  for (const item of list) {
    if (!item) continue;
    const sk = (opt && opt.start_key) || START_KEYS.find((k) => item[k] != null);
    const ek = END_KEYS.find((k) => item[k] != null);
    let pk = opt && opt.price_key;
    let f = factor;
    if (!pk) {
      const found = PRICE_KEYS.find((k) => item[k[0]] != null);
      if (!found) continue;
      pk = found[0];
      f = found[1] || factor;
    }
    const t = sk ? Date.parse(item[sk]) : NaN;
    const v = parseFloat(item[pk]);
    if (isNaN(t) || isNaN(v)) continue;
    pts.push({ t, e: ek ? Date.parse(item[ek]) : 0, v: v * f });
  }
}

function pvpcDay(
  attrs: Record<string, any>,
  prefix: string,
  start: number,
  factor: number,
  pts: Point[],
): void {
  let i = 0;
  for (let h = 0; h < 24; h++) {
    const key = prefix + (h < 10 ? '0' : '') + h + 'h';
    // "price_02h_d" is the repeated hour on the 25-hour day; a missing hour is
    // the skipped one on the 23-hour day.
    for (const k of [key, key + '_d']) {
      const v = parseFloat(attrs[k]);
      if (isNaN(v)) continue;
      pts.push({ t: start + i * HOUR, e: start + (i + 1) * HOUR, v: v * factor });
      i++;
    }
  }
}

/**
 * Read every price the entity exposes. Returns one PriceSeries per contiguous
 * run with a single resolution (today hourly + tomorrow quarter-hourly gives two).
 */
export function readPrices(
  entity: HassEntity | undefined,
  adapter: AdapterName,
  now: number,
  tz?: string,
  opt?: GenericOptions,
  fallbackCurrency?: string,
): PriceSeries[] {
  const out: PriceSeries[] = [];
  if (!entity) return out;
  const attrs = entity.attributes || {};
  const [factor, parsed] = parseUnit(attrs.unit_of_measurement || attrs.unit, fallbackCurrency);
  const currency =
    typeof attrs.currency === 'string' && parsed === fallbackCurrency
      ? parseUnit(attrs.currency)[1]
      : parsed;
  const today = dayStart(now, tz);
  const tomorrow = nextDay(today, tz);
  const pts: Point[] = [];
  if (adapter === 'pvpc') {
    pvpcDay(attrs, 'price_', today, factor, pts);
    pvpcDay(attrs, 'price_next_day_', tomorrow, factor, pts);
  } else {
    const groups =
      adapter === 'generic'
        ? [[(opt && opt.attribute) || 'prices'], [(opt && opt.attribute_tomorrow) || '']]
        : LISTS[adapter] || [];
    groups.forEach((alts, g) => {
      const name = alts.find((a) => Array.isArray(attrs[a]) && attrs[a].length);
      if (name)
        readList(
          attrs[name],
          g ? tomorrow : today,
          factor,
          pts,
          adapter === 'generic' ? opt : undefined,
        );
    });
  }
  if (!pts.length) {
    // Entity with a bare state: keep at least the current hour.
    const v = parseFloat(entity.state);
    if (!isNaN(v)) {
      const t = Math.floor(now / HOUR) * HOUR;
      pts.push({ t, e: t + HOUR, v: v * factor });
    }
  }
  pushRun(out, pts, currency);
  return out;
}
