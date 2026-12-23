// An army's units as small cards (#280), and what is said of an army that is not the player's. Strings
// only, so the tests can read every word. `rosterHtml` escapes what it prints: names come from a save.
import { ICONS } from '../hud/icons';
import type { PanelState } from '../map/army/panel';
import { FACTION_COLORS } from '../style/palettes';
import { FACTION_NAMES } from '../../shared/campaign';
import { count, menOf, strengthOf, type SeenArmy, type SeenUnit } from './seen';

const esc = (t: string): string => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
export const upper = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/** How hurt a unit is, in a word under its number. A few men short is not worth one. */
export const hurt = (u: Pick<SeenUnit, 'men' | 'full'>): '' | 'Hurt' | 'Mauled' => (u.men * 2 <= u.full ? 'Mauled' : u.men * 10 < u.full * 9 ? 'Hurt' : '');

/**
 * One card. The men missing show four ways: the number, a word, the hatched end of the bar, and the color.
 * Experience will go in the top right corner, beside the icon. Until then the corner is empty.
 */
function card(u: SeenUnit): string {
  const word = hurt(u);
  return `<li class="uc${u.general ? ' gen' : ''}${word ? (word === 'Hurt' ? ' hurt' : ' hurt bad') : ''}" title="${esc(`${u.name}, ${u.kind}, ${u.men} of ${u.full} men${u.general ? '. Leads the army' : ''}`)}">`
    + `<span class="ic" aria-hidden="true">${ICONS[u.cls]}</span><span class="nm">${esc(u.name)}</span><span class="ct"><b>${u.men}</b>/${u.full}</span>`
    + `<span class="bar" aria-hidden="true"><i style="width:${Math.max(u.men ? 4 : 0, Math.round((100 * u.men) / u.full))}%"></i></span><span class="wd">${word}</span></li>`;
}

/** "397 men in 10 units". */
const total = (a: Exclude<SeenArmy, { detail: 'rough' }>): string => `${count(menOf(a), 'man', 'men')} in ${count(a.units.length, 'unit')}`;
/** The cards of an army he can count, with the total over them, or nothing. On a phone the total goes beside the army's name, to save a line. */
export function rosterHtml(a: SeenArmy, small = false): string | undefined {
  if (a.detail !== 'full') return undefined;
  const c = FACTION_COLORS[a.faction];
  return `${small ? '' : `<h3>${total(a)}</h3>`}<ul tabindex="0" aria-label="Units of the ${esc(a.name)}" style="--lead:${c.lead};--on:${c.ink}">${a.units.map(card).join('')}</ul>`;
}

/** The panel's part of it. */
export const cards = (a: SeenArmy, small: boolean): Pick<PanelState, 'note' | 'roster'> => ({ roster: rosterHtml(a, small), ...(small && a.detail === 'full' && { note: total(a) }) });

/** The tag over an army on the map: the size of a rough sighting on a line of its own, so the tag stays narrow. */
export const tagText = (a: SeenArmy): string => (a.detail === 'full' ? `${FACTION_NAMES[a.faction]}, ${menOf(a).toLocaleString('en-US')}` : a.size ? `${FACTION_NAMES[a.faction]}\n${a.size}` : FACTION_NAMES[a.faction]);

/** The panel for an army that is not his. */
export function inspect(a: SeenArmy, small = false): PanelState {
  return a.detail === 'full' ? { name: a.name, ...cards(a, small), lines: ['Near enough to count.'] }
    : { name: a.name, lines: [`${upper(strengthOf(a))}, under ${FACTION_NAMES[a.faction]}.`, 'Its units cannot be made out yet. Bring an army closer to count them.'] };
}

export const ROSTER_CSS = `
#mapRoot.play .atag span{display:block;white-space:pre;line-height:1.15}
#mapRoot.play .mmarch.cards{width:min(840px,calc(100% - 612px));min-width:330px}
#mapRoot.play .mmarch .mfoot{margin-top:8px}
#mapRoot.play .mmarch h3{margin:0 0 6px;font:700 16px/1.2 "Alegreya Sans",system-ui,sans-serif;color:var(--text)}
#mapRoot.play .mmarch ul{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none;max-height:min(262px,34vh);overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:var(--quiet) transparent}
#mapRoot.play .uc{position:relative;box-sizing:border-box;flex:none;width:74px;margin:0;padding:5px 5px 4px;display:grid;grid-template-rows:26px 34px 20px 7px 15px;row-gap:2px;border:1px solid var(--dusk);border-radius:5px;background:var(--coin);color:var(--text)}
#mapRoot.play .uc.gen{border-color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold)}
#mapRoot.play .uc .ic{width:30px;height:26px;display:flex;align-items:center;justify-content:center;border-radius:4px;background:var(--lead)}
#mapRoot.play .uc svg{width:22px;height:22px;stroke:var(--on);fill:none;stroke-width:2.4;stroke-linecap:round}
#mapRoot.play .uc.gen svg{fill:var(--on)}
#mapRoot.play .uc .nm{font-size:14px;line-height:17px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;align-self:end}
#mapRoot.play .uc .ct{font-size:15px;line-height:20px;color:var(--quiet);white-space:nowrap}
#mapRoot.play .uc .ct b{font-size:18px;color:var(--text)}
#mapRoot.play .uc .bar{display:block;height:7px;border:1px solid var(--quiet);border-radius:2px;box-sizing:border-box;margin:0;background:repeating-linear-gradient(135deg,var(--quiet) 0 1px,transparent 1px 4px)}
#mapRoot.play .uc .bar i{display:block;height:100%;background:var(--gold)}
#mapRoot.play .uc .wd{font:700 14px/15px "Alegreya Sans",system-ui,sans-serif;white-space:nowrap}
#mapRoot.play .uc.hurt .wd,#mapRoot.play .uc.hurt .ct b{color:var(--ember)}
#mapRoot.play .uc.hurt .bar i{background:var(--ember)}
#mapRoot.play .uc.bad{background:repeating-linear-gradient(135deg,rgba(238,106,44,.16) 0 5px,transparent 5px 10px),var(--coin)}
@media (max-height:500px){
  #mapRoot.play .mmarch.cards{width:auto;min-width:0;max-width:none;right:calc(max(8px,env(safe-area-inset-right)) + 190px)}
  #mapRoot.play .mmarch .mfoot{margin-top:4px}
  #mapRoot.play .mmarch ul{flex-wrap:nowrap;gap:4px;max-height:none;overflow:auto hidden;touch-action:pan-x;padding-bottom:3px}
  #mapRoot.play .uc{width:auto;min-width:82px;padding:3px 5px;grid-template:18px 16px 6px 14px / 22px 1fr;column-gap:4px;row-gap:2px}
  #mapRoot.play .uc .ic{width:22px;height:18px}
  #mapRoot.play .uc svg{width:16px;height:16px}
  #mapRoot.play .uc .ct{grid-area:1/2;font-size:14px;line-height:18px}
  #mapRoot.play .uc .ct b{font-size:15px}
  #mapRoot.play .uc .nm{grid-area:2/1/3/3;display:block;white-space:nowrap;font-size:14px;line-height:16px}
  #mapRoot.play .uc .bar{grid-area:3/1/4/3;height:6px}
  #mapRoot.play .uc .wd{grid-area:4/1/5/3;font-size:14px;line-height:14px;min-height:14px}
}
`;
