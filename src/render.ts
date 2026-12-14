// Templates. They describe structure only: texts that change every minute
// are written by reference from the card (see PriceTideCard._patch).
// Whitespace between tags is not significant (the build strips it).

import { html, nothing, svg, type TemplateResult } from 'lit/html.js';
import type { CardConfig, HomeAssistant } from './types';
import type { Extras, Model } from './model';
import { type Extreme, levels, NO_LEVEL } from './compute';
import { slotAt } from './timeline';
import { t } from './i18n';
import { num, range } from './format';
import { type BarsGeom, barsSvg } from './views/bars';

/** Interface of the lazily loaded detail chunk. */
export interface Detail extends Extras {
  css: string;
  /** Appliances, avoid row and summary for the full layout. */
  body(c: Ctx): unknown;
  /** Write live values by reference. */
  patch(c: Ctx, root: ShadowRoot): void;
  /** Handle a click on an element with data-act. */
  act(c: Ctx, el: HTMLElement, host: HTMLElement): void;
  /** Pointer and keyboard inspection of the chart. */
  inspect(c: Ctx, ev: Event, root: ShadowRoot): void;
  /** Hourly price statistics of at least the last 8 days (cached). */
  hours(c: Ctx): Promise<{ t: number; p?: number }[]>;
}

/** Interface of the lazily loaded dial chunk. */
export interface Dial {
  css: string;
  svg(m: Model, price: string, level: string, mini: boolean, u: number): unknown;
  /** Arc path for a highlighted time range (both rings). */
  selArc(m: Model, start: number, end: number): string;
  /** Needle rotation in degrees for the current time. */
  needle(m: Model): number;
}

export interface Ctx {
  m: Model;
  cfg: CardConfig;
  hass: HomeAssistant;
  lang: string;
  tz?: string;
  layout: string;
  view: string;
  lite: boolean;
  narrow: boolean;
  wide: boolean;
  /** Collapsed sections opened by the user. */
  more: boolean;
  /** True when the card just received tomorrow's prices. */
  arrived: boolean;
  /** True right after the user switched view. */
  switched: boolean;
  g: BarsGeom;
  detail?: Detail;
  /** Dial chunk, once loaded. Until then the dial view is an empty box of its size. */
  dial?: Dial;
  /** Large layout without room for the legend and with tighter extremes. */
  low: boolean;
  /** Highlight a time range on the chart (none clears it). */
  pick?: (range?: [number, number]) => void;
  /** History loaded by the card: entity id -> [timestamp, value]. */
  hist?: Record<string, [number, number][]>;
  /** Extra chunk templates (heat map). */
  extra?: unknown;
  /** Text announcing tomorrow's prices, while it is on screen. */
  toast?: string;
  /** Dial scale: SVG units per pixel. */
  u: number;
}

/** Price in display units. */
export function price(c: Ctx, v: number): string {
  return c.cfg.display_cents
    ? num(c.lang, v * 100, Math.max(0, c.cfg.decimals - 2))
    : num(c.lang, v, c.cfg.decimals);
}

export const unitOf = (c: Ctx): string => (c.cfg.display_cents ? 'c' : '') + c.m.currency + '/kWh';

const T = (c: Ctx, k: string): string => t(c.lang, k);
const lv = (l: number): string => (l === NO_LEVEL ? '' : 'l' + l);

function bubble(c: Ctx): TemplateResult {
  const { m } = c;
  return html`<div class="bub ${lv(m.level)}">
    <b>${price(c, m.price)}</b>
    <span>${unitOf(c)}<i class="tr ${m.trend > 0 ? 'up' : m.trend < 0 ? 'dn' : 'eq'}"></i></span>
  </div>`;
}

