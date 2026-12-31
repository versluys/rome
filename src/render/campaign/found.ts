// Founding a town (#316): what the panels say of a harbor that has none, the pick of men who settle there, and the towns of
// this campaign as the map draws them. Whether it can be done, what it costs and how long it takes is all in the engine's
// `SiteView`, and why not is in the engine's words. Strings and orders only, no 3D and no page, so it is tested by itself.
import { TYPES } from '../../data/units';
import { FACTION_NAMES, type CampaignApi, type CampaignEvent, type CampaignOrder, type CampaignState, type SiteView, peopleOf } from '../../shared/campaign';
import { joinTips } from '../../ui/tip';
import type { PanelAct, PanelFact, PanelState } from '../map/army/panel';
import type { Row } from '../map/holdings';
import type { NewTown } from '../map/settlements/works';
import { shortName } from './roster';
import { called, count, menOf, type OwnArmy, type SeenUnit } from './seen';

export type FoundOrder = Extract<CampaignOrder, { kind: 'found' }>;
type Offer = NonNullable<SiteView['offer']>;

/** The harbors he knows where a town can be founded or is being built, by hex. */
export const sitesAt = (api: Pick<CampaignApi, 'sites'>, s: CampaignState): ReadonlyMap<string, SiteView> => new Map((api.sites?.(s) ?? []).map(x => [x.hex, x]));
/** The towns of this campaign that he knows of, those that stand and those he sees being built. */
export function newTowns(api: Pick<CampaignApi, 'sites' | 'places'>, s: CampaignState): NewTown[] {
  if (!s.founded) return [];
  return [
    ...[...api.places(s).values()].flatMap((p): NewTown[] => (p.founded ? [{ id: p.id.slice(p.id.indexOf(':') + 1), name: p.name, hex: p.hex, region: p.region, by: peopleOf(p.faction), size: p.size ?? 1 }] : [])),
    ...(api.sites?.(s) ?? []).flatMap((x): NewTown[] => (x.building ? [{ id: x.id, name: x.name, hex: x.hex, region: x.region, by: peopleOf(x.building.by), size: 1, turns: x.building.turns }] : [])),
  ];
}
/** The same while the news of an order is told: only the town that this news is about has changed. One that was burnt down smokes until the next order. */
export function townTold(shown: readonly NewTown[], after: readonly NewTown[], e: CampaignEvent): readonly NewTown[] {
  const was = shown.find(t => t.hex === e.hex), now = after.find(t => t.hex === e.hex), rest = shown.filter(t => t !== was);
  if (e.town === 'lost') return was ? [...rest, { ...was, burnt: true }] : shown;
  return now ? [...rest, now] : rest;
}

const turns = (n: number): string => count(n, 'turn');
const range = ({ men: [least, most] }: Offer): string => `${least} to ${most} men`;
const cost = (o: Offer): string => `${o.coin.toLocaleString('en-US')} coin`;
/** The whole of it, for the tooltips. */
const HOW = (o: Offer): string => `Land men here, or march them here. ${range(o)[0]!.toUpperCase()}${range(o).slice(1)} put down their arms and stay for good, in whole units. A general and his guard never settle. It takes ${cost(o)}, paid at once, and the town stands ${turns(o.turns)} later. An enemy army that comes there before then destroys it.`;
const GIVES = 'A small town with its harbor: some coin every turn, and a foothold you can put men into.';
const GUARD = 'An enemy army that comes here before it stands destroys it, and the coin and the settlers are lost. An army of yours that stands here guards it.';

/** The way to the pick of settlers. It is there even when it cannot be done, and then says why. */
export const FOUND_ACT = 'found', SETTLE_ACT = 'settle', LEAVE_ACT = 'unsettle';
export function foundAct(site: SiteView | undefined, army: number, main: boolean): PanelAct[] {
  const o = site?.offer, a = o?.armies.find(x => x.army === army);
  if (!o || !a) return [];
  return [{ id: `${FOUND_ACT}:${army}`, label: 'Found a town', small: true, ...(a.ok === true && main && { main: true }), tip: joinTips(a.ok !== true && `Not now\t${a.ok}`, `Found a town\t${HOW(o)}`, `What you get\t${GIVES}`) }];
}
/** For the panel of an army that stands where a town is being built. */
export const guardFacts = (site: SiteView | undefined, me: CampaignState['player']): PanelFact[] => (site?.building ? [built(site, me)] : []);
const built = (site: SiteView, me: CampaignState['player']): PanelFact => { const { by, turns: n } = site.building!, mine = by === me; return { text: `${site.name} stands in ${turns(n)}`, tip: mine ? GUARD : `${FACTION_NAMES[by]} is building a town here. An army of yours that marches in destroys it.` }; };

