// A gate that a ram opens at 195 s, and a hole that comes at some time after it. Compare flank.ts.
import { SIM } from '../sim';
import { buildNav } from '../sim/walls';
import { battleWalls } from '../campaign/battles';
import type { ArmySpec, Unit, Wall } from '../shared/battle';
const CITY = battleWalls({ battle: { place: 'capital:x' } } as never) as readonly Wall[];
const rest = CITY.filter(p => p.x2 !== -15 && p.x1 !== 15), east = CITY.find(p => p.x1 === 15)!, west: Wall = { x1: -15, z1: 66, x2: -130, z2: 66 };
// the ends of the gate come first, so that it stays gate 0 when the hole opens
const OPEN: Wall[] = [west, east, ...rest], HOLED: Wall[] = [{ x1: -15, z1: 66, x2: -108, z2: 66 }, east, { x1: -122, z1: 66, x2: -130, z2: 66 }, ...rest], DOOR: Wall = { x1: -15, z1: 66, x2: 15, z2: 66 };
const own = ['heavy', 'heavy', 'heavy', 'heavy', 'rr_marine', 'rr_marine'], his = ['al_palm', 'al_palm', 'al_quarry', 'al_axe', 'heavy'];
const A: ArmySpec = { name: 'a', captain: '', units: [...own.map((t, i) => ({ t, n: t + i, x: -130 + i * 46, z: -80 })), { t: 'archer', n: 'b1', x: -30, z: -110 }, { t: 'archer', n: 'b2', x: 30, z: -110 }, { t: 'rr_legate', n: 'g', x: 0, z: -140 }] };
const B: ArmySpec = { name: 'b', captain: '', stand: true, units: [...his.map((t, i) => ({ t, n: t + i, x: (i - 2) * 27, z: 80 + 12 * (i % 2) })), { t: 'archer', n: 'x', x: -20, z: 110 }, { t: 'archer', n: 'y', x: 20, z: 110 }] };
const [hole, n0, n1] = process.argv.slice(2).map(Number) as [number, number, number], GATE = 195, GO = Number(process.argv[5] ?? GATE); let won = 0, ka = 0, kd = 0, T = 0, before = 0; const N = n1 - n0 + 1;
for (let seed = n0; seed <= n1; seed++) {
  SIM.init({ seed, walls: [...OPEN, DOOR], armies: [A, B] }); SIM.setAI(0, false); SIM.setAI(1, true); SIM.start(); const S = SIM.S as unknown as { walls: Wall[]; nav: { gates: { x: number }[] }; over: boolean; t: number; winner: number };
  const mine = SIM.S.units.filter(u => u.side === 0), foot = mine.filter(u => u.T.cls === 'inf'), bows = mine.filter(u => u.T.cls === 'archer'), foes = () => SIM.S.units.filter(u => u.side === 1 && u.state === 'ready');
  foot.forEach((u, i) => SIM.orderMove([u], hole && i < 2 ? -125 + i * 30 : hole ? -10 + (i - 2) * 36 : -100 + i * 40, 10, false)); SIM.orderMove(bows, 0, -20, false);
  let gate = false, down = false, next = GO + 1;
  while (!S.over && S.t < 1300) { SIM.step();
    if (!gate && S.t >= GATE) { gate = true; S.walls = OPEN; S.nav = buildNav(OPEN, SIM.HALF) as never; }
    if (hole && !down && S.t >= hole) { down = true; S.walls = HOLED; S.nav = buildNav(HOLED, SIM.HALF) as never; if (Math.abs(S.nav.gates[0]!.x) > 1 || S.nav.gates.length !== 2) throw new Error('gate order'); before++; }
    if (S.t >= next) { next += 8; for (const u of [...foot, ...bows]) { const i = foot.indexOf(u), h = hole && i >= 0 && i < 2; if (h && !down) continue; const q = u as unknown as { order: { kind: string }; engaged: boolean }; if (u.state !== 'ready' || q.engaged || q.order.kind === 'attack') continue; const d = (f: Unit) => Math.hypot(f.mx - (h ? -115 : 0), f.mz - 66), t = foes().sort((a, b) => d(a) - d(b))[0]; if (t) SIM.orderAttack([u], t); } } }
  const k = (s: number) => SIM.S.units.filter(u => u.side === s).reduce((a, u) => a + u.killed, 0); won += S.winner === 0 ? 1 : 0; ka += k(0); kd += k(1); T += S.t; }
console.log(`gate at ${GATE} s, hole ${hole ? 'at ' + hole + ' s' : 'none'}: won ${won}/${N}, attackers killed ${Math.round(ka / N)}, defenders ${Math.round(kd / N)}, ${Math.round(T / N)} s, all attack from ${GO} s, hole opened in ${before}`);
