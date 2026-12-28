// Ships as the player sees them, and what the panel says of them (#316). The twin of seen.ts, roster.ts and ranks.ts for
// fleets and harbors: strings and orders only, no 3D and no page, so it is tested by itself.
// Another faction's fleet comes only from `api.sea.fleets`. The state's own list is read for the player's fleets alone.
// No rule is worked out here: an order is offered when the engine takes it, which is asked by trying it.
import { FACTION_NAMES, type CampaignApi, type CampaignState, type HarborView, type PassageView, type SeaApi, type SeaBattleReport, type SeaOrder, type ShipBuild, type ShipView } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import { joinTips, tipAttr } from '../../ui/tip';
import type { PanelAct, PanelFact, PanelState, PanelTab } from '../map/army/panel';
import { FACTION_COLORS } from '../style/palettes';
import { upper } from './roster';
import { count, called, menOf, unitsOf, type OwnArmy, type SeenUnit } from './seen';

export interface SeenShip { readonly id: number; readonly name: string; readonly t: string; readonly hull: number }
interface Known { readonly id: number; readonly faction: FactionCode; readonly name: string; readonly hex: string; /** The engine's words for how many. */ readonly size: string }
export interface RoughFleet extends Known { readonly detail: 'rough'; readonly mine: false }
export interface CountedFleet extends Known { readonly detail: 'full'; readonly mine: false; readonly ships: readonly SeenShip[]; /** It carries an army. Which one is not told. */ readonly carries: boolean }
export interface OwnFleet extends Known { readonly detail: 'full'; readonly mine: true; readonly ships: readonly SeenShip[]; readonly left: number; readonly goal?: string; readonly army?: { readonly id: number; readonly name: string; readonly units: readonly SeenUnit[] } }
export type SeenFleet = RoughFleet | CountedFleet | OwnFleet;

type Seas = Pick<CampaignApi, 'apply'> & { readonly sea: SeaApi };
const shipsOf = (f: { readonly ships: readonly SeenShip[] }): SeenShip[] => f.ships.map(({ id, name, t, hull }) => ({ id, name, t, hull }));

