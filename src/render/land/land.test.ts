// Battles on real ground (#229), without drawing: fetching and failing, the shape of the land, its colors and plants, the
// words on the cards, and the camera over it.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { BattleMap, BattlefieldsFile } from '../../shared/hexmap';
import { SIM } from '../../sim';
import { dipFor, sees, startView, type View } from '../camera/over-land';
import { closedAt, landPaint } from './closed';
import { files, list } from './fixture';
import { fieldPictures, grainPicture, shareOf, STREAM } from './paint';
import { choicesOf } from './picker';
import { loneTree, PLENTY, FEW, plantsOf, shadePicture, SHADE_M, SHADE_PX, zonesOf } from './plants';
import { around, fold, fromField, LEVELS, LEVELS_SMALL, shapeLand, strike, toField, triangles, type Land } from './shape';
import { openGround, siteFromUrl, siteOfField, type LandGround } from './site';
import { DEEP, waterSheet } from './water';
import { groundWords, LOST_GROUND, OPEN_FIELD } from './words';

const site = (id: string) => siteOfField(list.fields.find(f => f.id === id)!);
const open = async (id: string): Promise<LandGround> => { const g = (await openGround(site(id), files()))!; SIM.init({ seed: 5, ground: g.ground }); return g; };

describe('fetching the ground', () => {
  it('happens once for a place, and gives the sim and every later battle there the same ground', async () => {
    const n = { grounds: 0 }, a = await openGround(site('cahuenga'), files(n)), b = await openGround(site('cahuenga'), files(n));
    expect(n.grounds).toBe(1); expect(b!.ground).toBe(a!.ground);
    expect(a!.ground).toMatchObject({ id: 'cahuenga', n: 129, cell: 5 });
    await openGround(site('grapevine'), files(n)); expect(n.grounds).toBe(2);
  });
  it('gives nothing when the files fail or the place is unknown, and tries again the next time', async () => {
    const said = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await openGround(site('kern-bend'), { ...files(), ground: () => Promise.reject(new Error('offline')) })).toBeNull();
    expect(await openGround(site('kern-bend'), { ...files(), fields: () => Promise.reject(new Error('offline')) })).toBeNull();
    expect(await openGround({ ...site('kern-bend'), field: 'atlantis' }, files())).toBeNull();
    expect(said).toHaveBeenCalledTimes(3); said.mockRestore();
    expect(await openGround(site('kern-bend'), files())).not.toBeNull();
  });
  it('is asked for in the address, by name or by kind', () => {
    const box = list.fields[0]!.box, f: BattlefieldsFile = { ...list, averages: { marsh: [{ field: 'sutter-buttes', box }, { field: 'kern-bend', box }] } }, ask = (q: string) => siteFromUrl(new URLSearchParams(q), f);
    expect(ask('field=cahuenga')).toMatchObject({ field: 'cahuenga', name: 'Cahuenga Pass' });
    expect(ask('map=marsh')).toMatchObject({ field: 'sutter-buttes', map: 'marsh' }); expect(ask('map=marsh&n=2')).toMatchObject({ field: 'kern-bend' }); expect(ask('map=marsh&n=3')).toMatchObject({ field: 'sutter-buttes' });
    for (const q of ['', 'field=nowhere', 'map=coast', 'map=nonsense']) expect(ask(q)).toBeNull();
    expect(siteFromUrl(new URLSearchParams('map=marsh'), { ...list, averages: undefined })).toBeNull();
    expect(choicesOf({ ...f, averages: undefined }).map(c => c.name)).toEqual(list.fields.map(x => x.name));
    expect(choicesOf(f).slice(-2).map(c => [c.name, c.query])).toEqual([['Marsh 1', { map: 'marsh', n: '1' }], ['Marsh 2', { map: 'marsh', n: '2' }]]);
  });
});

