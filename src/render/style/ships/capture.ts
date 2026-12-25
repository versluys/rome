// Screenshots of the warships for judging the look (#316). Owned by the Art agent.
//   npx tsx src/render/style/ships/capture.ts                 the lineup, each ship, and the campaign map's view, into assets/ships/
//   npx tsx src/render/style/ships/capture.ts outDir name='query@WxH@pixel ratio' ...    anything else the preview page can show
// Serves the page with Vite on a free port and shoots it in headless Chromium. CHROME_PATH picks another browser.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const own = process.argv.slice(3), out = resolve(process.argv[2] ?? 'assets/ships');
const SHOTS = own.length ? own : [
  'lineup=t=0.4&yaw=2.0&a=-1.57&b=1.2&r=58&gap=30&x=2&y=4@2000x760', 'map=map=1&t=0&px=110@1800x700',
  'damage-map=map=1&sheet=wear&gap=26&over=1&t=0&px=80@844x390@2', 'damaged=hull=75&t=0.4&yaw=2.0&a=-1.57&b=1.2&r=58&gap=30&x=2&y=4@2000x760', 'wrecked=hull=35&t=0.4&yaw=2.0&a=-1.57&b=1.1&r=58&gap=30&x=2&y=4@2000x760',
  'sinking=hull=20&sink=0.5&v=0&t=0.4&yaw=2.0&a=-1.57&b=1.2&r=58&gap=30&x=2&y=2@2000x760', 'taken=hull=60&flag=southland&v=0&t=0.4&yaw=2.0&a=-1.57&b=1.2&r=62&gap=30&x=2&y=4@2000x760',
  'film-ram=act=ram&p=0.55&t=0&yaw=0.3&a=-1.2&b=1.15&r=58&y=3&x=6@1500x800', 'film-board=act=board&p=0.72&t=0&yaw=0.3&a=-1.2&b=1.1&r=55&y=3&x=8@1500x800', 'film-turn=act=turn&steps=5&gap=20&t=0&yaw=0.3&a=-1.57&b=0.95&r=84&y=0&x=5@1500x500',
  'film-map=map=1&over=1&act=board&steps=4&gap=58&t=0&yaw=0.3&px=80&x=12@844x390@2',
  'span-galley=ids=span_galley&t=0.4&yaw=2.3&a=-1.57&b=1.18&r=38&y=4@1500x850', 'span-galley-boarding=ids=span_galley&t=0.4&yaw=2.1&a=-1.57&b=1.18&r=38&y=4&v=0&bridge=1@1500x850',
  'sunbeak=ids=sunbeak&t=0.4&yaw=2.3&a=-1.2&b=1.22&r=46&y=4&x=1@1500x850', 'fin-boat=ids=fin_boat&t=0.4&yaw=2.2&a=-1.57&b=1.15&r=26&y=4@1500x850',
];
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const base = `http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}/src/render/style/ships/index.html`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
mkdirSync(out, { recursive: true });
try {
  for (const s of SHOTS) {
    const at = s.indexOf('='), name = s.slice(0, at), [query, size, dpr] = s.slice(at + 1).split('@'), [w, h] = (size ?? '1500x800').split('x').map(Number);
    const page = await browser.newPage({ viewport: { width: w!, height: h! }, deviceScaleFactor: Number(dpr ?? 1) });
    page.on('pageerror', e => errors.push(`${name}: ${e}`)); page.on('console', m => { if (m.type() === 'error' && !m.text().includes('favicon') && !m.text().includes('404')) errors.push(`${name}: ${m.text()}`); });
    await page.goto(`${base}?${query}`);
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready, null, { timeout: 180000, polling: 200 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 90, timeout: 120000 });
    await page.close(); console.log('wrote', join(out, `${name}.jpg`));
  }
} finally { await browser.close(); await server.close(); }
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
