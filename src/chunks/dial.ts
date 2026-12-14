// Lazy chunk: 24-hour dial, today on the inner ring and tomorrow on the outer
// one. One stroked path per colour level and ring. Loaded when the dial is
// the view to show (default_view or the choice remembered on the device) or
// when "Dial" is pressed.

import type { Day } from '../types';
import type { Model, Static } from '../model';
import type { Dial } from '../render';
import { NO_LEVEL } from '../compute';
import { MIN } from '../time';
import { css } from './dial-styles';

interface Api {
  svg: (strings: TemplateStringsArray, ...values: unknown[]) => unknown;
}

const C = 110;
/** Ring radius: inner (today) and outer (tomorrow). */
export const RING = [62, 86];
const TAU = Math.PI * 2;
const r1 = (n: number): number => Math.round(n * 10) / 10;

const pt = (frac: number, r: number): string =>
  r1(C + r * Math.sin(frac * TAU)) + ' ' + r1(C - r * Math.cos(frac * TAU));

/** Arc from fraction `a` to `b` of the day (0 = midnight at the top, clockwise). */
export function arc(a: number, b: number, r: number): string {
  if (b - a >= 0.9999) b = a + 0.9999;
  return `M${pt(a, r)}A${r} ${r} 0 ${b - a > 0.5 ? 1 : 0} 1 ${pt(b, r)}`;
}

/** Fraction of its day for a timestamp. */
export const frac = (day: Day, ts: number): number => (ts - day.start) / (day.end - day.start);

const cache = new WeakMap<Static, string[][]>();

function rings(s: Static): string[][] {
  let g = cache.get(s);
  if (g) return g;
  g = s.days.map((d, di) => {
    const paths = ['', '', '', '', ''];
    if (!d) return paths;
    const lv = s.lv[di]!;
    const n = d.v.length;
    const pad = Math.min(0.0012, 0.12 / n);
    for (let i = 0; i < n; i++)
      if (lv[i] !== NO_LEVEL) paths[lv[i]] += arc(i / n + pad, (i + 1) / n - pad, RING[di]);
    return paths;
  });
  cache.set(s, g);
  return g;
}

/** Arcs for runs of set flags (solar slots), at radius `r`. */
function runs(mask: Uint8Array | undefined | null, r: number): string {
  let d = '';
  if (!mask) return d;
  const n = mask.length;
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue;
    let j = i;
    while (j < n && mask[j]) j++;
    d += arc(i / n, j / n, r);
    i = j;
  }
  return d;
}

/** Half width of the free space inside the inner ring at a distance `y` from the centre. */
const chord = (y: number): number => Math.sqrt(Math.max(0, 43 * 43 - y * y));

/**
 * `u` is the scale of the dial in SVG units per pixel. The centre texts and
 * the hour labels are sized so they never render below 22, 12 and 11 px; a
 * label that does not fit at that size is left out instead of shrunk.
 */
function dialSvg(
  svg: Api['svg'],
  m: Model,
  price: string,
  level: string,
  mini: boolean,
  u = 1,
): unknown {
  const g = rings(m.s);
  const dots: unknown[] = [];
  m.days.forEach((d, di) => {
    const e = m.s.full[di];
    if (!d || !e) return;
    for (const [x, cls] of [
      [e.min, 'dlo'],
      [e.max, 'dhi'],
    ] as const) {
      const [cx, cy] = pt((x.i + 0.5) / d.v.length, RING[di]).split(' ');
      dots.push(svg`<circle class=${cls} cx=${cx} cy=${cy} r="3.2"/>`);
    }
  });
  const win = m.wins[0];
  let winArc = '';
  if (win)
    m.days.forEach((d, di) => {
      if (!d) return;
      for (const [a, b] of win.parts) {
        const s = Math.max(a, d.start);
        const e = Math.min(b, d.end);
        if (e > s) winArc += arc(frac(d, s), frac(d, e), di ? 97 : 45);
      }
    });
  const sun = runs(m.sol[0] && m.sol[0].sun, 49.5);
  const ring = (di: number): unknown[] =>
    g[di].map((d, l) => (d ? svg`<path class="r${di} s${l}" d=${d}/>` : svg``));
  // Font sizes in SVG units.
  const fp = mini ? 30 : r1(Math.max(22, Math.min(22 * u, 150 / price.length)));
  let fl = mini || !level ? 0 : r1(Math.max(10, 12 * u));
  const stack = (): number => 0.72 * fp + (fl ? 1.12 * fl : 0);
  if (fl && level.length * 0.5 * fl > 2 * chord(stack() / 2)) fl = 0;
  const top = C - stack() / 2;
  const fh = mini ? 0 : r1(Math.max(10, 11 * u));
  const text = (cls: string, x: number, y: number, size: number, value: string): unknown =>
    svg`<text class=${cls} x=${x} y=${r1(y)} style="font-size:${size}px">${value}</text>`;
  return svg`<svg class="dial ${mini ? 'mini' : ''}" viewBox="-6 -6 232 232" aria-hidden="true">
    ${
      m.days[1]
        ? svg``
        : svg`<circle class="r1 ghost" cx="110" cy="110" r=${RING[1]}/>${
            mini || u > 1.05
              ? svg``
              : svg`<path id="gp" fill="none" d=${arc(0.02, 0.48, 82.5)}/><text class="dt"><textPath id="tb" href="#gp" startOffset="50%"></textPath></text>`
          }`
    }
    ${ring(0)}<g opacity=".8">${ring(1)}</g>
    ${sun ? svg`<path class="dsun" d=${sun}/>` : svg``}
    ${winArc ? svg`<path class="dwin" d=${winArc}/>` : svg``}
    ${dots}
    <path id="dsel" class="dsel"/>
    <line id="nd" class="nd" x1="110" y1="60" x2="110" y2="12"/>
    ${text('dp', C, top + 0.72 * fp, fp, price)}
    ${fl ? text('dl', C, top + stack(), fl, level) : svg``}
    ${
      // The labels sit in the 23-unit margin around the outer ring.
      fh && fh <= 17
        ? [
            ['00', C, 5.5],
            ['06', 214.5, C],
            ['12', C, 214.5],
            ['18', 5.5, C],
          ].map(([h, x, y]) => text('dh', x as number, (y as number) + 0.36 * fh, fh, h as string))
        : svg``
    }
  </svg>`;
}

/** Arc path for a highlighted time range (both rings). */
export function selArc(m: Model, start: number, end: number): string {
  let d = '';
  m.days.forEach((day, di) => {
    if (!day) return;
    const s = Math.max(start, day.start);
    const e = Math.min(end, day.end);
    if (e > s) d += arc(frac(day, s), frac(day, e), RING[di]);
  });
  return d;
}

/** Needle rotation in degrees for the current time. */
export const needle = (m: Model): number =>
  m.days[0] ? frac(m.days[0], m.now) * 360 : ((m.now / MIN) % 1440) / 4;

export default function create(api: Api): Dial {
  return {
    css,
    svg: (m, price, level, mini, u) => dialSvg(api.svg, m, price, level, mini, u),
    needle,
    selArc,
  };
}
