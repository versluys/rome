// Screenshots of the battle troops for judging the look (#284). Owned by the Art agent.
//   npx tsx src/render/style/troops/capture.ts                 the lineup of every faction and the field view, into assets/troops/
//   npx tsx src/render/style/troops/capture.ts outDir name='query@WxH' ...    anything else the preview page can show
// Serves the page with Vite on a free port and shoots it in headless Chromium. CHROME_PATH picks another browser.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const own = process.argv.slice(3), out = resolve(process.argv[2] ?? 'assets/troops');
const lineup = (f: string): string => `lineup-${f}=faction=${f}&a=1.45&b=1.4&r=7.4&y=1.3@2000x640`;
const SHOTS = own.length ? own : [lineup('basin'), lineup('southland'), 'field-basin=field=basin,southland&fov=0.4@2000x640', 'field-southland=field=southland,basin&fov=0.4@2000x640', 'motion-phalanx=field=basin,southland&ids=cl_ward,al_axe&r=17&a=-0.7&b=1.2@1500x750', 'motion-axe=ids=al_axe&do=strikeB&n=7&a=1.45&b=1.35&r=11&y=1.1&gap=2@1900x560'];
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const base = `http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}/src/render/style/troops/index.html`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
mkdirSync(out, { recursive: true });
try {
  for (const s of SHOTS) {
    const at = s.indexOf('='), name = s.slice(0, at), [query, size] = s.slice(at + 1).split('@'), [w, h] = (size ?? '1500x800').split('x').map(Number);
    const page = await browser.newPage({ viewport: { width: w!, height: h! }, deviceScaleFactor: 1 });
    page.on('pageerror', e => errors.push(`${name}: ${e}`)); page.on('console', m => { if (m.type() === 'error' && !m.text().includes('favicon') && !m.text().includes('404')) errors.push(`${name}: ${m.text()}`); });
    await page.goto(`${base}?${query}`);
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready, null, { timeout: 180000, polling: 200 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 88, timeout: 120000 });
    await page.close(); console.log('wrote', join(out, `${name}.jpg`));
  }
} finally { await browser.close(); await server.close(); }
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
