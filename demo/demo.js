// Demo and performance harness. Query parameters:
//   scene=full|large|medium_plus|medium|small|chip|tablet|sizes|mobile
//   mode=auto|full|lite   view=bars|dial   lang=en|es   theme=dark|light
//   at=HH:MM (start the clock at that time)   date=YYYY-MM-DD   tomorrow=0   quarter=1
//   hidden=1 (card kept off-screen)   hz=1 (hass updates per second)
//   w=, h= (card size in px, for the single-card scenes)   font= (page font family)
import { createHass, nextHass } from './mock.js';
import './icons.js';

const q = new URLSearchParams(location.search);
const at = q.get('at');
const date = q.get('date');
if (at || date) {
  const real = Date.now;
  const base = new Date();
  if (date) {
    const [y, mo, d] = date.split('-').map(Number);
    base.setFullYear(y, mo - 1, d);
  }
  if (at) {
    const [h, m] = at.split(':').map(Number);
    base.setHours(h, m, 0, 0);
  }
  const offset = base.getTime() - real();
  Date.now = () => real() + offset;
}
if (q.get('theme') === 'light') document.body.classList.add('light');
if (q.get('font')) document.body.style.fontFamily = q.get('font');

await import('../dist/pricetide-card.js');

const scene = q.get('scene') || 'full';
const quarter = q.get('quarter') === '1';
const common = {
  type: 'custom:pricetide-card',
  entity: quarter ? 'sensor.price_quarter' : 'sensor.pvpc',
  adapter: quarter ? 'generic' : 'pvpc',
  entity_injection: 'sensor.injection_price',
  injection_adapter: 'pvpc',
  performance_mode: q.get('mode') || 'full',
  default_view: q.get('view') || 'bars',
  style: q.get('style') || 'aurora',
};
const rich = {
  ...common,
  solar_forecast_today: 'sensor.solar_forecast_today',
  solar_forecast_tomorrow: 'sensor.solar_forecast_tomorrow',
  power_entity: 'sensor.home_power',
  energy_entity: 'sensor.grid_import_energy_today',
  fixed_tariff: { energy_price: 0.165, label: 'Fixed 24h' },
  heatmap: q.get('heatmap') !== '0',
  appliances: [
    {
      name: 'EV charger',
      icon: 'mdi:ev-station',
      duration: 240,
      energy_kwh: 28,
      earliest: '22:00',
      latest: '08:00',
    },
    {
      name: 'Water heater',
      icon: 'mdi:water-boiler',
      duration: 120,
      energy_kwh: 3,
      use_solar: true,
    },
    { name: 'Dishwasher', icon: 'mdi:dishwasher', duration: 60, energy_kwh: 1.2 },
    {
      name: 'Washing machine',
      icon: 'mdi:washing-machine',
      duration: 90,
      energy_kwh: 0.9,
      use_solar: true,
    },
    {
      name: 'Pool pump',
      icon: 'mdi:pool',
      duration: 240,
      energy_kwh: 3,
      contiguous: false,
      use_solar: true,
    },
    { name: 'Dryer', icon: 'mdi:tumble-dryer', duration: 90, energy_kwh: 2.2 },
  ].slice(0, +(q.get('appliances') || 6)),
};

const size = (rows, cols = 12) => ({
  w: +(q.get('w') || Math.round((cols / 12) * 400 - (cols < 12 ? 4 : 0))),
  h: +(q.get('h') || rows * 56 + (rows - 1) * 8),
});
const SCENES = {
  full: [{ cfg: { ...rich, layout: 'full' }, w: +(q.get('w') || 1200) }],
  mobile: [{ cfg: { ...rich, layout: 'full' }, w: +(q.get('w') || 390) }],
  large: [{ cfg: { ...rich, layout: 'large' }, ...size(7) }],
  medium_plus: [{ cfg: { ...common, layout: 'medium_plus' }, ...size(4) }],
  medium: [{ cfg: { ...common, layout: 'medium' }, ...size(2) }],
  small: [{ cfg: { ...common, layout: 'small' }, ...size(2, 6) }],
  chip: [{ cfg: { ...common, layout: 'chip' }, w: 150, h: 40 }],
  // h=0 leaves the height free, as in a masonry view.
  auto: [
    {
      cfg: { ...rich, layout: 'auto' },
      w: +(q.get('w') || 400),
      h: q.get('h') === '0' ? 0 : +(q.get('h') || 248),
    },
  ],
};

const stage = document.getElementById('stage');
let hass = createHass({
  tomorrow: q.get('tomorrow') !== '0',
  dark: q.get('theme') !== 'light',
  language: q.get('lang') || 'en',
});
const cards = [];

function create(cfg, fixed) {
  const card = document.createElement('pricetide-card');
  if (fixed) card.layout = 'grid';
  card.setConfig(cfg);
  card.hass = hass;
  card.demo = [cfg, fixed];
  return card;
}

function add(parent, cfg, w, h, grid) {
  const card = create(cfg, h || grid);
  const cell = document.createElement('div');
  cell.className = 'cell';
  if (grid) cell.style.cssText = grid;
  else cell.style.cssText = `width:${w}px;${h ? `height:${h}px` : ''}`;
  cell.appendChild(card);
  parent.appendChild(cell);
  cards.push(card);
  return card;
}

if (scene === 'tablet' || scene === 'sizes') {
  const col = document.createElement('div');
  col.className = 'col';
  stage.appendChild(col);
  if (scene === 'sizes')
    add(col, { ...rich, layout: 'large' }, 0, 0, 'grid-column:span 12;grid-row:span 7');
  add(col, { ...common, layout: 'medium_plus' }, 0, 0, 'grid-column:span 12;grid-row:span 4');
  if (scene === 'sizes')
    add(col, { ...common, layout: 'medium' }, 0, 0, 'grid-column:span 12;grid-row:span 2');
  add(
    col,
    { ...common, layout: 'small', kind: 'price' },
    0,
    0,
    'grid-column:span 6;grid-row:span 2',
  );
  add(
    col,
    { ...common, layout: 'small', kind: 'injection' },
    0,
    0,
    'grid-column:span 6;grid-row:span 2',
  );
} else {
  for (const s of SCENES[scene] || SCENES.full) add(stage, s.cfg, s.w, s.h);
}

if (q.get('hidden') === '1') stage.style.cssText = 'position:absolute;top:300vh';

// Live updates at 1 Hz, like a busy dashboard.
const hz = +(q.get('hz') || 1);
let tick = 0;
if (hz > 0)
  setInterval(() => {
    hass = nextHass(hass, ++tick);
    for (const card of cards) card.hass = hass;
  }, 1000 / hz);

window.__demo = {
  cards,
  get hass() {
    return hass;
  },
  /** Replace every card with a new one, like the dashboard does when the view is opened again. */
  remount() {
    cards.forEach((old, i) => {
      const card = create(...old.demo);
      old.replaceWith(card);
      cards[i] = card;
    });
  },
  /** Simulate tomorrow's prices being published. */
  publish() {
    const fresh = createHass({ tomorrow: true, language: q.get('lang') || 'en' });
    hass = {
      ...hass,
      states: {
        ...hass.states,
        'sensor.pvpc': fresh.states['sensor.pvpc'],
        'sensor.injection_price': fresh.states['sensor.injection_price'],
        'sensor.price_quarter': fresh.states['sensor.price_quarter'],
      },
    };
    for (const card of cards) card.hass = hass;
  },
};
