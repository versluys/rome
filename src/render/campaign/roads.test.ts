// The roads the map is told of (#306): paved ones for everybody, and only his own while they are being paved.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../campaign';
import type { CampaignEvent, CampaignState } from '../../shared/campaign';
import { realWorld } from '../../../tests/campaign/world';
import { roadsOf, roadTold } from './roads';

const world = realWorld(), api = createCampaign(world), s0 = api.newGame({ seed: 7, faction: 'basin' }), rich = { ...s0, economy: { ...s0.economy!, treasury: { ...s0.economy!.treasury, basin: { coin: 9000, grain: 900 } } } } as CampaignState;
const id = api.city(rich, 'capital:clearwater')!.roads![0]!.id, go = (s: CampaignState, o: Parameters<typeof api.apply>[1]) => { const r = api.apply(s, o); if (!r.ok) throw new Error(r.reason); return r; };

describe('the roads on the map', () => {
  it('are none when nothing was paved', () => { expect(roadsOf(api, s0)).toEqual({ list: [], by: 'basin' }); });
  it('grow from the first turn to the last, and are then told by their middle', () => {
    let s = go(rich, { kind: 'pave', road: id }).state;
    expect(roadsOf(api, s).list).toEqual([{ id, works: { done: 0, turns: 2 } }]);
    s = go(s, { kind: 'endTurn' }).state;
    expect(roadsOf(api, s).list).toEqual([{ id, works: { done: 0.5, turns: 1 } }]);
    const r = go(s, { kind: 'endTurn' }), e = r.events.find((x: CampaignEvent) => x.kind === 'road')!;
    expect(roadsOf(api, r.state).list).toEqual([{ id, paved: true }]);
    expect(roadTold(api, r.state, e, world.roads.roads)).toBe(id);
  });
  it('do not tell that somebody else is at work on one, only that it is paved', () => {
    const s = { ...go(rich, { kind: 'pave', road: id }).state, player: 'valley' as const };
    expect(roadsOf(api, s).list).toEqual([]);
    expect(roadsOf(api, { ...s, paving: { [id]: { by: 'basin', ready: 0 } } }).list).toEqual([{ id, paved: true }]);
  });
});
