// QA visual check. Owned by the QA agent.
// Serves dist/, opens it in headless Chromium at two sizes, plays one seeded AI-vs-AI battle at
// each, and saves screenshots at fixed sim ticks. Fails on page errors or if a step never happens.
//   phone:   844 x 390 at 2x, iPhone landscape, touch. Buttons and cards are tapped.
//   desktop: 1440 x 900 at 1x, mouse and keyboard. Buttons and cards are clicked with the mouse.
//
// Usage:
//   npm run build && npm run qa:visual -- <label> [options]
//   options:
//     --compare <baseline-label>  after the run, compare every shot with reports/visual/<baseline-label>/
//     --seed <n>                  battle seed, default 7 (the page's ?seed= parameter)
//     --threshold <levels>        a pixel counts as changed if a channel differs by more than this, default 2
//     --max-changed <pixels>      a shot fails the compare above this many changed pixels, default 0
//     --offset-ticks <n>          take every battle shot n ticks later; only for testing that the compare
//                                 catches a real difference (see reports/visual/README.md)
//
// Why two runs give the same pictures (issue #67). Earlier runs differed by thousands of pixels
// because of a random seed and wall-clock timing. This script removes every source of chance:
//   1. The battle seed is fixed with ?seed=<n>. Math.random is replaced with a seeded generator
//      before the page loads, so the trees scattered around the field are the same every run.
//   2. The page clock is Playwright's fake clock, paused. Nothing in the page moves unless this
//      script advances the clock. Every frame the game draws gets a fixed time step, so the frame
//      loop, toasts, the event log, the order marker and the minimap all run on script time.
//   3. The game is paused (speed 0) right after the battle starts. The script steps the sim itself
//      with SIM.step(SIM.DT) until the tick it wants, so each shot is at an exact tick.
//      For the last half second before a shot it draws one frame per tick, so soldiers who die
//      just before the shot are caught mid-fall exactly as a player would see them.
//   4. The browser is told the user prefers reduced motion, which the page's CSS uses to turn
//      off CSS transitions and animations (they run on real time, not the fake clock).
// The browser renders with SwiftShader (software WebGL), so no GPU is involved.
import { chromium, type Browser, type Page } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, mkdirSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { extname, join } from 'node:path';
import { decodePng, diffImages, encodePng } from './png';

// ---------- arguments ----------
const argv = process.argv.slice(2);
const opts: Record<string, string> = {};
const positional: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (a.startsWith('--')) {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) { console.error(`${a} needs a value`); process.exit(2); }
    opts[a.slice(2)] = v; i++;
  } else positional.push(a);
}
const KNOWN = ['compare', 'seed', 'threshold', 'max-changed', 'offset-ticks'];
for (const k of Object.keys(opts)) if (!KNOWN.includes(k)) { console.error(`unknown option --${k}`); process.exit(2); }
const num = (k: string, d: number): number => {
  if (opts[k] === undefined) return d;
  const v = Number(opts[k]);
  if (!Number.isFinite(v)) { console.error(`--${k} must be a number`); process.exit(2); }
  return v;
};

const label = positional[0] || 'local';
const SEED = num('seed', 7);
const THRESHOLD = num('threshold', 2);
const MAX_CHANGED = num('max-changed', 0);
const OFFSET = num('offset-ticks', 0);
const baseline = opts.compare;
const out = join('reports/visual', label);
if (baseline === label) { console.error('--compare needs a different label than the run itself'); process.exit(2); }
if (baseline && !existsSync(join('reports/visual', baseline, 'result.json'))) {
  console.error(`no baseline run at reports/visual/${baseline}/ (run npm run qa:visual -- ${baseline} first)`); process.exit(2);
}
if (!existsSync('dist/index.html')) { console.error('no dist/ build: run npm run build first'); process.exit(2); }
rmSync(out, { recursive: true, force: true }); // stale shots from an older run must not be compared
mkdirSync(out, { recursive: true });

