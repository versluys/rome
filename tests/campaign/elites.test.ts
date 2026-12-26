// The elites (#359): who can train them and where, what they cost, one for each general through every way units move, what the other
// factions do with theirs, and that the city and the supply chain speak of them. On the real map, and by sea on a small one.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { costOf, isGeneral, typeOf } from '../../src/campaign/armies';
import { eliteOf, elitesOf, isElite, unled } from '../../src/campaign/elites';
import { readLand, type Place } from '../../src/campaign/land';
import { lies, storeOf } from '../../src/campaign/metal';
import { bestFoot, roster } from '../../src/campaign/recruit';
import { roll } from '../../src/campaign/rng';
import { ELITE_CITY, ELITES, HORSE_ARCHERS, TRAIN_TURNS } from '../../src/campaign/rules';
import { FACTIONS, type Built, type CampaignOrder, type CampaignState, type CampaignUnit, type Goods } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { neighbours } from '../../src/shared/march';
import { armyOf, fed, Game, mainOnly, put, realWorld, reload, row, small, warlike } from './world';

warlike('never');
const world = realWorld(), api = createCampaign(world), land = readLand(world), end = { kind: 'endTurn' } as const;
const seat = (f: FactionCode): Place => land.places.find(p => p.seat && p.home === f)!, guard = (f: FactionCode): string => armyOf(start(f), f).units[0]!.t;
const start = (faction: FactionCode): CampaignState => api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
const READY = FACTIONS.filter(f => eliteOf(f)), SMITHY: Built = { barracks: 2, range: 1, stables: 2, forge: 2 }, FULL: Goods = { iron: 1, bronze: 30, arms: 30, armor: 30 };
/** A rich campaign whose seat has a forge of level 2 and metal, and an army of these types in it with nobody else inside. */
function camp(f: FactionCode, ts: readonly string[], inside: readonly string[] = [], goods: Goods = FULL, built = SMITHY): Game {
  const s = start(f), e = s.economy!, p = seat(f), n = s.nextId, { [p.id]: _, ...others } = s.garrisons!, unit = (t: string, i: number): CampaignUnit => ({ id: n + i, t, name: `${isGeneral({ t }) ? 'General ' : ''}${t} ${i}`, men: typeOf(t).men }), id = armyOf(s, f).id;
  const g = new Game(api, put({ ...s, nextId: n + 50, garrisons: { ...others, ...(inside.length && { [p.id]: inside.map((t, i) => unit(t, 20 + i)) }) }, economy: { ...e, treasury: { ...e.treasury, [f]: { coin: 9000, grain: 5000 } }, men: Object.fromEntries(Object.keys(e.men).map(r => [r, 400])), stores: { ...e.stores, [p.id]: goods }, built: { [p.id]: built } } }, id, { hex: p.hex, units: ts.map(unit) }));
  g.s = { ...g.s, armies: g.s.armies.filter(a => a.faction !== f || (a.id === id && a.units.length)) };
  return g;
}
const inside = (g: Game): readonly CampaignUnit[] => g.s.garrisons?.[seat(g.s.player).id] ?? [], elite = (us: readonly CampaignUnit[]): number[] => us.filter(isElite).map(u => u.id), train = (f: FactionCode) => ({ kind: 'recruit', place: seat(f).id, t: ELITES[f] }) as const;

