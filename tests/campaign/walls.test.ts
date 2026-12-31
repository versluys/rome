// Walls of stone and the capital that takes a new name (#373, #202). On the real map, and with a save from before there were walls.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { startOf, walled } from '../../src/campaign/built';
import { fallen } from '../../src/campaign/economy';
import { readLand } from '../../src/campaign/land';
import { BUILD } from '../../src/campaign/rules';
import { FACTIONS, type CampaignState } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { fed, Game, realWorld, reload, warlike } from './world';

const world = realWorld(), api = createCampaign(world), land = readLand(world);
warlike('never');
const rich = (s: CampaignState): CampaignState => ({ ...s, economy: { ...s.economy!, treasury: { ...s.economy!.treasury, [s.player]: { ...s.economy!.treasury[s.player], coin: 5000 } } } });
const start = (faction: FactionCode = 'basin'): Game => new Game(api, rich(api.newGame({ seed: 3, faction, peace: true, ...(faction === 'valley' && { heir: 'tavian' as const }) })));
const turns = (g: Game, n: number): Game => { for (let i = 0; i < n; i++) { g.s = fed(g.s); g.do({ kind: 'endTurn' }); } return g; };
const old = JSON.parse(readFileSync('tests/campaign/old/before-walls.json', 'utf8')) as CampaignState;
const seats = land.places.filter(p => p.seat).map(p => p.id), wallsOf = (s: CampaignState): string[] => [...api.places(s).values()].filter(p => p.walled).map(p => p.id);
/** The one capital of the files that takes another name, and what it is called now and then. */
const NEW = land.places.find(p => p.renames)!, WALL = { kind: 'erect', place: NEW.id, building: 'wall' } as const;

describe('a wall of stone', () => {
  it('stands round every seat when a campaign begins, and nowhere else', () => {
    expect(seats).toHaveLength(FACTIONS.length);
    expect(wallsOf(start().s)).toEqual(seats);
    for (const p of land.places) expect(!!startOf(p).wall).toBe(!!p.seat);
  });

  it('is built in a capital, takes none of its room, and goes no higher', () => {
    const g = start(), [[coin, time]] = BUILD.wall as [[number, number]], room = api.city(g.s, NEW.id)!.room!, had = g.s.economy!.treasury.basin!.coin;
    g.do(WALL);
    expect(g.s.economy!.treasury.basin!.coin).toBe(had - coin);
    expect(api.city(g.s, NEW.id)!.room).toEqual(room);
    turns(g, time);
    expect(wallsOf(g.s)).toContain(NEW.id);
    expect(api.city(g.s, NEW.id)!.room).toEqual(room);
    expect(api.city(g.s, NEW.id)!.buildings!.find(b => b.building === 'wall')).toMatchObject({ level: 1, next: null });
  });

  it('a town cannot have one, and the panel of a town does not speak of it', () => {
    const g = start(), town = land.places.find(p => p.kind === 'town' && p.home === 'basin')!;
    expect(g.no({ kind: 'erect', place: town.id, building: 'wall' })).toBe(`${town.name} is a town, and only a capital has a wall of stone.`);
    expect(api.city(g.s, town.id)!.buildings!.some(b => b.building === 'wall')).toBe(false);
  });

  it('falls when the place is taken, as other buildings lose a level', () => {
    const g = start(), p = land.placeById.get(seats.find(x => land.placeById.get(x)!.home === 'cascadia')!)!, taken = { ...g.s, regions: { ...g.s.regions, [p.region]: 'basin' as const } };
    expect(walled(taken, p)).toBe(true);
    expect(walled(fallen(g.s, taken, land, p.region), p)).toBe(false);
  });
});

