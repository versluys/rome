// The end of a turn: the season moves on, winter catches armies on the passes, everybody is rested, and
// armies with a far goal walk on.
import { seasonOf, yearOf, type CampaignState } from '../shared/campaign';
import { snowbound } from '../shared/march';
import { armyById, men, menOf, withArmy } from './armies';
import { passName, type Land } from './land';
import { walkOn } from './marching';
import type { News } from './news';
import { sight } from './sight';

export function nextTurn(l: Land, s: CampaignState, news: News): CampaignState {
  let state: CampaignState = { ...s, turn: s.turn + 1 };
  const season = seasonOf(state.turn), name = season.charAt(0).toUpperCase() + season.slice(1), seen = sight(l, s);
  news.add({ kind: 'turn', text: `${name} of year ${yearOf(state.turn)} begins.` });
  const percent = Math.round((l.map.rules.snowLoss ?? 0) * 100);
  for (const a of s.armies) {
    state = withArmy(state, a.id, { left: l.full });
    const pass = snowbound(l.map, a.hex, season);
    if (!pass || !percent) continue;
    // Rounded to the nearest man, half up, for each unit.
    state = withArmy(state, a.id, { units: a.units.map(u => ({ ...u, men: u.men - Math.floor((u.men * percent + 50) / 100) })) });
    const now = armyById(state, a.id), lost = menOf(a) - (now ? menOf(now) : 0), detail = seen.get(a.id)?.detail;
    // He hears of the armies in sight, and how many men it cost only of those he can count.
    if (detail) news.add({ kind: 'snow', hex: a.hex, army: a.id, text: `Winter catches the ${a.name} on ${passName(pass)}. It loses ${detail === 'full' ? men(lost) : 'men'}${now ? ' and can still march out' : ' and is no more'}.` });
  }
  return walkOn(l, state, news, true);
}
