# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.1.7]

### Changed

- README: PriceTide is in the Marketplace catalog, so the installation starts by searching for it; the custom repository steps are gone.

### When updating

- Nothing to configure. The card itself does not change.

## [0.1.6]

### Fixed

- With `layout: auto` (the default) the card could stay empty. While it waited for its size it drew nothing at all, not even its style sheet, so its element was an inline box, the browser reported a width of 0 and the layout was never chosen. Seen with the card inside a plain box from 300 to 1200 px wide, in 0.1.4 and 0.1.5. The card is now a block from the first moment, still without drawing a provisional layout, so nothing jumps when the size arrives.

### Added

- Layout test (`pnpm layout`): `layout: auto` at 390, 768 and 1200 px, with a free and with a fixed height, which fails when the card draws nothing; and the full layout at tablet widths (768 and 1024 px), with and without tomorrow's prices.

### When updating

- Nothing to configure. Coming from 0.1.4 or earlier, clear the cache of the browser or of the Home Assistant app once, because those versions requested their files without a version. From 0.1.5 it is not needed.

## [0.1.5]

Ready for Home Assistant 2027.1 and for the Marketplace. The card was reviewed against the source code of the 2027.1 beta, not run on it, and an automated test reproduces how that version hands `hass` to a card. No change was needed.

### Fixed

- The visual editor failed the first time it was opened after loading the page ("el.setConfig is not a function") and worked the second time. The card handed Home Assistant the editor element before the file that defines it had arrived. It now waits for the file.
- A lazy file that failed to load (a network cut, for example) was remembered as failed until the page was reloaded. The next attempt now asks for it again.
- After an update the browser could keep the previous `pricetide-detail.js`, `pricetide-dial.js`, `pricetide-editor.js` or `pricetide-heatmap.js` for up to 31 days and run them with the new main file, which can break the card. The main file now asks for them with its version in the address (`?v=0.1.5`), so every update fetches its own files. The file names do not change.

### Added

- Card picker suggestion: when you add a card from an entity, PriceTide is offered for the PVPC sensor and for Nord Pool, ENTSO-e and EPEX Spot price sensors, already set to the right adapter. It is not offered for anything else.
- `hacs.json` declares Home Assistant 2024.11.0 as the minimum version.
- Test that feeds the card the way Home Assistant 2027.1 does: a new `hass` object on every state change, with a fixed `states`.

### Changed

- The card offered when it is added without an entity prefers the PVPC sensor to the injection, MAG and OMIE sensors of the same integration, which share its price attributes. Without a PVPC sensor it picks a Nord Pool, ENTSO-e or EPEX Spot sensor with its adapter before falling back to `sensor.pvpc`.
- README: installation through the Marketplace (Home Assistant 2026.11 or newer), with HACS for earlier versions. The Marketplace adds the resource as `/local/community/pricetide-card/pricetide-card.js`; HACS keeps `/hacsfiles/pricetide-card/pricetide-card.js`.
- The Validate workflow is named "Marketplace validation".

### When updating

- Nothing to configure. After this update, clear the cache of the browser or of the Home Assistant app once: the files of 0.1.4 were requested without a version and may still be cached. Later updates will not need it.
- With a manual installation, copy every file of `dist/` as usual.

## [0.1.4]

Layout fixes after a test on a phone (about 390 px wide, full layout).

### Fixed

- Extremes on narrow cards: the four cells were laid out in one row and did not fit, so the time ran over the next cell, the titles were cut and the countdown left its cell. Below 560 px of card width they are now a 2 × 2 grid (today on top, tomorrow below), with the full "Tomorrow min" and "Tomorrow max" titles from 360 px. Inside a cell the time goes under the price when both do not fit on one line, and no text can leave its cell. The grid is decided by the style sheet, so it no longer depends on when the card is measured.
- Axis of the 48-hour strip: the labels overlapped ("Today 0006"). The card now measures the labels and shows only the ones that fit with at least 8 px between them: 06 and 18 go first, then 12. "Today 00" and "Tomorrow 00" are always shown.
- A card that was created before its size was known (the dashboard opened a second time) kept the desktop arrangement on a phone until the next price change. The size is now applied as soon as it is reported.
- Large layout on a narrow card (under 400 px): the extremes use the short time ("04h") so that each cell stays on one line, and under 420 px of height the legend gives way to the chart.
- Medium plus and medium layouts at their minimum size: the extremes no longer cut their titles or times.

### Changed

