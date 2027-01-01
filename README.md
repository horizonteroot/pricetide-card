<p align="center"><img src="assets/banner.png" alt="PriceTide. Know the price. Pick the moment." width="100%"></p>

# PriceTide

[![Marketplace](https://img.shields.io/badge/Marketplace-Home%20Assistant-41BDF5.svg)](#installation)
[![CI](https://github.com/horizonteroot/pricetide-card/actions/workflows/ci.yml/badge.svg)](https://github.com/horizonteroot/pricetide-card/actions/workflows/ci.yml)
[![Validate](https://github.com/horizonteroot/pricetide-card/actions/workflows/validate.yml/badge.svg)](https://github.com/horizonteroot/pricetide-card/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Electricity price card for Home Assistant. A 48-hour price timeline and a 24-hour dial with the cheapest and most expensive times of today and tomorrow, the best moment to run each appliance, and layouts that adapt from a wall tablet to a desktop dashboard.

PVPC first, multi-provider, extremely light.

![PriceTide on a desktop dashboard](docs/images/preview.png)

## Features

- **Today and tomorrow at a glance.** Cheapest and most expensive price of each day with its time. With quarter-hourly prices it shows the exact slot and the best full hour.
- **A sentence instead of a table.** "Cheap until 08:00", "Peak starts in 28 min", "Tomorrow is 12 % cheaper", in English and Spanish.
- **Two charts, one tap.** 48-hour bars or a 24-hour dial, switched on the card and remembered per device.
- **Best times for your appliances.** Any number of appliances, in one go or split, with time limits, the saving versus running now, hours to avoid and an optional Schedule button.
- **Solar aware.** Effective price with your production forecast, and solar hours marked on the chart.
- **Spending.** Cost per hour right now, today's cost and off-peak share, tomorrow versus today and versus the last 7 days, and a comparison with a fixed tariff.
- **Weekly heat map.** 7 × 24 cells with the hourly mean, loaded on demand.
- **Moments that matter.** A notice when tomorrow's prices arrive, price spikes and unusually cheap slots.
- **Six layouts.** From a one-row chip to a full desktop panel, picked automatically from the size of the card.
- **Multi-provider.** PVPC, Nord Pool, ENTSO-e, EPEX Spot, Tibber and a generic adapter. Hourly or quarter-hourly, 23- and 25-hour days.
- **Light.** One file under 20 KB (gzip) for the card. Appliances, the dial, the heat map and the editor are separate files loaded only when used. No continuous animation, no timers while hidden. See [Performance](#performance).
- **Visual editor** for every option, with an importer for pvpc-hourly-pricing-card.

| Dial                               | Tomorrow's prices arriving                                       |
| ---------------------------------- | ---------------------------------------------------------------- |
| ![Dial view](docs/images/dial.png) | ![Notice when tomorrow's prices arrive](docs/images/arrival.png) |

## Requirements

Home Assistant 2024.11 or newer.

<!-- ha-marketplace:exclude-start -->

## Installation

### Marketplace (Home Assistant 2026.11 or newer)

[![Open your Home Assistant instance and open this repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=horizonteroot&repository=pricetide-card&category=plugin)

The button opens the repository in the Marketplace of your own Home Assistant instance. For now PriceTide is added as a custom repository, which needs an administrator account and GitHub connected in the Marketplace.

1. Press the button, confirm that you want to add the repository and press **Install**.
2. Reload the browser when the installation ends.

Without the button: open **Settings > Marketplace > Add from link** and paste `https://github.com/horizonteroot/pricetide-card`.

### HACS (Home Assistant before 2026.11)

1. Open HACS, then the three-dot menu, then **Custom repositories**.
2. Add `https://github.com/horizonteroot/pricetide-card` with the type **Dashboard**.
3. Search for **PriceTide**, download it and reload the browser.

Both the Marketplace and HACS install the latest release. The resource is added for you: the Marketplace adds it as `/local/community/pricetide-card/pricetide-card.js`, and HACS, before Home Assistant 2026.11, as `/hacsfiles/pricetide-card/pricetide-card.js`.

### Manual

Copy every file of `dist/` to `config/www/pricetide-card/` and add `/local/pricetide-card/pricetide-card.js` as a dashboard resource of type **JavaScript module**. The files must stay together: the card loads the other ones from its own folder.

<!-- ha-marketplace:exclude-end -->

## Configuration

Add the card from the dashboard editor (search for "PriceTide") or in YAML. Minimal configuration, with the PVPC sensor of the Home Assistant core integration:

```yaml
type: custom:pricetide-card
entity: sensor.esios_pvpc
```

Full desktop panel with four appliances:

```yaml
type: custom:pricetide-card
entity: sensor.esios_pvpc
entity_injection: sensor.esios_injection_price
layout: full
solar_forecast_today: sensor.energy_production_today
solar_forecast_tomorrow: sensor.energy_production_tomorrow
power_entity: sensor.home_power
energy_entity: sensor.grid_import_today
fixed_tariff:
  energy_price: 0.139
  label: Fixed 24h
heatmap: true
appliances:
  - name: EV charger
    icon: mdi:ev-station
    duration: 240
    energy_kwh: 28
    earliest: '22:00'
    latest: '08:00'
    schedule_action:
      action: script.turn_on
      target:
        entity_id: script.schedule_ev_charge
  - name: Water heater
    icon: mdi:water-boiler
    duration: 120
    energy_kwh: 3
    use_solar: true
  - name: Dishwasher
    icon: mdi:dishwasher
    duration: 60
    energy_kwh: 1.2
  - name: Pool pump
    icon: mdi:pool
    duration: 240
    energy_kwh: 3
    contiguous: false
    use_solar: true
grid_options:
  columns: full
  rows: 12
```

Every option is described in [docs/configuration.md](docs/configuration.md).

## Layouts

`layout: auto` (default) picks one from the size of the card and re-evaluates when the card is resized. In a sections dashboard the sizes below are the recommended ones.

| Layout        | Grid (columns × rows) | What it shows                                                                           |
| ------------- | --------------------- | --------------------------------------------------------------------------------------- |
| `full`        | 12 × 12, or a panel   | Everything: headline, extremes, chart, appliances, spending, heat map                   |
| `large`       | 12 × 7                | Headline, extremes, chart and legend; best times on tap                                 |
| `medium_plus` | 12 × 4                | Compact headline, the four extremes and the chart                                       |
| `medium`      | 12 × 2                | Current price and the four extremes                                                     |
| `small`       | 6 × 2                 | Current price (or surplus price with `kind: injection`), its level and the next extreme |
| `chip`        | 6 × 1                 | Current price and trend                                                                 |

<img src="docs/images/sizes.png" alt="large, medium_plus, medium and two small cards at real scale" width="432">

On phones (cards narrower than 400 px) `full` becomes a single column with the appliances behind "Show more", and every control is at least 44 px tall.

### Wall tablet

A column that works well on a wall tablet: one `medium_plus` card with two `small` cards below, one for the price and one for the surplus price.

<img src="docs/images/tablet.png" alt="Tablet column: medium_plus and two small cards" width="432">

In a sections dashboard, add the three cards directly to the section (these are the entries of the section's `cards:` list). Do not wrap them in a `type: grid` card: inside it `grid_options` is ignored.

```yaml
- type: custom:pricetide-card
  entity: sensor.esios_pvpc
  entity_injection: sensor.esios_injection_price
  layout: medium_plus
  grid_options:
    columns: 12
    rows: 4
- type: custom:pricetide-card
  entity: sensor.esios_pvpc
  entity_injection: sensor.esios_injection_price
  layout: small
  kind: price
  grid_options:
    columns: 6
    rows: 2
- type: custom:pricetide-card
  entity: sensor.esios_pvpc
  entity_injection: sensor.esios_injection_price
  layout: small
  kind: injection
  grid_options:
    columns: 6
    rows: 2
```

## Main options

| Option                | Default    | Description                                                               |
| --------------------- | ---------- | ------------------------------------------------------------------------- |
| `entity`              | required   | Price sensor                                                              |
| `adapter`             | `pvpc`     | `pvpc`, `nordpool`, `entsoe`, `epex_spot`, `tibber` or `generic`          |
| `entity_injection`    |            | Surplus (injection) price sensor                                          |
| `layout`              | `auto`     | `auto`, `full`, `large`, `medium_plus`, `medium`, `small` or `chip`       |
| `default_view`        | `bars`     | `bars` or `dial`                                                          |
| `extremes_resolution` | `both`     | `slot`, `hour` or `both`, for quarter-hourly prices                       |
| `today_scope`         | `full_day` | `full_day` or `remaining` (extremes of the hours still to come)           |
| `publish_time`        | `20:30`    | When tomorrow's prices usually arrive, for the countdown                  |
| `appliances`          | `[]`       | List of appliances, see [configuration](docs/configuration.md#appliances) |
| `fixed_tariff`        |            | `energy_price` and `label` of a fixed tariff to compare with              |
| `heatmap`             | `false`    | Weekly heat map (full layout)                                             |
| `style`               | `aurora`   | `aurora`, `minimal` or `blueprint`                                        |
| `performance_mode`    | `auto`     | `auto`, `full` or `lite`                                                  |

The complete list, with the spending, solar, anomaly and alert options, is in [docs/configuration.md](docs/configuration.md).

## Providers

| Adapter     | Source                                                                    |
| ----------- | ------------------------------------------------------------------------- |
| `pvpc`      | Home Assistant core integration "Spain electricity hourly pricing (PVPC)" |
| `nordpool`  | Nord Pool                                                                 |
| `entsoe`    | ENTSO-e Transparency Platform                                             |
| `epex_spot` | EPEX Spot                                                                 |
| `tibber`    | Tibber price sensors that expose lists                                    |
| `generic`   | Any sensor with a list of prices in an attribute                          |

Attributes, units and the generic adapter are documented in [docs/data-sources.md](docs/data-sources.md).

When you add a card from an entity, Home Assistant suggests PriceTide for the PVPC sensor and for Nord Pool, ENTSO-e and EPEX Spot price sensors, with the adapter already set. Tibber and generic sensors are configured by hand.

## Scheduling an appliance

Each appliance row can show a **Schedule** button. There are three ways to act on it, and they can be combined:

| Way    | Option                        | What it does                                                     | Works for      |
| ------ | ----------------------------- | ---------------------------------------------------------------- | -------------- |
| Helper | `schedule_entity` (appliance) | Writes the start of the best window to an `input_datetime`       | Every user     |
| Action | `schedule_action` (appliance) | Calls a service with `appliance`, `start`, `end` and `avg_price` | Every user     |
| Event  | `schedule_event: true` (card) | Fires `pricetide_window_selected` with the same four values      | Administrators |

Wall tablets usually run with a normal user: use the helper or the action there. Firing an event from a card goes through the Home Assistant REST API, which only administrators may use.

### Helper

```yaml
appliances:
  - name: Dishwasher
    duration: 60
    schedule_entity: input_datetime.dishwasher_start
```

The automation is a plain time trigger:

```yaml
automation:
  - alias: Start the dishwasher at the scheduled time
    triggers:
      - trigger: time
        at: input_datetime.dishwasher_start
    actions:
      - action: switch.turn_on
        target:
          entity_id: switch.dishwasher
```

### Action

```yaml
appliances:
  - name: Dishwasher
    duration: 60
    schedule_action:
      action: script.turn_on
      target:
        entity_id: script.schedule_appliance
```

With `script.turn_on` the four values arrive as script variables. `start` and `end` are ISO 8601 timestamps:

```yaml
script:
  schedule_appliance:
    sequence:
      - action: notify.notify
        data:
          message: >-
            {{ appliance }} will run at
            {{ as_timestamp(start) | timestamp_custom('%H:%M') }}
            ({{ avg_price }} €/kWh)
      - wait_template: '{{ now() >= as_datetime(start) }}'
      - action: switch.turn_on
        target:
          entity_id: switch.dishwasher
```

Any other service receives the four values merged into its `data`. The short form `schedule_action: script.schedule_appliance` calls the script directly with them as fields.

### Event

```yaml
schedule_event: true
```

```yaml
automation:
  - alias: Announce the chosen window
    triggers:
      - trigger: event
        event_type: pricetide_window_selected
    actions:
      - action: notify.notify
        data:
          message: >-
            {{ trigger.event.data.appliance }} will run at
            {{ as_timestamp(trigger.event.data.start) | timestamp_custom('%H:%M') }}
            ({{ trigger.event.data.avg_price }} €/kWh)
```

## Migrating from pvpc-hourly-pricing-card

PriceTide reads the same PVPC sensor, so migrating is a matter of replacing the card:

```yaml
# Before
type: custom:pvpc-hourly-pricing-card
entity: sensor.esios_pvpc

# After
type: custom:pricetide-card
entity: sensor.esios_pvpc
```

The visual editor has an **Import from pvpc-hourly-pricing-card** section: paste the YAML of your old card (or of the whole view) and it proposes the new configuration.

A common setup is a swipe card with two price cards (consumption and surplus), often followed by an ApexCharts card with the hourly prices. Replace all of it with the tablet column above: two `small` cards side by side show both prices at once with no swiping, and the `medium_plus` card on top gives the 48-hour chart that ApexCharts was drawing. The importer proposes the two `small` cards when it finds two legacy cards in the pasted YAML.

## Performance

PriceTide is built for wall tablets that stay on all day:

- Only `transform` and `opacity` are animated. No blur, shadows, filters or gradients.
- Nothing animates continuously. One shared minute timer moves the "now" marker, and it stops while the card is off screen or the tab is hidden.
- A Home Assistant update that does not touch the configured entities takes a fraction of a microsecond and renders nothing.
- The main thread stays almost idle: well under 1 % busy on a wall tablet column with the CPU throttled 4×.
- At most 300 DOM nodes in the largest layout; bars are drawn as one path per colour.
- `performance_mode: auto` switches to `lite` on modest hardware (reduced motion, 4 cores or fewer, 2 GB or less, data saver, or long tasks during the first minute).

Every push runs a calculation benchmark and a Chromium test with the CPU throttled 4×. The budgets and the measured figures are in [docs/performance.md](docs/performance.md).

## Development

```bash
pnpm install
pnpm build      # dist/
pnpm test       # unit tests
pnpm bench      # calculation benchmark
pnpm perf       # Chromium performance test, CPU 4x slower
pnpm layout     # browser test: no text overlaps or leaves its box
pnpm size       # size budgets
pnpm demo       # demo page with mock data
pnpm assets     # regenerate the icon, the banner and docs/images
```

## Credits

Inspired by pvpc-hourly-pricing-card by danimart1991. PriceTide is written from scratch and shares no code with it.

## License

[MIT](LICENSE)
