// Screenshots of the north star preview (issue #73). Owned by the Art agent.
// Serves the page with Vite's dev server and shoots it in headless Chromium at desktop (1440 x 900)
// and iPhone landscape (844 x 390) sizes, both at device scale factor 2.
// Usage: npx tsx src/render/style/hero/capture.ts [outDir] [shot,shot,...]
// Writes JPEGs to assets/north-star/ by default, and triangles.json with the counts the page reports.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const out = resolve(process.argv[2] || 'assets/north-star');
const only = process.argv[3] ? process.argv[3].split(',') : null;
// extra ad-hoc shots for iteration: name=query@WxH, for example back=hero=rr&view=back@1440x900
const extra = (process.argv[4] || '').split(',').filter(Boolean);
const DESK = { width: 1440, height: 900, touch: false };
const PHONE = { width: 844, height: 390, touch: true };
const SHOTS: { name: string; q: string; size: typeof DESK }[] = [
  { name: 'desktop-both', q: 'hero=both&old=1', size: DESK },
  { name: 'desktop-republic', q: 'hero=rr', size: DESK },
  { name: 'desktop-clans', q: 'hero=hc', size: DESK },
  { name: 'desktop-southland', q: 'hero=sl', size: DESK },
  { name: 'desktop-basin', q: 'hero=bn', size: DESK },
  { name: 'desktop-all', q: 'hero=all', size: DESK },
  { name: 'desktop-back', q: 'hero=both&view=back', size: DESK },
  { name: 'desktop-face-republic', q: 'hero=rr&view=face&ui=0', size: DESK },
  { name: 'desktop-face-clans', q: 'hero=hc&view=face&ui=0', size: DESK },
  { name: 'desktop-kit-republic', q: 'hero=rr&view=kit&ui=0', size: DESK },
  { name: 'desktop-kit-clans', q: 'hero=hc&view=kit&ui=0', size: DESK },
  { name: 'desktop-wire', q: 'hero=both&old=1&wire=1', size: DESK },
  { name: 'desktop-lods', q: 'hero=rr&lod=near', size: DESK },
  { name: 'phone-both', q: 'hero=both', size: PHONE },
  { name: 'phone-republic', q: 'hero=rr&old=1', size: PHONE },
  { name: 'phone-clans', q: 'hero=hc&view=kit', size: PHONE },
];

for (const e of extra) { const [nm, rest] = [e.slice(0, e.indexOf('=')), e.slice(e.indexOf('=') + 1)]; const [qq, wh] = rest.split('@'); const [w, h] = (wh || '1440x900').split('x').map(Number); SHOTS.push({ name: nm!, q: qq!, size: { width: w!, height: h!, touch: w! < 1000 } }); only?.push(nm!); }
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const addr = server.httpServer!.address() as { port: number };
const base = `http://127.0.0.1:${addr.port}/src/render/style/hero/index.html`;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
mkdirSync(out, { recursive: true });
const errors: string[] = [];
const counts = join(out, 'triangles.json');
const tris: Record<string, unknown> = existsSync(counts) ? JSON.parse(readFileSync(counts, 'utf8')) : {}; // shooting a few shots keeps the other counts
try {
  for (const s of SHOTS) {
    if (only && !only.includes(s.name)) continue;
    const t = Date.now();
    const page = await browser.newPage({ viewport: { width: s.size.width, height: s.size.height }, deviceScaleFactor: 2, hasTouch: s.size.touch, isMobile: s.size.touch });
    page.on('pageerror', e => errors.push(`${s.name}: ${e}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`${s.name}: ${m.text()}`); });
    await page.goto(`${base}?still=1&t=0.6&${s.q}`);
    await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready, null, { timeout: 600000, polling: 1000 });
    tris[s.name] = await page.evaluate(() => (window as unknown as { __stats: unknown }).__stats);
    await page.screenshot({ path: join(out, `${s.name}.jpg`), type: 'jpeg', quality: 88, timeout: 600000 });
    await page.close();
    console.log('wrote', s.name, `${((Date.now() - t) / 1000).toFixed(0)} s`);
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(counts, JSON.stringify(tris, null, 2) + '\n');
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
