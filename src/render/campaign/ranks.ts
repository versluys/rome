// What the player can do in the panel with the men in one hex (#297): split an army, join two, put units into a
// place and call them out. A button is offered only when the engine takes the order, which is asked by trying it
// and throwing the answer away. No 3D and no page in here, so it is tested by itself.
import { MARCH_UNIT, type CampaignApi, type CampaignOrder, type CampaignState, type PlaceId } from '../../shared/campaign';
import type { PanelAct } from '../map/army/panel';
import type { OwnArmy, SeenPlace } from './seen';

export interface Offer extends PanelAct { readonly order: Extract<CampaignOrder, { kind: 'split' | 'join' | 'garrison' | 'muster' }> }
export interface Offers { readonly list: readonly Offer[]; /** Why the units he picked can do nothing. What an order does is in its `tip`. */ readonly no?: string }

const refusal = (api: Pick<CampaignApi, 'apply'>, s: CampaignState, order: CampaignOrder): string | null => { const r = api.apply(s, order); return r.ok ? null : r.reason; };

/** With units of an army picked: a new army, or into the place it stands in. With none: together with another army there. */
export function armyOffers(api: Pick<CampaignApi, 'apply'>, s: CampaignState, army: OwnArmy, picked: readonly number[], others: readonly OwnArmy[], place?: SeenPlace): Offers {
  const list: Offer[] = [];
  if (picked.length) {
    const split: Offer['order'] = { kind: 'split', army: army.id, units: picked }, no = refusal(api, s, split);
    if (!no) list.push({ id: 'split', label: 'Split off', order: split, tip: 'The units you picked become an army of their own.' });
    const inside: Offer['order'] = { kind: 'garrison', army: army.id, units: picked }, open = !!place?.mine && !refusal(api, s, inside);
    const all = picked.length === army.units.length;
    if (open) list.push({ id: 'garrison', label: `Into ${place.name}`, order: inside, tip: `${all ? `The whole army goes into ${place.name}` : 'They go inside'} and guard${all ? 's' : ''} it. You can call them out again, and they march the turn after.` });
    return { list, ...(!open && no && { no }) };
  }
  for (const other of others) {
    // The army with the general keeps its name, or else the older one, so men split off and joined again are who they were.
    const led = (a: OwnArmy): boolean => a.units.some(u => u.general), into = led(other) !== led(army) ? (led(other) ? other : army) : other.id < army.id ? other : army, from = into === other ? army : other;
    const order: Offer['order'] = { kind: 'join', army: from.id, into: into.id }, r = api.apply(s, order);
    if (!r.ok) continue;
    // Movement he is about to lose is no explanation: the number stands on the button.
    const left = r.state.armies.find(a => a.id === into.id)?.left ?? army.left, tired = left < army.left;
    list.push({ id: `join:${other.id}`, label: `Join with the ${other.name}${tired ? `, ${(left / MARCH_UNIT).toFixed(1)} movement` : ''}`, order, tip: `The two become one army, the ${into.name}.${tired ? ' It has only the movement of the more tired of the two.' : ''}` });
  }
  return { list };
}

/** With units of a garrison picked: out of the place, as an army. */
export function placeOffers(api: Pick<CampaignApi, 'apply'>, s: CampaignState, place: PlaceId, picked: readonly number[]): Offers {
  if (!picked.length) return { list: [] };
  const order: Offer['order'] = { kind: 'muster', place, units: picked }, no = refusal(api, s, order);
  return no ? { list: [], no } : { list: [{ id: 'muster', label: 'Call out', order, tip: 'They come out as an army and can set out next turn, not in this one.' }] };
}
