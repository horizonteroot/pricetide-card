// Visual editor, loaded only when the dashboard opens it. Built on ha-form;
// the layout picker, the appliance list and the importer are custom.

import type { Appliance, CardConfig, HomeAssistant } from '../types';
import { editor as en } from '../translations/en.json';
import { editor as es } from '../translations/es.json';
import { convertLegacy, toYaml } from '../import-legacy';

interface Api {
  html: (strings: TemplateStringsArray, ...values: unknown[]) => unknown;
  nothing: unknown;
  render: (value: unknown, container: HTMLElement | ShadowRoot) => unknown;
}

type Schema = Record<string, any>;

const DICT: Record<string, Record<string, string>> = { en, es };
const ADAPTERS = ['pvpc', 'nordpool', 'entsoe', 'epex_spot', 'tibber', 'generic'];
/** Layouts with their recommended grid size (columns x rows) and a miniature. */
export const LAYOUTS: [string, string, string][] = [
  ['auto', '', 'M3 3h18v14H3z'],
  ['full', '12 × 12', 'M3 2h18v20H3zM5 4h5v3H5zM5 9h14v6H5zM5 17h14v3H5z'],
  ['large', '12 × 7', 'M3 4h18v16H3zM5 6h5v3H5zM5 11h14v7H5z'],
  ['medium_plus', '12 × 4', 'M3 7h18v10H3zM5 9h4v2H5zM5 12h14v3H5z'],
  ['medium', '12 × 2', 'M3 9h18v6H3zM5 10.500h4v3H5zM11 10.500h8v3h-8z'],
  ['small', '6 × 2', 'M7 9h10v6H7zM9 10.500h6v3H9z'],
  ['chip', '', 'M6 10h12v4H6z'],
];

const entity = (domain = 'sensor'): Schema => ({ entity: { domain } });
const BOOL = { boolean: {} };
const TEXT = { text: {} };
const number = (min: number, max: number, step: number): Schema => ({
  number: { min, max, step, mode: 'box' },
});

const css = `
  details {
    margin-bottom: 8px;
    border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.3));
    border-radius: 10px;
  }
  summary {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 0 12px;
    font-weight: 600;
    cursor: pointer;
  }
  summary span {
    flex: 1;
  }
  .body {
    padding: 0 12px 12px;
  }
  .thumbs {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: 8px;
    margin-bottom: 12px;
  }
  button {
    min-width: 44px;
    min-height: 44px;
    padding: 4px 10px;
    border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.3));
    border-radius: 8px;
    background: none;
    color: var(--primary-text-color);
    font: inherit;
    cursor: pointer;
  }
  button[aria-pressed='true'] {
    border-color: var(--primary-color);
    color: var(--primary-color);
  }
  button:disabled {
    opacity: 0.35;
  }
  .thumbs svg {
    display: block;
    width: 48px;
    height: 48px;
    margin: 0 auto;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.2;
  }
  .thumbs small,
  p {
    display: block;
    font-size: 12px;
    color: var(--secondary-text-color);
  }
  textarea {
    box-sizing: border-box;
    width: 100%;
    min-height: 110px;
    font-family: monospace;
  }
  pre {
    overflow: auto;
    padding: 8px;
    border-radius: 8px;
    background: rgba(128, 128, 128, 0.15);
    font-size: 12px;
  }
`;

