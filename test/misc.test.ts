import { describe, expect, it } from 'vitest';
import en from '../src/translations/en.json';
import es from '../src/translations/es.json';
import { layoutFor, pickLayout } from '../src/layout';
import { convertLegacy, findLegacyCards, toYaml } from '../src/import-legacy';
import { feed, rebuild, totals, type Track } from '../src/chunks/spend';
import type { Day } from '../src/types';
import { D0, H, TODAY } from './helpers';

describe('translations', () => {
  it('English and Spanish have the same keys in every section', () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
    for (const section of Object.keys(en) as (keyof typeof en)[]) {
      expect(Object.keys(es[section]).sort(), section).toEqual(Object.keys(en[section]).sort());
      for (const [key, value] of Object.entries(en[section])) {
        const other = (es[section] as Record<string, string>)[key];
        expect((other.match(/\{\w+\}/g) || []).sort(), `${section}.${key}`).toEqual(
          (value.match(/\{\w+\}/g) || []).sort(),
        );
      }
    }
  });
});

describe('automatic layout', () => {
  it('picks each layout at its reference size', () => {
    expect(layoutFor(150, 40, true)).toBe('chip');
    expect(layoutFor(196, 120, true)).toBe('small');
    expect(layoutFor(400, 120, true)).toBe('medium');
    expect(layoutFor(400, 248, true)).toBe('medium_plus');
    expect(layoutFor(400, 440, true)).toBe('large');
    expect(layoutFor(400, 760, true)).toBe('full');
    expect(layoutFor(1200, 440, true)).toBe('full');
  });
  it('uses the width alone when the height is free', () => {
    expect(layoutFor(390, 900, false)).toBe('full');
    expect(layoutFor(1200, 0, false)).toBe('full');
    expect(layoutFor(196, 120, false)).toBe('small');
  });
  it('has 16 px of hysteresis around every threshold', () => {
    expect(pickLayout(400, 190, true, 'medium')).toBe('medium');
    expect(pickLayout(400, 199, true, 'medium')).toBe('medium');
    expect(pickLayout(400, 201, true, 'medium')).toBe('medium_plus');
    expect(pickLayout(400, 180, true, 'medium_plus')).toBe('medium_plus');
    expect(pickLayout(400, 167, true, 'medium_plus')).toBe('medium');
    expect(pickLayout(470, 400, true, 'full')).toBe('full');
    expect(pickLayout(460, 400, true, 'full')).toBe('large');
    // A size that oscillates around a threshold never flips the layout.
    let layout = pickLayout(400, 180, true);
    const seen = new Set([layout]);
    for (const h of [186, 182, 190, 178, 188, 181])
      seen.add((layout = pickLayout(400, h, true, layout)));
    expect(seen.size).toBe(1);
  });
});

describe('import from pvpc-hourly-pricing-card', () => {
  it('converts a single card', () => {
    const out = convertLegacy(
      `type: custom:pvpc-hourly-pricing-card\nentity: sensor.pvpc\ntitle: "Electricity"\n`,
    );
    expect(out).toEqual([
      {
        type: 'custom:pricetide-card',
        entity: 'sensor.pvpc',
        adapter: 'pvpc',
        title: 'Electricity',
      },
    ]);
  });
  it('maps hidden parts to a smaller layout', () => {
    expect(
      convertLegacy('type: custom:pvpc-hourly-pricing-card\nentity: sensor.pvpc\ngraph: false')[0]
        .layout,
    ).toBe('medium');
    expect(
      convertLegacy(
        'entity: sensor.pvpc\ngraph: false\ndetails: false\ntype: custom:pvpc-hourly-pricing-card\ninfo: false',
      )[0],
    ).toMatchObject({ layout: 'small', legend: false });
  });
  it('proposes two small cards for a consumption + surplus pair', () => {
    const yaml = `type: custom:swipe-card
cards:
  - type: custom:pvpc-hourly-pricing-card
    entity: sensor.pvpc
    graph: false
  - entity: sensor.injection_price
    type: 'custom:pvpc-hourly-pricing-card'
    graph: false
  - type: custom:apexcharts-card
    entity: sensor.other
`;
    expect(findLegacyCards(yaml).map((c) => c.entity)).toEqual([
      'sensor.pvpc',
      'sensor.injection_price',
    ]);
    const out = convertLegacy(yaml);
    expect(out).toEqual([
      {
        type: 'custom:pricetide-card',
        entity: 'sensor.pvpc',
        adapter: 'pvpc',
        entity_injection: 'sensor.injection_price',
        layout: 'small',
        kind: 'price',
      },
      {
        type: 'custom:pricetide-card',
        entity: 'sensor.pvpc',
        adapter: 'pvpc',
        entity_injection: 'sensor.injection_price',
        layout: 'small',
        kind: 'injection',
      },
    ]);
    expect(toYaml(out)).toContain('- type: custom:pricetide-card\n  entity: sensor.pvpc');
    expect(toYaml(out).match(/kind: /g)).toHaveLength(2);
  });
  it('returns nothing for unrelated YAML', () => {
    expect(convertLegacy('type: entities\nentities:\n  - sensor.pvpc')).toEqual([]);
    expect(convertLegacy('')).toEqual([]);
  });
});

describe('spending per slot', () => {
  const day: Day = { start: D0, end: D0 + 24 * H, res: 60, v: TODAY, n: 24 };
  const empty = (): Track => ({ day: D0, e: new Array(24).fill(0), last: NaN, at: 0 });
  it('attributes counter increases to the current slot', () => {
    const t = empty();
    expect(feed(t, day, 1, D0 + 2.5 * H)).toBe(false);
    expect(feed(t, day, 1.5, D0 + 2.9 * H)).toBe(true);
    expect(feed(t, day, 2.5, D0 + 3.1 * H)).toBe(true);
    expect(t.e[2]).toBeCloseTo(0.5);
    expect(t.e[3]).toBeCloseTo(1);
    const tot = totals(t, TODAY, (i) => i < 8);
    expect(tot.kwh).toBeCloseTo(1.5);
    expect(tot.cost).toBeCloseTo(0.5 * TODAY[2] + 1 * TODAY[3]);
    expect(tot.part).toBeCloseTo(1.5);
  });
  it('treats a lower reading as a counter reset', () => {
    const t = empty();
    feed(t, day, 10, D0 + H);
    feed(t, day, 0.4, D0 + 5.5 * H);
    expect(t.e[5]).toBeCloseTo(0.4);
  });
  it('rebuilds the day from history and keeps what came after it', () => {
    const t = empty();
    feed(t, day, 6, D0 + 10.2 * H);
    feed(t, day, 6.3, D0 + 10.5 * H);
    const points: [number, number][] = Array.from({ length: 10 }, (_, h) => [
      D0 + h * H + 60000,
      h * 0.5,
    ]);
    rebuild(t, day, points);
    expect(t.hist).toBe(true);
    expect(t.e[1]).toBeCloseTo(0.5);
    expect(t.e[9]).toBeCloseTo(0.5);
    expect(t.e[10]).toBeCloseTo(0.3);
    expect(totals(t, TODAY).kwh).toBeCloseTo(4.8);
  });
});
