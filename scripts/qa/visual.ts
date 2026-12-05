// QA visual smoke test. Owned by the QA agent.
// Serves dist/, opens it in headless Chromium at iPhone landscape size, starts an AI-vs-AI
// battle, and saves screenshots. Fails on page errors or if the battle never starts.
// Usage: npm run build && npm run qa:visual -- [label]
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const label = process.argv[2] || 'local';
const out = join('reports/visual', label);
mkdirSync(out, { recursive: true });

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer((req, res) => {
  const url0 = (req.url || '/').split('?')[0]!;
  const path = join('dist', url0 === '/' ? 'index.html' : url0);
  if (!existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
  res.end(readFileSync(path));
}).listen(0);
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const errors: string[] = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) errors.push(`HTTP ${r.status()} ${r.url()}`); });

const result: { label: string; url: string; errors: string[]; shots: string[]; simTime?: number } = { label, url, errors, shots: [] };
try {
  await page.goto(url);
  await page.waitForFunction(() => (window as any).__battle, null, { timeout: 60000 });
  await page.screenshot({ path: join(out, '1-start.png') }); result.shots.push('1-start.png');
  await page.evaluate(() => { (window as any).__battle.begin(true); (window as any).__battle.setSpeed(4); });
  await page.waitForFunction(() => (window as any).__battle.S.t > 40, null, { timeout: 120000 });
  await page.screenshot({ path: join(out, '2-contact.png') }); result.shots.push('2-contact.png');
  await page.waitForFunction(() => (window as any).__battle.S.t > 120 || (window as any).__battle.S.over, null, { timeout: 180000 });
  await page.screenshot({ path: join(out, '3-late.png') }); result.shots.push('3-late.png');
  result.simTime = await page.evaluate(() => (window as any).__battle.S.t);
} catch (e) {
  errors.push('visual run failed: ' + (e as Error).message);
} finally {
  await browser.close();
  server.close();
}

writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
console.log(`Screenshots in ${out}: ${result.shots.join(', ') || 'none'}`);
if (errors.length) { console.error('Errors:\n' + errors.join('\n')); process.exit(1); }
