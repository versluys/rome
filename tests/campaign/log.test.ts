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
      expect(log.slice(0, had.length)).toEqual(had);
      for (const x of log.slice(had.length)) expect(said).toContain(x.text);
      s = r.state; had = log;
    }
    expect(had.length).toBeGreaterThan(0);
  });
  it('leaves out marches, sightings and orders', () => {
    const s = fresh();
    expect(add(s, (['marched', 'spotted', 'ranks', 'sailed', 'met', 'turn', 'slipped', 'sheltered'] as const).map(kind => ({ kind, text: kind })))).toEqual([]);
  });
  it('puts what came before the new turn into the old one, and says nothing twice in a turn', () => {
    const was = fresh(), s = { ...was, turn: was.turn + 1 }, fight: CampaignEvent = { kind: 'battle', text: 'A battle.' };
    expect(add(s, [fight, fight, { kind: 'turn', text: 'Spring' }, fight], was).map(x => x.turn)).toEqual([was.turn, s.turn]);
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
  it('comes through a save, and an older save without one plays on', () => {
    const r = api.apply(fresh(), { kind: 'declare', on: 'valley' });
    if (!r.ok) throw new Error(r.reason);
    expect(reload(r.state).log).toEqual(r.state.log);
    const { log: _, ...old } = r.state;
    expect(next(old as CampaignState).state.turn).toBe(old.turn + 1);
  });
});