// ---------- the battle script ----------
/** Sim ticks per second (SIM.DT is 1/30 s). Checked against the page at run time. */
const TPS = 30;
/** Battle shots, by sim tick. */
const TICK = { advance: 20 * TPS, contact: 60 * TPS, late: 360 * TPS };
/** A falling soldier takes 0.5 s (src/render/soldiers/armies.ts), so the last 15 ticks before a shot get a frame each. */
const FALL_TICKS = 15;
/** Fixed clock start, so Date.now() in the page is the same every run. */
const CLOCK_START = Date.parse('2026-01-01T00:00:00Z');

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer((req, res) => {
  const url0 = (req.url || '/').split('?')[0]!;
  const path = join('dist', url0 === '/' ? 'index.html' : url0);
  if (!existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
  res.end(readFileSync(path));
}).listen(0);
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/?seed=${SEED}`;

interface Size { name: 'phone' | 'desktop'; width: number; height: number; deviceScaleFactor: number; touch: boolean }
const SIZES: Size[] = [
  { name: 'phone', width: 844, height: 390, deviceScaleFactor: 2, touch: true },
  { name: 'desktop', width: 1440, height: 900, deviceScaleFactor: 1, touch: false },
];

interface ShotInfo { file: string; tick: number; simTime: number; over: boolean }
interface SizeResult { size: string; viewport: string; input: string; errors: string[]; warnings: string[]; shots: ShotInfo[] }
const result = {
  label, url, seed: SEED, offsetTicks: OFFSET, ticks: TICK, errors: [] as string[], warnings: [] as string[],
  shots: [] as string[], sizes: [] as SizeResult[],
};

/** Seeded Math.random (mulberry32), installed before any page script runs. */
const SEEDED_RANDOM = `(() => { let a = 0x9e3779b9 ^ ${SEED >>> 0};
  Math.random = function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;

interface BattleHook { S: { tick: number; t: number; over: boolean }; SIM: { DT: number; step(dt: number): void } }
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function runSize(browser: Browser, s: Size): Promise<SizeResult> {
  const tag = `${s.name}-${s.width}x${s.height}`;
  const r: SizeResult = { size: s.name, viewport: `${s.width}x${s.height}@${s.deviceScaleFactor}x`, input: s.touch ? 'touch' : 'mouse', errors: [], warnings: [], shots: [] };
  const context = await browser.newContext({
    viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.deviceScaleFactor, hasTouch: s.touch, isMobile: s.touch,
    reducedMotion: 'reduce', locale: 'en-US', timezoneId: 'UTC',
  });
  const page = await context.newPage();
  page.on('pageerror', e => r.errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) r.errors.push(m.text()); });
  page.on('response', x => { if (x.status() >= 400 && !x.url().endsWith('/favicon.ico')) r.errors.push(`HTTP ${x.status()} ${x.url()}`); });
  await page.addInitScript(SEEDED_RANDOM);
  await page.clock.install({ time: CLOCK_START });
  await page.clock.pauseAt(CLOCK_START + 1000);

  /** Draw frames: advance the paused page clock in jumps of ms; each jump runs one animation frame. */
  const frames = async (n: number, ms = 100) => { for (let i = 0; i < n; i++) await page.clock.fastForward(ms); };
  const state = () => page.evaluate(() => { const S = (window as unknown as { __battle: BattleHook }).__battle.S; return { tick: S.tick, t: S.t, over: S.over }; });
  /** Wait on a page condition that does not depend on the clock (page load, fetches). Polled from here, in real time. */
  const until = async (what: string, cond: () => boolean, ms: number) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await page.evaluate(cond).catch(() => false)) return; await sleep(200); }
    throw new Error(`timed out after ${ms / 1000} s waiting for ${what}`);
  };
  /** Click with the mouse on desktop, tap with a finger on the phone. */
  const press = async (selector: string, settle = 3) => {
    const el = page.locator(selector).first();
    await el.waitFor({ state: 'visible', timeout: 30000 });
    if (s.touch) await el.tap({ timeout: 30000 });
    else await el.click({ timeout: 30000 });
    await frames(settle);
  };
  const shot = async (name: string) => {
    const file = `${tag}-${name}.png`;
    await page.screenshot({ path: join(out, file), timeout: 120000, animations: 'disabled', caret: 'hide' });
    const st = await state();
    r.shots.push({ file, tick: st.tick, simTime: Math.round(st.t * 1000) / 1000, over: st.over });
  };
  /** Step the paused sim to an exact tick (or until the battle ends), then let the view catch up. */
  const stepTo = async (target: number) => {
    await page.evaluate(to => {
      const b = (window as unknown as { __battle: BattleHook }).__battle;
      while (b.S.tick < to && !b.S.over) b.SIM.step(b.SIM.DT);
    }, target - FALL_TICKS);
    await frames(1, 34);
    for (let st = await state(); st.tick < target && !st.over; st = await state()) {
      await page.evaluate(() => { const b = (window as unknown as { __battle: BattleHook }).__battle; b.SIM.step(b.SIM.DT); });
      await frames(1, 34);
    }
    await frames(5); // half a second with the sim paused: the HUD (5 a second) and minimap (8 a second) refresh
  };

  try {
    await page.goto(url);
    await until('the battle view', () => !!(window as unknown as { __battle?: unknown }).__battle, 90000);
    const dt = await page.evaluate(() => (window as unknown as { __battle: BattleHook }).__battle.SIM.DT);
    if (Math.abs(dt * TPS - 1) > 1e-9) throw new Error(`SIM.DT is ${dt}, this script assumes 1/${TPS} s: update TPS in scripts/qa/visual.ts`);
    // The playtest strip and briefing card appear when docs/playtest/questions.json has loaded.
    await until('the playtest briefing to load', () => document.getElementById('brStrip')?.hidden === false, 30000)
      .catch(e => r.warnings.push((e as Error).message));
    await frames(5);
    await shot('1-start');
    if (await page.locator('#brOk').isVisible()) await press('#brOk');
    await shot('1b-start-screen');

    await press('#bWatch', 0); // no frame may run before the pause, or the sim takes steps on its own
    await press('button[data-sp="0"]'); // pause: from here only this script moves the battle
    if ((await state()).tick !== 0) throw new Error('the sim moved before it was paused');
    await frames(25); // the "Watching the AI fight" toast fades after 2.2 s, as it would at 4x speed by 20 s

    await stepTo(TICK.advance + OFFSET);
    await shot('2-advance');
    await stepTo(TICK.contact + OFFSET);
    await shot('3-contact');

    // Select the first unit card, then a second one, then open the formation menu.
    const cards = page.locator('#cards .card:not(.dead)');
    if (await cards.count() < 2) throw new Error('fewer than two live unit cards at 60 s');
    await press('#cards .card:not(.dead) >> nth=0');
    await shot('4-selected');
    await press('#cards .card:not(.dead) >> nth=1');
    await press('#oForm');
    await shot('5-formation');
    await press('#fClose');
    await press('#mmBig');
    await shot('6-fullmap');
    await press('#mmClose');
    await page.keyboard.press('Escape'); // clear the selection
    await frames(3);

    await stepTo(TICK.late + OFFSET);
    await shot('7-late');
    const st = await state();
    if (st.over) r.warnings.push(`battle ended at tick ${st.tick} (${st.t.toFixed(1)} s), before the 360 s shot`);
  } catch (e) {
    r.errors.push('visual run failed: ' + (e as Error).message);
  } finally {
    await context.close();
  }
  return r;
}