describe('training an elite', () => {
  it('each faction has its own, and the one that shoots while it rides waits for its rule', () => {
    expect(FACTIONS.map(f => typeOf(ELITES[f]).label)).toHaveLength(4);
    expect(FACTIONS.every(f => typeOf(ELITES[f]).elite)).toBe(true);
    expect(HORSE_ARCHERS).toBe(false);
    expect(READY).toEqual(FACTIONS.filter(f => f !== 'basin'));
    expect(camp('basin', []).no({ kind: 'recruit', place: seat('basin').id, t: ELITES.basin })).toBe('Tallas does not field them.');
    expect(camp('valley', [guard('valley')]).no({ kind: 'recruit', place: seat('valley').id, t: ELITES.southland })).toBe('Aquilar does not field them.');
    // It is no part of the ordinary list, so nothing that goes by that list changes.
    for (const f of FACTIONS) { expect(roster(f)).not.toContain(ELITES[f]); expect(isElite({ t: bestFoot(f)! })).toBe(false); }
  });
  it('takes a forge of level 2, coin, men and the metal of its price, and four turns', () => {
    for (const f of READY) {
      const g = camp(f, [guard(f)]), p = seat(f), t = ELITES[f], c = costOf(t), was = g.s, offer = api.city(g.s, p.id)!.offers.at(-1)!;
      expect(offer).toMatchObject({ t, coin: c.coin, turns: TRAIN_TURNS.elite, ok: true });
      expect(offer).not.toHaveProperty('lacks'); expect(offer).not.toHaveProperty('kits');
      g.do(train(f));
      for (const x of ['bronze', 'arms', 'armor'] as const) expect(lies(land, g.s, p, x), `${f} ${x}`).toBe(lies(land, was, p, x) - (c[x] ?? 0));
      expect(g.s.economy!.treasury[f].coin).toBe(9000 - c.coin);
      const back = new Game(api, g.s).do({ kind: 'cancel', training: g.s.economy!.training[0]!.id });
      expect(back.s.economy!.stores).toEqual(was.economy!.stores); expect(back.s.economy!.treasury[f].coin).toBe(9000);
      expect(g.no(train(f))).toBe(`${p.name} trains one elite unit at a time.`);
      for (let i = 0; i < 4; i++) { expect(elite(inside(g))).toEqual([]); g.do(end); }
      expect(elite(inside(g))).toHaveLength(1);
      expect(g.events.find(e => e.kind === 'trained' && e.text.includes(typeOf(t).label))!.text).toMatch(/ are ready in \w+\. They wait there for a general\.$/);
      expect(g.no(train(f))).toMatch(/^The [\w ]+ in \w+ still wait for a general\.$/);
    }
  });
  it('says what is missing, each in one sentence', () => {
    for (const f of READY) {
      const p = seat(f), t = ELITES[f], c = costOf(t), low = camp(f, [], [], FULL, { ...SMITHY, forge: 1 });
      expect(low.no(train(f))).toBe(`It takes a forge of level 2, and ${p.name} has level 1.`);
      expect(api.city(low.s, p.id)!.offers.at(-1)!.lacks).toEqual({ building: 'forge', level: 2, here: true });
      expect(camp(f, [], [], FULL, { barracks: 2 }).no(train(f))).toBe(`It takes a forge of level 2, and ${p.name} has none.`);
      const dry = camp(f, []); dry.s = { ...dry.s, economy: { ...dry.s.economy!, stores: { [seat(f === 'valley' ? 'basin' : 'valley').id]: { iron: 1 } } } };
      const first = (['bronze', 'arms', 'armor'] as const).find(x => c[x])!;
      expect(dry.no(train(f))).toBe(`It takes ${c[first]} ${first}, and ${p.name} can draw on ${first === 'bronze' ? 0 : 'none'}.`);
      expect(camp(f, []).no({ ...train(f), kit: { arms: true } })).toMatch(/^The [\w ]+ have arms of their own, and a forge can give them no others\.$/);
    }
  });
  it('wears its own and takes no kit, and its losses take the same share of metal and the forge', () => {
    for (const f of READY) {
      const g = camp(f, [guard(f), ELITES[f], 'archer']), p = seat(f), [, e, a] = g.army(f).units.map(u => u.id), c = costOf(ELITES[f]), full = typeOf(ELITES[f]).men, half = Math.floor(full / 2);
      expect(g.no({ kind: 'equip', place: p.id, units: [e!], kit: { arms: true } })).toMatch(/have arms of their own/);
      const v = api.city(g.s, p.id)!; expect(v.equip).not.toHaveProperty(String(e)); expect(v.equipAll!.arms!.units).not.toContain(e); expect(v.equipAll!.arms!.units).toContain(a);
      g.s = put(g.s, g.army(f).id, { units: g.army(f).units.map(u => (u.id === e ? { ...u, men: half } : u)) });
      const was = g.s;
      g.do({ kind: 'refill', place: p.id, units: [e!] });
      expect(g.army(f).units.find(u => u.id === e)!.men).toBe(full);
      for (const x of ['bronze', 'arms', 'armor'] as const) expect(lies(land, was, p, x) - lies(land, g.s, p, x), `${f} ${x}`).toBe(Math.ceil(((c[x] ?? 0) * (full - half)) / full));
      const low = new Game(api, { ...was, economy: { ...was.economy!, built: { [p.id]: { ...SMITHY, forge: 1 } } } });
      expect(low.no({ kind: 'refill', place: p.id, units: [e!] })).toBe(`It takes a forge of level 2, and ${p.name} has level 1.`);
      const dry = new Game(api, { ...was, economy: { ...was.economy!, stores: { [seat(f === 'valley' ? 'basin' : 'valley').id]: { iron: 1 } } } });
      expect(dry.no({ kind: 'refill', place: p.id, units: [e!] })).toMatch(new RegExp(`^It takes .*, and ${p.name} can draw on none\\.$`));
    }
  });
});

