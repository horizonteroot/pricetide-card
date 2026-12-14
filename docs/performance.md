# Performance

PriceTide is meant to stay on screen all day on a wall tablet, so performance is treated as a feature with budgets that every push has to meet.

## Rules

- Only `transform` and `opacity` are animated. No `filter`, `backdrop-filter`, blur, glow, shadows or gradients.
- The card root uses CSS containment, and foldable sections use `content-visibility`.
- At most 300 DOM nodes in the worst case (a test checks it). Bars and dial arcs are one path per colour level and day, not one element per slot.
- The structural SVG is only rebuilt when the configuration, the size, the layout or the price series change. Everything else (the "now" marker, the needle, the selection, live figures) is patched by reference.
- `set hass` compares the state objects of the configured entities by reference and returns at once when none changed.
- Calculations are memoised by the signature of the series and by the current slot.
- Layout is only read inside a `ResizeObserver`.
- One shared minute-aligned timer and one shared `requestAnimationFrame` loop for every card on the page. Both stop when nothing needs them, when the card is off screen (`IntersectionObserver`) or when the tab is hidden, and are released in `disconnectedCallback`.
- The `small`, `medium`, `medium_plus` and `chip` layouts have no continuous animation in any mode.
- No modern CSS that old tablets lack: no `oklch`, `color-mix`, `:has`, nesting or container queries. Target: Chrome/WebView 90+ and Safari 14+.

## Performance mode

`performance_mode: auto` (default) resolves to `lite` when any of these is true, and to `full` otherwise:

- the browser asks for reduced motion,
- `navigator.hardwareConcurrency` is 4 or less,
- `navigator.deviceMemory` is 2 or less,
- data saver is on,
- more than three long tasks are observed during the first minute.

`lite` removes animated counters, the ×3 magnifier, the arrival animation, the fade between charts and vibration. The content is the same.

## Size

| File                   | Loaded                                   | Budget (gzip) | Size (gzip) |
| ---------------------- | ---------------------------------------- | ------------- | ----------- |
| `pricetide-card.js`    | Always                                   | 20 KB         | 18.89 KB    |
| `pricetide-detail.js`  | Full layout, or first touch on the chart | 15 KB         | 8.94 KB     |
| `pricetide-dial.js`    | Dial view shown or "Dial" pressed        | 15 KB         | 1.82 KB     |
| `pricetide-heatmap.js` | Full layout with `heatmap: true`         | 15 KB         | 1.96 KB     |
| `pricetide-editor.js`  | When the visual editor opens             | 15 KB         | 8.17 KB     |

Chunks never import the main file: they receive what they need from it when they load. `pnpm size` enforces the budgets and that rule.

## Calculation benchmark

`pnpm bench`, on the development machine (the CI job summary has the figures of each run):

| Measure                                                                                          | Budget   | Result    |
| ------------------------------------------------------------------------------------------------ | -------- | --------- |
| Full recalculation: 2 days × 96 slots, surplus prices, solar, 6 appliances, statistics, heat map | < 2 ms   | 0.49 ms   |
| `hass` update that does not touch the card                                                       | < 0.3 ms | 0.0002 ms |

## Browser test

`pnpm perf` runs the demo page in Chromium with the CPU throttled 4× for 30 seconds per run, while a mock `hass` object is replaced once per second like on a busy dashboard. Three scenes are measured in three modes each: `full`, `lite` and hidden (the card scrolled off screen).

- **full**: the full layout at 1200 px with six appliances, solar, spending, fixed tariff and heat map.
- **medium_plus**: one 12 × 4 card (400 × 248 px).
- **tablet**: the wall tablet column, one `medium_plus` and two `small` cards.

Budgets: no long tasks, main thread busy at most 25 % of the run in the full scene in full mode and 15 % in `medium_plus` and the tablet column in lite mode, script time at most 2 % of the run, heap within ±2 MB, at least 55 fps while something animates (full mode), and no timers or frames while hidden.

Measured with Chrome on the development machine, CPU 4× slower:

| Scene       | Mode   | Main thread % | Script % | Style/layout % | Paint and rest % | Long tasks | Memory (MB) | fps | Timers | Frames | Nodes |
| ----------- | ------ | ------------- | -------- | -------------- | ---------------- | ---------- | ----------- | --- | ------ | ------ | ----- |
| full        | full   | 2.81          | 0.165    | 0.666          | 1.975            | 0          | 0.086       | 60  | 1      | 778    | 206   |
| full        | lite   | 0.3           | 0.037    | 0.088          | 0.173            | 0          | 0.075       | –   | 0      | 0      | 195   |
| full        | hidden | 0.05          | 0.003    | 0              | 0.051            | 0          | 0.035       | –   | 0      | 0      | 195   |
| medium_plus | full   | 0.07          | 0.004    | 0              | 0.062            | 0          | 0.036       | 60  | 1      | 0      | 66    |
| medium_plus | lite   | 0.05          | 0.002    | 0              | 0.047            | 0          | 0.033       | –   | 0      | 0      | 75    |
| medium_plus | hidden | 0.04          | 0.003    | 0              | 0.042            | 0          | 0.033       | –   | 0      | 0      | 75    |
| tablet      | full   | 0.05          | 0.002    | 0              | 0.053            | 0          | 0.033       | 60  | 0      | 0      | 59    |
| tablet      | lite   | 0.06          | 0.009    | 0              | 0.054            | 0          | 0.048       | –   | 1      | 0      | 68    |
| tablet      | hidden | 0.05          | 0.002    | 0              | 0.049            | 0          | 0.033       | –   | 0      | 0      | 68    |

"Main thread" is the time the main thread was busy during the run, as a share of the run, and the next three columns break it down: script, style recalculation and layout, and the remainder, which is painting, compositing and the browser's own housekeeping (the browser does not report painting separately in these counters). "Timers" is the number of timers the page set during the run and "Frames" the animation frames it requested (in the full scene and full mode they come from the animated counters of the live cost, which run for a fraction of a second after each update and then stop). "Nodes" is the number of elements in the shadow DOM of the cards of the scene.

## Effects that were cut

Nothing had to be removed after measuring, because the effects that usually cost frames were left out from the start:

- No glow, blur or gradient on the bars, the bubble or the dial.
- No pulsing "now" marker: it moves once a minute with a transform.
- The live cost is updated when Home Assistant sends a new state or once a minute, not with a per-second counter.
- The magnifier reuses the paths of the chart (`<use>`) instead of drawing them again; it is created on the first drag and only in `full` mode.
- The arrival of tomorrow's prices is a single opacity and transform transition; there is no per-bar animation.
