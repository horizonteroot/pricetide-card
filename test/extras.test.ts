import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PriceTideCard } from '../src/pricetide-card';
import createDetail from '../src/chunks/detail';
import createDial from '../src/chunks/dial';
import createHeatmap, { heat } from '../src/chunks/heatmap';
import {
  type FixedData,
  type HourStat,
  loadFixed,
  meanPrice,
  monthsOf,
  resetStats,
  sums,
  versusFixed,
} from '../src/chunks/stats';
import { D0, H, hass, pvpc, TODAY, TOMORROW, TZ } from './helpers';
import { benchConfig, benchExtras } from '../bench/scenario';

const NOW = D0 + 17 * H + 32 * 60000;
const SOURCES: Record<string, any> = {
  detail: createDetail,
  heatmap: createHeatmap,
  dial: createDial,
};
PriceTideCard.load = async (name: string) => ({ default: SOURCES[name] });

/** Hourly statistics for the 40 days before D0 + 18 h. */
function statRows(energy = (_hour: number): number => 0.5): HourStat[] {
  const rows: HourStat[] = [];
  for (let t = D0 - 40 * 24 * H; t < D0 + 18 * H; t += H) {
    const h = ((Math.round((t - D0) / H) % 24) + 24) % 24;
    rows.push({ t, p: TODAY[h] * 1.1, e: energy(h) });
  }
  return rows;
}

/** The PVPC sensor state is the price of the current hour. */
const live = () => ({ ...pvpc(TODAY, TOMORROW), state: String(TODAY[17]) });

function withStats(
  energy?: (hour: number) => number,
  h = hass({ ...benchExtras(D0), 'sensor.pvpc': live() }),
) {
  const calls: any[] = [];
  h.callWS = (async (msg: any) => {
    calls.push(msg);
    if (msg.type !== 'recorder/statistics_during_period') return {};
    const rows = statRows(energy).filter((r) => r.t >= Date.parse(msg.start_time));
    return {
      'sensor.pvpc': rows.map((r) => ({ start: r.t, mean: r.p })),
      'sensor.energy': rows.map((r) => ({ start: new Date(r.t).toISOString(), change: r.e })),
    };
  }) as any;
  return { h, calls };
}

async function settle(card: PriceTideCard): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
    await card.updateComplete;
  }
}

async function mount(
  config: Record<string, any>,
  h = hass({ 'sensor.pvpc': pvpc(TODAY, TOMORROW) }),
  size: [number, number] = [1200, 900],
) {
  const card = document.createElement('pricetide-card') as PriceTideCard;
  card.layout = 'grid';
  card.setConfig({ entity: 'sensor.pvpc', performance_mode: 'full', ...config });
  card.hass = h;
  document.body.appendChild(card);
  (card as any)._onResize(size[0], size[1]);
  await settle(card);
  return card;
}

