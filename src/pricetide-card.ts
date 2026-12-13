import { html, render, type TemplateResult } from 'lit/html.js';
import type { CardConfig, Day, HomeAssistant } from './types';
import { GRID, type GridOptions, normalize } from './config';
import { buildModel, buildStatic, type History, type Model, type Pair, type Static } from './model';
import { fillPast } from './timeline';
import { parseUnit } from './adapters';
import { loadHistory } from './history';
import { langOf, say } from './i18n';
import { everyMinute } from './ticker';
import { liteMode, unwatch } from './perf';
import { barsGeom, xOf } from './views/bars';
import { type Ctx, renderFull } from './render';
import { styles } from './styles';

export const VERSION = '0.1.0';

/**
 * The card is a plain custom element that renders with lit-html. It has no
 * reactive properties on purpose: every update is requested explicitly so a
 * hass object that does not touch the configured entities costs nothing.
 */
export class PriceTideCard extends HTMLElement {
  private _pending = false;
  private _done: Promise<void> = Promise.resolve();
  hasUpdated = false;

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  /** Batch renders in a microtask. */
  requestUpdate(): void {
    if (this._pending) return;
    this._pending = true;
    this._done = Promise.resolve().then(() => {
      this._pending = false;
      if (!this.isConnected) return;
      render(this.render(), this.shadowRoot!);
      this.hasUpdated = true;
      this.updated();
    });
  }

  get updateComplete(): Promise<void> {
    return this._done;
  }

  private _config?: CardConfig;
  private _hass?: HomeAssistant;
  private _s?: Static;
  private _m?: Model;
  private _ids: string[] = [];
  private _hist?: History;
  private _histDay = 0;
  private _stop?: () => void;
  private _io?: IntersectionObserver;
  private _lite = false;
  private _arrived = false;
  /** Highlighted time range [start, end]. */
  private _sel?: [number, number];
  private _refs: Record<string, HTMLElement | SVGElement | null> = {};
  /** Number of renders, used by tests and the benchmark. */
  renders = 0;

  static getStubConfig(hass?: HomeAssistant): Partial<CardConfig> {
    const ids = Object.keys((hass && hass.states) || {});
    const hit = ids.find((id) => hass!.states[id].attributes.price_00h !== undefined);
    return { entity: hit || 'sensor.pvpc' };
  }

  setConfig(raw: Partial<CardConfig>): void {
    const c = normalize(raw);
    this._config = c;
    this._ids = [c.entity, c.entity_injection].filter(Boolean) as string[];
    this._s = this._m = undefined;
    this._histDay = 0;
    this._setLite();
    if (this._hass) this._refresh(true);
  }

  set hass(hass: HomeAssistant) {
    const old = this._hass;
    this._hass = hass;
    if (!this._config) return;
    // Only the configured entities matter, compared by state object reference.
    let changed = !old || old.locale !== hass.locale || old.themes !== hass.themes;
    if (!changed)
      for (const id of this._ids) if (old!.states[id] !== hass.states[id]) changed = true;
    if (changed) {
      if (old && (old.locale !== hass.locale || old.themes !== hass.themes)) this.requestUpdate();
      this._refresh(true);
    }
  }

  get hass(): HomeAssistant {
    return this._hass!;
  }

  getCardSize(): number {
    return this._config && this._config.layout !== 'auto' ? GRID[this._config.layout].rows : 4;
  }

  getGridOptions(): GridOptions {
    const l = this._config ? this._config.layout : 'auto';
    return GRID[l === 'auto' ? 'medium_plus' : l];
  }

  connectedCallback(): void {
    this.requestUpdate();
    document.addEventListener('visibilitychange', this._onVisibility);
    if (typeof IntersectionObserver === 'function') {
      this._io = new IntersectionObserver((entries) => {
        this._inView = entries[entries.length - 1].isIntersecting;
        this._onVisibility();
      });
      this._io.observe(this);
    }
    this._onVisibility();
  }

  disconnectedCallback(): void {
    document.removeEventListener('visibilitychange', this._onVisibility);
    if (this._io) this._io.disconnect();
    this._io = undefined;
    this._sleep();
    unwatch(this._onPerf);
  }

