// The fog of war: what the player sees, and that nothing he is told gives away the rest.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { apart } from '../../src/campaign/land';
import { SIGHT_ARMY, SIGHT_FULL, SIGHT_LAND, SIZES } from '../../src/campaign/rules';
import { FACTIONS, type CampaignArmy, type CampaignOrder, type CampaignState } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { armyOf, count, Game, mainOnly, put, realWorld, reload, row, sent, small, type Small } from './world';

/** Tallas plays. The first capital's faction owns all the land except the other capitals' own hexes. */
const game = (o: Small, turn = 2): Game => { const api = createCampaign(small(o)); return new Game(api, { ...mainOnly(api.newGame({ seed: 9, faction: 'basin' })), turn }); };
/** A long lane. Aquilar owns it. Tallas starts at one end and Morivik stands somewhere along it. */
const lane = (at: number, o: Partial<Small> = {}): Game => game({ hexes: row(60), seats: { valley: '59,0', basin: '0,0', cascadia: `${at},0` }, ...o });

describe('what the player sees', () => {
  it('his own armies always; others in full very near, roughly farther off, and beyond that not at all', () => {
    const g = lane(1), id = g.army('cascadia').id, see = (q: number) => g.api.sight(put(g.s, id, { hex: `${q},0` })).get(id)?.detail;
    // Away from his own land, so that only his army looks.
    g.s = put(g.s, g.army('basin').id, { hex: '30,0' });
    expect([1, SIGHT_FULL].map(d => see(30 + d))).toEqual(['full', 'full']);
    expect([SIGHT_FULL + 1, SIGHT_ARMY].map(d => see(30 + d))).toEqual(['rough', 'rough']);
    expect(see(30 + SIGHT_ARMY + 1)).toBeUndefined();
    expect(see(30 - SIGHT_ARMY - 1)).toBeUndefined();
    expect(g.api.sight(g.s).get(g.army('basin').id)).toEqual({ detail: 'full', size: 'several hundred men' });
  });

  it('roughly in his land and a little way outside it, with no army there', () => {
    const g = lane(1), id = g.army('cascadia').id, away = put(g.s, g.army('basin').id, { hex: '40,0' }), see = (q: number) => g.api.sight(put(away, id, { hex: `${q},0` })).get(id)?.detail;
    expect([0, SIGHT_LAND, SIGHT_LAND + 1].map(see)).toEqual(['rough', 'rough', undefined]);
    // The land of whoever holds it now, not of whoever held it at the start.
    const taken = { ...away, regions: { ...away.regions, 'r-basin': 'valley' as const } };
    expect(g.api.sight(put(taken, id, { hex: '1,0' })).get(id)).toBeUndefined();
  });

  it('a size in words, never a number, that follows the men', () => {
    const g = lane(5), a = g.army('cascadia'), size = (men: number) => g.api.sight(put(g.s, a.id, { units: Array.from({ length: Math.ceil(men / 100) }, (_, i) => ({ ...a.units[1]!, id: 200 + i, t: 'warband', men: Math.min(100, men - i * 100) })) })).get(a.id)!.size;
    expect([1, 24, 25, 99, 100, 249, 250, 499, 500, 899, 900, 1500, 3000].map(size)).toEqual([
      'a handful of men', 'a handful of men', 'a few dozen men', 'a few dozen men', 'one or two hundred men', 'one or two hundred men', 'a few hundred men', 'a few hundred men',
      'several hundred men', 'several hundred men', 'about a thousand men', 'well over a thousand men', 'thousands of men']);
    for (const [, words] of SIZES) expect(words).not.toMatch(/\d/);
  });

  it('two armies that have met see each other in full', () => {
    const g = lane(2).do({ kind: 'march', army: 2, to: '2,0' });
    expect(g.s.battle).toBeDefined();
    expect(g.api.sight(g.s).get(g.army('cascadia').id)!.detail).toBe('full');
  });

  it('on the real map nobody sees another faction\'s main army on the first turn', () => {
    const api = createCampaign(realWorld());
    for (const faction of FACTIONS) {
      const s = api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
      expect([...api.sight(mainOnly(s)).keys()]).toEqual([armyOf(s, faction).id]);
    }
  });
});

