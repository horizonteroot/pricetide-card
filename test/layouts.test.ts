import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { html, nothing, render, svg } from 'lit/html.js';
import { PriceTideCard } from '../src/pricetide-card';
import { onFrame } from '../src/ticker';
import { activity } from '../src/ticker';
import createDetail from '../src/chunks/detail';
import createEditor from '../src/chunks/editor';
import createDial from '../src/chunks/dial';
import createHeatmap from '../src/chunks/heatmap';
import { D0, H, hass, pvpc, quarterList, TODAY, TOMORROW } from './helpers';
import { benchConfig, benchExtras } from '../bench/scenario';

const NOW = D0 + 17 * H + 32 * 60000;
const api = { html, svg, nothing, render, onFrame };

const SOURCES: Record<string, (a: any) => unknown> = {
  detail: createDetail as any,
  editor: createEditor as any,
  heatmap: createHeatmap as any,
  dial: createDial as any,
};
PriceTideCard.load = async (name: string) => ({ default: SOURCES[name] });

const states = () => ({
  'sensor.pvpc': pvpc(TODAY, TOMORROW),
  'sensor.injection_price': pvpc(
    TODAY.map((v) => v / 2),
    TOMORROW.map((v) => v / 2),
  ),
  ...benchExtras(D0),
});

async function settle(card: PriceTideCard): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await card.updateComplete;
  }
}

async function mount(config: Record<string, any>, size?: [number, number], h = hass(states())) {
  const card = document.createElement('pricetide-card') as PriceTideCard;
  card.layout = 'grid';
  card.setConfig({
    entity: 'sensor.pvpc',
    entity_injection: 'sensor.injection_price',
    performance_mode: 'full',
    ...config,
  });
  card.hass = h;
  document.body.appendChild(card);
  if (size) (card as any)._onResize(size[0], size[1]);
  await settle(card);
  return card;
}

const root = (card: PriceTideCard): ShadowRoot => card.shadowRoot!;
const cls = (card: PriceTideCard): string => root(card).querySelector('ha-card')!.className;
const text = (card: PriceTideCard, sel: string): string =>
  (root(card).querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOW);
  localStorage.clear();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const full = {
  ...benchConfig,
  entity: 'sensor.pvpc',
  adapter: 'pvpc',
  injection_adapter: 'pvpc',
  entity_injection: 'sensor.injection_price',
  layout: 'full',
};