describe('the capital that takes a new name', () => {
  const to = NEW.renames!.to, all = (g: Game): string => JSON.stringify([g.s, [...api.places(g.s).values()], api.city(g.s, NEW.id), api.realm(g.s), g.events]);
  const named = turns(start().do(WALL), BUILD.wall[0]![1]), later = named.s;

  it('nothing speaks of it before', () => {
    const g = turns(start().do(WALL), BUILD.wall[0]![1] - 1);
    expect(all(g)).not.toContain(to);
    expect(g.s.renamed).toEqual([]);
  });

  it('gets it with a garrison and a wall, and is called so everywhere', () => {
    expect(named.events.filter(e => e.kind === 'renamed').map(e => e.text)).toEqual([`${NEW.name} has a new name: ${to}.`]);
    expect(later.renamed).toEqual([NEW.region]);
    expect(api.places(later).get(NEW.id)!.name).toBe(to);
    expect(api.city(later, NEW.region === 'payette' ? seats[0]! : 'capital:payette')!.roads!.map(r => r.to)).toContain(to);
    const l = land.of(later);
    expect(l.name(NEW.hex, true)).toEqual(['at', to]);
    const inside = [...land.regionOf.keys()].filter(h => land.name(h, false)[1] === `the ${NEW.name} region`);
    expect(inside.length).toBeGreaterThan(0);
    for (const h of inside) expect(l.name(h, false)[1]).toBe(`the ${to} region`);
    const units = [...later.armies.flatMap(a => a.units), ...Object.values(later.garrisons!).flat()].map(u => u.name);
    expect(units.filter(n => n.startsWith(NEW.name))).toEqual([]);
    expect(units.filter(n => n.startsWith(`${to} `)).length).toBeGreaterThan(0);
  });

  it('without a garrison it waits for one', () => {
    const g = start().do(WALL), { [NEW.id]: men, ...others } = g.s.garrisons!;
    g.s = { ...g.s, garrisons: others };
    turns(g, BUILD.wall[0]![1]);
    expect(g.s.renamed).toEqual([]);
    turns(Object.assign(g, { s: { ...g.s, garrisons: { ...g.s.garrisons, [NEW.id]: men! } } }), 1);
    expect(g.s.renamed).toEqual([NEW.region]);
  });

  it('keeps it when the garrison leaves, the wall falls or another faction takes it', () => {
    const { [NEW.id]: _, ...others } = later.garrisons!, bare = fallen(later, { ...later, garrisons: others, regions: { ...later.regions, [NEW.region]: 'cascadia' } }, land.of(later), NEW.region);
    const g = turns(new Game(api, reload(bare)), 2);
    expect(walled(g.s, NEW)).toBe(false);
    expect(api.places(g.s).get(NEW.id)!.name).toBe(to);
    expect(g.events.some(e => e.kind === 'renamed')).toBe(false);
  });

  it('is not told of a city that is neither his nor in his sight', () => {
    const far = start('valley');
    far.s = { ...far.s, economy: { ...far.s.economy!, built: { ...far.s.economy!.built, [NEW.id]: { ...startOf(NEW), wall: 1 } } } };
    turns(far, 1);
    expect(far.s.renamed).toEqual([NEW.region]);
    expect(far.text).not.toContain(to);
  });
});

describe('a save from before there were walls', () => {
  it('has the wall of every seat its faction still holds, also of one that has built since', () => {
    expect(old.renamed).toBeUndefined();
    expect(old.economy!.built).toHaveProperty(['capital:payette']);
    expect(old.economy!.built!['capital:payette']).not.toHaveProperty('wall');
    expect(wallsOf(old)).toEqual(seats);
    expect(wallsOf(api.open!(old))).toEqual(seats);
  });

  it('plays on, and saved and loaded the same', () => {
    const go = (s: CampaignState, n: number): Game => turns(new Game(createCampaign(world), s), n), a = go(old, 3);
    expect(a.s.renamed).toEqual([]);
    expect(api.hash(go(reload(a.s), 3).s)).toBe(api.hash(go(old, 6).s));
  });

  it('a wall that fell later does not come back', () => {
    const s = api.open!(old), built = { ...s.economy!.built!['capital:payette']! };
    delete built.wall;
    const g = turns(new Game(api, { ...s, economy: { ...s.economy!, built: { ...s.economy!.built, 'capital:payette': built } } }), 1);
    expect(wallsOf(g.s)).not.toContain('capital:payette');
  });
});
