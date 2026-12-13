import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PriceTideCard } from '../src/pricetide-card';
import createDetail from '../src/chunks/detail';
import createHeatmap, { heat } from '../src/chunks/heatmap';
import { meanPrice, versusFixed, type HourStat } from '../src/chunks/stats';
import { D0, H, hass, pvpc, TODAY, TOMORROW, TZ } from './helpers';
import { benchConfig, benchExtras } from '../bench/scenario';

const NOW = D0 + 17 * H + 32 * 60000;
const SOURCES: Record<string, any> = { detail: createDetail, heatmap: createHeatmap };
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

/** What the recorder returns for a day or month period: mean price and summed energy. */
function fold(rows: HourStat[], period: string): HourStat[] {
  if (period === 'hour') return rows;
  const by = new Map<number, { t: number; sum: number; n: number; e: number }>();
  for (const r of rows) {
    // The rows are all in winter: Madrid is UTC+1.
    const d = new Date(r.t + H);
    const t =
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), period === 'month' ? 1 : d.getUTCDate()) - H;
    const b = by.get(t) || { t, sum: 0, n: 0, e: 0 };
    b.sum += r.p!;
    b.n++;
    b.e += r.e!;
    by.set(t, b);
  }
  return [...by.values()].map((b) => ({ t: b.t, p: b.sum / b.n, e: b.e }));
}

/** The PVPC sensor state is the price of the current hour. */
const live = () => ({ ...pvpc(TODAY, TOMORROW), state: String(TODAY[17]) });

function withStats(h = hass({ ...benchExtras(D0), 'sensor.pvpc': live() })) {
  const calls: any[] = [];
  h.callWS = (async (msg: any) => {
    calls.push(msg);
    if (msg.type !== 'recorder/statistics_during_period') return {};
    const rows = fold(statRows(), msg.period).filter((r) => r.t >= Date.parse(msg.start_time));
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

  it('asks for the month by day and the year by month, once, and shows the same figures', async () => {
    const { h, calls } = withStats();
    const card = await mount(full, h);
    const stats = calls.filter((c) => c.type === 'recorder/statistics_during_period');
    expect(stats.map((c) => c.period).sort()).toEqual(['day', 'hour', 'month']);
    const by = (period: string): any => stats.find((c) => c.period === period);
    expect(by('day').start_time).toBe(new Date(MONTH).toISOString());
    expect(by('day').statistic_ids).toEqual(['sensor.pvpc', 'sensor.energy']);
    expect(by('month').start_time).toBe(new Date(YEAR).toISOString());
    // The hourly request only covers the last days and carries no energy.
    expect(by('hour').start_time).toBe(new Date(D0 - 8 * 24 * H).toISOString());
    expect(by('hour').statistic_ids).toEqual(['sensor.pvpc']);
    // Same figures as the hourly calculation over the whole year.
    const hourly = statRows();
    expect(text(card, '#s2')).toBe(signed(versusFixed(hourly, 0.139, 1, MONTH, Infinity)));
    expect(text(card, '#s2b')).toBe(
      'this month · ' + signed(versusFixed(hourly, 0.139, 1, 0, Infinity)) + ' this year',
    );
    expect(root(card).getElementById('s2')!.parentElement!.title).toContain('Energy term only');
    expect(text(card, '#s3')).toBe('−12 % vs today');
    expect(text(card, '#s3b')).toBe('−20 % vs 7-day average');
    card.hass = { ...h, states: { ...h.states, 'sensor.power': { state: '900', attributes: {} } } };
    await settle(card);
    expect(calls.filter((c) => c.type === 'recorder/statistics_during_period')).toHaveLength(3);
  });

  it('aggregated periods equal the hourly sum when consumption is even within each period', () => {
    const hourly = statRows();
    for (const period of ['day', 'month'])
      expect(versusFixed(fold(hourly, period), 0.139, 1, 0, Infinity)).toBeCloseTo(
        versusFixed(hourly, 0.139, 1, 0, Infinity),
        9,
      );
  });

  it('aggregated periods are an estimate when consumption follows the price', () => {
    // All the consumption in the four cheapest hours of the night.
    const shifted = statRows((h) => (h >= 2 && h < 6 ? 3 : 0));
    const exact = versusFixed(shifted, 0.139, 1, 0, Infinity);
    const daily = versusFixed(fold(shifted, 'day'), 0.139, 1, 0, Infinity);
    // The daily mean price hides the shift: the estimate is less favourable.
    expect(exact).toBeLessThan(0);
    expect(daily).toBeGreaterThan(exact);
    // With this profile the hourly figure is about -17 EUR and the daily estimate about +21 EUR.
    expect(daily).toBeGreaterThan(0);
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
