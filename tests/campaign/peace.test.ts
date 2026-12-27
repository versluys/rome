// War, peace, truces and envoys (#378): who may attack whom, whose land is closed, and what an offer is answered with.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { stanceOf } from '../../src/campaign/peace';
import { TREATY, WIN } from '../../src/campaign/rules';
import { FACTIONS, type CampaignEvent, type CampaignState, type Relation } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { land } from './tin';
import { fed, Game, mainOnly, put, realWorld, reload, row, small, warlike } from './world';

/** A lane: Tallas from 0 to 9, Aquilar's city at 12 with land from 10 to 14, Almadena at the far end. */
const api = createCampaign(small({ hexes: row(20), seats: { basin: '0,0', valley: '12,0', southland: '19,0' }, more: [{ name: 'march', faction: 'valley', hex: '14,0', hexes: ['10,0', '11,0', '13,0'] }] }));
const lane = (): Game => new Game(api, mainOnly(api.newGame({ seed: 5, faction: 'basin', peace: true })));
const me = (g: Game) => g.army('basin').id;
const rel = (s: CampaignState, a: FactionCode, b: FactionCode, r: Relation): CampaignState => ({ ...s, relations: { ...s.relations, [a < b ? `${a}|${b}` : `${b}|${a}`]: r } });
const told = (events: readonly CampaignEvent[]) => events.filter(e => e.kind === 'treaty').map(e => e.treaty);

describe('peace', () => {
  it('is how a new campaign begins, and one without it is at war as ever', () => {
    const g = lane(), old = api.newGame({ seed: 5, faction: 'basin' });
    for (const a of FACTIONS) for (const b of FACTIONS) if (a !== b) { expect(stanceOf(g.s, a, b)).toBe('peace'); expect(stanceOf(old, a, b)).toBe('war'); }
    expect(old).not.toHaveProperty('relations');
    expect(api.diplomacy!.relations(old)).toEqual([]);
    expect(new Game(api, old).no({ kind: 'declare', on: 'valley' })).toBe('You are at war with Aquilar.');
  });
  it('closes the land of the other to an army, and says so', () => {
    const g = lane();
    expect(g.no({ kind: 'march', army: me(g), to: '10,0' })).toBe('You are at peace with Aquilar. Your armies may not enter its land.');
    expect(g.no({ kind: 'march', army: me(g), to: '19,0' })).toBe('You are at peace with Almadena. Your armies may not enter its land.');
    g.s = put(g.s, me(g), { hex: '9,0' });
    expect([...g.api.reach(g.s, me(g)).keys()].some(h => +h.split(',')[0]! > 9)).toBe(false);
    expect(g.api.plan(g.s, me(g), '10,0')).toBeNull();
  });
  it('lets nobody attack an army or take a place', () => {
    const g = lane(), foe = g.army('valley').id;
    g.s = put(put(g.s, me(g), { hex: '4,0' }), foe, { hex: '6,0' });
    expect(g.api.canAttack(g.s, me(g), foe)).toBe('You are at peace with Aquilar. Declare war first.');
    expect(g.api.canTake(g.s, me(g), 'capital:r-valley')).toBe('You are at peace with Aquilar. Declare war first.');
    expect(g.api.reach(g.s, me(g)).has('6,0')).toBe(false);
    // It walks up to the friend in its way and stops. There is no battle.
    const way = g.api.apply(g.s, { kind: 'march', army: me(g), to: '6,0' });
    if (way.ok) { expect(way.state.battle).toBeUndefined(); expect(way.state.armies.find(a => a.id === me(g))!.hex).toBe('5,0'); }
  });
});

