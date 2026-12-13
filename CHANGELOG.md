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
- Calculation benchmark and a Chromium performance test with the CPU throttled 4x, both enforced in CI.
