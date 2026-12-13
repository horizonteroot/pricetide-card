// Lazy chunk: weekly heat map (7 days x 24 hours coloured by the percentile
// of the week) with the average per hour underneath. One path per level.

import type { Ctx } from '../render';
import { detail as en } from '../translations/en.json';
import { detail as es } from '../translations/es.json';
import { dayStart, HOUR, wall } from '../time';

interface Api {
  html: (strings: TemplateStringsArray, ...values: unknown[]) => unknown;
  svg: (strings: TemplateStringsArray, ...values: unknown[]) => unknown;
  nothing: unknown;
}

export interface Heat {
  /** Path per level for the 7 x 24 grid (24 x 7 units, oldest day on top). */
  cells: string[];
  /** Bars with the mean of each hour (below the grid). */
  mean: string;
  /** Start of each of the 7 days. */
  days: number[];
  avg: number[];
}

/** Pure geometry: `rows` are hourly means, `today` the start of the current day. */
export function heat(
  rows: { t: number; p?: number }[],
  today: number,
  tz?: string,
): Heat | undefined {
  const days: number[] = [];
  let d = today;
  for (let i = 0; i < 7; i++) {
    d = dayStart(d - 12 * HOUR, tz);
    days.unshift(d);
  }
  const grid: number[][] = days.map(() => new Array(24).fill(NaN));
  const known: number[] = [];
  for (const r of rows) {
    if (r.p === undefined || r.t < days[0] || r.t >= today) continue;
    let di = 6;
    while (di > 0 && r.t < days[di]) di--;
    const h = wall(r.t, tz).getUTCHours();
    grid[di][h] = r.p;
    known.push(r.p);
  }
  if (known.length < 24) return undefined;
  known.sort((a, b) => a - b);
  const cut = [0.2, 0.4, 0.6, 0.8].map((q) => known[Math.floor(q * known.length)]);
  const cells = ['', '', '', '', ''];
  const sum = new Array(24).fill(0);
  const cnt = new Array(24).fill(0);
  grid.forEach((row, y) =>
    row.forEach((v, x) => {
      if (isNaN(v)) return;
      let l = 0;
      while (l < 4 && v >= cut[l]) l++;
      cells[l] += `M${x + 0.04} ${y + 0.06}h.92v.88h-.92z`;
      sum[x] += v;
      cnt[x]++;
    }),
  );
  const avg = sum.map((s, i) => (cnt[i] ? s / cnt[i] : NaN));
  const hi = Math.max(...avg.filter((v) => !isNaN(v)));
  let mean = '';
  avg.forEach((v, x) => {
    if (isNaN(v) || !(hi > 0)) return;
    const h = Math.round((v / hi) * 180) / 100;
    mean += `M${x + 0.1} 9.300v${-h}h.8v${h}z`;
  });
  return { cells, mean, days, avg };
}

const DICT: Record<string, Record<string, string>> = { en, es };

export default function create(api: Api): {
  render(c: Ctx, rows: { t: number; p?: number }[]): unknown;
} {
  const { html, svg, nothing } = api;
  let key = '';
  let cached: Heat | undefined;
  return {
    render(c, rows) {
      const day = c.m.days[0];
      if (!day) return nothing;
      const k = day.start + ':' + rows.length;
      if (k !== key) {
        key = k;
        cached = heat(rows, day.start, c.tz);
      }
      const g = cached;
      if (!g) return nothing;
      const T = (id: string): string =>
        (DICT[c.lang] || en)[id] || (en as Record<string, string>)[id];
      const weekday = new Intl.DateTimeFormat(c.lang, { weekday: 'short', timeZone: 'UTC' });
      return html`<div class="hm">
        <div class="ct"><span>${T('heat_title')}</span></div>
        <div class="hr">
          <div class="hd7">
            ${g.days.map((t) => html`<span>${weekday.format(wall(t, c.tz))}</span>`)}<span
              >${T('heat_avg')}</span
            >
          </div>
          <svg
            viewBox="0 0 24 9.400"
            preserveAspectRatio="none"
            role="img"
            aria-label=${T('heat_title')}
          >
            ${g.cells.map((d, l) => (d ? svg`<path class="b${l}" d=${d}/>` : nothing))}
            <path class="hv" d=${g.mean} />
          </svg>
        </div>
        <div class="ax hx"><span>00</span><span>06</span><span>12</span><span>18</span></div>
      </div>`;
    },
  };
}
