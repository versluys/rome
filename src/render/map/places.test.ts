// Places the player has to find (#287). A town, village, mine or harbor in a hex he has never seen leaves
// nothing on the map: no building, no bare ground, no clearing, no name, no line on any card, no mark. The
// layers here are the real ones, on Babylon's engine that draws nothing, with the real hex files.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MovementFile, RegionsFile, ResourcesFile, SettlementsFile } from '../../shared/hexmap';
import type { MapCamera } from './camera';
import type { GroundPixels, GroundSource } from './ground';
import { ALL, holdingRows, type Known } from './holdings';
import { FogLayer } from './layers/fog';
import type { MapContext } from './layers/layer';
import { LabelLayer } from './layers/labels';
import { SettlementLayer } from './layers/settlements';
import { SurveyLayer } from './layers/survey';
import { TreeLayer } from './layers/trees';
import type { HarborSite } from './settlements/harbor';
import { harborsOf, placesOf } from './settlements/places';
import { minesOf } from './settlements/mines';
import { marks, surveyRows } from './surveys';

const read = <T>(f: string) => JSON.parse(readFileSync(`data/hex/${f}-10mi.json`, 'utf8')) as T;
const regions = read<RegionsFile>('regions'), settlements = read<SettlementsFile>('settlements'), resources = read<ResourcesFile>('resources'), movement = read<MovementFile>('movement');
const R = read<{ meta: { radiusM: number } }>('grid').meta.radiusM, capitals = new Set(regions.regions.map(r => r.hex));
/** Every place there is, as the map makes them. */
const places = placesOf(settlements, regions, R), harbors = harborsOf(movement.harbors, regions, settlements.towns), mines = minesOf(resources.ores, regions, settlements.towns, places);
const NONE: Known = h => capitals.has(h);

const ctx = (): MapContext => {
  const scene = new Scene(new NullEngine());
  new FreeCamera('c', new Vector3(0, 100, 0), scene);
  return { scene, small: false, groundY: () => 0, metresAt: () => 0, isSea: () => false, toWorld: (a: number, b: number) => [a * 85, b * 111], rect: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } };
};

/** The least of a page the names and marks need. */
class El {
  children: El[] = []; className = ''; textContent = ''; innerHTML = ''; hidden = false; value = ''; id = ''; offsetWidth = 60; offsetHeight = 12; clientWidth = 1440; clientHeight = 900; parent: El | null = null;
  style = { display: '', transform: '', setProperty: () => undefined }; classList = { toggle: () => undefined, remove: () => undefined, add: () => undefined }; nextSibling = null; dataset: Record<string, string> = {};
  constructor(readonly tag: string) {}
  append(...n: El[]): void { for (const e of n) { e.parent = this; this.children.push(e); } }
  appendChild(e: El): El { this.append(e); return e; }
  insertBefore(e: El): El { this.append(e); return e; }
  after(): void {} before(): void {} setAttribute(): void {} addEventListener(): void {}
  remove(): void { if (this.parent) this.parent.children = this.parent.children.filter(e => e !== this); }
  replaceChildren(...n: El[]): void { this.children = []; this.append(...n); }
  querySelector(): El { return new El('x'); }
  /** All words in it, shown or not. */
  words(): string[] { return [this.textContent, this.innerHTML, ...this.children.flatMap(c => c.words())].filter(Boolean); }
}
beforeAll(() => { vi.stubGlobal('document', { createElement: (t: string) => new El(t) }); });
afterAll(() => { vi.unstubAllGlobals(); });
const camera = { dist: 100, maxDist: 1000, cam: { fov: 0.75 }, toScreen: (x: number, y: number, z: number) => ({ x: 700 + x, y: 450 - z - y }) } as unknown as MapCamera;