describe('the words on the card', () => {
  it('name the place, or the kind of country', () => {
    expect(groundWords(site('cahuenga')).place).toBe('Cahuenga Pass');
    expect(groundWords({ field: 'x', box: list.fields[0]!.box, map: 'mountain-pass' }).place).toBe('A mountain pass');
    expect(groundWords(null)).toBe(OPEN_FIELD);
  });
  it('are one short sentence each, without em-dashes', () => {
    const kinds: BattleMap[] = ['open-plain', 'rolling-hills', 'steep-hills', 'mountain-pass', 'pine-forest', 'oak-savanna', 'desert-scrub', 'marsh', 'river-crossing', 'coast'];
    for (const w of [...kinds.map(map => groundWords({ field: 'x', box: list.fields[0]!.box, map })), ...list.fields.map(f => groundWords(siteOfField(f))), OPEN_FIELD, LOST_GROUND]) {
      expect(w.tip.length).toBeLessThan(85); expect(w.tip).toMatch(/^[A-Z][^\u2014\u2013]*\.$/); expect(w.place).not.toMatch(/[\u2014\u2013.]/);
    }
  });
});

describe('the shape of the land', () => {
  let g: LandGround, land: Land;
  beforeAll(async () => { g = await open('caliente-gate'); land = shapeLand(SIM.H, SIM.tooSteep, around(g.field, g.covers, g.site.box, SIM.HALF)); });
  it('is the ground of the sim wherever a unit can stand, so nobody floats or sinks', () => {
    let worst = 0;
    for (let x = -318; x < 319; x += 3.3) for (let z = -318; z < 319; z += 3.7) if (!SIM.tooSteep(x, z)) worst = Math.max(worst, Math.abs(land.at(x, z) - SIM.H(x, z)));
    expect(worst).toBeLessThan(0.3);
  });
  it('goes on over the edge of the square without a step, and past the edge of the field', () => {
    for (const edge of [320, 640]) for (let t = -300; t <= 300; t += 7.3) for (const [x, z, dx, dz] of [[edge, t, 1, 0], [-edge, t, -1, 0], [t, edge, 0, 1], [t, -edge, 0, -1]] as const) expect(Math.abs(land.at(x + dx * 0.01, z + dz * 0.01) - land.at(x - dx * 0.01, z - dz * 0.01))).toBeLessThan(0.05);
    expect(fold(2100, 2000)).toBe(1900); expect(fold(-2100, 2000)).toBe(-1900); expect(fold(1500, 2000)).toBe(1500);
    expect(Number.isFinite(land.at(1590, -1590))).toBe(true);
  });
  it('turns with the box: side 0 faces the bearing the file gives', () => {
    const p = around(g.field, g.covers, g.site.box, SIM.HALF).place, [e, o] = toField(p, 0, 100), [x, z] = fromField(p, e, o);
    expect(Math.atan2(e - p.x, o - p.y) * 180 / Math.PI).toBeCloseTo(150); expect(x).toBeCloseTo(0); expect(z).toBeCloseTo(100);
  });
  it('makes one mesh with no holes in it on a phone and a desktop', () => {
    for (const plan of [LEVELS, LEVELS_SMALL]) {
      const t = triangles(shapeLand(SIM.H, SIM.tooSteep, around(g.field, g.covers, g.site.box, SIM.HALF), plan)); let area = 0;
      for (let i = 0; i < t.indices.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => t.indices[i + k]! * 3) as [number, number, number], P = t.positions; area += Math.abs((P[b]! - P[a]!) * (P[c + 2]! - P[a + 2]!) - (P[c]! - P[a]!) * (P[b + 2]! - P[a + 2]!)) / 2; }
      expect(area).toBeCloseTo(3200 * 3200, -2);
    }
  });
  it('is hit by a click where it is seen', () => {
    const t = strike(land.at, 0, land.at(0, -100) + 60, -100, 0, -0.5, 0.866), y = land.at(0, -100) + 60 - 0.5 * t;
    expect(t).toBeGreaterThan(20); expect(y).toBeCloseTo(land.at(0, -100 + 0.866 * t), 1);
    expect(strike(land.at, 0, 500, 0, 0, 1, 0)).toBe(-1);
  });
});

