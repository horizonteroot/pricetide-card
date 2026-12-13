// Templates. They describe structure only: texts that change every minute
// are written by reference from the card (see PriceTideCard._patch).

import { html, nothing, type TemplateResult } from 'lit/html.js';
import type { CardConfig } from './types';
import type { Model } from './model';
import type { Extreme } from './compute';
import { NO_LEVEL } from './compute';
import { num, range, t } from './i18n';
import { type BarsGeom, barsSvg } from './views/bars';

export interface Ctx {
  m: Model;
  cfg: CardConfig;
  lang: string;
  tz?: string;
  layout: string;
  lite: boolean;
  narrow: boolean;
  /** True when the card just received tomorrow's prices. */
  arrived: boolean;
  g: BarsGeom;
}

/** Price in display units. */
export function price(c: Ctx, v: number): string {
  return c.cfg.display_cents
    ? num(c.lang, v * 100, Math.max(0, c.cfg.decimals - 2))
    : num(c.lang, v, c.cfg.decimals);
}

export const unitOf = (c: Ctx): string => (c.cfg.display_cents ? 'c' : '') + c.m.currency + '/kWh';

const T = (c: Ctx, k: string): string => t(c.lang, k);

export function bubble(c: Ctx): TemplateResult {
  const { m } = c;
  return html`<div class="bub ${m.level === NO_LEVEL ? '' : 'l' + m.level}">
    <b>${price(c, m.price)}</b
    ><span>${unitOf(c)}<i class="tr ${m.trend > 0 ? 'up' : m.trend < 0 ? 'dn' : 'eq'}"></i></span>
  </div>`;
}

function cell(c: Ctx, di: number, kind: 'min' | 'max', compact: boolean): TemplateResult {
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
    <i>${label}</i><b>${price(c, main.v)}</b
    ><span>${range(main.start, main.end, c.tz, compact)}${main.ties ? ' +' + main.ties : ''}</span>
    ${
      !compact && mode === 'both' && hour
        ? html`<u>${range(hour.start, hour.end, c.tz)} · ${price(c, hour.v)} ${T(c, 'avg')}</u>`
        : nothing
    }
  </button>`;
}

export function extremesGrid(c: Ctx, compact = false): TemplateResult | typeof nothing {
  const { m } = c;
  if (!c.cfg.extremes || !m.ext[0]) return nothing;
  return html`<div class="ex">
    ${cell(c, 0, 'min', compact)}${cell(c, 0, 'max', compact)}
    ${
      m.ext[1]
        ? html`${cell(c, 1, 'min', compact)}${cell(c, 1, 'max', compact)}`
        : html`<div class="wait" id="tw"></div>`
    }
  </div>`;
}

export function surplus(c: Ctx): TemplateResult | typeof nothing {
  const [a, b] = c.m.injMax;
  if (!a && !b) return nothing;
  const one = (e: Extreme | undefined, k: string): TemplateResult | typeof nothing =>
    e
      ? html` · ${T(c, k)} <b>${price(c, e.v)}</b> ${T(c, 'at')}
          ${range(e.start, e.end, c.tz, true)}`
      : nothing;
  return html`<div class="sur">${T(c, 'surplus_max')}${one(a, 'today')}${one(b, 'tomorrow')}</div>`;
}

export function axis(c: Ctx, compact: boolean): TemplateResult {
  const hours = compact ? ['00', '12'] : ['00', '06', '12', '18'];
  const day = (k: string): TemplateResult[] =>
    hours.map((h, i) => html`<span>${i ? h : T(c, k) + ' ' + h}</span>`);
  return html`<div class="ax">${day('today')}${day('tomorrow')}</div>`;
}

export function barsChart(c: Ctx, compact: boolean): TemplateResult {
  return html`<div class="cw">
    <div class="ch" id="ch">
      ${barsSvg(c.m, c.g, c.cfg.tariff_periods !== 'none')}<i class="now" id="now"></i>
    </div>
    ${axis(c, compact)}
  </div>`;
}

export function legend(c: Ctx): TemplateResult | typeof nothing {
  if (!c.cfg.legend) return nothing;
  return html`<div class="lg">
    <span class="l0">${T(c, 'legend_cheap')}</span><span class="l2">${T(c, 'legend_mid')}</span
    ><span class="l4">${T(c, 'legend_high')}</span>${
      c.m.inj[0] || c.m.inj[1] ? html`<span class="li">${T(c, 'legend_surplus')}</span>` : nothing
    }
  </div>`;
}

export function header(c: Ctx): TemplateResult {
  const { m } = c;
  return html`<div class="hd">
    ${bubble(c)}
    <div class="ph">
      <div class="hl">
        <span id="hl"></span>${
          m.level === NO_LEVEL
            ? nothing
            : html`<span class="pill l${m.level}">${T(c, 'level_' + m.level)}</span>`
        }
      </div>
      <div class="sl" id="sl"></div>
    </div>
  </div>`;
}

export function renderFull(c: Ctx): TemplateResult {
  return html`${header(c)}${extremesGrid(c)}${surplus(c)}
    <div class="ct">${c.cfg.title || T(c, 'chart_title')}</div>
    ${barsChart(c, false)}${legend(c)}`;
}
