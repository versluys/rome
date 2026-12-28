// What a shut gate is worth to those who hold it (#373): the numbers SETTLE_SHUT in src/campaign/rules.ts. One command:
//   npx tsx tests/campaign/settling/sieges.ts <folder> [battles of each way] [workers] [strengths of the gate, as 300,600]
// It takes random battles at a gate of battles.ts, armies of any size against garrisons and armies, but only those where the
// attackers are worth 90 to 190 in 100 of the defenders, because all others end the same way whatever the gate. Each is fought several times
// in the real rules with the computer on both sides: with the gate open as it is at a place without a wall of stone, and shut
// against a ram, a sappers' roof and axes alone. Battles that are in the folder already are not fought again. Then it prints the
// number for each way that fits best who won, with all other numbers as they are in rules.ts, and what winning costs beside SETTLE_PRICE and SETTLE_KILLED.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FLED_BACK_PERCENT, SETTLE_KILLED, SETTLE_POWER, SETTLE_PRICE, SIEGE } from '../../../src/campaign/rules';
import { strength } from '../../../src/campaign/settle';
import { cases, count, fight, type Case, type Fought } from './battles';

const [folder, each = '40', workers = '2', gates = String(SIEGE.gate), part] = process.argv.slice(2);
if (!folder) throw new Error('Say in which folder the battles go.');
mkdirSync(folder, { recursive: true });
const WAYS = [{}, ...gates.split(',').flatMap(g => (['ram', 'roof', 'axes'] as const).map(shut => ({ shut, gate: +g })))], nameOf = (w: Pick<Case, 'shut' | 'gate'>): string => (w.shut ? `${w.shut} ${w.gate}` : 'open'), units = (us: Case['a']) => us.map(u => ({ ...u, id: 0, name: '' })), ratio = (b: Case): number => strength(units(b.a), 'gate') / strength(units(b.d), 'gate');
const read = (): Fought[] => readdirSync(folder).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x) as Fought));

if (part !== undefined) {
  const done = new Set(read().map(b => b.id)), out = join(folder, `sieges-${part}.jsonl`);
  const all = cases('drawn', 30 * +each).filter(c => c.how === 'gate' && ratio(c) > 0.9 && ratio(c) < 1.9).slice(0, +each).flatMap(c => WAYS.map((w): Case => ({ ...c, ...w, id: `${c.id} ${nameOf(w)}` })));
  all.forEach((c, i) => { if (Math.floor(i / WAYS.length) % +workers === +part && !done.has(c.id)) appendFileSync(out, `${JSON.stringify(fight(c))}\n`); });
} else {
  await Promise.all(Array.from({ length: +workers }, (_, i) => new Promise<void>((ok, no) => spawn(process.execPath, [...process.execArgv, process.argv[1]!, folder, each, workers, gates, String(i)], { stdio: 'inherit' }).on('exit', c => (c ? no(new Error(`worker ${i} stopped with ${c}`)) : ok())))));
  const all = read(), pct = (x: number): number => Math.round(100 * x), sum = (ns: readonly number[]): number => ns.reduce((a, b) => a + b, 0);
  const at = (xs: readonly number[], q: number): number => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.round(q * (s.length - 1))]! : 0; };
  const killed = (b: Fought, k: 0 | 1): number => sum(b.k[k]!), gone = (b: Fought, k: 0 | 1): number => sum(b.k[k]!.map((x, i) => x + b.f[k]![i]! - Math.floor((b.f[k]![i]! * FLED_BACK_PERCENT) / 100)));
  for (const w of WAYS.map(nameOf)) {
    const mine = all.filter(b => nameOf(b) === w), bs = mine.filter(b => b.winner !== -1).map(b => ({ b, x: ratio(b) }));
    const wrong = (n: number): number => sum(bs.map(({ b, x }) => { const z = SETTLE_POWER * Math.log((x * 100) / n); return Math.log(1 + Math.exp(b.winner === 0 ? -z : z)); }));
    const tried = Array.from({ length: 220 }, (_, i) => 80 + i), best = tried.reduce((a, b) => (wrong(b) < wrong(a) ? b : a)), near = tried.filter(n => wrong(n) <= wrong(best) + 2);
    console.log(`${w}: ${mine.length} battles, ${mine.length - bs.length} without a winner, attackers win ${bs.filter(x => x.b.winner === 0).length}; the middle one lasts ${at(mine.map(b => b.t), 0.5)} s. Holds ${best}, and ${near[0]} to ${near.at(-1)} would fit almost as well.`);
    console.log(`  attackers win, by how much stronger they are: ${[0, 75, 100, 125, 150, 175, 200, 250].map((from, i, a) => { const xs = bs.filter(x => x.x * 100 >= from && x.x * 100 < (a[i + 1] ?? Infinity)); return `${from}+: ${xs.filter(x => x.b.winner === 0).length} of ${xs.length}`; }).join(', ')}`);
    for (const k of [0, 1] as const) {
      const xs = bs.filter(x => x.b.winner === k).map(({ b }) => { const [won, lose] = k ? [b.d, b.a] : [b.a, b.d]; return { price: (gone(b, k) * strength(units(won), 'gate')) / (count(won) * strength(units(lose), 'gate')), dead: killed(b, (1 - k) as 0 | 1) / count(lose) }; });
      const span = (ns: readonly number[]): string => `${pct(at(ns, 0.1))} to ${pct(at(ns, 0.9))}`;
      if (xs.length) console.log(`  when the ${k ? 'defenders' : 'attackers'} win (${xs.length}): price ${span(xs.map(x => x.price))} (rules.ts ${SETTLE_PRICE.gate[k].join(' to ')}), killed ${span(xs.map(x => x.dead))} (${SETTLE_KILLED.gate[k].join(' to ')})`);
    }
  }
}
