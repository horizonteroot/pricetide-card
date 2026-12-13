// Scenarios measured by scripts/perf.mjs. `animate` is run inside the page to
// start the animation whose frame rate is measured in full mode.
const publish = 'window.__demo.publish()';
const toDial = `document.querySelector('pricetide-card').shadowRoot.querySelector('[data-v="dial"]').click()`;

export const SCENES = [
  // Desktop: full layout with six appliances and every extra.
  {
    name: 'full',
    query: 'scene=full&w=1200&tomorrow=0',
    width: 1280,
    height: 1000,
    animate: publish,
  },
  // Wall tablet: one 12x4 card.
  { name: 'medium_plus', query: 'scene=medium_plus', width: 480, height: 320, animate: toDial },
  // Wall tablet column: medium_plus plus two small cards.
  { name: 'tablet', query: 'scene=tablet&tomorrow=0', width: 480, height: 480, animate: publish },
];
