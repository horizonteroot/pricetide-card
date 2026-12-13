// Scenarios measured by scripts/perf.mjs. `animate` is run inside the page to
// start the animation whose frame rate is measured in full mode.
const publish = 'window.__demo.publish()';

export const SCENES = [
  {
    name: 'full',
    query: 'scene=full&w=1200&tomorrow=0',
    width: 1280,
    height: 900,
    animate: publish,
  },
];
