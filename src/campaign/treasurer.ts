// How a steward keeps house for a faction nobody plays (#306): the same coin, grain and men as the player, and the
// same functions. When the turn ends, before the books are closed:
//   1. He buys grain when the store would not last two turns, and sends men home when he cannot.
//   2. He sets taxes by what he is short of: high for want of coin, low when he has plenty.
//   3. He lays down warships while the player has some (admirals.ts).
//   4. He makes up losses, fills empty garrisons, and trains what his two armies have lost, then one more army. While he has
//      a war aim (#342) he raises more, first where the armies meet. Then, or with a full treasury, he may spend more on their bread.
//   5. While he has a general without one, he trains his elite in a city with a forge of level 2 (#359).
//   6. With coin left over he builds up again what a capital of his lost when it was taken (#352), and arms his men (#359, armory.ts).
//   7. With a full treasury he paves the road between his seat and his border post, one stretch at a time (#306, paving.ts).
// He raises nobody he could not go on feeding. Nothing of it is told to the player.
import { sidesOf, type CampaignState, type CampaignUnit, type SideId } from '../shared/campaign';
import { layDown } from './admirals';
import { costOf, isGeneral, kitPercent, typeOf } from './armies';
import { armory } from './armory';
import { rebuild, teaches } from './buildings';
import { books, change, eats, granary, held, mostMen, pay, priceOf } from './economy';
import { eliteOf, elitesOf, isElite } from './elites';
import { generalsOf } from './generals';
import type { Land, Place } from './land';
import { metalFor } from './metal';
import { pavesOn } from './paving';
import { garrisonOf } from './places';
import { besieged, canTrain, dismiss, refill, roster, train } from './recruit';
import { AIM_FEED_PERCENT, GARRISON_KINDS, SECOND_ARMY, STEWARD_COIN, STEWARD_FEED_PERCENT } from './rules';
import { garrisonSize } from './start';
import { postsOf, purseOf, staysHome, taxOf } from './sides';
import { listOf } from './story';

/** Grain short in a turn once everybody in training eats too. Below 0 when some is left over. */
function deficit(l: Land, s: CampaignState, f: SideId): number {
  const b = books(l, s, f), mine = new Set(held(l, s, f).map(p => p.id));
  return b.armies + b.ships + b.inside - b.farms + s.economy!.training.filter(t => mine.has(t.place)).reduce((n, t) => n + costOf(t.t).grain, 0);
}

export function keepHouse(l: Land, start: CampaignState): CampaignState {
  let s = start;
  for (const f of sidesOf(s)) if (f !== s.player && s.out?.[f] === undefined && held(l, s, f).length) s = raiseMen(l, layDown(l, setTaxes(l, feed(l, s, f), f), f), f);
  return s;
}

function feed(l: Land, start: CampaignState, f: SideId): CampaignState {
  let s = start;
  const need = deficit(l, s, f), { coin, grain } = purseOf(s, f), want = Math.min(2 * need - grain, granary(l, s, f) - grain, Math.floor(coin / priceOf(1)));
  if (need > 0 && want > 0) s = pay(s, f, -priceOf(want), want);
  // Whoever could not be fed goes home, those who eat most for what they are worth first, before anybody has to starve.
  for (;;) {
    const short = books(l, s, f).short;
    if (!short) return s;
    const all = [...s.armies.filter(a => a.faction === f).flatMap(a => a.units.map(u => ({ u, region: l.regionOf.get(a.hex)! }))), ...held(l, s, f).flatMap(p => garrisonOf(s, p.id).map(u => ({ u, region: p.region })))].filter(x => !isGeneral(x.u));
    const worth = (u: CampaignUnit): number => { const t = typeOf(u.t); return (t.val * t.men * kitPercent(u)) / costOf(u.t).grain; };
    if (!all.length) return s;
    s = dismiss(l, s, f, [all.reduce((a, b) => (worth(b.u) < worth(a.u) ? b : a))]);
  }
}

function setTaxes(l: Land, s: CampaignState, f: SideId): CampaignState {
  const e = s.economy!, regions = held(l, s, f).filter(p => p.kind === 'capital').map(p => p.region), now = regions.reduce((n, r) => n + e.men[r]!, 0), most = regions.reduce((n, r) => n + mostMen(l, r, 'normal'), 0), { coin } = purseOf(s, f);
  const level = coin > STEWARD_COIN.plenty || now * 4 < most ? 'low' : coin < STEWARD_COIN.short && now * 2 > most ? 'high' : 'normal';
  return taxOf(s, f) === level ? s : change(s, { taxes: { ...e.taxes, [f]: level } });
}

