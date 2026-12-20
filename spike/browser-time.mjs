// Open the spike page in headless Chromium and print the timings it reports.
// Uses the pre-installed Playwright (resolved with require).
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage();
const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => window.__result, null, { timeout: 180000 });
console.log(JSON.stringify(await page.evaluate(() => window.__result)), `wall=${Date.now() - t0}ms`);
await browser.close();
