// The flags of the generals inside a town (#341): one star for each, on the town, clear of whatever stands there, and
// never gone. The real layer of names, on a page that only keeps what it is given.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CapitalRecord } from '../../../shared/hexmap';
import { STAR_D } from '../../hud/icons';
import type { MapCamera } from '../camera';
import type { MapContext } from './layer';
import { LabelLayer, type PlaceMark, type TownName } from './labels';
import { FACTION_COLORS } from './regions';
import { flagSize, flagSpot, flagSvg, footOf, type Edges } from './star-flags';

const hit = (a: Edges, b: Edges): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

describe('a flag', () => {
  it('has one star for each general, and it is the star of his unit card', () => {
    for (const n of [1, 2, 3, 4]) expect(flagSvg(n, '#c4473c', false).split(STAR_D)).toHaveLength(n + 1);
    expect(flagSize(4, false).h).toBeGreaterThan(3.5 * flagSize(1, false).h);
    expect(flagSize(1, true).w).toBeLessThan(flagSize(1, false).w);
  });
  it('stands in the middle of the town when nothing is there', () => {
    const size = flagSize(2, false), s = flagSpot(500, 400, size, footOf(false), 30, []);
    expect(s).toMatchObject({ dx: 0, up: 0, foot: 400 });
    expect(s.box[3]).toBe(400 - footOf(false)); expect(s.box[3] - s.box[1]).toBe(size.h);
  });
  it('steps aside for an army, and stays near its town whatever is in the way', () => {
    const size = flagSize(1, true), army: Edges = [495, 340, 540, 400], s = flagSpot(500, 400, size, footOf(true), 30, [army]);
    expect(hit(s.box, army)).toBe(false); expect(Math.abs(s.dx)).toBeLessThan(30);
    const all = flagSpot(500, 400, size, footOf(true), 30, [[0, 0, 1000, 1000]]);
    expect(all.box.every(Number.isFinite)).toBe(true); expect(Math.abs(all.dx) + all.up).toBeLessThan(70);
  });
  it('does not hop to and fro for a px or two', () => {
    const size = flagSize(1, true), was = flagSpot(500, 400, size, 5, 30, [[497, 380, 502, 400]]);
    expect(was.dx).not.toBe(0); expect(Math.abs(was.dx)).toBeLessThan(8);
    expect(flagSpot(500, 400, size, 5, 30, [], was).dx).toBe(was.dx);
  });
});

/** The least of a page. */
class El {
  children: El[] = []; className = ''; textContent = ''; innerHTML = ''; hidden = false; offsetWidth = 60; offsetHeight = 12; clientWidth = 1440; clientHeight = 900; nextSibling = null; over: El | null = null;
  style: Record<string, unknown> = { display: '', transform: '', setProperty: () => undefined }; names = new Set<string>(); private first: El | null = null;
  classList = { toggle: (c: string, on: boolean) => { if (on) this.names.add(c); else this.names.delete(c); }, remove: (c: string) => { this.names.delete(c); } };
  get firstElementChild(): El { return (this.first ??= new El()); }
  append(...n: El[]): void { for (const e of n) { e.over = this; this.children.push(e); } }
  appendChild(e: El): void { this.append(e); }
  insertBefore(e: El): void { this.append(e); }
  insertAdjacentHTML(): void {} setAttribute(): void {} querySelector(): El { return new El(); }
  remove(): void { if (this.over) this.over.children = this.over.children.filter(e => e !== this); }
}
beforeAll(() => { vi.stubGlobal('document', { createElement: () => new El() }); });
afterAll(() => { vi.unstubAllGlobals(); });

describe('the flags over the names', () => {
  const capital = (id: string, x: number, z: number): CapitalRecord => ({ id, name: id, hex: `${id}!`, xy: [x * 1000, z * 1000], faction: 'valley', seat: false } as unknown as CapitalRecord);
  const town: TownName = { id: 'town:sutter', hex: 'sutter!', name: 'Sutter', x: 100, z: 0, edge: () => 0 }; // too far off to be drawn, so its name is not there
  const open = () => {
    const root = new El(), ctx = { small: false, groundY: () => 0, toWorld: () => [0, 0] } as unknown as MapContext, camera = { dist: 420, maxDist: 1700, cam: { fov: 0.75 }, toScreen: (x: number, _: number, z: number) => ({ x: 700 + x, y: 450 - z }) } as unknown as MapCamera;
    const l = new LabelLayer(ctx, root as unknown as HTMLElement, camera, [], [capital('gabriel', 0, 0), capital('yuba', 0, 100)], [], { names: [], crossings: [] });
    l.setTowns([town]);
    const flags = () => root.children.flatMap(c => c.children).filter(e => e.className === 'gflag');
    return { l, flags, mark: (m: Record<string, PlaceMark>) => { l.setPlaces(new Map(Object.entries(m))); l.update(); } };
  };
  it('go up and come down with the generals, in the color of whoever holds the place', () => {
    const { flags, mark } = open(), stars = () => flags().map(f => f.innerHTML.split(STAR_D).length - 1);
    mark({ 'capital:gabriel': { faction: 'valley', guard: 'in' }, 'town:sutter': { faction: 'valley' } });
    expect(flags()).toHaveLength(0);
    mark({ 'capital:gabriel': { faction: 'valley', guard: 'in', generals: 2 }, 'town:sutter': { faction: 'southland', generals: 1 } });
    expect(stars().sort()).toEqual([1, 2]);
    expect(flags().every(f => f.style.display === '')).toBe(true);
    expect(flags().map(f => f.innerHTML).join()).toContain(FACTION_COLORS.southland);
    mark({ 'capital:gabriel': { faction: 'valley', guard: 'in', generals: 1 }, 'town:sutter': { faction: 'southland' } });
    expect(stars()).toEqual([1]);
  });
  it('are found under the mouse, stand for their place, and go with a town that is not known any more', () => {
    const { l, flags, mark } = open();
    mark({ 'capital:gabriel': { faction: 'valley', generals: 1 }, 'town:sutter': { faction: 'valley', generals: 1 } });
    const at = l.flagAt(808, 435, false)!;
    expect(at.hex).toBe('sutter!'); expect(l.flagAt((at.box[0] + at.box[2]) / 2, at.box[1] - 5, false)).toBeUndefined(); expect(l.flagAt((at.box[0] + at.box[2]) / 2, at.box[1] - 5, true)?.hex).toBe('sutter!');
    expect(l.flagAt(700, 700, true)).toBeUndefined();
    l.setTowns([]); l.update();
    expect(flags()).toHaveLength(1); expect(l.flagAt(808, 435, false)).toBeUndefined();
  });
  it('keep clear of an army that stands there', () => {
    const { l, mark } = open(), army: [number, number, number, number] = [690, 380, 740, 450];
    l.keepClear = [army];
    mark({ 'capital:gabriel': { faction: 'valley', generals: 4 } });
    const all = [600, 620, 640, 660, 680, 700, 720, 740, 760, 780].flatMap(x => l.flagAt(x, 400, false) ?? []);
    expect(all.length).toBeGreaterThan(0); expect(hit(all[0]!.box, army)).toBe(false);
  });
});
