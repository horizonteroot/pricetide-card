import { html, nothing, render, svg } from 'lit/html.js';
import type { CardConfig, Day, HomeAssistant, LayoutName } from './types';
import { GRID, type GridOptions, normalize } from './config';
import { buildModel, buildStatic, type History, type Model, type Pair, type Static } from './model';
import { fillPast } from './timeline';
import { detect, parseUnit } from './adapters';
import { loadHistory } from './history';
import { langOf, say, t } from './i18n';
import { num, range } from './format';
import { everyMinute, onFrame } from './ticker';
import { liteMode, unwatch } from './perf';
import { pickLayout } from './layout';
import { barsGeom, xOf } from './views/bars';
import { body, type Ctx, type Detail, type Dial } from './render';
import { styles } from './styles';

export const VERSION = '0.1.7';

const VIEW_KEY = 'pricetide-view';
const WAITING = html`<style>
  :host {
    display: block;
    height: 100%;
  }
</style>`;
const chunks: Record<string, Promise<any>> = {};
/** Day for which pricetide_tomorrow_available was already fired on this page. */
let announced = 0;

/**
 * The card is a plain custom element that renders with lit-html. It has no
 * reactive properties on purpose: every update is requested explicitly so a
 * hass object that does not touch the configured entities costs nothing.
 */
export class PriceTideCard extends HTMLElement {
  /** Address of this file. Tests replace it. */
  static base = import.meta.url;

  /**
   * Address of a lazy chunk: same folder as this file, whatever query string the
   * Marketplace adds to it, and with the version, so that an update never pairs
   * the new card with a cached chunk of the previous one.
   */
  static url(name: string): string {
    const here = PriceTideCard.base.split('?')[0];
    return here.slice(0, here.lastIndexOf('/') + 1) + 'pricetide-' + name + '.js?v=' + VERSION;
  }

  /** Loads a lazy chunk that sits next to this file. Tests replace it. */
  static load = (name: string): Promise<any> => import(/* @vite-ignore */ PriceTideCard.url(name));

  /** Set to "grid" by Home Assistant when the dashboard fixes the card height. */
  layout?: string;
  hasUpdated = false;
  /** Number of renders, used by tests and the benchmark. */
  renders = 0;

  private _pending = false;
  private _done: Promise<void> = Promise.resolve();
  private _config?: CardConfig;
  private _hass?: HomeAssistant;
  private _s?: Static;
  private _m?: Model;
  private _series: string[] = [];
  private _live: string[] = [];
  private _hist?: History;
  private _histDay = 0;
  private _inView = true;
  private _stop?: () => void;
  private _io?: IntersectionObserver;
  private _ro?: ResizeObserver;
  private _lite = false;
  private _arrived = false;
  private _switched = false;
  private _more = false;
  private _w = 0;
  private _auto?: LayoutName;
  private _view?: string;
  private _detail?: Detail;
  private _dv?: Dial;
  private _h = 0;
  /** Highlighted time range [start, end]. */
  private _sel?: [number, number];
  private _refs: Record<string, HTMLElement | SVGElement | null> = {};
  private _ctx?: Ctx;
  private _toast?: string;
  private _u = 1;
  private _dial?: Element | null;
  private _axis?: Element | null;
  private _toastTimer?: ReturnType<typeof setTimeout>;
  private _heat?: { render(c: Ctx, rows: unknown): unknown };
  private _week?: unknown;
  private _weekDay = 0;

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  /** Card configuration for an entity that is a price sensor beyond doubt. */
  static suggest(hass: HomeAssistant | undefined, id: string): Partial<CardConfig> | undefined {
    const adapter = id.startsWith('sensor.') ? detect(hass && hass.states[id]) : undefined;
    return adapter && (adapter === 'pvpc' ? { entity: id } : { entity: id, adapter });
  }

  static getStubConfig(hass?: HomeAssistant): Partial<CardConfig> {
    const states = (hass && hass.states) || {};
    const ids = Object.keys(states);
    const pick = (adapter?: string): Partial<CardConfig> | undefined =>
      ids
        .map((id) => PriceTideCard.suggest(hass, id))
        .find((c) => c && (c.adapter || 'pvpc') === (adapter || c.adapter || 'pvpc'));
    const old = ids.find((id) => states[id].attributes.price_00h !== undefined);
    // The PVPC sensor first, then any sensor of its integration, then another provider.
    return pick('pvpc') || (old ? { entity: old } : pick()) || { entity: 'sensor.pvpc' };
  }

