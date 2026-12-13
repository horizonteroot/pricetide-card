// Generates the icon, the banner and the documentation images.
//   node scripts/assets.mjs
// The card images are snapshots of the real card running on the demo page
// with the demo data (a typical winter PVPC day): the rendered shadow DOM and
// its styles are embedded in an SVG <foreignObject>. PNG files are rendered
// from the SVG files. Nothing but the demo data ends up in the output.
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';
import { TODAY, TOMORROW } from '../demo/mock.js';

const FONT = "Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif";
const BG = '#0b1020';
const LEVELS = ['#34D399', '#A3E635', '#FBBF24', '#FB923C', '#F87171'];
const WHEN = 'date=2026-12-15&at=17:32&hz=0';

mkdirSync('assets', { recursive: true });
mkdirSync('docs/images', { recursive: true });

// ---------------------------------------------------------------- icon ----
const HEIGHTS = [170, 120, 80, 130, 210, 260, 200];
const low = HEIGHTS.indexOf(Math.min(...HEIGHTS));
const glyph = (x0, base, k) =>
  HEIGHTS.map((h, i) => {
    const x = x0 + i * 56 * k;
    const bar = `<rect x="${x}" y="${base - h * k}" width="${36 * k}" height="${h * k}" rx="${10 * k}" fill="#fff"/>`;
    return i === low
      ? `${bar}<circle cx="${x + 18 * k}" cy="${base - (h + 46) * k}" r="${20 * k}" fill="#fff"/>`
      : bar;
  }).join('');
const iconBody = (x, y, size) => {
  const k = size / 512;
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${112 * k}" fill="#006FFF"/>${glyph(x + 70 * k, y + 392 * k, k)}`;
};
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><title>PriceTide</title>${iconBody(0, 0, 512)}</svg>\n`;
writeFileSync('assets/icon.svg', icon);

// -------------------------------------------------------------- banner ----
function bannerBars() {
  const all = [...TODAY, ...TOMORROW];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const paths = LEVELS.map(() => ['', '']);
  const w = 1280 / 48;
  all.forEach((v, i) => {
    const level = Math.min(4, Math.floor(((v - min) / (max - min)) * 5));
    const h = Math.round(24 + ((v - min) / (max - min)) * 96);
    paths[level][i < 24 ? 0 : 1] +=
      `M${(i * w + 3).toFixed(1)} 400v${-h}h${(w - 6).toFixed(1)}v${h}z`;
  });
  const cheapest = all.indexOf(min);
  const dot = `<circle cx="${(cheapest * w + w / 2).toFixed(1)}" cy="358" r="6" fill="#F2F4F7"/>`;
  return (
    paths
      .map(
        ([a, b], l) =>
          (a ? `<path d="${a}" fill="${LEVELS[l]}"/>` : '') +
          (b ? `<path d="${b}" fill="${LEVELS[l]}" opacity="0.45"/>` : ''),
      )
      .join('') + dot
  );
}
const banner = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 400" width="1280" height="400"><title>PriceTide</title><rect width="1280" height="400" fill="#141A2B"/>${bannerBars()}${iconBody(96, 72, 152)}<text x="288" y="150" font-family="${FONT}" font-size="88" font-weight="700" fill="#F2F4F7">PriceTide</text><text x="292" y="206" font-family="${FONT}" font-size="32" fill="#A0A8B5">Know the price. Pick the moment.</text></svg>\n`;
writeFileSync('assets/banner.svg', banner);

// ------------------------------------------------------ card snapshots ----
const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await launch();

/** Serialise every card on the page into absolutely positioned XHTML. */
const capture = () => {
  const pad = 16;
  const cards = [...document.querySelectorAll('pricetide-card')];
  const box = document.getElementById('stage').firstElementChild.parentElement;
  let right = 0;
  let bottom = 0;
  const css = [];
  let body = '';
  const xml = new XMLSerializer();
  for (const card of cards) {
    const r = card.getBoundingClientRect();
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
    let inner = '';
    for (const node of card.shadowRoot.childNodes) {
      if (node.nodeName === 'STYLE') {
        if (!css.includes(node.textContent)) css.push(node.textContent);
      } else if (node.nodeType === 1) inner += xml.serializeToString(node);
    }
    const attrs = [...card.attributes]
      .filter((a) => a.name !== 'style' && a.name !== 'class')
      .map((a) => ` ${a.name}="${a.value}"`)
      .join('');
    body += `<div class="host"${attrs} style="position:absolute;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px">${inner}</div>`;
  }
  void box;
  return {
    width: Math.ceil(right + pad),
    height: Math.ceil(bottom + pad),
    css: css.join('\n'),
    body: body.replace(/<!--[\s\S]*?-->/g, ''),
  };
};

