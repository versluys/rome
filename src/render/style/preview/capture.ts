// Screenshots of every style option for the art direction PR. Owned by the Art agent.
// Serves the preview page with Vite's dev server and shoots it in headless Chromium at iPhone
// landscape size (844 x 390, 2x), the same browser setup as scripts/qa/visual.ts.
// Usage: npx tsx src/render/style/preview/capture.ts [outDir] [style,style,...] [v1]
// Writes JPEGs to assets/style-options/ by default, plus side-by-side comparison sheets.
// With the third argument `v1`, shoots the v1 roster silhouettes (issue #33) instead: the roster lineup
// before and after, and the battle shots with the new units standing in, in normal and color-blind vision.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const out = resolve(process.argv[2] || 'assets/style-options');
const styles = (process.argv[3] || 'sandbox,flat,painted,miniature').split(',');
const V1 = process.argv[4] === 'v1';
const SHOTS = V1 ? ['roster', 'advance', 'contact', 'mid'] : ['advance', 'contact', 'mid', 'lineup'];
const CVD = ['protanopia', 'deuteranopia'];
const CVD_SHOTS = V1 ? ['roster', 'advance'] : ['advance'];

const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const addr = server.httpServer!.address() as { port: number };
const base = `http://127.0.0.1:${addr.port}/src/render/style/preview/index.html`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors: string[] = [];
const tris: Record<string, number> = {};
const soldierTris: Record<string, Record<string, number>> = {};
async function shoot(style: string, shot: string, cvd: string | null, file: string, caption = true, before = false) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  page.on('pageerror', e => errors.push(`${file}: ${e}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${file}: ${m.text()}`); });
  const qs = new URLSearchParams({ style, shot, ...(cvd ? { cvd } : {}), ...(caption ? {} : { caption: '0' }), ...(V1 ? { v1: '1' } : {}), ...(before ? { before: '1' } : {}) });
  await page.goto(`${base}?${qs}`);
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready, null, { timeout: 180000, polling: 500 });
  if ((shot === 'lineup' || shot === 'roster') && !cvd && !before) soldierTris[style] = await page.evaluate(() => (window as unknown as { __soldierTris: Record<string, number> }).__soldierTris);
  if (shot === 'advance' && !cvd && !before) tris[style] = await page.evaluate(() => (window as unknown as { __tris: () => number }).__tris());
  await page.screenshot({ path: join(out, file), type: 'jpeg', quality: 85, timeout: 120000 });
  await page.close();
  console.log('wrote', file);
}

try {
  for (const s of styles) {
    mkdirSync(join(out, s), { recursive: true });
    for (const shot of SHOTS) await shoot(s, shot, null, `${s}/${shot}.jpg`);
    for (const shot of CVD_SHOTS) for (const v of CVD) await shoot(s, shot, v, `${s}/${shot}-${v}.jpg`);
    if (V1) { await shoot(s, 'roster', null, `${s}/roster-before.jpg`, true, true); await shoot(s, 'advance', null, `${s}/advance-before.jpg`, true, true); }
  }
  // Comparison sheets: one image per question Eric has to answer.
  const page = await browser.newPage({ viewport: { width: 1688, height: 800 }, deviceScaleFactor: 1 });
  const img = (f: string) => `data:image/jpeg;base64,${readFileSync(join(out, f)).toString('base64')}`;
  const sheet = async (file: string, cols: number, cells: string[]) => {
    await page.setContent(`<body style="margin:0;background:#111"><div style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:6px;padding:6px">${cells.map(c => `<img style="width:100%;display:block" src="${img(c)}">`).join('')}</div></body>`);
    await page.screenshot({ path: join(out, file), type: 'jpeg', quality: 85, fullPage: true });
    console.log('wrote', file);
  };
  if (V1) {
    await sheet('compare-roster.jpg', 2, styles.map(s => `${s}/roster.jpg`));
    await sheet('compare-before-after.jpg', 2, styles.flatMap(s => [`${s}/roster-before.jpg`, `${s}/roster.jpg`]));
    await sheet('compare-advance.jpg', 2, styles.map(s => `${s}/advance.jpg`));
    await sheet('compare-colorblind.jpg', 3, styles.flatMap(s => [`${s}/roster.jpg`, ...CVD.map(v => `${s}/roster-${v}.jpg`)]));
  } else if (styles.length > 1) {
    await sheet('compare-advance.jpg', 2, styles.map(s => `${s}/advance.jpg`));
    await sheet('compare-lineup.jpg', 2, styles.map(s => `${s}/lineup.jpg`));
    await sheet('compare-colorblind.jpg', 3, styles.flatMap(s => [`${s}/advance.jpg`, ...CVD.map(v => `${s}/advance-${v}.jpg`)]));
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(join(out, 'triangles.json'), JSON.stringify({ sceneAtAdvance: tris, perSoldier: soldierTris }, null, 2) + '\n');
console.log('active triangles at the advance shot:', tris);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
