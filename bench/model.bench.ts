// Performance budget for the calculations (rule R5):
//   full recalculation of 2 days x 96 slots with every extra  < 2 ms
//   hass update that does not touch the card                   < 0.3 ms
import { describe, expect, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import '../src/pricetide-card';
import type { PriceTideCard } from '../src/pricetide-card';
import { normalize } from '../src/config';
import { buildModel, buildStatic } from '../src/model';
import { barsGeom } from '../src/views/bars';
import { D0, H, hass, quarterList, TZ } from '../test/helpers';
import { benchConfig, benchExtras } from './scenario';
import createDetail from '../src/chunks/detail';
import { html, nothing } from 'lit/html.js';
import { onFrame } from '../src/ticker';
import { heat } from '../src/chunks/heatmap';
import { type HourStat, meanPrice, versusFixed } from '../src/chunks/stats';

const detail = createDetail({ html, nothing, onFrame });

const NOW = D0 + 17.5 * H;

function median(fn: () => void, rounds = 400): number {
  for (let i = 0; i < 50; i++) fn();
  const times: number[] = [];
  for (let i = 0; i < rounds; i++) {
    const t = performance.now();
    fn();
    times.push(performance.now() - t);
  }
  return times.sort((a, b) => a - b)[rounds >> 1];
}

const results: Record<string, number> = {};
const save = (): void => {
  mkdirSync('.perf', { recursive: true });
  writeFileSync('.perf/bench.json', JSON.stringify(results, null, 2));
};

function states(shift = 0) {
  const f = (i: number): number => 0.09 + 0.08 * Math.sin((i + shift) / 9) ** 2 + (i % 5) * 0.004;
  return {
    'sensor.q': {
      state: '0.1',
      attributes: {
        unit_of_measurement: '€/kWh',
        prices: [...quarterList(D0, 96, f), ...quarterList(D0 + 24 * H, 96, f)],
      },
    },
    'sensor.inj': {
      state: '0.05',
      attributes: { unit_of_measurement: '€/kWh', prices: quarterList(D0, 192, (i) => f(i) / 2) },
    },
    ...benchExtras(D0),
  };
}

describe('benchmark', () => {
  it('full recalculation stays under 2 ms', () => {
    const cfg = normalize(benchConfig as any);
    const variants = [hass(states(0)), hass(states(3))];
    let n = 0;
    const ms = median(() => {
      const h = variants[n++ & 1];
      const s = buildStatic(cfg, h, NOW, undefined, undefined, detail);
      barsGeom(s, cfg, TZ);
      buildModel(s, cfg, NOW, TZ, undefined, detail);
      benchFull();
    });
    results.recalc_ms = +ms.toFixed(4);
    console.log(`full recalculation: ${ms.toFixed(3)} ms (budget 2 ms)`);
    save();
    expect(ms).toBeLessThan(2);
  });

  it('an unrelated hass update stays under 0.3 ms', async () => {
    const h = hass(states());
    const card = document.createElement('pricetide-card') as PriceTideCard;
    card.setConfig({ ...benchConfig, performance_mode: 'full' } as any);
    card.hass = h;
    document.body.appendChild(card);
    await card.updateComplete;
    const renders = card.renders;
    let i = 0;
    const ms = median(() => {
      card.hass = {
        ...h,
        states: { ...h.states, 'sensor.unrelated': { state: String(i++), attributes: {} } },
      };
    }, 2000);
    await card.updateComplete;
    results.noop_update_ms = +ms.toFixed(5);
    console.log(`no-change update: ${ms.toFixed(4)} ms (budget 0.3 ms)`);
    save();
    expect(card.renders).toBe(renders);
    expect(ms).toBeLessThan(0.3);
  });
});

// Extras computed outside buildModel: weekly heat map geometry, fixed tariff
// comparison and the 7-day mean. In the card they only run when the
// statistics arrive or the day changes; here they run on every round.
const STATS: HourStat[] = [];
for (let t = D0 - 365 * 24 * H; t < NOW; t += H)
  STATS.push({ t, p: 0.1 + 0.08 * Math.sin(t / H / 4) ** 2, e: 0.4 });

function benchFull(): void {
  heat(STATS, D0, TZ);
  versusFixed(STATS, 0.139, 1, D0 - 14 * 24 * H, Infinity);
  versusFixed(STATS, 0.139, 1, 0, Infinity);
  meanPrice(STATS, D0 - 7 * 24 * H, D0);
}
