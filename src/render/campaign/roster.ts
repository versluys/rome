// An army's units as small cards (#280), the garrison of a place as the same cards (#297), and what is said of an
// army or a place that is not the player's. Strings only, so the tests can read every word. `rosterHtml` escapes what it prints: names come from a save.
import { ICONS } from '../hud/icons';
import { ELITE_TIP, eliteHtml } from '../hud/elite-mark';
import { kitHtml, kitTip, signTips } from '../hud/kit-marks';
import { joinTips, tipAttr } from '../../ui/tip';
import type { PanelState, PanelTab } from '../map/army/panel';
import { FACTION_COLORS } from '../style/palettes';
import { FACTION_NAMES } from '../../shared/campaign';
import { count, garrisonAs, menOf, strengthOf, type Force, type SeenArmy, type SeenPlace, type SeenUnit, called } from './seen';

const esc = (t: string): string => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
export const upper = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/** How hurt a unit is, in a word under its number. A few men short is not worth one. */
export const hurt = (u: Pick<SeenUnit, 'men' | 'full'>): '' | 'Hurt' | 'Mauled' => (u.men * 2 <= u.full ? 'Mauled' : u.men * 10 < u.full * 9 ? 'Hurt' : '');

const HURT = { Hurt: 'More than a tenth of its men are gone.', Mauled: 'Half of its men or more are gone.' } as const, LEADS = 'Leads the army.';
/** What the marks on these cards mean, for whoever has no mouse to point with. */
export const cardTips = (units: readonly SeenUnit[]): string => joinTips(units.some(u => u.general) && `Gold frame\t${LEADS}`, units.some(u => u.elite) && ELITE_TIP.replace('Elite\t', 'Wreath\tAn elite unit. '), signTips(units), ...(['Hurt', 'Mauled'] as const).map(w => units.some(u => hurt(u) === w) && `${w}\t${HURT[w]}`));

/**
 * One card. The men missing show four ways: the number, a word, the hatched end of the bar, and the color.
 * Beside the icon a sword and a breastplate, for better arms and armor (#359). Experience will go in the top right corner.
 */
function card(u: SeenUnit, pick: boolean): string {
  const word = hurt(u);
  return `<li class="uc${u.general ? ' gen' : ''}${word ? (word === 'Hurt' ? ' hurt' : ' hurt bad') : ''}"${tipAttr(joinTips(`${u.name}\t${u.kind}, ${u.men} of ${u.full} men.${u.general ? ` ${LEADS}` : ''}`, u.elite && ELITE_TIP, kitTip(u.kit), word && `${word}\t${HURT[word]}`))}${pick ? ` data-unit="${u.id}" role="button" tabindex="0" aria-pressed="false"` : ''}>`
    + `<span class="ic" aria-hidden="true">${ICONS[u.cls]}</span>${eliteHtml(u, false)}${kitHtml(u.kit)}<span class="nm">${esc(u.name)}</span><span class="ct"><b>${u.men}</b>/${u.full}</span>`
    + `<span class="bar" aria-hidden="true"><i style="width:${Math.max(u.men ? 4 : 0, Math.round((100 * u.men) / u.full))}%"></i></span><span class="wd">${word}</span></li>`;
}

/** "397 men in 10 units". */
const total = (a: { readonly units: readonly SeenUnit[] }): string => `${count(menOf(a), 'man', 'men')} in ${count(a.units.length, 'unit')}`;
/** The cards of an army or garrison he can count, or nothing. `pick`: he can pick them. */
export function rosterHtml(a: Force, pick = false): string | undefined {
  if (a.detail !== 'full') return undefined;
  const c = FACTION_COLORS[a.faction];
  return `<ul ${pick ? 'role="group"' : 'tabindex="0"'} aria-label="Units of the ${esc(a.name)}" style="--lead:${c.lead};--on:${c.ink}">${a.units.map(u => card(u, pick)).join('')}</ul>`;
}

/** The panel's part of it. */
export const cards = (a: Force, pick = false): Pick<PanelState, 'note' | 'roster'> => ({ roster: rosterHtml(a, pick), ...(a.detail === 'full' && { note: total(a) }) });
const CLOSER = 'Bring an army closer to count them.';

/** Who leads it, which is what an army is called on the map (Eric, #321). */
export const shortName = (a: Pick<SeenArmy, 'name'>): string => called(a.name).replace(/^the /, '');
/** The tag over an army on the map: the size of a rough sighting on a line of its own, so the tag stays narrow. */
export const tagText = (a: SeenArmy): string => (a.detail === 'full' ? `${shortName(a)}, ${menOf(a).toLocaleString('en-US')}` : a.size ? `${shortName(a)}\n${a.size}` : shortName(a));

