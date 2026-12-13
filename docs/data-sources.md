# Data sources

PriceTide reads prices from the attributes of a sensor through an _adapter_. Every adapter produces the same structure:

```ts
interface PriceSeries {
  start: number; // epoch ms of the first slot
  resolutionMinutes: number; // 60, 30, 15...
  values: number[]; // currency per kWh
  currency: string;
  unit: string;
}
```

An entity can yield several series (for example hourly prices for today and quarter-hourly prices for tomorrow). The card then builds one array per local day, at the finest resolution found for that day, so days with 23, 24 or 25 hours and days with 92, 96 or 100 quarter-hours all work.

## PVPC (`adapter: pvpc`, default)

Source: the official [`pvpc_hourly_pricing`](https://www.home-assistant.io/integrations/pvpc_hourly_pricing) integration. What follows was read from the integration code in Home Assistant core (`homeassistant/components/pvpc_hourly_pricing/sensor.py`) and from the library it uses (`esios_api` 4.4.0, `prices.py`), not assumed.

### Entities

| Sensor          | Key         | Enabled by default | Needs an ESIOS API token |
| --------------- | ----------- | ------------------ | ------------------------ |
| PVPC            | `PVPC`      | yes                | no                       |
| Injection Price | `INJECTION` | yes                | yes                      |
| MAG tax         | `MAG`       | no                 | yes                      |
| OMIE Price      | `OMIE`      | no                 | yes                      |

All of them use the unit `€/kWh`, state class `measurement`, and their state is the price of the current hour. The state changes on the hour.

### Attributes

| Attribute                                                                               | Meaning                                                          |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `price_00h` … `price_23h`                                                               | Today's price for each local hour                                |
| `price_02h_d`                                                                           | The repeated 02:00 hour on the 25-hour day (end of summer time)  |
| `price_next_day_00h` … `price_next_day_23h`                                             | Tomorrow's prices. Only present once published (in the evening)  |
| `price_next_day_02h_d`                                                                  | Same as above for tomorrow                                       |
| `min_price`, `min_price_at`                                                             | Today's minimum and its hour (integer)                           |
| `max_price`, `max_price_at`                                                             | Today's maximum and its hour (integer)                           |
| `… (next day)`                                                                          | The same statistics for tomorrow, e.g. `min_price_at (next day)` |
| `price_position`, `price_ratio`                                                         | Rank of the current hour and its position between min and max    |
| `next_better_price`, `hours_to_better_price`, `num_better_prices_ahead`, `next_best_at` | Look-ahead helpers                                               |
| `tariff`, `period`, `next_period`, `hours_to_next_period`, `available_power`            | 2.0TD period data (PVPC sensor only)                             |
| `data_id`, `data_name`                                                                  | ESIOS indicator                                                  |

Facts that matter for the card:

- **Resolution is hourly.** The integration exposes one value per hour. On the 23-hour day the `02h` attribute is simply missing.
- **Tomorrow** appears as `price_next_day_*` when REE publishes it, usually around 20:30 local time.
- **Injection (surplus) prices** come from a separate sensor with exactly the same attribute layout. That sensor only exists when the integration is configured with an API token.
- **Past hours stay available** all day, so the history call is normally not needed with PVPC.

### How the adapter reads it

For each day it walks `price_00h`, `price_01h`, … in order, taking `price_02h_d` right after `price_02h` when present and skipping hours that do not exist. The n-th value found starts n hours after local midnight. This yields 23, 24 or 25 values without any special case. The statistics attributes are ignored: the card computes its own extremes so they behave the same with every adapter.

## Other adapters

These read lists of prices. An entry can be a number or an object; for objects the adapter looks for the start in `start`, `start_time`, `startsAt`, `time`, `datetime` or `from`, the end in `end`, `end_time` or `to`, and the price in `price_per_kwh`, `price_ct_per_kwh`, `price_eur_per_mwh`, `value`, `price` or `total`. When there is no end, the gap to the next entry gives the resolution.

| Adapter     | Attributes read                                                          | Typical integration                    |
| ----------- | ------------------------------------------------------------------------ | -------------------------------------- |
| `nordpool`  | `raw_today` + `raw_tomorrow` (or the `today` / `tomorrow` number arrays) | Nord Pool custom integration           |
| `entsoe`    | `prices` (or `prices_today`) + `prices_tomorrow`                         | ENTSO-e Transparency Platform          |
| `epex_spot` | `data`                                                                   | EPEX Spot                              |
| `tibber`    | `today` + `tomorrow`                                                     | Tibber price sensors that expose lists |
| `generic`   | Configurable, see below                                                  | Anything else, template sensors        |

The attribute layouts of these third-party integrations are taken from their documentation at the time of writing and are not verified against a live installation. If your sensor differs, use `generic`.

### Generic

```yaml
adapter: generic
generic:
  attribute: prices # list for today (or for both days)
  attribute_tomorrow: prices_tomorrow # optional second list
  start_key: start # optional, auto-detected
  price_key: price # optional, auto-detected
  resolution: 15 # minutes, only for plain number arrays
```

- A list of objects needs a start time per entry (any ISO 8601 string).
- A plain array of numbers starts at local midnight (today for `attribute`, tomorrow for `attribute_tomorrow`). Without `resolution`, 23–25 values are read as hourly and 92–100 as quarter-hourly.

## Units

Prices are normalised to currency per kWh. The unit of the entity decides the conversion:

| Unit of the entity                              | Conversion |
| ----------------------------------------------- | ---------- |
| `€/kWh`, `EUR/kWh`                              | none       |
| `€/MWh`, `EUR/MWh`                              | ÷ 1000     |
| `c€/kWh`, `ct/kWh`, `¢/kWh`, `öre/kWh`, `p/kWh` | ÷ 100      |

Set `display_cents: true` to show cents per kWh instead.

## Surplus (injection) price

`entity_injection` goes through the same adapters. `injection_adapter` and `injection_generic` default to the ones of the main entity.

## Past hours

Some sources drop the hours that have already passed. When today has gaps before the current time, the card makes **one** `history/history_during_period` request for the configured entities when it loads, rebuilds the missing slots from the recorded states and keeps the result in memory for the rest of the day.
