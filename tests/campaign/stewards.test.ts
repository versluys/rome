// The stewards of the other three factions: they defend, take back what they lost, and go home. What they do when they look for a war is in wars.test.ts.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { odds } from '../../src/campaign/aims';
import { apart, readLand } from '../../src/campaign/land';
import { STEWARD_EVEN, STEWARD_SALLY, STEWARD_WATCH } from '../../src/campaign/rules';
import type { Circumstance } from '../../src/campaign/settle';
import { postOf } from '../../src/campaign/stewards';
import { FACTIONS, type CampaignArmy, type CampaignState, type CampaignUnit } from '../../src/shared/campaign';
import { count, Game, mainOnly, put, realWorld, reload, row, small, warlike, type Small } from './world';

warlike('never'); // the wars they start are in wars.test.ts

const foot = (id: number, n: number): CampaignUnit[] => Array.from({ length: Math.ceil(n / 100) }, (_, i) => ({ id: id + i, t: 'warband', name: `Foot ${i}`, men: Math.min(100, n - i * 100) }));
/** Tallas at the left end; Morivik's seat at 30,0, Hood at 20,0 and Rogue at 40,0 with land round each. Aquilar is far away. */
const game = (o: Partial<Small> = {}, turn = 1): Game => {
  const land = (a: number, b: number) => row(b + 1).slice(a), api = createCampaign(small({
    hexes: row(70), seats: { valley: '69,0', basin: '0,0', cascadia: '30,0' }, rules: { allowance: 10 },
    more: [{ name: 'Home', faction: 'basin', hex: '5,0', hexes: land(1, 14) }, { name: 'Hood', faction: 'cascadia', hex: '20,0', hexes: land(15, 24) }, { name: 'Middle', faction: 'cascadia', hex: '28,0', hexes: [...land(25, 29), ...land(31, 34)] }, { name: 'Rogue', faction: 'cascadia', hex: '40,0', hexes: land(35, 45) }], ...o,
  })), s = { ...mainOnly(api.newGame({ seed: 9, faction: 'basin' })), turn };
  return new Game(api, { ...s, armies: s.armies.filter(a => a.faction !== 'valley'), nextId: 900 });
};
const size = (g: Game, f: 'basin' | 'cascadia', n: number): void => { const a = g.army(f); g.s = put(g.s, a.id, { units: foot(a.id * 100, n) }); };
const inside = (g: Game, place: string, n: number): void => { g.s = { ...g.s, garrisons: { ...g.s.garrisons, [place]: foot(700 + 10 * Object.keys(g.s.garrisons ?? {}).length, n) } }; };
const at = (g: Game, hex: string): Game => { g.s = put(g.s, g.army('basin').id, { hex }); return g; };
const end = (g: Game): Game => g.do({ kind: 'endTurn' });
const lost = (g: Game, ...regions: string[]): void => { g.s = { ...g.s, regions: { ...g.s.regions, ...Object.fromEntries(regions.map(r => [r, 'basin' as const])) } }; };

