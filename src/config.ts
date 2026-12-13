// Configuration defaults and Home Assistant grid sizes.

import type { CardConfig, LayoutName } from './types';

export const DEFAULTS: CardConfig = {
  entity: '',
  adapter: 'pvpc',
  layout: 'auto',
  kind: 'price',
  default_view: 'bars',
  extremes: true,
  extremes_resolution: 'both',
  today_scope: 'full_day',
  publish_time: '20:30',
  tariff_periods: '2.0td',
  weekends_valley: true,
  holidays_valley: true,
  holidays: [],
  style: 'aurora',
  performance_mode: 'auto',
  decimals: 3,
  display_cents: false,
  legend: true,
  tooltip: true,
  appliances: [],
  avoid: true,
  schedule_event: false,
  sun_entity: 'sun.sun',
  base_load_w: 400,
  summary: true,
  heatmap: false,
  anomalies: true,
  anomaly_k: 3,
  tomorrow_alert: true,
  tomorrow_event: false,
  vibrate: false,
};

export function normalize(raw: Partial<CardConfig>): CardConfig {
  if (!raw || !raw.entity) throw new Error('PriceTide: "entity" is required');
  const c = { ...DEFAULTS, ...raw } as CardConfig;
  c.appliances = (raw.appliances || []).filter((a) => a && a.duration > 0);
  c.holidays = raw.holidays || [];
  return c;
}

export interface GridOptions {
  columns: number;
  rows: number;
  min_columns: number;
  min_rows: number;
}

export const GRID: Record<LayoutName, GridOptions> = {
  full: { columns: 12, rows: 12, min_columns: 9, min_rows: 9 },
  large: { columns: 12, rows: 7, min_columns: 9, min_rows: 6 },
  medium_plus: { columns: 12, rows: 4, min_columns: 9, min_rows: 4 },
  medium: { columns: 12, rows: 2, min_columns: 9, min_rows: 2 },
  small: { columns: 6, rows: 2, min_columns: 5, min_rows: 2 },
  chip: { columns: 6, rows: 1, min_columns: 3, min_rows: 1 },
};