describe('buildings', () => {
  const site: HarborSite = { groundY: () => 0, dry: (_x, z) => z < 1000.5, wet: (_x, z) => z > 1000.7, road: () => Infinity };
  // A town, a village, a mine and a harbor on one stretch of coast, each in a hex of its own, and the capital.
  const town = { id: 'town:t', x: 10, z: 980, size: 3, style: 'valley', hex: 't' } as const, village = { id: 'village:v', x: 30, z: 980, size: 1, style: 'basin', village: true, hex: 'v' } as const, capital = { id: 'capital:c', x: 30, z: 960, size: 4, style: 'southland', hex: 'c' } as const;
  const mine = { id: 'm', x: 50, z: 975, ore: 'gold', major: true, held: true, style: 'cascadia', hex: 'm' } as const, harbor = { id: 'h', x: 50, z: 1000, quality: 'great', style: 'cascadia', hex: 'h' } as const;
  const open = () => { const c = ctx(), l = new SettlementLayer(c, [town, village, capital], site, [harbor], [mine]); return { c, l, view: () => { const set = (): void => l.setView({ x: 30, y: 60, z: 940 }, 70, 9, () => true); set(); while (l.busy) if (l.step()) set(); } }; };
  /** Everything drawn: the kinds of building with how many of each, where they stand, and the corners of the bare ground in use. */
  const drawn = (c: MapContext) => {
    const out: { x: number; z: number }[] = [], kinds = new Set<string>();
    for (const m of c.scene.meshes as Mesh[]) {
      if (!m.isEnabled()) continue;
      if (m.name === 'mapTownGround') { const p = m.getVerticesData(VertexBuffer.PositionKind)!; for (const i of m.getIndices()!) out.push({ x: p[3 * i]!, z: p[3 * i + 2]! }); continue; }
      if (!m.name.startsWith('mapTown:')) continue;
      kinds.add(m.name.slice(8));
      for (const w of m.thinInstanceGetWorldMatrices()) out.push({ x: w.m[12]!, z: w.m[14]! });
    }
    return { out, kinds };
  };
  const near = (o: { x: number; z: number }[], p: { x: number; z: number }) => o.filter(q => Math.hypot(q.x - p.x, q.z - p.z) < 9.5).length;

  it('stand, with their ground and shadows, only where the player has been, and stay', () => {
    const { c, l, view } = open(), known = new Set(['c']);
    l.setKnown(h => known.has(h)); view();
    expect(l.ports).toHaveLength(1); expect(l.mines).toHaveLength(1);
    const at = { town, village, mine: l.mines[0]!, harbor: l.ports[0]!.at, capital };
    const count = () => { const { out } = drawn(c); return Object.fromEntries(Object.entries(at).map(([k, p]) => [k, near(out, p)])) as Record<keyof typeof at, number>; };
    let n = count();
    expect(n.capital).toBeGreaterThan(20);
    expect([n.town, n.village, n.mine, n.harbor]).toEqual([0, 0, 0, 0]);
    expect(drawn(c).out.length).toBe(n.capital); // nothing anywhere else either
    expect([...drawn(c).kinds].every(k => k.startsWith('southland/'))).toBe(true);
    expect(l.sites()).toEqual({ ports: [], mines: [] });
    expect(l.beside(town.x, town.z)).toEqual([town.x, town.z]); // an army there would not step aside for a town he does not know
    for (const [hex, key] of [['t', 'town'], ['v', 'village'], ['m', 'mine'], ['h', 'harbor']] as const) {
      known.add(hex);
      l.setKnown(h => known.has(h)); view();
      const now = count();
      expect(now[key], key).toBeGreaterThan(5);
      for (const k of Object.keys(at) as (keyof typeof at)[]) if (k !== key) expect(now[k], `${k} when ${key} is found`).toBe(n[k]);
      n = now;
    }
    expect(l.beside(town.x, town.z)).not.toEqual([town.x, town.z]);
    // In the end it is the open map's picture, to the last corner.
    const whole = open();
    whole.view();
    const sorted = (x: MapContext) => drawn(x).out.map(p => `${p.x.toFixed(3)} ${p.z.toFixed(3)}`).sort();
    expect(sorted(c)).toEqual(sorted(whole.c));
  });

  it('a man in one stands to its side and hides nothing of it, a second one on the other side, and nobody in the water', () => {
    const { l, view } = open(), half = 5, room = 20, stand = (p: { x: number; z: number }, side: 1 | -1, rank = 0) => l.beside(p.x, p.z, { half, room, side, rank }); view();
    for (const p of [town, capital]) for (const side of [1, -1] as const) {
      const [x, z] = stand(p, side), r = l.radius(p);
      expect((x - p.x) * side).toBeGreaterThanOrEqual(r + half); expect(Math.abs(z - p.z)).toBeLessThan(r); expect(site.dry(x, z)).toBe(true);
      expect((stand(p, side, 1)[0] - x) * side).toBeCloseTo(room); // the next one behind him
    }
    const [x, z] = l.beside(capital.x + 60, capital.z, { half, room, side: 1, rank: 0 }); expect([x, z]).toEqual([capital.x + 60, capital.z]); // one who only passes far off goes his way
  });

  it('one that has changed can be seen to change once more, and waits for that until it is let go of', () => {
    const { l, view } = open(), seen: string[] = [], grown = { ...town, size: 4 as const, born: 3 as const };
    l.onMoment = (p, what) => { seen.push(`${p.id} ${what}`); }; view();
    l.hold('all'); l.setOwn([grown], true); view();
    expect([l.unseen(), seen]).toEqual([['town:t'], []]); // a card lies over the map
    l.hold(null); view();
    expect([l.unseen(), seen]).toEqual([[], ['town:t grown']]);
    expect(l.again('town:t')).toBe(true); view(); expect(l.drawnAt('town:t')!.km).toBeCloseTo(l.radius(town)); expect(seen).toHaveLength(1);
    l.hold(null); view(); expect(seen).toEqual(['town:t grown', 'town:t grown']);
    expect(l.again('capital:c')).toBe(false); // nothing has happened there
  });

  it('finding one works out no layout again, only which parts are drawn', () => {
    const { l, view } = open(), known = new Set(['c']);
    l.setKnown(h => known.has(h)); view();
    const plan = vi.spyOn(l, 'plan'), dig = vi.spyOn(l, 'dig'), dock = vi.spyOn(l, 'dock');
    known.add('t'); known.add('m'); known.add('h');
    l.setKnown(h => known.has(h)); view();
    expect(plan.mock.calls.length + dig.mock.calls.length + dock.mock.calls.length).toBe(0);
  });

  it('every town, village, mine and harbor in the files has its hex, and only capitals show at first', () => {
    const all = [...places, ...harbors, ...mines];
    expect(all.length).toBeGreaterThan(900);
    for (const p of all) expect(p.hex, p.id).toMatch(/^-?\d+,-?\d+$/);
    expect(places.filter(p => p.id.startsWith('capital:')).every(p => NONE(p.hex!))).toBe(true);
    expect(places.filter(p => p.id.startsWith('town:')).some(p => NONE(p.hex!))).toBe(false);
  });
});

