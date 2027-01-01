// How Home Assistant loads and feeds the card: the lazy editor, the chunk
// addresses, the card picker suggestion and the hass object of 2027.1.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PriceTideCard, VERSION } from '../src/pricetide-card';
import { detect, readPrices } from '../src/adapters';
import createEditor from '../src/chunks/editor';
import type { HassEntity, HomeAssistant } from '../src/types';
import { D0, H, hass, pvpc, quarterList, TODAY, TOMORROW, TZ } from './helpers';
import pkg from '../package.json';

const NOW = D0 + 17 * H + 32 * 60000;

/** The PVPC sensor of a real installation: prices plus the 2.0TD period data. */
const pvpcSensor = (): HassEntity => {
  const e = pvpc(TODAY, TOMORROW);
  e.attributes.tariff = '2.0TD';
  return e;
};

const hourly = (key: string, extra: Record<string, unknown> = {}) =>
  TODAY.map((price, h) => ({
    start: new Date(D0 + h * H).toISOString(),
    end: new Date(D0 + (h + 1) * H).toISOString(),
    [key]: price,
    ...extra,
  }));

const list = (attributes: Record<string, unknown>): HassEntity => ({
  state: '0.1',
  attributes: { unit_of_measurement: '€/kWh', ...attributes },
});

const PROVIDERS: Record<string, HassEntity> = {
  'sensor.esios_pvpc': pvpcSensor(),
  'sensor.nordpool_kwh': list({ raw_today: hourly('value'), today: TODAY }),
  'sensor.entsoe_average_price': list({
    prices_today: TODAY.map((price, h) => ({ time: new Date(D0 + h * H).toISOString(), price })),
  }),
  'sensor.epex_spot_price': list({
    data: TODAY.map((price, h) => ({
      start_time: new Date(D0 + h * H).toISOString(),
      end_time: new Date(D0 + (h + 1) * H).toISOString(),
      price_per_kwh: price,
    })),
  }),
};

const OTHERS: Record<string, HassEntity> = {
  // Same attribute layout as the PVPC sensor, without the period data.
  'sensor.esios_injection_price': pvpc(TODAY, TOMORROW),
  'sensor.washer_power': {
    state: '412',
    attributes: { unit_of_measurement: 'W', device_class: 'power' },
  },
  'light.kitchen': { state: 'on', attributes: { brightness: 180 } },
  // Attribute names that are too common to identify a price sensor.
  'sensor.tibber_prices': list({ today: TODAY, tomorrow: TOMORROW }),
  'sensor.template_prices': list({ prices: quarterList(D0) }),
  'sensor.nordpool_empty': list({ raw_today: [] }),
  'sensor.entsoe_empty': list({ prices_today: [] }),
  'sensor.weather_data': list({ data: [{ start_time: 'x', temperature: 4 }] }),
  'sensor.epex_empty': list({ data: [] }),
};

const entry = () => (window as any).customCards.find((c: any) => c.type === 'pricetide-card');

afterEach(() => {
  document.body.innerHTML = '';
  PriceTideCard.base = import.meta.url;
});

describe('visual editor', () => {
  const load = PriceTideCard.load;
  afterEach(() => {
    PriceTideCard.load = load;
  });

  it('a failed load is not kept: the next attempt asks for the file again', async () => {
    let calls = 0;
    PriceTideCard.load = async () => {
      calls++;
      throw new Error('network');
    };
    await expect(PriceTideCard.getConfigElement()).rejects.toThrow('network');
    await expect(PriceTideCard.getConfigElement()).rejects.toThrow('network');
    expect(calls).toBe(2);
    expect(customElements.get('pricetide-card-editor')).toBeUndefined();
  });

  it('waits for the chunk: the element has setConfig and hass goes through its setter', async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    PriceTideCard.load = async () => {
      calls++;
      await gate;
      return { default: createEditor };
    };
    let el: any;
    const pending = PriceTideCard.getConfigElement().then((e) => (el = e));
    for (let i = 0; i < 5; i++) await Promise.resolve();
    // Nothing is handed to Home Assistant while the file is on its way.
    expect(el).toBeUndefined();
    expect(customElements.get('pricetide-card-editor')).toBeUndefined();
    release();
    await pending;
    expect(el).toBeInstanceOf(customElements.get('pricetide-card-editor')!);
    expect(typeof el.setConfig).toBe('function');

    // What Home Assistant does with the element it receives.
    const h = hass({ 'sensor.pvpc': pvpc(TODAY, TOMORROW) });
    el.hass = h;
    el.setConfig({ entity: 'sensor.pvpc' });
    expect(Object.prototype.hasOwnProperty.call(el, 'hass')).toBe(false);
    expect(el._hass).toBe(h);
    document.body.appendChild(el);
    expect(el.shadowRoot.querySelector('details')).not.toBeNull();

    // Loaded once: the file is not asked for again.
    await PriceTideCard.getConfigElement();
    expect(calls).toBe(1);
  });
});

