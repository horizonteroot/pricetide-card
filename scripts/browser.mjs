// Launch the browser for the screenshot, layout and performance scripts.
// Set PW_CHANNEL=chrome to use a locally installed Chrome instead of the
// Playwright build, or PW_BROWSER=webkit to run the layout test on the
// engine of iOS (the performance test needs Chromium).
import { chromium, webkit } from 'playwright';

export const launch = (options = {}) =>
  process.env.PW_BROWSER === 'webkit'
    ? webkit.launch(options)
    : chromium.launch({ channel: process.env.PW_CHANNEL || undefined, ...options });