describe('one for each general', () => {
  const F = 'southland' as const, E = ELITES[F], G = guard(F), P = seat(F);
  it('waits in its city, leaves it with a general from inside, or joins the army of one at the gate', () => {
    const a = camp(F, ['al_palm'], [E]);
    expect(a.no({ kind: 'muster', place: P.id, units: elite(inside(a)) })).toBe('The Sealed Men follow only a general. Bring one with room for them to Coronado.');
    const b = camp(F, [G, 'al_palm'], [E]), before = b.army(F), e = elite(inside(b));
    b.do({ kind: 'muster', place: P.id, units: e });
    expect(b.s.armies.filter(x => x.faction === F)).toHaveLength(1);
    expect(b.army(F)).toMatchObject({ id: before.id, left: before.left }); expect(elite(b.army(F).units)).toEqual(e); expect(inside(b)).toEqual([]);
    const c = camp(F, ['al_palm'], [G, E, 'al_palm']), n = c.s.armies.length;
    c.do({ kind: 'muster', place: P.id, units: inside(c).slice(0, 2).map(u => u.id) });
    expect(c.s.armies.length).toBe(n + 1);
    // He leads one already.
    const d = camp(F, [G, E], [E]);
    expect(d.no({ kind: 'muster', place: P.id, units: elite(inside(d)) })).toBe('The Sealed Men follow only a general. Bring one with room for them to Coronado.');
  });
  it('is not left behind by its general, and follows no captain', () => {
    const a = camp(F, [G, E, 'al_palm', 'al_palm']), id = a.army(F).id, [g, e, x] = a.army(F).units.map(u => u.id);
    const alone = 'The Sealed Men follow only a general, and this army would have none.';
    expect(a.no({ kind: 'split', army: id, units: [e!, x!] })).toBe(alone);
    expect(a.no({ kind: 'split', army: id, units: [g!, x!] })).toBe(alone);
    expect(a.no({ kind: 'garrison', army: id, units: [g!] })).toBe(alone);
    a.do({ kind: 'split', army: id, units: [x!] });
    a.do({ kind: 'garrison', army: id, units: [e!] });
    expect(elite(inside(a))).toEqual([e]);
  });
  it('two generals lead two, and one never does', () => {
    const a = camp(F, [G, E, 'al_palm', G, E]), id = a.army(F).id, us = a.army(F).units;
    const gs = us.filter(isGeneral).map(u => u.id), es = elite(us);
    expect(a.no({ kind: 'split', army: id, units: [gs[0]!] })).toBe('Each general leads one elite unit, and this army would have 2 for 1 general.');
    a.do({ kind: 'split', army: id, units: [gs[0]!, es[0]!] });
    const two = a.s.armies.filter(x => x.faction === F).map(x => x.id);
    a.do({ kind: 'join', army: two[1]!, into: two[0]! });
    const b = camp(F, [G, E]), other = b.army(F), plain: CampaignState = { ...b.s, nextId: 9200, armies: [...b.s.armies, { ...other, id: 9000, units: [G, E].map((t, i) => ({ id: 9001 + i, t, name: `General ${t}${i}`, men: typeOf(t).men })) }, { ...other, id: 9100, units: [{ id: 9101, t: E, name: 'Lone', men: 20 }] }] };
    const h = new Game(api, plain);
    h.do({ kind: 'join', army: 9000, into: other.id }); // two generals and two elites
    expect(h.no({ kind: 'join', army: 9100, into: other.id })).toBe('Each general leads one elite unit, and this army would have 3 for 2 generals.');
    expect(h.no({ kind: 'gather', armies: [9100], into: other.id })).toBe('Each general leads one elite unit, and this army would have 3 for 2 generals.');
  });
  it('a city keeps one, and one more for each general in it', () => {
    const a = camp(F, [G, E, 'al_palm'], [E]), id = a.army(F).id, us = a.army(F).units;
    expect(a.no({ kind: 'garrison', army: id, units: [us[1]!.id] })).toBe('A city has room for one elite unit, and for one more with each general in it, and Coronado would have 2.');
    a.do({ kind: 'garrison', army: id, units: us.map(u => u.id) });
    a.do(end);
    expect(a.no({ kind: 'muster', place: P.id, units: [us[0]!.id, us[2]!.id] })).toMatch(/^A city has room for one elite unit/);
    a.do({ kind: 'muster', place: P.id, units: [us[0]!.id, us[1]!.id] });
    expect(elite(inside(a))).toHaveLength(1);
  });
  it('when the general falls it stays with the captain, who may bring it home or to another general, and may take no more', () => {
    const f = start(F), n = 9000, foe = armyOf(f, 'basin'), at = [...land.map.parts.keys()].find(h => !land.noGround(h) && !land.placeAt.has(h) && neighbours(h).every(x => land.map.parts.has(x) && !land.noGround(x) && !land.placeAt.has(x)) && f.armies.every(x => x.hex !== h))!;
    const g = camp(F, [G, E, 'al_palm', 'al_palm']), id = g.army(F).id, us = g.army(F).units;
    g.s = put(put(g.s, id, { hex: neighbours(at)[0]! }), foe.id, { hex: at, units: [{ id: n, t: 'archer', name: 'Foe', men: 60 }] });
    g.s = { ...g.s, battle: { attacker: id, defender: foe.id, hex: at, seed: 1 } };
    g.do({ kind: 'battle', winner: 0, units: [us.map((u, i) => (i ? { left: u.men, killed: 0, fled: 0 } : { left: 0, killed: u.men, fled: 0 })), [{ left: 0, killed: 60, fled: 0 }]] });
    expect(g.events.find(e => e.kind === 'general')!.text).toMatch(/ is dead\. Captain \w+ leads the army now\. The Sealed Men stay with the army until you bring them to a general or a city\.$/);
    expect(elite(g.army(F).units)).toHaveLength(1);
    const [, e, x] = us.map(u => u.id);
    // It may part from the rest, and nothing is worse for it.
    const h = new Game(api, g.s).do({ kind: 'split', army: id, units: [x!] });
    expect(h.no({ kind: 'join', army: h.s.armies.at(-1)!.id, into: id })).toBe('The Sealed Men follow only a general, and this army would have none.');
    g.s = put(g.s, id, { hex: P.hex });
    g.do({ kind: 'garrison', army: id, units: [e!] });
    expect(elite(inside(g))).toEqual([e]);
  });
  it('a beaten army that runs into a full city loses nobody, and the city trains no more until they are fetched', () => {
    const g = camp(F, [G], [E, E, 'al_palm']);
    expect(g.no(train(F))).toBe('The Sealed Men in Coronado still wait for a general.');
    g.do({ kind: 'muster', place: P.id, units: [elite(inside(g))[0]!] });
    expect(g.no(train(F))).toBe('The Sealed Men in Coronado still wait for a general.');
    expect(unled(inside(g), ELITE_CITY)).toBe(0);
  });
  it('aboard and ashore: no fleet joins an elite to a captain, or two to one general', () => {
    const line = (n: number, r: number, kind: 'coastal' | 'open') => Object.fromEntries(row(n, r).map(h => [h, kind]));
    const at = createCampaign(small({ hexes: [...row(40), ...row(40, 1)], seats: { cascadia: '0,0', valley: '39,0' }, water: { ...line(40, 0, 'coastal'), ...line(42, -1, 'coastal'), ...line(43, -2, 'open') }, harbors: [{ id: 'west', hex: '0,0' }, { id: 'east', hex: '39,0' }], rules: { allowance: 24 } }));
    const s = fed(mainOnly(at.newGame({ seed: 5, faction: 'cascadia' }))), M = ELITES.cascadia, C = guard('cascadia'), ship = (id: number, x: number) => ({ id, faction: 'cascadia' as const, name: `Fleet ${id}`, hex: '0,0', left: 2400, ships: Array.from({ length: 6 }, (_, i) => ({ id: id + i + x, t: 'fin', name: `Fin ${i}`, hull: 100 })) });
    const g = new Game(at, s), id = g.army('cascadia').id, us = [C, M, 'warband', 'archer'].map((t, i): CampaignUnit => ({ id: 7000 + i, t, name: isGeneral({ t }) ? `General ${i}` : `${t} ${i}`, men: typeOf(t).men }));
    g.s = put({ ...g.s, nextId: 9000, fleets: [ship(900, 1)] }, id, { units: us });
    const alone = 'The Mourned follow only a general, and this army would have none.';
    expect(g.no({ kind: 'embark', army: id, fleet: 900, units: [7001] })).toBe(alone);
    expect(g.no({ kind: 'embark', army: id, fleet: 900, units: [7000] })).toBe(alone);
    g.do({ kind: 'embark', army: id, fleet: 900, units: [7002] });
    g.do({ kind: 'embark', army: id, fleet: 900 });
    expect(g.s.fleets![0]!.army!.units.map(u => u.id).sort()).toEqual([7000, 7001, 7002, 7003]);
    expect(elitesOf(land, g.s, 'cascadia')).toBe(1);
    // A captain who has lost his general waits on the shore for one with room.
    const lone = { ...us[1]!, id: 7100, name: 'Lone' }, t = new Game(at, { ...g.s, armies: [...g.s.armies, { id: 800, faction: 'cascadia', name: 'army', hex: '0,0', left: 2400, units: [lone] }] });
    expect(t.no({ kind: 'embark', army: 800, fleet: 900 })).toBe('Each general leads one elite unit, and this army would have 2 for 1 general.');
  });
  it('whatever orders come, no elite is lost, and no order leaves more of them without a general', () => {
    let done = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const g = camp(F, [G, E, 'al_palm', 'al_axe', G, 'al_palm', E], [E, 'al_palm', G]);
      let r = seed; const next = (n: number): number => { const x = roll(r); r = x.rng; return x.value % n; }, some = (us: readonly CampaignUnit[]): number[] => us.filter(() => next(2)).map(u => u.id);
      const all = (s: CampaignState): number[] => [...s.armies.flatMap(a => a.units), ...(s.garrisons![P.id] ?? [])].filter(isElite).map(u => u.id).sort(), was = all(g.s);
      for (let i = 0; i < 60; i++) {
        const mine = g.s.armies.filter(a => a.faction === F), a = mine[next(Math.max(1, mine.length))], b = mine[next(Math.max(1, mine.length))], k = next(5);
        const o: CampaignOrder = k === 4 && i % 9 === 0 ? end : k < 2 || !a || !b ? { kind: 'muster', place: P.id, units: some(inside(g)) } : k === 2 ? { kind: 'split', army: a.id, units: some(a.units) } : k === 3 ? { kind: 'garrison', army: a.id, units: some(a.units) } : { kind: 'join', army: a.id, into: b.id };
        const res = api.apply(g.s, o);
        if (!res.ok) { expect(res.reason).toMatch(/^[A-Z0-9].*\.$/); continue; }
        g.s = res.state; done++;
        expect(all(g.s)).toEqual(was);
        for (const x of g.s.armies.filter(y => y.faction === F)) expect(unled(x.units), x.name).toBe(0);
        expect(unled(inside(g), ELITE_CITY)).toBe(0);
      }
      expect(reload(g.s)).toEqual(g.s);
    }
    expect(done).toBeGreaterThan(150);
  });
});