/** What the panel of the harbor there says besides. `where`: an army of his there, and his button. */
export function harborSite(site: SiteView | undefined, me: CampaignState['player']): { readonly facts: PanelFact[]; readonly lines: string[]; readonly acts: PanelAct[] } {
  if (site?.building) return { facts: [{ ...built(site, me), text: `${site.building.by === me ? '' : `${FACTION_NAMES[site.building.by]}: `}${built(site, me).text}` }], lines: [], acts: [] };
  const o = site?.offer;
  if (!o) return { facts: [], lines: [], acts: [] };
  const here = o.armies.find(a => a.ok === true) ?? o.armies[0];
  return {
    facts: [{ text: 'A town can be founded here', tip: joinTips(HOW(o), GIVES) }, { text: `Bring ${range(o)} and ${cost(o)}`, tip: 'The men stay for good.' }, { text: `Stands ${turns(o.turns)} later`, tip: GUARD, more: true }],
    lines: here && here.ok !== true ? [here.ok] : [], acts: here?.ok === true ? foundAct(site, here.army, true) : [],
  };
}
/** For a fleet that lies there with men of his aboard. */
export const landFacts = (site: SiteView | undefined): PanelFact[] => (site?.offer ? [{ text: 'A town can be founded here', tip: joinTips('Bring the army ashore first.', HOW(site.offer), GIVES) }] : []);
/** Lines for the card of the hex. */
export function siteRows(site: SiteView | undefined): Row[] {
  if (site?.building) return [['New town', `${site.name}, ${turns(site.building.turns)} to go`, `${FACTION_NAMES[site.building.by]} is building it.`]];
  return site?.offer ? [['New town', 'Possible here', HOW(site.offer)]] : [];
}

/** What a man of a unit is worth, against one of the plainest foot. */
const worth = (kind: string): number => VALUE.get(kind) ?? 1;
const VALUE = new Map(Object.values(TYPES as Readonly<Record<string, { readonly label: string; readonly val: number }>>).map(t => [t.label, t.val] as const));
/**
 * Who stays, before he has picked anybody: the units among those that may settle whose men are least missed, and enough of
 * them. Few men count, and so does how good they are, so 60 archers go before 80 of the heavy foot.
 */
export function pickSettlers(units: readonly SeenUnit[], able: readonly number[], [least, most]: readonly [number, number]): number[] {
  // The cheapest pick for each number of men, built up one unit at a time.
  const best = new Map<number, { readonly loss: number; readonly ids: readonly number[] }>([[0, { loss: 0, ids: [] }]]);
  for (const u of units.filter(x => able.includes(x.id) && !x.general)) for (const [n, b] of [...best]) {
    const men = n + u.men, loss = b.loss + u.men * worth(u.kind), old = best.get(men);
    if (men <= most && (!old || loss < old.loss)) best.set(men, { loss, ids: [...b.ids, u.id] });
  }
  const [, pick] = [...best].filter(([n]) => n >= least).sort(([a, x], [b, y]) => x.loss - y.loss || a - b)[0] ?? [];
  return [...(pick?.ids ?? [])];
}

/** The panel while he picks who stays. `first`: the cards that come first, because they were picked for him. `order`: what the gold button does. Missing while the engine would refuse it. */
export function foundWords(api: Pick<CampaignApi, 'apply'>, s: CampaignState, site: SiteView, army: OwnArmy, picks: ReadonlySet<number>, touch: boolean, first: readonly number[] = []): { readonly state: PanelState; readonly able: readonly SeenUnit[]; readonly order?: FoundOrder } {
  const o = site.offer!, a = o.armies.find(x => x.army === army.id)!, able = a.ok === true ? army.units.filter(u => a.units.includes(u.id)).sort((x, y) => Number(first.includes(y.id)) - Number(first.includes(x.id))) : [], leave: PanelAct = { id: LEAVE_ACT, label: 'Cancel', small: true };
  const price: PanelFact[] = [{ text: cost(o), tip: `Paid at once. You have ${(s.economy!.treasury[s.player]?.coin ?? 0).toLocaleString('en-US')}.` }, { text: `Stands in ${turns(o.turns)}`, tip: GUARD }];
  if (a.ok !== true) return { able, state: { name: shortName(army), title: `Not yet: ${site.name}`, asks: true, facts: [{ text: `Takes ${range(o)}` }, ...price], lines: [a.ok], blocked: true, acts: [leave] } };
  const mine = able.filter(u => picks.has(u.id)), men = menOf({ units: mine }), [least, most] = o.men, fits = men >= least && men <= most;
  const order: FoundOrder = { kind: 'found', army: army.id, settlers: mine.map(u => u.id) }, r = api.apply(s, order), whole = mine.length === army.units.length;
  // With nobody picked there is nothing to refuse yet: the numbers say what is wanted.
  const says = r.ok ? `${whole ? `All of ${called(army.name)}'s men stay` : `${count(men, 'man', 'men')} stay`} here for good. They are soldiers no more.` : mine.length ? r.reason : 'Pick who stays here for good.';
  return {
    able, ...(r.ok && { order }),
    state: {
      name: shortName(army), title: `Found ${site.name}`, asks: true, picked: picks, lines: [says], blocked: !r.ok,
      facts: [{ text: `${men} of ${least} to ${most} men`, tip: `Whole units, ${least} men at the least and ${most} at the most.`, ...(!fits && { bad: true as const }) }, ...price],
      help: joinTips(`${touch ? 'Tap' : 'Click'} units to pick who settles. Your general and his guard are not among them.`, GIVES),
      acts: [...(r.ok ? [{ id: SETTLE_ACT, label: `Found ${site.name}`, main: true, small: true, tip: `The men stay for good, and ${cost(o)} are paid now.` } as const] : []), leave],
    },
  };
}