/** `compact` shortens the title, `brief` the time (and leaves the hourly mean out). */
function cell(
  c: Ctx,
  di: number,
  kind: 'min' | 'max',
  compact: boolean,
  brief: boolean,
): TemplateResult {
  const e = c.m.ext[di]!;
  const mode = c.cfg.extremes_resolution;
  const slot: Extreme = e[kind];
  const hour: Extreme | undefined = kind === 'min' ? e.hmin : e.hmax;
  const main = mode === 'hour' && hour ? hour : slot;
  const label = T(c, di ? (compact ? 'tomorrow_short' : 'tomorrow') : 'today') + ' ' + T(c, kind);
  return html`<button
    class="x ${kind === 'min' ? 'lo' : 'hi'} ${di && c.arrived ? 'in' : ''}"
    data-s=${main.start}
    data-e=${main.end}
  >
    <i>${label}</i><b>${price(c, main.v)}</b>
    <span>${range(main.start, main.end, c.tz, brief)}${main.ties ? ' +' + main.ties : ''}</span>
    ${
      !brief && mode === 'both' && hour
        ? html`<u>${range(hour.start, hour.end, c.tz)} · ${price(c, hour.v)} ${T(c, 'avg')}</u>`
        : nothing
    }
  </button>`;
}

/** Placeholder with the size of a real cell while tomorrow is not published. */
function waitCell(
  c: Ctx,
  kind: string,
  id: string,
  compact: boolean,
  brief: boolean,
): TemplateResult {
  const e = c.m.ext[0]!;
  return html`<div class="x wt">
    <i>${T(c, compact ? 'tomorrow_short' : 'tomorrow')} ${T(c, kind)}</i><b>–</b
    ><span id=${id}></span>
    ${!brief && c.cfg.extremes_resolution === 'both' && e.hmin ? html`<u>&nbsp;</u>` : nothing}
  </div>`;
}

function extremesGrid(c: Ctx, compact = false, brief = compact): TemplateResult | typeof nothing {
  const { m } = c;
  if (!c.cfg.extremes || !m.ext[0]) return nothing;
  return html`<div class="ex">
    ${cell(c, 0, 'min', compact, brief)}${cell(c, 0, 'max', compact, brief)}
    ${
      m.ext[1]
        ? html`${cell(c, 1, 'min', compact, brief)}${cell(c, 1, 'max', compact, brief)}`
        : html`${waitCell(c, 'min', 'tw', compact, brief)}${waitCell(c, 'max', 'tp', compact, brief)}`
    }
  </div>`;
}

function surplus(c: Ctx): TemplateResult | typeof nothing {
  const [a, b] = c.m.injMax;
  if (!c.cfg.extremes || (!a && !b)) return nothing;
  const one = (e: Extreme | undefined, k: string): TemplateResult | typeof nothing =>
    e
      ? html` · ${T(c, k)} <b>${price(c, e.v)}</b> ${T(c, 'at')}
          ${range(e.start, e.end, c.tz, true)}`
      : nothing;
  return html`<div class="sur">${T(c, 'surplus_max')}${one(a, 'today')}${one(b, 'tomorrow')}</div>`;
}

/** One line for the smallest layouts: tomorrow's minimum or the countdown. */
function tomorrowLine(c: Ctx): TemplateResult {
  const e = c.m.ext[1];
  return e
    ? html`<div class="sl">
        ${T(c, 'tomorrow_short')} ${T(c, 'min')} ${price(c, e.min.v)} ·
        ${range(e.min.start, e.min.end, c.tz, true)}
      </div>`
    : html`<div class="sl" id="ts"></div>`;
}

/** Every label is rendered at its place; the card hides the ones that do not fit. */
function axis(c: Ctx): TemplateResult {
  const day = (k: string, d: number): TemplateResult[] =>
    ['00', '06', '12', '18'].map(
      (h, i) =>
        html`<span class="h${i}" style="left:${d + i * 12.5}%">${i ? h : T(c, k) + ' ' + h}</span>`,
    );
  return html`<div class="ax" id="ax">${day('today', 0)}${day('tomorrow', 50)}</div>`;
}