const hostCss = (css) => css.replace(/:host\(([^)]*)\)/g, '.host$1').replace(/:host/g, '.host');

function wrap(shots, extraCss = '') {
  const { width, height } = shots[0];
  const css = hostCss([...new Set(shots.map((s) => s.css))].join('\n'));
  const layers = shots.map((s, i) => `<div class="frame f${i}">${s.body}</div>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" rx="12" fill="${BG}"/><foreignObject width="${width}" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${width}px;height:${height}px;font-family:${FONT};color:#f2f4f7"><style><![CDATA[.frame{position:absolute;left:0;top:0;right:0;bottom:0}ha-icon{display:inline-block}${extraCss}${css}]]></style>${layers}</div></foreignObject></svg>\n`;
}

async function open(query, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto(`${origin}/demo/?${query}&${WHEN}`);
  await page.waitForTimeout(900);
  return page;
}

const sizes = [];

async function snapshot(name, query, width, height, after) {
  const page = await open(query, width, height);
  if (after) {
    await page.evaluate(after);
    await page.waitForTimeout(600);
  }
  const shot = await page.evaluate(capture);
  await page.close();
  writeFileSync(`docs/images/${name}.svg`, wrap([shot]));
  sizes.push([name, shot.width, shot.height]);
  console.log(`docs/images/${name}.svg ${shot.width}x${shot.height}`);
}

await snapshot('preview', 'scene=full&w=1200', 1280, 1200);
await snapshot('dial', 'scene=full&w=1200&view=dial&heatmap=0&appliances=4', 1280, 1200);
await snapshot('sizes', 'scene=sizes', 480, 1200);
await snapshot('tablet', 'scene=tablet', 480, 600);

// Tomorrow's prices arriving: two snapshots cross-faded in a loop.
{
  const page = await open('scene=large&tomorrow=0&appliances=3', 480, 600);
  const before = await page.evaluate(capture);
  await page.evaluate('window.__demo.publish()');
  await page.waitForTimeout(1200);
  const after = await page.evaluate(capture);
  await page.close();
  const fade =
    '@keyframes pt-a{0%,38%{opacity:1}46%,92%{opacity:0}100%{opacity:1}}' +
    '@keyframes pt-b{0%,38%{opacity:0}46%,92%{opacity:1}100%{opacity:0}}' +
    '.f0{animation:pt-a 9s linear infinite}.f1{animation:pt-b 9s linear infinite}';
  writeFileSync('docs/images/arrival.svg', wrap([before, after], fade));
  sizes.push(['arrival', before.width, before.height]);
  console.log('docs/images/arrival.svg');
}

// ------------------------------------------------------------- raster ----
async function raster(svgPath, out, width, height, scale = 1, wait = 300) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.setContent(
    `<body style="margin:0;background:transparent"><img src="${origin}/${svgPath}" width="${width}" height="${height}" style="display:block"></body>`,
  );
  await page.waitForTimeout(wait);
  await page.screenshot({ path: out, omitBackground: true, clip: { x: 0, y: 0, width, height } });
  await page.close();
  console.log(out);
}
await raster('assets/icon.svg', 'assets/icon.png', 512, 512);
await raster('assets/icon.svg', 'assets/icon-256.png', 256, 256);
await raster('assets/banner.svg', 'assets/banner.png', 1280, 400);
// PNG copies of the card images for the README: the SVG files embed HTML,
// which not every viewer renders.
for (const [name, width, height] of sizes)
  await raster(
    `docs/images/${name}.svg`,
    `docs/images/${name}.png`,
    width,
    height,
    2,
    name === 'arrival' ? 5000 : 300,
  );
await browser.close();
server.close();
