// Performance test (rule R5). Chromium with the CPU throttled 4x loads the
// demo page, whose mock hass updates at 1 Hz, and checks for each scenario:
//   - no long task (> 50 ms) after load
//   - script time <= 2 % of the run
//   - main thread busy time (script, style/layout, paint and the rest):
//     <= 25 % in full/full, <= 15 % in medium_plus and tablet in lite mode
//   - stable memory (+/- 2 MB after a forced GC)
//   - >= 55 fps while the card animates (full mode only)
//   - no timers and no animation frames while the card is hidden
// PERF_SECONDS shortens the run locally (default 30).
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';
import { SCENES } from './perf-scenes.mjs';

const SECONDS = +(process.env.PERF_SECONDS || 30);
const LIMIT = { longTasks: 0, scriptPct: 2, memoryMb: 2, fps: 55 };
// Main thread busy time (script + style/layout + paint and the rest), % of the run.
const MAIN_LIMIT = { 'full/full': 25, 'medium_plus/lite': 15, 'tablet/lite': 15 };

const server = await serve();
const base = `http://127.0.0.1:${server.address().port}/demo/`;
const browser = await launch({ args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] });
const rows = [];
let failed = false;

// Count the timers and frames requested by the page itself.
const instrument = () => {
  const stats = (window.__perf = {
    timeouts: 0,
    pending: 0,
    frames: 0,
    longTasks: 0,
    counting: false,
  });
  const live = new Set();
  const st = window.setTimeout;
  const ct = window.clearTimeout;
  window.setTimeout = (fn, ms, ...rest) => {
    if (stats.counting) stats.timeouts++;
    const id = st(
      (...args) => {
        live.delete(id);
        stats.pending = live.size;
        fn(...args);
      },
      ms,
      ...rest,
    );
    live.add(id);
    stats.pending = live.size;
    return id;
  };
  window.clearTimeout = (id) => {
    live.delete(id);
    stats.pending = live.size;
    return ct(id);
  };
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = (fn) => {
    if (stats.counting && !window.__probe) stats.frames++;
    return raf(fn);
  };
  new PerformanceObserver((list) => {
    if (stats.counting) stats.longTasks += list.getEntries().length;
  }).observe({ entryTypes: ['longtask'] });
};

const fpsProbe = (animate) =>
  new Promise((resolve) => {
    const stamps = [];
    window.__probe = true;
    const step = (t) => {
      stamps.push(t);
      if (stamps.length === 1) new Function(animate)();
      if (t - stamps[0] < 1200) requestAnimationFrame(step);
      else {
        window.__probe = false;
        resolve(((stamps.length - 1) * 1000) / (t - stamps[0]));
      }
    };
    requestAnimationFrame(step);
  });

const only = process.env.PERF_SCENE;
const log = (...a) => process.env.PERF_DEBUG && console.log(...a);

