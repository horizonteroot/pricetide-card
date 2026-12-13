// Demo data: a typical winter PVPC day (hourly, EUR/kWh) and a mock hass
// object that updates once per second like a real dashboard.

export const TODAY = [
  0.118, 0.106, 0.098, 0.094, 0.092, 0.095, 0.108, 0.131, 0.176, 0.172, 0.228, 0.214, 0.198, 0.189,
  0.142, 0.131, 0.138, 0.156, 0.262, 0.281, 0.274, 0.243, 0.168, 0.149,
];
export const TOMORROW = [
  0.102, 0.091, 0.084, 0.079, 0.078, 0.082, 0.097, 0.122, 0.158, 0.151, 0.201, 0.186, 0.171, 0.162,
  0.118, 0.109, 0.117, 0.139, 0.236, 0.252, 0.247, 0.219, 0.147, 0.128,
];
export const INJECTION = [
  0.062, 0.055, 0.049, 0.046, 0.045, 0.047, 0.058, 0.074, 0.091, 0.085, 0.078, 0.066, 0.052, 0.048,
  0.051, 0.06, 0.079, 0.098, 0.118, 0.124, 0.119, 0.104, 0.086, 0.073,
];
export const INJECTION_TOMORROW = INJECTION.map((v) => +(v * 0.92).toFixed(5));

const two = (n) => String(n).padStart(2, '0');

function priceAttrs(today, tomorrow) {
  const a = { unit_of_measurement: '€/kWh', tariff: '2.0TD' };
  today.forEach((v, h) => (a[`price_${two(h)}h`] = v));
  if (tomorrow) tomorrow.forEach((v, h) => (a[`price_next_day_${two(h)}h`] = v));
  return a;
}

/** Quarter-hourly variation of an hourly profile, for the generic adapter. */
export function quarters(hourly, dayStart) {
  const out = [];
  hourly.forEach((v, h) => {
    for (let q = 0; q < 4; q++) {
      const next = hourly[Math.min(23, h + 1)];
      const price = +(v + ((next - v) * q) / 4 + (q % 2 ? 0.003 : -0.002)).toFixed(5);
      const start = new Date(dayStart + (h * 4 + q) * 900000);
      out.push({ start: start.toISOString(), end: new Date(+start + 900000).toISOString(), price });
    }
  });
  return out;
}

export function createHass({ tomorrow = true, dark = true, language = 'en' } = {}) {
  const now = new Date(Date.now());
  const hour = now.getHours();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const states = {
    'sensor.pvpc': {
      entity_id: 'sensor.pvpc',
      state: String(TODAY[hour]),
      attributes: priceAttrs(TODAY, tomorrow ? TOMORROW : null),
    },
    'sensor.injection_price': {
      entity_id: 'sensor.injection_price',
      state: String(INJECTION[hour]),
      attributes: priceAttrs(INJECTION, tomorrow ? INJECTION_TOMORROW : null),
    },
    'sensor.price_quarter': {
      entity_id: 'sensor.price_quarter',
      state: String(TODAY[hour]),
      attributes: {
        unit_of_measurement: '€/kWh',
        prices: quarters(TODAY, midnight).concat(
          tomorrow ? quarters(TOMORROW, midnight + 86400000) : [],
        ),
      },
    },
    'sensor.solar_forecast_today': {
      entity_id: 'sensor.solar_forecast_today',
      state: '14.2',
      attributes: { unit_of_measurement: 'kWh' },
    },
    'sensor.solar_forecast_tomorrow': {
      entity_id: 'sensor.solar_forecast_tomorrow',
      state: '16.8',
      attributes: { unit_of_measurement: 'kWh' },
    },
    'sensor.home_power': {
      entity_id: 'sensor.home_power',
      state: '1240',
      attributes: { unit_of_measurement: 'W' },
    },
    'sensor.grid_import_energy_today': {
      entity_id: 'sensor.grid_import_energy_today',
      state: (hour * 0.62 + 1.1).toFixed(3),
      attributes: { unit_of_measurement: 'kWh' },
    },
    'sun.sun': {
      entity_id: 'sun.sun',
      state: 'above_horizon',
      attributes: {
        next_rising: new Date(midnight + 86400000 + 8.4 * 3600000).toISOString(),
        next_setting: new Date(midnight + 17.9 * 3600000).toISOString(),
      },
    },
  };
  const hass = {
    states,
    locale: { language },
    language,
    config: { time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone, currency: 'EUR' },
    themes: { darkMode: dark },
    user: { is_admin: true },
    callWS: async (msg) => {
      window.__ws = (window.__ws || 0) + 1;
      if (msg.type === 'history/history_during_period') {
        const out = {};
        for (const id of msg.entity_ids) {
          if (id === 'sensor.grid_import_energy_today') {
            out[id] = [];
            for (let h = 0; h <= hour; h++)
              out[id].push({ s: (h * 0.62).toFixed(3), lu: (midnight + h * 3600000) / 1000 });
          } else out[id] = [];
        }
        return out;
      }
      if (msg.type === 'recorder/statistics_during_period') {
        const out = {};
        const start = Date.parse(msg.start_time);
        const hours = Math.max(0, Math.floor((Date.now() - start) / 3600000));
        // Like the recorder: day and month periods aggregate the hourly rows.
        const bucket = (t) => {
          const d = new Date(t);
          if (msg.period === 'month') return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
          if (msg.period === 'day')
            return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
          return t;
        };
        const fold = (rows) => {
          const by = new Map();
          for (const r of rows) {
            const k = bucket(r.start);
            const b = by.get(k) || { start: k, sum: 0, n: 0, change: 0 };
            if (r.mean !== undefined) {
              b.sum += r.mean;
              b.n++;
            }
            if (r.change !== undefined) b.change += r.change;
            by.set(k, b);
          }
          return [...by.values()].map((b) =>
            b.n ? { start: b.start, mean: b.sum / b.n } : { start: b.start, change: b.change },
          );
        };
        for (const id of msg.statistic_ids) {
          out[id] = [];
          for (let i = 0; i < hours; i++) {
            const h = new Date(start + i * 3600000).getHours();
            const wobble = 1 + 0.12 * Math.sin(i / 17);
            out[id].push(
              id === 'sensor.grid_import_energy_today'
                ? { start: start + i * 3600000, change: 0.35 + (h > 7 && h < 23 ? 0.4 : 0) }
                : { start: start + i * 3600000, mean: +(TODAY[h] * wobble).toFixed(5) },
            );
          }
          if (msg.period && msg.period !== 'hour') out[id] = fold(out[id]);
        }
        return out;
      }
      return {};
    },
    callApi: async (method, path, data) => {
      (window.__events = window.__events || []).push({ method, path, data });
      return {};
    },
    callService: async (domain, service, data) => {
      (window.__services = window.__services || []).push({ domain, service, data });
    },
  };
  return hass;
}

/** New hass object with a fresh power reading; other entities keep their reference. */
export function nextHass(hass, tick) {
  const power = Math.round(1240 + 380 * Math.sin(tick / 5) + (tick % 7) * 11);
  const energy = hass.states['sensor.grid_import_energy_today'];
  return {
    ...hass,
    states: {
      ...hass.states,
      'sensor.home_power': { ...hass.states['sensor.home_power'], state: String(power) },
      'sensor.grid_import_energy_today':
        tick % 10 === 0
          ? {
              ...energy,
              state: (parseFloat(energy.state) + (power / 1000) * (10 / 3600)).toFixed(4),
            }
          : energy,
    },
  };
}