const ICONS = svg`<svg class="defs" aria-hidden="true">
  <symbol id="ibars" viewBox="0 0 16 16"><path d="M2 14V8h3v6zm4.5 0V3h3v11zm4.5 0V6h3v8z"/></symbol>
  <symbol id="idial" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M8 1.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13zm0 2a4.5 4.5 0 110 9 4.5 4.5 0 010-9zM7.3 5v3.4l2.5 1.5.7-1.2-1.8-1.1V5z"/></symbol>
</svg>`;

function selector(c: Ctx, iconsOnly: boolean): TemplateResult {
  return html`${ICONS}
    <div class="seg" role="group" aria-label=${T(c, 'view')}>
      ${['bars', 'dial'].map(
        (v) =>
          html`<button
            data-v=${v}
            aria-pressed=${c.view === v ? 'true' : 'false'}
            aria-label=${T(c, v)}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true"><use href="#i${v}" /></svg>
            ${iconsOnly ? nothing : html`<span>${T(c, v)}</span>`}
          </button>`,
      )}
    </div>`;
}

function chart(c: Ctx, compact: boolean): TemplateResult {
  const { m } = c;
  const fade = c.switched && !c.lite ? 'fade' : '';
  const label = T(c, 'chart_title');
  if (c.view === 'dial')
    return html`<div class="cw dw ${fade}">
      <div class="ch" id="ch" tabindex="0" role="img" aria-label=${label}>
        ${c.dial ? c.dial.svg(m, price(c, m.price), m.level === NO_LEVEL ? '' : T(c, 'level_' + m.level), compact, c.u) : nothing}
      </div>
      ${
        compact && c.dial
          ? html`<div class="dk">
              <span class="k0">${T(c, 'dial_inner')}</span
              ><span class="k1">${T(c, 'dial_outer')}</span>
              <span class="l0">${T(c, 'legend_cheap')}</span
              ><span class="l4">${T(c, 'legend_high')}</span>
            </div>`
          : nothing
      }
    </div>`;
  return html`<div class="cw ${fade}">
    <div class="ch" id="ch" tabindex="0" role="img" aria-label=${label}>
      ${barsSvg(m, c.g, c.cfg.tariff_periods !== 'none')}<i class="now" id="now"></i>
      ${m.days[1] ? nothing : html`<span class="tm" id="tb" style="left:${((c.g.u0 / c.g.w) * 100).toFixed(2)}%"></span>`}
    </div>
    ${axis(c)}
  </div>`;
}

function legend(c: Ctx): TemplateResult | typeof nothing {
  if (!c.cfg.legend) return nothing;
  const { m } = c;
  return html`<div class="lg">
    <span class="l0">${T(c, 'legend_cheap')}</span><span class="l2">${T(c, 'legend_mid')}</span>
    <span class="l4">${T(c, 'legend_high')}</span>
    ${m.inj[0] || m.inj[1] ? html`<span class="li">${T(c, 'legend_surplus')}</span>` : nothing}
    ${m.sol[0] || m.sol[1] ? html`<span class="ls">${T(c, 'legend_sun')}</span>` : nothing}
  </div>`;
}

function phrase(c: Ctx, pill: boolean): TemplateResult {
  const { m } = c;
  return html`<div class="ph">
    <div class="hl">
      <span id="hl"></span>
      ${pill && m.level !== NO_LEVEL ? html`<span class="pill l${m.level}">${T(c, 'level_' + m.level)}</span>` : nothing}
      ${
        m.anomaly && c.cfg.anomalies
          ? html`<span class="pill ${m.anomaly > 0 ? 'l4' : 'l0'}"
              >${T(c, m.anomaly > 0 ? 'spike' : 'dip')}</span
            >`
          : nothing
      }
    </div>
    <div class="sl" id="sl"></div>
  </div>`;
}

const title = (c: Ctx, iconsOnly = false): TemplateResult =>
  html`<div class="ct">
    <span>${c.cfg.title || T(c, 'chart_title')}</span>${selector(c, iconsOnly)}
  </div>`;