describe('war', () => {
  it('is declared for the next turn: until then the border stays shut, afterwards it is open', () => {
    const g = lane();
    g.s = put(g.s, me(g), { hex: '9,0' });
    g.do({ kind: 'declare', on: 'valley' });
    expect(told(g.events)).toEqual(['declared']);
    expect(stanceOf(g.s, 'basin', 'valley')).toBe('peace');
    expect(g.api.diplomacy!.relations(g.s).find(r => r.faction === 'valley')).toMatchObject({ stance: 'peace', war: true });
    expect(g.no({ kind: 'march', army: me(g), to: '10,0' })).toMatch(/^You are at peace with Aquilar/);
    expect(g.no({ kind: 'declare', on: 'valley' })).toBe('You are at war with Aquilar from next turn on.');
    g.do({ kind: 'endTurn' });
    expect(stanceOf(g.s, 'basin', 'valley')).toBe('war');
    expect(told(g.events)).toContain('begun');
    expect(stanceOf(g.s, 'basin', 'southland')).toBe('peace');
    if (!g.s.battle) expect(g.api.reach(g.s, me(g)).has('10,0')).toBe(true);
  });
  it('breaks a truce, and that is remembered', () => {
    const g = lane();
    g.s = rel(g.s, 'basin', 'valley', { stance: 'truce', since: 1, until: 6 });
    expect(g.api.diplomacy!.relations(g.s).find(r => r.faction === 'valley')).toMatchObject({ stance: 'truce', turns: 6, bound: true });
    g.do({ kind: 'declare', on: 'valley' });
    expect(told(g.events)).toEqual(['broken']);
    expect(g.s.broken).toEqual([{ by: 'basin', to: 'valley', turn: 1 }]);
    for (const f of ['valley', 'southland'] as const) expect(g.api.diplomacy!.relations(g.s).find(r => r.faction === f)!.mood.some(m => /^You broke your word to /.test(m.text) && m.leans < 0)).toBe(true);
    const later = { ...g.s, turn: 1 + TREATY.remembers };
    expect(g.api.diplomacy!.relations(later).find(r => r.faction === 'southland')!.mood.some(m => /broke your word/.test(m.text))).toBe(false);
  });
  it('a truce runs out into peace, and he is told', () => {
    const g = lane();
    g.s = rel(g.s, 'basin', 'valley', { stance: 'truce', since: 1, until: 2 });
    g.do({ kind: 'endTurn' });
    expect([stanceOf(g.s, 'basin', 'valley'), told(g.events)]).toEqual(['truce', []]);
    g.do({ kind: 'endTurn' });
    expect([stanceOf(g.s, 'basin', 'valley'), told(g.events)]).toEqual(['peace', ['over']]);
  });
});

describe('an army in land that has closed', () => {
  const inside = (): Game => { const g = lane(); g.s = put(g.s, me(g), { hex: '11,0' }); return g; };
  it('may only leave, and nobody declares war from there', () => {
    const g = inside();
    expect(g.no({ kind: 'declare', on: 'valley' })).toMatch(/still stands in the land of Aquilar\. It has to leave first\.$/);
    expect(g.no({ kind: 'march', army: me(g), to: '10,0' })).toMatch(/^You are at peace with Aquilar/);
    const free = [...g.api.reach(g.s, me(g)).keys()].filter(h => h !== '11,0');
    expect(free.length).toBeGreaterThan(0);
    for (const h of free) expect(+h.split(',')[0]!).toBeLessThan(10);
  });
  it('walks out by itself when it has no order', () => {
    const g = inside();
    for (let i = 0; i < 3 && +g.army('basin').hex.split(',')[0]! > 9; i++) g.do({ kind: 'endTurn' });
    expect(+g.army('basin').hex.split(',')[0]!).toBeLessThan(10);
    g.do({ kind: 'declare', on: 'valley' });
  });
  it('that belongs to a steward walks out too', () => {
    const g = lane(), foe = g.army('valley').id;
    g.s = put(g.s, foe, { hex: '8,0' });
    for (let i = 0; i < 3 && +g.army('valley').hex.split(',')[0]! < 10; i++) g.do({ kind: 'endTurn' });
    expect(+g.army('valley').hex.split(',')[0]!).toBeGreaterThan(9);
  });
});

