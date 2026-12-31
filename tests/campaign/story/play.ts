// Plays the civil war (#419) to the end of so many turns, as an heir who only ends his turns (`idle`) or as a simple player (`average`), and
// says who held how much land when, who fell, and how long a turn took. Every battle is settled by the engine's own rule.
import { createCampaign } from '../../../src/campaign';
import { isGeneral, menOf } from '../../../src/campaign/armies';
import { stanceOf } from '../../../src/campaign/peace';
import { holderOf } from '../../../src/campaign/places';
import { purseOf, regionStartedWith, seatOf } from '../../../src/campaign/sides';
import { garrisonSize } from '../../../src/campaign/start';
import { HEIRS, listOf } from '../../../src/campaign/story';
import { sidesOf, type CampaignOrder, type CampaignState, type HeirId, type SeaOrder, type SideId } from '../../../src/shared/campaign';
import { land } from '../tin';
import { count, realWorld } from '../world';

export type Kind = 'idle' | 'average';
export type By = Partial<Record<SideId, number>>;
export interface Row {
  heir: Who; kind: Kind; seed: number;
  /** Regions of each side, and men in its armies, at the start of every turn. */
  land: By[]; men: By[];
  /** The turn in which each side fell. */
  out: By; end?: { how: string; turn: number };
  /** Attacks on the player and on whom he lost places to. */
  attacks: { turn: number; by: SideId; won: boolean }[];
  /** Turns in which Gabriel changed hands, and to whom. */
  gabriel: { turn: number; by: SideId }[];
  /** Milliseconds each end of a turn took. */
  ms: number[];
}
let api: ReturnType<typeof createCampaign> | undefined;
const GABRIEL = land.placeById.get('capital:gabriel')!;

