// npx tsx tests/campaign/story/throne.ts [seeds] [turns] [workers]
// The throne in a treaty (#427), measured in the civil war with the simple player: when a sibling would give it up for nothing or for coin he has,
// how often one offers it or asks for his, and what an ally does with the city he names. For that both siblings yield in turn 6, and he
// always names the nearest city their generals dare to go for.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { weigh } from '../../../src/campaign/envoys';
import { purseOf } from '../../../src/campaign/sides';
import { agree, unitOf } from '../../../src/campaign/terms';
import { TREATY } from '../../../src/campaign/rules';
import { stanceOf } from '../../../src/campaign/peace';
import { sidesOf, type CampaignState, type HeirId, type SideId, type Term } from '../../../src/shared/campaign';
import { land as bare } from '../tin';
import { HEIRS, play } from './play';

const [seeds = '6', turns = '40', workers = '6', part] = process.argv.slice(2);
interface Out { how: 'asks' | 'ally'; heir: HeirId; free: Record<string, number>; coin: Record<string, number>; best: Record<string, number>; brings: string[]; named: number; treason: number; stolen: number; intel: Record<string, number>; taken: number; lapsed: number; days: number[]; own: number; hers: number; end?: string }
const jobs = Array.from({ length: +seeds }, (_, i) => HEIRS.flatMap(heir => (['asks', 'ally'] as const).map(how => ({ how, heir, seed: i + 1 })))).flat();
function run({ how, heir, seed }: (typeof jobs)[number]): Out {
  const o: Out = { how, heir, free: {}, coin: {}, best: {}, brings: [], named: 0, treason: 0, stolen: 0, intel: {}, taken: 0, lapsed: 0, days: [], own: 0, hers: 0 }, others = HEIRS.filter(h => h !== heir);
  let was: CampaignState['called']; const sly = new Set<SideId>();
  const row = play(heir, 'average', seed, +turns, (s, engine) => {
    const l = bare.of ? bare.of(s) : bare;
    if (how === 'asks') {
      for (const f of others) if (s.out?.[f] === undefined && !s.yielded?.[f]) {
        const n = weigh(l, s, f, [{ t: 'throne', by: f }]).reduce((k, r) => k + r.leans, 0), buys = Math.min(TREATY.bought, Math.floor(purseOf(s, heir).coin / unitOf(l, s, f)));
        o.best[f] = Math.max(o.best[f] ?? -99, n); if (n > 0) o.free[f] ??= s.turn; if (n + buys > 0) o.coin[f] ??= s.turn;
      }
      // With a truce in the offer where they are at war, or alone at peace: the first turn each would show him what it sees for coin he has.
      for (const f of sidesOf(s)) if (f !== heir && s.out?.[f] === undefined && o.intel[f] === undefined) {
        const n = weigh(l, s, f, [...(stanceOf(s, f, heir) === 'war' ? [{ t: 'truce' as const, turns: 8 }] : []), { t: 'intel', by: f, turns: 8 }]).reduce((k, r) => k + r.leans, 0);
        if (n + Math.min(TREATY.bought, Math.floor(purseOf(s, heir).coin / unitOf(l, s, f))) > 0) o.intel[f] = s.turn;
      }
      for (const e of s.envoys ?? []) { const x = e.brings?.find((t): t is Extract<Term, { t: 'throne' }> => t.t === 'throne'); if (x && e.there === s.turn) o.brings.push(`${x.by === heir ? 'asks' : 'gives'} ${s.turn}`); }
      return s;
    }
    if (s.turn === 6) for (const f of others) if (s.out?.[f] === undefined) s = agree(l, s, f, [{ t: 'throne', by: f }]);
    for (const f of others) {
      const before = was?.[f], now = s.called?.[f];
      if (before && !now) { if (s.regions[before.place.replace('capital:', '')] === f) { o.taken++; if (sly.has(f)) o.stolen++; o.days.push(s.turn - before.since); } else o.lapsed++; }
      if (now && s.turn - now.since < 12) continue;
      const t = engine.diplomacy!.relations(s).find(r => r.faction === f)?.ally?.targets?.find(x => !x.hard && x.place !== now?.place), r = t && engine.apply(s, { kind: 'call', ally: f as SideId, place: t.place });
      if (now && r?.ok) o.lapsed++;
      if (r?.ok) { s = r.state; o.named++; if (t!.costs) { o.treason++; sly.add(f); } else sly.delete(f); }
    }
    was = s.called; o.hers = Object.values(s.regions).filter(x => s.yielded?.[x] === heir).length; o.own = Object.values(s.regions).filter(x => x === heir).length;
    return s;
  });
  if (row.end) o.end = `${row.end.how} ${row.end.turn}`;
  return o;
}
if (part !== undefined) for (const [i, j] of jobs.entries()) { if (i % +workers === +part) console.log(JSON.stringify(run(j))); }
else {
  const all = (await Promise.all(Array.from({ length: +workers }, (_, i) => new Promise<string>((ok, no) => {
    const p = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), seeds, turns, workers, String(i)], { stdio: ['ignore', 'pipe', 'inherit'] }); let text = '';
    p.stdout.on('data', d => { text += d; }); p.on('exit', code => (code ? no(new Error(`part ${i} stopped with ${code}`)) : ok(text)));
  })))).flatMap(x => x.split('\n').filter(Boolean).map(l => JSON.parse(l) as Out));
  for (const heir of HEIRS) {
    const asks = all.filter(o => o.heir === heir && o.how === 'asks'), ally = all.filter(o => o.heir === heir && o.how === 'ally'), sum = (f: (o: Out) => number): number => ally.reduce((n, o) => n + f(o), 0);
    console.log(`\nHe is ${heir}, ${asks.length} campaigns`);
    for (const f of HEIRS) if (f !== heir) console.log(`  ${f} would yield for nothing from turn ${asks.map(o => o.free[f] ?? '-').join(' ')}; for coin he has from ${asks.map(o => o.coin[f] ?? '-').join(' ')}; at best weighs ${asks.map(o => o.best[f] ?? '-').join(' ')}`);
    console.log(`  would sell intel for coin he has: ${asks.map(o => Object.entries(o.intel).map(([f, t]) => `${f} ${t}`).join(' ') || 'nobody').join(' | ')}`);
    console.log(`  envoys about the throne: ${asks.map(o => o.brings.join(', ') || 'none').join(' | ')}`);
    console.log(`  allies from turn 6: ${sum(o => o.named)} cities named (${sum(o => o.treason)} by treason), ${sum(o => o.taken)} taken (${sum(o => o.stolen)}) after ${ally.flatMap(o => o.days).sort((a, b) => a - b).join(' ')} turns, ${sum(o => o.lapsed)} not; at the end he has ${ally.map(o => `${o.own}+${o.hers}`).join(' ')}; ended ${ally.map(o => o.end ?? '-').join(' ')}`);
  }
}