describe("without tomorrow's prices", () => {
  const today = (): ReturnType<typeof hass> => {
    const s = states();
    return hass({ ...s, 'sensor.pvpc': pvpc(TODAY) });
  };
  const shape = (el: Element): string => [...el.children].map((c) => c.tagName).join();
  const count = (card: PriceTideCard, needle: string): number =>
    text(card, 'ha-card').split(needle).length - 1;

  const sizes: [string, number, number, string][] = [
    ['full', 1200, 800, 'in ~2 h 58 min'],
    ['large', 400, 440, 'in ~2 h 58 min'],
    ['medium_plus', 400, 248, '~2 h 58 min'],
    ['medium', 400, 120, '~2 h 58 min'],
  ];
  for (const [layout, w, h, wait] of sizes)
    it(`${layout}: waiting cells in the grid, the countdown once, same block when tomorrow arrives`, async () => {
      const card = await mount({ layout }, [w, h], today());
      const cells = [...root(card).querySelectorAll('.ex > *')];
      expect(cells).toHaveLength(4);
      expect(cells.map((c) => c.className.includes('wt'))).toEqual([false, false, true, true]);
      expect(text(card, '#tw')).toBe(wait);
      expect(text(card, '#tp')).toBe(
        layout === 'full' || layout === 'large' ? 'around 20:30' : '~20:30',
      );
      // The header no longer repeats the countdown: it tells the next low of today.
      if (layout !== 'medium') {
        expect(text(card, '#sl')).toBe(
          layout === 'medium_plus' ? 'Low at 23:00' : 'Cheapest left today at 23:00',
        );
        expect(text(card, '#tb')).toBe(
          layout === 'medium_plus' ? 'Tomorrow in ~2 h 58 min' : "Tomorrow's prices in ~2 h 58 min",
        );
      }
      expect(count(card, '2 h 58 min')).toBe(layout === 'medium' ? 1 : 2);
      expect(count(card, 'Tomorrow in ~') + count(card, "Tomorrow's prices in ~")).toBe(
        layout === 'medium' ? 0 : 1,
      );
      // Same grid and same lines per cell before and after: no layout jump.
      const before = cells.map(shape);
      card.hass = hass(states());
      await settle(card);
      vi.advanceTimersByTime(11000);
      await settle(card);
      const after = [...root(card).querySelectorAll('.ex > *')];
      expect(after.map(shape)).toEqual(before);
      expect(after.every((c) => c.classList.contains('x'))).toBe(true);
      expect(root(card).querySelector('.wt')).toBeNull();
      expect(root(card).getElementById('tb')).toBeNull();
    });

  it('quarter-hour data: the waiting cells keep the line of the full-hour extreme', async () => {
    const q = {
      state: '0.1',
      attributes: { unit_of_measurement: '€/kWh', prices: quarterList(D0) },
    };
    const card = await mount(
      { layout: 'full', adapter: 'generic', entity: 'sensor.q', entity_injection: undefined },
      [1200, 800],
      hass({ 'sensor.q': q }),
    );
    const cells = [...root(card).querySelectorAll('.ex > *')];
    expect(cells.map(shape)).toEqual(['I,B,SPAN,U', 'I,B,SPAN,U', 'I,B,SPAN,U', 'I,B,SPAN,U']);
  });

  it('chip and small keep their single line', async () => {
    for (const layout of ['chip', 'small']) {
      const card = await mount({ layout }, undefined, today());
      expect(count(card, 'Tomorrow in ~2 h 58 min')).toBe(1);
    }
  });

  it('past bars are drawn in grey with their height, not dimmed', async () => {
    const card = await mount({ layout: 'full' }, [1200, 800], today());
    expect(root(card).querySelector('.past')).toBeNull();
    const use = root(card).querySelector('use.pg')!;
    expect(use.getAttribute('href')).toBe('#d0');
    expect(root(card).querySelector('#pc rect')!.getAttribute('width')).toBe('68');
    expect(root(card).querySelector('#fc rect')!.getAttribute('x')).toBe('68');
  });

  it('appliances wait for tomorrow instead of saying there is no window', async () => {
    const appliances = [
      { name: 'EV charger', duration: 240, earliest: '22:00', latest: '08:00' },
      { name: 'Oven', duration: 240 },
      { name: 'Impossible', duration: 240, earliest: '10:00', latest: '11:00' },
      { name: 'Dishwasher', duration: 60 },
    ];
    const card = await mount({ ...full, appliances }, [1200, 900], today());
    const rows = (): string[] =>
      [...root(card).querySelectorAll('.a > div:not(.am) > span')].map((e) =>
        (e.textContent || '').trim(),
      );
    expect(rows()[0]).toBe("Waiting for tomorrow's prices (~20:30)");
    expect(rows()[1]).toMatch(/^\d\d:\d\d–/);
    expect(rows()[2]).toBe('No window');
    expect(rows()[3]).toMatch(/^\d\d:\d\d–/);
    // Late in the evening four hours no longer fit today: still waiting, not "No window".
    vi.setSystemTime(D0 + 22.5 * H);
    const late = await mount({ ...full, appliances }, [1200, 900], today());
    const lateRows = [...root(late).querySelectorAll('.a > div:not(.am) > span')].map((e) =>
      (e.textContent || '').trim(),
    );
    expect(lateRows[1]).toBe("Waiting for tomorrow's prices (~20:30)");
    expect(lateRows[2]).toBe('No window');
    vi.setSystemTime(NOW);
    card.hass = hass(states());
    await settle(card);
    expect(rows()[0]).toMatch(/^02:00–06:00/);
    expect(rows()[2]).toBe('No window');
  });
});

