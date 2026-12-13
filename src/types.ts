/** Common output of every data adapter: a run of equally spaced prices. */
export interface PriceSeries {
  /** Start of the first slot, epoch milliseconds. */
  start: number;
  resolutionMinutes: number;
  /** Prices in currency per kWh. */
  values: number[];
  currency: string;
  unit: string;
}

/** One local calendar day of prices at a single resolution. */
export interface Day {
  start: number;
  end: number;
  /** Slot length in minutes. */
  res: number;
  /** Price per slot, NaN where unknown. */
  v: number[];
  /** Number of known slots. */
  n: number;
}

export interface HassEntity {
  entity_id?: string;
  state: string;
  attributes: Record<string, any>;
  last_changed?: string;
  last_updated?: string;
}

export interface HomeAssistant {
  states: Record<string, HassEntity>;
  locale?: { language?: string };
  language?: string;
  config?: { time_zone?: string; currency?: string };
  themes?: { darkMode?: boolean };
  user?: { is_admin?: boolean };
  callWS?: <T>(msg: Record<string, any>) => Promise<T>;
  callApi?: <T>(method: string, path: string, data?: Record<string, any>) => Promise<T>;
  callService?: (
    domain: string,
    service: string,
    data?: Record<string, any>,
    target?: Record<string, any>,
  ) => Promise<any>;
}

export type AdapterName = 'pvpc' | 'nordpool' | 'entsoe' | 'epex_spot' | 'tibber' | 'generic';
export type LayoutName = 'full' | 'large' | 'medium_plus' | 'medium' | 'small' | 'chip';

export interface GenericOptions {
  attribute?: string;
  attribute_tomorrow?: string;
  start_key?: string;
  price_key?: string;
  /** Resolution in minutes for plain number arrays. */
  resolution?: number;
}

export interface Appliance {
  name: string;
  icon?: string;
  /** Run time in minutes. */
  duration: number;
  contiguous?: boolean;
  earliest?: string;
  latest?: string;
  use_solar?: boolean;
  energy_kwh?: number;
  /** input_datetime filled by the Schedule button. */
  schedule_entity?: string;
  /** Service called by the Schedule button with the window as data. */
  schedule_action?: string | ScheduleAction;
}

export interface ScheduleAction {
  /** Service as domain.service, for example script.turn_on. */
  action: string;
  target?: Record<string, any>;
  data?: Record<string, any>;
}

export interface FixedTariff {
  energy_price: number;
  label?: string;
}

export interface CardConfig {
  type?: string;
  entity: string;
  adapter: AdapterName;
  generic?: GenericOptions;
  entity_injection?: string;
  injection_adapter?: AdapterName;
  injection_generic?: GenericOptions;
  title?: string;
  layout: 'auto' | LayoutName;
  kind: 'price' | 'injection';
  default_view: 'bars' | 'dial';
  extremes: boolean;
  extremes_resolution: 'slot' | 'hour' | 'both';
  today_scope: 'full_day' | 'remaining';
  publish_time: string;
  tariff_periods: '2.0td' | 'none';
  weekends_valley: boolean;
  holidays_valley: boolean;
  holidays: string[];
  style: 'aurora' | 'minimal' | 'blueprint';
  performance_mode: 'auto' | 'full' | 'lite';
  decimals: number;
  display_cents: boolean;
  legend: boolean;
  tooltip: boolean;
  appliances: Appliance[];
  avoid: boolean;
  schedule_event: boolean;
  solar_forecast_today?: string;
  solar_forecast_tomorrow?: string;
  sun_entity: string;
  base_load_w: number;
  summary: boolean;
  power_entity?: string;
  energy_entity?: string;
  export_energy_entity?: string;
  fixed_tariff?: FixedTariff;
  heatmap: boolean;
  anomalies: boolean;
  anomaly_k: number;
  tomorrow_alert: boolean;
  tomorrow_event: boolean;
  vibrate: boolean;
}