describe('the realm speaks of it', () => {
  it('the chain says when the metal for one lies ready and a general has none, and doing it closes the gap', () => {
    const g = camp('southland', [guard('southland')]), gap = api.trade!.chain!(g.s).gaps.find(x => x.text.includes('Sealed Men'))!;
    expect(gap).toMatchObject({ kind: 'men', good: 'armor', text: '8 armor and 4 arms make one unit of Sealed Men, and they lie ready in Coronado.', mend: 'Train them for 405 coin. One of your generals has none yet.', place: seat('southland').id });
    g.do(train('southland'));
    expect(api.trade!.chain!(g.s).gaps.some(x => x.text.includes('Sealed Men'))).toBe(false);
    const led = camp('southland', [guard('southland'), ELITES.southland]);
    expect(api.trade!.chain!(led.s).gaps.some(x => x.text.includes('Sealed Men'))).toBe(false);
    expect(api.trade!.chain!(led.s).men).toMatchObject({ arms: 1, armor: 1 });
  });
});

describe('the other factions', () => {
  it('train theirs for their generals, fetch them, and never have more in an army than generals but where one has fallen', () => {
    warlike('middle');
    let trained = 0, led = 0;
    for (const player of FACTIONS) for (const seed of [1, 2]) {
      const g = new Game(api, api.newGame({ seed, faction: player, ...(player === 'valley' && { heir: 'tavian' as const }) })), over = new Map<number, number>();
      for (let i = 0; i < 40; i++) {
        const dead = new Set(g.s.armies.flatMap(a => a.units).filter(isGeneral).map(u => u.id));
        g.do(end); while (g.s.battle) g.do(api.settling!(g.s)!.order);
        const alive = new Set([...g.s.armies.flatMap(a => a.units), ...Object.values(g.s.garrisons ?? {}).flat()].map(u => u.id)), fell = [...dead].some(id => !alive.has(id));
        for (const a of g.s.armies) { const n = unled(a.units); if (n > (over.get(a.id) ?? 0)) expect(fell, `${a.name}, turn ${g.s.turn}`).toBe(true); over.set(a.id, n); if (a.faction !== player && a.units.some(isElite) && a.units.some(isGeneral)) led++; }
        for (const f of FACTIONS) if (f !== player) trained += elitesOf(land, g.s, f);
        if (i === 30) { const again = new Game(api, reload(g.s)); again.do(end); const on = new Game(api, g.s).do(end); expect(again.s).toEqual(on.s); }
      }
      expect(storeOf(g.s, seat(player).id)).toBeDefined();
    }
    warlike('never');
    expect(trained).toBeGreaterThan(0); expect(led).toBeGreaterThan(0);
  }, 120_000);
});

describe('bronze for the elite of a people that needs none otherwise', () => {
  it('is left by the forge, and sent for when there is no other use for it', () => {
    const c = costOf(ELITES.valley).bronze!, g = camp('valley', [guard('valley')], [], { iron: 20, bronze: 12 });
    g.do(end);
    expect(lies(land, g.s, seat('valley'), 'bronze')).toBeGreaterThanOrEqual(c);
    expect(storeOf(g.s, seat('valley').id).armor).toBeGreaterThan(0);
    // A store full of armor and no bronze left. The desert's mines sell tin, and its own mines bring copper.
    const h = camp('valley', [guard('valley')], [], { iron: 20, arms: 40, armor: 40 }, { ...SMITHY, foundry: 1 });
    h.do(end);
    expect((h.s.economy!.caravans ?? []).some(x => x.to === 'valley' && (x.load.tin || x.load.copper))).toBe(true);
  });
});