  private _inView = true;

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

  private _needHistory(s: Static, now: number): void {
    const hass = this._hass!;
    const today = s.days[0] || s.inj[0];
    if (!today || this._histDay === today.start || !hass.callWS) return;
    const missing = [s.days[0], s.inj[0]].some(
      (d) => d && d.v.some((x, i) => isNaN(x) && d.start + i * d.res * 60000 < now),
    );
    if (!missing) return;
    this._histDay = today.start;
    loadHistory(hass, this._ids, today.start).then(
      (h) => {
        this._hist = h;
        if (this._hass) this._refresh(true);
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
    const s = series || !prevS ? buildStatic(cfg, hass, now, prevS, this._fill) : prevS;
    if (s !== prevS) this._needHistory(s, now);
    const prevM = this._m;
    const m = buildModel(s, cfg, now, this._tz, prevM);
    if (
      prevS &&
      s !== prevS &&
      !prevS.days[1] &&
      s.days[1] &&
      prevS.days[0] &&
      s.days[0] &&
      prevS.days[0].start === s.days[0].start
    )
      this._arrived = true;
    this._s = s;
    this._m = m;
    const light = !(hass.themes && hass.themes.darkMode !== false);
    if (light !== this.hasAttribute('light')) this.toggleAttribute('light', light);
    if (m !== prevM || !this.hasUpdated) this.requestUpdate();
    else this._patch();
  }

  private _onClick = (ev: Event): void => {
    const el = (ev.target as HTMLElement).closest('[data-s]') as HTMLElement | null;
    if (!el) return;
    const s = +el.dataset.s!;
    const e = +el.dataset.e!;
    this._sel = this._sel && this._sel[0] === s && this._sel[1] === e ? undefined : [s, e];
    this._patch();
  };

  protected render(): TemplateResult {
    this.renders++;
    const cfg = this._config;
    const m = this._m;
    if (!cfg || !m || !this._hass) return html``;
    const c: Ctx = {
      m,
      cfg,
      lang: langOf((this._hass.locale && this._hass.locale.language) || this._hass.language),
      tz: this._tz,
      layout: 'full',
      lite: this._lite,
      narrow: false,
      arrived: this._arrived,
      g: barsGeom(m.s, cfg, this._tz),
    };
    this._ctx = c;
    return html`<style>
        ${styles}</style
      ><ha-card class="full auto ${cfg.style} ${this._lite ? 'lite' : ''}" @click=${this._onClick}
        >${renderFull(c)}</ha-card
      >`;
  }

  private _ctx?: Ctx;

  protected updated(): void {
    const root = this.shadowRoot!;
    const refs: Record<string, HTMLElement | SVGElement | null> = {};
    for (const id of ['hl', 'sl', 'tw', 'now', 'sel']) refs[id] = root.getElementById(id);
    this._refs = refs;
    this._arrived = false;
    this._patch();
  }

  /** Write the values that change without a structural render. */
  private _patch(): void {
    const c = this._ctx;
    const m = this._m;
    if (!c || !m) return;
    const r = this._refs;
    const text = (id: string, value: string): void => {
      const el = r[id];
      if (el && el.textContent !== value) el.textContent = value;
    };
    const st = this._hass!.states[c.cfg.entity];
    const dead = !st || st.state === 'unavailable';
    text('hl', dead ? say(c.lang, { k: 'unavailable' }) : say(c.lang, m.head, c.tz));
    text('sl', say(c.lang, m.sub, c.tz));
    text('tw', say(c.lang, m.sub, c.tz));
    const now = r.now as HTMLElement | null;
    if (now) {
      const x = m.days[0] ? (xOf(m.s, c.g, m.now) / c.g.w) * 100 : -1;
      now.style.transform = `translateX(${x.toFixed(3)}%)`;
      now.style.opacity = x < 0 ? '0' : '';
    }
    const sel = r.sel;
    if (sel) {
      const range = this._sel;
      const x0 = range ? xOf(m.s, c.g, range[0]) : 0;
      sel.setAttribute('x', String(x0));
      sel.setAttribute('width', String(range ? Math.max(0, xOf(m.s, c.g, range[1]) - x0) : 0));
    }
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
  });
