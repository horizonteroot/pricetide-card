import { describe, expect, it } from 'vitest';
import { parseUnit, readPrices } from '../src/adapters';
import { buildDays, fillPast } from '../src/timeline';
import { D0, H, pvpc, Q, quarterList, TODAY, TOMORROW, TZ } from './helpers';

const NOW = D0 + 17.5 * H;

describe('unit detection', () => {
  it('converts MWh and cents to currency per kWh', () => {
    expect(parseUnit('€/kWh')).toEqual([1, '€']);
    expect(parseUnit('EUR/MWh')).toEqual([0.001, '€']);
    expect(parseUnit('c€/kWh')[0]).toBeCloseTo(0.01);
    expect(parseUnit('ct/kWh')).toEqual([0.01, '€']);
    expect(parseUnit('öre/kWh')).toEqual([0.01, 'kr']);
    expect(parseUnit(undefined, 'SEK')).toEqual([1, 'SEK']);
  });
});

describe('pvpc adapter', () => {
  it('reads 24 hourly prices for today and tomorrow as one run', () => {
    const runs = readPrices(pvpc(TODAY, TOMORROW), 'pvpc', NOW, TZ);
    expect(runs).toHaveLength(1);
    expect(runs[0].start).toBe(D0);
    expect(runs[0].resolutionMinutes).toBe(60);
    expect(runs[0].values).toHaveLength(48);
    expect(runs[0].unit).toBe('€/kWh');
    const [today, tomorrow] = buildDays(runs, NOW, TZ);
    expect(today!.v).toEqual(TODAY);
    expect(tomorrow!.v).toEqual(TOMORROW);
  });

  it('has no tomorrow before the prices are published', () => {
    const [today, tomorrow] = buildDays(readPrices(pvpc(TODAY), 'pvpc', NOW, TZ), NOW, TZ);
    expect(today!.n).toBe(24);
    expect(tomorrow).toBeNull();
  });

  it('handles the 23-hour day (no 02h attribute)', () => {
    const start = Date.UTC(2026, 2, 28, 23); // 29 March 2026 00:00 CET
    const e = pvpc(TODAY);
    delete e.attributes.price_02h;
    const [today] = buildDays(readPrices(e, 'pvpc', start + 12 * H, TZ), start + 12 * H, TZ);
    expect(today!.v).toHaveLength(23);
    expect(today!.end - today!.start).toBe(23 * H);
    expect(today!.v[2]).toBe(TODAY[3]);
  });

  it('handles the 25-hour day (price_02h_d)', () => {
    const start = Date.UTC(2026, 9, 24, 22); // 25 October 2026 00:00 CEST
    const e = pvpc(TODAY);
    e.attributes.price_02h_d = 0.5;
    const [today] = buildDays(readPrices(e, 'pvpc', start + 12 * H, TZ), start + 12 * H, TZ);
    expect(today!.v).toHaveLength(25);
    expect(today!.v[3]).toBe(0.5);
    expect(today!.v[4]).toBe(TODAY[3]);
  });

  it('converts EUR/MWh and cents', () => {
    const mwh = readPrices(
      pvpc(
        TODAY.map((v) => v * 1000),
        undefined,
        '€/MWh',
      ),
      'pvpc',
      NOW,
      TZ,
    );
    expect(mwh[0].values[4]).toBeCloseTo(0.092, 6);
    const cents = readPrices(
      pvpc(
        TODAY.map((v) => v * 100),
        undefined,
        'c€/kWh',
      ),
      'pvpc',
      NOW,
      TZ,
    );
    expect(cents[0].values[4]).toBeCloseTo(0.092, 6);
    expect(cents[0].currency).toBe('€');
  });

  it('falls back to the bare state', () => {
    const runs = readPrices({ state: '0.2', attributes: {} }, 'pvpc', NOW, TZ);
    expect(runs[0].values).toEqual([0.2]);
    expect(runs[0].start).toBe(D0 + 17 * H);
  });
});