/** Units inside over the starting garrison: they are on their way into an army. */
const spare = (s: CampaignState, p: Place): readonly CampaignUnit[] => garrisonOf(s, p.id).filter(u => !isGeneral(u) && !isElite(u)).slice(garrisonSize(p));

function raiseMen(l: Land, start: CampaignState, f: SideId): CampaignState {
  let s = start;
  const aim = s.aims?.[f], income = books(l, s, f).coin, posts = postsOf(l, s, f), cities = held(l, s, f).filter(p => p.kind === 'capital').sort((a, b) => rank(a) - rank(b) || (b.size ?? 0) - (a.size ?? 0) || (a.id < b.id ? -1 : 1));
  function rank(p: Place): number { const i = posts.indexOf(p); return aim?.muster === p.hex ? -1 : i < 0 ? posts.length : i; }
  /** He can feed so many more every turn, with part of what comes in, and has two turns' grain money left. For an elite he spends as much as for a war aim: without that, Almadena's had one in 5 of 24 campaigns. */
  const affords = (t: string): boolean => { const d = Math.max(0, deficit(l, s, f) + costOf(t).grain); return priceOf(d) * 100 <= income * (aim || isElite({ t }) || purseOf(s, f).coin > STEWARD_COIN.plenty ? AIM_FEED_PERCENT : STEWARD_FEED_PERCENT) && purseOf(s, f).coin - costOf(t).coin >= 2 * priceOf(d); };
  const attempt = (p: Place, t: string): boolean => { if (canTrain(l, s, p, t) !== true || !affords(t)) return false; s = train(l, s, p, t); return true; };

  for (const p of cities) {
    const worn = [...garrisonOf(s, p.id), ...s.armies.filter(a => a.faction === f && a.hex === p.hex).flatMap(a => a.units)].filter(u => u.men < typeOf(u.t).men && teaches(s, p, f, u.t) === true);
    // Only with coin to spare for the grain, as above. An army that has taken in men stays for the turn.
    if (worn.length && !besieged(s, p) && purseOf(s, f).coin > 2 * priceOf(Math.max(0, deficit(l, s, f)))) s = refill(l, s, p, worn)?.state ?? s;
  }
  for (const p of cities) {
    const has = [...garrisonOf(s, p.id).filter(u => !isGeneral(u)), ...s.economy!.training.filter(t => t.place === p.id)].filter(u => !isElite(u));
    for (const kind of GARRISON_KINDS.slice(has.length, garrisonSize(p))) { const t = roster(f).find(x => typeOf(x).cls === kind && canTrain(l, s, p, x) === true); if (t) attempt(p, t); }
  }
  // What the two armies of the start are short of, then a third as big as the first, and for a war aim two more like them. Counted by type.
  if (staysHome(f)) return s;
  const main = listOf(f).map(u => u.t).filter(t => !isGeneral({ t })), second = SECOND_ARMY.flatMap(k => main.find(t => typeOf(t).cls === k) ?? []);
  const filling = new Set(cities.filter(p => garrisonOf(s, p.id).filter(u => !isGeneral(u) && !isElite(u)).length < garrisonSize(p)).map(p => p.id));
  const have = new Map<string, number>(), add = (t: string) => have.set(t, (have.get(t) ?? 0) + 1);
  for (const a of s.armies) if (a.faction === f) a.units.forEach(u => add(u.t));
  for (const p of cities) { if (rank(p) < posts.length) spare(s, p).forEach(u => add(u.t)); if (!filling.has(p.id)) s.economy!.training.filter(t => t.place === p.id).forEach(t => add(t.t)); }
  for (const t of [...main, ...second, ...main, ...(aim ? [...second, ...main] : [])]) {
    const n = have.get(t) ?? 0;
    if (n) { have.set(t, n - 1); continue; }
    cities.some(p => attempt(p, t));
  }
  // After the men he needs, so that no city stands empty for it. What its arms still lack is not given to others meanwhile.
  const elite = eliteOf(f), wants = elite && elitesOf(l, s, f) < generalsOf(l, s, f) && cities.some(p => teaches(s, p, f, elite) === true), trains = wants && cities.some(p => attempt(p, elite));
  const bread = 2 * priceOf(Math.max(0, deficit(l, s, f))), again = rebuild(l, s, cities, bread);
  return pavesOn(l, armory(l, again, f, cities, bread, again !== s, wants && !trains ? metalFor(elite, typeOf(elite).men) : {}), f, bread);
}