describe('what is on the land', () => {
  it('keeps a stream one cell wide whole, also from corner to corner', () => {
    const n = 9, code = 5, diag = Uint8Array.from({ length: n * n }, (_, k) => (k % n === Math.floor(k / n) ? code : 0)), s = shareOf(diag, n, code, STREAM);
    for (let i = 1; i < n - 1; i++) expect(s[i * n + i]).toBeGreaterThan(0.5);
    expect(s[3]).toBe(0);
  });
  it('shows cover, slope and fords in the pictures the shader reads', async () => {
    const g = await open('redding-ford'), at = (x: number, y: number) => (Math.floor((2000 - y) / 10) * 400 + Math.floor((x + 2000) / 10)) * 4, wet = g.field.cover.findIndex(c => g.covers[c] === 'water'), fx = (wet % 400) * 10 - 1995, fy = 1995 - Math.floor(wet / 400) * 10;
    const p = fieldPictures(g.field, g.covers, [{ x: fx, y: fy, r: 60 }]);
    expect(p.wet[at(fx, fy)]).toBeGreaterThan(100); expect(p.wet[at(fx, fy) + 2]).toBe(255); expect(p.wet[at(-1990, -1990) + 2]).toBe(0);
    expect(p.slope[2]).toBeGreaterThan(60); expect(grainPicture()).toBe(grainPicture());
  });
  it('plants nothing where the armies start, nothing in water, the same every time, and thin enough to see men between', async () => {
    const g = await open('iron-canyon'), out = around(g.field, g.covers, g.site.box, SIM.HALF), soil = { half: SIM.HALF, H: SIM.H, cover: out.cover, steep: SIM.tooSteep, green: () => 0.5 }, zones = zonesOf(SIM.S.units), ps = plantsOf(soil, zones, FEW);
    expect(zones).toHaveLength(2); expect(plantsOf(soil, zones, FEW)).toEqual(ps);
    const big = ps.filter(o => o.kind !== 'tuft' && o.kind !== 'reed'), trees = big.filter(o => (o.kind === 'oak' || o.kind === 'pine') && Math.max(Math.abs(o.x), Math.abs(o.z)) < SIM.HALF);
    for (const u of SIM.S.units) for (const o of big) if (!SIM.tooSteep(o.x, o.z)) expect(Math.hypot(o.x - u.mx, o.z - u.mz)).toBeGreaterThan(20);
    expect(ps.every(o => out.cover(o.x, o.z) !== 'water')).toBe(true);
    expect(trees.length).toBeGreaterThan(20); expect(trees.length).toBeLessThan(410_000 / 200);
    const forest = plantsOf({ ...soil, cover: () => 'forest', steep: () => false }, zones, FEW).filter(o => o.kind === 'pine' && Math.max(Math.abs(o.x), Math.abs(o.z)) < SIM.HALF);
    expect(forest.length).toBeGreaterThan(400); expect(forest.length).toBeLessThan(410_000 / 130);
  });
  it('covers the slopes of Wrightwood in pine, and stands pines and not oaks alone in its meadow (Eric, Dec 25)', async () => {
    const g = await open('wrightwood'), out = around(g.field, g.covers, g.site.box, SIM.HALF), soil = { half: SIM.HALF, H: SIM.H, cover: out.cover, steep: SIM.tooSteep, green: () => 0.5 };
    expect(loneTree(soil)).toBe('pine'); expect(groundWords(g.site).tip).toBe('Trees hide men from your eye, but they do not slow them.');
    for (const plan of [PLENTY, FEW]) { const ps = plantsOf(soil, zonesOf(SIM.S.units), plan); expect(ps.filter(o => o.kind === 'pine').length).toBeGreaterThan(plan.around * 0.6); expect(ps.some(o => o.kind === 'oak' && out.cover(o.x, o.z) === 'grass')).toBe(false); }
    const oaks = await open('iron-canyon'); expect(loneTree({ half: SIM.HALF, cover: around(oaks.field, oaks.covers, oaks.site.box, SIM.HALF).cover })).toBe('oak');
  });
  it('lays water on the bed of a river, never deeper than a man\'s shins and never up a bluff, and none where the land is dry', async () => {
    const g = await open('redding-ford'), out = around(g.field, g.covers, g.site.box, SIM.HALF), land = shapeLand(SIM.H, SIM.tooSteep, out), w = waterSheet(land, g, out)!, P = w.positions!;
    let wet = 0; for (let i = 0; i < P.length; i += 3) { const d = P[i + 1]! - land.at(P[i]!, P[i + 2]!); expect(d).toBeLessThan(DEEP + 0.01); if (d > 0.1) wet++; }
    expect(wet).toBeGreaterThan(500); expect(Math.max(...w.indices!)).toBeLessThan(P.length / 3);
    expect(waterSheet(land, { ...g, covers: g.covers.map(c => (c === 'water' ? 'grass' : c)) }, out)).toBeNull();
  });
  it('lays shade away from the sun', () => {
    const s = shadePicture([{ kind: 'oak', x: 0, z: 0, size: 7, turn: 0, color: [1, 1, 1] }]), at = (x: number, z: number) => s[Math.floor((z + SHADE_M / 2) / SHADE_M * SHADE_PX) * SHADE_PX + Math.floor((x + SHADE_M / 2) / SHADE_M * SHADE_PX)]!;
    expect(at(-1.5, 1.2)).toBeLessThan(150); expect(at(8, -7)).toBe(255);
  });
  it('says why a unit cannot go there, and shows it on the minimap', async () => {
    const g = await open('caliente-gate'), paint = landPaint(g, SIM.tooSteep, () => false, SIM.HALF); let rock = 0, land = 0, n = 0, m = 0;
    for (let x = -300; x <= 300; x += 11) for (let z = -300; z <= 300; z += 11) { const c = paint(x, z), l = c[0] + c[1] + c[2]; if (SIM.tooSteep(x, z)) { rock += l; n++; } else { land += l; m++; } }
    expect(rock / n).toBeLessThan(land / m * 0.8);
    expect(closedAt(() => true, () => false, 0, 0)).toEqual(['Steep ground', 'Too steep for a unit in ranks']); expect(closedAt(() => true, () => true, 0, 0)![0]).toBe('Deep water'); expect(closedAt(() => false, () => false, 0, 0)).toBeNull();
  });
});