describe('chunk address', () => {
  it('carries the version, whether the card was loaded with a query string or not', () => {
    const want = (name: string): string =>
      `https://ha.example/local/community/pricetide-card/pricetide-${name}.js?v=${VERSION}`;
    PriceTideCard.base = 'https://ha.example/local/community/pricetide-card/pricetide-card.js';
    for (const name of ['detail', 'dial', 'editor', 'heatmap'])
      expect(PriceTideCard.url(name)).toBe(want(name));
    PriceTideCard.base =
      'https://ha.example/local/community/pricetide-card/pricetide-card.js?hacstag=123456789014';
    expect(PriceTideCard.url('editor')).toBe(want('editor'));
    PriceTideCard.base =
      'https://ha.example/local/community/pricetide-card/pricetide-card.js?v=0.1.4';
    expect(PriceTideCard.url('detail')).toBe(want('detail'));
  });

  it('the version is the one of package.json', () => {
    expect(VERSION).toBe(pkg.version);
  });
});

describe('card picker suggestion', () => {
  const h = hass({ ...PROVIDERS, ...OTHERS });
  const suggest = (id: string) => entry().getEntitySuggestion(h, id);

  it('suggests the PVPC sensor with the default adapter', () => {
    expect(suggest('sensor.esios_pvpc')).toEqual({
      config: { type: 'custom:pricetide-card', entity: 'sensor.esios_pvpc' },
    });
  });

  it('suggests Nord Pool, ENTSO-e and EPEX Spot sensors with their adapter', () => {
    expect(suggest('sensor.nordpool_kwh').config.adapter).toBe('nordpool');
    expect(suggest('sensor.entsoe_average_price').config.adapter).toBe('entsoe');
    expect(suggest('sensor.epex_spot_price').config.adapter).toBe('epex_spot');
  });

  it('the injection sensor of the PVPC integration is not suggested', () => {
    expect(OTHERS['sensor.esios_injection_price'].attributes.price_00h).toBeDefined();
    expect(suggest('sensor.esios_injection_price')).toBeNull();
  });

  it('nothing else is suggested', () => {
    for (const id of Object.keys(OTHERS)) expect(suggest(id), id).toBeNull();
    expect(suggest('sensor.missing')).toBeNull();
    // Price attributes on something that is not a sensor.
    const odd = hass({ 'input_text.pvpc': pvpcSensor() });
    expect(entry().getEntitySuggestion(odd, 'input_text.pvpc')).toBeNull();
    expect(detect(undefined)).toBeUndefined();
  });

  it('every suggested configuration is valid and yields prices', async () => {
    for (const id of Object.keys(PROVIDERS)) {
      const { config } = suggest(id);
      const runs = readPrices(h.states[id], config.adapter || 'pvpc', NOW, TZ);
      expect(runs.length, id).toBeGreaterThan(0);
      expect(runs[0].values.length, id).toBeGreaterThanOrEqual(24);
      expect(runs[0].values[4], id).toBeCloseTo(TODAY[4], 6);
      const card = document.createElement('pricetide-card') as PriceTideCard;
      expect(() => card.setConfig(config), id).not.toThrow();
    }
  });
});