describe('an envoy', () => {
  const real = createCampaign(realWorld()), fresh = (faction: FactionCode = 'basin'): Game => new Game(real, real.newGame({ seed: 7, faction, peace: true, ...(faction === 'valley' && { heir: 'livara' as const }) }));
  const nearest = (g: Game, f: FactionCode) => { const r = g.api.diplomacy!.route(g.s, f)!; return [r.to, r.turns, r.from] as const; };
  /** An envoy who stands in a city of that faction, ready to speak. */
  const there = (g: Game, f: FactionCode): number => { const [id] = nearest(g, f), hex = land.placeById.get(id)!.hex; g.s = { ...g.s, nextId: g.s.nextId + 1, envoys: [{ id: g.s.nextId, faction: g.s.player, name: 'envoy', hex, goal: id, to: f, way: [] }] }; return g.s.envoys![0]!.id; };
  it('takes as many turns as he was told, then can speak', () => {
    warlike('never');
    const g = fresh(), [to, turns, from] = nearest(g, 'cascadia');
    g.do({ kind: 'envoy', from, to });
    const id = g.s.envoys![0]!.id;
    expect(g.api.diplomacy!.envoys(g.s).get(id)).toMatchObject({ mine: true, to: 'cascadia', turns });
    expect(g.no({ kind: 'envoy', from, to })).toBe('You have sent an envoy to Morivik already.');
    expect(g.no({ kind: 'offer', envoy: id, terms: [{ t: 'truce', turns: 8 }] })).toMatch(/still on the way\.$/);
    for (let i = 0; i < turns; i++) g.do({ kind: 'endTurn' });
    expect(g.api.diplomacy!.envoys(g.s).get(id)).toMatchObject({ turns: 0, hex: land.placeById.get(to)!.hex });
    expect(g.api.diplomacy!.canOffer(g.s, id, [{ t: 'truce', turns: 8 }])).toBe(true);
    warlike('middle');
  });
  it('ends a war with a truce when they are tired and weaker, and goes home', () => {
    const g = fresh();
    g.s = rel({ ...g.s, turn: 12, armies: g.s.armies.filter(a => a.faction !== 'cascadia') }, 'basin', 'cascadia', { stance: 'war', since: 2 });
    const id = there(g, 'cascadia');
    g.do({ kind: 'offer', envoy: id, terms: [{ t: 'truce', turns: 8 }] });
    expect(told(g.events)).toEqual(['yes']);
    expect(stanceOf(g.s, 'basin', 'cascadia')).toBe('truce');
    expect(g.api.diplomacy!.relations(g.s).find(r => r.faction === 'cascadia')!.turns).toBe(8);
    expect(g.s.envoys![0]!.home).toBe(true);
    expect(g.no({ kind: 'offer', envoy: id, terms: [{ t: 'truce', turns: 8 }] })).toMatch(/on the way home/);
  });
  it('is refused with a reason: a war just begun, a broken word, or a player close to winning', () => {
    const ask = (change: (s: CampaignState) => CampaignState): string => { const g = fresh(); g.s = change(rel({ ...g.s, turn: 12 }, 'basin', 'cascadia', { stance: 'war', since: 11 })); const id = there(g, 'cascadia'); g.do({ kind: 'offer', envoy: id, terms: [{ t: 'truce', turns: 8 }] }); expect(told(g.events)).toEqual(['no']); return g.events.at(-1)!.text; };
    expect(ask(s => s)).toMatch(/^Morivik refuses the truce\. /);
    expect(ask(s => ({ ...s, broken: [{ by: 'basin', to: 'valley', turn: 8 }] }))).toMatch(/^Morivik refuses the truce\. You broke your word to Aquilar\. They would agree to this: A truce of 8 turns and you pay [\d,]+ coin\.$/);
    const near = (s: CampaignState): CampaignState => { let n = Object.values(s.regions).filter(f => f === 'basin').length; return { ...s, regions: Object.fromEntries(Object.entries(s.regions).map(([r, f]) => [r, f === 'southland' && n < WIN.regions - TREATY.near ? (n++, 'basin' as const) : f])) }; };
    expect(ask(near)).toBe('Morivik refuses the truce. You are close to winning.');
  });
  it('gets one truce at peace for the asking, but not one with everybody', () => {
    const g = fresh('cascadia'), ask = (f: FactionCode): string | undefined => { g.do({ kind: 'offer', envoy: there(g, f), terms: [{ t: 'truce', turns: 8 }] }); return told(g.events)[0]; };
    expect([ask('valley'), ask('basin')]).toEqual(['yes', 'no']);
    expect(g.events.at(-1)!.text).toMatch(/^Tallas refuses the truce\. Your truce with Aquilar leaves your armies free for them\. They would agree to this: A truce of 8 turns and you pay [\d,]+ coin\.$/);
  });
  it('offers a truce of a fair length, and no metal trade yet', () => {
    const g = fresh(), id = there(g, 'cascadia');
    expect(g.no({ kind: 'offer', envoy: id, terms: [{ t: 'truce', turns: 2 }] })).toBe('A truce is for 4 to 20 turns.');
    expect(g.no({ kind: 'offer', envoy: id, terms: [{ t: 'metal', by: 'basin', open: true }] })).toBe('The metal trade is not part of a treaty yet.');
    expect(g.no({ kind: 'offer', envoy: id, terms: [] })).toBe('There is nothing in this offer.');
  });
  it('turns back when the city he goes to has another holder', () => {
    const g = fresh(), [to, , from] = nearest(g, 'cascadia');
    g.do({ kind: 'envoy', from, to });
    g.s = { ...g.s, regions: { ...g.s.regions, [land.placeById.get(to)!.region]: 'valley' } };
    g.do({ kind: 'endTurn' });
    expect(told(g.events)).toContain('envoy');
    expect(g.s.envoys?.[0]?.home ?? true).toBe(true);
  });
});

