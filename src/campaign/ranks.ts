// Splitting and joining armies, putting men into a place and calling them out. All of it happens in the army's own
// hex, and nobody gets march out of it that he did not have.
import type { CampaignArmy, CampaignOrder, CampaignState, CampaignUnit } from '../shared/campaign';
import { armyById, goneIn, inOrder, isGeneral, withArmy, withoutArmy } from './armies';
import { leaderOf, led } from './commanders';
import { crowded, fetcher, misled, unled } from './elites';
import type { Land, Place } from './land';
import type { News } from './news';
import { garrisonOf, holderOf, withGarrison } from './places';
import { ARMY_UNITS } from './rules';

type Ranks = Extract<CampaignOrder, { kind: 'split' | 'join' | 'garrison' | 'muster' }>;

/** Why so many units cannot be one army, or nothing when they can. */
export const tooMany = (units: number): string | undefined => (units > ARMY_UNITS ? `An army has at most ${ARMY_UNITS} units, and this would be ${units}.` : undefined);

/**
 * Armies on their way to join another one (Eric, Dec 24), looked at after every order. One that has reached it joins
 * it, and the army with the general keeps its name. One that is still on the way follows it when it has moved on.
 * One that was stopped, whose friend is no more or whose friend has no room left stands on its own again.
 */
export function meetUp(l: Land, start: CampaignState, own: (s: CampaignState, id: number) => CampaignArmy | string, news: News): CampaignState {
  let s = start;
  for (const { id } of start.armies) {
    const a = armyById(s, id), t = a && a.joins !== undefined ? armyById(s, a.joins) : undefined;
    if (s.battle || !a || a.joins === undefined) continue;
    if (!t || t.faction !== a.faction) { s = withArmy(s, id, { joins: null }); continue; }
    if (t.hex === a.hex) {
      const general = (x: CampaignArmy): boolean => x.units.some(isGeneral), [from, into] = general(a) && !general(t) ? [t, a] : [a, t];
      const done = ranks(l, withArmy(s, id, { joins: null }), { kind: 'join', army: from.id, into: into.id }, n => own(s, n), news);
      if (typeof done === 'string') {
        s = withArmy(s, id, { joins: null });
        news.add({ kind: 'ranks', hex: a.hex, army: a.id, text: `The ${a.name} has reached the ${t.name} and stands beside it. ${done}` });
        continue;
      }
      // Whoever was on the way to the army that is no more goes to the one it has become.
      s = { ...done, armies: done.armies.map(x => (x.joins === from.id && x.id !== into.id ? { ...x, joins: into.id } : x)) };
    } else if (!a.goal) s = withArmy(s, id, { joins: null });
    else if (a.goal !== t.hex) s = withArmy(s, id, { goal: t.hex });
  }
  return s;
}

/** The units picked, in the order they stand in, and the ones that stay. Or why that cannot be. */
export function pick(units: readonly CampaignUnit[], ids: readonly number[], where: string): { out: CampaignUnit[]; stay: CampaignUnit[] } | string {
  if (!ids.length) return 'Pick at least one unit.';
  if (new Set(ids).size !== ids.length || ids.some(id => !units.some(u => u.id === id))) return `Not all of those units are ${where}.`;
  return { out: units.filter(u => ids.includes(u.id)), stay: units.filter(u => !ids.includes(u.id)) };
}
const count = (n: number, one: string, many: string): string => (n === 1 ? `1 unit ${one}` : `${n} units ${many}`);
/** The state with a new army in it, which gets the next id, a captain when no general is in it, and the name of whoever leads it. */
export function newArmy(s: CampaignState, faction: CampaignArmy['faction'], hex: string, left: number, units: readonly CampaignUnit[]): { state: CampaignState; army: CampaignArmy } {
  const army: CampaignArmy = { id: s.nextId, faction, name: 'army', hex, left, units: inOrder(units) };
  const state = led({ ...s, armies: [...s.armies, army], nextId: s.nextId + 1 });
  return { state, army: armyById(state, army.id)! };
}

/** " Captain Serrano leads the army now.", when the order put somebody else at the head of it: its name has changed (#321). */
const nowUnder = (s: CampaignState, was: CampaignArmy): string => { const a = armyById(led(s), was.id); return a && leaderOf(a) !== leaderOf(was) ? ` ${leaderOf(a)} leads the army now.` : ''; };

