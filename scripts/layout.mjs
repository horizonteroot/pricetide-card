// Layout test. Chromium renders the demo page at phone, tablet and desktop
// widths and at the minimum size of every layout, and checks the real text boxes
// (getBoundingClientRect / getClientRects):
//   - no text overlaps another text anywhere in the card
//   - no text leaves its box or is cut: extremes, chart axis and appliances
//   - the extremes are a 2 x 2 grid below 560 px of card width, 4 x 1 from there
//   - "Today 00" and "Tomorrow 00" are always on the axis, and the labels
//     that are shown keep at least 8 px between them
//   - with layout: auto the card draws at all, at phone, tablet and desktop widths
// Every case is checked twice: on first load and after the card is created
// again with the lazy chunks already in memory, which is what the dashboard
// does when the view is opened a second time.
// LAYOUT_SHOTS=1 also writes a screenshot per case to .perf/layout/.
import { mkdirSync } from 'node:fs';
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';

const CASES = [];
for (const w of [360, 390, 430])
  for (const theme of ['light', 'dark'])
    for (const tomorrow of [1, 0])
      CASES.push({ name: `full-${w}-${theme}${tomorrow ? '' : '-waiting'}`, w, theme, tomorrow });
CASES.push(
  // Other languages, data resolutions, views and fonts at phone width.
  { name: 'full-360-es', w: 360, extra: 'lang=es' },
  { name: 'full-360-es-waiting', w: 360, tomorrow: 0, extra: 'lang=es' },
  { name: 'full-360-quarter', w: 360, extra: 'quarter=1' },
  { name: 'full-390-quarter-waiting', w: 390, tomorrow: 0, extra: 'quarter=1' },
  { name: 'full-360-dial', w: 360, extra: 'view=dial' },
  { name: 'full-360-wide-font', w: 360, extra: 'font=Verdana' },
  { name: 'full-360-wide-font-waiting', w: 360, tomorrow: 0, extra: 'font=Verdana' },
  // Around the 560 px threshold and on a desktop.
  { name: 'full-559', w: 559 },
  { name: 'full-560', w: 560 },
  { name: 'full-560-quarter', w: 560, extra: 'quarter=1' },
  { name: 'full-1200', w: 1200 },
  // Tablets, portrait and landscape.
  { name: 'full-768', w: 768 },
  { name: 'full-768-waiting', w: 768, tomorrow: 0 },
  { name: 'full-1024', w: 1024 },
  { name: 'full-1024-waiting', w: 1024, tomorrow: 0 },
  // Minimum size of the other layouts: 9 columns of a 12-column phone section.
  { name: 'large-min', scene: 'large', w: 300, h: 376 },
  { name: 'large-min-waiting', scene: 'large', w: 300, h: 376, tomorrow: 0 },
  { name: 'large-min-quarter', scene: 'large', w: 300, h: 376, extra: 'quarter=1' },
  { name: 'medium_plus-min', scene: 'medium_plus', w: 300, h: 248 },
  { name: 'medium_plus-min-waiting', scene: 'medium_plus', w: 300, h: 248, tomorrow: 0 },
  { name: 'medium_plus-min-quarter', scene: 'medium_plus', w: 300, h: 248, extra: 'quarter=1' },
  { name: 'medium-min', scene: 'medium', w: 300, h: 120 },
  { name: 'medium-min-waiting', scene: 'medium', w: 300, h: 120, tomorrow: 0 },
);
// layout: auto in a plain box: the card has to draw before it knows its size,
// with a free height (h=0) and with the height fixed by the dashboard.
for (const [w, h] of [
  [390, 248],
  [768, 800],
  [1200, 800],
]) {
  CASES.push({ name: `auto-${w}-free`, scene: 'auto', w, h: 0 });
  CASES.push({ name: `auto-${w}-fixed`, scene: 'auto', w, h });
}

