import { describe, expect, it } from 'vitest';
import { anomalies, extremes, levels } from '../src/compute';
import { period, PEAK, FLAT, VALLEY } from '../src/tariff';
import { headline, tomorrowText } from '../src/phrase';
import { say } from '../src/i18n';
import type { Day } from '../src/types';
import { D0, H, Q, TODAY, TOMORROW, TZ } from './helpers';

const day = (v: number[], start = D0, res = 60): Day => ({
  start,
  end: start + v.length * res * 60000,
  res,
  v,
  n: v.filter((x) => !isNaN(x)).length,
});

describe('levels', () => {
  it('splits a day into five percentile levels', () => {
    const lv = levels(day(TODAY));
    expect(lv[4]).toBe(0);
    expect(lv[19]).toBe(4);
    expect(new Set(lv).size).toBe(5);
    expect([...lv].filter((l) => l === 0).length).toBeGreaterThanOrEqual(4);
  });
  it('marks unknown slots and flat days', () => {
    expect([...levels(day([1, 1, 1, NaN]))]).toEqual([2, 2, 2, 9]);
  });
});

describe('extremes', () => {
  it('finds min and max slot with time', () => {
    const e = extremes(day(TODAY))!;
    expect(e.min).toMatchObject({ i: 4, v: 0.092, ties: 0, start: D0 + 4 * H, end: D0 + 5 * H });
    expect(e.max).toMatchObject({ i: 19, v: 0.281 });
    expect(e.hmin).toBeUndefined();
  });
  it('keeps the earliest slot on ties and counts the others', () => {
    const e = extremes(day([3, 1, 2, 1, 5, 1, 5]))!;
    expect(e.min).toMatchObject({ i: 1, ties: 2 });
    expect(e.max).toMatchObject({ i: 4, ties: 1 });
  });
  it('quarter-hour days: exact slot and cheapest full hour', () => {
    const v = Array.from({ length: 96 }, () => 0.2);
    v[13] = 0.05; // 03:15
    v[40] = 0.1;
    v[41] = 0.1;
    v[42] = 0.1;
    v[43] = 0.1; // 10:00-11:00
    v[80] = 0.9;
    const e = extremes(day(v, D0, 15))!;
    expect(e.min).toMatchObject({ i: 13, start: D0 + 13 * Q, end: D0 + 14 * Q });
    expect(e.hmin).toMatchObject({ i: 40, start: D0 + 10 * H, end: D0 + 11 * H });
    expect(e.hmin!.v).toBeCloseTo(0.1);
    expect(e.max.i).toBe(80);
    expect(e.hmax!.i).toBe(77);
  });
  it('remaining scope skips past slots', () => {
    const e = extremes(day(TODAY), 17)!;
    expect(e.min.i).toBe(23);
    expect(e.max.i).toBe(19);
  });
  it('ignores unknown slots', () => {
    expect(extremes(day([NaN, NaN]))).toBeUndefined();
    expect(extremes(day([NaN, 2, 1]))!.min.i).toBe(2);
  });
});

describe('anomalies', () => {
  it('flags values outside median +/- k MAD', () => {
    const v = [10, 11, 10, 12, 11, 10, 11, 12, 10, 40, 11, -20];
    const a = anomalies(v, 3);
    expect(a[9]).toBe(1);
    expect(a[11]).toBe(-1);
    expect([...a].filter(Boolean)).toHaveLength(2);
    expect([...anomalies(v, 100)].some(Boolean)).toBe(false);
  });
});

describe('2.0TD periods', () => {
  const o = { weekends: true, holidays: true, extra: [] as string[] };
  it('weekday periods', () => {
    expect(period(D0 + 3 * H, TZ, o)).toBe(VALLEY);
    expect(period(D0 + 8 * H, TZ, o)).toBe(FLAT);
    expect(period(D0 + 10 * H, TZ, o)).toBe(PEAK);
    expect(period(D0 + 14 * H, TZ, o)).toBe(FLAT);
    expect(period(D0 + 18 * H, TZ, o)).toBe(PEAK);
    expect(period(D0 + 22 * H, TZ, o)).toBe(FLAT);
  });
  it('weekends and national holidays are valley when enabled', () => {
    const saturday = D0 + 4 * 24 * H + 11 * H;
    expect(period(saturday, TZ, o)).toBe(VALLEY);
    expect(period(saturday, TZ, { ...o, weekends: false })).toBe(PEAK);
    const xmas = Date.UTC(2026, 11, 25, 10); // Friday 25 December 11:00
    expect(period(xmas, TZ, o)).toBe(VALLEY);
    expect(period(xmas, TZ, { ...o, holidays: false })).toBe(PEAK);
    expect(period(D0 + 11 * H, TZ, { ...o, extra: ['12-15'] })).toBe(VALLEY);
    expect(period(D0 + 11 * H, TZ, { ...o, extra: ['2026-12-15'] })).toBe(VALLEY);
  });
});

describe('headline', () => {
  const days: [Day, Day] = [day(TODAY), day(TOMORROW, D0 + 24 * H)];
  const input = (hour: number, withTomorrow = true) => {
    const d: [Day, Day | null] = [days[0], withTomorrow ? days[1] : null];
    return {
      days: d,
      lv: d.map((x) => x && levels(x)) as [Uint8Array, Uint8Array | null],
      avg: d.map((x) => x && extremes(x)!.avg) as [number, number | undefined],
      idx: Math.floor(hour),
      now: D0 + hour * H,
      publish: '20:30',
      tz: TZ,
    };
  };
  it('cheap, expensive and peak countdown, in both languages', () => {
    expect(say('en', headline(input(3)), TZ)).toBe('Electricity is cheap until 08:00');
    expect(say('es', headline(input(3)), TZ)).toBe('La luz está barata hasta las 08:00');
    expect(say('en', headline(input(19.2)), TZ)).toBe('Electricity is expensive until 22:00');
    expect(say('en', headline(input(17.5333)), TZ)).toBe('Peak starts in 28 min');
    expect(say('es', headline(input(17.5333)), TZ)).toBe('La punta empieza en 28 min');
  });
  it('no data', () => {
    expect(headline({ ...input(3), idx: -1 }).k).toBe('no_data');
  });
  it('tomorrow comparison and countdown', () => {
    expect(say('en', tomorrowText(input(21)), TZ)).toBe('Tomorrow is 12 % cheaper');
    expect(say('es', tomorrowText(input(21)), TZ)).toBe('Mañana es un 12 % más barato');
    expect(say('en', tomorrowText(input(15.25, false)), TZ)).toBe(
      "Tomorrow's prices in ~5 h 15 min",
    );
    expect(say('en', tomorrowText(input(21, false)), TZ)).toBe("Waiting for tomorrow's prices");
  });
});
