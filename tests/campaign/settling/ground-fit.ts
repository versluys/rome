// Reads off the battles of ground.ts how much each ground helps the defenders.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chances } from '../../../src/campaign/settle';
import { SETTLE_POWER } from '../../../src/campaign/rules';
import type { CampaignUnit } from '../../../src/shared/campaign';
import { FLAT, squares, type OnGround } from './ground';

const units = (us: OnGround['a']): CampaignUnit[] => us.map(u => ({ ...u, id: 0, name: '' })), mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length), sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

interface Row { readonly site: string; readonly army: string; readonly won: boolean; /** What the rule says on the open field. */ readonly z: number }
/**
 * How much stronger the defenders are on each ground, as a logarithm, with how unsure that is. A battle is a coin: its chance goes by the
 * rule, by what the rule gets wrong about these two armies (the same on every ground), and by the ground. Both of those lean toward
 * nothing until the battles say otherwise, by as much as the battles themselves show that armies and grounds differ.
 */
export function fit(rows: readonly Row[]): { readonly of: ReadonlyMap<string, { readonly x: number; readonly sd: number }>; readonly spread: number } {
  const sites = [...new Set(rows.map(r => r.site))].filter(s => s !== FLAT), armies = [...new Set(rows.map(r => r.army))], P = SETTLE_POWER;
  const x = new Map(sites.map(s => [s, 0])), b = new Map(armies.map(a => [a, 0])), vx = new Map(sites.map(s => [s, 0])), vb = new Map(armies.map(a => [a, 0]));
  let tau = 0.1, sigma = 1;
  for (let round = 0; round < 400; round++) {
    const p = (r: Row): number => sigmoid(r.z + b.get(r.army)! - P * (x.get(r.site) ?? 0));
    const step = (keys: readonly string[], of: (r: Row) => string, at: Map<string, number>, v: Map<string, number>, k: number, wide: number): void => {
      const by = new Map(keys.map(s => [s, [-at.get(s)! / wide ** 2, 1 / wide ** 2]]));
      for (const r of rows) { const g = by.get(of(r)); if (!g) continue; const q = p(r); g[0]! += k * ((r.won ? 1 : 0) - q); g[1]! += k * k * q * (1 - q); }
      for (const s of keys) { const [g, h] = by.get(s)!; at.set(s, at.get(s)! + g! / h!); v.set(s, 1 / h!); }
    };
    step(sites, r => r.site, x, vx, -P, tau); step(armies, r => r.army, b, vb, 1, sigma);
    if (round > 20) { tau = Math.max(0.005, Math.sqrt(mean(sites.map(s => x.get(s)! ** 2 + vx.get(s)!)))); sigma = Math.max(0.05, Math.sqrt(mean(armies.map(a => b.get(a)! ** 2 + vb.get(a)!)))); }
  }
  return { of: new Map(sites.map(s => [s, { x: x.get(s)!, sd: Math.sqrt(vx.get(s)!) }])), spread: tau };
}

export function report(all: readonly OnGround[], write: boolean): void {
  const done = all.filter(b => b.winner !== -1), rows = done.map(b => { const { ratio } = chances(units(b.a), units(b.d), b.how); return { site: b.site, army: b.id, how: b.how, won: b.winner === 0, z: SETTLE_POWER * Math.log(ratio / 100) }; });
  console.log(`${all.length} battles: ${all.length - done.length} without a winner, the longest ${Math.max(...all.map(b => b.t))} s.`);
  const both = fit(rows), open = fit(rows.filter(r => r.how === 'open')), stand = fit(rows.filter(r => r.how === 'stand')), pct = (n: number): string => `${Math.round(100 * n)}%`, factor = (x: number | undefined): number => Math.round(100 * Math.exp(x ?? 0));
  const won = (site: string, how?: string): string => pct(mean(rows.filter(r => r.site === site && (!how || r.how === how)).map(r => +r.won)));
  console.log(`Grounds differ by ${pct(both.spread)}. In the open alone ${pct(open.spread)}, against a stand ${pct(stand.spread)}.\n\n| Ground | Battles | Attackers win, open | stand | Defenders count, for 100 | give or take | from the open ones alone | from the stands alone |\n|---|---|---|---|---|---|---|---|`);
  const sites = [FLAT, ...squares.keys()].filter(s => rows.some(r => r.site === s)), out = sites.filter(s => s !== FLAT).sort((a, b) => both.of.get(b)!.x - both.of.get(a)!.x);
  for (const s of [FLAT, ...out]) { const f = both.of.get(s); console.log(`| ${s} | ${rows.filter(r => r.site === s).length} | ${won(s, 'open')} | ${won(s, 'stand')} | ${f ? factor(f.x) : 100} | ${f ? pct(f.sd) : ''} | ${f ? factor(open.of.get(s)?.x) : ''} | ${f ? factor(stand.of.get(s)?.x) : ''} |`); }
  // Held back: every army in turn is left out in one of six parts, the grounds are read off the others, and the rule is asked about it with and without them.
  const armies = [...new Set(rows.map(r => r.army))], off = (p: number, w: boolean): number => -Math.log(Math.max(1e-6, w ? p : 1 - p)), miss = { without: 0, with: 0 };
  for (let k = 0; k < 6; k++) {
    const out = new Set(armies.filter((_, i) => i % 6 === k)), f = fit(rows.filter(r => !out.has(r.army)));
    for (const r of rows) if (out.has(r.army) && r.site !== FLAT) { miss.without += off(sigmoid(r.z), r.won); miss.with += off(sigmoid(r.z - SETTLE_POWER * (f.of.get(r.site)?.x ?? 0)), r.won); }
  }
  const n = rows.filter(r => r.site !== FLAT).length;
  console.log(`\nHow far the rule is off for armies it was not read from (less is better, 0.693 is a coin): ${(miss.without / n).toFixed(3)} without the ground, ${(miss.with / n).toFixed(3)} with it.`);
  // What the ground does to the losses: the killed of each side, in a hundred, against the same battles on the open field.
  const dead = (b: OnGround, k: number): number => b.k[k]!.reduce((x, y) => x + y, 0) / (k ? b.d : b.a).reduce((x, u) => x + u.men, 0);
  for (const w of [0, 1]) { const on = (flat: boolean): OnGround[] => done.filter(b => b.winner === w && (b.site === FLAT) === flat); console.log(`Killed when side ${w} wins, open field and real ground: side 0 ${pct(mean(on(true).map(b => dead(b, 0))))} ${pct(mean(on(false).map(b => dead(b, 0))))}, side 1 ${pct(mean(on(true).map(b => dead(b, 1))))} ${pct(mean(on(false).map(b => dead(b, 1))))}.`); }
  if (!write) return;
  const file = join(import.meta.dirname, '../../../src/campaign/rules.ts'), was = readFileSync(file, 'utf8'), text = [...squares.keys()].filter(s => both.of.has(s)).map(s => `'${s}': ${factor(both.of.get(s)!.x)}`).join(', ').replace(/(.{110,}?), /g, '$1,\n  ');
  const now = was.replace(/(export const SETTLE_GROUND[^=]*= \{)[^}]*\}/, (_, head: string) => `${head}\n  ${text},\n}`);
  if (now === was) console.log('\nrules.ts has these numbers already.'); else { writeFileSync(file, now); console.log('\nWritten to rules.ts.'); }
}
