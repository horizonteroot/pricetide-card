// Screenshot helper: node scripts/shot.mjs "<demo query>" out.png [width] [height]
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';

const [query = '', out = '.perf/shot.png', width = '1280', height = '800'] = process.argv.slice(2);
const server = await serve();
const browser = await launch();
const page = await browser.newPage({
  viewport: { width: +width, height: +height },
  deviceScaleFactor: 2,
});
page.on('console', (m) => m.type() === 'error' && console.log('console error:', m.text()));
page.on('requestfailed', (r) => console.log('failed:', r.url()));
page.on('response', (r) => r.status() >= 400 && console.log(r.status(), r.url()));
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/demo/?${query}`);
await page.waitForTimeout(700);
const stage = await page.$('#stage');
const nodes = await page.evaluate(() => {
  const count = (root) => {
    let n = 0;
    for (const el of root.querySelectorAll('*'))
      n += 1 + (el.shadowRoot ? count(el.shadowRoot) : 0);
    return n;
  };
  return [...document.querySelectorAll('pricetide-card')].map((c) => count(c.shadowRoot));
});
console.log('elements per card:', nodes.join(', '));
await (process.env.FULLPAGE ? page : stage).screenshot({ path: out });
await browser.close();
server.close();
