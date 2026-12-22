// Plays the battle in WebKit as an iPhone in landscape and measures what reaches the speaker.
// Run by .github/workflows/sound-webkit-check.yml. Each case taps at a different moment.
import { webkit, devices } from 'playwright';
const base = process.argv[2];
const b = await webkit.launch();
const cases = { 'tap while loading': 0, 'tap after loading': 4000 };
for (const [name, wait] of Object.entries(cases)) {
  const ctx = await b.newContext({ ...devices['iPhone 15 Pro landscape'] }), p = await ctx.newPage(), log = [];
  p.on('console', m => { if (/sound|audio/i.test(m.text())) log.push(m.text()); });
  p.on('pageerror', e => log.push('pageerror ' + e.message));
  await p.addInitScript(() => {
    window.__ctxs = [];
    const C = window.AudioContext; window.AudioContext = class extends C { constructor(o) { super(o); window.__ctxs.push(this); } };
    const c = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (d, ...r) {
      if (d === this.context.destination && !this.__t) { const a = this.context.createAnalyser(); a.fftSize = 32768; this.__t = a; c.call(this, a); window.__an = a; }
      return c.call(this, d, ...r);
    };
  });
  await p.goto(base + '/?seed=7', { waitUntil: 'commit' });
  if (!wait) { await p.waitForSelector('canvas'); await p.touchscreen.tap(400, 180); }
  await p.waitForFunction(() => window.__battle, null, { timeout: 90000 });
  if (wait) { await p.waitForTimeout(wait); await p.touchscreen.tap(400, 180); }
  const say = async l => console.log(name, '|', l, '|', await p.evaluate(() => {
    const c = window.__ctxs.at(-1), a = new Float32Array(32768); window.__an?.getFloatTimeDomainData(a);
    return JSON.stringify({ contexts: window.__ctxs.length, state: c?.state, clock: c?.currentTime, playing: window.__sound?.playing, skipped: window.__sound?.skipped, debug: window.__sound?.debug,
      dB: +(10 * Math.log10(a.reduce((t, v) => t + v * v, 0) / a.length + 1e-12)).toFixed(1), fighting: window.__battle.S.soldiers.filter(s => s.alive && s.state === 'fight').length });
  }));
  await p.waitForTimeout(1500); await say('after one tap');
  await p.evaluate(() => { __battle.begin?.(); __battle.SIM.setAI(0, true); __battle.setSpeed(0); let k = 0; while (k++ < 400 && __battle.S.soldiers.filter(s => s.alive && s.state === 'fight').length < 60) for (let i = 0; i < 30; i++) __battle.SIM.step(__battle.SIM.DT); __battle.setSpeed(1); });
  await p.waitForTimeout(3000); await say('lines met, no second tap');
  await p.touchscreen.tap(400, 180); await p.waitForTimeout(2500); await say('after a second tap');
  console.log(name, '| log |', JSON.stringify(log)); await ctx.close();
}
await b.close();
