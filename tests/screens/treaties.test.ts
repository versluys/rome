// The window with the other factions (#378): what it says of each, and that every button gives the order it names.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { pageNodes } from '../../src/screens/page';
import { stanceWords, treatiesPage } from '../../src/screens/treaties';
import { envoyWords } from '../../src/render/campaign/envoy-marks';
import type { CampaignEvent, CampaignState, HouseOrder, RelationView } from '../../src/shared/campaign';
import { realWorld } from '../campaign/world';
import { fakePage, whole } from './fake-page';

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

const api = createCampaign(realWorld()), d = api.diplomacy!;
function table(start: CampaignState) {
  let s = start, answer: CampaignEvent | null = null, wrong = '';
  const asked: string[] = [], given: HouseOrder[] = [];
  const order = (o: HouseOrder): void => { given.push(o); const r = api.apply(s, o); if (r.ok) { s = r.state; wrong = ''; answer = r.events.find(e => e.treaty === 'yes' || e.treaty === 'no') ?? null; } else wrong = r.reason; };
  const draw = () => whole(pageNodes(treatiesPage({ player: s.player, book: { relations: () => d.relations(s), envoys: () => d.envoys(s), route: f => d.route(s, f), canOffer: (id, t) => d.canOffer(s, id, t) }, places: api.places(s), answer, wrong, order, war: r => { asked.push(r.faction); }, show: () => undefined }), () => undefined));
  const text = () => draw().all().map(e => e.kids.filter(k => typeof k === 'string').join('')).filter(Boolean).join(' | ');
  return { given, asked, text, state: () => s, set: (x: CampaignState) => { s = x; }, press: (label: RegExp) => { const b = draw().all('button').find(x => label.test(x.textContent)); if (!b) throw new Error(`no button ${label}`); b.fire('click'); }, labels: () => draw().all('button').map(b => b.textContent) };
}
const fresh = (): CampaignState => api.newGame({ seed: 7, faction: 'basin', peace: true });

describe('the window with the other factions', () => {
  it('names all three, each at peace, with an envoy to send and a war to declare', () => {
    const t = table(fresh()), all = t.text();
    for (const f of ['Aquilar', 'Almadena', 'Morivik']) expect(all).toContain(f);
    expect(all).not.toContain('Tallas');
    expect(t.labels().filter(x => /^Send an envoy/.test(x))).toHaveLength(3);
    expect(t.labels().filter(x => x === 'Declare war')).toHaveLength(3);
    t.press(/^Declare war$/);
    expect([t.asked, t.given]).toEqual([['valley'], []]); // it asks first
  });
  it('leads from the envoy to the offer and the answer', () => {
    const t = table(fresh());
    t.press(/^Send an envoy/);
    const e = t.state().envoys![0]!;
    expect(t.text()).toMatch(/Your envoy is \d+ turns? from /);
    t.set({ ...t.state(), envoys: [{ ...e, hex: api.places(t.state()).get(e.goal)!.hex, way: [] }] });
    expect(t.text()).toContain('Offer a truce of');
    t.press(/^8 turns$/);
    expect(t.text()).toContain('Aquilar agrees to a truce of 8 turns.');
    expect(t.text()).toContain('Truce, 8 turns left');
  });
  it('says of a declared war that it begins, and offers no second one', () => {
    const t = table(fresh()), r = api.apply(t.state(), { kind: 'declare', on: 'valley' });
    if (!r.ok) throw new Error(r.reason);
    t.set(r.state);
    expect(t.text()).toContain('War begins next turn');
    expect(t.labels().filter(x => x === 'Declare war')).toHaveLength(2);
  });
  it('has short words for how things stand', () => {
    const at = (x: Partial<RelationView>): string => stanceWords({ faction: 'valley', stance: 'peace', wars: [], mood: [], bound: false, mayDeclare: true, ...x });
    expect([at({}), at({ stance: 'war' }), at({ stance: 'truce', turns: 1 }), at({ stance: 'truce', turns: 3, war: true })]).toEqual(['Peace', 'War', 'Truce, 1 turn left', 'War begins next turn']);
    const e = { id: 1, faction: 'basin' as const, name: 'envoy', hex: '0,0', mine: true, to: 'valley' as const, goal: 'capital:r-x', turns: 2 };
    expect(envoyWords(e, () => 'Shasta')).toBe('Your envoy to Aquilar, 2 turns to Shasta.');
    expect(envoyWords({ ...e, turns: 0 }, () => 'Shasta')).toBe('Your envoy to Aquilar is in Shasta and waits for your offer.');
    expect(envoyWords({ ...e, home: true, turns: 1 }, () => 'Payette')).toBe('Your envoy to Aquilar is on the way home, 1 turn to Payette.');
  });
});