// ---------- compare ----------
interface CompareRow { file: string; status: 'identical' | 'within tolerance' | 'FAIL'; anyChanged: number; changed: number; maxDelta: number; total: number; note?: string }

function compare(base: string): { rows: CompareRow[]; pass: boolean } {
  const bdir = join('reports/visual', base);
  const bres = JSON.parse(readFileSync(join(bdir, 'result.json'), 'utf8')) as { shots: string[]; seed?: number; offsetTicks?: number };
  const names = [...new Set([...bres.shots, ...result.shots])];
  const rows: CompareRow[] = [];
  const diffDir = join(out, `diff-vs-${base}`);
  for (const file of names) {
    const row: CompareRow = { file, status: 'FAIL', anyChanged: 0, changed: 0, maxDelta: 0, total: 0 };
    rows.push(row);
    if (!bres.shots.includes(file)) { row.note = `missing from ${base}`; continue; }
    if (!result.shots.includes(file)) { row.note = `missing from ${label}`; continue; }
    try {
      const a = decodePng(readFileSync(join(bdir, file))), b = decodePng(readFileSync(join(out, file)));
      const d = diffImages(a, b, THRESHOLD);
      Object.assign(row, { anyChanged: d.anyChanged, changed: d.changed, maxDelta: d.maxDelta, total: d.total });
      row.status = d.anyChanged === 0 ? 'identical' : d.changed <= MAX_CHANGED ? 'within tolerance' : 'FAIL';
      if (d.anyChanged) { mkdirSync(diffDir, { recursive: true }); writeFileSync(join(diffDir, file), encodePng(d.image)); }
    } catch (e) { row.note = (e as Error).message; }
  }
  if (bres.seed !== undefined && bres.seed !== SEED) rows.forEach(x => { x.note = (x.note ? x.note + '; ' : '') + `baseline seed ${bres.seed}, this run ${SEED}`; });
  return { rows, pass: rows.every(x => x.status !== 'FAIL') };
}

