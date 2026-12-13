import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../src/pricetide-card';
import type { PriceTideCard } from '../src/pricetide-card';
import { activity } from '../src/ticker';
import { liteMode, modestDevice } from '../src/perf';
import { D0, H, hass, pvpc, quarterList, TODAY, TOMORROW } from './helpers';

const NOW = D0 + 17 * H + 32 * 60000;

async function mount(
  config: Record<string, any>,
  h = hass({ 'sensor.pvpc': pvpc(TODAY, TOMORROW) }),
) {
  const card = document.createElement('pricetide-card') as PriceTideCard;
  card.setConfig({ entity: 'sensor.pvpc', performance_mode: 'full', ...config });
  card.hass = h;
  document.body.appendChild(card);
  await card.updateComplete;
  return card;
}

const text = (card: PriceTideCard, sel: string): string =>
  (card.shadowRoot!.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('card', () => {
  it('requires an entity', () => {
    const card = document.createElement('pricetide-card') as PriceTideCard;
    expect(() => card.setConfig({} as any)).toThrow(/entity/);
  });

  it('registers itself for the card picker with a preview', () => {
    const entry = (window as any).customCards.find((c: any) => c.type === 'pricetide-card');
    expect(entry.preview).toBe(true);
  });

  it('renders the current price, the headline and the four extremes', async () => {
    const card = await mount({ layout: 'full' });
    expect(text(card, '.bub b')).toBe('0.156');
    expect(text(card, '#hl')).toBe('Peak starts in 28 min');
    expect(text(card, '#sl')).toBe('Tomorrow is 12 % cheaper');
    const cells = [...card.shadowRoot!.querySelectorAll('.x')].map((c) =>
      c.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(cells).toHaveLength(4);
    expect(cells[0]).toContain('Today min');
    expect(cells[0]).toContain('0.092');
    expect(cells[0]).toContain('04:00–05:00');
    expect(cells[3]).toContain('0.252');
    expect(card.shadowRoot!.querySelectorAll('svg path.b0, svg path.b4').length).toBeGreaterThan(2);
  });

  it('speaks Spanish with a decimal comma', async () => {
    const card = await mount(
      { layout: 'full' },
      hass({ 'sensor.pvpc': pvpc(TODAY, TOMORROW) }, 'es'),
    );
    expect(text(card, '.bub b')).toBe('0,156');
    expect(text(card, '#hl')).toBe('La punta empieza en 28 min');
  });

  it('shows the countdown while tomorrow is missing, then fills the block', async () => {
    const card = await mount({ layout: 'full' }, hass({ 'sensor.pvpc': pvpc(TODAY) }));
    expect(card.shadowRoot!.querySelectorAll('.x')).toHaveLength(4);
    expect(card.shadowRoot!.querySelectorAll('.x.wt')).toHaveLength(2);
    expect(text(card, '#tw')).toBe('in ~2 h 58 min');
    expect(text(card, '#tp')).toBe('around 20:30');
    expect(text(card, '#tb')).toBe("Tomorrow's prices in ~2 h 58 min");
    card.hass = hass({ 'sensor.pvpc': pvpc(TODAY, TOMORROW) });
    await card.updateComplete;
    const cells = card.shadowRoot!.querySelectorAll('.x');
    expect(cells).toHaveLength(4);
    expect(cells[2].classList.contains('in')).toBe(true);
    expect(card.shadowRoot!.querySelector('.wt')).toBeNull();
    expect(card.shadowRoot!.getElementById('tb')).toBeNull();
  });

  it('says "waiting" after the publication time', async () => {
    vi.setSystemTime(D0 + 21 * H);
    const card = await mount({ layout: 'full' }, hass({ 'sensor.pvpc': pvpc(TODAY) }));
    expect(text(card, '#tw')).toBe('Waiting');
    expect(text(card, '#tb')).toBe("Waiting for tomorrow's prices");
  });

  it('copes with an unavailable or missing entity', async () => {
    const card = await mount(
      { layout: 'full' },
      hass({ 'sensor.pvpc': { state: 'unavailable', attributes: {} } }),
    );
    expect(text(card, '#hl')).toBe('Price entity unavailable');
    expect(text(card, '.bub b')).toBe('–');
    const none = await mount({ layout: 'full' }, hass({}));
    expect(text(none, '#hl')).toBe('Price entity unavailable');
  });

  it('shows slot and full-hour extremes for quarter-hour data', async () => {
    const e = {
      state: '0.1',
      attributes: { unit_of_measurement: '€/kWh', prices: quarterList(D0) },
    };
    const card = await mount(
      { layout: 'full', adapter: 'generic', entity: 'sensor.q' },
      hass({ 'sensor.q': e }),
    );
    const first = card.shadowRoot!.querySelector('.x')!;
    expect(first.querySelector('span')!.textContent).toContain('00:00–00:15');
    expect(first.querySelector('u')!.textContent).toContain('00:00–01:00');
    const slotOnly = await mount(
      { layout: 'full', adapter: 'generic', entity: 'sensor.q', extremes_resolution: 'slot' },
      hass({ 'sensor.q': e }),
    );
    expect(slotOnly.shadowRoot!.querySelector('.x u')).toBeNull();
  });

  it('today_scope: remaining only looks ahead', async () => {
    const card = await mount({ layout: 'full', today_scope: 'remaining' });
    expect(text(card, '.x')).toContain('0.149');
  });

  it('shows the surplus maximum when an injection entity is set', async () => {
    const h = hass({
      'sensor.pvpc': pvpc(TODAY, TOMORROW),
      'sensor.inj': pvpc(TODAY.map((v) => v / 2)),
    });
    const card = await mount({ layout: 'full', entity_injection: 'sensor.inj' }, h);
    expect(text(card, '.sur')).toContain('0.141');
    expect(card.shadowRoot!.querySelector('path.inj')).not.toBeNull();
  });

  it('highlights the slot of a tapped extreme', async () => {
    const card = await mount({ layout: 'full' });
    const sel = card.shadowRoot!.getElementById('sel')!;
    expect(sel.getAttribute('width')).toBe('0');
    (card.shadowRoot!.querySelector('.x') as HTMLElement).click();
    expect(sel.getAttribute('x')).toBe('16');
    expect(sel.getAttribute('width')).toBe('4');
  });
});

describe('update filter', () => {
  it('ignores hass objects that do not touch the configured entities', async () => {
    const price = pvpc(TODAY, TOMORROW);
    const h = hass({ 'sensor.pvpc': price, 'sensor.other': { state: '1', attributes: {} } });
    const card = await mount({ layout: 'full' }, h);
    const renders = card.renders;
    for (let i = 0; i < 50; i++)
      card.hass = {
        ...h,
        states: { 'sensor.pvpc': price, 'sensor.other': { state: String(i), attributes: {} } },
      };
    await card.updateComplete;
    expect(card.renders).toBe(renders);
  });

  it('does not re-render when the entity object changes but the prices do not', async () => {
    const h = hass({ 'sensor.pvpc': pvpc(TODAY, TOMORROW) });
    const card = await mount({ layout: 'full' }, h);
    const renders = card.renders;
    card.hass = { ...h, states: { 'sensor.pvpc': pvpc(TODAY, TOMORROW) } };
    await card.updateComplete;
    expect(card.renders).toBe(renders);
  });

  it('re-renders once when the slot changes and moves the marker every minute', async () => {
    const card = await mount({ layout: 'full' });
    const renders = card.renders;
    const marker = card.shadowRoot!.getElementById('now')!;
    const before = marker.style.transform;
    await vi.advanceTimersByTimeAsync(61000);
    expect(marker.style.transform).not.toBe(before);
    expect(text(card, '#hl')).toBe('Peak starts in 27 min');
    expect(card.renders).toBe(renders);
    await vi.advanceTimersByTimeAsync(28 * 60000);
    await card.updateComplete;
    expect(card.renders).toBe(renders + 1);
    expect(text(card, '.bub b')).toBe('0.262');
  });
});

describe('timers', () => {
  it('shares one minute timer and stops it when hidden or removed', async () => {
    const a = await mount({ layout: 'full' });
    const b = await mount({ layout: 'full' });
    expect(activity()).toMatchObject({ minute: 2, timer: true, raf: false });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(activity()).toMatchObject({ minute: 0, timer: false, raf: false, frame: 0 });
    expect(vi.getTimerCount()).toBe(0);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(activity().minute).toBe(2);
    a.remove();
    b.remove();
    expect(activity()).toMatchObject({ minute: 0, timer: false });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('performance mode', () => {
  const nav = navigator as any;
  const set = (key: string, value: unknown): void =>
    Object.defineProperty(nav, key, { value, configurable: true });
  it('explicit modes win', () => {
    expect(liteMode('lite')).toBe(true);
    expect(liteMode('full')).toBe(false);
  });
  it('auto goes lite on modest hardware, low memory or data saver', () => {
    set('hardwareConcurrency', 8);
    set('deviceMemory', 8);
    set('connection', { saveData: false });
    expect(modestDevice()).toBe(false);
    expect(liteMode('auto')).toBe(false);
    set('hardwareConcurrency', 4);
    expect(liteMode('auto')).toBe(true);
    set('hardwareConcurrency', 8);
    set('deviceMemory', 2);
    expect(liteMode('auto')).toBe(true);
    set('deviceMemory', 8);
    set('connection', { saveData: true });
    expect(liteMode('auto')).toBe(true);
    set('connection', { saveData: false });
  });
  it('auto goes lite with prefers-reduced-motion', () => {
    const original = window.matchMedia;
    (window as any).matchMedia = (q: string) => ({ matches: q.includes('reduce') });
    expect(liteMode('auto')).toBe(true);
    (window as any).matchMedia = original;
  });
  it('adds the lite class to the card', async () => {
    const card = await mount({ layout: 'full', performance_mode: 'lite' });
    expect(card.shadowRoot!.querySelector('ha-card')!.classList.contains('lite')).toBe(true);
  });
});
