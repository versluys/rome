// The watch above the gate (#373): some twenty men of the garrison who are drawn only. They stand on the walk behind the teeth, drop
// the stones, duck when arrows come, and run to the towers when the gate is about to go. No unit, nobody's order and nobody's count.
import type { GateView } from '../../shared/battle';
import { SIDE } from '../hud/faction-colors';
import type { MeshKit } from '../scene/mesh-kit';
import { setY } from '../scene/matrices';
import type { BattleStateView, SoldierView, UnitView } from '../sim-view';
import { BoxCrowd, CrowdView, DESKTOP_LOD, PHONE_LOD, TroopCrowd, type Crowd } from '../soldiers/crowd';
import { drawn } from '../soldiers/figures';
import { soldierMesh } from '../soldiers/meshes';
import { Mover } from '../soldiers/mover';
import { GATE } from './props';
import { hash } from './shape';

const MEN = 20;
/** Seconds before the gate falls at which they run for the towers, and how fast (metres a second). */
const LEAVE = 6.5, RUN = 3.4;
interface Man { x: number; y: number; z: number; a: number; vx: number; vz: number; lunge: number; alive: boolean; state: string; readonly u: unknown; cd: number; mcd: number; down: number; surge: number; rank: number; phase: number }

export class Watch {
  private readonly view: CrowdView | null; private readonly crowd: Crowd; private readonly mover: Mover | null; private readonly men: Man[] = []; private last = 0; private duck = 0;
  constructor(kit: MeshKit, S: BattleStateView, private readonly gate: GateView, private readonly inward: number, private readonly H: (x: number, z: number) => number, baked: boolean, phone: boolean) {
    // the garrison's own javelin men, else its archers, else whoever is on foot
    const of = (f: (u: UnitView) => boolean): UnitView | undefined => S.units.find(u => u.side === 1 && f(u)), u = of(k => k.T.cls === 'skirm') ?? of(k => k.T.cls === 'archer') ?? of(k => !k.T.mounted) ?? S.units[0]!;
    this.view = baked && !u.T.mounted ? new CrowdView(kit.scene, phone ? PHONE_LOD : DESKTOP_LOD) : null;
    this.crowd = this.view ? new TroopCrowd(this.view, drawn(u.T, 1, SIDE[1].faction).man, MEN, false, false, SIDE[1].dye) : new BoxCrowd(soldierMesh(kit, u.T.key, u.T.cls, 1), MEN);
    this.mover = this.view ? new Mover(MEN) : null;
    const like = { T: u.T, form: 'normal', engaged: false, order: { kind: 'idle' } };
    for (let i = 0; i < MEN; i++) this.men.push({ x: this.spot(i), y: 0, z: 0, a: 0, vx: 0, vz: 0, lunge: 0, alive: true, state: 'form', u: like, cd: 0, mcd: 0, down: 0, surge: 0, rank: 1, phase: hash(i) * 6 });
  }
  private spot(i: number): number { const w = this.gate.width - 1.6; return -w / 2 + ((i + 0.5) / MEN) * w + (hash(i, 3) - 0.5) * 0.6; }
  /** Somebody up there lets a stone or a jar go, at this place along the gate. */
  drops(k: number): void { let b = this.men[0]!; for (const m of this.men) if (Math.abs(m.x - k) < Math.abs(b.x - k)) b = m; b.lunge = 1; }
  frame(S: BattleStateView): void {
    const g = this.gate, dt = Math.min(0.5, Math.max(0, S.t - this.last)), c = Math.cos(this.inward), n = Math.sin(this.inward); if (S.t < this.last) this.men.forEach((m, i) => { m.x = this.spot(i); m.alive = true; }); this.last = S.t;
    const gone = g.state === 'down', leave = gone || (g.eta !== null && g.eta < LEAVE); this.duck += ((g.watch ? 0 : 1) - this.duck) * Math.min(1, dt * 5);
    this.view?.begin();
    this.men.forEach((m, i) => {
      const o = i * 16; if (gone) m.alive = false;
      const from = this.spot(i), to = leave ? Math.sign(from) * (g.width / 2 + 1.5) : from, d = to - m.x, v = Math.abs(d) < 0.05 ? 0 : Math.sign(d) * Math.min(RUN, Math.abs(d) * 4); m.x += v * dt; if (Math.abs(m.x) > g.width / 2 + 0.3) m.alive = false; else if (!gone) m.alive = true;
      if (!m.alive) { this.crowd.buf.fill(0, o, o + 16); return; }
      // local: x along the gate, z into the city; they look out, and run along the walk
      const lz = 0.75 + 0.3 * hash(i, 5), x = g.x + m.x * c + lz * n, z = g.z - m.x * n + lz * c, low = this.duck * (leave ? 0 : 0.62 + 0.14 * hash(i, 6)), y = this.H(x, z) + GATE.walk - low;
      m.a = v ? this.inward + Math.sign(v) * Math.PI / 2 : this.inward + Math.PI + 0.25 * Math.sin(S.t * 0.4 + m.phase); m.vx = v * c; m.vz = -v * n; m.lunge = Math.max(0, m.lunge - dt * 3); m.y = y;
      if (this.mover) this.mover.frame(i, { ...m, x, z } as unknown as SoldierView, this.crowd as TroopCrowd, dt, 0, { blow: () => undefined });
      setY(this.crowd.buf, o, x, y, z, m.a);
    });
    this.crowd.frame();
  }
  dispose(): void { this.crowd.dispose(); }
}