describe('dial text sizes', () => {
  const px = (card: PriceTideCard, sel: string, size: number): number[] =>
    [...root(card).querySelectorAll(sel)].map(
      (e) => (parseFloat((e as SVGElement).style.fontSize) * size) / 232,
    );

  it('large: hour labels >= 11 px, level >= 12 px and price >= 22 px at the reference size', async () => {
    const card = await mount({ layout: 'large', default_view: 'dial' }, [400, 440]);
    // Chart box of the large layout at 400 x 440.
    for (const size of [196, 180, 232, 300]) {
      (card as any)._onDial(size);
      await settle(card);
      const hours = px(card, '.dh', size);
      expect(hours).toHaveLength(4);
      for (const v of hours) expect(v).toBeGreaterThanOrEqual(10.99);
      for (const v of px(card, '.dl', size)) expect(v).toBeGreaterThanOrEqual(11.99);
      expect(px(card, '.dl', size)).toHaveLength(1);
      expect(px(card, '.dp', size)[0]).toBeGreaterThanOrEqual(21.99);
    }
    expect(root(card).querySelector('.lg')).toBeNull();
  });

  it('labels that do not fit are hidden, not shrunk', async () => {
    const card = await mount({ layout: 'large', default_view: 'dial' }, [400, 440]);
    (card as any)._onDial(130);
    await settle(card);
    expect(root(card).querySelectorAll('.dh')).toHaveLength(0);
    expect(root(card).querySelector('.dp')).not.toBeNull();
    const mini = await mount({ layout: 'medium_plus', default_view: 'dial' }, [400, 248]);
    (mini as any)._onDial(104);
    await settle(mini);
    expect(root(mini).querySelectorAll('.dh, .dl')).toHaveLength(0);
    expect(root(mini).querySelector('.dp')).not.toBeNull();
  });

  it('the wait text follows the outer ring only when the dial is big enough', async () => {
    const h = hass({ ...states(), 'sensor.pvpc': pvpc(TODAY) });
    const card = await mount({ layout: 'full', default_view: 'dial' }, [1200, 800], h);
    (card as any)._onDial(260);
    await settle(card);
    expect(text(card, '#tb')).toBe("Tomorrow's prices in ~2 h 58 min");
    (card as any)._onDial(196);
    await settle(card);
    expect(root(card).getElementById('tb')).toBeNull();
  });
});