describe('a steward', () => {
  it('makes one army of all that stand in his capital, whichever of them has the general', () => {
    const general = (id: number): CampaignUnit => ({ id, t: 'hc_hearth', name: 'General', men: 40 });
    for (const n of [2, 3, 4]) for (let who = -1; who < n; who++) {
      const g = game(), { units: _, ...first } = g.army('cascadia'), all = Array.from({ length: n }, (_, i): CampaignArmy => ({ ...first, id: 800 + i, name: `Host ${i}`, units: [...(i === who ? [general(810 + i)] : []), ...foot(820 + i, 80)] }));
      g.s = { ...g.s, armies: [...g.s.armies.filter(a => a.faction !== 'cascadia'), ...all] };
      end(g);
      const left = g.s.armies.filter(a => a.faction === 'cascadia');
      expect(left.map(a => a.id), `${n} armies, the general in ${who}`).toEqual([800 + Math.max(who, 0)]);
      expect(left[0]!.name).toMatch(who < 0 ? /^Morivik army of Captain / : /^Morivik army of General /);
      expect(left[0]!.units.map(u => u.id).sort()).toEqual(all.flatMap(a => a.units.map(u => u.id)).sort());
      end(g); // and the campaign goes on
    }
  });

  it('leaves everybody alone who leaves his land alone, as long as he looks for no war', () => {
    const g = at(game(), '14,0'), s = g.s.armies;
    for (let i = 0; i < 8; i++) end(g);
    expect(g.s.armies.map(a => a.hex)).toEqual(s.map(a => a.hex));
    // Not even an empty capital next door tempts him.
    expect(g.s.regions['r-Home']).toBe('basin');
  });

  it('marches at an army in his land that he can beat, and not at one he cannot', () => {
    const run = (men: number): string => { const g = at(game(), '16,0'); size(g, 'cascadia', 400); size(g, 'basin', men); end(g); return g.s.battle ? 'fights' : g.army('cascadia').hex; };
    expect(run(300)).toBe('20,0'); // ten steps of the fourteen: next turn
    const g = at(game(), '22,0');
    size(g, 'basin', 300);
    end(g);
    expect(g.s.battle).toMatchObject({ attacker: g.army('cascadia').id, defender: g.army('basin').id });
  });

  it('goes for the player\'s men when the rule that settles battles says he is a little likelier to win than not: in the open, at a stand and at a gate', () => {
    /** The most of the player's men he still goes for. */
    const most = (how: Circumstance): number => { let n = 1; while (odds(foot(1, 400), foot(1, n + 1), how) >= STEWARD_EVEN) n++; return n; };
    const comes = (men: number, stand: boolean): boolean => { const g = at(game(), '22,0'); size(g, 'cascadia', 400); size(g, 'basin', men); if (stand) g.s = put(g.s, g.army('basin').id, { stand: true }); return !!end(g).s.battle; };
    const storms = (men: number): boolean => { const g = game(); size(g, 'cascadia', 400); lost(g, 'r-Hood'); inside(g, 'capital:r-Hood', men); return !!end(g).s.battle; };
    expect(most('stand')).toBeLessThan(most('open'));
    expect(most('gate')).toBeLessThan(most('stand'));
    for (const [how, goes] of [['open', (n: number) => comes(n, false)], ['stand', (n: number) => comes(n, true)], ['gate', storms]] as const) expect([goes(most(how)), goes(most(how) + 1)], `${how}, ${most(how)} men`).toEqual([true, false]);
  });

  it('acts once, when the player ends his turn: a battle in the player\'s own turn sets nobody marching', () => {
    const g = at(game(), '22,0'), twin: CampaignArmy = { ...g.army('cascadia'), id: 800, name: 'Morivik army of Captain Brennic', hex: '24,0', units: foot(810, 300) };
    g.s = { ...g.s, armies: [...g.s.armies, twin] };
    g.do({ kind: 'march', army: g.army('basin').id, to: '24,0' }).fight(-1, [0.9, 0.9]);
    expect(g.s.battle).toBeUndefined();
    expect(g.army('cascadia').hex).toBe('30,0');
  });

  it('keeps his army at its post while a stronger enemy is near it', () => {
    const g = game();
    lost(g, 'r-Rogue'); // something to take back on the other side
    size(g, 'cascadia', 300); size(g, 'basin', 500);
    at(g, `${30 - STEWARD_WATCH},0`);
    expect(end(g).army('cascadia').hex).toBe('30,0');
    at(g, `${30 - STEWARD_WATCH - 1},0`);
    expect(end(g).army('cascadia').hex).not.toBe('30,0');
    expect(g.army('cascadia').goal ?? g.army('cascadia').hex).toBe('40,0');
    // And comes back to it when one turns up.
    at(g, '20,0');
    end(g); end(g);
    expect(g.army('cascadia').hex).toBe('30,0');
  });

  it('takes back a capital he has lost, by battle when there is a garrison he can beat, and then goes home', () => {
    const g = game();
    lost(g, 'r-Hood', 'r-Rogue');
    inside(g, 'capital:r-Hood', 80);
    inside(g, 'capital:r-Rogue', 1000);
    end(g);
    expect(g.s.battle).toMatchObject({ defender: 0, place: 'capital:r-Hood' });
    g.fight(0, [0.9, 0.5]);
    expect(g.s.regions['r-Hood']).toBe('cascadia');
    expect(g.text).toContain('Morivik takes Hood, and the region with it.');
    expect(g.s.lost).toBe(1);
    end(g); end(g);
    expect(g.army('cascadia').hex).toBe('30,0'); // Rogue is too strong for him
    expect(g.s.regions['r-Rogue']).toBe('basin');
  });

  it('takes the nearer of two, and does not turn to and fro', () => {
    const g = game({ rules: { allowance: 3 } }), hexes: string[] = [];
    lost(g, 'r-Hood', 'r-Rogue'); // ten hexes either way
    for (let i = 0; i < 24; i++) { end(g); hexes.push(g.army('cascadia').hex); }
    const q = hexes.map(h => +h.split(',')[0]!), turns = q.filter((x, i) => i > 1 && (x - q[i - 1]!) * (q[i - 1]! - q[i - 2]!) < 0).length;
    expect(g.s.regions['r-Hood']).toBe('cascadia');
    expect(g.s.regions['r-Rogue']).toBe('cascadia');
    expect(turns).toBeLessThanOrEqual(2);
  });

  it('never goes for a place the player has always held, nor takes one on his way', () => {
    // Home stands empty beside the army it chases out of its land.
    const g = at(game(), '16,0');
    size(g, 'basin', 40);
    for (let i = 0; i < 10; i++) { end(g); if (g.s.battle) g.fight(0, [1, 0.5]); }
    expect(g.s.regions['r-Home']).toBe('basin');
    expect(g.s.regions['r-basin']).toBe('basin');
    expect(g.army('cascadia').hex).toBe('30,0');
  });

  it('waits outside the snow: nobody ends the autumn on a pass or walks onto one in winter', () => {
    const snow = [{ name: 'Donner', ft: 7088, lineFt: 6990, hexes: ['25,0', '26,0'] }];
    // Autumn begins with the army on the move toward Hood; 4 steps would end on the pass.
    const g = game({ snow, rules: { allowance: 4 } }, 2);
    lost(g, 'r-Hood');
    end(g);
    expect(g.army('cascadia')).toMatchObject({ hex: '27,0' });
    const men = count(g.army('cascadia'));
    end(g); // winter: the pass is shut, so he goes back
    expect(g.events.some(e => e.kind === 'snow')).toBe(false);
    expect(count(g.army('cascadia'))).toBe(men);
    expect(['27,0', '30,0', '29,0']).toContain(g.army('cascadia').hex);
    for (let i = 0; i < 4; i++) end(g);
    expect(g.s.regions['r-Hood']).toBe('cascadia');
    expect(count(g.army('cascadia'))).toBe(men);
  });

  it('calls a beaten army out of a capital again when nobody stronger is near, and leaves small bands and the garrison inside', () => {
    const out = (men: number, foe: [string, number]): Game => { const g = at(game(), foe[0]); size(g, 'basin', foe[1]); inside(g, 'capital:r-Rogue', men); return end(g); };
    const g = out(STEWARD_SALLY, ['0,0', 500]);
    expect(g.s.armies.at(-1)).toMatchObject({ faction: 'cascadia', name: 'Morivik army of Captain Brennic', hex: '40,0', left: 0 });
    expect(g.s.garrisons).toEqual({});
    expect(out(STEWARD_SALLY - 1, ['0,0', 500]).s.armies).toHaveLength(2);
    expect(out(STEWARD_SALLY, ['44,0', 5000]).s.garrisons).toHaveProperty(['capital:r-Rogue']);
    // No more than twenty units at a time. The others wait inside.
    const many = at(game(), '0,0'); size(many, 'basin', 500);
    many.s = { ...many.s, garrisons: { ...many.s.garrisons, 'capital:r-Rogue': Array.from({ length: 26 }, (_, i) => foot(4000 + i, 60)[0]!) }, nextId: 4100 };
    end(many);
    expect(many.s.armies.at(-1)!.units).toHaveLength(20);
    expect(many.s.garrisons!['capital:r-Rogue']).toHaveLength(6);
    // On the real map the starting garrison stays.
    const api = createCampaign(realWorld()), s = api.newGame({ seed: 1, faction: 'southland' }), hood = 'capital:hood', real = new Game(api, { ...s, garrisons: { ...s.garrisons, [hood]: [...s.garrisons![hood]!, ...foot(5000, 300)] }, nextId: 6000 });
    end(real);
    expect(real.s.garrisons![hood]).toEqual(s.garrisons![hood]);
    expect(count(real.s.armies.at(-1)!)).toBeGreaterThanOrEqual(300); // and their losses are made up while they are inside
    expect(real.events.map(e => e.kind).filter(k => k !== 'caravan' && k !== 'works')).toEqual(['turn']); // and nobody is told. His own caravan setting out is another matter (#257)
  });
});

