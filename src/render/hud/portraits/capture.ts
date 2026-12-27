// Writes the pictures of the units (pose.ts) into this folder.
//   npx tsx src/render/hud/portraits/capture.ts               all of them
//   npx tsx src/render/hud/portraits/capture.ts heavy al_axe  only these
// CHROME_PATH picks another browser.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

interface Page { portraits?: { all: string[]; take(id: string): Promise<string> } }
const only = process.argv.slice(2), here = 'src/render/hud/portraits';
const server = await createServer({ root: process.cwd(), logLevel: 'error', cacheDir: process.env.VITE_CACHE || undefined, server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 600 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error(String(e)));
  await page.goto(`http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}/${here}/index.html`);
  await page.waitForFunction(() => !!(window as Page).portraits, null, { timeout: 180000, polling: 200 });
  await page.waitForTimeout(700);
  const all = only.length ? only : await page.evaluate(() => (window as Page).portraits!.all);
  for (const id of all) {
    const data = Buffer.from((await page.evaluate(i => (window as Page).portraits!.take(i), id)).split(',')[1]!, 'base64');
    writeFileSync(join(here, `${id}.webp`), data); console.log(id, Math.round(data.length / 1024), 'KB');
  }
} finally { await browser.close(); await server.close(); }