describe('layouts at their reference size', () => {
  const sizes: [string, number, number][] = [
    ['chip', 150, 40],
    ['small', 196, 120],
    ['medium', 400, 120],
    ['medium_plus', 400, 248],
    ['large', 400, 440],
    ['full', 400, 760],
    ['full', 1200, 800],
  ];
  for (const [layout, w, h] of sizes)
    it(`auto picks ${layout} at ${w}x${h}`, async () => {
      const card = await mount({ layout: 'auto' }, [w, h]);
      expect(cls(card)).toContain(layout);
      expect(text(card, 'ha-card')).toContain('0.156');
    });

  it('chip: price and a second line', async () => {
    const card = await mount({ layout: 'chip' });
    expect(text(card, 'ha-card')).toBe('0.156 €/kWh Tom. min 0.078 · 04h');
    const waiting = await mount(
      { layout: 'chip' },
      undefined,
      hass({ 'sensor.pvpc': pvpc(TODAY) }),
    );
    expect(text(waiting, '#ts')).toBe('Tomorrow in ~2 h 58 min');
  });

  it('small: price kind and injection kind', async () => {
    const price = await mount({ layout: 'small' });
    expect(text(price, '.sh')).toBe('Electricity now Average');
    expect(text(price, '.sv b')).toBe('0.156');
    expect(text(price, '.sl')).toBe('Tom. min 0.078 · 04h');
    const inj = await mount({ layout: 'small', kind: 'injection' });
    expect(text(inj, '.sh')).toContain('Surplus');
    expect(text(inj, '.sv b')).toBe('0.078');
    expect(text(inj, '.sl')).toBe('Today max 0.141 · 19h');
    expect(root(inj).querySelector('svg')).toBeNull();
  });

  it('medium: bubble and 2x2 extremes with compact times', async () => {
    const card = await mount({ layout: 'medium' });
    const cells = [...root(card).querySelectorAll('.x')].map((c) =>
      c.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(cells).toEqual([
      'Today min0.092 04h',
      'Today max0.281 19h',
      'Tom. min0.078 04h',
      'Tom. max0.252 19h',
    ]);
    expect(root(card).querySelector('.ch')).toBeNull();
  });

  it('medium_plus: short phrase, icon-only selector, four extremes and a mini chart', async () => {
    const card = await mount({ layout: 'medium_plus' });
    expect(text(card, '#hl')).toBe('Peak in 28 min');
    const buttons = [...root(card).querySelectorAll('.seg button')];
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Bars', 'Dial']);
    expect(buttons.every((b) => !b.querySelector('span'))).toBe(true);
    expect(root(card).querySelectorAll('.x')).toHaveLength(4);
    expect([...root(card).querySelectorAll('.ax span')].map((s) => s.textContent)).toEqual([
      'Today 00',
      '06',
      '12',
      '18',
      'Tomorrow 00',
      '06',
      '12',
      '18',
    ]);
  });

  it('axis: hides the labels that do not fit, 06 and 18 first, then 12', async () => {
    const card = await mount({ layout: 'full' }, [390, 900]);
    const ax = root(card).getElementById('ax')!;
    // Measured text widths in px: "Today 00", "06", "12", "18", "Tomorrow 00", ...
    const widths = [48, 13, 13, 13, 66, 13, 13, 13];
    [...ax.children].forEach((el, i) =>
      Object.defineProperty(el, 'offsetWidth', { value: widths[i], configurable: true }),
    );
    const at = (w: number): string | null => {
      (card as any)._onAxis(ax, w);
      return ax.getAttribute('data-h');
    };
    // 8 labels need 66 + 8 px per eighth of the width.
    expect(at(1168)).toBeNull();
    expect(at(592)).toBeNull();
    expect(at(591)).toBe('1');
    // Phone: "Tomorrow 00" + 8 px no longer fits in an eighth, but it does in a quarter.
    expect(at(356)).toBe('1');
    expect(at(296)).toBe('1');
    expect(at(295)).toBe('2');
    expect(at(120)).toBe('2');
    // Wider again: everything comes back.
    expect(at(800)).toBeNull();
    const css = root(card).querySelector('style')!.textContent!;
    expect(css).toMatch(
      /\[data-h\] \.h1,\s*\[data-h\] \.h3,\s*\[data-h='2'\] \.h2\s*\{\s*visibility:\s*hidden/,
    );
    expect([...ax.children].map((el) => el.className)).toEqual([
      'h0',
      'h1',
      'h2',
      'h3',
      'h0',
      'h1',
      'h2',
      'h3',
    ]);
  });

  it('a width reported after the first render is applied at once', async () => {
    // The dashboard opened again: the chunks are in memory and the card
    // renders before its size is known.
    const card = await mount({
      ...benchConfig,
      entity: 'sensor.pvpc',
      adapter: 'pvpc',
      layout: 'full',
    });
    expect(cls(card)).not.toContain('narrow');
    (card as any)._onResize(390, 900);
    await settle(card);
    expect(cls(card)).toContain('narrow');
    (card as any)._onResize(800, 900);
    await settle(card);
    expect(cls(card)).not.toContain('narrow');
    expect(cls(card)).toContain('wide');
  });

  it('extremes: the grid and the wrapping are decided by the style sheet alone', async () => {
    const card = await mount({ layout: 'full' });
    const css = root(card).querySelector('style')!.textContent!;
    // 2 x 2 below 560 px of card width (526 px of content), four in a row from there.
    expect(css).toMatch(/\.ex\s*\{[^}]*auto-fit[^}]*\(526px - 100%\) \* 999/);
    expect(css).not.toMatch(/\.narrow \.ex/);
    expect(css).toMatch(/\.x\s*\{[^}]*flex-wrap:\s*wrap[^}]*overflow:\s*hidden/);
    expect([...root(card).querySelectorAll('.x i')].map((i) => i.textContent)).toEqual([
      'Today min',
      'Today max',
      'Tomorrow min',
      'Tomorrow max',
    ]);
  });

  it('large on a narrow card: full titles, short times and no hourly mean', async () => {
    const quarter = hass({
      ...states(),
      'sensor.q': {
        state: '0.1',
        attributes: { unit_of_measurement: '€/kWh', prices: quarterList(D0, 192) },
      },
    });
    const config = { layout: 'large', entity: 'sensor.q', adapter: 'generic' };
    const wide = await mount(config, [400, 440], quarter);
    expect(root(wide).querySelectorAll('.x u')).toHaveLength(4);
    expect(cls(wide)).not.toContain('low');
    expect(root(wide).querySelector('.lg')).not.toBeNull();
    const card = await mount(config, [300, 376], quarter);
    expect(root(card).querySelectorAll('.x u')).toHaveLength(0);
    expect(text(card, '.x i')).toBe('Today min');
    expect(text(card, '.x span')).toMatch(/^\d\d:\d\d( +\+\d+)?$/);
    // Not enough height for the legend either.
    expect(cls(card)).toContain('low');
    expect(root(card).querySelector('.lg')).toBeNull();
  });

  it('large: no appliances until the header is tapped', async () => {
    const card = await mount({
      ...benchConfig,
      entity: 'sensor.pvpc',
      adapter: 'pvpc',
      entity_injection: undefined,
      layout: 'large',
    });
    expect(root(card).querySelector('.a')).toBeNull();
    expect(root(card).querySelector('.lg')).not.toBeNull();
    (root(card).querySelector('button.hd') as HTMLElement).click();
    await settle(card);
    expect(root(card).querySelectorAll('.qw div')).toHaveLength(3);
    expect(text(card, '.qw div')).toContain('02:00–06:00');
  });

  it('getGridOptions follows the configured layout', async () => {
    const card = await mount({ layout: 'small' });
    expect(card.getGridOptions()).toMatchObject({ columns: 6, rows: 2 });
    card.setConfig({ entity: 'sensor.pvpc', layout: 'auto' });
    expect(card.getGridOptions()).toMatchObject({ columns: 12, rows: 4, min_rows: 4 });
    card.setConfig({ entity: 'sensor.pvpc', layout: 'large' });
    expect(card.getGridOptions()).toMatchObject({ columns: 12, rows: 7 });
    expect(card.getCardSize()).toBe(7);
  });

  it('switches layout only past the hysteresis band', async () => {
    const card = await mount({ layout: 'auto' }, [400, 248]);
    const renders = card.renders;
    for (const h of [338, 346, 352, 340, 350]) (card as any)._onResize(400, h);
    await settle(card);
    expect(cls(card)).toContain('medium_plus');
    expect(card.renders).toBe(renders);
    (card as any)._onResize(400, 440);
    await settle(card);
    expect(cls(card)).toContain('large');
  });

  it('mobile: single column, folded appliances and 44 px targets', async () => {
    const card = await mount(
      { ...benchConfig, entity: 'sensor.pvpc', adapter: 'pvpc', layout: 'full' },
      [390, 900],
    );
    expect(cls(card)).toContain('narrow');
    expect(root(card).querySelectorAll('.a')).toHaveLength(2);
    const more = root(card).querySelector('[data-act="more"]') as HTMLElement;
    expect(more.getAttribute('aria-expanded')).toBe('false');
    more.click();
    await settle(card);
    expect(root(card).querySelectorAll('.a')).toHaveLength(6);
    expect(root(card).querySelector('style')!.textContent).toMatch(
      /\.narrow \.seg button\s*\{[^}]*height:\s*44px/,
    );
  });
});