describe('stub configuration', () => {
  const stub = (states: Record<string, HassEntity>) => PriceTideCard.getStubConfig(hass(states));

  it('prefers the PVPC sensor to the injection sensor, whatever the order', () => {
    expect(
      stub({
        'sensor.esios_injection_price': pvpc(TODAY),
        'sensor.nordpool_kwh': PROVIDERS['sensor.nordpool_kwh'],
        'sensor.esios_pvpc': pvpcSensor(),
      }),
    ).toEqual({ entity: 'sensor.esios_pvpc' });
  });

  it('without it, keeps the first sensor with hourly price attributes', () => {
    expect(
      stub({
        'sensor.nordpool_kwh': PROVIDERS['sensor.nordpool_kwh'],
        'sensor.some_price': pvpc(TODAY),
      }),
    ).toEqual({ entity: 'sensor.some_price' });
  });

  it('another provider comes with its adapter', () => {
    expect(
      stub({
        'light.kitchen': OTHERS['light.kitchen'],
        'sensor.nordpool_kwh': PROVIDERS['sensor.nordpool_kwh'],
      }),
    ).toEqual({ entity: 'sensor.nordpool_kwh', adapter: 'nordpool' });
  });

  it('falls back to sensor.pvpc', () => {
    expect(stub({})).toEqual({ entity: 'sensor.pvpc' });
    expect(PriceTideCard.getStubConfig()).toEqual({ entity: 'sensor.pvpc' });
  });
});

describe('automatic layout before the size is known', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('draws no layout yet, but the host is already a block that can be measured', async () => {
    const card = document.createElement('pricetide-card') as PriceTideCard;
    card.layout = 'grid';
    card.setConfig({ entity: 'sensor.pvpc', layout: 'auto', performance_mode: 'full' });
    card.hass = hass({ 'sensor.pvpc': pvpc(TODAY, TOMORROW) });
    document.body.appendChild(card);
    await card.updateComplete;
    const root = card.shadowRoot!;
    expect(root.querySelector('ha-card')).toBeNull();
    const css = root.querySelector('style')!.textContent!.replace(/\s+/g, '');
    expect(css).toMatch(/^:host\{display:block;height:100%;?\}$/);

    // The size arrives: the layout is chosen and drawn.
    (card as any)._onResize(390, 248);
    await card.updateComplete;
    expect(root.querySelector('ha-card')).not.toBeNull();
    expect(root.querySelector('ha-card')!.className).toContain('medium_plus');
  });
});

/**
 * Home Assistant 2027.1: the frontend keeps one hass object whose `states` is a
 * getter, and hands custom cards a new object on every state change, made with
 * Object.defineProperties from it and with `states` fixed to the snapshot.
 */
function frontend(initial: Record<string, HassEntity>) {
  let current = initial;
  const inner = Object.defineProperty(hass({}), 'states', {
    get: () => current,
    enumerable: true,
    configurable: true,
  }) as HomeAssistant;
  const legacy = (): HomeAssistant =>
    Object.defineProperties(
      {},
      {
        ...Object.getOwnPropertyDescriptors(inner),
        states: { value: current, enumerable: true, configurable: true, writable: false },
      },
    ) as HomeAssistant;
  return {
    legacy,
    /** One entity changes: new states object, every other entity keeps its reference. */
    set(id: string, entity: HassEntity): HomeAssistant {
      current = { ...current, [id]: entity };
      return legacy();
    },
  };
}

describe('hass as delivered by Home Assistant 2027.1', () => {
  it('updates on a change of its entity and does not render on a foreign one', async () => {
    const ha = frontend({
      'sensor.pvpc': pvpc(TODAY),
      'sensor.washer_power': OTHERS['sensor.washer_power'],
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(NOW);
    try {
      const card = document.createElement('pricetide-card') as PriceTideCard;
      card.setConfig({ entity: 'sensor.pvpc', layout: 'full', performance_mode: 'full' });
      const first = ha.legacy();
      card.hass = first;
      document.body.appendChild(card);
      await card.updateComplete;
      expect(Object.getOwnPropertyDescriptor(first, 'states')!.get).toBeUndefined();
      expect(card.shadowRoot!.querySelectorAll('.x.wt')).toHaveLength(2);

      const renders = card.renders;
      for (let i = 0; i < 20; i++) {
        const next = ha.set('sensor.washer_power', {
          state: String(400 + i),
          attributes: { unit_of_measurement: 'W', device_class: 'power' },
        });
        expect(next).not.toBe(first);
        card.hass = next;
      }
      await card.updateComplete;
      expect(card.renders).toBe(renders);

      // Tomorrow's prices arrive on the entity of the card.
      card.hass = ha.set('sensor.pvpc', pvpc(TODAY, TOMORROW));
      await card.updateComplete;
      expect(card.renders).toBeGreaterThan(renders);
      expect(card.shadowRoot!.querySelectorAll('.x.wt')).toHaveLength(0);
      expect(card.shadowRoot!.querySelector('#sl')!.textContent).toContain('12 % cheaper');
    } finally {
      vi.useRealTimers();
    }
  });
});
