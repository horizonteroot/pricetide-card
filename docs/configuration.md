# Configuration

Every option can be set from the visual editor. This page lists them as YAML keys with their defaults.

```yaml
type: custom:pricetide-card
entity: sensor.esios_pvpc
```

## Data source

| Option              | Default           | Description                                                                                                |
| ------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------- |
| `entity`            | required          | Sensor whose attributes hold the prices.                                                                   |
| `adapter`           | `pvpc`            | How the prices are read: `pvpc`, `nordpool`, `entsoe`, `epex_spot`, `tibber` or `generic`.                 |
| `generic`           |                   | Options of the generic adapter: `attribute`, `attribute_tomorrow`, `start_key`, `price_key`, `resolution`. |
| `entity_injection`  |                   | Sensor with the price paid for exported energy (surplus). Adds the surplus line and the "Surplus max" row. |
| `injection_adapter` | same as `adapter` | Adapter for the surplus entity.                                                                            |
| `injection_generic` | same as `generic` | Generic options for the surplus entity.                                                                    |

See [data-sources.md](data-sources.md) for the attributes each adapter reads.

## Layout

| Option         | Default | Description                                                                |
| -------------- | ------- | -------------------------------------------------------------------------- |
| `layout`       | `auto`  | `auto`, `full`, `large`, `medium_plus`, `medium`, `small` or `chip`.       |
| `kind`         | `price` | What a `small` card shows: `price` or `injection` (surplus).               |
| `title`        |         | Chart title. Empty: "Today and tomorrow".                                  |
| `default_view` | `bars`  | `bars` or `dial`. Each device remembers the last chart chosen on the card. |

`auto` measures the card and keeps the current layout until the size is 16 px past a threshold, so a card near a boundary does not flicker:

| Card size                                          | Layout                             |
| -------------------------------------------------- | ---------------------------------- |
| Height not fixed by the dashboard (masonry, panel) | `full` (`small` below 300 px wide) |
| Lower than 72 px                                   | `chip`                             |
| Narrower than 300 px                               | `small`                            |
| Lower than 184 px                                  | `medium`                           |
| Lower than 344 px                                  | `medium_plus`                      |
| At least 480 px wide or 620 px tall                | `full`                             |
| Anything else                                      | `large`                            |

Recommended sizes in a sections dashboard (the card reports them as its default grid options; `auto` reports the `medium_plus` size):

| Layout        | Columns × rows | Minimum |
| ------------- | -------------- | ------- |
| `full`        | 12 × 12        | 9 × 9   |
| `large`       | 12 × 7         | 9 × 6   |
| `medium_plus` | 12 × 4         | 9 × 4   |
| `medium`      | 12 × 2         | 9 × 2   |
| `small`       | 6 × 2          | 5 × 2   |
| `chip`        | 6 × 1          | 3 × 1   |

## Display

| Option            | Default | Description                                                                                                                                                    |
| ----------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `decimals`        | `3`     | Decimals of the prices.                                                                                                                                        |
| `display_cents`   | `false` | Show cents per kWh instead of the currency unit.                                                                                                               |
| `legend`          | `true`  | Legend under the chart.                                                                                                                                        |
| `tooltip`         | `true`  | Touch, drag or use the arrow keys on the chart to read time, price, period and effective price. In `full` performance mode dragging also shows a ×3 magnifier. |
| `tariff_periods`  | `2.0td` | Band with the Spanish 2.0TD periods (off-peak, standard, peak). `none` hides it; use that outside Spain.                                                       |
| `weekends_valley` | `true`  | Saturdays and Sundays are off-peak all day.                                                                                                                    |
| `holidays_valley` | `true`  | Spanish national holidays with a fixed date are off-peak all day.                                                                                              |
| `holidays`        | `[]`    | Extra holidays, as `MM-DD` or `YYYY-MM-DD`.                                                                                                                    |

## Extremes

| Option                | Default    | Description                                                                                                                                                |
| --------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `extremes`            | `true`     | Block with the cheapest and most expensive price of today and tomorrow.                                                                                    |
| `extremes_resolution` | `both`     | With quarter-hourly prices: `slot` (exact 15 minutes), `hour` (best 60 minutes in a row) or `both`.                                                        |
| `today_scope`         | `full_day` | `full_day`, or `remaining` to only consider the hours of today still to come.                                                                              |
| `publish_time`        | `20:30`    | Local time when tomorrow's prices usually arrive. Until then the block shows "Tomorrow's prices in ~X h Y min"; after it, "Waiting for tomorrow's prices". |

