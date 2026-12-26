// A kit stays with its unit (#359): through fought and settled battles, losses, joining and parting, garrisons, generals, ships,
// saves, and whole campaigns. What a kit costs and is worth is in metals.test.ts.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { typeOf } from '../../src/campaign/armies';
import { readLand } from '../../src/campaign/land';
import { FACTIONS, type CampaignState, type CampaignUnit } from '../../src/shared/campaign';
import type { Kit } from '../../src/shared/battle';
import { neighbours } from '../../src/shared/march';
import { play } from './plans/play';
import { armyOf, fed, Game, mainOnly, put, realWorld, reload, row, small, warlike } from './world';

warlike('never');
const KITS: readonly (Kit | undefined)[] = [{ arms: true }, undefined, { armor: true }, { arms: true, armor: true }];
/** Every unit anywhere, by its id: inside, in the field and aboard. */
const all = (s: CampaignState): Map<number, CampaignUnit> => new Map([...s.armies, ...(s.fleets ?? []).flatMap(f => f.army ?? [])].flatMap(a => a.units).concat(Object.values(s.garrisons ?? {}).flat()).map(u => [u.id, u]));
const kitIn = (s: CampaignState): Map<number, string | undefined> => new Map([...all(s)].map(([id, u]) => [id, JSON.stringify(u.kit)]));
/** Whoever is still there has what he had, and nobody has a kit who had none. */
const same = (was: CampaignState, s: CampaignState): void => { const had = kitIn(was); for (const [id, kit] of kitIn(s)) if (had.has(id)) expect(kit, `unit ${id}`).toBe(had.get(id)); else expect(kit).toBeUndefined(); };
const units = (n: number, ts: readonly string[]): CampaignUnit[] => ts.map((t, i) => ({ id: n + i, t, name: `${t} ${n + i}`, men: typeOf(t).men, ...(KITS[i % 4] && { kit: KITS[i % 4]! }) }));

const world = realWorld(), api = createCampaign(world), land = readLand(world);
/** Two armies on open ground beside each other, both with all sorts of kits, the general's guard among them. */
function meeting(mine = 1, seed = 5): Game {
  const s = api.newGame({ seed, faction: 'southland' }), g = new Game(api, { ...s, nextId: 9000 }), a = g.army('southland'), b = armyOf(g.s, 'basin'), guard = (f: 'southland' | 'basin'): string => armyOf(s, f).units[0]!.t;
  const at = [...land.map.parts.keys()].find(h => !land.noGround(h) && !land.placeAt.has(h) && neighbours(h).every(n => land.map.parts.has(n) && !land.noGround(n) && !land.placeAt.has(n)) && s.armies.every(x => x.hex !== h))!;
  g.s = put(put(g.s, a.id, { hex: neighbours(at)[0]!, units: units(7000, [guard('southland'), ...Array.from({ length: 4 * mine }, (_, i) => ['al_palm', 'al_quarry', 'al_kiln', 'al_shade'][i % 4]!)]) }), b.id, { hex: at, units: units(8000, [guard('basin'), 'ta_hinge', 'cl_ward', 'cl_lance', 'ta_levy', 'archer']) });
  g.s = { ...g.s, battle: { attacker: a.id, defender: b.id, hex: at, seed } };
  return g;
}