describe('the forest', () => {
  it('covers the clearing of a hidden place until he finds it', async () => {
    const c = ctx(), px: GroundPixels = { w: 64, h: 64, shade: new Uint8Array(4096), cover: new Uint8Array(4096).fill(1) };
    const source = { index: { cellM: 1000, tilePx: 64 }, has: (a: number, b: number) => !a && !b, tile: async () => px } as unknown as GroundSource;
    const trees = (known: Known) => { const t = new TreeLayer(c, source, 0, 64, (x, z) => (x < 4 ? true : Math.hypot(x - 32, z - 32) < 9 ? ['t'] : false)); t.setKnown(known); t.setView({ x: 32, y: 50, z: 0 }, () => true); return t; }, grown = async (...all: TreeLayer[]): Promise<void> => { await new Promise(f => setTimeout(f)); for (const t of all) while (t.busy) t.step(); };
    const cover = new Set<number>();
    for (let k = 0; k < 12; k++) { px.cover.fill(k); const t = trees(ALL); await grown(t); if (t.count) cover.add(k); t.dispose(); }
    px.cover.fill([...cover][0]!);
    const seen = trees(ALL), blind = trees(() => false);
    await grown(seen, blind);
    expect(blind.count).toBeGreaterThan(seen.count + 20);
    blind.setKnown(h => h === 't');
    expect(blind.count).toBe(seen.count);
  });
});