describe('list adapters', () => {
  it('generic: 96 quarter-hour entries', () => {
    const e = {
      state: '0.1',
      attributes: { unit_of_measurement: '€/kWh', prices: quarterList(D0) },
    };
    const runs = readPrices(e, 'generic', NOW, TZ);
    expect(runs[0].resolutionMinutes).toBe(15);
    const [today] = buildDays(runs, NOW, TZ);
    expect(today!.v).toHaveLength(96);
    expect(today!.res).toBe(15);
  });

  it('generic: mixed day, hourly today and quarter-hourly tomorrow', () => {
    const hourly = TODAY.map((price, h) => ({ start: new Date(D0 + h * H).toISOString(), price }));
    const e = {
      state: '0.1',
      attributes: { data: hourly, next: quarterList(D0 + 24 * H) },
    };
    const runs = readPrices(e, 'generic', NOW, TZ, {
      attribute: 'data',
      attribute_tomorrow: 'next',
    });
    expect(runs.map((r) => r.resolutionMinutes)).toEqual([60, 15]);
    const [today, tomorrow] = buildDays(runs, NOW, TZ);
    expect(today!.res).toBe(60);
    expect(today!.v).toEqual(TODAY);
    expect(tomorrow!.res).toBe(15);
    expect(tomorrow!.v).toHaveLength(96);
  });

  it('generic: mixed resolutions inside one day use the finest', () => {
    const list = [
      ...TODAY.slice(0, 12).map((price, h) => ({
        start: new Date(D0 + h * H).toISOString(),
        end: new Date(D0 + (h + 1) * H).toISOString(),
        price,
      })),
      ...quarterList(D0 + 12 * H, 48),
    ];
    const [today] = buildDays(
      readPrices({ state: '', attributes: { prices: list } }, 'generic', NOW, TZ),
      NOW,
      TZ,
    );
    expect(today!.res).toBe(15);
    expect(today!.v).toHaveLength(96);
    expect(today!.v.slice(0, 4)).toEqual([TODAY[0], TODAY[0], TODAY[0], TODAY[0]]);
  });

  it('generic: plain array with custom keys and resolution', () => {
    const e = { state: '', attributes: { arr: Array.from({ length: 48 }, (_, i) => i) } };
    const runs = readPrices(e, 'generic', NOW, TZ, { attribute: 'arr', resolution: 30 });
    expect(runs[0].resolutionMinutes).toBe(30);
    expect(runs[0].start).toBe(D0);
    const custom = {
      state: '',
      attributes: {
        rows: [
          { ts: new Date(D0).toISOString(), eur: 0.3 },
          { ts: new Date(D0 + H).toISOString(), eur: 0.4 },
        ],
      },
    };
    const r2 = readPrices(custom, 'generic', NOW, TZ, {
      attribute: 'rows',
      start_key: 'ts',
      price_key: 'eur',
    });
    expect(r2[0].values).toEqual([0.3, 0.4]);
  });

  it('nordpool: raw_today / raw_tomorrow, with number arrays as fallback', () => {
    const raw = (start: number) =>
      TODAY.map((value, h) => ({
        start: new Date(start + h * H).toISOString(),
        end: new Date(start + (h + 1) * H).toISOString(),
        value,
      }));
    const e = {
      state: '',
      attributes: {
        unit: 'EUR/kWh',
        currency: 'EUR',
        raw_today: raw(D0),
        raw_tomorrow: raw(D0 + 24 * H),
      },
    };
    const [a, b] = buildDays(readPrices(e, 'nordpool', NOW, TZ), NOW, TZ);
    expect(a!.v).toEqual(TODAY);
    expect(b!.n).toBe(24);
    const plain = { state: '', attributes: { today: TODAY, tomorrow: TOMORROW } };
    const [c, d] = buildDays(readPrices(plain, 'nordpool', NOW, TZ), NOW, TZ);
    expect(c!.v).toEqual(TODAY);
    expect(d!.v).toEqual(TOMORROW);
  });

  it('entsoe: prices list of {time, price}', () => {
    const prices = [...TODAY, ...TOMORROW].map((price, h) => ({
      time: new Date(D0 + h * H).toISOString(),
      price,
    }));
    const [a, b] = buildDays(
      readPrices({ state: '', attributes: { prices } }, 'entsoe', NOW, TZ),
      NOW,
      TZ,
    );
    expect(a!.v).toEqual(TODAY);
    expect(b!.v).toEqual(TOMORROW);
  });

  it('epex_spot: data list with per-key units', () => {
    const data = TODAY.map((v, h) => ({
      start_time: new Date(D0 + h * H).toISOString(),
      end_time: new Date(D0 + (h + 1) * H).toISOString(),
      price_ct_per_kwh: v * 100,
    }));
    const e = { state: '', attributes: { unit_of_measurement: '€/MWh', data } };
    const [a] = buildDays(readPrices(e, 'epex_spot', NOW, TZ), NOW, TZ);
    expect(a!.v[4]).toBeCloseTo(0.092, 6);
  });

  it('tibber: today / tomorrow lists of {startsAt, total}', () => {
    const list = (start: number, src: number[]) =>
      src.map((total, h) => ({ startsAt: new Date(start + h * H).toISOString(), total }));
    const e = {
      state: '',
      attributes: { today: list(D0, TODAY), tomorrow: list(D0 + 24 * H, TOMORROW) },
    };
    const [a, b] = buildDays(readPrices(e, 'tibber', NOW, TZ), NOW, TZ);
    expect(a!.v).toEqual(TODAY);
    expect(b!.v).toEqual(TOMORROW);
  });
});

describe('history fill', () => {
  it('fills past slots the entity no longer has, and only those', () => {
    const list = quarterList(D0 + 12 * H, 48);
    const [today] = buildDays(
      readPrices({ state: '', attributes: { prices: list } }, 'generic', NOW, TZ),
      NOW,
      TZ,
    );
    expect(today!.n).toBe(48);
    const points: [number, number][] = Array.from({ length: 12 }, (_, h) => [
      D0 + h * H + 2000,
      0.2 + h / 100,
    ]);
    expect(fillPast(today!, points, NOW)).toBe(true);
    expect(today!.n).toBe(96);
    expect(today!.v[0]).toBe(0.2);
    expect(today!.v[5]).toBeCloseTo(0.21);
    expect(today!.v[48]).toBe(list[0].price);
    expect(Q).toBe(900000);
  });
});