const root = (card: PriceTideCard): ShadowRoot => card.shadowRoot!;
const text = (card: PriceTideCard, sel: string): string =>
  (root(card).querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();
const full = {
  ...benchConfig,
  entity: 'sensor.pvpc',
  adapter: 'pvpc',
  entity_injection: undefined,
  layout: 'full',
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOW);
  localStorage.clear();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('statistics', () => {
  const rows: HourStat[] = [
    { t: 0, p: 0.1, e: 1 },
    { t: H, p: 0.3, e: 2 },
    { t: 2 * H, p: 0.2 },
    { t: 3 * H, e: 5 },
  ];
  it('mean price over a range', () => {
    expect(meanPrice(rows, 0, 3 * H)).toBeCloseTo(0.2);
    expect(meanPrice(rows, 10 * H, 11 * H)).toBeNaN();
  });
  it('dynamic versus fixed tariff, energy term only', () => {
    expect(versusFixed(rows, 0.15, 1, 0, Infinity)).toBeCloseTo(
      1 * (0.1 - 0.15) + 2 * (0.3 - 0.15),
    );
    expect(versusFixed(rows, 150, 1000, 0, H)).toBeCloseTo(100 - 150);
    expect(versusFixed([], 0.15, 1, 0, Infinity)).toBeNaN();
  });
});

describe('fixed tariff and trend', () => {
  const MONTH = Date.UTC(2026, 11, 1) - H;
  const YEAR = Date.UTC(2026, 0, 1) - H;
  const signed = (v: number): string => (v > 0 ? '+' : '−') + Math.abs(v).toFixed(2) + ' €';
  // All the consumption in the four cheapest hours of the night.
  const shifted = (h: number): number => (h >= 2 && h < 6 ? 3 : 0);
  const requests = (calls: any[]): string[] =>
    calls.filter((c) => c.type === 'recorder/statistics_during_period').map((c) => c.start_time);

  beforeEach(() => resetStats());

  it('is computed hour by hour: shifted consumption gives the exact figure', async () => {
    const { h, calls } = withStats(shifted);
    const card = await mount(full, h);
    const hourly = statRows(shifted);
    const year = versusFixed(hourly, 0.139, 1, 0, Infinity);
    expect(year).toBeCloseTo(-17.11, 2);
    expect(text(card, '#s2')).toBe(signed(versusFixed(hourly, 0.139, 1, MONTH, Infinity)));
    expect(text(card, '#s2b')).toBe('this month · ' + signed(year) + ' this year');
    expect(root(card).getElementById('s2')!.parentElement!.title).toContain('Energy term only');
    expect(text(card, '#s3')).toBe('−12 % vs today');
    expect(text(card, '#s3b')).toBe('−20 % vs 7-day average');
    // First load: the year so far for the tariff and 8 days for the trend, both hourly.
    const stats = calls.filter((c) => c.type === 'recorder/statistics_during_period');
    expect(stats.every((c) => c.period === 'hour')).toBe(true);
    expect(requests(calls).sort()).toEqual(
      [new Date(YEAR).toISOString(), new Date(D0 - 8 * 24 * H).toISOString()].sort(),
    );
    card.hass = { ...h, states: { ...h.states, 'sensor.power': { state: '900', attributes: {} } } };
    await settle(card);
    expect(requests(calls)).toHaveLength(2);
  });

  describe('month cache', () => {
    const args = ['sensor.pvpc', 'sensor.energy', 0.139] as const;
    const months = monthsOf(NOW, TZ);
    const exact = (data: FixedData, fixed = 0.139): number =>
      data.closed[0] + data.month[0] - (data.closed[1] + data.month[1]) * fixed;

    it('a closed month in the cache is not requested again', async () => {
      const { h, calls } = withStats(shifted);
      const first = await loadFixed(h, ...args, months, NOW);
      expect(requests(calls)).toEqual([new Date(YEAR).toISOString()]);
      expect(months).toHaveLength(12);
      resetStats(); // page reload
      const again = await loadFixed(h, ...args, months, NOW);
      expect(requests(calls)).toEqual([
        new Date(YEAR).toISOString(),
        new Date(MONTH).toISOString(),
      ]);
      expect(again).toEqual(first);
      expect(exact(again)).toBeCloseTo(versusFixed(statRows(shifted), 0.139, 1, 0, Infinity), 9);
      // Same page: the request of the month is reused from memory.
      await loadFixed(h, ...args, months, NOW);
      expect(requests(calls)).toHaveLength(2);
    });

    it('changing the fixed price or an entity invalidates the cache', async () => {
      const { h, calls } = withStats(shifted);
      await loadFixed(h, ...args, months, NOW);
      for (const other of [
        ['sensor.pvpc', 'sensor.energy', 0.15],
        ['sensor.pvpc', 'sensor.energy_2', 0.139],
        ['sensor.pvpc_2', 'sensor.energy', 0.139],
      ] as [string, string, number][]) {
        resetStats();
        calls.length = 0;
        await loadFixed(h, ...other, months, NOW);
        expect(requests(calls)).toEqual([new Date(YEAR).toISOString()]);
      }
      // The original configuration still has its months.
      resetStats();
      calls.length = 0;
      await loadFixed(h, ...args, months, NOW);
      expect(requests(calls)).toEqual([new Date(MONTH).toISOString()]);
    });

    it('a damaged or old-format entry is ignored', async () => {
      const { h, calls } = withStats(shifted);
      const good = await loadFixed(h, ...args, months, NOW);
      const key = Object.keys(localStorage).find((k) => k.startsWith('pricetide-fixed:'))!;
      expect(key).toBe('pricetide-fixed:1:sensor.pvpc|sensor.energy|0.139');
      const saved = JSON.parse(localStorage.getItem(key)!);
      expect(Object.keys(saved)).toHaveLength(11);
      saved[months[10]] = 'x';
      localStorage.setItem(key, JSON.stringify(saved));
      resetStats();
      calls.length = 0;
      expect(await loadFixed(h, ...args, months, NOW)).toEqual(good);
      expect(requests(calls)).toEqual([new Date(months[10]).toISOString()]);
    });

    it('without localStorage everything is requested on every load', async () => {
      const blocked = (): never => {
        throw new Error('blocked');
      };
      vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
      const { h, calls } = withStats(shifted);
      const first = await loadFixed(h, ...args, months, NOW);
      resetStats();
      expect(await loadFixed(h, ...args, months, NOW)).toEqual(first);
      expect(requests(calls)).toEqual([new Date(YEAR).toISOString(), new Date(YEAR).toISOString()]);
      vi.unstubAllGlobals();
    });

    // Local midnight of the first day of a month, as UTC hours to add.
    const zones: [string, number][] = [
      ['UTC', 0],
      ['Europe/Madrid', -1],
      ['America/New_York', 5],
    ];
    for (const [tz, shift] of zones) {
      const local = (y: number, m: number, d = 1, hour = 0): number =>
        Date.UTC(y, m, d, hour) + shift * H;

      // New York is still on summer time at midnight on 1 November 2026.
      const november = local(2026, 10) - (tz === 'America/New_York' ? H : 0);

      it(`month change and new year in ${tz}`, async () => {
        const { h, calls } = withStats(shifted);
        const load = (now: number): Promise<FixedData> => {
          resetStats();
          calls.length = 0;
          return loadFixed(h, ...args, monthsOf(now, tz), now);
        };
        // Last minute of November: eleven months, ten of them closed.
        let now = local(2026, 11) - 60000;
        expect(monthsOf(now, tz)).toHaveLength(11);
        expect(monthsOf(now, tz)[10]).toBe(november);
        await load(now);
        expect(requests(calls)).toEqual([new Date(local(2026, 0)).toISOString()]);
        // One minute into December: November is over but not settled, so it
        // is requested and not stored yet.
        now = local(2026, 11) + 60000;
        expect(monthsOf(now, tz)[11]).toBe(local(2026, 11));
        await load(now);
        expect(requests(calls)).toEqual([new Date(november).toISOString()]);
        await load(now);
        expect(requests(calls)).toEqual([new Date(november).toISOString()]);
        // Three hours later it is stored; from then on only December is requested.
        now = local(2026, 11, 1, 3);
        await load(now);
        expect(requests(calls)).toEqual([new Date(november).toISOString()]);
        const data = await load(now);
        expect(requests(calls)).toEqual([new Date(local(2026, 11)).toISOString()]);
        expect(data.closed[1] + data.month[1]).toBeCloseTo(
          sums(statRows(shifted), local(2026, 0), Infinity)[1],
          9,
        );
        // Last minute of the year is still December 2026.
        now = local(2027, 0) - 60000;
        expect(monthsOf(now, tz)).toHaveLength(12);
        // New year: a single month, nothing from the year before.
        now = local(2027, 0) + 60000;
        expect(monthsOf(now, tz)).toEqual([local(2027, 0)]);
        const fresh = await load(now);
        expect(requests(calls)).toEqual([new Date(local(2027, 0)).toISOString()]);
        expect(fresh.closed).toEqual([0, 0]);
        // The months of the old year are dropped from storage on the next write.
        now = local(2027, 1, 1, 3);
        await load(now);
        const key = Object.keys(localStorage).find((k) => k.startsWith('pricetide-fixed:'))!;
        expect(Object.keys(JSON.parse(localStorage.getItem(key)!))).toEqual([
          String(local(2027, 0)),
        ]);
      });
    }
  });
});

describe('weekly heat map', () => {
  it('builds 7 x 24 cells in at most five paths plus the hourly mean', () => {
    const g = heat(statRows(), D0, TZ)!;
    expect(g.days).toHaveLength(7);
    expect(g.days[6]).toBe(D0 - 24 * H);
    expect(g.cells.join('').match(/M/g)).toHaveLength(168);
    expect(g.mean.match(/M/g)).toHaveLength(24);
    expect(g.avg[4]).toBeCloseTo(TODAY[4] * 1.1);
    expect(heat([], D0, TZ)).toBeUndefined();
  });
  it('renders lazily in the full layout only', async () => {
    const { h } = withStats();
    const card = await mount(full, h);
    expect(root(card).querySelector('.hm')).not.toBeNull();
    expect(root(card).querySelectorAll('.hm path').length).toBeLessThanOrEqual(6);
    expect(root(card).querySelectorAll('*').length).toBeLessThanOrEqual(300);
    const spy = vi.spyOn(PriceTideCard, 'chunk');
    const large = await mount(
      { ...full, layout: 'large', appliances: [], solar_forecast_today: undefined },
      withStats().h,
      [400, 440],
    );
    expect(root(large).querySelector('.hm')).toBeNull();
    expect(spy).not.toHaveBeenCalledWith('heatmap');
    spy.mockRestore();
  });
});

describe('tomorrow arrival', () => {
  it('shows a notice for 10 seconds and fires the event once per page', async () => {
    const before = hass({ 'sensor.pvpc': pvpc(TODAY) });
    const calls: any[] = [];
    before.callApi = (async (...a: any[]) => (calls.push(a), {})) as any;
    const config = { layout: 'large', tomorrow_event: true };
    const a = await mount(config, before, [400, 440]);
    const b = await mount(config, before, [400, 440]);
    expect(root(a).querySelector('.toast')).toBeNull();
    const after = { ...before, states: { 'sensor.pvpc': pvpc(TODAY, TOMORROW) } };
    const events: any[] = [];
    document.body.addEventListener('pricetide-tomorrow-available', (e) =>
      events.push((e as CustomEvent).detail),
    );
    a.hass = after;
    b.hass = after;
    await settle(a);
    await settle(b);
    expect(text(a, '.toast')).toBe('Tomorrow: cheapest 0.078 € at 04:00, 12 % cheaper than today');
    expect(text(b, '.toast')).toContain('Tomorrow: cheapest');
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toBe('events/pricetide_tomorrow_available');
    expect(events).toHaveLength(1);
    expect(events[0].cheapest_price).toBe(0.078);
    await vi.advanceTimersByTimeAsync(10100);
    await settle(a);
    expect(root(a).querySelector('.toast')).toBeNull();
    expect(root(a).querySelectorAll('.x')).toHaveLength(4);
  });

  it('is silent on first load, when disabled, and in Spanish reads naturally', async () => {
    const loaded = await mount({ layout: 'large' }, undefined, [400, 440]);
    expect(root(loaded).querySelector('.toast')).toBeNull();
    const before = hass({ 'sensor.pvpc': pvpc(TODAY) }, 'es');
    const off = await mount({ layout: 'large', tomorrow_alert: false }, before, [400, 440]);
    const on = await mount({ layout: 'large' }, before, [400, 440]);
    const after = { ...before, states: { 'sensor.pvpc': pvpc(TODAY, TOMORROW) } };
    off.hass = after;
    on.hass = after;
    await settle(off);
    await settle(on);
    expect(root(off).querySelector('.toast')).toBeNull();
    expect(text(on, '.toast')).toBe(
      'Mañana: mínimo 0,078 € a las 04:00, un 12 % más barato que hoy',
    );
    on.remove();
    off.remove();
    loaded.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('chart inspection', () => {
  const pointer = (type: string, x: number, y = 10): Event => {
    const ev = new Event(type, { bubbles: true, composed: true });
    Object.assign(ev, { offsetX: x, offsetY: y, pointerId: 1 });
    return ev;
  };

  async function ready(config: Record<string, any> = {}) {
    const card = await mount(
      { ...full, heatmap: false, ...config },
      hass({ ...benchExtras(D0), 'sensor.pvpc': live() }),
    );
    const ch = root(card).getElementById('ch')!;
    ch.dispatchEvent(pointer('pointerdown', 0));
    await settle(card);
    // happy-dom has no layout: give the probe a size.
    const tip = ch.querySelector('.tip') as HTMLElement;
    return { card, ch, tip };
  }

  it('loads the detail chunk on first touch outside the full layout', async () => {
    const spy = vi.spyOn(PriceTideCard, 'chunk');
    const card = await mount({ layout: 'large' }, undefined, [400, 440]);
    expect(spy).not.toHaveBeenCalled();
    root(card).getElementById('ch')!.dispatchEvent(pointer('pointerdown', 10));
    expect(spy).toHaveBeenCalledWith('detail');
    spy.mockRestore();
    const off = await mount({ layout: 'large', tooltip: false }, undefined, [400, 440]);
    const spy2 = vi.spyOn(PriceTideCard, 'chunk');
    root(off).getElementById('ch')!.dispatchEvent(pointer('pointerdown', 10));
    expect(spy2).not.toHaveBeenCalled();
    spy2.mockRestore();
  });

  it('keyboard: arrows walk the slots and the tooltip tells time, price, period and effective price', async () => {
    const { card, ch } = await ready();
    const key = (k: string): void =>
      void ch.dispatchEvent(
        Object.assign(new Event('keydown', { bubbles: true, composed: true }), { key: k }),
      );
    key('ArrowRight');
    const tip = ch.querySelector('.tip') as HTMLElement;
    expect(tip.getAttribute('role')).toBe('status');
    expect(tip.textContent).toMatch(/^17:00–18:00 · 0\.156 €\/kWh\nStandard · effective 0\.035$/);
    key('ArrowRight');
    expect(tip.textContent).toBe('18:00–19:00 · 0.262 €/kWh\nPeak');
    expect(root(card).getElementById('sel')!.getAttribute('x')).toBe('72');
    key('Home');
    expect(tip.textContent).toContain('00:00–01:00 · 0.118');
    for (let i = 0; i < 12; i++) key('ArrowRight');
    expect(tip.textContent).toContain('12:00–13:00 · 0.198 €/kWh\nPeak · effective 0.000');
    key('End');
    expect(tip.textContent).toContain('23:00–00:00 · 0.128');
    key('Escape');
    expect(tip.style.opacity).toBe('0');
    expect(root(card).getElementById('sel')!.getAttribute('width')).toBe('0');
    expect(ch.getAttribute('tabindex')).toBe('0');
  });

  it('vibrates once on the cheapest slot when enabled', async () => {
    const buzz = vi.fn();
    (navigator as any).vibrate = buzz;
    const { ch } = await ready({ vibrate: true });
    const key = (k: string): void =>
      void ch.dispatchEvent(
        Object.assign(new Event('keydown', { bubbles: true, composed: true }), { key: k }),
      );
    key('Home');
    for (let i = 0; i < 4; i++) key('ArrowRight');
    expect(buzz).toHaveBeenCalledTimes(1);
    key('ArrowRight');
    key('ArrowLeft');
    expect(buzz).toHaveBeenCalledTimes(2);
    delete (navigator as any).vibrate;
  });
});
