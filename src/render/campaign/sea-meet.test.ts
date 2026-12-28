// The card before a sea battle (#379): what it says of both sides, no more than he sees, and what settling brings.
import { describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../campaign';
import type { CampaignFleet, CampaignState, SeaSettleOffer } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import { MOST_SQUADRONS } from '../../shared/naval';
import { armyOf, mainOnly, realWorld } from '../../../tests/campaign/world';
import { FakeEl, fakePage } from '../../../tests/screens/fake-page';
import { CampaignHud } from './hud';
import { seaMeeting, seaSettleWords, TOO_MANY, type SeaMeeting } from './sea-meet';

const api = createCampaign(realWorld()), sea = api.sea!, HERE = '-31,29', THERE = '-33,28';
const fleet = (id: number, faction: FactionCode, hex: string, kinds: readonly string[], more: Partial<CampaignFleet> = {}): CampaignFleet => ({ id, faction, name: `Fleet ${id}`, hex, left: 2400, ships: kinds.map((t, i) => ({ id: id * 10 + i, t, name: `Testport ${t} ${i}`, hull: 100 })), ...more });
const many = (t: string, n: number): string[] => Array<string>(n).fill(t);
/** Aquilar's fleet has sailed at one of another faction. */
const met = (mine: Partial<CampaignFleet>, ...his: CampaignFleet[]): CampaignState => {
  const s = mainOnly(api.newGame({ seed: 3, faction: 'valley', heir: 'livara' })), at = { ...s, nextId: 9900, fleets: [fleet(900, 'valley', HERE, many('span', 3), mine), ...his] };
  const r = api.apply(at, { kind: 'sail', fleet: 900, to: THERE });
  if (!r.ok || !r.state.seaBattle) throw new Error(r.ok ? 'no battle' : r.reason);
  return r.state;
};
/** The card on a page, and the choice when it is made. */
function card(m: SeaMeeting, offer: SeaSettleOffer | null, said = '') {
  const undo = fakePage(), root = new FakeEl('div'), chosen: string[] = [];
  vi.stubGlobal('matchMedia', undefined); Object.assign(root, { classList: { add: () => undefined, remove: () => undefined, toggle: () => false } });
  Object.assign(FakeEl.prototype, { style: { setProperty: () => undefined } });
  const hud = new CampaignHud({ root: root as unknown as HTMLElement, small: false, touch: false, menu() { chosen.push('menu'); }, realm() {}, goTo() {} });
  if (said) hud.refuse(said);
  void hud.meetAtSea(m, offer).then(c => chosen.push(c));
  undo();
  const el = root.kids.at(-1) as FakeEl, tips = el.all().map(e => e.attrs['data-tip']).filter(Boolean);
  return { el, tips, chosen, text: el.textContent, lines: el.all('p').map(p => p.textContent), sides: el.all('div').filter(d => d.className === 'side').map(d => d.textContent) };
}
const on = (s: CampaignState) => card(seaMeeting(sea, s)!, sea.settling!(s));

describe('the card of a sea battle', () => {
  it('has the place, both sides with their squadrons by kind, the hull of the damaged ones, and three buttons', () => {
    const s = met({ ships: [{ id: 1, t: 'span', name: 'Moraga 1', hull: 100 }, { id: 2, t: 'fin', name: 'Prize 1', hull: 100 }, { id: 3, t: 'span', name: 'Moraga 2', hull: 62 }] }, fleet(901, 'southland', THERE, many('sunbeak', 2)));
    const c = on(s), { where } = sea.battle!(s)!;
    expect(c.el.all('h2')[0]!.textContent).toBe(`Sea battle ${where}`); expect(where).toMatch(/^(off|on|in|at) /);
    expect(c.sides).toEqual(['Fleet 9003 squadrons. Attacks. Yours.Span Galleys, 262%Fin Boats, 1', 'Fleet 9012 squadrons. Defends.Sunbeaks, 2']);
    expect(c.tips).toContain('Moraga 2\t62 of 100 left of its hull.'); expect(c.tips).toContain('Moraga 1\tWhole.');
    expect(c.el.all('button').map(b => b.textContent)).toEqual(['Menu', 'Settle', 'Fight']);
    expect(c.lines[0]).toMatch(/^If settled: (you win (once|\d times) in 10(, and (once|\d times) nobody does)?|you are sure to (win|lose) the battle)$/);
  });
  it('comes back with what he presses, and says neither the winner nor the order', async () => {
    const s = met({}, fleet(901, 'southland', THERE, many('sunbeak', 3)));
    for (const [label, want] of [['Settle', 'settle'], ['Fight', 'fight'], ['Menu', 'menu']] as const) { const c = on(s); c.el.button(label).fire('click'); await Promise.resolve(); expect(c.chosen).toEqual([want]); }
    expect(on(s).tips.join()).not.toMatch(/seed|winner is/);
  });
  it('warns of the army aboard his own fleet, and tells of one aboard the enemy no more than that it is there', () => {
    const base = mainOnly(api.newGame({ seed: 3, faction: 'valley', heir: 'livara' })), his = armyOf(base, 'southland'), mine = { ...armyOf(base, 'valley'), id: 9801, hex: HERE, units: armyOf(base, 'valley').units.slice(0, 2).map((u, i) => ({ ...u, id: 9810 + i })) };
    const s = met({ army: mine }, fleet(901, 'southland', THERE, many('sunbeak', 3), { army: { ...his, id: 9802, hex: THERE, units: his.units.slice(0, 1).map(u => ({ ...u, id: 9820 })) } })), men = mine.units.reduce((n, u) => n + u.men, 0), c = on(s);
    expect(c.lines.find(t => t.includes('aboard'))).toBe(`${mine.name.replace(/^.*army of /, '')} is aboard with ${men} men. They drown with their ships.`);
    expect(c.sides[1]).toContain('An army aboard'); expect(c.sides[1]).not.toMatch(/General|men/);
  });
  it('counts nobody he cannot count: the engine\'s words, no kind and no number', () => {
    const s = met({}, fleet(901, 'southland', THERE, many('sunbeak', 3))), full = sea.fleets(s), rough = { ...sea, fleets: () => new Map([...full].map(([id, f]) => { const { fleet: _, carries: __, ...x } = f; return [id, id === 901 ? { ...x, detail: 'rough' as const, size: 'a few squadrons' } : f]; })) };
    const c = card(seaMeeting(rough, s)!, null);
    expect(c.sides[1]).toBe('Fleet 901A few squadrons. Defends.'); expect(c.tips.join()).not.toContain('Testport sunbeak');
    // One that is not in sight at all has only its name.
    const dark = card(seaMeeting({ ...sea, fleets: () => new Map([...full].filter(([id]) => id === 900)) }, s)!, null);
    expect(dark.sides[1]).toBe('Fleet 901A fleet. Defends.');
  });
  it('puts several fleets of one side together, and names them all', () => {
    const c = on(met({}, fleet(901, 'southland', THERE, many('sunbeak', 2)), fleet(902, 'southland', THERE, many('sunbeak', 1))));
    expect(c.sides[1]).toBe('Fleet 901with the Fleet 9023 squadrons. Defends.Sunbeaks, 3');
  });
  it('offers only settling when a side is too large, and says why', () => {
    const c = on(met({ ships: fleet(900, 'valley', HERE, many('span', MOST_SQUADRONS + 1)).ships }, fleet(901, 'southland', THERE, many('sunbeak', 3)))), fight = c.el.button('Fight');
    expect([fight.attrs.disabled, fight.attrs['aria-describedby']]).toEqual(['', 'meetNo']);
    expect(c.lines.at(-1)).toBe(TOO_MANY); expect(TOO_MANY).toContain(`at most ${MOST_SQUADRONS} squadrons a side`);
    expect(c.el.button('Settle').className).toBe('main');
    expect(on(met({ ships: fleet(900, 'valley', HERE, many('span', MOST_SQUADRONS)).ships }, fleet(901, 'southland', THERE, many('sunbeak', 3)))).el.button('Fight').attrs.disabled).toBeUndefined();
  });
  it('says why the last try came to nothing', () => {
    const s = met({}, fleet(901, 'southland', THERE, many('sunbeak', 3)));
    expect(card(seaMeeting(sea, s)!, null, 'The battle could not be opened.').lines).toContain('The battle could not be opened.');
  });
});

describe('what settling a sea battle brings', () => {
  const l = (least: number, most: number) => ({ least, most }), order = { kind: 'seaBattle' } as const, words = (odds: [number, number], a: SeaSettleOffer['byWinner'][0], b: SeaSettleOffer['byWinner'][1], me: 0 | 1 = 0) => seaSettleWords({ odds, byWinner: [a, b], order }, me);
  it('has the odds as on land, with the draws, and the squadrons of both apart for winning and losing', () => {
    expect(words([70, 30], [l(0, 2), l(3, 3)], [l(4, 5), l(0, 0)])).toEqual(['If settled: you win 7 times in 10', 'If you win: you lose up to 2 squadrons, they lose 3 squadrons', 'If you lose: you lose 4 to 5 squadrons, they lose no squadron']);
    expect(words([70, 30], [l(0, 2), l(3, 3)], [l(4, 5), l(1, 1)], 1)).toEqual(['If settled: you win 3 times in 10', 'If you win: you lose 1 squadron, they lose 4 to 5 squadrons', 'If you lose: you lose 3 squadrons, they lose up to 2 squadrons']);
    expect(words([60, 30], null, null)[0]).toBe('If settled: you win 6 times in 10, and once nobody does');
    expect(words([10, 60], null, null)[0]).toBe('If settled: you win once in 10, and 3 times nobody does');
  });
  it('is sure only of what is sure', () => {
    expect(words([100, 0], [l(0, 1), l(3, 3)], null)).toEqual(['If settled: you are sure to win the battle', 'You lose up to 1 squadron, they lose 3 squadrons']);
    expect(words([0, 100], null, [l(3, 3), l(0, 0)])).toEqual(['If settled: you are sure to lose the battle', 'You lose 3 squadrons, they lose no squadron']);
    expect(words([0, 80], null, [l(3, 3), l(0, 0)])).toEqual(['If settled: you cannot win, and 2 times in 10 nobody does', 'If you lose: you lose 3 squadrons, they lose no squadron']);
    expect(words([0, 0], null, null)).toEqual(['If settled: nobody can win it']);
  });
});
