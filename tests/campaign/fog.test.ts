// The fog of war: what the player sees, and that nothing he is told gives away the rest.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { apart } from '../../src/campaign/land';
import { HALT_NEAR, SIGHT_ARMY, SIGHT_FULL, SIGHT_LAND, SIZES } from '../../src/campaign/rules';
import { FACTIONS, type CampaignArmy, type CampaignOrder, type CampaignState } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { armyOf, count, Game, put, realWorld, reload, row, small, type Small } from './world';

/** Talassa plays. The first capital's faction owns all the land except the other capitals' own hexes. */
const game = (o: Small, turn = 2): Game => { const api = createCampaign(small(o)); return new Game(api, { ...api.newGame({ seed: 9, faction: 'basin' }), turn }); };
/** A long lane. Aquilar owns it. Talassa starts at one end and Morivik stands somewhere along it. */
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

  it('on the real map nobody sees another faction\'s army on the first turn', () => {
    const api = createCampaign(realWorld());
    for (const faction of FACTIONS) {
      const s = api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
      expect([...api.sight(s).keys()]).toEqual([armyOf(s, faction).id]);
    }
  });
});

describe('a march through the fog', () => {
  it('is offered into a hidden army\'s hex like any other, and halts when that army comes into sight', () => {
    const g = lane(20, { rules: { allowance: 40 } }), id = g.army('basin').id, foe = g.army('cascadia').id;
    expect(g.api.plan(g.s, id, '30,0')!.hexes).toHaveLength(31);
    expect(g.api.reach(g.s, id).has('25,0')).toBe(true);
    g.do({ kind: 'march', army: id, to: '20,0' });
    expect(g.army('basin')).toMatchObject({ hex: `${20 - SIGHT_ARMY},0`, left: 3200 });
    expect(g.army('basin')).not.toHaveProperty('goal');
    expect(g.s.battle).toBeUndefined();
    expect(g.events).toEqual([
      { kind: 'marched', hex: '8,0', army: id, path: row(9), text: 'The Talassa army halts in the Seat valley region. Another army is near its way.' },
      { kind: 'spotted', hex: '20,0', army: foe, text: 'The Morivik army comes into sight at Seat cascadia: several hundred men.' },
    ]);
    // Now he knows, and the same order is an attack, in the same turn.
    expect(g.api.plan(g.s, id, '30,0')!.hexes.at(-1)).toBe('20,0');
    g.do({ kind: 'march', army: id, to: '20,0' });
    expect(g.events.map(e => e.kind)).toEqual(['marched', 'met']);
    expect(g.s.battle).toMatchObject({ attacker: id, defender: foe });
  });

  it('goes on past an army that comes into sight away from its way, and says so once', () => {
    const aside = HALT_NEAR + 1, g = game({ hexes: [...row(60), `15,${aside}`], seats: { valley: '59,0', basin: '0,0', cascadia: `15,${aside}` }, rules: { allowance: 40 } }), id = g.army('basin').id;
    g.do({ kind: 'march', army: id, to: '35,0' });
    expect(g.army('basin').hex).toBe('35,0');
    expect(g.events.map(e => e.kind)).toEqual(['marched', 'spotted']);
    expect(g.api.sight(g.s).size).toBe(1); // seen on the way and lost again
  });

  it('drops a far goal when it halts, even in the last step of the turn', () => {
    const g = lane(16), id = g.army('basin').id;
    g.do({ kind: 'march', army: id, to: '30,0' });
    expect(g.army('basin')).toMatchObject({ hex: '4,0', left: 0 });
    expect(g.army('basin')).not.toHaveProperty('goal');
  });

  it('a far goal halts before it starts when an army came near its way while the turn ended', () => {
    // Aquilar marches first and comes into sight. Talassa's army was to walk on after it.
    const g = game({ hexes: row(60), seats: { cascadia: '59,0', basin: '0,0', valley: '17,0' } }), id = g.army('basin').id, foe = g.army('valley').id;
    g.do({ kind: 'march', army: id, to: '4,0' });
    g.s = put(put(g.s, id, { goal: '30,0' }), foe, { goal: '10,0' });
    expect(g.api.sight(g.s).has(foe)).toBe(false);
    g.do({ kind: 'endTurn' });
    expect(g.army('basin')).toMatchObject({ hex: '4,0', left: 400 });
    expect(g.army('basin')).not.toHaveProperty('goal');
    expect(g.events.slice(1)).toEqual([
      { kind: 'spotted', hex: '16,0', army: foe, text: 'The Aquilar army comes into sight in the Seat cascadia region: several hundred men.' },
      { kind: 'marched', hex: '13,0', army: foe, path: ['16,0', '15,0', '14,0', '13,0'], text: 'The Aquilar army is on the march in the Seat cascadia region.' },
      { kind: 'marched', hex: '4,0', army: id, text: 'The Talassa army halts in the Seat cascadia region. Another army is near its way.' },
    ]);
    // An army he knows of does not halt him: he goes round it, or at it.
    g.do({ kind: 'march', army: id, to: '30,0' });
    expect(g.army('basin').hex).toBe('8,0');
  });
});

