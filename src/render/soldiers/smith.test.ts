import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it, vi } from 'vitest';
import { setY } from '../scene/matrices';
import { diskFetch, readBaked } from '../style/troops/baked';
import { FOOT_TRIS, RIDER_TRIS } from '../style/troops/format';
import { loadTroops } from '../style/troops/load';
import { MAN_BONES, RIDER_BONES } from '../style/troops/rig';
import { FIGURES, troop } from '../style/troops/roster';
import { CrowdView, DESKTOP_LOD, TroopCrowd } from './crowd';
import { HANDS, smithWork } from './smith';
import { kitCode, MARK, marks } from './smithed';

/** The elites come in arms and armor of their own, and no smith adds to them. */
const SMITHED = FIGURES.filter(id => !troop(id).levels);
const data = readBaked();
const tris = (id: (typeof SMITHED)[number], lod: number, piece: 0 | 1): number => { const e = smithWork(id, lod); let n = 0; for (let i = 0; i < e.idx.length; i += 3) if (e.piece[e.idx[i]!] === piece) n++; return n; };

describe('what a smith adds to a man (#359)', () => {
  it('gives every figure better arms and better armor to be seen, far off too', () => {
    for (const id of SMITHED) for (const lod of [0, 1, 2]) for (const piece of [0, 1] as const) expect(tris(id, lod, piece), `${id} level ${lod} ${piece ? 'armor' : 'arms'}`).toBeGreaterThanOrEqual(12); // far off, two plates of eight
  });
  it('costs no more than a third of what the man costs already', () => {
    for (const id of SMITHED) for (const lod of [0, 1, 2]) expect(smithWork(id, lod).idx.length / 3, `${id} level ${lod}`).toBeLessThan((troop(id).horse ? RIDER_TRIS : FOOT_TRIS)[lod]! / 3);
  });
  it('hangs on the bones of the man, near him, and has no holes in its numbers', () => {
    for (const id of SMITHED) {
      const e = smithWork(id, 1), n = e.piece.length, base = data[id]![0]!.pos;
      expect([...e.pos, ...e.nrm, ...e.col, ...e.wgt].every(Number.isFinite), id).toBe(true);
      expect(Math.max(...e.bone)).toBeLessThan(troop(id).horse ? RIDER_BONES : MAN_BONES); expect(Math.max(...e.idx)).toBeLessThan(n);
      for (let i = 0; i < n; i++) expect(e.wgt[i * 3]! + e.wgt[i * 3 + 1]! + e.wgt[i * 3 + 2]!).toBeCloseTo(1, 5);
      for (const k of [0, 1, 2]) { let lo = 9, hi = -9; for (let i = k; i < base.length; i += 3) { lo = Math.min(lo, base[i]!); hi = Math.max(hi, base[i]!); } for (let i = k; i < e.pos.length; i += 3) { expect(e.pos[i]!, id).toBeGreaterThan(lo - 0.12); expect(e.pos[i]!, id).toBeLessThan(hi + 0.32); } }
    }
  });
  it('is a different hand for each people', () => {
    const h = Object.values(HANDS).map(x => `${x.edge} ${x.fine} ${x.plate}`); expect(new Set(h).size).toBe(4); expect(new Set(Object.values(HANDS).map(x => x.plume)).size).toBe(4);
  });
  it('finds the blade in every armed hand, and metal to polish on every armored man, but not in a face or on a horse', () => {
    for (const id of SMITHED) {
      const m = data[id]![0]!, k = marks(id, m.col, m.bone), n = (x: number) => k.reduce((a, b) => a + (b === x ? 1 : 0), 0), man = troop(id).man;
      expect(n(MARK.blade), id).toBeGreaterThan(8);
      if (man.armour === 'mail' || man.armour === 'scale' || man.armour === 'lamellar') expect(n(MARK.worn), id).toBeGreaterThan(300);
      k.forEach((x, i) => { if (x === MARK.worn) expect(m.bone[i * 4], id).toBeLessThan(MAN_BONES); });
    }
  });
  it('draws a crowd in which some are armed in as many calls as a plain one, and tells the men apart by one number', async () => {
    vi.stubGlobal('fetch', diskFetch().fetch); expect(await loadTroops(['heavy'])).toBe(true); vi.unstubAllGlobals();
    const scene = new Scene(new NullEngine()), cam = new FreeCamera('c', new Vector3(0, 5, -20), scene); cam.setTarget(new Vector3(0, 0, 40)); scene.render();
    const view = new CrowdView(scene, DESKTOP_LOD), plain = new TroopCrowd(view, 'heavy', 30), calls = scene.meshes.length, mixed = new TroopCrowd(view, 'heavy', 30, false, true);
    expect(plain.kit).toBeNull(); expect(scene.meshes.length).toBe(calls * 2);
    expect([undefined, {}, { arms: true }, { armor: true }, { arms: true, armor: true }].map(k => kitCode(k as never))).toEqual([0, 0, 1, 2, 3]);
    for (let i = 0; i < 30; i++) { setY(mixed.buf, i * 16, 0, 0, i * 3, 0); mixed.kit![i] = i % 4; }
    view.begin(); mixed.frame();
    const shown = scene.meshes.slice(calls) as unknown as { thinInstanceCount: number; _userThinInstanceBuffersStorage: { data: Record<string, Float32Array> } }[];
    expect(shown.flatMap(m => [...m._userThinInstanceBuffersStorage.data.kit!.subarray(0, m.thinInstanceCount)])).toEqual(Array.from({ length: 30 }, (_, i) => i % 4));
  });
});
