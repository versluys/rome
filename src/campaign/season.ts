// The end of a turn: the season moves on, winter catches armies on the passes, everybody is rested, armies with a
// far goal walk on and the stewards of the other factions move theirs.
import { seasonOf, yearOf, type CampaignState } from '../shared/campaign';
import { snowbound } from '../shared/march';
import { sendOut } from './admirals';
import { setAims } from './aims';
import { armyById, men, menOf, withArmy } from './armies';
import { tradeTurn } from './caravans';
import { closeBooks } from './economy';
import { putToSea } from './fleets';
import { lieOut } from './weather';
import { comeOfAge } from './generals';
import { passName, type Land } from './land';
import { growUp, prosper } from './growth';
import { approach, travel } from './envoys';
import { pactsOver, payDues } from './terms';
import { goOn, leave } from './marching';
import { layRoads } from './paving';
import { trespasses, turnOf } from './peace';
import type { News } from './news';
import { sight } from './sight';
import { built, hunger } from './sieges';
import { settling } from './settle';
import { fighters, settle } from './battles';
import { deals } from './siblings';
import { comeOut, gather, steer } from './stewards';
import { rename } from './names';
import { rise } from './towns';
import { keepOaths } from './throne';
import { keepHouse } from './treasurer';

export function nextTurn(was: Land, s: CampaignState, news: News): CampaignState {
  let l = was;
  const season = seasonOf(s.turn + 1), name = season.charAt(0).toUpperCase() + season.slice(1), seen = sight(l, s);
  news.add({ kind: 'turn', text: `${name} of year ${yearOf(s.turn + 1)} begins.` });
  // The old turn ends first: caravans go their way, the stewards spend, good turns are counted, and then everybody's books are closed.
  let state: CampaignState = { ...payDues(closeBooks(l, prosper(l, keepHouse(l, lieOut(l, tradeTurn(l, s, news).s, news))), news), s.turn, news), turn: s.turn + 1 };
  ({ l, s: state } = rise(l, state, news));
  ({ l, s: state } = growUp(l, state, news));
  ({ l, s: state } = layRoads(l, state, news));
  ({ l, s: state } = rename(l, state, news));
  state = travel(l, pactsOver(l, keepOaths(l, turnOf(putToSea(l, comeOfAge(l, state, news), news), news), news), news), news);
  const percent = Math.round((l.map.rules.snowLoss ?? 0) * 100);
  for (const a of state.armies) {
    state = withArmy(state, a.id, { left: l.full });
    const pass = snowbound(l.map, a.hex, season);
    if (!pass || !percent) continue;
    // Rounded to the nearest man, half up, for each unit.
    state = withArmy(state, a.id, { units: a.units.map(u => ({ ...u, men: u.men - Math.floor((u.men * percent + 50) / 100) })) });
    const now = armyById(state, a.id), lost = menOf(a) - (now ? menOf(now) : 0), detail = seen.get(a.id)?.detail;
    // He hears of the armies in sight, and how many men it cost only of those he can count.
    if (detail) news.add({ kind: 'snow', hex: a.hex, army: a.id, text: `Winter catches the ${a.name} on ${passName(pass)}. It loses ${detail === 'full' ? men(lost) : 'men'}${now ? ' and can still march out' : ' and is no more'}.` });
  }
  state = hunger(l, state, news);
  built(l, state, news);
  return setOut(l, approach(l, setAims(l, deals(l, gather(l, comeOut(l, state)), news), news)), news);
}

/** Everybody's ships sail, and then the armies march. A sea battle of the player's stops it all, and after it the fleets in `waiting` go on (#379). */
export function setOut(l: Land, s: CampaignState, news: News, waiting?: readonly number[]): CampaignState {
  const sailed = sendOut(l, s, news, waiting);
  return sailed.seaBattle ? sailed : walkOn(l, sailed, news, true);
}

/** A battle neither side of which is the player's is settled inside the turn by the rule that settles any battle (#326), and what follows is the same. */
function alone(l: Land, s: CampaignState, news: News): CampaignState {
  const b = s.battle, f = b && fighters(l, s);
  if (!f || f.some(side => side[0]!.faction === s.player)) return s;
  const done = settle(l, s, settling(l, s)!.order, news);
  if (typeof done === 'string') throw new Error(done);
  return done;
}

/**
 * Every army that has not marched yet this turn, in the order of their ids: the player's go on toward their goals,
 * the others do what their steward says, until the player has a battle. One between two others is settled at once. An army that has marched has less than a full
 * allowance, so calling this again after the battle picks up exactly the armies that were still waiting.
 */
export function walkOn(l: Land, start: CampaignState, news: News, tellWaiting: boolean): CampaignState {
  let state = start;
  for (const { id } of start.armies) {
    if (state.battle) break;
    const a = armyById(state, id);
    if (!a || a.left < l.full) continue;
    // A steward's army has had its turn when it has none left, also when it stayed where it was. So a battle in the player's own turn never sets the others marching.
    if (a.faction !== state.player) { const next = alone(l, trespasses(l, state, a) ? leave(l, state, a, news) : steer(l, state, a, news), news); state = armyById(next, id) ? withArmy(next, id, { left: 0 }) : next; }
    else if (trespasses(l, state, a)) { const on = a.goal ? goOn(l, state, a, a.goal, news, false) : state; state = armyById(on, id)?.hex === a.hex && !on.battle ? leave(l, on, armyById(on, id)!, news) : on; }
    else if (a.goal) state = goOn(l, state, a, a.goal, news, tellWaiting);
  }
  return state;
}