/** `own` finds one of the player's armies, or says why it is not his. */
export function ranks(l: Land, s: CampaignState, o: Ranks, own: (id: number) => CampaignArmy | string, news: News): CampaignState | string {
  if (o.kind === 'muster') {
    const p = l.placeById.get(o.place);
    if (!p || (p.kind === 'town' && !news.knew(p.hex))) return 'There is no such place.';
    if (holderOf(s, p) !== s.player) return `${p.name} is not yours.`;
    const got = pick(garrisonOf(s, p.id), o.units, `in ${p.name}`);
    if (typeof got === 'string') return got;
    const full = tooMany(got.out.length) ?? crowded(p, got.stay, garrisonOf(s, p.id));
    if (full) return full;
    // An elite leaves only with a general: with one who is inside, or into the army of one who stands at the gate.
    if (misled(got.out)) {
      const by = fetcher(s, p, got.out), fresh = got.out.map(({ since: _, ...u }) => u);
      if (!by) return `${misled(got.out)!.replace(/, and this .*$/, '')}. Bring one with room for ${got.out.length === 1 ? 'them' : 'all of these'} to ${p.name}.`;
      news.add({ kind: 'ranks', hex: p.hex, army: by.id, place: p.id, text: `${count(fresh.length, 'joins', 'join')} the ${by.name} from ${p.name}.` });
      return withArmy(withGarrison(s, p.id, got.stay), by.id, { units: inOrder([...by.units, ...fresh]), ...(got.out.some(u => u.since === s.turn) && { left: 0 }) });
    }
    // Rested men set out at once (Eric, Dec 24). Whoever went in this turn has marched already, and waits for the next.
    const tired = got.out.some(u => u.since === s.turn), { state, army } = newArmy(withGarrison(s, p.id, got.stay), s.player, p.hex, tired ? 0 : l.full, got.out.map(({ since: _, ...u }) => u));
    news.add({ kind: 'ranks', hex: p.hex, army: army.id, place: p.id, text: `${count(army.units.length, 'marches', 'march')} out of ${p.name} as the ${army.name}.${tired ? ' It can set out next turn.' : ''}` });
    return state;
  }
  const a = own(o.army);
  if (typeof a === 'string') return a;
  if (o.kind === 'join') {
    const b = own(o.into);
    if (typeof b === 'string') return b;
    if (a.id === b.id) return 'An army cannot join itself.';
    if (a.hex !== b.hex) return `The ${a.name} and the ${b.name} are not in the same place.`;
    const full = tooMany(a.units.length + b.units.length) ?? misled([...b.units, ...a.units]);
    if (full) return full;
    // Together they are as tired as the one that has marched farther.
    const next = withArmy(withoutArmy(s, a.id), b.id, { units: inOrder([...b.units, ...a.units]), left: Math.min(a.left, b.left), ...(a.camp && !b.camp && { camp: a.camp }) });
    news.add({ kind: 'ranks', hex: b.hex, army: b.id, text: `The ${a.name} joins the ${b.name}.${nowUnder(next, b)}` });
    return next;
  }
  const got = pick(a.units, o.units, `in the ${a.name}`);
  if (typeof got === 'string') return got;
  if (o.kind === 'split') {
    if (!got.stay.length) return 'At least one unit has to stay in the army.';
    const wrong = misled(got.stay, unled(a.units)) ?? misled(got.out, unled(a.units));
    if (wrong) return wrong;
    const { state, army } = newArmy(withArmy(s, a.id, { units: got.stay }), a.faction, a.hex, a.left, got.out);
    news.add({ kind: 'ranks', hex: a.hex, army: army.id, text: leaderOf(army) === leaderOf(a)
      ? `${leaderOf(a)} leaves the army with ${army.units.length === 1 ? '1 unit' : `${army.units.length} units`}.${nowUnder(state, a)}`
      : `${count(army.units.length, 'leaves', 'leave')} the ${a.name}. The ${army.name} stands beside it.` });
    return state;
  }
  const p: Place | undefined = l.placeAt.get(a.hex);
  if (!p) return `The ${a.name} is in no town. Only a capital or a town can take a garrison.`;
  if (holderOf(s, p) !== s.player) return `${p.name} is not yours.`;
  const wrong = misled(got.stay, unled(a.units)) ?? crowded(p, [...garrisonOf(s, p.id), ...got.out], garrisonOf(s, p.id));
  if (wrong) return wrong;
  const next = withGarrison(got.stay.length ? withArmy(s, a.id, { units: got.stay }) : withoutArmy(s, a.id), p.id, inOrder([...garrisonOf(s, p.id), ...goneIn(got.out, s.turn)]));
  news.add({ kind: 'ranks', hex: p.hex, army: a.id, place: p.id, text: got.stay.length ? `${count(got.out.length, 'goes', 'go')} from the ${a.name} into the garrison of ${p.name}.${nowUnder(next, a)}` : `The ${a.name} joins the garrison of ${p.name}.` });
  return next;
}