/** `aquilar`: the campaign without the story, played by the same rules, to compare with. */
export type Who = HeirId | 'aquilar';
export function play(who: Who, kind: Kind, seed: number, turns = 40, watch?: (s: CampaignState, engine: ReturnType<typeof createCampaign>) => CampaignState): Row {
  const engine = (api ??= createCampaign(realWorld())), heir: SideId = who === 'aquilar' ? 'valley' : who, size = listOf(heir).length;
  let s = engine.newGame(who === 'aquilar' ? { seed, faction: 'valley', heir: 'livara', peace: true } : { seed, faction: 'valley', heir: who, story: true });
  const row: Row = { heir: who, kind, seed, land: [], men: [], out: {}, attacks: [], gabriel: [], ms: [] };
  const look = (): void => {
    const n: By = {}, men: By = {}; for (const f of sidesOf(s)) { n[f] = 0; men[f] = 0; }
    for (const f of Object.values(s.regions)) n[f]!++; for (const a of s.armies) men[a.faction]! += menOf(a);
    row.land.push(n); row.men.push(men);
  };
  const go = (o: CampaignOrder | SeaOrder): boolean => {
    const was = s, from = performance.now(), r = engine.apply(s, o), ms = performance.now() - from;
    if (!r.ok) return false;
    s = r.state;
    if (o.kind === 'endTurn') row.ms.push(ms);
    if (holderOf(s, GABRIEL) !== holderOf(was, GABRIEL)) row.gabriel.push({ turn: s.turn, by: holderOf(s, GABRIEL) });
    if (s.battle) {
      const a = s.armies.find(x => x.id === s.battle!.attacker)!, order = engine.settling!(s)!.order;
      if (a.faction !== heir) row.attacks.push({ turn: s.turn, by: a.faction, won: order.winner === 0 });
      go(order);
    }
    if (s.seaBattle) go({ kind: 'seaBattle' });
    return true;
  };
  /** Feeds and pays his men, keeps an army and a half, drives enemies off his land, takes back what he lost, and goes for whatever city near him looks weak. In the second year he goes to war with the council. */
  const act = (): void => {
    const realm = engine.realm(s), mine = () => s.armies.filter(a => a.faction === heir), cities = land.places.filter(p => p.kind === 'capital' && holderOf(s, p) === heir);
    if (s.turn > 4 && who !== 'aquilar' && s.out?.council === undefined && stanceOf(s, heir, 'council') !== 'war') go({ kind: 'declare', on: 'council' });
    go({ kind: 'tax', level: realm.treasury.coin < 600 ? 'high' : realm.treasury.coin > 2500 ? 'low' : 'normal' });
    if (realm.missing) go({ kind: 'buyGrain', grain: Math.max(1, Math.min(2 * realm.missing, realm.room, Math.floor(realm.treasury.coin / 3))) });
    for (const p of cities) {
      const offer = engine.city(s, p.id)!;
      if (offer.refill && offer.refill.ok === true) go({ kind: 'refill', place: p.id, units: offer.refill.units });
      const inside = s.garrisons?.[p.id] ?? [], out = inside.filter(u => !isGeneral(u)).slice(garrisonSize(p)).concat(inside.filter(isGeneral));
      if (count({ units: out } as never) >= 150) go({ kind: 'muster', place: p.id, units: out.slice(0, 20).map(u => u.id) });
    }
    let room = Math.ceil(1.6 * size) - mine().reduce((n, a) => n + a.units.length, 0) - s.economy!.training.length;
    for (const p of [...cities].sort((a, b) => (b.size ?? 0) - (a.size ?? 0)).slice(0, 3)) for (const o of engine.city(s, p.id)!.offers) if (room > 0 && purseOf(s, heir).coin > 500 && engine.city(s, p.id)!.offers.find(x => x.t === o.t)!.ok === true && go({ kind: 'recruit', place: p.id, t: o.t })) room--;
    for (const { id } of mine()) { const x = s.armies.find(y => y.id === id); if (!x) continue; for (const y of mine()) if (y.id !== id && y.hex === x.hex && s.armies.find(z => z.id === id)!.units.length + y.units.length <= 20) go({ kind: 'join', army: y.id, into: id }); }
    for (const { id } of mine()) {
      const a = s.armies.find(x => x.id === id);
      if (!a || s.turn < 2) continue;
      const sight = engine.sight(s), near = (hexes: string[]) => hexes.flatMap(hex => { const w = hex === a.hex ? null : engine.plan(s, id, hex); return w && w.hexes.at(-1) === hex ? [{ hex, turns: w.stops.length, last: w.hexes.at(-2)! }] : []; }).sort((x, y) => x.turns - y.turns).filter(w => w.turns <= 3)[0];
      const foes = s.armies.filter(x => x.faction !== heir && sight.has(x.id) && s.regions[land.regionOf.get(x.hex)!] === heir && engine.canAttack(s, id, x.id) === true && count(x) <= count(a)).map(x => x.hex);
      const takes = land.places.filter(p => p.kind === 'capital' && holderOf(s, p) !== heir && engine.canTake(s, id, p.id) === true), back = takes.filter(p => regionStartedWith(land, s, p.region) === heir).map(p => p.hex);
      const weak = count(a) >= 250 ? takes.filter(p => { const v = engine.places(s).get(p.id)!.garrison; return !v?.units || count({ units: v.units } as never) * 2 < count(a); }).map(p => p.hex) : [];
      const to = near(foes) ?? near(back) ?? near(weak), p = to && land.placeAt.get(to.hex), siege = !!p && !!engine.camps?.(s, id, p.id), before = a.camp && land.placeById.get(a.camp.place)!;
      if (before && a.camp!.ready <= s.turn && holderOf(s, before) !== heir) go({ kind: 'march', army: id, to: before.hex });
      else if (before && holderOf(s, before) !== heir) continue;
      else if (to && siege) { if (a.hex !== to.last) go({ kind: 'march', army: id, to: to.last }); go({ kind: 'camp', army: id, place: p.id, builds: 'ram' }); }
      else if (to) go({ kind: 'march', army: id, to: to.hex });
      else { const home = seatOf(land, s, heir); if (home && holderOf(s, home) === heir && home.hex !== a.hex && !a.goal && count(a) < 300) go({ kind: 'march', army: id, to: home.hex }); }
    }
  };
  look();
  for (let t = 0; t < turns; t++) {
    if (watch) s = watch(s, engine);
    if (kind === 'average') act();
    if (s.out?.[heir] !== undefined) break;
    go({ kind: 'endTurn' });
    look();
  }
  row.out = { ...s.out };
  if (s.victory) row.end = s.victory; else if (s.out?.[heir] !== undefined) row.end = { how: 'lost', turn: s.out[heir]! };
  return row;
}
export { HEIRS };
export type { CampaignState };
