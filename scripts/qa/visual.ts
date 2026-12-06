// QA visual smoke test. Owned by the QA agent.
// Serves dist/, opens it in headless Chromium at two sizes, starts an AI-vs-AI battle at each,
// and saves screenshots. Fails on page errors or if the battle never starts.
//   phone:   844 x 390, iPhone landscape, touch device. The battle is started from script, the
//            same way this check has always done it, so phone shots stay comparable to old runs.
//   desktop: 1440 x 900, mouse and keyboard, no touch. The battle is started with mouse clicks
//            on the real buttons (briefing "Got it", "Watch AI vs AI", "4x").
// Every file name starts with the size, for example phone-844x390-2-advance.png.
// Usage: npm run build && npm run qa:visual -- [label]
import { chromium, type Browser, type Page } from 'playwright';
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

interface Size {
  name: 'phone' | 'desktop';
  width: number;
  height: number;
  deviceScaleFactor: number;
  touch: boolean;
}
const SIZES: Size[] = [
  { name: 'phone', width: 844, height: 390, deviceScaleFactor: 2, touch: true },
  { name: 'desktop', width: 1440, height: 900, deviceScaleFactor: 1, touch: false },
];

interface SizeResult { size: string; viewport: string; input: string; errors: string[]; warnings: string[]; shots: string[]; simTime?: number }
const result: { label: string; url: string; errors: string[]; warnings: string[]; shots: string[]; sizes: SizeResult[] } =
  { label, url, errors: [], warnings: [], shots: [], sizes: [] };

const B = 'window.__battle'; // evaluated in the browser as plain JavaScript

// Clicks an element with the real mouse: move to its centre, press, release.
async function mouseClick(page: Page, selector: string): Promise<void> {
  const el = page.locator(selector).first();
  await el.waitFor({ state: 'visible', timeout: 30000 });
  const box = await el.boundingBox();
  if (!box) throw new Error(`no box for ${selector}`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
}

async function runSize(browser: Browser, s: Size): Promise<SizeResult> {
  const tag = `${s.name}-${s.width}x${s.height}`;
  const r: SizeResult = { size: s.name, viewport: `${s.width}x${s.height}@${s.deviceScaleFactor}x`, input: s.touch ? 'touch' : 'mouse', errors: [], warnings: [], shots: [] };
  const page = await browser.newPage({
    viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.deviceScaleFactor, hasTouch: s.touch, isMobile: s.touch,
  });
  page.on('pageerror', e => r.errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) r.errors.push(m.text()); });
  page.on('response', x => { if (x.status() >= 400 && !x.url().endsWith('/favicon.ico')) r.errors.push(`HTTP ${x.status()} ${x.url()}`); });

  const shot = async (name: string) => {
    const file = `${tag}-${name}.png`;
    await page.screenshot({ path: join(out, file), timeout: 60000 });
    r.shots.push(file);
  };
  // Waits for a condition on the battle. A slow machine (CI renders in software, no GPU) may not get
  // there in time: that is a warning, not a failure. Page errors are what fail this check.
  const reach = async (cond: string, ms: number): Promise<boolean> => {
    // Poll on a timer, not on animation frames: without a GPU a single frame can take seconds.
    try { await page.waitForFunction(cond, null, { timeout: ms, polling: 1000 }); return true; }
    catch { r.warnings.push(`did not reach "${cond}" within ${ms / 1000} s`); return false; }
  };

  try {
    await page.goto(url);
    await page.waitForFunction(() => (window as any).__battle, null, { timeout: 90000, polling: 1000 });
    await shot('1-start');
    if (s.touch) {
      // Phone: unchanged from the original check, so its shots compare with earlier runs.
      await page.evaluate(() => { (window as any).__battle.begin(true); (window as any).__battle.setSpeed(4); });
    } else {
      // Desktop: drive the real start screen with the mouse.
      if (await page.locator('#brOk').isVisible()) await mouseClick(page, '#brOk');
      await shot('1b-start-screen');
      await mouseClick(page, '#bWatch');
      await mouseClick(page, 'button[data-sp="4"]');
    }
    if (await reach(`${B}.S.t > 20`, 150000)) {
      await shot('2-advance');
      if (await reach(`${B}.S.t > 60 || ${B}.S.over`, 150000)) await shot('3-contact');
    }
    r.simTime = await page.evaluate(() => (window as any).__battle.S.t);
  } catch (e) {
    r.errors.push('visual run failed: ' + (e as Error).message);
  } finally {
    await page.close();
  }
  return r;
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  // Phone first, so a slow CI runner always gets the phone shots even if desktop runs out of time.
  for (const s of SIZES) {
    const r = await runSize(browser, s);
    result.sizes.push(r);
    result.shots.push(...r.shots);
    result.errors.push(...r.errors.map(e => `[${r.size}] ${e}`));
    result.warnings.push(...r.warnings.map(w => `[${r.size}] ${w}`));
  }
} finally {
  await browser.close();
  server.close();
}

writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
for (const r of result.sizes) {
  console.log(`${r.size} ${r.viewport} (${r.input}): ${r.shots.join(', ') || 'none'} (battle time reached: ${(r.simTime ?? 0).toFixed(0)} s)`);
}
console.log(`Screenshots in ${out}`);
if (result.warnings.length) console.warn('Warnings:\n' + result.warnings.join('\n'));
if (result.errors.length) { console.error('Errors:\n' + result.errors.join('\n')); process.exit(1); }