/** Everybody in one hex, to pick one from, when there is more than one: the armies, then the place, then the fleets and the harbor (`sea`). */
export function tabs(armies: readonly SeenArmy[], place: SeenPlace | undefined, on: { readonly army?: number; readonly place?: string }, sea: readonly PanelTab[] = []): PanelTab[] {
  if (armies.length + (place ? 1 : 0) + sea.length < 2) return [];
  return [...armies.map((a): PanelTab => ({ id: `a:${a.id}`, label: a.detail === 'full' ? tagText(a) : shortName(a), on: a.id === on.army })),
    ...(place ? [{ id: `p:${place.id}`, label: `${place.name}${place.inside === 'nobody' ? ', empty' : place.inside === 'full' ? `, ${count(place.units.length, 'unit')}` : ''}`, on: place.id === on.place, place: true }] : []), ...sea];
}

/** The panel for an army that is not his. */
export function inspect(a: SeenArmy): PanelState {
  return a.detail === 'full' ? { name: shortName(a), ...cards(a), note: `${FACTION_NAMES[a.faction]}, ${cards(a).note}`, lines: [], help: cardTips(a.units) }
    : { name: shortName(a), note: FACTION_NAMES[a.faction], facts: [{ text: upper(strengthOf(a)), tip: `Its units cannot be made out yet. ${CLOSER}` }], lines: [] };
}

/** What the card of a hex says of the garrison there. */
export const garrisonWords = (p: SeenPlace): string => (p.inside === 'unseen' ? 'Cannot be seen from here' : p.inside === 'nobody' ? 'Nobody inside' : p.inside === 'rough' ? upper(p.size) : total(p));

/** The panel of a capital or a town. `region`: the name of its region. */
export function inspectPlace(p: SeenPlace, region: string): PanelState {
  const note = `${p.kind === 'capital' ? 'Capital' : `Town in the ${region} region`}, held by ${FACTION_NAMES[p.faction]}`;
  if (p.inside === 'full') { const c = cards(garrisonAs(p), p.mine); return { name: p.name, ...c, note: `${note}. ${c.note}`, lines: [], help: cardTips(p.units) }; }
  const fact = p.inside === 'unseen' ? { text: 'Garrison not in sight', tip: 'You cannot see from here who is inside. Bring an army closer.' }
    : p.inside === 'rough' ? { text: `${upper(p.size)} inside`, tip: CLOSER }
      : p.mine ? { text: 'Nobody guards it', tip: 'An enemy who marches in takes it. An army of yours that stands here can put units inside.' } : { text: 'Nobody inside', tip: 'It is yours when an army of yours marches in.' };
  return { name: p.name, note, facts: [fact], lines: [] };
}