  /** The editor is created once its chunk has defined the element. */
  static async getConfigElement(): Promise<HTMLElement> {
    await PriceTideCard.chunk('editor');
    return document.createElement('pricetide-card-editor');
  }

  /** Load a chunk once and hand it the rendering primitives it needs. */
  static chunk(name: string): Promise<any> {
    return (chunks[name] =
      chunks[name] ||
      PriceTideCard.load(name)
        .then((mod) => mod.default({ html, svg, nothing, render, onFrame }))
        .catch((err) => {
          // A failed load is not kept: the next attempt asks for the file again.
          delete chunks[name];
          throw err;
        }));
  }

  setConfig(raw: Partial<CardConfig>): void {
    const c = normalize(raw);
    this._config = c;
    this._series = [
      c.entity,
      c.entity_injection,
      c.solar_forecast_today,
      c.solar_forecast_tomorrow,
      c.solar_forecast_today && c.sun_entity,
    ].filter(Boolean) as string[];
    this._live = [c.power_entity, c.energy_entity, c.export_energy_entity].filter(
      Boolean,
    ) as string[];
    this._s = this._m = undefined;
    this._histDay = 0;
    this._view = undefined;
    this._setLite();
    if (this._hass) this._refresh(true);
    this.requestUpdate();
  }

  set hass(hass: HomeAssistant) {
    const old = this._hass;
    this._hass = hass;
    if (!this._config) return;
    // Only the configured entities matter, compared by state object reference.
    if (!old || old.locale !== hass.locale || old.themes !== hass.themes) {
      this._refresh(true);
      this.requestUpdate();
      return;
    }
    for (const id of this._series)
      if (old.states[id] !== hass.states[id]) {
        this._refresh(true);
        return;
      }
    // Live values are only written while the card is visible.
    if (this._detail && this._stop)
      for (const id of this._live)
        if (old.states[id] !== hass.states[id]) {
          this._patch();
          return;
        }
  }

  get hass(): HomeAssistant {
    return this._hass!;
  }

  getCardSize(): number {
    return this.getGridOptions().rows;
  }

  getGridOptions(): GridOptions {
    const l = this._config ? this._config.layout : 'auto';
    return GRID[l === 'auto' ? 'medium_plus' : l];
  }

  /** Batch renders in a microtask. */
  requestUpdate(): void {
    if (this._pending) return;
    this._pending = true;
    this._done = Promise.resolve().then(() => {
      this._pending = false;
      if (!this.isConnected) return;
      render(this._render(), this.shadowRoot!);
      this.hasUpdated = true;
      this._updated();
    });
  }

  get updateComplete(): Promise<void> {
    return this._done;
  }

  connectedCallback(): void {
    document.addEventListener('visibilitychange', this._onVisibility);
    if (typeof IntersectionObserver === 'function') {
      this._io = new IntersectionObserver((entries) => {
        this._inView = entries[entries.length - 1].isIntersecting;
        this._onVisibility();
      });
      this._io.observe(this);
    }
    if (typeof ResizeObserver === 'function') {
      // Layout is only ever read here.
      this._ro = new ResizeObserver((entries) => {
        for (const e of entries) {
          const r = e.contentRect;
          if (e.target === this) this._onResize(r.width, r.height);
          else if (e.target.id === 'ax') this._onAxis(e.target, r.width);
          else this._onDial(Math.min(r.width, r.height));
        }
      });
      this._ro.observe(this);
    }
    this._onVisibility();
    this.requestUpdate();
  }

  disconnectedCallback(): void {
    document.removeEventListener('visibilitychange', this._onVisibility);
    if (this._io) this._io.disconnect();
    if (this._ro) this._ro.disconnect();
    this._io = this._ro = this._dial = this._axis = undefined;
    clearTimeout(this._toastTimer);
    this._toast = this._toastTimer = undefined;
    this._sleep();
    unwatch(this._onPerf);
  }

