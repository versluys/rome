// New generals (Eric, Dec 24: "New generals show up every year or two at the main Capitol"). The same rule for all
// four factions: one comes of age at the seat, with a full guard and for no coin, a year or two after the last.
import { FACTIONS, FACTION_NAMES, type CampaignState, type CampaignUnit } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { aboard, inOrder, isGeneral, typeOf } from './armies';
import { nextGeneral } from './commanders';
import type { Land, Place } from './land';
import type { News } from './news';
import { garrisonOf, holderOf, withGarrison } from './places';
import { roll } from './rng';
import { GENERALS_MOST, GENERAL_TURNS, START_LIST } from './rules';

/** Where he appears: the seat, or the largest capital still held when that is lost. */
function court(l: Land, s: CampaignState, f: FactionCode): Place | undefined {
  const own = l.places.filter(p => p.kind === 'capital' && holderOf(s, p) === f);
  return own.find(p => p.seat && p.home === f) ?? own.reduce<Place | undefined>((a, b) => (a && (a.size ?? 0) >= (b.size ?? 0) ? a : b), undefined);
}
export const generalsOf = (l: Land, s: CampaignState, f: FactionCode): number =>
  [...[...s.armies, ...aboard(s)].filter(a => a.faction === f).map(a => a.units), ...l.places.filter(p => holderOf(s, p) === f).map(p => garrisonOf(s, p.id))].reduce((n, us) => n + us.filter(isGeneral).length, 0);

/** At the start of a turn. The first date of each faction is drawn at the end of the first turn, or of the first turn after an older save was loaded. */
export function comeOfAge(l: Land, start: CampaignState, news: News): CampaignState {
  const [least, most] = GENERAL_TURNS, due: Record<string, number> = { ...start.generals };
  let s = start;
  const draw = (f: FactionCode): void => { const r = roll(s.rng); s = { ...s, rng: r.rng }; due[f] = s.turn + least + (r.value % (most - least + 1)); };
  for (const f of FACTIONS) {
    if (s.out?.[f] !== undefined) continue;
    if (due[f] === undefined) { draw(f); continue; }
    if (due[f]! > s.turn) continue;
    const at = court(l, s, f), t = START_LIST[f].units.find(isGeneral)?.t;
    // With enough of them, or no capital left, he comes as soon as there is room for him.
    if (!at || !t || generalsOf(l, s, f) >= GENERALS_MOST) continue;
    const next = nextGeneral(s, f), unit: CampaignUnit = { id: s.nextId, t, name: next.name, men: typeOf(t).men };
    s = { ...withGarrison(next.state, at.id, inOrder([...garrisonOf(s, at.id), unit])), nextId: s.nextId + 1 };
    if (f === s.player) news.add({ kind: 'general', hex: at.hex, place: at.id, text: `${next.name} of ${FACTION_NAMES[f]} has come of age. He waits in ${at.name} with his guard.` });
    draw(f);
  }
  return { ...s, generals: due as Record<FactionCode, number> };
}