Ties are shown as "+n" next to the time. Tapping an extreme highlights its slot on the chart.

## Appliances

```yaml
appliances:
  - name: Dishwasher
    icon: mdi:dishwasher
    duration: 60
    energy_kwh: 1.2
    earliest: '22:00'
    latest: '08:00'
    schedule_entity: input_datetime.dishwasher_start
```

| Option            | Default  | Description                                                                                                                                                                                                                                                                                                                                    |
| ----------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`            | required | Name shown on the row.                                                                                                                                                                                                                                                                                                                         |
| `icon`            |          | Icon, for example `mdi:dishwasher`.                                                                                                                                                                                                                                                                                                            |
| `duration`        | required | Run time in minutes, rounded up to the price resolution.                                                                                                                                                                                                                                                                                       |
| `contiguous`      | `true`   | `false` picks the cheapest slots even if they are apart (pool pump).                                                                                                                                                                                                                                                                           |
| `earliest`        |          | Not before this local time (`HH:MM`).                                                                                                                                                                                                                                                                                                          |
| `latest`          |          | Must end by this local time. The range can cross midnight (`22:00` to `08:00`).                                                                                                                                                                                                                                                                |
| `use_solar`       | `false`  | Choose the window with the effective price with solar.                                                                                                                                                                                                                                                                                         |
| `energy_kwh`      |          | Energy of one run. Enables "Save X € vs now".                                                                                                                                                                                                                                                                                                  |
| `schedule_entity` |          | `input_datetime` (with date and time) that the Schedule button fills with the window start.                                                                                                                                                                                                                                                    |
| `schedule_action` |          | Service called by the Schedule button: `action` (`domain.service`), optional `target` and `data`. It receives `appliance`, `start`, `end` (ISO 8601) and `avg_price`, inside `variables` for `script.turn_on` and merged into `data` for any other service. A plain string such as `script.my_script` is the short form. Works for every user. |

Card-level options:

| Option           | Default | Description                                                                                                                                                                                          |
| ---------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `avoid`          | `true`  | "Avoid" row with the most expensive hours ahead.                                                                                                                                                     |
| `schedule_event` | `false` | The Schedule button also fires `pricetide_window_selected` with `appliance`, `start`, `end` (ISO 8601) and `avg_price`. Needs an administrator user; `schedule_entity` and `schedule_action` do not. |

The Schedule button appears when the appliance has a `schedule_entity` or a `schedule_action`, or `schedule_event` is on. The README has an example of each. The windows are searched from now until the end of the known prices.

## Solar

| Option                    | Default   | Description                                                                 |
| ------------------------- | --------- | --------------------------------------------------------------------------- |
| `solar_forecast_today`    |           | Sensor with the production forecast for today, in kWh.                      |
| `solar_forecast_tomorrow` |           | Same for tomorrow.                                                          |
| `sun_entity`              | `sun.sun` | Gives sunrise and sunset.                                                   |
| `base_load_w`             | `400`     | Typical consumption of the house, in W, that solar production covers first. |

The daily forecast is spread between sunrise and sunset as a bell curve. The **effective price** of a slot is the grid price multiplied by the share of the base load that solar does not cover. Slots where solar covers the whole base load are marked on the chart ("Sun, almost free"), and appliances with `use_solar` use the effective price to choose their window.

## Spending

| Option                 | Default | Description                                                                                                                                  |
| ---------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `summary`              | `true`  | Summary blocks in the full layout.                                                                                                           |
| `power_entity`         |         | Grid power in W or kW. Shows "Now X €/h".                                                                                                    |
| `energy_entity`        |         | Energy imported from the grid, in kWh (a daily counter or a total). Shows "Today X € · NN % off-peak" and feeds the fixed tariff comparison. |
| `export_energy_entity` |         | Energy exported to the grid. Its value at the surplus price is shown next to today's cost as compensation.                                   |

Today's cost is tracked per price slot while the card is on screen, stored in the browser and rebuilt from the recorder history when the card loads, so every device shows the same figure.

"Tomorrow −12 % vs today" compares the mean price of both days. "vs 7-day average" uses the long-term statistics of the price entity.

## Fixed tariff

```yaml
fixed_tariff:
  energy_price: 0.139
  label: Fixed 24h
