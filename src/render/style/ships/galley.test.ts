import { expect, it } from 'vitest';
import { DECKS } from '../../naval/places';
import { CRAFT, type Navy } from '../../../naval';
import { MODEL } from '../../naval/models';
import type { Geo } from '../hero/geom';
import { FACTION_IDS } from '../palettes';
import { SHIPS, WEARS } from './fleet';
import { buildGalley, buildOar } from './galley';
import { LINES, room } from './hulls';
import { LIVERY } from './livery';
import { buildRig } from './rig';
import { pack, SKINS, type Bag } from './shapes';

const NAVIES = Object.keys(MODEL) as Navy[], tris = (b: Bag): number => SKINS.reduce((n, k) => n + b[k].tris, 0);
const sound = (g: Geo, what: string): void => {
  expect([...g.pos, ...g.nrm, ...g.uv].every(Number.isFinite), `${what}: numbers`).toBe(true); expect(g.uv.length / 2, `${what}: a place on the picture for each point`).toBe(g.verts);
  expect(g.idx.every(i => i >= 0 && i < g.verts), `${what}: corners`).toBe(true); expect(g.col.every(c => c >= 0 && c <= 1.001), `${what}: colors`).toBe(true);
};
it('builds every warship whole, damaged and wrecked, with nothing broken in it and within what a phone can draw', () => {
  const most = [26000, 12000, 1600];
  for (const n of NAVIES) for (const wear of WEARS) for (const lod of [0, 1, 2] as const) {
    const s = buildGalley(MODEL[n], lod, wear), name = `${n} ${wear} ${lod}`; for (const b of [s.hull, s.bridge]) for (const k of SKINS) sound(b[k], `${name} ${k}`);
    expect(tris(s.hull) + tris(s.bridge), name).toBeLessThan(most[lod]!); expect(pack(s.hull).tris, name).toBe(tris(s.hull)); expect(tris(s.bridge) > 0, name).toBe(n === 'span');
  }
});
it('gives a ship the length and the deck that the battle reckons with', () => {
  for (const n of NAVIES) {
    const o = LINES[MODEL[n]], d = DECKS[n], g = buildGalley(MODEL[n], 0, 'whole').hull; let from = Infinity, to = -Infinity; for (const k of SKINS) for (let i = 2; i < g[k].pos.length; i += 3) { from = Math.min(from, g[k].pos[i]!); to = Math.max(to, g[k].pos[i]!); }
    expect(Math.abs(to - from - CRAFT[n].length), `${n} is ${(to - from).toFixed(1)} long`).toBeLessThan(CRAFT[n].length * 0.22);
    if (n !== 'fin') expect(o.deck, n).toBeCloseTo(d.y, 2); for (const z of [d.from, 0, d.to]) expect(room(o, z, d.y), `${n}: room for the men at ${z}`).toBeGreaterThan(d.wide * 0.72);
  }
});
it('keeps casks, jars and the awning inside the planks', () => {
  for (const n of NAVIES) {
    const o = LINES[MODEL[n]], g = buildGalley(MODEL[n], 0, 'whole').hull.linen;
    for (let i = 0; i < g.verts; i++) { const y = g.pos[i * 3 + 1]!, z = g.pos[i * 3 + 2]!; if (y < o.deck + 0.4 || y > o.deck + 0.9) continue; expect(Math.abs(g.pos[i * 3]!), `${n} at ${z.toFixed(1)}`).toBeLessThan(room(o, z, y) + 0.12); }
  }
});
it('has oars and a rig with nothing broken in them', () => {
  for (const n of NAVIES) { for (const far of [true, false]) sound(buildOar(4, LIVERY[SHIPS[MODEL[n]].faction].blade, far).timber, `${n} oar`); for (const lod of [0, 2] as const) { const r = buildRig(MODEL[n], lod); for (const k of SKINS) { sound(r.stand[k], `${n} rig ${k}`); sound(r.wreck[k], `${n} wreck ${k}`); } } }
});
it('paints a ship for whoever leads her and leaves her shape alone (Eric, Dec 27)', () => {
  const all = (b: Bag, k: 'pos' | 'col'): string => SKINS.map(q => b[q][k].join()).join(';');
  for (const n of NAVIES) {
    const id = MODEL[n], own = buildGalley(id, 1), looks = FACTION_IDS.map(f => { const s = buildGalley(id, 1, 'whole', f); expect(all(s.hull, 'pos') + all(s.bridge, 'pos'), `${n} for ${f}`).toBe(all(own.hull, 'pos') + all(own.bridge, 'pos')); return all(s.hull, 'col'); });
    expect(new Set(looks).size, n).toBe(4); expect(looks[FACTION_IDS.indexOf(SHIPS[id].faction)], n).toBe(all(own.hull, 'col'));
    expect(new Set(FACTION_IDS.map(f => buildRig(id, 0, f).flag.col.join())).size, `${n}: streamers`).toBe(4);
  }
  expect(new Set(FACTION_IDS.map(f => LIVERY[f].blade.join())).size).toBe(4);
});
