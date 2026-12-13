// Lazy chunk for the full layout: best windows per appliance, hours to
// avoid, live spending and the Schedule button. It receives the rendering
// primitives from the card so it never imports the core file.

import type { Ctx, Detail } from '../render';
import { detail as en } from '../translations/en.json';
import { detail as es } from '../translations/es.json';
import { duration, fill, num, range } from '../format';
import { wall } from '../time';
import { period, VALLEY } from '../tariff';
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

  function appliances(c: Ctx): unknown {
    const { cfg, m } = c;
    if (!cfg.appliances.length) return nothing;
    const row = (i: number): unknown => {
      const a = cfg.appliances[i];
      const w = m.wins[i];
      const can = w && (a.schedule_entity || cfg.schedule_event);
      return html`<div class="a">
        ${a.icon ? html`<ha-icon .icon=${a.icon}></ha-icon>` : nothing}
        <div>
          <b>${a.name}</b>
          <span
            >${
              w
                ? `${range(w.parts[0][0], w.parts[0][1], c.tz)}${w.parts.length > 1 ? ' +' + (w.parts.length - 1) : ''} · ${px(c, w.avg)}`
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
    if (!cfg.summary || !(cfg.power_entity || cfg.energy_entity)) return nothing;
    return html`<div class="sm fold">
      ${cfg.power_entity ? html`<div><i>${T(c, 'spend_now')}</i><b id="s0"></b><span id="s0b"></span></div>` : nothing}
      ${cfg.energy_entity ? html`<div><i>${T(c, 'spend_today')}</i><b id="s1"></b><span id="s1b"></span></div>` : nothing}
    </div>`;
  }

  return {
    css,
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
}
