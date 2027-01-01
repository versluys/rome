// The course of play without a screen: when it saves, what it lets through, and how a battle comes back.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../campaign';
import type { CampaignEvent, CampaignFleet, CampaignHost, CampaignState } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import type { SeaBattleResult } from '../../shared/naval';
import { armyOf, fed, mainOnly, put, row, small } from '../../../tests/campaign/world';
import { resultOf, type BattleResult } from './outcome';
import { Turns, type Choice, type Table } from './turns';

const api = createCampaign(small({ hexes: row(14), seats: { basin: '0,0', valley: '3,0', southland: '9,0' } }));
const tick = () => new Promise(r => setTimeout(r));

/** A table and screens that write down what happens. */
function open(start: CampaignState, engine = api) {
  const log: string[] = [], saved: [string, CampaignState][] = [], changes: CampaignState[] = [];
  let press: ((c: Choice) => void) | null = null, end: ((r: BattleResult | null) => void) | null = null, beach: { end(r: SeaBattleResult | null): void; fail(e: Error): void } | null = null, hold: (() => void) | null = null, slow = false;
  const table: Table = {
    show: async (e: readonly CampaignEvent[]) => { log.push(`show ${e.map(x => x.kind).join()}`); },
    refuse: r => { log.push(`no: ${r}`); },
    meet: () => { log.push('meet'); return new Promise(done => { press = done; }); },
    fight: () => { log.push('fight'); return new Promise(done => { end = done; }); },
    fightAtSea: () => { log.push('fight at sea'); return new Promise((end, fail) => { beach = { end, fail }; }); },
    ready: () => { log.push('ready'); },
  };
  const host: CampaignHost = {
    save: async (s, kind) => { log.push(`save ${kind}`); saved.push([kind, s]); if (slow) await new Promise<void>(done => { hold = done; }); },
    menu: () => undefined, city: () => undefined, changed: s => { log.push('changed'); changes.push(s); }, ended: how => { log.push(`ended ${how}`); },
  };
  const turns = new Turns(engine, host, table, start);
  return { turns, log, saved, changes, press: async (c: Choice = 'fight') => { press!(c); await tick(); }, end: async (r: BattleResult | null) => { end!(r); await tick(); }, endAtSea: async (r: SeaBattleResult | null) => { beach!.end(r); await tick(); }, failAtSea: async () => { beach!.fail(new Error('no water')); await tick(); }, slow: () => { slow = true; }, release: async () => { hold!(); await tick(); } };
}
const fresh = () => api.newGame({ seed: 5, faction: 'basin' });
const me = (s: CampaignState) => s.armies.find(a => a.faction === s.player)!;
/** Everybody lives and half of the losers ran. */
const result = (s: CampaignState, winner: 0 | 1): BattleResult => {
  const [a, b] = api.battleArmies(s)!;
  return resultOf([...a.units.map(u => ({ side: 0 as const, n: u.men!, killed: 0, fled: 0 })), ...b.units.map(u => ({ side: 1 as const, n: u.men!, killed: 0, fled: 0 }))], winner);
};

