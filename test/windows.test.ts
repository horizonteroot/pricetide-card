import { describe, expect, it } from 'vitest';
import { avoidRanges, bestWindow, timeline } from '../src/windows';
import { effectivePrice, solarPower } from '../src/solar';
import { levels } from '../src/compute';
import type { Day } from '../src/types';
import { D0, H, Q, TODAY, TOMORROW, TZ } from './helpers';

const day = (v: number[], start = D0, res = 60): Day => ({
  start,
  end: start + v.length * res * 60000,
  res,
  v,
  n: v.length,
});
const days: [Day, Day] = [day(TODAY), day(TOMORROW, D0 + 24 * H)];
const NOW = D0 + 17.5 * H;

describe('timeline', () => {
  it('starts at the current slot and joins both days', () => {
    const tl = timeline(days, [null, null], NOW);
    expect(tl.t0).toBe(D0 + 17 * H);
    expect(tl.step).toBe(H);
    expect(tl.p).toHaveLength(31);
    expect(tl.p[0]).toBe(TODAY[17]);
    expect(tl.p[7]).toBe(TOMORROW[0]);
  });
  it('uses the finest resolution on mixed days and caps the horizon at 36 h', () => {
    const quarter = day(
      Array.from({ length: 96 }, (_, i) => i),
      D0 + 24 * H,
      15,
    );
    const tl = timeline([days[0], quarter], [null, null], D0 + 2 * H);
    expect(tl.step).toBe(Q);
    expect(tl.p.slice(0, 4)).toEqual([TODAY[2], TODAY[2], TODAY[2], TODAY[2]]);
    expect(tl.p).toHaveLength(144);
  });
});

describe('best window', () => {
  const tl = timeline(days, [null, null], NOW);
  it('finds the cheapest contiguous window with a sliding sum', () => {
    const w = bestWindow(tl, { name: 'ev', duration: 240 }, TZ)!;
    expect(w.start).toBe(D0 + 26 * H);
    expect(w.end).toBe(D0 + 30 * H);
    expect(w.avg).toBeCloseTo((0.084 + 0.079 + 0.078 + 0.082) / 4, 6);
    expect(w.parts).toHaveLength(1);
  });
  it('matches a brute-force search', () => {
    for (const k of [1, 2, 3, 5, 8]) {
      let best = Infinity;
      for (let i = 0; i + k <= tl.p.length; i++)
        best = Math.min(best, tl.p.slice(i, i + k).reduce((a, b) => a + b, 0) / k);
      expect(bestWindow(tl, { name: 'x', duration: k * 60 }, TZ)!.avg).toBeCloseTo(best, 9);
    }
  });
  it('respects earliest and latest, also across midnight', () => {
    const evening = bestWindow(
      tl,
      { name: 'x', duration: 120, earliest: '18:00', latest: '23:00' },
      TZ,
    )!;
    // Tomorrow evening is cheaper than tonight and still inside the horizon.
    expect(evening.start).toBe(D0 + 45 * H);
    const night = bestWindow(
      tl,
      { name: 'x', duration: 180, earliest: '22:00', latest: '03:00' },
      TZ,
    )!;
    expect(night.start).toBe(D0 + 24 * H);
    expect(night.end).toBe(D0 + 27 * H);
    expect(
      bestWindow(tl, { name: 'x', duration: 300, earliest: '22:00', latest: '02:00' }, TZ),
    ).toBeUndefined();
  });
  it('split windows take the cheapest slots and merge neighbours', () => {
    const w = bestWindow(tl, { name: 'pool', duration: 300, contiguous: false }, TZ)!;
    expect(w.parts).toEqual([[D0 + 25 * H, D0 + 30 * H]]);
    const odd = timeline([day([5, 1, 9, 1, 9, 1, 9, 9])], [null], D0);
    const s = bestWindow(odd, { name: 'x', duration: 180, contiguous: false }, TZ)!;
    expect(s.parts).toEqual([
      [D0 + H, D0 + 2 * H],
      [D0 + 3 * H, D0 + 4 * H],
      [D0 + 5 * H, D0 + 6 * H],
    ]);
    expect(s.avg).toBe(1);
  });
  it('rounds the duration up to the resolution and reports the saving', () => {
    const w = bestWindow(tl, { name: 'x', duration: 90, energy_kwh: 2 }, TZ)!;
    expect(w.end - w.start).toBe(2 * H);
    const now = (TODAY[17] + TODAY[18]) / 2;
    expect(w.save).toBeCloseTo((now - w.avg) * 2, 6);
  });
  it('needs enough known slots', () => {
    expect(
      bestWindow(timeline([day([1, 2])], [null], D0), { name: 'x', duration: 180 }, TZ),
    ).toBeUndefined();
    const gap = timeline([day([1, NaN, 1, 5, 5])], [null], D0);
    expect(bestWindow(gap, { name: 'x', duration: 120 }, TZ)!.start).toBe(D0 + 2 * H);
  });
});

