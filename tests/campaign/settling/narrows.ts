// Battles for the narrow pass (#229), with the computer on both sides, for the numbers of `narrows` in src/campaign/rules.ts. One command:
//   npx tsx tests/campaign/settling/narrows.ts <folder> [battles] [workers]
// The same armies fight in the narrow pass, and, one in four, against a stand in a standard pass and on the open field. Battles that are in the folder are not
// fought again. Then it says how much stronger the pass makes its defenders, and what the winner pays. After a change to the battle rules use an empty folder.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SETTLE_HOLDS, SETTLE_NARROWS_POWER, SETTLE_POWER } from '../../../src/campaign/rules';
import { chances, strength } from '../../../src/campaign/settle';
import { madeGround } from '../../../src/render/land/made';
import type { Ground } from '../../../src/shared/battle';
import type { CampaignUnit } from '../../../src/shared/campaign';
import { cutGround, SIM } from '../../../src/sim';
import { cases, count, fight, type Army, type Case, type Fought } from './battles';
import { file, groundOf } from './ground';

/** The ground of the narrow pass as the campaign has it: side 1, who is attacked, holds the gap. */
export function narrows(): Ground {
  const f = madeGround(file.meta.cover);
  return cutGround({ id: 'narrow-pass', n: f.n, cellM: f.cell, heightStepM: f.step, height: f.raw, cover: f.cover }, { x: 0, y: 0, sizeM: 1500, facing: 180 }, SIM.HALF);
}
type Row = Fought & { readonly on: 'narrow' | 'standard' | 'open' };
const units = (us: Army): CampaignUnit[] => us.map(u => ({ ...u, id: 0, name: '' })), raw = (c: Case): number => strength(units(c.a)) / strength(units(c.d));
/** Battles where the attackers have 0.9 to 2.6 times the strength of the defenders, without what the ground is worth. */
const drawn = (n: number): Case[] => cases('drawn', n * 12).filter(c => c.how !== 'gate' && raw(c) > 0.9 && raw(c) < 2.6).slice(0, n);

if (process.argv[1] === import.meta.filename) {
  const [folder, ...more] = process.argv.slice(2), [n = 200, workers = 6] = more.map(Number), part = process.env.NARROW_PART;
  if (!folder) throw new Error('Say in which folder the battles go.');
  mkdirSync(folder, { recursive: true });
  const read = (): Row[] => readdirSync(folder).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x) as Row));
  if (part !== undefined) {
    const done = new Set(read().map(r => `${r.on} ${r.id}`)), pass = await Promise.all(file.averages!['mountain-pass']!.map(groundOf)), gap = narrows();
    for (const [i, { c, on }] of drawn(n).flatMap((c, k) => (k % 4 ? ['narrow'] as const : ['narrow', 'standard', 'open'] as const).map(on => ({ c, on }))).entries()) {
      if (i % workers !== +part || done.has(`${on} ${c.id}`)) continue;
      const r = on === 'narrow' ? fight({ ...c, how: 'narrows' }, gap) : fight({ ...c, how: 'stand' }, on === 'standard' ? pass[c.seed % pass.length] : undefined);
      appendFileSync(join(folder, `${part}.jsonl`), `${JSON.stringify({ ...r, on })}\n`);
    }
  } else {
    await Promise.all(Array.from({ length: workers }, (_, i) => new Promise<void>((ok, no) => spawn(process.execPath, ['--import', 'tsx', import.meta.filename, folder, String(n), String(workers)], { stdio: 'inherit', env: { ...process.env, NARROW_PART: String(i) } }).on('exit', c => (c ? no(new Error(`part ${i} stopped`)) : ok())))));
    const all = read(), sum = (x: readonly number[]): number => x.reduce((a, b) => a + b, 0), at = (xs: number[], q: number): number => xs.sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))] ?? NaN, pct = (x: number): number => Math.round(100 * x);
    for (const on of ['narrow', 'standard', 'open'] as const) {
      const rows = all.filter(r => r.on === on), won = rows.filter(r => r.winner !== -1), t = rows.map(r => r.t);
      // The worth of the defenders that makes these results likeliest, and how far it can be off. Then the worth and the power together, since numbers can count for less on some ground.
      const fit = (h: number, power: number): number => sum(won.map(r => { const o = (raw(r) * 100 / h) ** power, p = o / (1 + o); return Math.log(Math.max(1e-6, r.winner === 0 ? p : 1 - p)); })), like = (h: number): number => fit(h, on === 'narrow' ? SETTLE_NARROWS_POWER : SETTLE_POWER);
      const grid = Array.from({ length: 200 }, (_, i) => 80 + i), best = grid.reduce((a, b) => (like(b) > like(a) ? b : a)), near = grid.filter(h => like(h) > like(best) - 2);
      console.log(`\n${on}: ${rows.length} battles, ${rows.length - won.length} without a winner, half within ${at(t, 0.5)} s, nine in ten within ${at(t, 0.9)} s, the longest ${Math.max(...t)} s.\nDefenders are worth ${best} for 100, ${near[0]} to ${near.at(-1)}.`);
      const powers = Array.from({ length: 31 }, (_, i) => 1 + i / 2).map(p => { const h = grid.reduce((a, b) => (fit(b, p) > fit(a, p) ? b : a)); return { p, h, l: fit(h, p) }; }), top = powers.reduce((a, b) => (b.l > a.l ? b : a)), ok = powers.filter(x => x.l > top.l - 2);
      console.log(`  with the power free: ${top.p} (${ok[0]!.p} to ${ok.at(-1)!.p}), worth ${top.h}`);
      for (const [lo, hi] of [[0.9, 1.2], [1.2, 1.5], [1.5, 1.9], [1.9, 2.6]] as const) { const r = won.filter(x => raw(x) > lo && raw(x) <= hi); console.log(`  attackers ${lo} to ${hi} times as strong: defenders win ${r.filter(x => x.winner === 1).length} of ${r.length}`); }
      for (const w of [0, 1] as const) {
        const r = won.filter(x => x.winner === w), b = 1 - w, men = (x: Row, k: number): number => count(k ? x.d : x.a), s = (x: Row, k: number): number => strength(units(k ? x.d : x.a));
        const paid = r.map(x => sum(x.k[w]!) / ((s(x, b) * men(x, w)) / s(x, w))), dead = r.map(x => sum(x.k[b]!) / men(x, b));
        console.log(`  when ${w ? 'defenders' : 'attackers'} win (${r.length}): price ${pct(at(paid, 0.1))} to ${pct(at(paid, 0.9))}, of the beaten killed ${pct(at(dead, 0.1))} to ${pct(at(dead, 0.9))}`);
      }
      console.log(`  the rule with SETTLE_HOLDS ${SETTLE_HOLDS.narrows}: ${won.filter(x => (chances(units(x.a), units(x.d), on === 'narrow' ? 'narrows' : 'stand').chance > 5000) === (x.winner === 0)).length} of ${won.length} called right`);
    }
  }
}