describe('the course of a campaign', () => {
  it('tells the screens of an order, and saves after a turn, not after a march', async () => {
    const t = open(fresh());
    await t.turns.give({ kind: 'march', army: me(t.turns.state).id, to: '1,0' });
    expect(t.log).toEqual(['changed', 'show marched', 'ready']);
    await t.turns.give({ kind: 'endTurn' });
    expect(t.log.slice(3)).toEqual(['changed', 'save auto', 'show turn', 'ready']);
    // The very object that was saved, so the screens know nothing is unsaved.
    expect(t.saved.at(-1)![1]).toBe(t.turns.state);
    expect(t.changes.at(-1)).toBe(t.turns.state);
  });

  it('keeps a refused order in the news, from the map and from a panel', async () => {
    const t = open(fresh()), a = me(t.turns.state);
    await t.turns.give({ kind: 'march', army: a.id, to: a.hex });
    const why = t.log.find(x => x.startsWith('no: '))!.slice(4);
    expect(t.turns.state.log!.at(-1)).toMatchObject({ text: why, refused: true });
    const no = t.turns.keep({ kind: 'disband', units: [99999] });
    expect(t.turns.state.log!.at(-1)).toMatchObject({ text: no, refused: true });
    expect(t.changes.at(-1)).toBe(t.turns.state); // so it is saved
  });

  it('waits for the save before the next order', async () => {
    const t = open(fresh());
    t.slow();
    const turn = t.turns.give({ kind: 'endTurn' });
    await tick();
    await t.turns.give({ kind: 'endTurn' });
    expect(t.turns.state.turn).toBe(2);
    expect(t.turns.waiting).toBe(true);
    await t.release(); await turn;
    expect(t.turns.waiting).toBe(false);
  });

  it('shows a refusal in the engine\'s words, and changes nothing but the news', async () => {
    const t = open(fresh()), before = t.turns.state;
    await t.turns.give({ kind: 'march', army: t.turns.state.armies.find(a => a.faction === 'valley')!.id, to: '4,0' });
    expect(t.log).toEqual(['changed', 'no: The Aquilar army of General Aurelio is not yours to command. You lead Tallas.']);
    expect({ ...t.turns.state, log: before.log }).toEqual({ ...before, log: before.log });
  });

  it('goes into a battle after a battle save and comes back with the losses', async () => {
    const t = open(fresh());
    void t.turns.give({ kind: 'march', army: me(t.turns.state).id, to: '3,0' });
    await tick();
    expect(t.log).toEqual(['changed', 'show marched,met', 'meet']);
    expect(t.turns.fighting).toBe(false); // he may still save under a name
    await t.turns.give({ kind: 'endTurn' });
    expect(t.log.at(-1)).toBe('no: Two armies have met. Settle that battle first.');
    await t.press();
    expect(t.log.slice(-2)).toEqual(['save battle', 'fight']);
    const at = t.turns.state;
    expect(t.saved.at(-1)![1]).toBe(at);
    expect(t.turns.fighting).toBe(true);
    await t.turns.give({ kind: 'endTurn' });
    expect(t.turns.state).toBe(at);
    await t.end(result(at, 0));
    expect(t.turns.fighting).toBe(false);
    expect(t.log.slice(-4)).toEqual(['changed', 'save auto', 'show battle,slipped,marched,taken', 'ready']);
    expect(t.turns.state.won).toBe(1);
    expect(t.turns.state.battle).toBeUndefined();
    expect(t.saved.map(s => s[0])).toEqual(['battle', 'auto']);
  });

  it('settles a hopeless battle without opening it, and saves just before it and after it', async () => {
    const few = (n: number) => { const s = fresh(), foe = s.armies.find(a => a.faction === 'valley')!; return { ...s, armies: s.armies.filter(a => a.id !== foe.id), garrisons: { 'capital:r-valley': foe.units.slice(3, 4).map(u => ({ ...u, men: n })) } } as CampaignState; };
    const t = open(few(60));
    void t.turns.give({ kind: 'march', army: me(t.turns.state).id, to: '3,0' });
    await tick();
    const at = t.turns.state, offer = api.settling!(at)!;
    await t.press('settle');
    expect(t.log.slice(2)).toEqual(['meet', 'save battle', 'changed', 'save auto', 'show battle,battle,marched,taken,end', 'ready']);
    expect(t.log).not.toContain('fight');
    // The save from just before it still stands at the battle, with the choice open.
    expect(t.saved.map(s => s[0])).toEqual(['battle', 'auto']);
    expect(t.saved[0]![1]).toBe(at);
    expect(api.settling!(t.saved[0]![1])).not.toBeNull();
    expect(t.turns.waiting).toBe(false);
    const after = api.apply(at, offer.order);
    expect(after.ok && api.hash(after.state)).toBe(api.hash(t.turns.state));
    expect([t.turns.state.won, t.turns.state.battle]).toEqual([1, undefined]);
  });

  it('leaves a battle before it begins, without opening it, and saves before and after (#439)', async () => {
    const t = open(fresh());
    void t.turns.give({ kind: 'march', army: me(t.turns.state).id, to: '3,0' });
    await tick();
    const at = t.turns.state; expect(at.battle).toBeDefined();
    await t.press('withdraw');
    expect(t.log).not.toContain('fight'); expect(t.saved.map(s => s[0])).toEqual(['battle', 'auto']); expect(t.saved[0]![1]).toBe(at);
    expect(t.turns.waiting).toBe(false); expect([t.turns.state.battle, t.turns.state.won, t.turns.state.lost]).toEqual([undefined, 0, 0]);
  });

  it('tells the screens that the campaign is won or lost once, and only when the map has shown it (#344)', async () => {
    const whole = (f: 'basin' | 'southland'): CampaignState => { const s = fresh(); return { ...s, regions: Object.fromEntries(Object.keys(s.regions).map(r => [r, f])) }; };
    const lost = open({ ...whole('southland'), armies: fresh().armies.filter(a => a.faction !== 'basin') });
    await lost.turns.give({ kind: 'endTurn' });
    expect(lost.log.slice(-2)).toEqual(['ready', 'ended lost']);
    expect(lost.log.findIndex(x => x.startsWith('show'))).toBeLessThan(lost.log.indexOf('ended lost'));
    await lost.turns.give({ kind: 'endTurn' });
    expect(lost.log.at(-1)).toBe('no: This campaign is lost. Load an earlier save, or begin a new one.');
    // An order from a panel, which nobody walks for.
    const panel = open({ ...whole('southland'), armies: fresh().armies.filter(a => a.faction !== 'basin') });
    expect(panel.turns.keep({ kind: 'tax', level: 'low' })).toBe(true);
    expect(panel.log).toEqual(['changed', 'show end']);
    await tick();
    expect(panel.log).toEqual(['changed', 'show end', 'ended lost']);
  });

  it('opens at the battle of a save, and offers it again when it could not be fought', async () => {
    const first = open(fresh());
    void first.turns.give({ kind: 'march', army: me(first.turns.state).id, to: '3,0' });
    await tick();
    const t = open(JSON.parse(JSON.stringify(first.turns.state)) as CampaignState);
    void t.turns.start();
    await tick();
    expect(t.log).toEqual(['meet']);
    await t.press();
    await t.end({ winner: 0, units: [[], []] }); // not the men who fought
    expect(t.log.slice(-2)).toEqual(['no: The result does not match the men who fought. The battle still has to be settled.', 'meet']);
    expect(t.turns.state.battle).toBeDefined();
  });

  it('leaves everything as it is when the campaign closes during a battle', async () => {
    const t = open(put(fresh(), me(fresh()).id, { hex: '2,0' }));
    void t.turns.give({ kind: 'march', army: me(t.turns.state).id, to: '3,0' });
    await tick();
    await t.press();
    const at = t.turns.state, n = t.log.length;
    t.turns.close();
    await t.end(null);
    expect(t.turns.state).toBe(at);
    expect(t.log.length).toBe(n);
    await t.turns.give({ kind: 'endTurn' });
    expect(t.turns.state).toBe(at);
  });
});