describe('the others', () => {
  const real = createCampaign(realWorld());
  it('declare war a turn before they attack, never in a truce, and Tallas and Almadena never', () => {
    let wars = 0;
    for (const [seed, faction] of [[1, 'cascadia'], [2, 'valley'], [3, 'southland'], [4, 'basin']] as const) {
      const g = new Game(real, real.newGame({ seed, faction, peace: true, ...(faction === 'valley' && { heir: 'livara' as const }) })), due = new Set<string>();
      for (let i = 0; i < 24 && !g.s.battle; i++) {
        const was = g.s;
        g.s = fed(g.s);
        g.do({ kind: 'endTurn' });
        for (const a of FACTIONS) for (const b of FACTIONS) {
          if (a >= b || stanceOf(g.s, a, b) !== 'war' || stanceOf(was, a, b) === 'war') continue;
          expect(due.has(`${a}|${b}`)).toBe(true);
          expect([a, b].includes('basin') && [a, b].includes('southland') && a !== faction && b !== faction).toBe(false);
          wars++;
        }
        due.clear();
        for (const e of g.events) if (e.treaty === 'declared') { due.add([e.faction!, e.on!].sort().join('|')); expect(stanceOf(was, e.faction!, e.on!)).toBe('peace'); }
        // Nobody holds what belonged to somebody it has never been at war with.
        for (const p of land.places) if (p.kind === 'capital' && g.s.regions[p.region] !== was.regions[p.region]) expect(stanceOf(g.s, g.s.regions[p.region]!, was.regions[p.region]!) !== 'peace' || g.s.out !== undefined, p.name).toBe(true);
      }
      expect(reload(g.s)).toEqual(g.s);
    }
    expect(wars).toBeGreaterThan(2);
  });
  it('the same seed gives the same campaign', () => {
    const play = () => { const g = new Game(real, real.newGame({ seed: 9, faction: 'cascadia', peace: true })); for (let i = 0; i < 10 && !g.s.battle; i++) g.do({ kind: 'endTurn' }); return real.hash(g.s); };
    expect(play()).toBe(play());
  });
});