  /** Scale of the dial, in steps so that a pixel of resizing does not rebuild it. */
  private _onDial(size: number): void {
    const u = size ? Math.round(4640 / size) / 20 : 1;
    if (u !== this._u) {
      this._u = u;
      this._resized();
    }
  }

  /**
   * Chart axis: show the labels that fit in the measured width with at least
   * 8 px between them. The intermediate hours go first (06 and 18, then 12);
   * the label at the start of each day always stays.
   */
  private _onAxis(ax: Element, w: number): void {
    const labels = ax.children;
    let step = 1;
    for (let i = 0; i < 8 && step < 4; i += step)
      if ((labels[i] as HTMLElement).offsetWidth + (i + step < 8 ? 8 : 0) > (w * step) / 8) {
        step *= 2;
        i = -step;
      }
    const hide = step > 1 ? String(step / 2) : null;
    if (ax.getAttribute('data-h') !== hide)
      if (hide) ax.setAttribute('data-h', hide);
      else ax.removeAttribute('data-h');
  }

  private _onResize(w: number, h: number): void {
    if (!w) return;
    const cfg = this._config;
    const key = (): string =>
      this._layoutName + (this._w && this._w < 400) + (this._w >= 720) + (this._h < 420);
    const before = key();
    this._w = w;
    this._h = h;
    if (cfg && cfg.layout === 'auto')
      this._auto = pickLayout(w, h, this.layout === 'grid', this._auto);
    if (before !== key()) this._resized();
  }

  /**
   * Render after a size change. A card with a free height changes its own
   * size when it renders: doing that inside the observer callback is reported
   * as a "ResizeObserver loop", so it waits for the next frame.
   */
  private _resized(): void {
    if (this.layout === 'grid') this.requestUpdate();
    else
      onFrame(() => {
        this.requestUpdate();
        return false;
      });
  }

  private get _layoutName(): LayoutName {
    const l = this._config ? this._config.layout : 'auto';
    return l === 'auto' ? this._auto || 'medium_plus' : l;
  }

  private _onVisibility = (): void => {
    const visible = this.isConnected && this._inView && document.visibilityState !== 'hidden';
    if (visible && !this._stop) {
      this._stop = everyMinute(this._tick);
      this._tick(Date.now());
    } else if (!visible) this._sleep();
  };

  private _sleep(): void {
    if (this._stop) this._stop();
    this._stop = undefined;
  }

  private _onPerf = (): void => {
    this._setLite();
    this.requestUpdate();
  };

  private _setLite(): void {
    this._lite = liteMode(this._config ? this._config.performance_mode : 'auto', this._onPerf);
  }

  private _tick = (now: number): void => {
    const s = this._s;
    if (!s || !this._config) return;
    const today = s.days[0];
    this._refresh(!today || now >= today.end, now);
  };

  private get _tz(): string | undefined {
    return this._hass && this._hass.config && this._hass.config.time_zone;
  }

  /** Fill past slots the entity no longer exposes from recorder history. */
  private _fill = (days: Pair<Day | null>, entity: string): void => {
    const pts = this._hist && this._hist[entity];
    const today = days[0];
    if (!pts || !today) return;
    const st = this._hass!.states[entity];
    const factor = parseUnit(st && st.attributes.unit_of_measurement)[0];
    fillPast(
      today,
      pts.map((p): [number, number] => [p[0], p[1] * factor]),
      Date.now(),
    );
  };

  /** One history request per day: missing past prices and today's energy. */
  private _needHistory(s: Static, now: number): void {
    const hass = this._hass!;
    const cfg = this._config!;
    const today = s.days[0] || s.inj[0];
    if (!today || this._histDay === today.start || !hass.callWS) return;
    const gaps = [s.days[0], s.inj[0]].some(
      (d) => d && d.v.some((x, i) => isNaN(x) && d.start + i * d.res * 60000 < now),
    );
    const energy = [cfg.energy_entity, cfg.export_energy_entity].filter(Boolean) as string[];
    if (!gaps && !(energy.length && this._layoutName === 'full')) return;
    this._histDay = today.start;
    const ids = [cfg.entity, cfg.entity_injection, ...energy].filter(Boolean) as string[];
    loadHistory(hass, ids, today.start).then(
      (h) => {
        this._hist = h;
        if (this._hass) this._refresh(true);
        this._patch();
      },
      () => undefined,
    );
  }