describe('the marches of others', () => {
  /** Morivik marches from one hex toward another while Talassa stands at 20,0, away from its land. */
  const pass = (from: number, to: number): Game => {
    const g = lane(1, { rules: { allowance: 30 } });
    g.s = put(put(g.s, g.army('basin').id, { hex: '20,0' }), g.army('cascadia').id, { hex: `${from},4`, goal: `${to},4` });
    return g;
  };
  const world = { hexes: [...row(60), ...row(60, 4)] };
  const wide = (from: number, to: number): Game => { const g = pass(from, to); return new Game(createCampaign(small({ ...world, seats: { valley: '59,0', basin: '0,0', cascadia: '1,0' }, rules: { allowance: 30 } })), g.s).do({ kind: 'endTurn' }); };

  it('are cut to the part he saw, and do not say where they are going', () => {
    const across = wide(1, 31), seen = (q: number) => apart(`${q},4`, '20,0') <= SIGHT_ARMY, qs = Array.from({ length: 31 }, (_, i) => i + 1).filter(seen);
    expect(across.army('cascadia').hex).toBe('31,4');
    expect(across.events.map(e => e.kind)).toEqual(['turn', 'spotted', 'marched']);
    expect(across.events[2]).toMatchObject({ path: qs.map(q => `${q},4`), text: 'The Morivik army marches out of sight in the Seat valley region.' });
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
    expect(at(20)).toBe('Winter catches the Morivik army on Donner Pass. It loses men and can still march out.');
    expect(at(28)).toMatch(/It loses \d+ men/);
  });
  it('an army in sight that flees from one out of sight is only seen marching off', () => {
    // Morivik stands at the edge of what Talassa sees, and Aquilar comes at it from beyond.
    const g = game({ hexes: row(80), seats: { valley: '79,0', basin: '0,0', cascadia: '1,0' }, rules: { allowance: 10 } }), foe = g.army('cascadia');
    g.s = put(put(put(g.s, g.army('basin').id, { hex: '30,0' }), foe.id, { hex: '42,0', units: [{ ...foe.units[1]!, men: 35 }] }), g.army('valley').id, { hex: '50,0', goal: '42,0' });
    const seen = g.api.sight(g.s).has(foe.id);
    g.do({ kind: 'endTurn' });
    expect(seen).toBe(true);
    expect(g.army('valley').hex).toBe('42,0');
    expect(apart(g.army('cascadia').hex, '42,0')).toBeGreaterThanOrEqual(8);
    expect(g.events.some(e => e.kind === 'slipped')).toBe(false);
    expect(g.events.find(e => e.army === foe.id)).toMatchObject({ kind: 'marched' });
  });
  it('two other factions do not fight each other yet, so no battle the player cannot see ever stops him', () => {
    const g = game({ hexes: row(60), seats: { valley: '59,0', basin: '0,0', cascadia: '40,0' }, rules: { allowance: 30 } });
    g.s = put(g.s, g.army('valley').id, { goal: '40,0' });
    g.do({ kind: 'endTurn' });
    expect(g.s.battle).toBeUndefined();
    expect(g.army('valley').hex).toBe('41,0');
    expect(g.events.map(e => e.kind)).toEqual(['turn']);
  });
});