describe('view selector', () => {
  it('the dial is a lazy chunk: asked for only when the dial is the view to show', async () => {
    const spy = vi.spyOn(PriceTideCard, 'chunk');
    const names = (): string[] => spy.mock.calls.map((c) => c[0]);
    const card = await mount({ layout: 'large' });
    expect(names()).not.toContain('dial');
    (root(card).querySelector('.seg button[data-v="dial"]') as HTMLElement).click();
    await settle(card);
    expect(names()).toContain('dial');
    expect(root(card).querySelector('svg.dial')).not.toBeNull();
    expect(root(card).querySelector('style')!.textContent).toContain('.nd');
    spy.mockClear();
    // default_view: dial asks for it on the first render...
    localStorage.clear();
    await mount({ layout: 'large', default_view: 'dial' });
    expect(names()).toContain('dial');
    spy.mockClear();
    // ...and so does the view remembered on the device.
    localStorage.setItem('pricetide-view', 'dial');
    await mount({ layout: 'medium_plus' });
    expect(names()).toContain('dial');
    spy.mockClear();
    // Layouts without a chart never do.
    await mount({ layout: 'medium' });
    await mount({ layout: 'small' });
    expect(names()).not.toContain('dial');
    spy.mockRestore();
  });

  it('while the dial chunk loads the chart is an empty box of the dial size', async () => {
    const load = PriceTideCard.load;
    const chunks = PriceTideCard.chunk;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    PriceTideCard.chunk = ((name: string) =>
      name === 'dial'
        ? gate.then(() => chunks.call(PriceTideCard, name))
        : chunks.call(PriceTideCard, name)) as any;
    const card = await mount({ layout: 'large', default_view: 'dial' });
    expect(root(card).querySelector('.cw.dw .ch')).not.toBeNull();
    expect(root(card).querySelector('svg.dial')).toBeNull();
    expect(root(card).querySelector('svg.bars, .ax')).toBeNull();
    expect(
      root(card).querySelector('.seg button[data-v="dial"]')!.getAttribute('aria-pressed'),
    ).toBe('true');
    release();
    await settle(card);
    expect(root(card).querySelector('svg.dial')).not.toBeNull();
    expect((root(card).getElementById('nd') as unknown as SVGElement).style.transform).toMatch(
      /^rotate/,
    );
    PriceTideCard.chunk = chunks;
    PriceTideCard.load = load;
  });

  it('switches the chart only, with real pressed buttons', async () => {
    const card = await mount({ layout: 'large' });
    const head = text(card, '.hd');
    const ex = root(card).querySelector('.ex')!.innerHTML;
    expect(root(card).querySelector('svg.dial')).toBeNull();
    const [bars, dial] = [...root(card).querySelectorAll('.seg button')] as HTMLButtonElement[];
    expect(bars.tagName).toBe('BUTTON');
    expect(bars.getAttribute('aria-pressed')).toBe('true');
    dial.click();
    await settle(card);
    expect(root(card).querySelector('svg.dial')).not.toBeNull();
    expect(root(card).querySelector('.now')).toBeNull();
    expect(root(card).querySelector('.cw')!.classList.contains('fade')).toBe(true);
    expect(
      root(card).querySelector('.seg button[data-v="dial"]')!.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(text(card, '.hd')).toBe(head);
    expect(root(card).querySelector('.ex')!.innerHTML).toBe(ex);
    expect(activity()).toMatchObject({ raf: false, frame: 0 });
  });

  it('remembers the choice per device and honours default_view', async () => {
    const first = await mount({ layout: 'large', default_view: 'dial' });
    expect(root(first).querySelector('svg.dial')).not.toBeNull();
    (root(first).querySelector('.seg button[data-v="bars"]') as HTMLElement).click();
    await settle(first);
    expect(localStorage.getItem('pricetide-view')).toBe('bars');
    const second = await mount({ layout: 'large', default_view: 'dial' });
    expect(root(second).querySelector('svg.dial')).toBeNull();
  });

  it('survives a blocked localStorage', async () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const card = await mount({ layout: 'large' });
    (root(card).querySelector('.seg button[data-v="dial"]') as HTMLElement).click();
    await settle(card);
    expect(root(card).querySelector('svg.dial')).not.toBeNull();
    get.mockRestore();
    set.mockRestore();
  });

  it('lite mode does not animate the switch', async () => {
    const card = await mount({ layout: 'large', performance_mode: 'lite' });
    (root(card).querySelector('.seg button[data-v="dial"]') as HTMLElement).click();
    await settle(card);
    expect(root(card).querySelector('.cw')!.classList.contains('fade')).toBe(false);
  });

  it('dial: needle rotates with the time, dots mark the extremes', async () => {
    const card = await mount({ layout: 'large', default_view: 'dial' });
    const needle = root(card).getElementById('nd') as unknown as SVGElement;
    expect(needle.style.transform).toBe('rotate(263.00deg)');
    expect(root(card).querySelectorAll('circle.dlo')).toHaveLength(2);
    expect(root(card).querySelectorAll('circle.dhi')).toHaveLength(2);
    expect(text(card, '.dp')).toBe('0.156');
    await vi.advanceTimersByTimeAsync(61000);
    expect(needle.style.transform).toBe('rotate(263.25deg)');
    (root(card).querySelector('.x') as HTMLElement).click();
    expect(root(card).getElementById('dsel')!.getAttribute('d')).toMatch(/^M/);
  });
});

