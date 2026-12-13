// 48-hour bar strip. One path per colour level and day; the geometry is
// rebuilt only when the price series changes.

import { svg, type TemplateResult } from 'lit/html.js';
import type { CardConfig, Day } from '../types';
import type { Model, Static } from '../model';
import { NO_LEVEL } from '../compute';
import { period } from '../tariff';
import { HOUR, MIN } from '../time';

const Q = 15 * MIN;
export const BAR_H = 100;

export interface BarsGeom {
  /** Total width in quarter-hour units. */
  w: number;
  /** Width of today. */
  u0: number;
  bars: string[][];
  band: string[];
  inj: string;
  anom: string;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;
const units = (d: Day | null): number => (d ? (d.end - d.start) / Q : 96);

const cache = new WeakMap<Static, BarsGeom>();

export function barsGeom(s: Static, cfg: CardConfig, tz?: string): BarsGeom {
  let g = cache.get(s);
  if (g) return g;
  const u0 = units(s.days[0]);
  const w = u0 + units(s.days[1]);
  const span = s.hi - s.lo || 1;
  const y = (v: number): number => r2(BAR_H - 4 - ((BAR_H - 4) * (v - s.lo)) / span);
  const bars: string[][] = [];
  let inj = '';
  let anom = '';
  s.days.forEach((d, di) => {
    const paths = ['', '', '', '', ''];
    bars.push(paths);
    const x0 = di ? u0 : 0;
    if (d) {
      const lv = s.lv[di]!;
      const an = s.anom[di];
      const sw = d.res / 15;
      const bw = r2(sw * 0.8);
      for (let i = 0; i < d.v.length; i++) {
        if (lv[i] === NO_LEVEL) continue;
        const x = r2(x0 + i * sw + sw * 0.1);
        const top = y(d.v[i]);
        const h = r2(BAR_H - top);
        paths[lv[i]] += `M${x} ${BAR_H}v${-h}h${bw}v${h}z`;
        if (an && an[i])
          anom += `M${r2(x + bw / 2 - 0.6)} ${r2(Math.max(0, top - 3))}h1.2v1.6h-1.2z`;
      }
    }
    const id = s.inj[di];
    if (id) {
      const sw = id.res / 15;
      let open = false;
      for (let i = 0; i < id.v.length; i++) {
        if (isNaN(id.v[i])) {
          open = false;
          continue;
        }
        const x = r2(x0 + i * sw);
        inj += (open ? 'V' + y(id.v[i]) : `M${x} ${y(id.v[i])}`) + 'H' + r2(x + sw);
        open = true;
      }
    }
  });
  const band = ['', '', ''];
  if (cfg.tariff_periods !== 'none') {
    const opt = {
      weekends: cfg.weekends_valley,
      holidays: cfg.holidays_valley,
      extra: cfg.holidays,
    };
    let x = 0;
    for (const d of s.days) {
      if (!d) {
        x += 96;
        continue;
      }
      for (let ts = d.start; ts < d.end; ts += HOUR, x += 4)
        band[period(ts, tz, opt)] += `M${x} ${BAR_H + 3}h4v6h-4z`;
    }
  }
  g = { w, u0, bars, band, inj, anom };
  cache.set(s, g);
  return g;
}

/** Horizontal position of a timestamp in quarter-hour units. */
export function xOf(s: Static, g: BarsGeom, ts: number): number {
  const [a, b] = s.days;
  if (b && ts >= b.start) return g.u0 + (ts - b.start) / Q;
  if (a) return (ts - a.start) / Q;
  return 0;
}

/** Full-height shading for a list of time ranges. */
function shade(m: Model, g: BarsGeom, ranges: [number, number][]): string {
  let d = '';
  for (const [a, b] of ranges) {
    const x = r2(xOf(m.s, g, a));
    d += `M${x} 0h${r2(xOf(m.s, g, b) - x)}v${BAR_H}H${x}z`;
  }
  return d;
}

/** Time ranges where solar covers the base load. */
export function sunRanges(m: Model): [number, number][] {
  const out: [number, number][] = [];
  m.days.forEach((d, di) => {
    const sol = m.sol[di];
    if (!d || !sol) return;
    const step = d.res * MIN;
    sol.sun.forEach((on, i) => {
      if (!on) return;
      const s = d.start + i * step;
      const last = out[out.length - 1];
      if (last && last[1] === s) last[1] = s + step;
      else out.push([s, s + step]);
    });
  });
  return out;
}

export function barsSvg(m: Model, g: BarsGeom, banded: boolean): TemplateResult {
  const sun = shade(m, g, sunRanges(m));
  const win = m.wins[0] ? shade(m, g, m.wins[0].parts) : '';
  const past = m.days[0] && m.idx > 0 ? (m.idx * m.days[0].res) / 15 : 0;
  const day = (di: number): TemplateResult[] =>
    g.bars[di].map((d, l) => (d ? svg`<path class="b${l}" d=${d}/>` : svg``));
  return svg`<svg viewBox="0 0 ${g.w} ${BAR_H + (banded ? 10 : 0)}" preserveAspectRatio="none" aria-hidden="true">
    ${sun ? svg`<path class="sun" d=${sun}/>` : svg``}${win ? svg`<path class="win" d=${win}/>` : svg``}
    ${
      past
        ? svg`<clipPath id="pc"><rect width=${past} height=${BAR_H}/></clipPath>
          <clipPath id="fc"><rect x=${past} width=${g.w} height=${BAR_H}/></clipPath>`
        : svg``
    }
    <g id="bg">
      <g clip-path=${past ? 'url(#fc)' : 'none'}><g id="d0">${day(0)}</g></g>
      ${past ? svg`<use href="#d0" class="pg" clip-path="url(#pc)"/>` : svg``}
      <g opacity=".8">${day(1)}</g>
    </g>
    ${g.inj ? svg`<path class="inj" d=${g.inj}/>` : svg``}
    ${g.anom ? svg`<path class="an" d=${g.anom}/>` : svg``}
    <path class="sep" d="M${g.u0} 0V${BAR_H}"/>
    ${banded ? g.band.map((d, i) => (d ? svg`<path class="p${i}" d=${d}/>` : svg``)) : svg``}
    <rect id="sel" class="sel" height=${BAR_H}/>
  </svg>`;
}