/** Compact list of the best windows (large layout, on tap). */
function quickWindows(c: Ctx): TemplateResult {
  return html`<div class="qw">
    ${c.cfg.appliances.slice(0, 3).map((a, i) => {
      const w = c.m.wins[i];
      return html`<div>
        <span>${a.name}</span>
        <b>${w ? range(w.start, w.end, c.tz) : '–'}</b>
        <span>${w ? price(c, w.avg) : ''}</span>
      </div>`;
    })}
  </div>`;
}

function small(c: Ctx): TemplateResult {
  const { m, cfg } = c;
  if (cfg.kind === 'injection') {
    const day = m.inj[0];
    const i = day ? slotAt(day, m.now) : -1;
    const l = day && i >= 0 ? levels(day)[i] : NO_LEVEL;
    // A high surplus price is good news: invert the colours.
    const level = l === NO_LEVEL ? l : 4 - l;
    const e = m.injMax[0];
    return html`<div class="sh ${lv(level)}">
        <i class="dot"></i><span>${T(c, 'surplus')}</span>
        ${level === NO_LEVEL ? nothing : html`<span class="pill">${T(c, 'surplus_' + (level < 2 ? 'high' : level > 2 ? 'low' : 'mid'))}</span>`}
      </div>
      <div class="sv ${lv(level)}"><b>${price(c, m.injPrice)}</b><span>${unitOf(c)}</span></div>
      <div class="sl">
        ${e ? html`${T(c, 'today')} ${T(c, 'max')} ${price(c, e.v)} · ${range(e.start, e.end, c.tz, true)}` : nothing}
      </div>`;
  }
  return html`<div class="sh ${lv(m.level)}">
      <i class="dot"></i><span>${T(c, 'now_label')}</span>
      ${m.level === NO_LEVEL ? nothing : html`<span class="pill">${T(c, 'level_' + m.level)}</span>`}
    </div>
    <div class="sv ${lv(m.level)}"><b>${price(c, m.price)}</b><span>${unitOf(c)}</span></div>
    ${tomorrowLine(c)}`;
}

/** In the fixed-height large layout the legend gives way to the notice and to the dial. */
const roomy = (c: Ctx): boolean => !c.toast && c.view !== 'dial' && !c.low;

const toast = (c: Ctx): unknown =>
  c.toast ? html`<div class="toast ${c.lite ? '' : 'in'}" role="status">${c.toast}</div>` : nothing;

/** Body of the card for the active layout. */
export function body(c: Ctx): unknown {
  const { m } = c;
  switch (c.layout) {
    case 'chip':
      return html`<i class="dot ${lv(m.level)}"></i>
        <div><b>${price(c, m.price)} ${unitOf(c)}</b>${tomorrowLine(c)}</div>`;
    case 'small':
      return small(c);
    case 'medium':
      return html`${bubble(c)}${extremesGrid(c, true)}`;
    case 'medium_plus':
      return html`<div class="hd">${bubble(c)}${phrase(c, false)}${selector(c, true)}</div>
        ${c.toast ? toast(c) : extremesGrid(c, true)}${chart(c, true)}`;
    case 'large':
      return html`<button class="hd" data-act="more" aria-expanded=${c.more ? 'true' : 'false'}>
          ${bubble(c)}${phrase(c, true)}
        </button>
        ${toast(c)}${extremesGrid(c, false, c.narrow)}${title(c)}${chart(c, false)}
        ${c.more && c.cfg.appliances.length ? quickWindows(c) : roomy(c) ? legend(c) : nothing}`;
    default:
      return html`<div class="hd">${bubble(c)}${phrase(c, true)}</div>
        ${toast(c)} ${extremesGrid(c)}${surplus(c)}
        <div class="main">
          <div class="col">
            ${title(c)}${chart(c, false)}${legend(c)}${c.wide ? c.extra : nothing}
          </div>
          ${c.detail ? c.detail.body(c) : nothing}
        </div>
        ${c.wide ? nothing : c.extra}`;
  }
}