describe('full layout with every extra', () => {
  it('lists the best window of each appliance with countdown and saving', async () => {
    const card = await mount(full, [1200, 900]);
    const rows = [...root(card).querySelectorAll('.a')];
    expect(rows).toHaveLength(6);
    expect(rows[0].textContent).toContain('EV charger');
    expect(rows[0].textContent).toContain('02:00–06:00');
    expect(text(card, '#cd0')).toBe('in 8 h 28 min');
    expect(rows[0].textContent).toMatch(/Save \d+\.\d\d € vs now/);
    expect(rows[1].textContent).toContain('Almost free');
    expect(text(card, '.av')).toBe('Avoid · 18:00–22:00');
    expect(root(card).querySelector('path.win')).not.toBeNull();
    expect(root(card).querySelector('path.sun')).not.toBeNull();
  });

  it('shows live spending and updates it without a render', async () => {
    const h = hass(states());
    const card = await mount(full, [1200, 900], h);
    expect(text(card, '#s0')).toBe('0.19 €/h');
    const renders = card.renders;
    card.hass = {
      ...h,
      states: {
        ...h.states,
        'sensor.power': { state: '2000', attributes: { unit_of_measurement: 'W' } },
      },
    };
    expect(card.renders).toBe(renders);
    card.hass = {
      ...card.hass,
      states: {
        ...card.hass.states,
        'sensor.energy': { state: '10.4', attributes: { unit_of_measurement: 'kWh' } },
      },
    };
    await settle(card);
    expect(card.renders).toBe(renders);
    expect(text(card, '#s1b')).toContain('off-peak');
  });

  it('Schedule fills the helper and fires the event', async () => {
    const h = hass(states());
    const calls: any[] = [];
    h.callService = async (...args: any[]) => void calls.push(args);
    h.callApi = async (...args: any[]) => (calls.push(args), {} as any);
    const cfg = {
      ...full,
      schedule_event: true,
      appliances: [
        { name: 'EV charger', duration: 240, schedule_entity: 'input_datetime.ev_start' },
      ],
    };
    const card = await mount(cfg, [1200, 900], h);
    const events: any[] = [];
    card.addEventListener('pricetide-window-selected', (e) =>
      events.push((e as CustomEvent).detail),
    );
    (root(card).querySelector('[data-act="sched"]') as HTMLElement).click();
    expect(calls[0]).toEqual([
      'input_datetime',
      'set_datetime',
      { entity_id: 'input_datetime.ev_start', datetime: '2026-12-16 02:00:00' },
    ]);
    expect(calls[1][1]).toBe('events/pricetide_window_selected');
    expect(calls[1][2]).toMatchObject({ appliance: 'EV charger', avg_price: 0.08075 });
    expect(events[0].start).toBe(new Date(D0 + 26 * H).toISOString());
  });

  it('Schedule calls the configured action, which needs no administrator', async () => {
    const h = hass(states());
    const calls: any[] = [];
    h.callService = async (...args: any[]) => void calls.push(args);
    h.callApi = async (...args: any[]) => (calls.push(['api', ...args]), {} as any);
    const window = {
      appliance: 'EV charger',
      start: new Date(D0 + 26 * H).toISOString(),
      end: new Date(D0 + 30 * H).toISOString(),
      avg_price: 0.08075,
    };
    const card = await mount(
      {
        ...full,
        appliances: [
          {
            name: 'EV charger',
            duration: 240,
            schedule_action: {
              action: 'script.turn_on',
              target: { entity_id: 'script.schedule_ev' },
              data: { variables: { amps: 16 } },
            },
          },
          { name: 'EV charger', duration: 240, schedule_action: 'script.schedule_ev' },
          {
            name: 'EV charger',
            duration: 240,
            schedule_action: { action: 'notify.tablet', data: { message: 'EV' } },
          },
          { name: 'Dryer', duration: 60 },
        ],
      },
      [1200, 900],
      h,
    );
    const buttons = root(card).querySelectorAll('[data-act="sched"]');
    // No helper, action or event: no button.
    expect(buttons).toHaveLength(3);
    buttons.forEach((b) => (b as HTMLElement).click());
    expect(calls).toEqual([
      [
        'script',
        'turn_on',
        { variables: { amps: 16, ...window } },
        { entity_id: 'script.schedule_ev' },
      ],
      ['script', 'schedule_ev', window, undefined],
      ['notify', 'tablet', { message: 'EV', ...window }, undefined],
    ]);
  });

  it('stays under 300 elements in the worst case', async () => {
    const card = await mount(full, [1200, 900]);
    expect(root(card).querySelectorAll('*').length).toBeLessThanOrEqual(300);
    (root(card).querySelector('.seg button[data-v="dial"]') as HTMLElement).click();
    await settle(card);
    expect(root(card).querySelectorAll('*').length).toBeLessThanOrEqual(300);
  });

  it('small, medium and chip never ask for the detail chunk or a frame', async () => {
    const spy = vi.spyOn(PriceTideCard, 'chunk');
    const before = activity().frame;
    for (const layout of ['small', 'medium', 'chip']) await mount({ ...full, layout });
    expect(spy).not.toHaveBeenCalled();
    expect(activity().frame).toBe(before);
    spy.mockRestore();
  });
});

