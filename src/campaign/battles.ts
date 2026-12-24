// A battle's result: losses come off, whoever lost runs, a place changes hands, the count of battles goes up.
import { OFFICERS } from '../data/officers';
import type { ArmySpec, Side } from '../shared/battle';
import { FACTION_NAMES, type CampaignArmy, type CampaignOrder, type CampaignState, type UnitOutcome } from '../shared/campaign';
import { armyById, enemies, farBigger, isGeneral, men, menOf, strongest, withArmy, withoutArmy } from './armies';
import { deploy } from './deploy';
import { abandon, run } from './flight';
import type { Land } from './land';
import type { News } from './news';
import { asArmy, atWar, garrisonOf, holderOf, mayTake, take, withGarrison } from './places';
import { FLED_BACK_PERCENT, GENERAL_NAME } from './rules';

type BattleOrder = Extract<CampaignOrder, { kind: 'battle' }>;

/** The two armies of the pending battle, attacker first. A garrison comes as an army with the id 0. */
export function fighters(l: Land, s: CampaignState): readonly [CampaignArmy, CampaignArmy] | null {
  const p = s.battle?.place === undefined ? undefined : l.placeById.get(s.battle.place), a = s.battle && armyById(s, s.battle.attacker), d = p ? (garrisonOf(s, p.id).length ? asArmy(s, p) : undefined) : s.battle && armyById(s, s.battle.defender);
  return a && d ? [a, d] : null;
}

/** An army as the battle wants it. Its units keep their order, so the outcomes come back in the same order. */
function spec(a: CampaignArmy, side: Side): ArmySpec {
  const spots = deploy(a.units, side), name = FACTION_NAMES[a.faction], general = a.units.find(isGeneral);
  // Both sides' generals are called "General" until the leaders have names. The battle's log needs to tell them apart.
  // Joined armies may have two generals, of whom the first leads, and two units of one name.
  const times = new Map<string, number>(), apartFrom = (n: string): string => { const k = (times.get(n) ?? 0) + 1; times.set(n, k); return k > 1 ? `${n} (${k})` : n; };
  const called = (u: { readonly name: string }) => (u.name === GENERAL_NAME ? `${name} ${GENERAL_NAME}` : u.name);
  return { name, captain: general ? called(general) : '', officers: OFFICERS[a.faction], units: a.units.map((u, i) => ({ t: u.t, n: apartFrom(called(u)), ...spots[i]!, men: u.men })) };
}
export function battleArmies(l: Land, s: CampaignState): readonly [ArmySpec, ArmySpec] | null {
  const f = fighters(l, s);
  return f && [spec(f[0], 0), spec(f[1], 1)];
}

/** Whole numbers, one outcome for each unit, and every man accounted for. */
function fits(a: CampaignArmy, out: readonly UnitOutcome[] | undefined): boolean {
  const whole = (n: number) => Number.isSafeInteger(n) && n >= 0;
  return out?.length === a.units.length && a.units.every((u, i) => { const o = out[i]!; return whole(o.left) && whole(o.killed) && whole(o.fled) && o.left + o.killed + o.fled === u.men; });
}

/** Settle the pending battle, or say why not. */
export function settle(l: Land, s: CampaignState, o: BattleOrder, news: News): CampaignState | string {
  const pending = s.battle, f = fighters(l, s);
  if (!pending || !f) return 'There is no battle to settle.';
  if (![0, 1, -1].includes(o.winner)) return 'A battle is won by one side or ends in a draw.';
  if (!f.every((a, i) => fits(a, o.units[i]))) return 'The result does not match the men who fought. The battle still has to be settled.';

  const { battle: _, ...rest } = s, [a, d] = f, place = d.id ? undefined : l.placeAt.get(d.hex)!;
  const after = f.map((x, i): CampaignArmy => ({ ...x, units: x.units.map((u, k) => { const r = o.units[i]![k]!; return { ...u, men: r.left + Math.floor((r.fled * FLED_BACK_PERCENT) / 100) }; }).filter(u => u.men > 0) })), [mine, his] = after as [CampaignArmy, CampaignArmy];
  let state: CampaignState = withArmy(rest, a.id, { units: mine.units });
  state = place ? withGarrison(state, place.id, his.units) : withArmy(state, d.id, { units: his.units });
  const lost = f.map((x, i) => menOf(x) - menOf(after[i]!)), side = f.findIndex(x => x.faction === s.player);
  if (side >= 0 && o.winner !== -1) state = o.winner === side ? { ...state, won: state.won + 1 } : { ...state, lost: state.lost + 1 };

  const how = o.winner === 0 ? `The ${a.name} beats the ${d.name}` : o.winner === 1 ? `The ${d.name} beats back the ${a.name}` : `The ${a.name} and the ${d.name} fight to a draw`;
  news.add({ kind: 'battle', hex: pending.hex, army: a.id, ...(place && { place: place.id }), text: `${how}${place ? '' : ` ${news.at(pending.hex)}`}. The ${a.name} loses ${men(lost[0]!)}, the ${d.name} ${men(lost[1]!)}.` });
  const gone = (x: CampaignArmy, why: string) => news.add({ kind: 'battle', hex: x.hex, ...(x.id ? { army: x.id } : { place: place!.id }), text: `The ${x.name} ${why}.` });
  after.forEach((x, i) => { if (!x.units.length) gone(f[i]!, 'is destroyed'); });

  // Whoever lost runs, if there is somebody to run from.
  if (o.winner === 1 && mine.units.length && his.units.length) state = run(l, state, armyById(state, a.id)!, d.hex, his, true, news) ?? state;
  // Only an attacker who won and still has men drives anybody out.
  const won = o.winner === 0 ? armyById(state, a.id) : undefined;
  if (won) {
    if (place) { state = withGarrison(state, place.id, []); if (his.units.length) state = abandon(l, state, his, won, news); }
    else if (his.units.length) {
      const away = run(l, state, armyById(state, d.id)!, a.hex, won, true, news);
      if (away) state = away; else { state = withoutArmy(state, d.id); gone(d, 'has nowhere to run and scatters'); }
    }
    // Whoever else is in the hex cannot hold it alone against an army far bigger.
    const others = () => state.armies.filter(x => x.hex === d.hex && enemies(x.faction, a.faction)), next = strongest(others());
    if (next && farBigger(won, next)) for (const x of others()) state = run(l, state, x, a.hex, won, false, news) ?? state;
    // Another enemy army or a garrison may still hold the hex. Then the winner stays outside, so enemies never share one.
    const at = l.placeAt.get(d.hex), inside = at && atWar(state, a.faction, holderOf(state, at)) && garrisonOf(state, at.id).length > 0;
    if (!others().length && !inside) {
      state = withArmy(state, a.id, { hex: d.hex });
      news.walked(state, a, [a.hex, d.hex], `The ${a.name} takes the ground ${news.at(d.hex)}.`);
      if (at && mayTake(state, a.faction, at)) state = take(l, state, at, won, news);
    }
  }
  news.look(state);
  return state;
}