describe('on the real map', () => {
  const world = realWorld(), api = createCampaign(world), land = readLand(world);

  it('the armies of a new campaign stand at their posts and stay there while nothing happens, for two years', () => {
    for (const faction of FACTIONS) {
      const g = new Game(api, api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) })), start = g.s.armies.map(a => a.hex);
      for (const a of g.s.armies) if (a.faction !== faction && !a.name.endsWith('scouting party')) expect(postOf(land, g.s, a)!.hex).toBe(a.hex);
      for (let i = 0; i < 8; i++) end(g);
      expect(g.s.armies.slice(0, start.length).map(a => a.hex)).toEqual(start);
      // Whoever was raised since stands at a post of his own.
      for (const a of g.s.armies.slice(start.length)) expect(postOf(land, g.s, a)!.hex).toBe(a.hex);
      expect(g.s.regions).toEqual(api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) }).regions);
    }
  });

  it('a war comes to rest: when the player stops, the stewards take back what they can and go home, and nobody walks for ever', () => {
    for (const faction of FACTIONS) {
      const g = new Game(api, api.newGame({ seed: 2, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) })), foe = FACTIONS.find(f => f !== faction && g.s.armies.some(a => a.faction === f))!, settle = () => { for (let n = 0; g.s.battle; n++) { expect(n).toBeLessThan(20); g.fight(n % 2 ? 1 : 0, n % 2 ? [0.4, 0.8] : [0.8, 0.4]); } };
      const known = new Map<number, string[]>();
      // Ten years: a capital that was sacked is built up before it trains again (#352), so an army comes out around turn 23 and walks to its post, and one with an elite (#359) around turn 30.
      for (let turn = 0; turn < 40; turn++) {
        if (turn < 8) for (const { id } of g.s.armies.filter(a => a.faction === faction)) {
          const near = [...api.places(g.s).values()].filter(p => p.kind === 'capital' && p.faction === foe && api.canTake(g.s, id, p.id) === true).map(p => ({ p, way: g.s.armies.some(a => a.id === id && a.hex !== p.hex) ? api.plan(g.s, id, p.hex) : null })).filter(x => x.way).sort((x, y) => x.way!.stops.length - y.way!.stops.length)[0];
          if (near) { g.do({ kind: 'march', army: id, to: near.p.hex }); settle(); }
        } else for (const a of g.s.armies) if (a.faction === faction && a.goal) g.do({ kind: 'halt', army: a.id });
        end(g); settle();
        for (const a of g.s.armies) if (a.faction !== faction) known.set(a.id, [...(known.get(a.id) ?? []), a.hex]);
      }
      // The last six turns, a winter among them, nobody moves any more.
      for (const a of g.s.armies) if (a.faction !== faction) expect(new Set(known.get(a.id)!.slice(-6)).size, `${faction}: ${a.name} ${known.get(a.id)!.slice(-8).join(' ')}`).toBe(1);
    }
  }, 60_000);

  it('a turn with every army on the move ends quickly, the same way every time, saved or not', () => {
    let worst = 0;
    for (const faction of FACTIONS) {
      // The player has taken five regions from each of the others, and has an army in each of their lands.
      const s0 = api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) }), taken = FACTIONS.filter(f => f !== faction).flatMap(f => world.regions.regions.filter(r => r.faction === f && !r.seat).slice(0, 5)), me = s0.armies.find(a => a.faction === faction)!;
      const mine = taken.filter((_, i) => i % 5 === 0).map((r, i): CampaignArmy => ({ ...me, id: 5000 + 10 * i, name: `Raiders ${i}`, hex: r.hexes.find(h => land.map.parts.has(h) && !land.placeAt.has(h) && s0.armies.every(a => apart(a.hex, h) > 2))!, units: foot(5001 + 10 * i, 250), left: 0 }));
      const garrisons = Object.fromEntries(Object.entries(s0.garrisons!).filter(([id]) => !taken.some(r => id === `capital:${r.id}`)));
      let s: CampaignState = { ...s0, turn: 2, regions: { ...s0.regions, ...Object.fromEntries(taken.map(r => [r.id, faction])) }, garrisons, armies: [...s0.armies, ...mine], nextId: 6000 }, moved = 0;
      for (let t = 0; t < 6; t++) {
        const before = s, one = performance.now(), r = api.apply(before, { kind: 'endTurn' });
        worst = Math.max(worst, performance.now() - one);
        const again = api.apply(reload(before), { kind: 'endTurn' });
        if (!r.ok || !again.ok) throw new Error('refused');
        expect(api.hash(again.state)).toBe(api.hash(r.state));
        const g = new Game(api, r.state);
        while (g.s.battle) { const w = performance.now(); g.fight(0, [0.9, 0.5]); worst = Math.max(worst, performance.now() - w); }
        moved += g.s.armies.filter(a => before.armies.some(b => b.id === a.id && b.hex !== a.hex)).length;
        s = g.s;
      }
      expect(moved).toBeGreaterThan(4);
    }
    console.log(`the longest end of turn with every steward's army on the move: ${Math.round(worst)} ms`);
    expect(worst).toBeLessThan(2000);
  }, 60_000);
});