describe('the marches of others', () => {
  /** Morivik marches from one hex toward another while Tallas stands at 20,0, away from its land. */
  const pass = (from: number, to: number): Game => {
    const g = lane(1, { rules: { allowance: 30 } });
    g.s = put(put(g.s, g.army('basin').id, { hex: '20,0' }), g.army('cascadia').id, { hex: `${from},4` });
    // Without Aquilar's army, whose steward would come for his in its land.
    g.s = { ...g.s, armies: g.s.armies.filter(a => a.faction !== 'valley') };
    return g;
  };
  const world = { hexes: [...row(60), ...row(60, 4)] };
  const wide = (from: number, to: number): Game => { const g = pass(from, to); return new Game(createCampaign(small({ ...world, towns: [{ id: 'there', name: 'There', hex: `${to},4` }], seats: { valley: '59,0', basin: '0,0', cascadia: '1,0' }, rules: { allowance: 30 } })), sent(g.s, g.army('cascadia').id, 'town:there')).do({ kind: 'endTurn' }); };

  it('are cut to the part he saw, and do not say where they are going', () => {
    const across = wide(1, 31), seen = (q: number) => apart(`${q},4`, '20,0') <= SIGHT_ARMY, qs = Array.from({ length: 31 }, (_, i) => i + 1).filter(seen);
    expect(across.army('cascadia').hex).toBe('31,4');
    expect(across.events.map(e => e.kind)).toEqual(['turn', 'spotted', 'marched']);
    expect(across.events[2]).toMatchObject({ path: qs.map(q => `${q},4`), text: 'The Morivik army of General Torvald marches out of sight in the Seat valley region.' });
    expect(across.api.sight(across.s).size).toBe(1);
  });
  it('are not told at all when he saw nothing of them', () => {
    const far = wide(40, 55);
    expect(far.army('cascadia').hex).toBe('55,4');
    expect(far.events.map(e => e.kind)).toEqual(['turn']);
  });
  it('winter on a pass: men lost are counted only for an army seen close up, and nothing is said of one out of sight', () => {
    const at = (q: number) => {
      const g = lane(1, { snow: [{ name: 'Donner', ft: 7088, lineFt: 6990, hexes: ['30,0'] }] });
      g.s = { ...put(put(g.s, g.army('basin').id, { hex: `${q},0` }), g.army('cascadia').id, { hex: '30,0' }), turn: 3 };
      return g.do({ kind: 'endTurn' }).events.find(e => e.kind === 'snow')?.text;
    };
    expect(at(10)).toBeUndefined();
    expect(at(20)).toBe('Winter catches the Morivik army of General Torvald on Donner Pass. It loses men and can still march out.');
    expect(at(28)).toMatch(/It loses \d+ men/);
  });
  it('two other factions fight each other, and a battle the player cannot see neither stops him nor is told', () => {
    const g = game({ hexes: row(60), seats: { valley: '59,0', basin: '0,0', cascadia: '40,0' }, rules: { allowance: 30 } });
    // Morivik's army stands in Aquilar's land.
    g.s = put(g.s, g.army('cascadia').id, { hex: '53,0', units: g.army('cascadia').units.slice(0, 5) });
    const men = count(g.army('valley')) + count(g.army('cascadia'));
    g.do({ kind: 'endTurn' });
    expect(g.s.battle).toBeUndefined();
    expect(g.s.armies.filter(a => a.faction !== 'basin').reduce((n, a) => n + count(a), 0)).toBeLessThan(men);
    expect([g.s.won, g.s.lost]).toEqual([0, 0]);
    expect(g.events.map(e => e.kind)).toEqual(['turn']);
  });
});