// Runs inside the page. Returns the list of problems found in the first card.
const inspect = () => {
  const EPS = 0.75;
  const card = window.__demo.cards[0];
  const root = card.shadowRoot;
  const host = root.querySelector('ha-card');
  const problems = [];
  const short = (s) => JSON.stringify(s.replace(/\s+/g, ' ').trim().slice(0, 28));
  const inside = (a, b) =>
    a.left >= b.left - EPS &&
    a.right <= b.right + EPS &&
    a.top >= b.top - EPS &&
    a.bottom <= b.bottom + EPS;

  // Every piece of visible HTML text: its real boxes (one per line) and the
  // same boxes cut by the ancestors that clip.
  const texts = [];
  const walker = document.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!node.data.trim() || !el || el.closest('style,svg,.tip,.lens')) continue;
    if (getComputedStyle(el).visibility === 'hidden') continue;
    // Off-screen content that the browser has not laid out yet (heat map).
    if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const raw = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
    if (!raw.length) continue;
    let clip = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };
    for (let p = el; p && p !== host.parentNode; p = p.parentElement) {
      if (getComputedStyle(p).overflow === 'visible') continue;
      const r = p.getBoundingClientRect();
      clip = {
        left: Math.max(clip.left, r.left),
        top: Math.max(clip.top, r.top),
        right: Math.min(clip.right, r.right),
        bottom: Math.min(clip.bottom, r.bottom),
      };
    }
    const seen = raw
      .map((r) => ({
        left: Math.max(r.left, clip.left),
        top: Math.max(r.top, clip.top),
        right: Math.min(r.right, clip.right),
        bottom: Math.min(r.bottom, clip.bottom),
      }))
      .filter((r) => r.right - r.left > EPS && r.bottom - r.top > EPS);
    texts.push({ el, text: node.data, raw, seen });
  }

  // 1. No text over another text.
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i];
      const b = texts[j];
      if (
        a.seen.some((x) =>
          b.seen.some(
            (y) =>
              Math.min(x.right, y.right) - Math.max(x.left, y.left) > EPS &&
              Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > EPS,
          ),
        )
      )
        problems.push(`overlap: ${short(a.text)} and ${short(b.text)}`);
    }

  // 2. No text outside its box, or cut by it.
  const boxed = (selector, cutAllowed) => {
    for (const box of root.querySelectorAll(selector)) {
      const outer = box.getBoundingClientRect();
      for (const t of texts) {
        if (!box.contains(t.el)) continue;
        const cut = t.el.scrollWidth > t.el.clientWidth + 1;
        if (cut && cutAllowed) continue;
        if (cut || !t.raw.every((r) => inside(r, outer)))
          problems.push(`${cut ? 'cut' : 'outside'}: ${short(t.text)} in ${selector}`);
      }
    }
  };
  boxed('.x', false);
  boxed('.ax', false);
  // Appliance names and details may end in an ellipsis, but stay in the row.
  boxed('.a', true);
  for (const t of texts)
    if (!t.raw.every((r) => inside(r, host.getBoundingClientRect())) && !t.el.closest('.a,.x,.ax'))
      problems.push(`outside the card: ${short(t.text)}`);

  // 3. Extremes grid.
  const cells = [...root.querySelectorAll('.ex .x')].map((x) => x.getBoundingClientRect());
  const columns = new Set(cells.map((r) => Math.round(r.left))).size;
  const rows = new Set(cells.map((r) => Math.round(r.top))).size;
  const names = [...root.querySelectorAll('.ex .x i')].map((i) => i.textContent.trim());

  // 4. Axis of the 48-hour strip.
  const axis = [...root.querySelectorAll('.cw > .ax span')]
    .filter((s) => getComputedStyle(s).visibility !== 'hidden')
    .map((s) => {
      const range = document.createRange();
      range.selectNodeContents(s);
      return { text: s.textContent.trim(), rect: range.getBoundingClientRect() };
    });
  for (let i = 1; i < axis.length; i++)
    if (axis[i].rect.left - axis[i - 1].rect.right < 8 - EPS)
      problems.push(`axis: less than 8 px between "${axis[i - 1].text}" and "${axis[i].text}"`);

  return {
    problems,
    layout: host.className,
    grid: cells.length ? `${columns}x${rows}` : '',
    names,
    axis: axis.map((a) => a.text),
    width: Math.round(card.getBoundingClientRect().width),
  };
};

