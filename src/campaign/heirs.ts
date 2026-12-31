// The heirs in person (Eric, Dec 31, #427): "The main army of the heir should have their name and they should be the general of that army." An heir is
// the general of that name on his side. Other generals die in battle. An heir gets away, because the story still needs all three (pardon,
// exile or prison for a beaten one), and is found again in the nearest city his side holds, with a few of the guard.
import { sidesOf, type CampaignState, type CampaignUnit, type SideId } from '../shared/campaign';
import { aboard, inOrder } from './armies';
import { heirOf, isHeirself } from './commanders';
import { apart, type Land, type Place } from './land';
import type { News } from './news';
import { garrisonOf, holderOf, withGarrison } from './places';
import { HEIR_GUARD } from './rules';

/** The heir who leads this side, with the hex he is in. Nothing on a side without one, or in a save from before #427. */
function find(l: Land, s: CampaignState, f: SideId): { readonly u: CampaignUnit; readonly hex: string } | undefined {
  const it = (us: readonly CampaignUnit[]): CampaignUnit | undefined => us.find(u => isHeirself(s, f, u));
  for (const a of [...s.armies, ...aboard(s)]) { const u = a.faction === f && it(a.units); if (u) return { u, hex: a.hex }; }
  for (const p of l.places) { const u = holderOf(s, p) === f && it(garrisonOf(s, p.id)); if (u) return { u, hex: p.hex }; }
  return undefined;
}

/** After every order, whatever it was that cost an heir his guard: a battle, the sea, or a city that fell. `was` is the state before it. */
export function getAway(l: Land, was: CampaignState, start: CampaignState, news: News): CampaignState {
  let s = start;
  for (const f of sidesOf(s)) {
    if (!heirOf(s, f) || s.out?.[f] !== undefined) continue;
    const old = find(l, was, f);
    if (!old || find(l, s, f)) continue;
    const held = l.places.filter(p => holderOf(s, p) === f), best = (ps: readonly Place[]): Place | undefined => [...ps].sort((a, b) => apart(old.hex, a.hex) - apart(old.hex, b.hex) || (a.id < b.id ? -1 : 1))[0];
    const at = best(held.filter(p => p.kind === 'capital')) ?? best(held);
    if (at) s = withGarrison(s, at.id, inOrder([...garrisonOf(s, at.id), { ...old.u, men: Math.min(old.u.men, HEIR_GUARD) }]));
    if (f === s.player) news.add(at ? { kind: 'general', hex: at.hex, place: at.id, text: `${old.u.name} is in ${at.name} with what is left of the guard.` } : { kind: 'general', hex: old.hex, text: `${old.u.name} has no city left to go to, and has not been seen since.` });
  }
  return s;
}
