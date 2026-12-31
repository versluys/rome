// Intel in a treaty (#427): a side shows the player what it sees, for as long as the treaty runs.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { ground } from '../../src/campaign/ground';
import { readLand } from '../../src/campaign/land';
import { News } from '../../src/campaign/news';
import { stanceOf, withRelation } from '../../src/campaign/peace';
import { INTEL } from '../../src/campaign/rules';
import { sharers, sight } from '../../src/campaign/sight';
import { agree, offerWords, pactsOver, sound, worthOf } from '../../src/campaign/terms';
import type { CampaignState, SideId, Term } from '../../src/shared/campaign';
import { realWorld, reload } from './world';

const world = realWorld(), api = createCampaign(world), LAND = readLand(world), at = (s: CampaignState) => LAND.of(s);
const intel = (by: SideId, turns = 8): Term => ({ t: 'intel', by, turns }), fresh = (): CampaignState => api.newGame({ seed: 7, faction: 'basin', peace: true });
const shared = (s = fresh()): CampaignState => agree(at(s), s, 'valley', [intel('valley')]);

describe('intel in a treaty', () => {
  it('is offered by the others only, for so many turns, and said in plain words', () => {
    const s = fresh(), ask = (x: CampaignState, ...t: Term[]) => sound(at(x), x, 'valley', t);
    expect(ask(s, intel('valley'))).toBe(true); expect(ask(s, intel('valley', 3))).toBe('Intel is for 4 to 20 turns.');
    expect(ask(s, intel('basin'))).toBe('Aquilar knows what you could tell it.');
    expect(ask(shared(), intel('valley'))).toBe('Aquilar shares what it sees with you for longer than that already.'); expect(ask(shared(), intel('valley', 12))).toBe(true);
    expect(ask(withRelation(s, 'basin', 'valley', { stance: 'war', since: 1 }), intel('valley'))).toBe('You are at war. A truce has to be part of the offer.');
    expect(offerWords(at(s), s, [{ t: 'truce', turns: 8 }, intel('valley')])).toBe('For 8 turns: a truce and they share what they see with you.');
  });
  it('costs something, less with an enemy in common, and an ally hides nothing', () => {
    const s = fresh(), leans = (x: CampaignState, f: SideId, ...t: Term[]) => worthOf(at(x), x, f, t).at(-1)!.leans; expect(leans(s, 'valley', intel('valley'))).toBe(-INTEL.costs - 2);
    let foe = s; for (const f of ['basin', 'valley'] as const) foe = withRelation(foe, f, 'cascadia', { stance: 'war', since: 1 }); expect(leans(foe, 'valley', intel('valley'))).toBe(-INTEL.foe - 2);
    const heirs = api.newGame({ seed: 3, faction: 'valley', heir: 'tavian', story: true }); expect(leans(heirs, 'livara', { t: 'throne', by: 'livara' }, intel('livara'))).toBe(-1);
    expect(leans(agree(at(heirs), heirs, 'livara', [{ t: 'throne', by: 'livara' }]), 'livara', intel('livara'))).toBe(1);
  });
  it('shows him their armies, their garrisons and the ground they see', () => {
    const s = fresh(), x = reload(shared(s)), l = at(x), theirs = x.armies.filter(a => a.faction === 'valley'), home = [...api.places(x).values()].find(p => p.kind === 'capital' && p.faction === 'valley')!;
    expect(theirs.length).toBeGreaterThan(0); for (const a of theirs) expect([sight(l, s).get(a.id)?.detail, sight(l, x).get(a.id)?.detail]).toEqual([undefined, 'full']);
    expect([api.places(s).get(home.id)!.garrison, api.places(x).get(home.id)!.garrison?.detail]).toEqual([undefined, 'full']);
    const before = ground(l, s).sight, after = ground(l, x).sight; expect(after.size).toBeGreaterThan(before.size); expect(after.has(home.hex)).toBe(true); for (const h of before) expect(after.has(h)).toBe(true);
    expect(api.diplomacy!.relations(x).find(r => r.faction === 'valley')!.pacts).toEqual([{ mine: false, words: 'They share what they see with you', turns: 8 }]);
  });
  it('ends with the treaty, and at once with a war', () => {
    const x = shared(), last = { ...x, turn: 8 }, over = { ...x, turn: 9 }; expect(sharers(last).has('valley')).toBe(true); expect(sharers(over).has('valley')).toBe(false);
    const n = new News(at(over), over); expect(pactsOver(at(over), over, n).pacts).toBeUndefined(); expect(n.events.map(e => e.text)).toEqual(['Aquilar no longer shares what it sees with you.']);
    const war = withRelation(x, 'basin', 'valley', { stance: 'war', since: 1 }); expect(stanceOf(war, 'basin', 'valley')).toBe('war'); expect([...sharers(war)]).toEqual(['basin']);
  });
});