describe('a kit stays with its unit', () => {
  it('in a settled battle, for the winner and for those who come back from the beaten side', () => {
    let back = 0;
    for (let seed = 1; seed <= 12; seed++) { const g = meeting(1, seed), was = g.s; g.do(api.settling!(g.s)!.order); same(was, g.s); back += all(g.s).size - (all(was).size - 11); }
    expect(back).toBeGreaterThan(60);
  });
  it('in a fought one, also with units that were wiped out before them in the line', () => {
    const g = meeting(), was = g.s, sides = api.battleArmies(g.s)!;
    expect(sides.map(a => a.units.map(u => JSON.stringify(u.kit)))).toEqual([7000, 8000].map(n => [...all(was).values()].filter(u => u.id >= n && u.id < n + 100).map(u => JSON.stringify(u.kit))));
    const lost = (n: number, gone: number) => sides[n]!.units.map((u, i) => { const men = u.men ?? typeOf(u.t).men; return i === gone ? { left: 0, killed: men, fled: 0 } : { left: men - 3, killed: 3, fled: 0 }; });
    g.do({ kind: 'battle', winner: 0, units: [lost(0, 1), lost(1, 2).map(u => ({ left: 0, killed: u.killed, fled: u.left }))] });
    same(was, g.s);
    expect(all(g.s).has(7001)).toBe(false);
    expect(all(g.s).get(7002)!.kit).toEqual({ armor: true });
  });
  it('when an army parts, joins, goes inside, comes out and is led by somebody else', () => {
    const g = meeting(2), { battle: _, ...calm } = g.s, id = g.army('southland').id, home = land.posts.southland[0]!;
    g.s = put(fed(calm), id, { hex: home.hex, left: 2400 });
    const was = g.s, step = (o: Parameters<Game['do']>[0]): void => { g.do(o); same(was, g.s); expect(reload(g.s)).toEqual(g.s); };
    // The general goes, and a captain takes over those who stay.
    step({ kind: 'split', army: id, units: [7000, 7002, 7003] });
    const other = g.s.armies.find(a => a.units.some(u => u.id === 7000))!.id, rest = g.s.armies.find(a => a.units.some(u => u.id === 7001))!.id;
    expect(other).not.toBe(rest);
    step({ kind: 'join', army: other, into: rest });
    step({ kind: 'garrison', army: g.s.armies.find(a => a.units.some(u => u.id === 7001))!.id, units: [7000, 7001, 7004] });
    step({ kind: 'endTurn' });
    step({ kind: 'muster', place: home.id, units: [7000, 7004] });
    step({ kind: 'endTurn' });
    expect([...all(g.s).values()].filter(u => u.id >= 7000 && u.id < 7100)).toHaveLength(9);
  });
  it('aboard a ship, in a battle at sea, and ashore again, also when only a part goes', () => {
    const line = (n: number, r: number, kind: 'coastal' | 'open') => Object.fromEntries(row(n, r).map(h => [h, kind])), ships = (id: number, n: number, t: string) => Array.from({ length: n }, (_, i) => ({ id: id + i, t, name: `${t} ${i}`, hull: 100 }));
    const at = createCampaign(small({ hexes: [...row(40), ...row(40, 1)], seats: { cascadia: '0,0', valley: '39,0' }, water: { ...line(40, 0, 'coastal'), ...line(42, -1, 'coastal'), ...line(43, -2, 'open') }, harbors: [{ id: 'west', hex: '0,0' }, { id: 'east', hex: '39,0' }], rules: { allowance: 24 } }));
    const g = new Game(at, fed(mainOnly(at.newGame({ seed: 5, faction: 'cascadia' })))), id = g.army('cascadia').id;
    g.s = put({ ...g.s, nextId: 9000, fleets: [{ id: 900, faction: 'cascadia', name: 'Fleet', hex: '0,0', left: 2400, ships: ships(901, 10, 'fin') }, { id: 940, faction: 'valley', name: 'Foe', hex: '12,-1', left: 2400, ships: ships(941, 3, 'span') }] }, id, { units: units(7000, ['warband', 'warband', 'hc_torc', 'archer', 'skirm', 'warband']) });
    const was = g.s, step = (o: Parameters<Game['do']>[0]): void => { g.do(o); same(was, g.s); expect(reload(g.s)).toEqual(g.s); };
    step({ kind: 'embark', army: id, fleet: 900, units: [7000, 7002, 7003] });
    step({ kind: 'embark', army: id, fleet: 900, units: [7005] });
    expect(g.s.fleets!.find(f => f.id === 900)!.army!.units.map(u => JSON.stringify(u.kit))).toEqual([{ arms: true }, { armor: true }, { arms: true, armor: true }, undefined].map(k => JSON.stringify(k)));
    step({ kind: 'sail', fleet: 900, to: '12,-1' });
    expect(g.events.some(e => e.kind === 'seaBattle')).toBe(true);
    const mine = g.s.fleets!.find(f => f.id === 900)!;
    expect(mine.army!.units.reduce((n, u) => n + u.men, 0)).toBeGreaterThan(0);
    step({ kind: 'endTurn' });
    step({ kind: 'land', fleet: 900, to: neighbours(g.s.fleets!.find(f => f.id === 900)!.hex).find(h => row(38).includes(h) && h !== '0,0')! });
    expect(g.s.armies.flatMap(a => a.units).some(u => u.id === 7003 && u.kit?.arms && u.kit.armor)).toBe(true);
  });
  it('for every faction through a whole campaign, with wars, hunger, winters and whatever the others do', () => {
    warlike('middle');
    for (const player of FACTIONS) {
      let was: CampaignState | undefined, had = 0, gave = 0;
      play('smithy', player, 77, 24, s => {
        const before = was && all(was);
        for (const [id, u] of all(s)) { const old = before?.get(id); if (!old) continue; expect(old.t).toBe(u.t); if (old.kit) had++; expect({ ...old.kit, ...u.kit }, `${u.name} in turn ${s.turn}`).toEqual({ ...u.kit }); if (JSON.stringify(old.kit) !== JSON.stringify(u.kit)) gave++; }
        was = reload(s);
        expect(was).toEqual(s);
      });
      expect(had, player).toBeGreaterThan(50);
      expect(gave, player).toBeGreaterThan(5);
    }
    warlike('never');
  }, 120_000);
});