```

Shows what the dynamic tariff has cost compared with a fixed price per kWh, for the current month and the current year. It is always computed hour by hour: the consumption of each hour (`energy_entity`) multiplied by the difference between the price of that hour and the fixed one, so moving consumption to the cheap hours shows up in the figure. The hourly statistics of the current month are requested when the card loads. The months that are over are computed once and remembered in the browser of each device; they are only requested again if the entities or the fixed price change. A negative figure means the dynamic tariff was cheaper. Only the energy term is compared: power term, taxes and other charges are not included, and the tooltip of the block says so. It needs long-term statistics for both the price entity and the energy entity.

## Weekly heat map

| Option    | Default | Description                                                                                      |
| --------- | ------- | ------------------------------------------------------------------------------------------------ |
| `heatmap` | `false` | 7 × 24 cells with the prices of the last seven days and the mean of each hour. Full layout only. |

It is a separate file, loaded the first time it is shown, and reads the long-term statistics of the price entity.

## Anomalies

| Option      | Default | Description                                                                                                         |
| ----------- | ------- | ------------------------------------------------------------------------------------------------------------------- |
| `anomalies` | `true`  | Marks slots far from the usual range as "Price spike" or "Unusually cheap".                                         |
| `anomaly_k` | `3`     | Sensitivity: a slot is anomalous when it is more than `k` times the median absolute deviation away from the median. |

## Tomorrow alert

| Option           | Default | Description                                                                                                                                                                     |
| ---------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tomorrow_alert` | `true`  | Notice on the card for 10 seconds when tomorrow's prices arrive: "Tomorrow: cheapest 0.055 € at 03:15, 12 % cheaper than today".                                                |
| `tomorrow_event` | `false` | Also fires `pricetide_tomorrow_available` with `cheapest_price`, `cheapest_start` and `average`. Only the first visible card of the page fires it. Needs an administrator user. |
| `vibrate`        | `false` | Short vibration when the finger passes over the cheapest slot while inspecting the chart (devices that support it, `full` performance mode).                                    |

## Style

| Option  | Default  | Description                                                                                                    |
| ------- | -------- | -------------------------------------------------------------------------------------------------------------- |
| `style` | `aurora` | `aurora` (tinted blocks), `minimal` (no tints, thin borders) or `blueprint` (monospace type, dashed outlines). |

The card follows the Home Assistant theme: text and background colours, the font and light or dark mode. The five price colours are fixed so they mean the same on every dashboard.

## Performance

| Option             | Default | Description               |
| ------------------ | ------- | ------------------------- |
| `performance_mode` | `auto`  | `full`, `lite` or `auto`. |

`lite` removes animated counters, the magnifier, the arrival animation, view transitions and vibration. `auto` chooses `lite` when the browser asks for reduced motion, the device has 4 cores or fewer or 2 GB of memory or less, data saver is on, or more than three long tasks are seen during the first minute. See [performance.md](performance.md).

## Examples

### Wall tablet column

One `medium_plus` card with a `small` price card and a `small` surplus card below. In a sections dashboard the three cards go directly in the section, not inside a `type: grid` card, where `grid_options` is ignored.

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

### Phone

The default layout is enough: on a narrow screen `full` becomes one column, with the appliances behind "Show more".

```yaml
type: custom:pricetide-card
entity: sensor.esios_pvpc
layout: full
appliances:
  - name: Washing machine
    duration: 90
    energy_kwh: 0.9
  - name: Dishwasher
    duration: 60
    energy_kwh: 1.2
```

### Nord Pool, cents, no Spanish periods

```yaml
type: custom:pricetide-card
entity: sensor.nordpool_kwh_fi_eur
adapter: nordpool
tariff_periods: none
display_cents: true
publish_time: '13:00'
```

### Template sensor with a list of prices

```yaml
type: custom:pricetide-card
entity: sensor.my_prices
adapter: generic
generic:
  attribute: prices
  start_key: start
  price_key: price
tariff_periods: none
```