/** Every fleet the player sees, by id. */
export function lookFleets(sea: Pick<SeaApi, 'fleets'>, s: CampaignState): SeenFleet[] {
  const own = new Map((s.fleets ?? []).filter(f => f.faction === s.player).map(f => [f.id, f]));
  return [...sea.fleets(s)].map(([id, see]): SeenFleet => {
    const known: Known = { id, faction: see.faction, name: see.name, hex: see.hex, size: see.size }, f = own.get(id);
    if (f) return { ...known, detail: 'full', mine: true, ships: shipsOf(f), left: f.left, ...(f.goal && { goal: f.goal }), ...(f.army && { army: { id: f.army.id, name: f.army.name, units: unitsOf(f.army) } }) };
    return see.detail === 'full' && see.fleet ? { ...known, detail: 'full', mine: false, ships: shipsOf(see.fleet), carries: !!see.carries } : { ...known, detail: 'rough', mine: false };
  }).sort((a, b) => a.id - b.id);
}
/** The ship to draw for a fleet: what most of its squadrons are, when he can make them out. */
export function kindOf(f: SeenFleet): string | undefined {
  if (f.detail !== 'full') return undefined;
  const n = new Map<string, number>();
  for (const x of f.ships) n.set(x.t, (n.get(x.t) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** How the ship on the map looks: as whole as the squadrons of its kind are together. One whose squadrons he cannot make out looks whole, or it would tell him. */
export function wearOn(f: SeenFleet): number {
  if (f.detail !== 'full') return 100;
  const t = kindOf(f), of = f.ships.filter(x => x.t === t);
  return of.length ? Math.round(of.reduce((n, x) => n + x.hull, 0) / of.length) : 100;
}

// ---- words ----

export const squadrons = (n: number): string => count(n, 'squadron');
/** "3 squadrons", or the words of a rough sighting. */
export const sizeOf = (f: SeenFleet): string => (f.detail === 'full' ? squadrons(f.ships.length) : f.size || 'a fleet');
/** The tag over a fleet: how many ships, and the men it carries. */
export const fleetTag = (f: SeenFleet): string => `${f.name}\n${sizeOf(f)}${f.mine ? (f.army ? `, ${count(menOf(f.army), 'man', 'men')}` : '') : f.detail === 'full' && f.carries ? ', an army' : ''}`;
export const harborName = (h: Pick<HarborView, 'name'>): string => (/ harbor$/i.test(h.name) ? h.name : `${h.name} harbor`);

/** How hurt a squadron is, in a word. */
export const damage = (x: Pick<SeenShip, 'hull'>): '' | 'Damaged' | 'Wrecked' => (x.hull <= 50 ? 'Wrecked' : x.hull < 90 ? 'Damaged' : '');
const DAMAGE = { Damaged: 'More than a tenth of its hulls are gone.', Wrecked: 'Half of its hulls or more are gone.' } as const;
/** ", 1 wrecked" for a fleet with hurt squadrons, the worst kind only, where there is no room for their cards. */
export const hurt = (ships: readonly SeenShip[]): string => { for (const w of ['Wrecked', 'Damaged'] as const) { const n = ships.filter(x => damage(x) === w).length; if (n) return `, ${n} ${w.toLowerCase()}`; } return ''; };
const MEND = 'In a harbor of your own it is mended a little at the start of every turn.';
export const shipTips = (ships: readonly SeenShip[]): string => joinTips(...(['Damaged', 'Wrecked'] as const).map(w => ships.some(x => damage(x) === w) && `${w}\t${DAMAGE[w]} ${MEND}`));

export const SHIP_ICON = '<svg viewBox="0 0 32 32"><path d="M3 20H29L25 27H7ZM16 20V4M16 5L25 16H16" stroke-linejoin="round"/></svg>';
const esc = (t: string): string => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const colors = (f: FactionCode): string => `--lead:${FACTION_COLORS[f].lead};--on:${FACTION_COLORS[f].ink}`;

/** "Carquinez 2" for the Carquinez Span Galleys 2: the card is narrow, and the whole name is in the tooltip. In a fleet of several kinds the card says the kind instead. */
const shortShip = (x: SeenShip, t: ShipView | undefined, mixed: boolean): string => (!t ? x.name : mixed ? t.label : x.name.replace(` ${t.label}`, ''));
function shipCard(x: SeenShip, types: ReadonlyMap<string, ShipView>, pick: boolean, mixed: boolean): string {
  const word = damage(x), t = types.get(x.t);
  return `<li class="uc${word ? (word === 'Damaged' ? ' hurt' : ' hurt bad') : ''}"${tipAttr(joinTips(`${x.name}\tHulls at ${x.hull} of 100.`, t && ratings(t), word && `${word}\t${DAMAGE[word]} ${MEND}`))}${pick ? ` data-unit="${x.id}" role="button" tabindex="0" aria-pressed="false"` : ''}>`
    + `<span class="ic" aria-hidden="true">${SHIP_ICON}</span><span class="nm">${esc(shortShip(x, t, mixed))}</span><span class="ct"><b>${x.hull}</b>%</span><span class="bar" aria-hidden="true"><i style="width:${Math.max(4, x.hull)}%"></i></span><span class="wd">${word}</span></li>`;
}
/** The squadrons of a fleet he can count, as cards. `pick`: he can pick them, to split them off. */
export const fleetCards = (f: SeenFleet, types: ReadonlyMap<string, ShipView>, pick = false): string | undefined => (f.detail === 'full' ? `<ul ${pick ? 'role="group"' : 'tabindex="0"'} aria-label="Squadrons of the ${esc(f.name)}" style="${colors(f.faction)}">${f.ships.map(x => shipCard(x, types, pick, f.ships.some(y => y.t !== x.t))).join('')}</ul>` : undefined);

/** The panel for a fleet that is not his. */
export function inspectFleet(f: SeenFleet, types: ReadonlyMap<string, ShipView>): PanelState {
  const under = `under ${FACTION_NAMES[f.faction]}`;
  if (f.detail !== 'full') return { name: f.name, note: under, facts: [{ text: upper(sizeOf(f)), tip: 'Its ships cannot be made out yet. Bring a fleet or an army closer to count them.' }], lines: [] };
  return { name: f.name, note: `${under}, ${sizeOf(f)}`, facts: !f.mine && f.carries ? [{ text: 'An army aboard', tip: 'You cannot see from here which one it is.' }] : [], roster: fleetCards(f, types)!, lines: [], help: shipTips(f.ships) };
}

// ---- harbors ----

/** The four ratings, and what each is good for (src/campaign/seabattle.ts). */
const RATINGS: readonly (readonly [key: 'hull' | 'speed' | 'ram' | 'marines', label: string, tip: string])[] = [
  ['hull', 'Hull', 'How much a ship takes before the ram sinks it.'],
  ['speed', 'Speed', 'A fast ship strikes more often and is struck less. A fleet that is faster and much weaker slips away from an attack. A fleet is as fast as its slowest squadron.'],
  ['ram', 'Ram', 'The first blow of a battle, before anybody comes aboard. It counts for less after that.'],
  ['marines', 'Marines', 'The fight on deck, from the second round on, and how well a ship holds off the men of the other.'],
];
export const RATING_TIPS = joinTips('The four ratings run from 1, poor, to 10, best.', ...RATINGS.map(([, label, tip]) => `${label}\t${tip}`));
export const ratings = (t: ShipView): string => `${t.label}\t${RATINGS.map(([k, label]) => `${label} ${t[k]}`).join(', ')}.`;
const inTurns = (n: number): string => (n <= 1 ? 'next turn' : `in ${n} turns`);

/** "860 coin, 12 bronze, 120 men": what a squadron costs, in the words of the city panel for soldiers. */
const cost = (o: ShipView): string => `${o.coin} coin, ${o.bronze ? `${o.bronze} bronze, ` : ''}${o.men} men`;
const BRONZE = 'The bronze is taken out of the stores here, and then out of those of your nearest cities that your own land joins to this one.';
/** One kind of ship as a card: what it is good at, and what it costs. */
function offerCard(o: ShipView): string {
  const bar = ([k, label, tip]: (typeof RATINGS)[number]): string => `<span class="rt"${tipAttr(`${label} ${o[k]} of 10\t${tip}`)}><span>${label}</span><i aria-hidden="true"><b style="width:${o[k] * 10}%"></b></i><em>${o[k]}</em></span>`;
  return `<li class="yc"><span class="hd"><span class="ic" aria-hidden="true">${SHIP_ICON}</span><b>${esc(o.label)}</b></span><span class="pr">${cost(o)}, ${count(o.turns, 'turn')}</span><span class="pr">Carries ${o.carries} men, eats ${o.grain} grain a turn</span><span class="rts">${RATINGS.map(bar).join('')}</span></li>`;
}

const MOUTH = 'Whoever holds this harbor decides who sails through. Only the fleets of its holder pass.';
/** A mouth in a line of the hex card. */
export const passageRow = (p: PassageView): [string, string, string] => ['Passage', `${upper(p.name)}, held by ${FACTION_NAMES[p.holder]}`, MOUTH];

export interface HarborWords { readonly state: PanelState; /** Orders by the id of their button. */ readonly orders: ReadonlyMap<string, SeaOrder> }
/** The panel of a harbor: who holds it, and in one of his own what it builds. */
export function harborWords(h: HarborView, s: CampaignState, passage: PassageView | undefined): HarborWords {
  const orders = new Map<string, SeaOrder>(), acts: PanelAct[] = [], lines: string[] = [], mine = h.faction === s.player, facts: PanelFact[] = [];
  const stocks = (b: ShipBuild): PanelFact => ({ text: `${b.name} afloat ${inTurns(b.ready - s.turn)}`, tip: 'On the stocks. It is lost if the harbor is taken before it is done.' });
  facts.push(...(h.building ?? []).map(stocks));
  if (passage) facts.push({ text: `Holds ${passage.name}`, tip: MOUTH });
  for (const o of h.offers ?? []) {
    if (o.ok !== true) { lines.push(`No ${o.label}: ${o.ok[0]!.toLowerCase()}${o.ok.slice(1)}`); continue; }
    facts.push({ text: `${o.label}: ${cost(o)}, ${count(o.turns, 'turn')}`, mini: true });
    const id = `build:${o.t}`;
    orders.set(id, { kind: 'build', harbor: h.id, t: o.t });
    acts.push({ id, label: `Build ${o.label}`, small: true, ...(!acts.length && { main: true }), tip: `One squadron for ${o.coin} coin${o.bronze ? `, ${o.bronze} bronze` : ''} and ${o.men} men. It is afloat here ${inTurns(o.turns)}, and joins a fleet of yours that lies in the harbor.${o.bronze ? ` ${BRONZE}` : ''}` });
  }
  if (h.from && h.offers?.length) facts.push({ text: `Shipwrights of ${FACTION_NAMES[h.from]}`, tip: 'A harbor builds the ships of its own people, whoever holds it. Your fleet sails them in your colors. Men and bronze that are missing here come by ship from your other harbors.' });
  if (mine && !h.offers?.length) lines.push('Nobody here knows how to build warships.');
  const all = h.offers ?? [], busy = h.building?.length ?? 0;
  return { orders, state: {
    name: harborName(h), note: `held by ${FACTION_NAMES[h.faction]}`, facts: [...facts, ...(mine && all.length ? [{ text: busy ? `${busy} of ${h.slots} slips in use` : `Room to build ${h.slots}`, tip: `This harbor builds ${count(h.slots, 'squadron')} at a time. A better harbor builds more.`, more: true as const }] : [])],
    lines, ...(all.length && { roster: `<ul class="yard" tabindex="0" aria-label="Ships this harbor builds" style="${colors(h.faction)}">${all.map(offerCard).join('')}</ul>` }),
    help: mine ? joinTips(`Ships are paid for at once: coin from your treasury, ${all.some(o => o.bronze) ? 'bronze from your stores, ' : ''}and men from the region.`, all.length > 0 && RATING_TIPS) : 'A harbor belongs to whoever holds its town, or else its region.', acts } };
}

// ---- orders ----

export interface SeaOffer extends PanelAct { readonly order: SeaOrder }
export interface SeaOffers { readonly list: readonly SeaOffer[]; readonly no: readonly string[] }
const refusal = (api: Pick<CampaignApi, 'apply'>, s: CampaignState, order: SeaOrder): string | null => { const r = api.apply(s, order); return r.ok ? null : r.reason; };

/** An army on its way aboard a fleet: the order, and how many of its men go. `why`: it cannot, and nor can a part of it. */
export type Boarding = { readonly order: SeaOrder; readonly men: number; readonly of: number; /** Who goes, when not everybody does. */ readonly part?: readonly SeenUnit[]; /** Too little of this turn is left. */ readonly waits: boolean } | { readonly order?: undefined; readonly why: string };
/**
 * What becomes of an army that is to board a fleet, in the same hex or another. All of it goes, or the units he `picked`. When
 * they do not all find room, as many go as do, the general first, so that one press is enough for an army of any size (Eric, Dec 25).
 */
export function boardPlan(api: Pick<CampaignApi, 'apply'>, s: CampaignState, a: Pick<OwnArmy, 'id' | 'units'>, f: OwnFleet, room: number, picked: ReadonlySet<number> = new Set()): Boarding {
  const chosen = a.units.filter(u => picked.has(u.id)), want = chosen.length ? chosen : a.units, sum = (us: readonly SeenUnit[]): number => us.reduce((n, u) => n + u.men, 0);
  const go = (us: readonly SeenUnit[]): Boarding => {
    const all = us.length === a.units.length, order: SeaOrder = { kind: 'embark', army: a.id, fleet: f.id, ...(!all && { units: us.map(u => u.id) }) }, r = api.apply(s, order);
    return r.ok ? { order, men: sum(us), of: sum(a.units), ...(!all && { part: us }), waits: r.state.armies.some(x => x.boards === f.id && x.hex === f.hex && !x.goal && !s.armies.some(y => y.id === x.id && y.boards === f.id)) } : { why: r.reason };
  };
  const first = go(want);
  if (first.order || chosen.length) return first;
  let free = room - (f.army ? sum(f.army.units as readonly SeenUnit[]) : 0);
  const fit = want.filter(u => u.men <= free && ((free -= u.men), true));
  if (fit.length === want.length) return first;
  // An army has a most of units, as a fleet has of men: then the last of them stay. When not even one can go, it is not for want of room.
  if (!fit.length || !go(fit.slice(0, 1)).order) return fit.length ? go(fit.slice(0, 1)) : first;
  for (;; fit.pop()) { const part = go(fit); if (part.order) return part; }
}
export const boardTip = (b: Extract<Boarding, { men: number }>, f: { readonly name: string }): string => `${b.part ? `${b.part.map(u => u.name).join(', ')} go aboard, and the others stay here as an army of their own.` : 'The whole army goes aboard and sails with the fleet.'} They can go ashore again wherever the ${f.name} lies, or right beside it.`;

/** Armies and the fleets in their hex: who can go aboard. `from`: the panel is the fleet's, so the army is named. */
export function boardOffers(api: Pick<CampaignApi, 'apply'>, s: CampaignState, armies: readonly (Pick<OwnArmy, 'id' | 'name' | 'units'>)[], fleets: readonly OwnFleet[], from: 'army' | 'fleet', roomOn: (f: OwnFleet) => number, picked?: ReadonlySet<number>): SeaOffers {
  const list: SeaOffer[] = [], no: string[] = [];
  for (const f of fleets) for (const a of armies) {
    if (s.armies.some(x => x.id === a.id && x.boards === f.id)) continue; // it waits for its turn, and the panel says so
    const b = boardPlan(api, s, a, f, roomOn(f), picked);
    if (!b.order) { no.push(b.why); continue; }
    const who = b.part ? count(b.men, 'man', 'men') : called(a.name), what = from === 'fleet' ? `Take ${who} aboard` : fleets.length > 1 ? `${b.part ? `${upper(who)} aboard` : 'Go aboard'} the ${f.name}` : b.part ? `Send ${who} aboard` : 'Go aboard';
    list.push({ id: `embark:${a.id}:${f.id}`, order: b.order, small: true, ...(!list.length && { main: true as const }), label: `${what}${b.waits ? ' next turn' : ''}`, tip: boardTip(b, f) });
    if (b.part && !picked?.size) no.push(`${from === 'fleet' ? upper(called(a.name)) : 'This army'} has ${b.of.toLocaleString('en-US')} men, and ${b.men.toLocaleString('en-US')} find room${from === 'army' ? '. Pick units to choose who goes' : ''}.`);
  }
  return { list, no };
}

/** With squadrons of a fleet picked: a fleet of their own, or why not (#319). */
export function splitOffers(api: Pick<CampaignApi, 'apply'>, s: CampaignState, f: OwnFleet, picked: readonly number[]): SeaOffers {
  if (!picked.length) return { list: [], no: [] };
  const order: SeaOrder = { kind: 'detach', fleet: f.id, ships: picked }, why = refusal(api, s, order);
  return why ? { list: [], no: [why] } : { list: [{ id: 'detach', label: 'Split off', order, tip: `The squadrons you picked become a fleet of their own, with the movement this one has left.${f.army ? ` The ${f.army.name} stays aboard the ${f.name}.` : ''}` }], no: [] };
}

/** The hexes where the army aboard can go ashore now, out of those the fleet can put it in, and why not when there are none. `near`: its own hex first. */
export function shores(api: Pick<CampaignApi, 'apply'>, s: CampaignState, fleet: number, near: readonly string[]): { readonly hexes: readonly string[]; readonly no?: string } {
  const all = near.map(to => ({ to, why: refusal(api, s, { kind: 'land', fleet, to }) })), hexes = all.filter(x => !x.why).map(x => x.to);
  return { hexes, ...(!hexes.length && all[0]?.why && { no: all[0].why }) };
}

/** The state with no fleet in it that he cannot see, so that trying an order on it tells him nothing new. */
export const seaInSight = (sea: Pick<SeaApi, 'fleets'>, s: CampaignState): CampaignState => { const seen = sea.fleets(s); return s.fleets ? { ...s, fleets: s.fleets.filter(f => seen.has(f.id)) } : s; };

export type SeaAim = 'fights' | 'flees' | 'unsure' | 'later';
/** What becomes of an attack on a fleet he sees. Of one seen only roughly the engine is not asked, because the answer would tell him its size. */
export function seaAim(api: Seas, s: CampaignState, own: OwnFleet, foe: SeenFleet, now: boolean): SeaAim {
  if (!now) return 'later';
  if (foe.detail !== 'full') return 'unsure';
  const r = api.apply(seaInSight(api.sea, s), { kind: 'sail', fleet: own.id, to: foe.hex });
  // A battle of his waits for him in the state, and no event says so (#379).
  return !r.ok ? 'unsure' : r.state.seaBattle ? 'fights' : 'flees';
}
export function seaAimWords(own: OwnFleet, foe: SeenFleet, aim: SeaAim): { title: string; go: string; facts: PanelFact[] } {
  const odds: PanelFact = { text: `${squadrons(own.ships.length)} against ${foe.detail === 'full' ? foe.ships.length : sizeOf(foe)}`, ...(foe.detail === 'rough' && { tip: 'As far as you can tell from here. Come closer to count them.' }) };
  return { title: `${aim === 'flees' ? 'Chase' : 'Attack'} the ${foe.name}`, go: aim === 'later' ? 'Sail up' : aim === 'flees' ? 'Chase' : 'Attack', facts: [odds,
    aim === 'fights' ? { text: 'Will fight', tip: 'You can fight the battle yourself or have it settled. Men aboard a ship that sinks drown.' } : aim === 'flees' ? { text: 'Will slip away', tip: 'It is faster than your fleet and much weaker, so expect no battle.' }
      : aim === 'later' ? { text: 'Out of reach this turn', tip: 'Your fleet sails toward it and stops there. Give the order again next turn.' } : { text: 'May fight or slip away', tip: 'A fleet that is faster and much weaker slips away. Another gives battle, and you can fight it yourself or have it settled.' }] };
}

// ---- after a battle ----

export interface SeaReport { readonly title: string; /** How it was fought, when it was not settled. */ readonly how: string; readonly sides: readonly { readonly name: string; readonly faction: FactionCode; readonly won: boolean; readonly ships: string; readonly prizes: string; readonly drowned: string }[] }
/** A sea battle in a few plain words, for the card over the place where it was. */
export function reportWords(b: SeaBattleReport): SeaReport {
  const side = (i: 0 | 1) => { const x = b.sides[i]; return { name: `${x.name}`, faction: x.faction, won: b.winner === i, ships: x.sunk ? `${x.sunk} of ${squadrons(x.ships)} lost` : `No squadron lost of ${x.ships}`, prizes: x.prizes ? `${squadrons(x.prizes)} captured` : '', drowned: x.drowned ? `${count(x.drowned, 'man', 'men')} drowned` : '' }; };
  return { title: b.winner === -1 ? 'Nobody wins at sea' : `The ${b.sides[b.winner].name} wins`, how: b.played ? 'You fought it' : '', sides: [side(0), side(1)] };
}

/** Fleets and the harbor in a hex, as tabs beside those of the armies and the place. */
export const seaTabs = (fleets: readonly SeenFleet[], harbor: HarborView | undefined, on: { readonly fleet?: number; readonly harbor?: string }): PanelTab[] => [
  ...fleets.map((f): PanelTab => ({ id: `f:${f.id}`, label: `${f.name}, ${f.detail === 'full' ? f.ships.length : 'at sea'}`, on: f.id === on.fleet })),
  ...(harbor ? [{ id: `h:${harbor.id}`, label: 'Harbor', on: harbor.id === on.harbor }] : [])];

export const SEA_CSS = `
#mapRoot.play .yard .yc{box-sizing:border-box;flex:none;width:330px;margin:0;padding:8px 10px;display:grid;gap:3px;border:1px solid #0E1016;border-radius:3px;background:var(--r-fill);box-shadow:var(--r-sh);color:var(--text)}
#mapRoot.play .yc .hd{display:flex;align-items:center;gap:8px;font:700 17px/1.2 Cinzel,Georgia,serif;color:var(--gold)}
#mapRoot.play .yc .ic{width:30px;height:26px;display:flex;align-items:center;justify-content:center;border-radius:3px;background:var(--lead)}
#mapRoot.play .yc svg{width:22px;height:22px;stroke:var(--on);fill:none;stroke-width:2.4;stroke-linecap:round}
#mapRoot.play .yc .pr{font-size:16px;line-height:20px}
#mapRoot.play .yc .rts{display:grid;grid-template-columns:1fr 1fr;gap:3px 16px;margin-top:3px}
#mapRoot.play .yc .rt{display:grid;grid-template-columns:58px 1fr 18px;align-items:center;gap:6px;font-size:15px;line-height:18px}
#mapRoot.play .yc .rt i{display:block;height:8px;border:1px solid #4A526A;border-radius:2px;box-sizing:border-box;background:#101218}
#mapRoot.play .yc .rt b{display:block;height:100%;background:linear-gradient(var(--light),var(--gold))}
#mapRoot.play .yc .rt em{font-style:normal;font-weight:700;text-align:right}
@media (max-height:500px){
  #mapRoot.play .yard .yc{width:auto;padding:4px 8px;grid-template-columns:auto auto;column-gap:14px;row-gap:0}
  #mapRoot.play .yc .hd{font-size:15px;gap:6px}
  #mapRoot.play .yc .ic{width:22px;height:18px}
  #mapRoot.play .yc svg{width:16px;height:16px}
  #mapRoot.play .yc .pr{font-size:14px;line-height:17px;grid-column:1}
  #mapRoot.play .yc .rts{grid-column:2;grid-row:1/4;gap:0 12px;margin:0;align-content:center}
  #mapRoot.play .yc .rt{grid-template-columns:52px 40px 16px;font-size:14px;line-height:18px;gap:4px}
}
`;