const shots = process.env.LAYOUT_SHOTS ? '.perf/layout' : '';
if (shots) mkdirSync(shots, { recursive: true });
const only = process.env.LAYOUT_CASE;
const server = await serve();
const base = `http://127.0.0.1:${server.address().port}/demo/`;
const browser = await launch();
let failed = 0;

for (const c of CASES.filter((x) => !only || x.name.includes(only))) {
  const scene = c.scene || 'mobile';
  const page = await browser.newPage({
    viewport: { width: c.w + 32, height: 1000 },
    deviceScaleFactor: shots ? 2 : 1,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const query =
    `scene=${scene}&w=${c.w}${c.h != null ? '&h=' + c.h : ''}&theme=${c.theme || 'light'}` +
    `&tomorrow=${c.tomorrow === 0 ? 0 : 1}&at=10:30&hz=0&mode=lite${c.extra ? '&' + c.extra : ''}`;
  await page.goto(base + '?' + query);
  const ready = () =>
    page
      .waitForFunction(
        () => {
          const card = window.__demo && window.__demo.cards[0];
          const root = card && card.shadowRoot;
          return !!(root && root.querySelector('ha-card'));
        },
        null,
        { timeout: 5000 },
      )
      .then(
        () => true,
        () => false,
      );
  for (const pass of ['first load', 'opened again']) {
    if (pass === 'opened again') await page.evaluate(() => window.__demo.remount());
    if (!(await ready())) {
      failed++;
      console.log(`FAIL ${c.name.padEnd(28)} ${pass.padEnd(12)}`);
      console.log('       the card draws nothing: no ha-card after 5 s');
      for (const e of errors) console.log('       page error: ' + e);
      continue;
    }
    await page.waitForTimeout(400);
    const r = await page.evaluate(inspect);
    const problems = [...new Set(r.problems), ...errors.map((e) => 'page error: ' + e)];
    const lang = (c.extra || '').includes('lang=es') ? 'es' : 'en';
    const day = lang === 'es' ? ['Hoy', 'Mañana'] : ['Today', 'Tomorrow'];
    if (r.width !== c.w) problems.push(`card is ${r.width} px wide, expected ${c.w}`);
    if (scene === 'mobile') {
      const want = c.w < 560 ? '2x2' : '4x1';
      if (r.grid !== want) problems.push(`extremes grid is ${r.grid}, expected ${want}`);
      for (const k of lang === 'es' ? ['mín', 'máx'] : ['min', 'max'])
        if (!r.names.includes(`${day[1]} ${k}`))
          problems.push(`title "${day[1]} ${k}" is not shown in full (${r.names.join(', ')})`);
    }
    // With layout: auto the card may pick a layout that has no 48-hour axis.
    if (scene !== 'medium' && scene !== 'auto' && !(c.extra || '').includes('view=dial')) {
      for (const d of day)
        if (!r.axis.includes(d + ' 00')) problems.push(`axis: "${d} 00" is missing`);
      if (c.w >= 1200 && r.axis.length !== 8)
        problems.push(`axis: ${r.axis.length} labels at ${c.w} px, expected 8`);
    }
    if (problems.length) failed++;
    console.log(
      `${problems.length ? 'FAIL' : 'ok  '} ${c.name.padEnd(28)} ${pass.padEnd(12)} ${r.grid.padEnd(4)} axis: ${r.axis.join(' | ')}`,
    );
    for (const p of problems) console.log('       ' + p);
    if (shots && pass === 'opened again')
      await (await page.$('#stage')).screenshot({ path: `${shots}/${c.name}.png` });
  }
  await page.close();
}

await browser.close();
server.close();
if (failed) {
  console.log(`\n${failed} layout check(s) failed`);
  process.exit(1);
}
console.log('\nAll layout checks passed');
