import { SIM } from '../sim';
import { buildNav } from '../sim/walls';
import { battleWalls } from '../campaign/battles';
import type { ArmySpec, Wall } from '../shared/battle';
const CITY = battleWalls({ battle: { place: 'capital:x' } } as never) as readonly Wall[];
if (process.argv[2] === 'show') { console.log(CITY, SIM.HALF); process.exit(); }
const gz = Math.min(...CITY.flatMap(w => [w.z1, w.z2]));
const att: ArmySpec = SIM.ARMIES[0]!;
const row = (ts: string[], z0: number): ArmySpec => { const foot = ts.filter(t => SIM.TYPES[t]!.cls !== 'archer'), bow = ts.filter(t => SIM.TYPES[t]!.cls === 'archer');
  return { name: 'garrison', captain: '', stand: true, units: [...foot.map((t, i) => ({ t, n: t + i, x: (i - (foot.length - 1) / 2) * 44, z: z0 })), ...bow.map((t, i) => ({ t, n: t + i, x: (i - (bow.length - 1) / 2) * 44, z: z0 + 30 }))] }; };
const GAR: Record<string, string[]> = { small: ['al_palm', 'al_quarry', 'archer'], big: ['al_palm', 'al_palm', 'al_quarry', 'al_axe', 'archer', 'archer'], equal: ['heavy', 'heavy', 'heavy', 'rr_marine', 'rr_marine', 'archer', 'archer'] };
const free = CITY.flatMap(w => [[w.x1, w.z1], [w.x2, w.z2]]).filter(p => Math.abs(p[1]! - gz) < 0.5 && Math.abs(p[0]!) < 16);
const DOOR: Wall = { x1: free[0]![0]!, z1: free[0]![1]!, x2: free[1]![0]!, z2: free[1]![1]! };
/** The piece west of the gate with a hole of `w` metres, its middle 40 m from the gate's. */
const holed = (list: readonly Wall[], w: number): Wall[] => list.flatMap(p => { const near = Math.min(Math.abs(p.x1), Math.abs(p.x2)) < 16 && Math.min(p.x1, p.x2) < -20; if (!near) return [p];
  const [a, b] = Math.abs(p.x1) < Math.abs(p.x2) ? [[p.x1, p.z1], [p.x2, p.z2]] : [[p.x2, p.z2], [p.x1, p.z1]] as number[][], L = Math.hypot(b![0]! - a![0]!, b![1]! - a![1]!), at = (d: number) => [a![0]! + (b![0]! - a![0]!) * d / L, a![1]! + (b![1]! - a![1]!) * d / L], m = Math.min(L - w / 2 - 6, 30), q = at(m - w / 2), r = at(m + w / 2);
  return [{ x1: a![0]!, z1: a![1]!, x2: q[0]!, z2: q[1]! }, { x1: r[0]!, z1: r[1]!, x2: b![0]!, z2: b![1]! }]; });
type Way = { name: string; shut?: number; hole?: boolean };
const WAYS: Way[] = [{ name: 'open' }, { name: 'shut 60', shut: 60 }, { name: 'shut 240', shut: 240 }, { name: 'open+breach', hole: true }];
const [g, only, n0, n1] = [process.argv[2]!, process.argv[3]!, Number(process.argv[4] ?? 1), Number(process.argv[5] ?? 4)];
for (const w of WAYS.filter(w => only === 'all' || w.name === only)) {
  let won = 0, ka = 0, kd = 0, T = 0, wait = 0; const t0 = Date.now(), N = n1 - n0 + 1;
  for (let seed = n0; seed <= n1; seed++) {
    const base = w.hole ? holed(CITY, 14) : [...CITY];
    SIM.init({ seed, walls: w.shut ? [...base, DOOR] : base, armies: [att, row(GAR[g]!, gz + 14)] }); SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
    let near = -1, shut = !!w.shut; const S = SIM.S as unknown as { walls: Wall[]; nav: unknown; t: number; over: boolean; winner: number };
    while (!S.over && S.t < 1500) { SIM.step();
      if (shut) { if (near < 0 && SIM.S.units.some(u => u.side === 0 && u.T.cls === 'inf' && Math.hypot(u.mx, u.mz - gz) < 35)) near = S.t;
        if (near > 0 && S.t - near > w.shut!) { S.walls = base; S.nav = buildNav(base, SIM.HALF); shut = false; wait += SIM.S.units.filter(u => u.side === 0).reduce((k, u) => k + u.killed, 0); } } }
    const k = (s: number) => SIM.S.units.filter(u => u.side === s).reduce((a, u) => a + u.killed, 0);
    won += S.winner === 0 ? 1 : 0; ka += k(0); kd += k(1); T += S.t;
  }
  const men = (a: ArmySpec) => a.units.reduce((k, u) => k + SIM.TYPES[u.t]!.men, 0);
  console.log(`${g} ${men(att)}v${men(row(GAR[g]!, 0))} ${w.name}: won ${won}/${N}, attackers killed ${Math.round(ka / N)} (before it opened ${Math.round(wait / N)}), defenders ${Math.round(kd / N)}, ${Math.round(T / N)} s, took ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