describe('the camera over hills', () => {
  const hill = (x: number, z: number): number => 45 * Math.exp(-(x * x + (z + 190) ** 2) / 900), home: View = { x: 0, z: -95, alpha: -Math.PI / 2, beta: 1.12, radius: 115 }, frame = { tan: Math.tan(0.425), top: 0.1, bottom: 0.1 };
  const units = [{ mx: -80, mz: -110 }, { mx: 80, mz: -110 }, { mx: 0, mz: 110 }];
  it('looks down over a hill between it and what it looks at, and leaves a clear view alone', () => {
    expect(dipFor(() => 0, home)).toBe(0);
    const d = dipFor(hill, home); expect(d).toBeGreaterThan(0);
    const b = home.beta - d, s = 115 * Math.sin(b); expect(sees(hill, 0, hill(0, -95) + 1.5, -95, 0, hill(0, -95) + 1 + 115 * Math.cos(b), -95 - s)).toBe(true);
  });
  it('starts as on the open field if it can, and otherwise from where every unit can be seen', () => {
    expect(startView(() => 0, home, units, frame)).toEqual(home);
    const ridge = (_: number, z: number): number => 22 * Math.exp(-(z * z) / 600), v = startView(ridge, home, units, frame), ey = ridge(0, -95) + 1 + v.radius * Math.cos(v.beta), ez = -95 - v.radius * Math.sin(v.beta);
    expect(units.every(u => sees(ridge, u.mx, ridge(0, u.mz) + 1.6, u.mz, 0, ey, ez))).toBe(true);
  });
  it('sees both armies at the start on every real field', async () => {
    for (const f of list.fields) {
      const g = await open(f.id), H = SIM.H, v = startView(H, home, SIM.S.units, frame), s = v.radius * Math.sin(v.beta), ey = H(v.x, v.z) + 1 + v.radius * Math.cos(v.beta);
      expect(g).toBeTruthy();
      const seen = (side: number) => { const us = SIM.S.units.filter(u => u.side === side); return us.filter(u => sees(H, u.mx, H(u.mx, u.mz) + 1.6, u.mz, v.x, ey, v.z - s)).length / us.length; };
      expect(seen(0), f.id).toBeGreaterThanOrEqual(0.8); expect(seen(1), f.id).toBeGreaterThanOrEqual(0.8);
    }
  });
});
