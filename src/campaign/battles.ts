// A battle's result: losses come off, the beaten army gives ground, the count of battles goes up.
import { OFFICERS } from '../data/officers';
import type { ArmySpec, Side } from '../shared/battle';
import { FACTION_NAMES, type CampaignArmy, type CampaignOrder, type CampaignState, type UnitOutcome } from '../shared/campaign';
import { neighbours, stepCost } from '../shared/march';
import { armyById, enemies, farBigger, isGeneral, men, menOf, strongest, whoMarches, withArmy, withoutArmy } from './armies';
import { deploy } from './deploy';
import type { Land } from './land';
import type { News } from './news';
import { FLED_BACK_PERCENT, GENERAL_NAME } from './rules';
import { slip } from './slip';

type BattleOrder = Extract<CampaignOrder, { kind: 'battle' }>;

/** The two armies of the pending battle, attacker first. */
export function fighters(s: CampaignState): readonly [CampaignArmy, CampaignArmy] | null {
  const a = s.battle && armyById(s, s.battle.attacker), d = s.battle && armyById(s, s.battle.defender);
  return a && d ? [a, d] : null;
}

/** An army as the battle wants it. Its units keep their order, so the outcomes come back in the same order. */
function spec(a: CampaignArmy, side: Side): ArmySpec {
  const spots = deploy(a.units, side), name = FACTION_NAMES[a.faction], general = a.units.find(isGeneral);
  // Both sides' generals are called "General" until the leaders have names. The battle's log needs to tell them apart.
  const called = (u: { readonly name: string }) => (u.name === GENERAL_NAME ? `${name} ${GENERAL_NAME}` : u.name);
  return { name, captain: general ? called(general) : '', officers: OFFICERS[a.faction], units: a.units.map((u, i) => ({ t: u.t, n: called(u), ...spots[i]!, men: u.men })) };
}
export function battleArmies(s: CampaignState): readonly [ArmySpec, ArmySpec] | null {
  const f = fighters(s);
  return f && [spec(f[0], 0), spec(f[1], 1)];
}

/** Whole numbers, one outcome for each unit, and every man accounted for. */
function fits(a: CampaignArmy, out: readonly UnitOutcome[] | undefined): boolean {
  const whole = (n: number) => Number.isSafeInteger(n) && n >= 0;
  return out?.length === a.units.length && a.units.every((u, i) => { const o = out[i]!; return whole(o.left) && whole(o.killed) && whole(o.fled) && o.left + o.killed + o.fled === u.men; });
}

/**
 * Where a beaten defender goes: the hex straight away from the attacker, else the one beside it, else one
 * beside the attacker. It must be a step he can take, with no enemy on it. Undefined when he is shut in.
 */
function wayOut(l: Land, s: CampaignState, d: CampaignArmy, from: string): string | undefined {
  const round = neighbours(d.hex), toward = round.indexOf(from), held = new Set(s.armies.filter(a => enemies(a.faction, d.faction)).map(a => a.hex)), who = whoMarches(s, d);
  const at = (turns: number) => { const h = round[(toward + turns + 6) % 6]!; return { h, c: held.has(h) ? Infinity : stepCost(l.map, d.hex, h, who) }; };
  for (const side of [[3], [2, 4], [1, 5]]) {
    const open = side.map(at).filter(x => Number.isFinite(x.c)).sort((x, y) => x.c - y.c || (x.h < y.h ? -1 : 1));
    if (open.length) return open[0]!.h;
  }
  return undefined;
}

/** Settle the pending battle, or say why not. */
export function settle(l: Land, s: CampaignState, o: BattleOrder, news: News): CampaignState | string {
  const pending = s.battle, f = fighters(s);
  if (!pending || !f) return 'There is no battle to settle.';
  if (![0, 1, -1].includes(o.winner)) return 'A battle is won by one side or ends in a draw.';
  if (!f.every((a, i) => fits(a, o.units[i]))) return 'The result does not match the men who fought. The battle still has to be settled.';

  const { battle: _, ...rest } = s, before = f.map(menOf);
  let state: CampaignState = rest;
  f.forEach((a, i) => {
    state = withArmy(state, a.id, { units: a.units.map((u, k) => { const r = o.units[i]![k]!; return { ...u, men: r.left + Math.floor((r.fled * FLED_BACK_PERCENT) / 100) }; }) });
  });
  const [a, d] = f, lost = f.map((x, i) => { const now = armyById(state, x.id); return before[i]! - (now ? menOf(now) : 0); }), side = f.findIndex(x => x.faction === s.player);
  if (side >= 0 && o.winner !== -1) state = o.winner === side ? { ...state, won: state.won + 1 } : { ...state, lost: state.lost + 1 };

  const how = o.winner === 0 ? `The ${a.name} beats the ${d.name}` : o.winner === 1 ? `The ${d.name} beats back the ${a.name}` : `The ${a.name} and the ${d.name} fight to a draw`;
  news.add({ kind: 'battle', hex: pending.hex, army: a.id, text: `${how} ${l.at(pending.hex)}. The ${a.name} loses ${men(lost[0]!)}, the ${d.name} ${men(lost[1]!)}.` });
  const gone = (x: CampaignArmy, why: string) => news.add({ kind: 'battle', hex: x.hex, army: x.id, text: `The ${x.name} ${why}.` });
  for (const x of f) if (!armyById(state, x.id)) gone(x, 'is destroyed');

  // Only an attacker who won and still has men drives anybody out. A beaten attacker is already outside.
  const won = o.winner === 0 && armyById(state, a.id);
  if (won) {
    const beaten = armyById(state, d.id);
    if (beaten) {
      // Far smaller than the winner now: it gets clean away, or it would be caught and beaten every turn.
      const away = !farBigger(won, beaten) ? null : slip(l, state, beaten, a.hex, a, news), to = away ? undefined : wayOut(l, state, d, a.hex);
      if (away) state = away;
      else if (to) {
        // It keeps what it has left of its march, so that it can get away before it is caught again.
        state = withArmy(state, d.id, { hex: to, goal: null });
        news.walked(state, d, [d.hex, to], `The ${d.name} falls back and stands ${l.at(to)}.`);
      } else {
        state = withoutArmy(state, d.id);
        gone(d, 'has nowhere to fall back to and scatters');
      }
    }
    // Whoever else is in the hex cannot hold it alone against an army far bigger.
    const rest = () => state.armies.filter(x => x.hex === d.hex && enemies(x.faction, a.faction));
    const next = strongest(rest());
    if (next && farBigger(won, next)) for (const x of rest()) state = slip(l, state, x, a.hex, a, news) ?? state;
    // Another enemy army may still hold the hex. Then the winner stays outside, so enemies never share one.
    if (!rest().length) {
      state = withArmy(state, a.id, { hex: d.hex });
      news.walked(state, a, [a.hex, d.hex], `The ${a.name} takes the ground ${l.at(d.hex)}.`);
    }
  }
  news.look(state);
  return state;
}
