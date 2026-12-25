import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { ArmySpec, Side } from '../../shared/battle';
import { SIM } from '../../sim';
import { dressSides } from '../hud/faction-colors';
import { createMeshKit } from '../scene/mesh-kit';
import { viewOf } from '../sim-view';
import type { FactionId } from '../style';
import { loadTroops } from '../style/troops/load';
import { FIGURES, troop, type FigureId } from '../style/troops/roster';
import { Armies } from './armies';
import type { Banners } from './banners';
import { drawn, figuresOf } from './figures';

const F: readonly FactionId[] = ['valley', 'cascadia', 'basin', 'southland'];
/** Units of every faction in one army, so some of them are always somebody else's. */
const MIXED = ['rr_legate', 'heavy', 'warband', 'ta_hinge', 'al_kiln', 'al_shade', 'archer', 'skirm'];
const army = (name: string, z: number): ArmySpec => ({ name, captain: 'General', units: MIXED.map((t, i) => ({ t, n: `${t} ${name}`, x: i * 40 - 140, z, men: 6 })) });
const armies = [army('A', -100), army('B', 100)] as const;

describe('each faction in its own clothes (#285)', () => {
  afterAll(() => { vi.unstubAllGlobals(); dressSides(['valley', 'cascadia']); });
  it('gives every unit type a figure of the faction it fights for, on either side', () => {
    for (const f of F) for (const side of [0, 1] as const) for (const T of Object.values(SIM.TYPES)) { const { man, roof } = drawn(T, side, f); expect(troop(man).faction, `${T.key} for ${f}`).toBe(f); if (roof) expect(troop(roof).faction, `${T.key} for ${f}`).toBe(f); expect(!!troop(man).horse, `${T.key} for ${f}`).toBe(!!T.mounted); }
  });
  it('draws both armies with those figures and no others, also when a faction fights itself', async () => {
    const f = readFileSync('assets/troops/troops.bin');
    vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) }));
    expect(await loadTroops()).toBe(true);
    for (const factions of [['basin', 'southland'], ['southland', 'basin'], ['valley', 'cascadia'], ['basin', 'basin']] as const) {
      const scene = new Scene(new NullEngine()); new FreeCamera('c', new Vector3(0, 40, -200), scene);
      dressSides(factions);
      const all = new Armies(createMeshKit(scene), () => 0); all.rebuild(viewOf(SIM.init({ seed: 1, armies })), { rebuild: () => undefined } as unknown as Banners);
      const seen = new Set(scene.meshes.flatMap(m => { const id = /^troop-(.+)-\d$/.exec(m.name)?.[1]; return id ? [id as FigureId] : []; }));
      expect([...seen].sort()).toEqual(figuresOf(armies, factions, SIM.TYPES).sort());
      expect(new Set([...seen].map(id => troop(id).faction))).toEqual(new Set(factions));
      for (const s of [0, 1] as Side[]) expect(FIGURES.some(id => seen.has(id) && troop(id).faction === factions[s])).toBe(true);
      scene.dispose();
    }
  });
});
