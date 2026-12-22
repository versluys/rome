// A battle's result: losses come off, the beaten army gives ground, the count of battles goes up.
import type { ArmySpec, Side } from '../shared/battle';
import { FACTION_NAMES, type CampaignArmy, type CampaignEvent, type CampaignOrder, type CampaignState, type UnitOutcome } from '../shared/campaign';
import { neighbours, stepCost } from '../shared/march';
import { armyById, enemies, enemyHexes, isGeneral, men, menOf, withArmy, withoutArmy } from './armies';
import { deploy } from './deploy';
import type { Land } from './land';
import { whoMarches, type Step } from './marching';
import { FLED_BACK_PERCENT } from './rules';

type BattleOrder = Extract<CampaignOrder, { kind: 'battle' }>;

/** The two armies of the pending battle, attacker first. */
export function fighters(s: CampaignState): readonly [CampaignArmy, CampaignArmy] | null {
  const a = s.battle && armyById(s, s.battle.attacker), d = s.battle && armyById(s, s.battle.defender);
  return a && d ? [a, d] : null;
}

/** An army as the battle wants it. Its units keep their order, so the outcomes come back in the same order. */
function spec(a: CampaignArmy, side: Side): ArmySpec {
  const spots = deploy(a.units, side);
  return { name: FACTION_NAMES[a.faction], captain: a.units.find(isGeneral)?.name ?? '', units: a.units.map((u, i) => ({ t: u.t, n: u.name, ...spots[i]!, men: u.men })) };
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
  const round = neighbours(d.hex), toward = round.indexOf(from), held = enemyHexes(s, d.faction), who = whoMarches(s, d);
  const at = (turns: number) => { const h = round[(toward + turns + 6) % 6]!; return { h, c: held.has(h) ? Infinity : stepCost(l.map, d.hex, h, who) }; };
  for (const side of [[3], [2, 4], [1, 5]]) {
    const open = side.map(at).filter(x => Number.isFinite(x.c)).sort((x, y) => x.c - y.c || (x.h < y.h ? -1 : 1));
    if (open.length) return open[0]!.h;
  }
  return undefined;
}

/** Settle the pending battle, or say why not. */
export function settle(l: Land, s: CampaignState, o: BattleOrder): Step | string {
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
  const events: CampaignEvent[] = [{ kind: 'battle', hex: pending.hex, army: a.id, text: `${how} ${l.at(pending.hex)}. The ${a.name} loses ${men(lost[0]!)}, the ${d.name} ${men(lost[1]!)}.` }];
  const gone = (x: CampaignArmy, why: string) => events.push({ kind: 'battle', hex: x.hex, army: x.id, text: `The ${x.name} ${why}.` });
  for (const x of f) if (!armyById(state, x.id)) gone(x, 'is destroyed');

  // Only an attacker who won and still has men drives anybody out. A beaten attacker is already outside.
  if (o.winner === 0 && armyById(state, a.id)) {
    if (armyById(state, d.id)) {
      const to = wayOut(l, state, d, a.hex);
      if (to) {
        state = withArmy(state, d.id, { hex: to, left: 0, goal: null });
        events.push({ kind: 'marched', hex: to, army: d.id, path: [d.hex, to], text: `The ${d.name} falls back and stands ${l.at(to)}.` });
      } else {
        state = withoutArmy(state, d.id);
        gone(d, 'has nowhere to fall back to and scatters');
      }
    }
    // Another enemy army may still hold the hex. Then the winner stays outside, so enemies never share one.
    if (!state.armies.some(x => x.hex === d.hex && enemies(x.faction, a.faction))) {
      state = withArmy(state, a.id, { hex: d.hex });
      events.push({ kind: 'marched', hex: d.hex, army: a.id, path: [a.hex, d.hex], text: `The ${a.name} takes the ground ${l.at(d.hex)}.` });
    }
  }
  return { state, events };
}