describe('names, cards and surveys', () => {
  const list = settlements.towns.map(t => ({ hex: t.hex, name: t.name, x: t.xy[0] / 1000, z: t.xy[1] / 1000, edge: () => 2 }));

  it('writes the name of a town on the page only once it is known, and always that of a capital', () => {
    const root = new El('div'), l = new LabelLayer(ctx(), root as unknown as HTMLElement, camera, [], regions.regions, [], { names: [], crossings: [] });
    l.setTowns(list.filter(t => NONE(t.hex)));
    l.update();
    const said = () => root.words();
    for (const r of regions.regions) expect(said()).toContain(r.name);
    for (const t of list) expect(said()).not.toContain(t.name);
    l.setTowns(list.filter(t => t.name === 'Saltair'));
    l.update();
    expect(said()).toContain('Saltair'); expect(said()).not.toContain('Cache');
    l.setTowns(list); l.setTowns(list.slice(1)); l.update();
    expect(said()).not.toContain(list[0]!.name); expect(said()).toContain('Cache');
    expect(said().filter(w => w === 'Saltair')).toHaveLength(1);
  });

  it('a press on the name of a city means that city', () => {
    const root = new El('div'), l = new LabelLayer(ctx(), root as unknown as HTMLElement, camera, [], regions.regions, [], { names: [], crossings: [] });
    l.edge = () => 3; l.update();
    let n = 0;
    for (const e of root.children.flatMap(c => c.children)) {
      const r = regions.regions.find(q => q.name === e.textContent), at = /translate\(([-\d.]+)px, ?([-\d.]+)px/.exec(e.style.transform);
      if (!r || !at) continue;
      const [x, y] = [Number(at[1]), Number(at[2])], hex = l.nameAt(x + 30, y + 6, false);
      if (hex === r.hex) n++; else if (hex) expect(regions.regions.some(q => q.hex === hex)).toBe(true); // crowded out by the name that lies there
    }
    expect(n).toBeGreaterThan(8);
    expect(l.nameAt(-500, -500, true)).toBeUndefined();
  });

  it('puts no hidden name on any card, not even on that of a capital that holds the place', () => {
    const at = holdingRows({ resources, movement, settlements, regions }), hexes = new Set([...regions.regions.flatMap(r => r.hexes)]);
    const sites = [...settlements.towns, ...resources.ores, ...movement.harbors];
    // He knows half the map, so towns are known whose mines are not, and mines whose towns are not.
    for (const known of [NONE, ((h: string) => capitals.has(h) || +h.split(',')[0]! % 2 === 0) as Known]) {
      const text = [...hexes].map(h => ({ h, rows: at(h, known) }));
      for (const { h, rows } of text) if (!known(h)) expect(rows).toEqual([]);
      // Calico is a town and a mine: the one he has found may be named.
      for (const s of sites) if (!sites.some(q => q.name === s.name && known(q.hex))) for (const { rows } of text) for (const [k, v] of rows) {
        // "Shasta Iron mine", "Drakes Bay harbor", "Held by Saltair": the words, and not a region of the same name.
        expect(k === 'Town' && v === s.name, `${s.name} in ${k}: ${v}`).toBe(false);
        expect(v.split('; ').some(w => w.startsWith(`${s.name} `) && / mine| harbor/.test(w)) || v.endsWith(`Held by ${s.name}`), `${s.name} in ${k}: ${v}`).toBe(regions.regions.some(r => r.name === s.name) && v.endsWith(`Held by ${s.name}`));
      }
    }
    // A town that works a mine he has not found, and the mine without the town.
    const t = settlements.towns.find(q => q.holds.some(x => x.kind === 'ore' && resources.ores.find(o => o.id === x.id)!.hex !== q.hex))!, ore = resources.ores.find(o => o.id === t.holds.find(x => x.kind === 'ore')!.id)!;
    expect(JSON.stringify(at(t.hex, h => h === t.hex))).not.toMatch(/ mine|the mine/);
    expect(JSON.stringify(at(ore.hex, h => h === ore.hex))).toContain(ore.name);
    expect(JSON.stringify(at(ore.hex, h => h === ore.hex))).not.toContain(t.name);
    expect(at(t.hex)).toEqual(at(t.hex, ALL));
  });

  it('marks and colors only what he has found', () => {
    const f = { resources, movement }, ore = resources.ores[0]!, rich = resources.hexes.find(h => h.yields.grain && !capitals.has(h.id))!;
    expect(marks(f, 'ores', NONE).length).toBe(resources.ores.filter(o => capitals.has(o.hex)).length);
    expect(marks(f, 'coast', NONE).length).toBe(movement.harbors.filter(h => capitals.has(h.hex)).length);
    expect(marks(f, 'ores', h => h === ore.hex).map(m => m.name)).toContain(ore.name);
    expect(surveyRows(f)(rich.id, () => false).map(r => r[0])).not.toContain('Yields');
    expect(surveyRows(f)(rich.id, () => true).map(r => r[0])).toContain('Yields');

    const c = ctx(), page = new El('div'), s = new SurveyLayer(c, page as unknown as HTMLElement, camera, f, R), known = new Set<string>();
    s.setKnown(h => known.has(h));
    s.show('ores');
    for (const o of resources.ores) expect(page.words().join('|')).not.toContain(o.name);
    known.add(ore.hex); s.setKnown(h => known.has(h));
    expect(page.words().join('|')).toContain('Only mines you have found are marked.');
    s.show('grain');
    const lit = () => { const m = c.scene.getMeshByName('mapSurvey')!, col = m.getVerticesData(VertexBuffer.ColorKind)!; let n = 0; for (let i = 3; i < col.length; i += 4) if (col[i]) n++; return n / 19; };
    known.delete(ore.hex); s.setKnown(h => known.has(h));
    expect(lit()).toBe(0);
    known.add(rich.id); s.setKnown(h => known.has(h));
    expect(lit()).toBe(1);
    // The sea is common knowledge: the coast keeps its colors.
    s.show('coast');
    expect(lit()).toBeGreaterThan(200);
  });
});

describe('the shading', () => {
  it('goes light and dark little by little, with no hex left between, and at once when told to', () => {
    const land = regions.regions.flatMap(r => r.hexes), fog = new FogLayer(ctx(), land, R), a = new Set(land.slice(0, 300)), b = new Set(land.slice(40, 340));
    fog.show(a);
    expect(fog.darkness(land[0]!)).toBe(0); expect(fog.darkness(land[320]!)).toBe(1);
    expect(fog.update(0.1)).toBe(false);
    fog.show(b, true);
    expect(fog.darkness(land[320]!)).toBe(1);
    let last = 1, frames = 0;
    while (fog.update(1 / 60)) { const d = fog.darkness(land[320]!)!; expect(d).toBeLessThan(last); expect(last - d).toBeLessThan(0.05); last = d; frames++; }
    expect(frames).toBeGreaterThan(20); expect(frames).toBeLessThan(60);
    expect([fog.darkness(land[320]!), fog.darkness(land[0]!), fog.darkness(land[100]!)]).toEqual([0, 1, 0]);
    fog.show(a, true); fog.update(0.1);
    fog.show(b);
    expect([fog.darkness(land[320]!), fog.darkness(land[0]!), fog.update(1)]).toEqual([0, 1, false]);
  });
});
