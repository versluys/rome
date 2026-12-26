import { SIM } from '../sim';
import { battleWalls } from '../campaign/battles';
import type { ArmySpec, Unit, Wall } from '../shared/battle';
const CITY = battleWalls({ battle: { place: 'capital:x' } } as never) as readonly Wall[];
const HOLED: Wall[] = CITY.flatMap(p => p.x2 === -15 ? [{ x1: -130, z1: 66, x2: -62, z2: 66 }, { x1: -48, z1: 66, x2: -15, z2: 66 }] : [p]);
const own = ['heavy', 'heavy', 'heavy', 'heavy', 'rr_marine', 'rr_marine'], his = ['al_palm', 'al_quarry', 'al_axe'];
const A: ArmySpec = { name: 'a', captain: '', units: [...own.map((t, i) => ({ t, n: t + i, x: -130 + i * 46, z: -80 })), { t: 'archer', n: 'b1', x: -30, z: -110 }, { t: 'archer', n: 'b2', x: 30, z: -110 }, { t: 'rr_legate', n: 'g', x: 0, z: -140 }] };
const B: ArmySpec = { name: 'b', captain: '', stand: true, units: [...his.map((t, i) => ({ t, n: t + i, x: (i - 1) * 44, z: 80 })), { t: 'archer', n: 'x', x: -20, z: 110 }, { t: 'archer', n: 'y', x: 20, z: 110 }] };
const [n0, n1] = [Number(process.argv[2]), Number(process.argv[3])];
for (const way of ['gate only', 'gate and breach']) { let won = 0, ka = 0, kd = 0, T = 0; const N = n1 - n0 + 1;
  for (let seed = n0; seed <= n1; seed++) {
    SIM.init({ seed, walls: way === 'gate only' ? CITY : HOLED, armies: [A, B] }); SIM.setAI(0, false); SIM.setAI(1, true); SIM.start();
    const mine = SIM.S.units.filter(u => u.side === 0), foot = mine.filter(u => u.T.cls === 'inf'), bows = mine.filter(u => u.T.cls === 'archer'), foes = () => SIM.S.units.filter(u => u.side === 1 && u.state === 'ready');
    // his foot forms before the gate, two units before the hole; the bows shoot over the wall
    foot.forEach((u, i) => SIM.orderMove([u], way === 'gate only' ? -100 + i * 40 : i < 2 ? -70 + i * 30 : -10 + (i - 2) * 36, 25, false)); SIM.orderMove(bows, 0, -10, false);
    let next = 60; while (!SIM.S.over && SIM.S.t < 1200) { SIM.step();
      if (SIM.S.t >= next) { next += 8; for (const u of [...foot, ...(SIM.S.t > 90 ? bows : [])]) { const o = (u as unknown as { order: { kind: string } }).order, e = (u as unknown as { engaged: boolean }).engaged; if (u.state !== 'ready' || e || o.kind === 'attack') continue;
        const hole = way !== 'gate only' && foot.indexOf(u) < 2 && foot.includes(u), d = (f: Unit) => Math.hypot(f.mx - (hole ? -55 : 0), f.mz - 66), t = foes().sort((a, b) => d(a) - d(b))[0]; if (t) SIM.orderAttack([u], t); } } }
    const k = (s: number) => SIM.S.units.filter(u => u.side === s).reduce((a, u) => a + u.killed, 0); won += SIM.S.winner === 0 ? 1 : 0; ka += k(0); kd += k(1); T += SIM.S.t; }
  console.log(`${way}: won ${won}/${N}, attackers killed ${Math.round(ka / N)}, defenders ${Math.round(kd / N)}, ${Math.round(T / N)} s`); }
