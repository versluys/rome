// The campaign engine (Phase 3): the rules, with nothing on screen. docs/campaign-spec.md has every rule in
// plain words. Contract: src/shared/campaign.ts. Every function is pure and keeps nothing between calls.
//   rules.ts     the numbers and the stand-in rosters
//   land.ts      the hex files, read once: the marching map and the names of places
//   start.ts     a new campaign
//   marching.ts  reach, plans, walking, meeting an enemy
//   battles.ts   the armies of a battle, and its result
//   deploy.ts    where units stand when a battle opens
//   season.ts    end of turn
import { FACTION_NAMES, type CampaignOrder, type CampaignState, type CreateCampaign, type OrderResult } from '../shared/campaign';
import { armyById, withArmy } from './armies';
import { battleArmies, settle } from './battles';
import { hashState } from './hash';
import { readLand } from './land';
import { noWay, plan, reach, walk, walkOn, type Step } from './marching';
import { nextTurn } from './season';
import { newGame } from './start';

const no = (reason: string): OrderResult => ({ ok: false, reason });
const yes = (s: Step): OrderResult => ({ ok: true, state: s.state, events: s.events });

export const createCampaign: CreateCampaign = world => {
  const land = readLand(world);

  function apply(s: CampaignState, o: CampaignOrder): OrderResult {
    if (o.kind === 'battle') {
      const done = settle(land, s, o);
      // The end of the turn may have stopped halfway for this battle. Whoever was still to march goes on now.
      return typeof done === 'string' ? no(done) : yes(walkOn(land, done, false));
    }
    if (s.battle) return no('Two armies have met. Settle that battle first.');
    if (o.kind === 'endTurn') return yes(nextTurn(land, s));

    const a = armyById(s, o.army);
    if (!a) return no('That army is no more.');
    if (a.faction !== s.player) return no(`The ${a.name} is not yours to command. You lead ${FACTION_NAMES[s.player]}.`);
    if (o.kind === 'halt') return a.goal ? yes({ state: withArmy(s, a.id, { goal: null }), events: [] }) : no(`The ${a.name} has no march to stop.`);
    if (o.to === a.hex) return no(`The ${a.name} already stands there.`);
    const ground = land.noGround(o.to);
    if (ground) return no(ground);
    const step = walk(land, s, a, o.to);
    return step ? yes(step) : no(noWay(land, s, a, o.to));
  }

  return {
    newGame: o => newGame(world, land, o),
    apply,
    reach: (s, army) => reach(land, s, army),
    plan: (s, army, to) => plan(land, s, army, to),
    // Placeholders from the contract (Eric, Dec 23): the Campaign agent builds the fog of war and the least size.
    sight: s => new Map(s.armies.map(a => [a.id, { detail: 'full', size: 'an army' }])),
    canAttack: () => true,
    battleArmies,
    summary: s => ({ faction: s.player, ...(s.heir && { heir: s.heir }), turn: s.turn, regions: Object.values(s.regions).filter(f => f === s.player).length, won: s.won, lost: s.lost }),
    hash: hashState,
  };
};