describe('solar effective price', () => {
  const sunny = { state: '14.2', attributes: { unit_of_measurement: 'kWh' } };
  it('spreads the daily forecast as a bell between sunrise and sunset', () => {
    const pv = solarPower(days[0], sunny, 8 * 60, 18 * 60, TZ)!;
    expect(pv[3]).toBe(0);
    expect(pv[20]).toBe(0);
    expect(pv[12]).toBeGreaterThan(pv[9]);
    const kwh = pv.reduce((a, b) => a + b, 0) / 1000;
    expect(kwh).toBeGreaterThan(13.5);
    expect(kwh).toBeLessThan(14.9);
  });
  it('uses an hourly breakdown when the entity has one', () => {
    const e = {
      state: '5',
      attributes: {
        detailedHourly: [{ period_start: new Date(D0 + 12 * H).toISOString(), pv_estimate: 2.5 }],
      },
    };
    const pv = solarPower(days[0], e, 0, 0, TZ)!;
    expect(pv[12]).toBe(2500);
    expect(pv[11]).toBe(0);
    const wh = {
      state: '5',
      attributes: { wh_hours: { [new Date(D0 + 10 * H).toISOString()]: 800 } },
    };
    expect(solarPower(days[0], wh, 0, 0, TZ)![10]).toBe(800);
  });
  it('effective price is price times the imported share', () => {
    const pv = TODAY.map((_, h) => (h === 12 ? 2000 : h === 10 ? 100 : 0));
    const s = effectivePrice(days[0], pv, 400)!;
    expect(s.eff[12]).toBe(0);
    expect(s.sun[12]).toBe(1);
    expect(s.eff[10]).toBeCloseTo(TODAY[10] * 0.75, 9);
    expect(s.sun[10]).toBe(0);
    expect(s.eff[3]).toBe(TODAY[3]);
    expect(effectivePrice(days[0], null, 400)).toBeNull();
  });
  it('a solar appliance lands on the sunny hours and is almost free', () => {
    const pv = TODAY.map((_, h) => (h >= 11 && h <= 14 ? 3000 : 0));
    const sol = [effectivePrice(days[0], pv, 400), effectivePrice(days[1], pv, 400)];
    const tl = timeline(
      days,
      sol.map((x) => x!.eff),
      D0 + 6 * H,
    );
    const w = bestWindow(tl, { name: 'heater', duration: 120, use_solar: true }, TZ)!;
    expect(w.start).toBe(D0 + 11 * H);
    expect(w.free).toBe(true);
    const plain = bestWindow(tl, { name: 'heater', duration: 120 }, TZ)!;
    expect(plain.free).toBe(false);
    expect(plain.start).not.toBe(w.start);
  });
});

describe('avoid', () => {
  it('lists the most expensive runs still ahead', () => {
    const lv = levels(days[0]);
    expect(avoidRanges(days[0], lv, 0)).toEqual([
      [D0 + 10 * H, D0 + 11 * H],
      [D0 + 18 * H, D0 + 22 * H],
    ]);
    expect(avoidRanges(days[0], lv, 20)).toEqual([[D0 + 20 * H, D0 + 22 * H]]);
    expect(avoidRanges(null, null, 0)).toEqual([]);
  });
});