describe('editor', () => {
  it('renders every section and reports changes', async () => {
    createEditor(api as any);
    const el = document.createElement('pricetide-card-editor') as any;
    el.setConfig({
      entity: 'sensor.pvpc',
      layout: 'auto',
      appliances: [
        { name: 'EV', duration: 240 },
        { name: 'Pump', duration: 120 },
      ],
    });
    el.hass = hass(states(), 'es');
    document.body.appendChild(el);
    const titles = [
      ...el.shadowRoot.querySelectorAll(':host > details > summary, details > summary'),
    ].map((s: any) => s.textContent.trim());
    for (const t of [
      'Fuente de datos',
      'Diseño',
      'Visualización',
      'Extremos',
      'Aparatos',
      'Solar',
      'Gasto',
      'Tarifa fija',
      'Mapa de calor semanal',
      'Anomalías',
      'Aviso de mañana',
      'Estilo',
      'Rendimiento',
    ])
      expect(titles).toContain(t);
    const changes: any[] = [];
    el.addEventListener('config-changed', (e: CustomEvent) => changes.push(e.detail.config));
    // Layout thumbnails.
    const layout = [...el.shadowRoot.querySelectorAll('details')].find((d: any) =>
      d.querySelector('summary').textContent.includes('Diseño'),
    ) as any;
    layout.open = true;
    layout.dispatchEvent(new Event('toggle'));
    el._draw();
    const thumbs = [...el.shadowRoot.querySelectorAll('.thumbs button')] as HTMLElement[];
    expect(thumbs).toHaveLength(7);
    expect(thumbs[3].textContent).toContain('12 × 4');
    thumbs[5].click();
    expect(changes.pop().layout).toBe('small');
    // Appliance list: reorder, duplicate, delete.
    el._open = 'appliances';
    el._draw();
    const buttons = (label: string): HTMLElement[] =>
      [...el.shadowRoot.querySelectorAll(`button[aria-label="${label}"]`)] as HTMLElement[];
    expect(buttons('Subir')[0].hasAttribute('disabled')).toBe(true);
    buttons('Bajar')[0].click();
    expect(changes.pop().appliances.map((a: any) => a.name)).toEqual(['Pump', 'EV']);
    buttons('Duplicar')[0].click();
    expect(changes.pop().appliances).toHaveLength(3);
    buttons('Borrar')[0].click();
    expect(changes.pop().appliances).toHaveLength(2);
    buttons('Añadir aparato')[0].click();
    expect(changes.pop().appliances).toHaveLength(3);
  });

  it('imports a pasted legacy configuration', async () => {
    createEditor(api as any);
    const el = document.createElement('pricetide-card-editor') as any;
    el.setConfig({ entity: 'sensor.x' });
    el.hass = hass(states());
    document.body.appendChild(el);
    el._open = 'import';
    el._draw();
    const changes: any[] = [];
    el.addEventListener('config-changed', (e: CustomEvent) => changes.push(e.detail.config));
    const area = el.shadowRoot.querySelector('textarea');
    area.value =
      '- type: custom:pvpc-hourly-pricing-card\n  entity: sensor.pvpc\n- type: custom:pvpc-hourly-pricing-card\n  entity: sensor.injection_price';
    area.dispatchEvent(new Event('input'));
    (el.shadowRoot.querySelector('details[open] p button') as HTMLElement).click();
    expect(changes[0]).toMatchObject({
      entity: 'sensor.pvpc',
      entity_injection: 'sensor.injection_price',
      layout: 'small',
      kind: 'price',
    });
    expect(el.shadowRoot.querySelector('pre').textContent).toContain('kind: injection');
  });
});
