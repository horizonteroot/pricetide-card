// Lazy chunk for the full layout: best windows per appliance, hours to
// avoid, live spending and the Schedule button. It receives the rendering
// primitives from the card so it never imports the core file.

import type { Ctx, Detail } from '../render';
import type { Appliance } from '../types';
import { detail as en } from '../translations/en.json';
import { detail as es } from '../translations/es.json';
import { duration, fill, num, range } from '../format';
import { dayStart, MIN, parseHm, wall } from '../time';
import { period, VALLEY } from '../tariff';
import { slotAt } from '../timeline';
import { NO_LEVEL } from '../compute';
import { type FixedData, type HourStat, loadFixed, loadStats, meanPrice, monthsOf } from './stats';
import { css } from './detail-styles';
import { feed, load, rebuild, store, totals, type Track } from './spend';
import { computeSolar } from '../solar';
import { avoidRanges, bestWindow, timeline } from '../windows';

interface Api {
  html: (strings: TemplateStringsArray, ...values: unknown[]) => unknown;
  nothing: unknown;
  onFrame: (fn: (now: number) => boolean | void) => () => void;
}

const DICT: Record<string, Record<string, string>> = { en, es };

export default function create(api: Api): Detail {
  const { html, nothing } = api;
  const tracks = new Map<string, Track>();
  /** Animated counters: element id -> state. */
  const tweens = new Map<
    HTMLElement,
    { from: number; to: number; t0: number; fmt: (v: number) => string }
  >();
  let running = false;

  const T = (c: Ctx, k: string, args?: Record<string, string | number>): string =>
    fill((DICT[c.lang] || en)[k] || (en as Record<string, string>)[k] || k, args);
  const money = (c: Ctx, v: number, d = 2): string => num(c.lang, v, d) + ' ' + c.m.currency;
  const px = (c: Ctx, v: number): string =>
    c.cfg.display_cents
      ? num(c.lang, v * 100, Math.max(0, c.cfg.decimals - 2))
      : num(c.lang, v, c.cfg.decimals);

  function frame(now: number): boolean {
    tweens.forEach((tw, el) => {
      const k = Math.min(1, (now - tw.t0) / 400);
      el.textContent = tw.fmt(tw.from + (tw.to - tw.from) * k);
      if (k >= 1 || !el.isConnected) tweens.delete(el);
    });
    running = tweens.size > 0;
    return running;
  }

  /** Set a number, counting up to it in full performance mode. */
  function setNumber(
    c: Ctx,
    el: HTMLElement | null,
    value: number,
    fmt: (v: number) => string,
  ): void {
    if (!el) return;
    const prev = (el as any).__v as number | undefined;
    (el as any).__v = value;
    if (c.lite || prev === undefined || isNaN(prev) || isNaN(value) || prev === value) {
      tweens.delete(el);
      const text = fmt(value);
      if (el.textContent !== text) el.textContent = text;
      return;
    }
    const live = tweens.get(el);
    tweens.set(el, { from: live ? live.to : prev, to: value, t0: performance.now(), fmt });
    if (!running) {
      running = true;
      api.onFrame(frame);
    }
  }

  function reading(c: Ctx, id: string | undefined): number {
    const st = id ? c.hass.states[id] : undefined;
    if (!st) return NaN;
    const v = parseFloat(st.state);
    return /^wh$/i.test(st.attributes.unit_of_measurement || '') ? v / 1000 : v;
  }

  function track(c: Ctx, id: string): Track | undefined {
    const day = c.m.days[0];
    if (!day) return undefined;
    let tr = tracks.get(id);
    if (!tr || tr.day !== day.start || tr.e.length !== day.v.length) {
      tr = load(id, day);
      tracks.set(id, tr);
    }
    const pts = c.hist && c.hist[id];
    if (pts && !tr.hist) {
      rebuild(tr, day, pts);
      store(id, tr);
    }
    if (feed(tr, day, reading(c, id), Date.now())) store(id, tr);
    else if (!tr.at) tr.at = Date.now();
    return tr;
  }

  // --- Long-term statistics (fixed tariff, 7-day average, heat map) ---
  let statsKey = '';
  let statsRows: HourStat[] | undefined;
  let statsReq: Promise<HourStat[]> | undefined;
  let last: [Ctx, ShadowRoot] | undefined;

  function stats(c: Ctx): Promise<HourStat[]> {
    const day = c.m.days[0];
    const today = day ? day.start : dayStart(Date.now(), c.tz);
    const start = today - 8 * 86400000;
    const key = c.cfg.entity + start;
    if (key !== statsKey || !statsReq) {
      statsKey = key;
      statsRows = undefined;
      statsReq = loadStats(c.hass, c.cfg.entity, undefined, start);
      statsReq.then(
        (rows) => {
          if (statsKey !== key) return;
          statsRows = rows;
          if (last && last[1].host.isConnected) self.patch(last[0], last[1]);
        },
        () => undefined,
      );
    }
    return statsReq;
  }

  // Fixed tariff: hour-by-hour sums; months that are over come from localStorage.
  let fixedKey = '';
  let fixedData: FixedData | undefined;

  function fixedStats(c: Ctx): void {
    const { cfg } = c;
    const months = monthsOf(c.m.days[0]!.start, c.tz);
    const key = [
      cfg.entity,
      cfg.energy_entity,
      cfg.fixed_tariff!.energy_price,
      months.length,
      months[0],
    ].join('|');
    if (key === fixedKey) return;
    fixedKey = key;
    fixedData = undefined;
    loadFixed(
      c.hass,
      cfg.entity,
      cfg.energy_entity!,
      cfg.fixed_tariff!.energy_price,
      months,
      Date.now(),
    ).then(
      (data) => {
        if (fixedKey !== key) return;
        fixedData = data;
        if (last && last[1].host.isConnected) self.patch(last[0], last[1]);
      },
      () => (fixedKey = ''),
    );
  }

  const signed = (c: Ctx, v: number, d: number): string =>
    (v > 0 ? '+' : v < 0 ? '−' : '') + num(c.lang, Math.abs(v), d);

  function longTerm(c: Ctx, el: (id: string) => HTMLElement | null): void {
    const { cfg, m } = c;
    const s2 = el('s2');
    const s3 = el('s3');
    if (!s2 && !s3) return;
    stats(c);
    const rows = statsRows;
    const day = m.days[0];
    if (!day) return;
    const set = (node: HTMLElement | null, text: string): void => {
      if (node && node.textContent !== text) node.textContent = text;
    };
    const st = c.hass.states[cfg.entity];
    const raw = st ? parseFloat(st.state) : NaN;
    // Statistics are in the entity unit: scale them like the current price.
    const factor = raw && !isNaN(m.price) ? m.price / raw : 1;
    if (s2 && cfg.fixed_tariff && cfg.energy_entity) fixedStats(c);
    if (s2 && cfg.fixed_tariff && fixedData) {
      const fixed = cfg.fixed_tariff.energy_price;
      const { closed, month } = fixedData;
      const diff = (cost: number, kwh: number): number => (kwh ? cost * factor - kwh * fixed : NaN);
      const mo = diff(month[0], month[1]);
      const yr = diff(closed[0] + month[0], closed[1] + month[1]);
      set(s2, isNaN(mo) ? '–' : signed(c, mo, 2) + ' ' + m.currency);
      set(
        el('s2b'),
        T(c, 'this_month') +
          (isNaN(yr) ? '' : ' · ' + T(c, 'this_year', { v: signed(c, yr, 2) + ' ' + m.currency })),
      );
    }
    if (s3 && rows) {
      const week = meanPrice(rows, day.start - 7 * 86400000, day.start) * factor;
      const pct = (a: number | undefined, b: number | undefined): string =>
        a === undefined || !b || isNaN(b) ? '' : signed(c, Math.round(((a - b) / b) * 100), 0);
      const [a, b] = m.avg;
      const vsWeek = pct(b === undefined ? a : b, week);
      if (b !== undefined) {
        set(s3, T(c, 'vs_today', { p: pct(b, a) }));
        set(el('s3b'), vsWeek ? T(c, 'vs_week', { p: vsWeek }) : '');
      } else set(s3, vsWeek ? T(c, 'vs_week', { p: vsWeek }) : '–');
    }
  }

  // --- Chart inspection: tooltip, magnifier, keyboard ---
  interface Probe {
    w: number;
    h: number;
    tip: HTMLElement;
    lens?: HTMLElement;
    /** Selected [day index, slot]. */
    at?: [number, number];
    down?: boolean;
  }
  const probes = new WeakMap<HTMLElement, Probe>();

  function probe(ch: HTMLElement): Probe {
    let p = probes.get(ch);
    if (!p || !p.tip.isConnected) {
      const tip = document.createElement('div');
      tip.className = 'tip';
      tip.setAttribute('role', 'status');
      tip.setAttribute('aria-live', 'polite');
      ch.appendChild(tip);
      const fresh: Probe = { w: 0, h: 0, tip };
      p = fresh;
      probes.set(ch, fresh);
      // The chart size comes from an observer, never from a layout read.
      new ResizeObserver((entries) => {
        const r = entries[entries.length - 1].contentRect;
        fresh.w = r.width;
        fresh.h = r.height;
      }).observe(ch);
    }
    return p;
  }

  function show(c: Ctx, ch: HTMLElement, p: Probe, x: number): void {
    const { m, cfg } = c;
    if (!p.at) {
      p.tip.style.opacity = '0';
      if (p.lens) p.lens.style.opacity = '0';
      if (c.pick) c.pick();
      return;
    }
    const [di, i] = p.at;
    const day = m.days[di]!;
    const step = day.res * MIN;
    const start = day.start + i * step;
    const lines = [
      range(start, start + step, c.tz) +
        ' · ' +
        px(c, day.v[i]) +
        ' ' +
        (cfg.display_cents ? 'c' : '') +
        m.currency +
        '/kWh',
    ];
    let second = '';
    if (cfg.tariff_periods !== 'none')
      second = T(
        c,
        ['valley', 'flat', 'peak'][
          period(start, c.tz, {
            weekends: cfg.weekends_valley,
            holidays: cfg.holidays_valley,
            extra: cfg.holidays,
          })
        ],
      );
    const sol = m.sol[di];
    if (sol && sol.eff[i] < day.v[i])
      second += (second ? ' · ' : '') + T(c, 'effective', { v: px(c, sol.eff[i]) });
    const an = m.anom[di];
    if (an && an[i]) second += (second ? ' · ' : '') + T(c, an[i] > 0 ? 'spike' : 'dip');
    if (second) lines.push(second);
    const tr = !di && cfg.energy_entity ? tracks.get(cfg.energy_entity) : undefined;
    if (tr && tr.e[i] > 0)
      lines.push(T(c, 'spent', { e: num(c.lang, tr.e[i], 2), v: money(c, tr.e[i] * day.v[i]) }));
    const text = lines.join('\n');
    if (p.tip.textContent !== text) p.tip.textContent = text;
    // Anchor the bubble by its left edge, centre or right edge so it stays inside the card.
    const side = p.w ? x / p.w : 0.5;
    p.tip.style.transform = `translate(${x.toFixed(1)}px,-100%) translateX(${side < 0.25 ? '0' : side > 0.75 ? '-100%' : '-50%'})`;
    p.tip.style.opacity = '1';
    if (c.pick) c.pick([start, start + step]);
    if (cfg.vibrate && !c.lite && navigator.vibrate) {
      const e = m.s.full[di];
      if (e && e.min.i === i && (p as any).buzz !== start) navigator.vibrate(12);
      (p as any).buzz = e && e.min.i === i ? start : 0;
    }
    // Local x3 magnifier while dragging, bars only, full performance mode only.
    if (p.down && !c.lite && c.view === 'bars' && p.w) {
      if (!p.lens || !p.lens.isConnected) {
        p.lens = document.createElement('div');
        p.lens.className = 'lens';
        p.lens.innerHTML = '<svg preserveAspectRatio="none"><use href="#bg"/></svg>';
        ch.insertBefore(p.lens, p.tip);
      }
      const zoom = p.lens.firstElementChild as SVGElement;
      const src = ch.querySelector('svg');
      if (src) zoom.setAttribute('viewBox', src.getAttribute('viewBox') || '');
      zoom.style.width = p.w * 3 + 'px';
      const lx = Math.min(Math.max(0, x - 60), Math.max(0, p.w - 120));
      p.lens.style.transform = `translateX(${lx.toFixed(1)}px)`;
      // Keep the pointed slot under the finger: zoomed x (3x) lands at x - lx inside the lens.
      zoom.style.transform = `translateX(${(-2 * x - lx).toFixed(1)}px)`;
      p.lens.style.opacity = '1';
    } else if (p.lens) p.lens.style.opacity = '0';
  }

  /** Horizontal position (px) of the middle of a slot in the bars view. */
  function xOfSlot(c: Ctx, p: Probe, di: number, i: number): number {
    const day = c.m.days[di]!;
    const units = (di ? c.g.u0 : 0) + ((i + 0.5) * day.res) / 15;
    return (units / c.g.w) * p.w;
  }

  function inspect(c: Ctx, ev: Event, root: ShadowRoot): void {
    const ch = root.getElementById('ch');
    if (!ch) return;
    const p = probe(ch);
    const { m } = c;
    const pe = ev as PointerEvent;
    const clear = (): void => {
      p.at = undefined;
      p.down = false;
      show(c, ch, p, 0);
    };
    if (ev.type === 'keydown') {
      const key = (ev as KeyboardEvent).key;
      if (key === 'Escape') return clear();
      const dir =
        key === 'ArrowRight'
          ? 1
          : key === 'ArrowLeft'
            ? -1
            : key === 'Home'
              ? -1e4
              : key === 'End'
                ? 1e4
                : 0;
      if (!dir || !m.days[0]) return;
      ev.preventDefault();
      // Walk the known slots of today then tomorrow as one sequence.
      const seq: [number, number][] = [];
      m.days.forEach((d, di) => d && d.v.forEach((v, i) => !isNaN(v) && seq.push([di, i])));
      let n = p.at
        ? seq.findIndex((s) => s[0] === p.at![0] && s[1] === p.at![1])
        : seq.findIndex((s) => !s[0] && s[1] === m.idx);
      n = Math.min(
        seq.length - 1,
        Math.max(0, (n < 0 ? 0 : n) + (p.at || Math.abs(dir) > 1 ? dir : 0)),
      );
      p.at = seq[n];
      p.down = false;
      return show(c, ch, p, c.view === 'bars' ? xOfSlot(c, p, p.at[0], p.at[1]) : p.w / 2);
    }
    if (ev.type === 'pointerup' || ev.type === 'pointercancel') {
      // Keep the selection after a tap; hide the magnifier.
      p.down = false;
      if (p.lens) p.lens.style.opacity = '0';
      return;
    }
    if (ev.type === 'pointerleave' || ev.type === 'focusout') {
      if (!p.down) clear();
      return;
    }
    if (ev.type === 'pointerdown') {
      p.down = true;
      try {
        ch.setPointerCapture(pe.pointerId);
      } catch {
        // Synthetic events have no active pointer.
      }
    }
    if (!p.w) return;
    const x = pe.offsetX;
    let di: number;
    let ts = NaN;
    if (c.view === 'bars') {
      const units = (x / p.w) * c.g.w;
      di = units >= c.g.u0 && m.days[1] ? 1 : 0;
      const day = m.days[di];
      if (day) ts = day.start + (units - (di ? c.g.u0 : 0)) * 15 * MIN;
    } else {
      // Dial: angle gives the time of day, radius the ring (inner today, outer tomorrow).
      const scale = Math.min(p.w, p.h) / 232;
      const dx = (x - p.w / 2) / scale;
      const dy = (pe.offsetY - p.h / 2) / scale;
      di = Math.hypot(dx, dy) > 74 && m.days[1] ? 1 : 0;
      const day = m.days[di];
      if (day)
        ts = day.start + ((Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1) * (day.end - day.start);
    }
    const day = m.days[di];
    const i = day && !isNaN(ts) ? slotAt(day, ts) : -1;
    p.at = day && i >= 0 && m.lv[di]![i] !== NO_LEVEL ? [di, i] : undefined;
    show(c, ch, p, x);
  }

  function appliances(c: Ctx): unknown {
    const { cfg, m } = c;
    if (!cfg.appliances.length) return nothing;
    // Without tomorrow's prices a missing window only means "not yet", unless
    // the run can never fit between its own limits.
    const waiting = (a: Appliance): boolean => {
      const from = parseHm(a.earliest);
      const to = parseHm(a.latest);
      return (
        !m.days[1] &&
        !(
          from !== undefined &&
          to !== undefined &&
          ((to - from + 1440) % 1440 || 1440) < a.duration
        )
      );
    };
    const row = (i: number): unknown => {
      const a = cfg.appliances[i];
      const w = m.wins[i];
      const can = w && (a.schedule_entity || a.schedule_action || cfg.schedule_event);
      return html`<div class="a">
        ${a.icon ? html`<ha-icon .icon=${a.icon}></ha-icon>` : nothing}
        <div>
          <b>${a.name}</b>
          <span
            >${
              w
                ? `${range(w.parts[0][0], w.parts[0][1], c.tz)}${w.parts.length > 1 ? ' +' + (w.parts.length - 1) : ''} · ${px(c, w.avg)}`
                : waiting(a)
                  ? T(c, 'wait_tomorrow', { t: cfg.publish_time })
                  : T(c, 'no_window')
            }</span
          >
        </div>
        <div class="am">
          <span id="cd${i}"></span>
          ${
            w && w.free
              ? html`<b class="fr">${T(c, 'free')}</b>`
              : w && w.save && w.save > 0.005
                ? html`<b>${T(c, 'save', { v: money(c, w.save) })}</b>`
                : nothing
          }
        </div>
        ${can ? html`<button class="btn" data-act="sched" data-i=${i}>${T(c, 'schedule')}</button>` : nothing}
      </div>`;
    };
    const all = cfg.appliances.map((_, i) => i);
    const fold = c.narrow && all.length > 2;
    return html`<div class="ct"><span>${T(c, 'best')}</span></div>
      <div class="ap">
        ${(fold && !c.more ? all.slice(0, 2) : all).map(row)}
        ${
          fold
            ? html`<button class="btn" data-act="more" aria-expanded=${c.more ? 'true' : 'false'}>
                ${T(c, c.more ? 'less' : 'more')}
              </button>`
            : nothing
        }
      </div>`;
  }

  function avoid(c: Ctx): unknown {
    const list = c.cfg.avoid ? avoidRanges(c.m.days[0], c.m.lv[0], c.m.idx) : [];
    if (!list.length) return nothing;
    return html`<div class="av">
      ${T(c, 'avoid')} · <b>${list.map((r) => range(r[0], r[1], c.tz)).join(' · ')}</b>
    </div>`;
  }

  function summary(c: Ctx): unknown {
    const { cfg } = c;
    if (!cfg.summary) return nothing;
    return html`<div class="sm fold">
      ${cfg.power_entity ? html`<div><i>${T(c, 'spend_now')}</i><b id="s0"></b><span id="s0b"></span></div>` : nothing}
      ${cfg.energy_entity ? html`<div><i>${T(c, 'spend_today')}</i><b id="s1"></b><span id="s1b"></span></div>` : nothing}
      ${
        cfg.fixed_tariff && cfg.fixed_tariff.energy_price && cfg.energy_entity
          ? html`<div title=${T(c, 'energy_only')}>
              <i>${T(c, 'vs_fixed', { l: cfg.fixed_tariff.label || T(c, 'fixed_default') })}</i
              ><b id="s2">–</b><span id="s2b"></span>
            </div>`
          : nothing
      }
      <div>
        <i>${T(c, c.m.days[1] ? 'trend' : 'trend_today')}</i><b id="s3">–</b><span id="s3b"></span>
      </div>
    </div>`;
  }

  const self: Detail = {
    css,
    inspect,
    hours: stats,
    solar: computeSolar,
    windows(s, cfg, now, tz) {
      if (!cfg.appliances.length) return [];
      const tl = timeline(
        s.days,
        s.sol.map((x) => x && x.eff),
        now,
      );
      return cfg.appliances.map((a) => bestWindow(tl, a, tz));
    },
    body: (c) => html`<div class="col">${appliances(c)}${avoid(c)}${summary(c)}</div>`,

    patch(c, root) {
      const { cfg, m } = c;
      const el = (id: string): HTMLElement | null => root.getElementById(id);
      const now = Date.now();
      last = [c, root];
      if (cfg.summary && c.layout === 'full') longTerm(c, el);
      cfg.appliances.forEach((_, i) => {
        const w = m.wins[i];
        const cd = el('cd' + i);
        const text = !w
          ? ''
          : w.start <= now
            ? T(c, 'now')
            : T(c, 'in', { d: duration(w.start - now) });
        if (cd && cd.textContent !== text) cd.textContent = text;
      });
      if (!cfg.summary) return;
      const st = cfg.power_entity ? c.hass.states[cfg.power_entity] : undefined;
      let kw = st ? parseFloat(st.state) : NaN;
      if (st && !/^kw$/i.test(st.attributes.unit_of_measurement || '')) kw /= 1000;
      if (cfg.power_entity) {
        setNumber(c, el('s0'), Math.max(0, kw) * m.price, (v) => money(c, v) + '/h');
        const sub = el('s0b');
        const text = isNaN(kw) ? '' : num(c.lang, kw, 2) + ' kW';
        if (sub && sub.textContent !== text) sub.textContent = text;
      }
      const day = m.days[0];
      if (!cfg.energy_entity || !day) return;
      const tr = track(c, cfg.energy_entity);
      if (!tr) return;
      const opt = {
        weekends: cfg.weekends_valley,
        holidays: cfg.holidays_valley,
        extra: cfg.holidays,
      };
      const tot = totals(
        tr,
        day.v,
        cfg.tariff_periods === 'none'
          ? undefined
          : (i) => period(day.start + i * day.res * 60000, c.tz, opt) === VALLEY,
      );
      // Between counter updates, extrapolate with the live power (at most 15 minutes).
      const gap = Math.min(900000, Math.max(0, now - tr.at));
      const live = isNaN(kw) || isNaN(m.price) ? 0 : (Math.max(0, kw) * m.price * gap) / 3600000;
      setNumber(c, el('s1'), tot.cost + live, (v) => money(c, v, 3));
      let text =
        tot.kwh && cfg.tariff_periods !== 'none'
          ? T(c, 'off_peak', { p: Math.round((tot.part / tot.kwh) * 100) })
          : num(c.lang, tot.kwh, 1) + ' kWh';
      const inj = m.inj[0];
      if (cfg.export_energy_entity && inj) {
        const ex = track(c, cfg.export_energy_entity);
        if (ex) text += ' · ' + T(c, 'surplus_comp', { v: money(c, totals(ex, inj.v).cost) });
      }
      const sub = el('s1b');
      if (sub && sub.textContent !== text) sub.textContent = text;
    },

    act(c, el, host) {
      if (el.dataset.act !== 'sched') return;
      const i = +el.dataset.i!;
      const a = c.cfg.appliances[i];
      const w = c.m.wins[i];
      if (!a || !w) return;
      const local = (ts: number): string =>
        wall(ts, c.tz).toISOString().slice(0, 19).replace('T', ' ');
      const data = {
        appliance: a.name,
        start: new Date(w.start).toISOString(),
        end: new Date(w.end).toISOString(),
        avg_price: +w.avg.toFixed(5),
      };
      if (a.schedule_entity && c.hass.callService)
        c.hass.callService('input_datetime', 'set_datetime', {
          entity_id: a.schedule_entity,
          datetime: local(w.start),
        });
      // A service call works for every user; firing an event needs an administrator.
      const sa =
        typeof a.schedule_action === 'string' ? { action: a.schedule_action } : a.schedule_action;
      const [domain, service] = String((sa && sa.action) || '').split('.');
      if (sa && domain && service && c.hass.callService) {
        const base = sa.data || {};
        c.hass.callService(
          domain,
          service,
          sa.action === 'script.turn_on'
            ? { ...base, variables: { ...base.variables, ...data } }
            : { ...base, ...data },
          sa.target,
        );
      }
      if (c.cfg.schedule_event && c.hass.callApi)
        c.hass.callApi('POST', 'events/pricetide_window_selected', data).catch(() => undefined);
      host.dispatchEvent(
        new CustomEvent('pricetide-window-selected', {
          detail: data,
          bubbles: true,
          composed: true,
        }),
      );
      el.textContent = T(c, 'scheduled');
    },
  };
  return self;
}
