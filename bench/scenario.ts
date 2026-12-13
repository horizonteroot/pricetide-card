// Worst-case configuration used by the benchmark: quarter-hour prices for two
// days, injection prices and six appliances with every extra enabled.

export const benchConfig = {
  entity: 'sensor.q',
  adapter: 'generic',
  entity_injection: 'sensor.inj',
  injection_adapter: 'generic',
  layout: 'full',
  solar_forecast_today: 'sensor.solar_today',
  solar_forecast_tomorrow: 'sensor.solar_tomorrow',
  power_entity: 'sensor.power',
  energy_entity: 'sensor.energy',
  fixed_tariff: { energy_price: 0.139 },
  heatmap: true,
  anomalies: true,
  appliances: [
    { name: 'EV charger', duration: 240, energy_kwh: 28, earliest: '22:00', latest: '08:00' },
    { name: 'Water heater', duration: 120, energy_kwh: 3, use_solar: true },
    { name: 'Dishwasher', duration: 60, energy_kwh: 1.2 },
    { name: 'Washing machine', duration: 90, energy_kwh: 0.9, use_solar: true },
    { name: 'Pool pump', duration: 240, energy_kwh: 3, contiguous: false, use_solar: true },
    { name: 'Dryer', duration: 90, energy_kwh: 2.2 },
  ],
};

export function benchExtras(
  dayStart: number,
): Record<string, { state: string; attributes: Record<string, any> }> {
  return {
    'sensor.solar_today': { state: '14.2', attributes: { unit_of_measurement: 'kWh' } },
    'sensor.solar_tomorrow': { state: '16.8', attributes: { unit_of_measurement: 'kWh' } },
    'sensor.power': { state: '1240', attributes: { unit_of_measurement: 'W' } },
    'sensor.energy': { state: '9.4', attributes: { unit_of_measurement: 'kWh' } },
    'sun.sun': {
      state: 'above_horizon',
      attributes: {
        next_rising: new Date(dayStart + 32.4 * 3600000).toISOString(),
        next_setting: new Date(dayStart + 17.9 * 3600000).toISOString(),
      },
    },
  };
}