function compareReport(base: string, rows: CompareRow[], pass: boolean): string {
  const pct = (n: number, t: number) => t ? (n / t * 100).toFixed(4) + '%' : '-';
  return [
    `# Visual compare: ${label} vs ${base}`,
    '',
    `Seed ${SEED}${OFFSET ? `, offset ${OFFSET} ticks` : ''}. A pixel counts as changed if any channel differs by more than ${THRESHOLD} of 255.`,
    `A shot fails above ${MAX_CHANGED} changed pixels. "Any diff" counts every pixel that differs at all, including the ones under the threshold.`,
    `Result: **${pass ? 'PASS' : 'FAIL'}**. Diff images (red: changed, yellow: under the threshold) are in diff-vs-${base}/ when any pixel differs.`,
    '',
    '| Shot | Result | Changed pixels | Any diff | Largest channel delta | Pixels in shot | Note |',
    '|---|---|---|---|---|---|---|',
    ...rows.map(x => `| ${x.file} | ${x.status} | ${x.changed} (${pct(x.changed, x.total)}) | ${x.anyChanged} | ${x.maxDelta} | ${x.total} | ${x.note ?? ''} |`),
    '',
  ].join('\n');
}

// ---------- run ----------
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  for (const s of SIZES) {
    const r = await runSize(browser, s);
    result.sizes.push(r);
    result.shots.push(...r.shots.map(x => x.file));
    result.errors.push(...r.errors.map(e => `[${r.size}] ${e}`));
    result.warnings.push(...r.warnings.map(w => `[${r.size}] ${w}`));
  }
} finally {
  await browser.close();
  server.close();
}

writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
for (const r of result.sizes) {
  console.log(`${r.size} ${r.viewport} (${r.input}):`);
  for (const x of r.shots) console.log(`  ${x.file}  tick ${x.tick} (${x.simTime.toFixed(1)} s)${x.over ? ' battle over' : ''}`);
}
console.log(`Screenshots in ${out}`);
if (result.warnings.length) console.warn('Warnings:\n' + result.warnings.join('\n'));

let failed = result.errors.length > 0;
if (result.errors.length) console.error('Errors:\n' + result.errors.join('\n'));
if (baseline) {
  const { rows, pass } = compare(baseline);
  const md = compareReport(baseline, rows, pass);
  writeFileSync(join(out, `compare-vs-${baseline}.md`), md);
  writeFileSync(join(out, `compare-vs-${baseline}.json`), JSON.stringify({ label, baseline, seed: SEED, threshold: THRESHOLD, maxChanged: MAX_CHANGED, pass, rows }, null, 2) + '\n');
  console.log('\n' + md);
  if (!pass) failed = true;
}
process.exit(failed ? 1 : 0);
