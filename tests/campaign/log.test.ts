// The news of the whole campaign (#382): what gets into it, whom it names, and that it never says more than he was told.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { logged } from '../../src/campaign/log';
import { LOG_MOST } from '../../src/campaign/rules';
import type { CampaignEvent, CampaignState, LogLine } from '../../src/shared/campaign';
import { land } from './tin';
import { realWorld, reload } from './world';

const api = createCampaign(realWorld()), fresh = (): CampaignState => api.newGame({ seed: 7, faction: 'basin', peace: true });
const next = (s: CampaignState): { state: CampaignState; events: readonly CampaignEvent[] } => { const r = api.apply(s, { kind: 'endTurn' }); if (!r.ok) throw new Error(r.reason); return r; };
const add = (s: CampaignState, events: readonly CampaignEvent[], was = s): readonly LogLine[] => logged(land, was, s, events).log ?? [];

describe('the news of the campaign', () => {
  it('keeps a declared war with its turn and who declared it', () => {
    const r = api.apply(fresh(), { kind: 'declare', on: 'valley' });
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.log).toHaveLength(1);
    expect(r.state.log![0]).toMatchObject({ turn: r.state.turn, about: 'treaty', by: 'basin' });
  });
  it('holds only lines he was told, turn after turn, and only ever grows by them', () => {
    let s = fresh(), had: readonly LogLine[] = [];
    for (let i = 0; i < 12 && !s.battle; i++) {
      const r = next(s), log = r.state.log ?? [], said = new Set(r.events.map(e => e.text));
      expect(log.slice(0, had.length).map(x => x.text)).toEqual(had.map(x => x.text));
      for (const x of log.slice(had.length)) expect(said).toContain(x.text);
      s = r.state; had = log;
    }
    expect(had.length).toBeGreaterThan(0);
  });
  it('has every line he was told, his own marches and orders and the new season too', () => {
    let s = fresh();
    const mine = s.armies.find(a => a.faction === 'basin')!, place = [...api.places(s).values()].find(p => p.faction === 'basin' && p.kind === 'capital' && p.hex !== mine.hex)!;
    const go = api.apply(s, { kind: 'march', army: mine.id, to: place.hex });
    if (!go.ok) throw new Error(go.reason);
    expect(go.events.filter(e => e.kind === 'marched').length).toBeGreaterThan(0);
    for (const e of go.events) expect(go.state.log).toContainEqual(expect.objectContaining({ text: e.text }));
    expect(go.state.log!.find(x => x.about === 'move')).toMatchObject({ by: 'basin', turn: s.turn });
    s = go.state;
    for (let i = 0; i < 12 && !s.battle; i++) {
      const r = next(s), has = new Set(r.state.log!.map(x => x.text));
      for (const e of r.events) if (e.text) expect(has).toContain(e.text);
      s = r.state;
    }
  });
  it('keeps why an order was refused, once a turn, and nothing else changes', () => {
    const s = fresh(), a = s.armies.find(x => x.faction === 'basin')!, o = { kind: 'march', army: a.id, to: a.hex } as const, r = api.apply(s, o);
    if (r.ok) throw new Error('he may not march to where he stands');
    const now = api.refused!(s, o, r.reason);
    expect(now.log).toEqual([{ turn: s.turn, about: 'move', refused: true, by: 'basin', text: r.reason, hex: a.hex }]);
    expect({ ...now, log: undefined }).toEqual({ ...s, log: undefined });
    expect(api.refused!(now, o, r.reason)).toBe(now);
    expect(api.refused!(s, { kind: 'trade', to: 'valley', open: true }, 'No.').log![0]!.about).toBe('trade');
  });
  it('knows a movement from what happens in a city', () => {
    const s = fresh(), foe = s.armies.find(a => a.faction === 'valley')!;
    const of = (e: Partial<CampaignEvent> & Pick<CampaignEvent, 'kind'>): string => add(s, [{ text: 'x', ...e }])[0]!.about;
    expect([of({ kind: 'spotted', army: foe.id }), of({ kind: 'ranks', army: foe.id }), of({ kind: 'ranks' }), of({ kind: 'sailed' }), of({ kind: 'ships' }), of({ kind: 'met' })]).toEqual(['move', 'move', 'realm', 'move', 'realm', 'war']);
  });
  it('says a march that is told again once, and leads to where the army was last', () => {
    const s = fresh(), a = s.armies.find(x => x.faction === 'valley')!, walk = (hex: string): CampaignEvent => ({ kind: 'marched', text: 'On the march.', army: a.id, hex });
    expect(add(s, [walk('1,1'), { kind: 'battle', text: 'b' }, walk('1,2')])).toEqual([{ turn: s.turn, about: 'move', by: 'valley', text: 'On the march.', hex: '1,2' }, { turn: s.turn, about: 'war', by: 'basin', text: 'b' }]);
  });
  it('puts what came before the new turn into the old one, and says nothing twice in a turn', () => {
    const was = fresh(), s = { ...was, turn: was.turn + 1 }, fight: CampaignEvent = { kind: 'battle', text: 'A battle.' };
    expect(add(s, [fight, fight, { kind: 'turn', text: 'Spring' }, fight], was).map(x => [x.turn, x.text])).toEqual([[was.turn, 'A battle.'], [s.turn, 'Spring'], [s.turn, 'A battle.']]);
  });
  it('names the taker of a city, and otherwise whose army it is', () => {
    const s = fresh(), foe = s.armies.find(a => a.faction === 'valley')!, seat = [...api.places(s).values()].find(p => p.kind === 'capital' && s.regions[p.region] === 'southland')!;
    expect(add(s, [{ kind: 'taken', text: 'a', place: seat.id, army: foe.id }, { kind: 'battle', text: 'b', army: foe.id }, { kind: 'hungry', text: 'c' }]).map(x => x.by)).toEqual(['southland', 'valley', 'basin']);
  });
  it('stays within its room: trade and building of long ago go first', () => {
    const line = (i: number): LogLine => ({ turn: i, about: i % 2 ? 'war' : 'trade', by: 'basin', text: `line ${i}` }), s = { ...fresh(), log: Array.from({ length: LOG_MOST }, (_, i) => line(i)) };
    const log = add(s, [{ kind: 'battle', text: 'new' }]);
    expect(log).toHaveLength(LOG_MOST);
    expect(log[0]!.text).toBe('line 1');
    expect(log[log.length - 1]!.text).toBe('new');
  });
  it('lets go of the marches of long ago before anything else', () => {
    const line = (i: number): LogLine => ({ turn: i, about: i === 5 ? 'move' : 'trade', by: 'basin', text: `line ${i}` }), s = { ...fresh(), log: Array.from({ length: LOG_MOST }, (_, i) => line(i)) };
    const log = add(s, [{ kind: 'battle', text: 'new' }]).map(x => x.text);
    expect(log).toHaveLength(LOG_MOST);
    expect(log).toContain('line 0'); expect(log).not.toContain('line 5');
  });
  it('comes through a save, and an older save without one plays on', () => {
    const r = api.apply(fresh(), { kind: 'declare', on: 'valley' });
    if (!r.ok) throw new Error(r.reason);
    expect(reload(r.state).log).toEqual(r.state.log);
    const { log: _, ...old } = r.state;
    expect(next(old as CampaignState).state.turn).toBe(old.turn + 1);
  });
});