- The dial is now a separate file (`pricetide-dial.js`, 1.8 KB gzip) loaded when "Dial" is pressed, or at start when the dial is the default or remembered view. The main file goes from 19.7 KB to 18.9 KB.
- The time in the extremes cells uses the size of the titles (11 px) in every layout.

### Added

- Layout test in CI (`pnpm layout`): a browser renders the full layout at 360, 390 and 430 px, light and dark, with and without tomorrow's prices, and the other layouts at their minimum size, and checks from the real text boxes that no text overlaps another or leaves its cell.

### When updating

- Nothing to configure. With a manual installation, copy the new `pricetide-dial.js` next to the other files. HACS does it for you.

## [0.1.3]

Adjustments after the first test on a real installation.

### Changed

- While tomorrow's prices are not published, the extremes block shows two dashed "Tomorrow min" and "Tomorrow max" cells in the same grid as today's, with the countdown and the expected time inside. The block has the same size before and after the prices arrive.
- The countdown to tomorrow's prices is shown once. The line under the headline now tells the cheapest time left today instead of repeating it.
- The empty half of the bar chart shows "Tomorrow's prices in ~X h" (or "Waiting for tomorrow's prices") in the secondary colour; the dial shows it along the outer ring when it is large enough.
- Past hours are drawn in a neutral grey of the theme, with their height, instead of being dimmed.
- Dial: in the large layout it uses the whole height of the chart area, and its texts never render below 22 px (price), 12 px (level) and 11 px (hour labels). A label that does not fit at that size is hidden instead of shrunk.

### Fixed

- Appliances whose window needs tomorrow's prices said "No window" before the prices were published. They now say "Waiting for tomorrow's prices" with the expected time; "No window" is kept for a run that can never fit between its limits.

### When updating

- Nothing to configure.

## [0.1.2]

### Changed

- Fixed tariff comparison: the months of the year that are over are computed once from hourly statistics and remembered per device (localStorage). After the first load only the hourly statistics of the current month are requested. Changing the entities or the fixed price starts again.

### Fixed

- Exact fixed tariff calculation: it is computed hour by hour again (price × energy of each hour). The daily and monthly aggregates of 0.1.1 hid the effect of moving consumption to the cheap hours.

### When updating

- Nothing to configure. The first load on each device requests the hourly statistics of the year so far once; later loads only request the current month.

## [0.1.1]

### Added

- `schedule_action` per appliance: the Schedule button calls a service (for example `script.turn_on`) with `appliance`, `start`, `end` and `avg_price`. Unlike the event, it works for users who are not administrators.
- Main-thread breakdown in the performance test (script, style and layout, paint and the rest) with limits that fail the build: 25 % in the full layout in full mode and 15 % in `medium_plus` and the tablet column in lite mode.

### Changed

- Fixed tariff comparison: the year is requested by month and the current month by day instead of a year of hourly statistics (reverted in 0.1.2).
- The hourly statistics request only covers the last 8 days (7-day trend and heat map).
- README images are PNG files.

### Fixed

- Wall tablet example: the three cards go directly in a section, not inside `type: grid`, where `grid_options` is ignored.

### When updating

- Nothing to change in existing configurations.
- If the Schedule button did nothing on a wall tablet, the tablet user is probably not an administrator: add a `schedule_action` or a `schedule_entity` to the appliance instead of relying on `schedule_event`.

## [0.1.0]

First version.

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
- Tooltip on touch, drag and keyboard (arrow keys, Home, End, Escape) with time, price, tariff period and effective price, and a ×3 magnifier while dragging in `full` performance mode.
- Fixed tariff comparison for the current month and year (energy term only) and tomorrow's mean price against today and the last seven days, from one cached long-term statistics request.
- Weekly heat map (7 × 24 cells plus the hourly mean) as a lazy chunk.
- Anomalies: "Price spike" and "Unusually cheap" from the median and the median absolute deviation.
- Notice on the card for 10 seconds when tomorrow's prices arrive, the optional `pricetide_tomorrow_available` event and an optional vibration on the cheapest slot.
- Styles `aurora`, `minimal` and `blueprint`.
- Icon, banner and documentation images generated from the card itself (`pnpm assets`).
- Documentation: configuration, data sources and performance.

### Changed

- Nothing yet.

### Fixed

- Nothing yet.

### When updating

- New installation: add the repository to HACS as a custom repository of type Dashboard, download PriceTide and reload the browser.
- The card is made of several files (`pricetide-card.js` and the `pricetide-*.js` chunks). With a manual installation copy all of them to the same folder.
- HACS follows the `main` branch. After every update clear the browser cache (or reload the companion app's frontend) so the new files are loaded together.