for (const scene of SCENES.filter((s) => !only || s.name === only)) {
  for (const mode of ['full', 'lite', 'hidden']) {
    const page = await browser.newPage({ viewport: { width: scene.width, height: scene.height } });
    await page.addInitScript(instrument);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const query = `${scene.query}&mode=${mode === 'hidden' ? 'full' : mode}${mode === 'hidden' ? '&hidden=1' : ''}`;
    await page.goto(base + '?' + query);
    log('loaded', query);
    await page.waitForFunction(
      () => window.__demo && window.__demo.cards.every((c) => c.hasUpdated),
    );
    await page.waitForTimeout(2500);

    const metrics = async () => {
      await cdp.send('HeapProfiler.collectGarbage');
      const { metrics } = await cdp.send('Performance.getMetrics');
      const get = (name) => metrics.find((m) => m.name === name).value;
      return {
        script: get('ScriptDuration'),
        layout: get('LayoutDuration') + get('RecalcStyleDuration'),
        task: get('TaskDuration'),
        heap: get('JSHeapUsedSize'),
        at: get('Timestamp'),
      };
    };
    log('settled');
    const before = await metrics();
    log('measuring');
    await page.evaluate(() => (window.__perf.counting = true));
    await page.waitForTimeout(SECONDS * 1000);
    const stats = await page.evaluate(() => ((window.__perf.counting = false), window.__perf));
    const after = await metrics();

    log('measured');
    let fps = null;
    if (mode === 'full') fps = await page.evaluate(fpsProbe, scene.animate);
    const nodes = await page.evaluate(() => {
      const count = (root) => {
        let n = 0;
        for (const el of root.querySelectorAll('*'))
          n += 1 + (el.shadowRoot ? count(el.shadowRoot) : 0);
        return n;
      };
      return window.__demo.cards.map((c) => count(c.shadowRoot));
    });
    log('fps', fps);
    await page.close();

    const pct = (k) => ((after[k] - before[k]) / (after.at - before.at)) * 100;
    const row = {
      scene: scene.name,
      mode,
      mainPct: +pct('task').toFixed(2),
      layoutPct: +pct('layout').toFixed(3),
      // Painting, compositing and the rest of the main-thread work.
      paintPct: +Math.max(0, pct('task') - pct('script') - pct('layout')).toFixed(3),
      longTasks: stats.longTasks,
      scriptPct: +(((after.script - before.script) / (after.at - before.at)) * 100).toFixed(3),
      memoryMb: +((after.heap - before.heap) / 1048576).toFixed(3),
      fps: fps === null ? null : +fps.toFixed(1),
      timers: stats.timeouts,
      pending: stats.pending,
      frames: stats.frames,
      nodes: Math.max(...nodes),
    };
    const problems = [...errors];
    if (row.longTasks > LIMIT.longTasks) problems.push('long tasks');
    if (row.scriptPct > LIMIT.scriptPct) problems.push('script time');
    const mainLimit = MAIN_LIMIT[scene.name + '/' + mode];
    if (mainLimit && row.mainPct > mainLimit) problems.push(`main thread over ${mainLimit} %`);
    if (Math.abs(row.memoryMb) > LIMIT.memoryMb) problems.push('memory');
    if (fps !== null && fps < LIMIT.fps) problems.push('fps');
    if (mode === 'hidden' && (row.timers || row.pending || row.frames))
      problems.push('active while hidden');
    if (mode === 'lite' && row.frames) problems.push('frames in lite mode');
    if (row.nodes > 300) problems.push('more than 300 nodes');
    row.ok = !problems.length;
    row.problems = problems;
    if (problems.length) failed = true;
    rows.push(row);
    console.log(
      `${row.ok ? 'ok  ' : 'FAIL'} ${scene.name.padEnd(12)} ${mode.padEnd(6)} long ${row.longTasks}  main ${row.mainPct}% (script ${row.scriptPct}%, style/layout ${row.layoutPct}%, paint+rest ${row.paintPct}%)  mem ${row.memoryMb} MB  fps ${row.fps ?? '-'}  timers ${row.timers}  frames ${row.frames}  nodes ${row.nodes}${problems.length ? '  <- ' + problems.join(', ') : ''}`,
    );
  }
}

await browser.close();
server.close();

mkdirSync('.perf', { recursive: true });
writeFileSync('.perf/results.json', JSON.stringify({ seconds: SECONDS, rows }, null, 2));
const table =
  `| Scene | Mode | Main thread % | Script % | Style/layout % | Paint and rest % | Long tasks | Memory (MB) | fps | Timers | Frames | Nodes |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n` +
  rows
    .map(
      (r) =>
        `| ${r.scene} | ${r.mode} | ${r.mainPct} | ${r.scriptPct} | ${r.layoutPct} | ${r.paintPct} | ${r.longTasks} | ${r.memoryMb} | ${r.fps ?? '–'} | ${r.timers} | ${r.frames} | ${r.nodes} |`,
    )
    .join('\n');
writeFileSync('.perf/results.md', table + '\n');
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Performance (CPU 4x slower, ${SECONDS} s per run)\n\n${table}\n`,
  );
if (failed) process.exit(1);