describe('nothing gives a hidden army away', () => {
  const world = realWorld(), api = createCampaign(world), ground = world.movement.hexes.filter(h => h.parts).map(h => h.id);
  const asked = new Map<string, string[]>(), near = (hex: string): string[] => { let r = asked.get(hex); if (!r) asked.set(hex, r = world.regions.regions.filter(x => x.hexes.some(h => apart(h, hex) <= SIGHT_LAND)).map(x => x.id)); return r; };
  /** In his land or near it, or near a town he holds, as things are now. */
  const byLand = (s: CampaignState, hex: string): boolean => near(hex).some(r => s.regions[r] === s.player) || world.settlements.towns.some(t => s.towns[t.id] === s.player && apart(t.hex, hex) <= SIGHT_LAND);
  /** Another way to the same answer: every hex of the player's land and every army of his, one by one. */
  const visible = (s: CampaignState, hex: string, walked: readonly string[] = []): boolean => s.armies.some(a => a.faction === s.player && apart(a.hex, hex) <= SIGHT_ARMY) || walked.some(h => apart(h, hex) <= SIGHT_ARMY) || byLand(s, hex);

  it('two states that differ only in what he cannot see give the same answers, until they meet', () => {
    for (const faction of FACTIONS) {
      const with_ = mainOnly(api.newGame({ seed: 3, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) })), mine = armyOf(with_, faction);
      // Hidden armies on the move and on a pass in autumn, a second one of his own, and one hidden army right in the way of a march.
      const hidden = ground.filter(h => !visible(with_, h)), pass = world.movement.snow!.flatMap(p => p.hexes).find(h => hidden.includes(h))!, near = [...api.reach(with_, mine.id).keys()].filter(h => hidden.includes(h));
      let id = 1000;
      const more = [pass, near[0] ?? hidden[7]!, hidden[50]!].map((hex, i): CampaignArmy => { const f = FACTIONS.filter(x => x !== faction)[i]!; return { ...armyOf(with_, f), id: id++, name: `Hidden ${i} scouting party`, hex, units: armyOf(with_, f).units.map(u => ({ ...u, id: id++ })) }; });
      // One of them marches while the turn ends, a few hexes, all of them out of sight.
      const mover = armyOf(with_, FACTIONS.find(f => f !== faction)!), goal = hidden.find(h => apart(h, mover.hex) === 3)!;
      // Stewards leave scouts where they are, or let them finish their march, so that nobody else comes into sight.
      const far = put({ ...with_, turn: 3, armies: [...with_.armies.map(a => (a.faction === faction ? a : { ...a, name: `${a.name} scouting party` })), ...more], nextId: 5000 }, mover.id, { goal });
      const without: CampaignState = { ...far, armies: far.armies.filter(a => a.faction === faction) }, ids = far.armies.map(a => a.id);

      expect([...api.sight(far)]).toEqual([...api.sight(without)]);
      expect(api.ground(far)).toEqual(api.ground(without));
      for (const army of ids) for (const hex of [mine.hex, more[1]!.hex, mover.hex, '9999,9999']) expect(api.groundFrom(far, army, hex)).toEqual(api.groundFrom(without, army, hex));
      for (const army of ids) {
        for (const foe of ids) { expect(api.canAttack(far, army, foe)).toEqual(api.canAttack(without, army, foe)); }
        expect([...api.reach(far, army)]).toEqual([...api.reach(without, army)]);
        expect(api.plan(far, army, near[0] ?? hidden[7]!)).toEqual(api.plan(without, army, near[0] ?? hidden[7]!));
        for (const o of [{ kind: 'halt', army }, { kind: 'march', army, to: '9999,9999' }] as const) expect(api.apply(far, o)).toEqual(api.apply(without, o));
      }
      const targets = [...more.map(a => a.hex), ...far.armies.map(a => a.hex), ...ground.filter((_, i) => i % 1200 === 0)];
      for (const to of targets) {
        expect(api.plan(far, mine.id, to)).toEqual(api.plan(without, mine.id, to));
        const a = api.apply(far, { kind: 'march', army: mine.id, to }), b = api.apply(without, { kind: 'march', army: mine.id, to });
        expect(a.ok ? '' : a.reason).toBe(b.ok ? '' : b.reason);
        if (a.ok && b.ok && !a.events.some(e => e.kind === 'spotted')) { expect(a.events).toEqual(b.events); expect(armyOf(a.state, faction)).toEqual(armyOf(b.state, faction)); expect(a.state.explored).toEqual(b.state.explored); expect(api.ground(a.state)).toEqual(api.ground(b.state)); }
        if (a.ok) expect(a.state.battle).toBeUndefined();
        // Up to the hex where somebody came into sight the two marches are one and the same.
        if (a.ok && b.ok && a.events[0]!.text === '') { const p = a.events[0]!.path!; expect(b.events[0]!.path!.slice(0, p.length)).toEqual(p); }
      }
      const a = api.apply(far, { kind: 'endTurn' }), b = api.apply(without, { kind: 'endTurn' });
      if (!a.ok || !b.ok) throw new Error('the turn did not end');
      expect(a.state.armies.find(x => x.id === mover.id)!.hex).toBe(goal);
      expect(a.state.armies.find(x => x.name === 'Hidden 0 scouting party')!.units[1]!.men).toBeLessThan(more[0]!.units[1]!.men); // the snow did take men
      expect(a.events).toEqual(b.events);
      expect(a.state.explored).toEqual(b.state.explored);
      expect(api.ground(a.state)).toEqual(api.ground(b.state));
    }
  }, 60_000);

  it('over whole campaigns with armies going everywhere, every event is about something he saw', () => {
    let seed = 1, slow = 0, pieces = 0;
    const all = world.grid.hexes.map(h => h.id);
    const next = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    const kinds: Record<string, number> = {};
    for (const faction of FACTIONS) {
      const start = api.newGame({ seed: 3, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
      // Eleven more armies spread over the map, some of them too small to fight.
      let id = 1000;
      const armies = [...start.armies];
      for (let i = 0; i < 11; i++) {
        const f = FACTIONS[i % 4]!, hex = ground[next(ground.length)]!, units = armyOf(start, f).units.slice(0, i % 3 ? undefined : 2);
        if (!armies.some(a => a.hex === hex)) armies.push({ ...armyOf(start, f), id: id++, name: `${'ABCDEFGHIJK'[i]!} army`, hex, units: units.map(u => ({ ...u, id: id++ })) });
      }
      // Each copy gets a general of its own, so that a name in the news is the name of one army.
      const own = (us: CampaignArmy['units']) => us.map(u => (/^General /.test(u.name) ? { ...u, name: 'General' } : u));
      const g = new Game(api, api.open!({ ...start, armies: armies.map(a => ({ ...a, units: own(a.units) })), nextId: 5000 }));
      const go = (o: CampaignOrder) => {
        const before = g.s, seenBefore = api.sight(before);
        const again = api.apply(reload(before), o);
        const t = performance.now(); g.do(o); if (o.kind === 'endTurn') slow = Math.max(slow, performance.now() - t);
        expect(again.ok && again.state).toEqual(g.s); // a loaded save plays on the same
        const after = api.sight(g.s), walked = g.events.flatMap(e => (before.armies.find(x => x.id === e.army)?.faction === faction ? e.path ?? [] : []));
        for (const e of g.events) {
          kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
          for (const x of before.armies) if (x.faction !== faction && e.text.includes(`The ${x.name}`) && !seenBefore.has(x.id) && !after.has(x.id) && e.army !== x.id) throw new Error(`${faction} was told of the ${x.name}: ${e.text}`);
          const a = before.armies.find(x => x.id === e.army);
          if (!a || a.faction === faction || e.kind === 'battle' || e.kind === 'met') continue;
          if (seenBefore.get(a.id)?.detail !== 'full' && after.get(a.id)?.detail !== 'full') expect(e.kind === 'taken' ? e.text.split('. ')[0] : e.text).not.toMatch(/\d/); // what he loses with a place is his own to count
          for (const h of e.path ?? [e.hex!]) if (!visible(before, h, walked) && !visible(g.s, h)) throw new Error(`${faction} was told of ${h}: ${e.text}`);
          if (a.goal && world.settlements.towns.some(t => t.hex === a.goal && e.text.includes(t.name) && e.hex !== a.goal)) throw new Error(`where it is going: ${e.text}`);
        }
        // He never attacks an army he had not seen where it stands when he gave the order, nor drives one off.
        const old = api.ground(before), at = (x: number) => before.armies.find(y => y.id === x);
        if (g.s.battle && at(g.s.battle.attacker)!.faction === faction) { if (g.s.battle.place) expect(old.known.has(g.s.battle.hex)).toBe(true); else { expect(seenBefore.has(g.s.battle.defender)).toBe(true); expect(at(g.s.battle.defender)!.hex).toBe(g.s.battle.hex); } }
        // Every piece of a march without words is followed by the next, from the hex where it ends.
        g.events.forEach((e, i) => { if (!e.text) { pieces++; const next = g.events.slice(i + 1).find(x => x.kind === 'marched' && x.army === e.army)!; expect(next.path?.[0] ?? next.hex).toBe(e.hex); expect(g.events[i + 1]!.kind).toBe('spotted'); } });
        // The ground: what the plain rule says, all he ever saw, and nothing lost.
        const now = api.ground(g.s);
        for (const h of old.known) if (!now.known.has(h)) throw new Error(`${faction} forgot ${h}`);
        for (let i = 0; i < all.length; i += 97) { expect(now.sight.has(all[i]!)).toBe(visible(g.s, all[i]!)); if (visible(before, all[i]!, walked)) expect(now.known.has(all[i]!)).toBe(true); }
        // Whoever has come into sight has been reported.
        for (const x of after.keys()) if (!seenBefore.has(x)) expect(g.events.some(e => e.army === x)).toBe(true);
      };
      const settle = () => { while (g.s.battle) { const s = g.api.battleArmies(g.s)!, winner = next(3) === 0 ? 1 : 0, cut = (i: number) => s[i]!.units.map(u => { const left = Math.floor((u.men! * (i === winner ? 8 : 4)) / 10); return { left, fled: 0, killed: u.men! - left }; }); go({ kind: 'battle', winner, units: [cut(0), cut(1)] }); } };
      for (let turn = 0; turn < 5; turn++) {
        for (const { id: army } of g.s.armies.filter(a => a.faction === faction)) {
          const a = g.s.armies.find(x => x.id === army), foe = [...api.sight(g.s).keys()].map(x => g.s.armies.find(y => y.id === x)!).find(x => x.faction !== faction);
          const to = foe && next(2) ? foe.hex : ground[next(ground.length)]!;
          if (a && a.hex !== to && api.plan(g.s, army, to)) { go({ kind: 'march', army, to }); settle(); }
        }
        // The others go for each other, for him, or anywhere.
        g.s = { ...g.s, armies: g.s.armies.map(a => { if (a.faction === faction) return a; const to = next(2) ? g.s.armies[next(g.s.armies.length)]!.hex : ground[next(ground.length)]!; return to === a.hex ? a : { ...a, goal: to }; }) };
        go({ kind: 'endTurn' }); settle();
      }
    }
    expect(Object.keys(kinds).sort()).toEqual(expect.arrayContaining(['battle', 'marched', 'met', 'slipped', 'spotted', 'turn']));
    expect(pieces).toBeGreaterThan(0);
    console.log('events told over 20 turns', JSON.stringify(kinds), `${pieces} marches told in pieces`, `the longest end of turn ${Math.round(slow)} ms`);
  }, 120_000);
});

it('is cheap enough to ask on every redraw', () => {
  const api = createCampaign(realWorld()), s = api.newGame({ seed: 1, faction: 'basin' }), more: CampaignArmy[] = [], hexes = realWorld().movement.hexes;
  for (let i = 0; i < 36; i++) more.push({ ...s.armies[i % 4]!, id: 1000 + i, hex: hexes[i * 150]!.id });
  const forty = { ...s, armies: [...s.armies, ...more] }, t = performance.now();
  for (let i = 0; i < 1000; i++) api.sight(forty);
  const ms = (performance.now() - t) / 1000;
  console.log(`sight of ${forty.armies.length} armies, ${count(s.armies[0]!)} men each: ${ms.toFixed(3)} ms`);
  expect(ms).toBeLessThan(2);
});
