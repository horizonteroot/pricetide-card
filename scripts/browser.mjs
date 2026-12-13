// Launch Chromium for the screenshot and performance scripts. Set
// PW_CHANNEL=chrome to use a locally installed Chrome instead of the
// Playwright build.
import { chromium } from 'playwright';

export const launch = (options = {}) =>
  chromium.launch({ channel: process.env.PW_CHANNEL || undefined, ...options });