  /** Recompute what is needed and update the DOM only if something changed. */
  private _refresh(series: boolean, now = Date.now()): void {
    const hass = this._hass;
    const cfg = this._config;
    if (!hass || !cfg) return;
    const prevS = this._s;
    const s =
      series || !prevS ? buildStatic(cfg, hass, now, prevS, this._fill, this._detail) : prevS;
    const prevM = this._m;
    const m = buildModel(s, cfg, now, this._tz, prevM, this._detail);
    if (
      prevS &&
      s !== prevS &&
      !prevS.days[1] &&
      s.days[1] &&
      prevS.days[0] &&
      s.days[0] &&
      prevS.days[0].start === s.days[0].start
    ) {
      this._arrived = true;
      this._s = s;
      this._m = m;
      this._announce(m);
    }
    this._s = s;
    this._m = m;
    this._needHistory(s, now);
    const light = !!hass.themes && hass.themes.darkMode === false;
    if (light !== this.hasAttribute('light')) this.toggleAttribute('light', light);
    if (m !== prevM || !this.hasUpdated) this.requestUpdate();
    else this._patch();
  }

  /** Tomorrow's prices just arrived: in-card notice for 10 s and the optional event. */
  private _announce(m: Model): void {
    const cfg = this._config!;
    const hass = this._hass!;
    const e = m.s.full[1];
    if (!e) return;
    const lang = langOf((hass.locale && hass.locale.language) || hass.language);
    const cheapest = num(
      lang,
      cfg.display_cents ? e.min.v * 100 : e.min.v,
      cfg.display_cents ? Math.max(0, cfg.decimals - 2) : cfg.decimals,
    );
    const unit = (cfg.display_cents ? 'c' : '') + m.currency;
    if (cfg.tomorrow_alert) {
      this._toast =
        t(lang, 'toast', {
          v: cheapest + ' ' + unit,
          t: range(e.min.start, e.min.end, this._tz, true).replace('h', ':00'),
        }) +
        ', ' +
        say(lang, { ...m.sub, k: m.sub.k.replace('tomorrow', 'toast') }, this._tz);
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => {
        this._toast = undefined;
        this.requestUpdate();
      }, 10000);
    }
    // Only the first visible card on the page fires the event.
    if (cfg.tomorrow_event && this._stop && announced !== m.days[1]!.start) {
      announced = m.days[1]!.start;
      const data = {
        cheapest_price: e.min.v,
        cheapest_start: new Date(e.min.start).toISOString(),
        average: e.avg,
      };
      if (hass.callApi)
        hass.callApi('POST', 'events/pricetide_tomorrow_available', data).catch(() => undefined);
      this.dispatchEvent(
        new CustomEvent('pricetide-tomorrow-available', {
          detail: data,
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  /** Pointer and keyboard on the chart: handled by the detail chunk. */
  private _onInspect = (ev: Event): void => {
    if ((ev.target as HTMLElement).id !== 'ch' || !this._config!.tooltip || !this._ctx) return;
    if (this._detail) this._detail.inspect(this._ctx, ev, this.shadowRoot!);
    else if (ev.type === 'pointerdown' || ev.type === 'keydown') this._need('detail');
  };

  private _onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement;
    const el = target.closest('[data-v],[data-act],[data-s]') as HTMLElement | null;
    if (!el) return;
    const d = el.dataset;
    if (d.v) {
      if (d.v === this._view) return;
      this._view = d.v;
      this._switched = true;
      try {
        localStorage.setItem(VIEW_KEY, d.v);
      } catch {
        // Storage can be blocked; the choice then lasts until reload.
      }
      this.requestUpdate();
    } else if (d.act === 'more') {
      this._more = !this._more;
      this.requestUpdate();
    } else if (d.act) {
      if (this._detail && this._ctx) this._detail.act(this._ctx, el, this);
    } else {
      const s = +d.s!;
      const e = +d.e!;
      this._sel = this._sel && this._sel[0] === s && this._sel[1] === e ? undefined : [s, e];
      this._patch();
    }
  };

  private _need(name: string): void {
    PriceTideCard.chunk(name).then(
      (mod) => {
        if (name === 'detail' && !this._detail) {
          this._detail = mod;
          this._s = this._m = undefined;
          this._refresh(true);
          this.requestUpdate();
        } else if (name === 'heatmap' && !this._heat) {
          this._heat = mod;
          this.requestUpdate();
        } else if (name === 'dial' && !this._dv) {
          this._dv = mod;
          this._switched = true;
          this.requestUpdate();
        }
      },
      () => undefined,
    );
  }

  private _render(): unknown {
    this.renders++;
    const cfg = this._config;
    const m = this._m;
    const hass = this._hass;
    if (!cfg || !m || !hass) return nothing;
    // Automatic layout before the size is known: nothing is drawn yet, so that no
    // provisional layout jumps, but the host must already be a block. An inline
    // host is reported with a width of 0 and the layout would never be chosen.
    if (cfg.layout === 'auto' && !this._auto && this._ro) return WAITING;
    if (!this._view) {
      let stored: string | null = null;
      try {
        stored = localStorage.getItem(VIEW_KEY);
      } catch {
        // Ignore blocked storage.
      }
      this._view = stored === 'bars' || stored === 'dial' ? stored : cfg.default_view;
    }
    const layout = this._layoutName;
    // The dial is its own chunk: asked for only when it is the view to show.
    if (
      this._view === 'dial' &&
      !this._dv &&
      layout !== 'chip' &&
      layout !== 'small' &&
      layout !== 'medium'
    )
      this._need('dial');
    // Appliances, solar and spending live in the detail chunk.
    if (
      !this._detail &&
      (layout === 'full' ||
        ((cfg.appliances.length || cfg.solar_forecast_today) &&
          layout !== 'chip' &&
          layout !== 'small' &&
          layout !== 'medium'))
    )
      this._need('detail');
    const c: Ctx = {
      m,
      cfg,
      hass,
      lang: langOf((hass.locale && hass.locale.language) || hass.language),
      tz: this._tz,
      layout,
      view: this._view,
      lite: this._lite,
      narrow: !!this._w && this._w < 400,
      wide: this._w >= 720,
      more: this._more,
      arrived: this._arrived,
      switched: this._switched,
      g: barsGeom(m.s, cfg, this._tz),
      detail: this._detail,
      dial: this._dv,
      low: layout === 'large' && !!this._h && this._h < 420,
      hist: this._hist,
      toast: this._toast,
      u: this._u,
      pick: (r) => {
        this._sel = r;
        this._patch(true);
      },
    };
    // Weekly heat map: its own chunk, fed by the statistics the detail chunk caches.
    if (layout === 'full' && cfg.heatmap && this._detail && m.days[0]) {
      if (!this._heat) this._need('heatmap');
      if (this._weekDay !== m.days[0].start) {
        this._weekDay = m.days[0].start;
        this._detail.hours(c).then(
          (rows) => {
            this._week = rows;
            this.requestUpdate();
          },
          () => undefined,
        );
      }
      if (this._heat && this._week) c.extra = this._heat.render(c, this._week);
    }
    this._ctx = c;
    const cls = `${layout} ${cfg.style}${this._lite ? ' lite' : ''}${c.narrow ? ' narrow' : ''}${c.wide ? ' wide' : ''}${c.low ? ' low' : ''}${this.layout === 'grid' ? '' : ' auto'}`;
    return html`<style>
        ${styles}${this._detail ? this._detail.css : ''}${this._dv ? this._dv.css : ''}
      </style>
      <ha-card
        class=${cls}
        @click=${this._onClick}
        @pointerdown=${this._onInspect}
        @pointermove=${this._onInspect}
        @pointerup=${this._onInspect}
        @pointercancel=${this._onInspect}
        @pointerleave=${this._onInspect}
        @keydown=${this._onInspect}
        @focusout=${this._onInspect}
        >${body(c)}</ha-card
      >`;
  }

  private _updated(): void {
    const root = this.shadowRoot!;
    const refs: Record<string, HTMLElement | SVGElement | null> = {};
    for (const id of ['hl', 'sl', 'tw', 'tp', 'ts', 'tb', 'now', 'sel', 'nd', 'dsel', 'ch', 'ax'])
      refs[id] = root.getElementById(id);
    // The dial is sized from its own box, read by the resize observer.
    const ch = this._view === 'dial' ? refs.ch : null;
    if (ch !== this._dial && this._ro) {
      if (this._dial) this._ro.unobserve(this._dial);
      if (ch) this._ro.observe(ch);
    }
    this._dial = ch;
    // The axis is measured again after every render: its texts may have changed.
    if (this._ro) {
      if (this._axis) this._ro.unobserve(this._axis);
      if (refs.ax) this._ro.observe(refs.ax);
    }
    this._axis = refs.ax;
    this._refs = refs;
    this._arrived = this._switched = false;
    this._patch();
  }

  /** Write the values that change without a structural render. */
  private _patch(selectionOnly?: boolean): void {
    const c = this._ctx;
    const m = this._m;
    if (!c || !m || !this.hasUpdated) return;
    const r = this._refs;
    const range = this._sel;
    const sel = r.sel;
    if (sel) {
      const x0 = range ? xOf(m.s, c.g, range[0]) : 0;
      sel.setAttribute('x', String(x0));
      sel.setAttribute('width', String(range ? Math.max(0, xOf(m.s, c.g, range[1]) - x0) : 0));
    }
    const dv = this._dv;
    if (r.dsel && dv) r.dsel.setAttribute('d', range ? dv.selArc(m, range[0], range[1]) : '');
    if (selectionOnly) return;
    c.hass = this._hass!;
    c.hist = this._hist;
    const text = (id: string, value: string): void => {
      const el = r[id];
      if (el && el.textContent !== value) el.textContent = value;
    };
    const st = c.hass.states[c.cfg.entity];
    const dead = !st || st.state === 'unavailable';
    const short = c.layout === 'medium_plus';
    text('hl', dead ? say(c.lang, { k: 'unavailable' }) : say(c.lang, m.head, c.tz, short));
    // Tomorrow's countdown shows once, in the extremes; the header says something else.
    const compact = short || c.layout === 'medium';
    text(
      'sl',
      m.days[1] ? say(c.lang, m.sub, c.tz, short) : m.low ? say(c.lang, m.low, c.tz, short) : '',
    );
    text(
      'tw',
      say(c.lang, m.sub.d ? { k: 'wait_in', d: m.sub.d } : { k: 'wait_now' }, c.tz, compact),
    );
    text('tp', t(c.lang, 'wait_at' + (compact ? '_s' : ''), { t: c.cfg.publish_time }));
    text('ts', say(c.lang, m.sub, c.tz, true));
    text('tb', say(c.lang, m.sub, c.tz, short));
    const now = r.now as HTMLElement | null;
    if (now) {
      const x = m.days[0] ? (xOf(m.s, c.g, m.now) / c.g.w) * 100 : -1;
      now.style.transform = `translateX(${x.toFixed(3)}%)`;
      now.style.opacity = x < 0 ? '0' : '';
    }
    const nd = r.nd as SVGElement | null;
    if (nd && dv) nd.style.transform = `rotate(${dv.needle(m).toFixed(2)}deg)`;
    if (c.detail) c.detail.patch(c, this.shadowRoot!);
  }
}

if (!customElements.get('pricetide-card')) customElements.define('pricetide-card', PriceTideCard);

const w = window as any;
w.customCards = w.customCards || [];
if (!w.customCards.some((c: any) => c.type === 'pricetide-card'))
  w.customCards.push({
    type: 'pricetide-card',
    name: 'PriceTide',
    description: 'Electricity price timeline and dial with the best times to run your appliances',
    preview: true,
    documentationURL: 'https://github.com/horizonteroot/pricetide-card',
    getEntitySuggestion: (hass: HomeAssistant, entityId: string) => {
      const config = PriceTideCard.suggest(hass, entityId);
      return config ? { config: { type: 'custom:pricetide-card', ...config } } : null;
    },
  });
