// Effective price with solar: when the forecast production covers the base
// load of the house, grid energy is barely needed and the slot is "solar".

import type { CardConfig, Day, HassEntity, HomeAssistant } from './types';
import { MIN, minuteOfDay } from './time';

/**
 * Forecast power in watts for every slot of a day.
 * Uses an hourly breakdown when the entity has one (Solcast `detailedHourly`,
 * Forecast.Solar `wh_hours` / `wh_period`); otherwise spreads the daily total
 * (the state, in kWh) as a sine between sunrise and sunset.
 */
export function solarPower(
  day: Day,
  entity: HassEntity | undefined,
  rise: number,
  set: number,
  tz?: string,
): number[] | null {
  if (!entity) return null;
  const a = entity.attributes || {};
  const step = day.res * MIN;
  const out: number[] = new Array(day.v.length).fill(0);
  const put = (ts: number, watts: number): boolean => {
    const i = Math.floor((ts - day.start) / step);
    if (isNaN(ts) || i < 0 || i >= out.length) return false;
    // Hourly detail on sub-hourly slots: repeat it across the hour.
    for (let j = i; j < Math.min(out.length, i + Math.max(1, Math.round(60 / day.res))); j++)
      out[j] = watts;
    return true;
  };
  let hit = false;
  const list = a.detailedHourly || a.detailedForecast;
  if (Array.isArray(list))
    for (const p of list) hit = put(Date.parse(p.period_start), p.pv_estimate * 1000) || hit;
  const map = a.wh_hours || a.wh_period;
  if (map && typeof map === 'object') for (const k in map) hit = put(Date.parse(k), +map[k]) || hit;
  if (hit) return out;
  let kwh = parseFloat(entity.state);
  if (isNaN(kwh) || set <= rise) return null;
  if (/^wh$/i.test(a.unit_of_measurement || '')) kwh /= 1000;
  const span = set - rise;
  for (let i = 0; i < out.length; i++) {
    const m = minuteOfDay(day.start + i * step + step / 2, tz);
    // Sine bell whose integral over the daylight span is the daily energy.
    if (m > rise && m < set)
      out[i] =
        ((kwh * 1000 * Math.PI) / (2 * (span / 60))) * Math.sin((Math.PI * (m - rise)) / span);
  }
  return out;
}

export interface Solar {
  /** Price multiplied by the estimated share still imported from the grid. */
  eff: number[];
  /** 1 where production covers the base load. */
  sun: Uint8Array;
}

/** Effective price = price x imported fraction, with fraction = 1 - pv / base (clamped). */
export function effectivePrice(day: Day, pv: number[] | null, baseW: number): Solar | null {
  if (!pv || !(baseW > 0)) return null;
  const sun = new Uint8Array(day.v.length);
  const eff = day.v.map((p, i) => {
    const f = Math.min(1, Math.max(0, 1 - pv[i] / baseW));
    if (!f) sun[i] = 1;
    return p * f;
  });
  return { eff, sun };
}

/** Solar data for today and tomorrow plus a key that changes with the forecast. */
export function computeSolar(
  days: [Day | null, Day | null],
  cfg: CardConfig,
  hass: HomeAssistant,
  tz?: string,
): { key: string; sol: [Solar | null, Solar | null] } {
  const sun = hass.states[cfg.sun_entity];
  const sunAt = (attr: string, fallback: number): number => {
    const ts = sun ? Date.parse(sun.attributes[attr]) : NaN;
    return isNaN(ts) ? fallback : minuteOfDay(ts, tz);
  };
  const forecast = [cfg.solar_forecast_today, cfg.solar_forecast_tomorrow].map((id) =>
    id ? hass.states[id] : undefined,
  );
  const rise = sunAt('next_rising', 450);
  const set = sunAt('next_setting', 1140);
  return {
    key:
      forecast.map((f) => (f ? f.state + (f.last_updated || '') : '')).join() +
      rise +
      set +
      cfg.base_load_w,
    sol: days.map((d, i) =>
      d ? effectivePrice(d, solarPower(d, forecast[i], rise, set, tz), cfg.base_load_w) : null,
    ) as [Solar | null, Solar | null],
  };
}