describe('battles at sea (#379)', () => {
  /** A coast with two rows of sea before it: Morivik's harbor at one end and Aquilar's at the other. */
  const water = (n: number, r: number, kind: 'coastal' | 'open') => Object.fromEntries(row(n, r).map(h => [h, kind])), sea = createCampaign(small({
    hexes: [...row(40), ...row(40, 1)], seats: { cascadia: '0,0', valley: '39,0' }, water: { ...water(40, 0, 'coastal'), ...water(42, -1, 'coastal'), ...water(43, -2, 'open') },
    harbors: [{ id: 'west', hex: '0,0' }, { id: 'east', hex: '39,0' }], rules: { allowance: 24 },
  }));
  const fleet = (id: number, faction: FactionCode, hex: string, n: number): CampaignFleet => ({ id, faction, name: `Fleet ${id}`, hex, left: 2400, ships: Array.from({ length: n }, (_, i) => ({ id: id + 1 + i, t: 'span', name: `span ${id + i}`, hull: 100 })) });
  const calm = (...fleets: CampaignFleet[]): CampaignState => ({ ...fed(mainOnly(sea.newGame({ seed: 5, faction: 'cascadia' }))), nextId: 5000, fleets });
  /** Two of Aquilar's fleets each go for one of his at the end of the turn, and his army marches on Aquilar's seat. */
  const busy = (): CampaignState => { const s = calm(fleet(800, 'valley', '39,0', 6), fleet(810, 'valley', '38,-1', 5), fleet(900, 'cascadia', '33,-1', 5), fleet(910, 'cascadia', '30,-2', 4)); return put(put(s, armyOf(s, 'cascadia').id, { hex: '36,1', goal: '39,0' }), armyOf(s, 'valley').id, { hex: '39,0' }); };
  /** The side sailed at loses everything. */
  const played = (s: CampaignState): SeaBattleResult => ({ winner: 0, ships: sea.sea!.battle!(s)!.sides.map((x, i) => x.squadrons.flatMap(q => Array.from({ length: q.ships }, () => ({ squadron: q.id, hull: i ? 0 : 90 })))) as never });
  const quiet = async (f: () => Promise<void>): Promise<void> => { const { error } = console; console.error = () => undefined; try { await f(); } finally { console.error = error; } };

  it('come one after the other in a turn, those at sea first and the one on land last, and each is fought or settled', async () => {
    const t = open(busy(), sea);
    void t.turns.give({ kind: 'endTurn' });
    await tick();
    expect(t.log.slice(-1)).toEqual(['meet']); expect(t.log.slice(0, 2)).toEqual(['changed', 'save auto']);
    expect(t.log.find(x => x.startsWith('show'))).not.toContain('seaBattle'); // no event tells of the one that waits
    expect([t.turns.state.seaBattle?.attacker, t.turns.waiting, t.turns.fighting]).toEqual([800, true, false]);
    const first = t.turns.state;
    await t.press('settle');
    expect(t.log.slice(-5)).toEqual([expect.any(String), 'changed', 'save auto', expect.stringMatching(/^show seaBattle/), 'meet']);
    expect(t.saved.at(-2)).toEqual(['battle', first]);
    const by = sea.apply(first, sea.sea!.settling!(first)!.order), second = t.turns.state;
    expect(by.ok && sea.hash(by.state)).toBe(sea.hash(second));
    expect(second.seaBattle!.attacker).toBe(810);
    await t.press('fight');
    expect(t.log.slice(-2)).toEqual(['save battle', 'fight at sea']);
    expect([t.turns.fighting, t.saved.at(-1)![1] === second]).toEqual([true, true]);
    await t.turns.give({ kind: 'endTurn' });
    expect(t.turns.state).toBe(second);
    await t.endAtSea(played(second));
    expect(t.log.slice(-4)).toEqual(['changed', 'save auto', expect.stringMatching(/^show seaBattle/), 'meet']);
    // Now the armies have marched.
    expect([t.turns.state.seaBattle, t.turns.state.battle?.attacker, t.turns.fighting]).toEqual([undefined, armyOf(first, 'cascadia').id, false]);
    await t.press('settle');
    expect(t.log.at(-1)).toBe('ready');
    expect([t.turns.state.battle, t.turns.state.turn, t.turns.state.won + t.turns.state.lost, t.turns.waiting]).toEqual([undefined, first.turn, 3, false]);
    expect(t.saved.map(s => s[0])).toEqual(['auto', 'battle', 'auto', 'battle', 'auto', 'battle', 'auto']);
  });

  /** His fleet has sailed at another, and the card is there. */
  const met = async () => { const t = open(calm(fleet(900, 'cascadia', '11,-1', 4), fleet(950, 'valley', '12,-1', 3)), sea); void t.turns.give({ kind: 'sail', fleet: 900, to: '12,-1' }); await tick(); return t; };

  it('let nothing else through while one waits, and the save stays as it is', async () => {
    const t = await met(), at = t.turns.state, n = t.changes.length;
    expect(t.log.at(-1)).toBe('meet');
    await t.turns.give({ kind: 'endTurn' });
    expect(t.log.at(-1)).toBe('no: Two fleets have met. Settle that battle first.');
    expect(t.turns.keep({ kind: 'tax', level: 'high' })).toBe('Something else has to be settled on the map first.');
    expect([t.turns.state === at, t.changes.length]).toEqual([true, n]);
  });
  it('bring the card again when he leaves before the end, with no reason and nothing changed', async () => {
    const t = await met(), at = t.turns.state;
    await t.press(); await t.endAtSea(null);
    expect(t.log.slice(-3)).toEqual(['save battle', 'fight at sea', 'meet']);
    expect([t.turns.state === at, t.turns.fighting]).toEqual([true, false]);
    await t.press('settle');
    expect(t.log.at(-1)).toBe('ready'); expect(t.turns.state.seaBattle).toBeUndefined();
  });
  it('are told of in words when they cannot be opened, and can still be settled', () => quiet(async () => {
    const t = await met();
    await t.press(); await t.failAtSea();
    expect(t.log.slice(-2)).toEqual(['no: The battle could not be opened. Try again, settle it, or leave from the menu.', 'meet']);
    expect(t.turns.fighting).toBe(false);
    await t.press('settle');
    expect(t.turns.state.seaBattle).toBeUndefined();
  }));
  it('take only a result that fits those who fought', async () => {
    const t = await met();
    await t.press(); await t.endAtSea({ winner: 0, ships: [[], []] });
    expect(t.log.slice(-2)).toEqual([expect.stringMatching(/^no: The result does not tell of 3 ships .* still has to be settled\.$/), 'meet']);
    await t.press(); await t.endAtSea(played(t.turns.state));
    expect(t.log.at(-1)).toBe('ready'); expect([t.turns.state.seaBattle, t.turns.state.won]).toEqual([undefined, 1]);
  });
  it('open at the card of a save, and leave everything as it is when the campaign closes', async () => {
    const at = (await met()).turns.state, t = open(JSON.parse(JSON.stringify(at)) as CampaignState, sea);
    void t.turns.start(); await tick();
    expect(t.log).toEqual(['meet']);
    await t.press(); t.turns.close(); await t.endAtSea(null);
    expect(t.log).toEqual(['meet', 'save battle', 'fight at sea']); expect(t.turns.state).toEqual(at);
  });
});

describe('an order from a panel over the map', () => {
  it('is carried out at once, told on the map, and answered when it is refused', () => {
    const t = open(fresh()), before = t.turns.state;
    expect(t.turns.keep({ kind: 'tax', level: 'high' })).toBe(true);
    expect(t.turns.state).not.toBe(before);
    expect(api.realm(t.turns.state).tax).toBe('high');
    expect(t.changes).toHaveLength(1);
    expect(t.turns.waiting).toBe(false); // the next order goes through
    const seat = [...api.places(t.turns.state).values()].find(x => x.faction === 'basin' && x.kind === 'capital')!;
    expect(t.turns.keep({ kind: 'recruit', place: seat.id, t: 'nobody' })).toEqual(expect.any(String));
    expect(t.changes).toHaveLength(2); // the news has the reason
    expect({ ...t.changes[1], log: null }).toEqual({ ...t.changes[0], log: null });
  });
});
