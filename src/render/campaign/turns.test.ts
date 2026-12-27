// The course of play without a screen: when it saves, what it lets through, and how a battle comes back.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../campaign';
import type { CampaignEvent, CampaignHost, CampaignState } from '../../shared/campaign';
import { put, row, small } from '../../../tests/campaign/world';
import { resultOf, type BattleResult } from './outcome';
import { Turns, type Choice, type Table } from './turns';

const api = createCampaign(small({ hexes: row(14), seats: { basin: '0,0', valley: '3,0', southland: '9,0' } }));
const tick = () => new Promise(r => setTimeout(r));

/** A table and screens that write down what happens. */
function open(start: CampaignState) {
  const log: string[] = [], saved: [string, CampaignState][] = [], changes: CampaignState[] = [];
  let press: ((c: Choice) => void) | null = null, end: ((r: BattleResult | null) => void) | null = null, hold: (() => void) | null = null, slow = false;
  const table: Table = {
    show: async (e: readonly CampaignEvent[]) => { log.push(`show ${e.map(x => x.kind).join()}`); },
    refuse: r => { log.push(`no: ${r}`); },
    meet: () => { log.push('meet'); return new Promise(done => { press = done; }); },
    fight: () => { log.push('fight'); return new Promise(done => { end = done; }); },
    ready: () => { log.push('ready'); },
  };
  const host: CampaignHost = {
    save: async (s, kind) => { log.push(`save ${kind}`); saved.push([kind, s]); if (slow) await new Promise<void>(done => { hold = done; }); },
    menu: () => undefined, city: () => undefined, changed: s => { log.push('changed'); changes.push(s); }, ended: how => { log.push(`ended ${how}`); },
  };
  const turns = new Turns(api, host, table, start);
  return { turns, log, saved, changes, press: async (c: Choice = 'fight') => { press!(c); await tick(); }, end: async (r: BattleResult | null) => { end!(r); await tick(); }, slow: () => { slow = true; }, release: async () => { hold!(); await tick(); } };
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
