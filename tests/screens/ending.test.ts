// The end of a campaign on the screens (#344): the panel that says how near he is, and the page that tells him it is over.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { WIN } from '../../src/campaign/rules';
import { endPage, endSection } from '../../src/screens/ending';
import { pageNodes } from '../../src/screens/page';
import { recordText } from '../../src/screens/words';
import type { CampaignState } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { realWorld } from '../campaign/world';
import { fakePage, settle, whole } from './fake-page';

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

const api = createCampaign(realWorld()), fresh = (faction: FactionCode): CampaignState => api.newGame({ seed: 7, faction, ...(faction === 'valley' && { heir: 'livara' as const }) });
const words = (nodes: Node[]): string => whole(nodes).all().map(e => e.kids.filter(k => typeof k === 'string').join('')).filter(Boolean).join(' | ');
const section = (s: CampaignState): string => words([endSection(api.standing!(s), s.player)]);

describe('the panel in his realm', () => {
  it('says how many regions he has and needs, who holds his seat, and who is out', () => {
    const s = fresh('valley'), now = Object.values(s.regions).filter(f => f === 'valley').length;
    expect(section(s)).toContain(`${now} of ${WIN.regions}`);
    expect(section(s)).toContain('Yours');
    expect(section(s)).toContain('Nobody yet');
    expect(section({ ...s, out: { cascadia: 9 } })).toContain('Morivik');
    expect(section({ ...s, victory: { how: 'regions', turn: 6 } })).toContain('Won, summer, year 2');
  });
  it('shows a goal of his own to Tallas alone', () => {
    expect(section(fresh('basin'))).toContain('Or your own goal');
    for (const f of ['valley', 'southland', 'cascadia'] as const) expect(section(fresh(f))).not.toContain('Or your own goal');
  });
  it('counts the regions of an ally who gave up the throne, and says when he gave up his own', () => {
    const s = api.newGame({ seed: 7, faction: 'valley', heir: 'tavian', story: true }), n = (f: string): number => Object.values(s.regions).filter(x => x === f).length;
    expect(section(s)).toContain(`${n('tavian')} of ${WIN.withGoal}`); expect(section(s)).not.toContain('your allies');
    expect(section({ ...s, yielded: { livara: 'tavian' } })).toContain(`${n('tavian') + n('livara')} of ${WIN.withGoal}, ${n('livara')} of them your allies'`);
    expect(section({ ...s, yielded: { tavian: 'livara' } })).toContain('You gave up the throne for Livara. You cannot win until you claim it again, under Treaties or by taking Gabriel.');
  });
  it('shows an heir the one way to win, by Gabriel', () => {
    const text = section(api.newGame({ seed: 7, faction: 'valley', heir: 'cassor', story: true }));
    expect(text).toContain('Gabriel'); expect(text).toContain('Held by Council'); expect(text).not.toContain('Nobody yet'); expect(text).not.toContain('Or your own goal'); expect(text).not.toContain(`of ${WIN.regions}`);
  });
  it('warns him when only his last army is left', () => {
    const s = fresh('valley'), bare: CampaignState = { ...s, regions: Object.fromEntries(Object.entries(s.regions).map(([r, f]) => [r, f === 'valley' ? 'basin' : f])) };
    expect(section(bare)).toContain('With your last army the campaign is lost.');
    expect(section(bare)).toContain('Held by Tallas');
  });
});

describe('the page at the end', () => {
  const at = (how: 'won' | 'lost', s: CampaignState) => {
    const went: string[] = [], page = endPage(how, s, api.standing!(s), { map: () => went.push('map'), load: () => went.push('load'), title: () => went.push('title') }), t = whole(pageNodes(page, () => went.push('back')));
    const press = async (label: string) => { t.all('button').find(b => b.textContent === label)!.fire('click'); await settle(); };
    return { went, press, text: words(pageNodes(page, () => undefined)), buttons: t.all('button').map(b => b.textContent) };
  };
  it('after a win lets him play on or leave', async () => {
    const p = at('won', { ...fresh('basin'), victory: { how: 'goal', turn: 3 }, won: 4, lost: 1 });
    expect(p.text).toContain('Tallas has won');
    expect(p.text).toMatch(/Tallas holds .+, its seat and 15 regions\./);
    expect(p.text).toContain('Autumn, year 1');
    expect(p.buttons).toEqual(['Play on', 'Play on', 'Back to title']);
    await p.press('Back to title');
    expect(p.went).toEqual(['title']);
  });
  it('after a loss lets him load, look or leave, and nothing says play on', async () => {
    const p = at('lost', { ...fresh('valley'), out: { valley: 5 } });
    expect(p.text).toContain('Aquilar has fallen');
    expect(p.buttons).toEqual(['Look at the map', 'Load an earlier save', 'Look at the map', 'Back to title']);
    await p.press('Load an earlier save');
    expect(p.went).toEqual(['load']);
  });
  it('and the list of saves says how it went', () => {
    const s = fresh('valley');
    expect(recordText(api.summary({ ...s, out: { valley: 5 } }))).toContain('Campaign lost.');
    expect(recordText(api.summary({ ...s, victory: { how: 'regions', turn: 5 } }))).toContain('Campaign won.');
    expect(recordText(api.summary({ ...s, victory: { how: 'regions', turn: 5 }, out: { valley: 9 } }))).toContain('Campaign lost.');
    expect(recordText(api.summary(s))).not.toContain('Campaign');
  });
  it('the new-game page says half of all regions, and that is the rule', () => { expect(2 * WIN.regions).toBe(Object.keys(fresh('valley').regions).length); });
});
