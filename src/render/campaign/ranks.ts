// What the player can do in the panel with the men in one hex (#297): split an army, join two, put units into a
// place and call them out, and the order to hold (#301). A button is offered only when the engine takes the order, which is asked by trying it
// and throwing the answer away. No 3D and no page in here, so it is tested by itself.
import { MARCH_UNIT, type CampaignApi, type CampaignOrder, type CampaignState, type PlaceId } from '../../shared/campaign';
import type { PanelAct } from '../map/army/panel';
import { upper } from './roster';
import { called, type OwnArmy, type SeenPlace } from './seen';

export interface Offer extends PanelAct { readonly order: Extract<CampaignOrder, { kind: 'split' | 'join' | 'garrison' | 'muster' | 'stand' }> }
export interface Offers { readonly list: readonly Offer[]; /** Why the units he picked can do nothing, or why an army beside this one cannot join it. What an order does is in its `tip`. */ readonly no?: string }

const refusal = (api: Pick<CampaignApi, 'apply'>, s: CampaignState, order: CampaignOrder): string | null => { const r = api.apply(s, order); return r.ok ? null : r.reason; };

/** What it means to hold, for the tooltips of the button and of the word on the panel (#301). */
export const HOLD = 'He does not run from an army far bigger. His men fight until half of them are dead, and may break after that. A march or an attack ends it. In a city of your own every army does this without an order, and so does every garrison.';
/** What a narrow pass does for whoever is attacked in it (#229). */
export const NARROWS = 'In this narrow pass a few can hold many. If he is attacked, his foot holds the gap and his archers and skirmishers stand on the ledges above it.';
/** Hold, or the way back. In a city of his own there is nothing to order: he holds it anyway. */
function holdOffer(api: Pick<CampaignApi, 'apply'>, s: CampaignState, army: OwnArmy, place?: SeenPlace): Offer[] {
  const order: Offer['order'] = { kind: 'stand', army: army.id, on: !army.stand };
  if ((place?.mine && order.on) || refusal(api, s, order)) return [];
  return [{ id: 'hold', label: order.on ? 'Hold' : 'Stop holding', order, small: true, tip: order.on ? `${HOLD}${army.goal ? ' The march he is on is called off.' : ''}` : 'He is free to run again from an army far bigger.' }];
}

/** With units of an army picked: a new army, or into the place it stands in. With none: together with another army there. */
export function armyOffers(api: Pick<CampaignApi, 'apply'>, s: CampaignState, army: OwnArmy, picked: readonly number[], others: readonly OwnArmy[], place?: SeenPlace): Offers {
  const list: Offer[] = [];
  let full = '';
  if (picked.length) {
    const split: Offer['order'] = { kind: 'split', army: army.id, units: picked }, no = refusal(api, s, split);
    if (!no) list.push({ id: 'split', label: 'Split off', order: split, tip: 'The units you picked become an army of their own.' });
    const inside: Offer['order'] = { kind: 'garrison', army: army.id, units: picked }, shut = place?.mine ? refusal(api, s, inside) : null, open = !!place?.mine && !shut;
    const all = picked.length === army.units.length;
    if (open) list.push({ id: 'garrison', label: `Into ${place.name}`, order: inside, tip: `${all ? `The whole army goes into ${place.name}` : 'They go inside'} and guard${all ? 's' : ''} it. You can send them out again, and they march the turn after.` });
    const why = shut ?? no; // in his own city its reason comes first: that is where these men were to go
    return { list, ...(!open && why && { no: why }) };
  }
  list.push(...holdOffer(api, s, army, place));
  for (const other of others) {
    // The army with the general keeps its name, or else the older one, so men split off and joined again are who they were.
    const general = (a: OwnArmy): boolean => a.units.some(u => u.general), into = general(other) !== general(army) ? (general(other) ? other : army) : other.id < army.id ? other : army, from = into === other ? army : other;
    const order: Offer['order'] = { kind: 'join', army: from.id, into: into.id }, r = api.apply(s, order);
    if (!r.ok) { full ||= `${upper(called(other.name))} cannot join: ${r.reason[0]!.toLowerCase()}${r.reason.slice(1)}`; continue; }
    // Movement he is about to lose is no explanation: the number stands on the button.
    const left = r.state.armies.find(a => a.id === into.id)?.left ?? army.left, tired = left < army.left;
    list.push({ id: `join:${other.id}`, label: `Join with ${called(other.name)}${tired ? `, ${(left / MARCH_UNIT).toFixed(1)} movement` : ''}`, order, tip: `The two become one army under ${called(into.name)}.${tired ? ' It has only the movement of the more tired of the two.' : ''}` });
  }
  return { list, ...(full && { no: full }) };
}

/** With units of a garrison picked: out of the place, as an army. */
export function placeOffers(api: Pick<CampaignApi, 'apply'>, s: CampaignState, place: PlaceId, picked: readonly number[]): Offers {
  if (!picked.length) return { list: [] };
  const order: Offer['order'] = { kind: 'muster', place, units: picked }, no = refusal(api, s, order);
  return no ? { list: [], no } : { list: [{ id: 'muster', label: 'Send out', order, tip: 'They stand on the map as an army of their own. Rested men can march at once, and men who went in this turn march next turn. Without a general a captain leads them.' }] };
}
