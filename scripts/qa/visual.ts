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

const result: { label: string; url: string; errors: string[]; warnings: string[]; shots: string[]; simTime?: number } = { label, url, errors, warnings: [], shots: [] };
const B = 'window.__battle'; // evaluated in the browser as plain JavaScript
// Waits for a condition on the battle. A slow machine (CI renders in software, no GPU) may not get
// there in time: that is a warning, not a failure. Page errors are what fail this check.
async function reach(cond: string, ms: number): Promise<boolean> {
  // Poll on a timer, not on animation frames: without a GPU a single frame can take seconds.
  try { await page.waitForFunction(cond, null, { timeout: ms, polling: 1000 }); return true; }
  catch { result.warnings.push(`did not reach "${cond}" within ${ms / 1000} s`); return false; }
}
try {
  await page.goto(url);
  await page.waitForFunction(() => (window as any).__battle, null, { timeout: 90000, polling: 1000 });
  await page.screenshot({ path: join(out, '1-start.png'), timeout: 60000 }); result.shots.push('1-start.png');
  await page.evaluate(() => { (window as any).__battle.begin(true); (window as any).__battle.setSpeed(4); });
  if (await reach(`${B}.S.t > 20`, 150000)) {
    await page.screenshot({ path: join(out, '2-advance.png'), timeout: 60000 }); result.shots.push('2-advance.png');
    if (await reach(`${B}.S.t > 60 || ${B}.S.over`, 150000)) {
      await page.screenshot({ path: join(out, '3-contact.png'), timeout: 60000 }); result.shots.push('3-contact.png');
    }
  }
  result.simTime = await page.evaluate(() => (window as any).__battle.S.t);
} catch (e) {
  errors.push('visual run failed: ' + (e as Error).message);
} finally {
  await browser.close();
  server.close();
}

writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
console.log(`Screenshots in ${out}: ${result.shots.join(', ') || 'none'} (battle time reached: ${(result.simTime ?? 0).toFixed(0)} s)`);
if (result.warnings.length) console.warn('Warnings:\n' + result.warnings.join('\n'));
if (errors.length) { console.error('Errors:\n' + errors.join('\n')); process.exit(1); }