describe('nothing gives a hidden army away', () => {
  const world = realWorld(), api = createCampaign(world), ground = world.movement.hexes.filter(h => h.parts).map(h => h.id), land = (f: string) => world.regions.regions.filter(r => r.faction === f).flatMap(r => r.hexes), owned = new Map(FACTIONS.map(f => [f, land(f)]));
  const asked = new Map<string, boolean>(), byLand = (f: FactionCode, hex: string): boolean => { const k = `${f} ${hex}`; if (!asked.has(k)) asked.set(k, owned.get(f)!.some(h => apart(h, hex) <= SIGHT_LAND)); return asked.get(k)!; };
  /** Another way to the same answer: every hex of the player's land and every army of his, one by one. */
  const visible = (s: CampaignState, hex: string, walked: readonly string[] = []): boolean => s.armies.some(a => a.faction === s.player && apart(a.hex, hex) <= SIGHT_ARMY) || walked.some(h => apart(h, hex) <= SIGHT_ARMY) || byLand(s.player, hex);

  it('two states that differ only in what he cannot see give the same answers, until they meet', () => {
    for (const faction of FACTIONS) {
      const with_ = api.newGame({ seed: 3, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) }), mine = armyOf(with_, faction);
      // Hidden armies on the move and on a pass in autumn, a second one of his own, and one hidden army right in the way of a march.
      const hidden = ground.filter(h => !visible(with_, h)), pass = world.movement.snow!.flatMap(p => p.hexes).find(h => hidden.includes(h))!, near = [...api.reach(with_, mine.id).keys()].filter(h => hidden.includes(h));
      let id = 1000;
      const more = [pass, near[0] ?? hidden[7]!, hidden[50]!].map((hex, i): CampaignArmy => { const f = FACTIONS.filter(x => x !== faction)[i]!; return { ...armyOf(with_, f), id: id++, name: `Hidden ${i}`, hex, units: armyOf(with_, f).units.map(u => ({ ...u, id: id++ })) }; });
      // One of them marches while the turn ends, a few hexes, all of them out of sight.
      const mover = armyOf(with_, FACTIONS.find(f => f !== faction)!), goal = hidden.find(h => apart(h, mover.hex) === 3)!;
      const far = put({ ...with_, turn: 3, armies: [...with_.armies, ...more], nextId: 5000 }, mover.id, { goal });
      const without: CampaignState = { ...far, armies: far.armies.filter(a => a.faction === faction) }, ids = far.armies.map(a => a.id);

      expect([...api.sight(far)]).toEqual([...api.sight(without)]);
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
        if (a.ok && b.ok && !a.events.some(e => e.kind === 'spotted')) { expect(a.events).toEqual(b.events); expect(armyOf(a.state, faction)).toEqual(armyOf(b.state, faction)); }
        if (a.ok) expect(a.state.battle).toBeUndefined();
      }
      const a = api.apply(far, { kind: 'endTurn' }), b = api.apply(without, { kind: 'endTurn' });
      if (!a.ok || !b.ok) throw new Error('the turn did not end');
      expect(a.state.armies.find(x => x.id === mover.id)!.hex).toBe(goal);
      expect(a.state.armies.find(x => x.name === 'Hidden 0')!.units[1]!.men).toBeLessThan(more[0]!.units[1]!.men); // the snow did take men
      expect(a.events).toEqual(b.events);
    }
  }, 60_000);

  it('over whole campaigns with armies going everywhere, every event is about something he saw', () => {
    let seed = 1, slow = 0;
    const next = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    const kinds: Record<string, number> = {};
    for (const faction of FACTIONS) {
      const start = api.newGame({ seed: 3, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
      // Eleven more armies spread over the map, some of them too small to fight.
      let id = 100;
      const armies = [...start.armies];
      for (let i = 0; i < 11; i++) {
        const f = FACTIONS[i % 4]!, hex = ground[next(ground.length)]!, units = armyOf(start, f).units.slice(0, i % 3 ? undefined : 2);
        if (!armies.some(a => a.hex === hex)) armies.push({ ...armyOf(start, f), id: id++, name: `${'ABCDEFGHIJK'[i]!} army`, hex, units: units.map(u => ({ ...u, id: id++ })) });
      }
      const g = new Game(api, { ...start, armies, nextId: 5000 });
      const go = (o: CampaignOrder) => {
        const before = g.s, seenBefore = api.sight(before);
        const again = api.apply(reload(before), o);
        const t = performance.now(); g.do(o); if (o.kind === 'endTurn') slow = Math.max(slow, performance.now() - t);
        expect(again.ok && again.state).toEqual(g.s); // a loaded save plays on the same
        const after = api.sight(g.s), walked = g.events.flatMap(e => (before.armies.find(x => x.id === e.army)?.faction === faction ? e.path ?? [] : []));
        for (const e of g.events) {
          kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
          for (const x of before.armies) if (x.faction !== faction && e.text.includes(x.name) && !seenBefore.has(x.id) && !after.has(x.id) && e.army !== x.id) throw new Error(`${faction} was told of the ${x.name}: ${e.text}`);
          const a = before.armies.find(x => x.id === e.army);
          if (!a || a.faction === faction || e.kind === 'battle' || e.kind === 'met') continue;
          if (seenBefore.get(a.id)?.detail !== 'full' && after.get(a.id)?.detail !== 'full') expect(e.text).not.toMatch(/\d/);
          for (const h of e.path ?? [e.hex!]) if (!visible(before, h, walked) && !visible(g.s, h)) throw new Error(`${faction} was told of ${h}: ${e.text}`);
          if (a.goal && world.settlements.towns.some(t => t.hex === a.goal && e.text.includes(t.name) && e.hex !== a.goal)) throw new Error(`where it is going: ${e.text}`);
        }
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
    console.log('events told over 20 turns', JSON.stringify(kinds), `the longest end of turn ${Math.round(slow)} ms`);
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
