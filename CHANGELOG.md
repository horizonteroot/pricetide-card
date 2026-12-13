# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Data adapters for PVPC (default), Nord Pool, ENTSO-e, EPEX Spot, Tibber and a configurable generic one. Hourly, quarter-hourly and mixed days, 23- and 25-hour days, and automatic conversion from €/MWh and cents.
- Optional surplus (injection) price entity.
- Extremes block: cheapest and most expensive price of today and tomorrow with their time, the exact slot and the best full hour on quarter-hourly data, tie counting and a countdown to tomorrow's prices.
- Generated headline in English and Spanish.
- 48-hour bar strip coloured by percentile, with the 2.0TD period band, the surplus price line, a "now" marker and a highlight for the selected extreme.
- Performance rules: a single shared minute timer that stops when the card is hidden, updates filtered by entity, memoised calculations, `performance_mode` with automatic detection of modest hardware.
- Price dial: 24-hour clock with today on the inner ring and tomorrow on the outer one, a needle, dots on the cheapest and most expensive slots, and arcs for solar hours and the first appliance window.
- "Bars | Dial" selector on the card, remembered per device.
- Adaptive layouts: `full`, `large`, `medium_plus`, `medium`, `small` (price or surplus) and `chip`, chosen automatically from the card's own size with hysteresis, plus matching grid options.
- Best windows for an unlimited list of appliances (contiguous or split, earliest/latest limits, saving versus running now), hours to avoid and an optional Schedule button (input_datetime and/or event).
- Effective price with solar from a production forecast and a base load.
- Live spending: cost per hour right now and today's cost and off-peak share from a daily energy counter, kept per slot and rebuilt from history.
- Visual editor with every option, layout thumbnails, appliance list management and an importer for pvpc-hourly-pricing-card configurations.
- Lazy chunks: the detail section (appliances, solar, spending) and the editor are separate files loaded on demand.
- Calculation benchmark and a Chromium performance test with the CPU throttled 4x, both enforced in CI.