export default function create(api: Api): void {
  const { html, nothing, render } = api;
  if (customElements.get('pricetide-card-editor')) return;

  class Editor extends HTMLElement {
    private _config: Partial<CardConfig> = {};
    private _hass?: HomeAssistant;
    private _open = 'source';
    private _import: { text?: string; note?: string; yaml?: string } = {};

    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
    }

    setConfig(config: Partial<CardConfig>): void {
      this._config = config;
      this._draw();
    }

    set hass(hass: HomeAssistant) {
      const first = !this._hass;
      this._hass = hass;
      if (first) this._draw();
      else this.shadowRoot!.querySelectorAll('ha-form').forEach((f: any) => (f.hass = hass));
    }

    private get _lang(): string {
      const h = this._hass;
      return ((h && ((h.locale && h.locale.language) || h.language)) || 'en').slice(0, 2) === 'es'
        ? 'es'
        : 'en';
    }

    private _t = (key: string): string =>
      (DICT[this._lang] || en)[key] || (en as Record<string, string>)[key] || '';

    private _emit(config: Partial<CardConfig>): void {
      // Drop empty values so the YAML stays small.
      const clean: Record<string, any> = {};
      for (const [k, v] of Object.entries(config))
        if (
          v !== '' &&
          v !== undefined &&
          v !== null &&
          !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)
        )
          clean[k] = v;
      this._config = clean;
      this.dispatchEvent(
        new CustomEvent('config-changed', {
          detail: { config: clean },
          bubbles: true,
          composed: true,
        }),
      );
      this._draw();
    }

    private _select(name: string, options: string[]): Schema {
      return {
        name,
        selector: {
          select: {
            mode: 'dropdown',
            options: options.map((value) => ({ value, label: this._t('opt_' + value) })),
          },
        },
      };
    }

    private _form(
      schema: Schema[],
      data: Record<string, any>,
      onChange: (value: Record<string, any>) => void,
    ): unknown {
      return html`<ha-form
        .hass=${this._hass}
        .data=${data}
        .schema=${schema}
        .computeLabel=${(s: Schema) => this._t(s.name) || s.name}
        .computeHelper=${(s: Schema) => this._t(s.name + '_h') || undefined}
        @value-changed=${(ev: CustomEvent) => {
          ev.stopPropagation();
          onChange(ev.detail.value);
        }}
      ></ha-form>`;
    }

    private _section(id: string, content: unknown): unknown {
      return html`<details
        ?open=${this._open === id}
        @toggle=${(ev: Event) => {
          const el = ev.target as HTMLDetailsElement;
          if (el.open) this._open = id;
          else if (this._open === id) this._open = '';
        }}
      >
        <summary><span>${this._t('sec_' + id)}</span></summary>
        <div class="body">${this._open === id ? content : nothing}</div>
      </details>`;
    }

    private _fields(id: string, schema: Schema[]): unknown {
      const c = this._config as Record<string, any>;
      const data = { ...c, holidays: (c.holidays || []).join(', ') };
      return this._section(
        id,
        this._form(schema, data, (value) => {
          const next = { ...c, ...value };
          if (typeof next.holidays === 'string')
            next.holidays = next.holidays
              .split(',')
              .map((x: string) => x.trim())
              .filter(Boolean);
          if (!next.holidays || !next.holidays.length) delete next.holidays;
          this._emit(next);
        }),
      );
    }

    private _layout(): unknown {
      const c = this._config;
      const current = c.layout || 'auto';
      return this._section(
        'layout',
        html`<div class="thumbs">
            ${LAYOUTS.map(
              ([name, size, d]) =>
                html`<button
                  aria-pressed=${current === name ? 'true' : 'false'}
                  @click=${() => this._emit({ ...c, layout: name as any })}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${d} /></svg>
                  ${this._t('opt_' + name)}<small>${size}</small>
                </button>`,
            )}
          </div>
          ${this._form(
            [this._select('kind', ['price', 'injection']), { name: 'title', selector: TEXT }],
            c,
            (value) => this._emit({ ...c, ...value }),
          )}`,
      );
    }

    private _appliances(): unknown {
      const c = this._config;
      const list: Appliance[] = c.appliances || [];
      const set = (next: Appliance[]): void => this._emit({ ...c, appliances: next });
      const move = (i: number, by: number): void => {
        const next = list.slice();
        next.splice(i + by, 0, next.splice(i, 1)[0]);
        set(next);
      };
      const schema: Schema[] = [
        { name: 'name', required: true, selector: TEXT },
        { name: 'icon', selector: { icon: {} } },
        { name: 'duration', required: true, selector: number(15, 1440, 15) },
        { name: 'contiguous', selector: BOOL },
        { name: 'earliest', selector: { time: {} } },
        { name: 'latest', selector: { time: {} } },
        { name: 'use_solar', selector: BOOL },
        { name: 'energy_kwh', selector: number(0, 200, 0.1) },
        { name: 'schedule_entity', selector: entity('input_datetime') },
        { name: 'schedule_action', selector: { object: {} } },
      ];
      const btn = (label: string, text: string, fn: () => void, off = false): unknown =>
        html`<button
          title=${this._t(label)}
          aria-label=${this._t(label)}
          ?disabled=${off}
          @click=${(ev: Event) => {
            ev.preventDefault();
            fn();
          }}
        >
          ${text}
        </button>`;
      return this._section(
        'appliances',
        html`${list.map(
            (a, i) =>
              html`<details>
                <summary>
                  <span>${a.name || this._t('new_appliance')}</span>
                  ${btn('up', '↑', () => move(i, -1), !i)}${btn('down', '↓', () => move(i, 1), i === list.length - 1)}
                  ${btn('duplicate', '⧉', () => set([...list.slice(0, i + 1), { ...a }, ...list.slice(i + 1)]))}
                  ${btn('delete', '✕', () => set(list.filter((_, j) => j !== i)))}
                </summary>
                <div class="body">
                  ${this._form(schema, { contiguous: true, ...a }, (value) => {
                    const item = { ...value } as Record<string, any>;
                    for (const k of Object.keys(item))
                      if (item[k] === '' || item[k] === null) delete item[k];
                    set(list.map((x, j) => (j === i ? (item as Appliance) : x)));
                  })}
                </div>
              </details>`,
          )}
          <p>
            ${btn('add', '+ ' + this._t('add'), () => set([...list, { name: this._t('new_appliance'), duration: 60, contiguous: true }]))}
          </p>
          ${this._form(
            [
              { name: 'avoid', selector: BOOL },
              { name: 'schedule_event', selector: BOOL },
            ],
            { avoid: true, ...c },
            (value) => this._emit({ ...c, ...value }),
          )}`,
      );
    }

    private _importer(): unknown {
      const im = this._import;
      return this._section(
        'import',
        html`<p>${this._t('import_h')}</p>
          <textarea
            aria-label=${this._t('sec_import')}
            .value=${im.text || ''}
            @input=${(ev: Event) => (im.text = (ev.target as HTMLTextAreaElement).value)}
          ></textarea>
          <p>
            <button
              @click=${() => {
                const out = convertLegacy(im.text || '');
                im.yaml = out.length > 1 ? toYaml(out) : '';
                im.note = this._t(
                  !out.length ? 'import_none' : out.length > 1 ? 'import_two' : 'import_done',
                );
                if (out.length) this._emit({ ...out[0] });
                else this._draw();
              }}
            >
              ${this._t('convert')}
            </button>
          </p>
          ${im.note ? html`<p role="status">${im.note}</p>` : nothing}${im.yaml ? html`<pre>${im.yaml}</pre>` : nothing}`,
      );
    }

    private _draw(): void {
      if (!this._hass) return;
      const generic: Schema = {
        name: 'generic',
        type: 'expandable',
        title: this._t('generic'),
        schema: [
          { name: 'attribute', selector: TEXT },
          { name: 'attribute_tomorrow', selector: TEXT },
          { name: 'start_key', selector: TEXT },
          { name: 'price_key', selector: TEXT },
          { name: 'resolution', selector: number(5, 1440, 5) },
        ],
      };
      render(
        html`<style>
            ${css}
          </style>
          ${this._fields('source', [
            { name: 'entity', required: true, selector: entity() },
            this._select('adapter', ADAPTERS),
            ...(this._config.adapter === 'generic' ? [generic] : []),
            { name: 'entity_injection', selector: entity() },
            this._select('injection_adapter', ADAPTERS),
          ])}
          ${this._layout()}
          ${this._fields('display', [
            this._select('default_view', ['bars', 'dial']),
            { name: 'decimals', selector: number(0, 5, 1) },
            { name: 'display_cents', selector: BOOL },
            { name: 'legend', selector: BOOL },
            { name: 'tooltip', selector: BOOL },
            this._select('tariff_periods', ['2.0td', 'none']),
            { name: 'weekends_valley', selector: BOOL },
            { name: 'holidays_valley', selector: BOOL },
            { name: 'holidays', selector: TEXT },
          ])}
          ${this._fields('extremes', [
            { name: 'extremes', selector: BOOL },
            this._select('extremes_resolution', ['slot', 'hour', 'both']),
            this._select('today_scope', ['full_day', 'remaining']),
            { name: 'publish_time', selector: TEXT },
          ])}
          ${this._appliances()}
          ${this._fields('solar', [
            { name: 'solar_forecast_today', selector: entity() },
            { name: 'solar_forecast_tomorrow', selector: entity() },
            { name: 'sun_entity', selector: entity('sun') },
            { name: 'base_load_w', selector: number(50, 10000, 50) },
          ])}
          ${this._fields('spending', [
            { name: 'summary', selector: BOOL },
            { name: 'power_entity', selector: entity() },
            { name: 'energy_entity', selector: entity() },
            { name: 'export_energy_entity', selector: entity() },
          ])}
          ${this._fields('fixed', [
            {
              name: 'fixed_tariff',
              type: 'expandable',
              expanded: true,
              title: this._t('fixed_tariff'),
              schema: [
                { name: 'energy_price', selector: number(0, 2, 0.001) },
                { name: 'label', selector: TEXT },
              ],
            },
          ])}
          ${this._fields('heatmap', [{ name: 'heatmap', selector: BOOL }])}
          ${this._fields('anomalies', [
            { name: 'anomalies', selector: BOOL },
            { name: 'anomaly_k', selector: number(1, 10, 0.5) },
          ])}
          ${this._fields('tomorrow', [
            { name: 'tomorrow_alert', selector: BOOL },
            { name: 'tomorrow_event', selector: BOOL },
            { name: 'vibrate', selector: BOOL },
          ])}
          ${this._fields('style', [this._select('style', ['aurora', 'minimal', 'blueprint'])])}
          ${this._fields('performance', [this._select('performance_mode', ['auto', 'full', 'lite'])])}
          ${this._importer()}`,
        this.shadowRoot!,
      );
    }
  }

  customElements.define('pricetide-card-editor', Editor);
}