export const ROSTER_CSS = `
#mapRoot.play .atag span{display:block;white-space:pre;line-height:1.15}
#mapRoot.play .mmarch.cards{max-width:min(840px,calc(100% - 612px))}
#mapRoot.play .mmarch .mfoot{margin-top:8px}
#mapRoot.play .mmarch ul{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none;max-height:min(262px,34vh);overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:var(--quiet) transparent}
#mapRoot.play .uc{position:relative;box-sizing:border-box;flex:none;width:84px;margin:0;padding:5px 5px 4px;display:grid;grid-template-rows:26px 34px 20px 7px 15px;row-gap:2px;border:1px solid var(--dusk);border-radius:5px;background:var(--coin);color:var(--text)}
#mapRoot.play .uc.gen{border-color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold)}
#mapRoot.play .uc .ic{width:30px;height:26px;display:flex;align-items:center;justify-content:center;border-radius:4px;background:var(--lead)}
#mapRoot.play .uc svg{width:22px;height:22px;stroke:var(--on);fill:none;stroke-width:2.4;stroke-linecap:round}
#mapRoot.play .uc.gen svg{fill:var(--on)}
#mapRoot.play .uc .kt{position:absolute;left:39px;top:9px;display:flex;color:var(--light)}
#mapRoot.play .uc .kp{display:block;width:18px;height:18px;background:currentColor;-webkit-mask:var(--i) center/contain no-repeat;mask:var(--i) center/contain no-repeat}
#mapRoot.play .uc .nm{font-size:14px;line-height:17px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;align-self:end}
#mapRoot.play .uc .ct{font-size:15px;line-height:20px;color:var(--quiet);white-space:nowrap}
#mapRoot.play .uc .ct b{font-size:18px;color:var(--text)}
#mapRoot.play .uc .bar{display:block;height:7px;border:1px solid var(--quiet);border-radius:2px;box-sizing:border-box;margin:0;background:repeating-linear-gradient(135deg,var(--quiet) 0 1px,transparent 1px 4px)}
#mapRoot.play .uc .bar i{display:block;height:100%;background:var(--gold)}
#mapRoot.play .uc .wd{font:700 14px/15px "Alegreya Sans",system-ui,sans-serif;white-space:nowrap}
#mapRoot.play .uc.hurt .wd,#mapRoot.play .uc.hurt .ct b{color:var(--ember)}
#mapRoot.play .uc.hurt .bar i{background:var(--ember)}
#mapRoot.play .uc.bad{background:repeating-linear-gradient(135deg,rgba(238,106,44,.16) 0 5px,transparent 5px 10px),var(--coin)}
#mapRoot.play .uc[data-unit]{cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:manipulation}
#mapRoot.play .uc[data-unit]:hover{background-color:var(--raised)}
#mapRoot.play .uc:focus-visible{outline:2px solid var(--light);outline-offset:1px}
#mapRoot.play .uc[aria-pressed=true]{border-color:var(--light);box-shadow:inset 0 0 0 2px var(--light);background-color:var(--raised)}
#mapRoot.play .uc[aria-pressed=true]::after{content:"\\2713";position:absolute;right:3px;bottom:3px;width:18px;height:18px;border-radius:50%;background:var(--light);color:var(--coin);font:700 14px/18px system-ui,sans-serif;text-align:center}
#mapRoot.play .mtop{margin-bottom:6px}
#mapRoot.play .mtabs{display:flex;flex-wrap:wrap;gap:6px}
#mapRoot.play .mtabs button{display:inline-flex;flex-direction:row;align-items:center;white-space:nowrap;background:transparent;border:1px solid var(--quiet);color:var(--text);padding:0 12px;font:700 16px/1 "Alegreya Sans",system-ui,sans-serif}
#mapRoot.play .mtabs button.on{background:var(--raised);border-color:var(--gold);box-shadow:inset 0 -4px 0 var(--gold)}
#mapRoot.play .mtabs .place::before{content:"";display:inline-block;width:13px;height:11px;margin-right:7px;background:currentColor;clip-path:polygon(0 0,22% 0,22% 25%,39% 25%,39% 0,61% 0,61% 25%,78% 25%,78% 0,100% 0,100% 100%,62% 100%,62% 55%,38% 55%,38% 100%,0 100%)}
#mapRoot.play .macts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
#mapRoot.play .macts button{white-space:nowrap;padding:0 16px}
#mapRoot.play .macts .on{background:var(--gold);color:var(--coin)}
@media (max-height:500px){
  #mapRoot.play .mtop{margin-bottom:3px}
  #mapRoot.play .mtabs{flex-wrap:nowrap;overflow-x:auto;touch-action:pan-x;scrollbar-width:none}
  #mapRoot.play .mtabs button{flex:none;font-size:14px}
  #mapRoot.play .macts{gap:6px;margin-top:4px;flex-wrap:nowrap;overflow-x:auto;touch-action:pan-x;scrollbar-width:none}
  #mapRoot.play .macts button{flex:none;padding:0 12px}
  #mapRoot.play .uc[aria-pressed=true]::after{width:16px;height:16px;font-size:12px;line-height:16px}
  #mapRoot.play .mmarch.cards{max-width:calc(100% - max(8px,env(safe-area-inset-left)) - max(8px,env(safe-area-inset-right)) - 190px)}
  #mapRoot.play .mmarch .mfoot{margin-top:4px}
  #mapRoot.play .mmarch ul{flex-wrap:nowrap;gap:4px;max-height:none;overflow:auto;touch-action:pan-x pan-y;padding-bottom:3px}
  #mapRoot.play .uc{width:auto;min-width:82px;padding:3px 5px;grid-template:18px 16px 6px 14px / 22px 1fr;column-gap:4px;row-gap:2px}
  #mapRoot.play .uc .ic{width:22px;height:18px}
  #mapRoot.play .uc svg{width:16px;height:16px}
  #mapRoot.play .uc .ct{grid-area:1/2;font-size:14px;line-height:18px}
  #mapRoot.play .uc .ct b{font-size:15px}
  #mapRoot.play .uc .kt{position:static;grid-area:4/1/5/3;justify-self:start}
  #mapRoot.play .uc .kp{width:14px;height:14px}
  #mapRoot.play .uc .kt~.wd{padding-left:32px}
  #mapRoot.play .uc.hurt .kt~.wd{padding-right:18px}
  #mapRoot.play .uc .nm{grid-area:2/1/3/3;display:block;white-space:nowrap;font-size:14px;line-height:16px}
  #mapRoot.play .uc .bar{grid-area:3/1/4/3;height:6px}
  #mapRoot.play .uc .wd{grid-area:4/1/5/3;font-size:14px;line-height:14px;min-height:14px}
}
`;
