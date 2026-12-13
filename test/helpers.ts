import type { HassEntity, HomeAssistant } from '../src/types';

export const TZ = 'Europe/Madrid';
/** Tuesday 15 December 2026, 00:00 in Madrid (UTC+1). */
export const D0 = Date.UTC(2026, 11, 14, 23);
export const H = 3600000;
export const Q = 900000;

export const TODAY = [
  0.118, 0.106, 0.098, 0.094, 0.092, 0.095, 0.108, 0.131, 0.176, 0.172, 0.228, 0.214, 0.198, 0.189,
  0.142, 0.131, 0.138, 0.156, 0.262, 0.281, 0.274, 0.243, 0.168, 0.149,
];
export const TOMORROW = [
  0.102, 0.091, 0.084, 0.079, 0.078, 0.082, 0.097, 0.122, 0.158, 0.151, 0.201, 0.186, 0.171, 0.162,
  0.118, 0.109, 0.117, 0.139, 0.236, 0.252, 0.247, 0.219, 0.147, 0.128,
];

const two = (n: number): string => String(n).padStart(2, '0');

export function pvpc(today: number[], tomorrow?: number[], unit = '€/kWh'): HassEntity {
  const attributes: Record<string, any> = { unit_of_measurement: unit };
  today.forEach((v, h) => (attributes[`price_${two(h)}h`] = v));
  if (tomorrow) tomorrow.forEach((v, h) => (attributes[`price_next_day_${two(h)}h`] = v));
  return { state: String(today[0]), attributes };
}

/** List of {start, end, price} quarter-hour entries starting at `start`. */
export function quarterList(
  start: number,
  n = 96,
  f = (i: number): number => 0.1 + (i % 7) * 0.01,
) {
  return Array.from({ length: n }, (_, i) => ({
    start: new Date(start + i * Q).toISOString(),
    end: new Date(start + (i + 1) * Q).toISOString(),
    price: f(i),
  }));
}

export function hass(states: Record<string, HassEntity>, language = 'en'): HomeAssistant {
  return {
    states,
    locale: { language },
    config: { time_zone: TZ, currency: 'EUR' },
    themes: { darkMode: true },
  };
}
