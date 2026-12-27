// The campaign's page furniture over the map (#253): the bar with Menu, the news in the engine's own
// words, and the card when two armies meet. How things work is in tooltips (src/ui/tip.ts, #300). Colors come from the screens around it (src/screens/look.ts,
// after docs/screens/design-guide.md) through their CSS variables. The march panel and the End turn box
// are the map's own (../map/army/panel.ts); here they only get the campaign's sizes and colors.
import type { SiegeSpec } from '../../shared/battle';
import { FACTION_NAMES, type AccountLine, type CampaignEvent, type CampaignState, type RealmView, type SettleOffer, seasonOf, yearOf } from '../../shared/campaign';
import { h } from '../../ui/aar/dom';
import { joinTips, mark, term } from '../../ui/tip';
import type { GroundWords } from '../land/words';
import { END_TURN, nextTip } from '../map/army/panel';
import { SEASON_WORDS } from '../map/army/words';
import { moveTip } from '../map/ui';
import { FACTION_COLORS } from '../style/palettes';
import { ELITE_MARK, ELITE_TIP } from '../hud/elite-mark';
import { kitCounts } from '../hud/kit-marks';
import { battleHelp, battleTitle, loss, NO_RETREAT, partsOf, SETTLE_LOSS, settleTip, settleWords, standsAt, type Meeting } from './fight';
import { ROSTER_CSS, upper } from './roster';
import { CARAVAN_CSS } from './caravan-marks';
import { ENVOY_CSS } from './envoy-marks';
import { SEA_CSS } from './sea';
import { CAPTION_CSS } from './sea-caption';
import { REPORT_CSS } from './sea-report';
import { SHOW_CSS } from './sea-show';
import { gatePic, gateWords, SIEGE_CSS } from './siege';
import { SQUALL_CSS } from './squall';
import { count, menOf, type Force } from './seen';
import type { Choice } from './turns';

/** A phone held upright (402 x 714): the bar takes two rows, and the panel lies across the window over the turn box, which is one row. */
const UPRIGHT_CSS = `
@media (max-width:600px){
  #mapRoot.play{--l:max(8px,env(safe-area-inset-left));--r:max(8px,env(safe-area-inset-right));--b:max(8px,env(safe-area-inset-bottom))}
  #mapRoot.play button{min-width:44px;padding:0 12px;font-size:15px}
  #mapRoot.play .cbar{left:var(--l);right:var(--r);flex-wrap:wrap;gap:6px 8px;padding:5px 6px}
  #mapRoot.play .cbar .who{flex:1 1 90px}
  #mapRoot.play .cbar .purse{flex:none;font-size:14px;padding:2px 8px}
  #mapRoot.play .mbar{top:calc(max(8px,env(safe-area-inset-top)) + 116px);left:var(--l);right:var(--r);max-width:none}
  #mapRoot.play .news,#mapRoot.play .news.low{left:var(--l);right:var(--r);top:calc(max(8px,env(safe-area-inset-top)) + 116px);width:auto;max-height:26%}
  #mapRoot.play .back,#mapRoot.play .back.low{top:calc(max(8px,env(safe-area-inset-top)) + 116px)}
  #mapRoot.play .minfo{left:var(--l);right:var(--r);bottom:calc(var(--b) + 66px);width:auto;max-height:34%}
  #mapRoot.army .minfo{display:none}
  #mapRoot.play .mturn{left:var(--l);right:var(--r);bottom:var(--b);display:flex;align-items:center;gap:8px;padding:5px 5px 5px 12px}
  #mapRoot.play .mturn div{min-width:0;font-size:16px}
  #mapRoot.play .mturn .mnext{order:0;flex:1;margin:0}
  #mapRoot.play .mturn>button:not(.mnext){order:1}
  #mapRoot.play .mmarch,#mapRoot.play .mmarch.cards{left:var(--l);right:var(--r);bottom:calc(var(--b) + 66px);width:auto;min-width:0!important;max-width:none;max-height:56%;transform:none;overflow-y:auto;touch-action:pan-y;padding:8px 10px}
  #mapRoot.play .mmarch.mini .mwords{display:grid;grid-template-columns:auto 1fr;gap:6px 10px}
  #mapRoot.play .mmarch.mini .mside{grid-column:1/3;justify-content:flex-end;gap:8px}
  #mapRoot.play .mmarch.mini .mside .btns{flex:1}
  #mapRoot.play .mmarch.mini .mside .btns button{flex:1 1 auto}
  #mapRoot.play .mmarch ul{max-height:none}
  #mapRoot.play .ways{grid-auto-flow:row;gap:7px}
  #mapRoot.play .way{grid-template:auto auto/52px 1fr auto;min-height:72px;padding:8px 12px;font-size:15px;column-gap:12px;row-gap:1px}
  #mapRoot.play .way svg{grid-area:1/1/3/2;width:52px;height:44px;align-self:center}
  #mapRoot.play .way b{font-size:16px}
  #mapRoot.play .way .does{grid-area:2/2/3/4}
  #mapRoot.play .way .when{grid-area:1/3}
  #mapRoot.play.facing .news{display:none}
  #mapRoot.play .meet{--pad:14px;width:calc(100% - 16px);padding:14px}
  #mapRoot.play .meet .sides{grid-template-columns:1fr;gap:8px}
  #mapRoot.play .meet .row button{flex:1;min-width:0}
}
`;

const CSS = `
#mapRoot.play{-webkit-tap-highlight-color:transparent;--bronze2:var(--gold);--ink:var(--text);--mute:var(--quiet);font:16px/1.35 "Alegreya Sans",system-ui,sans-serif;color:var(--text)}
#mapRoot.play .panel{background:rgba(38,29,33,.95);padding:10px 14px}
#mapRoot.play .panel>*{margin-top:0}
#mapRoot.play button{min-height:46px}
#mapRoot.play .cbar{position:absolute;left:max(8px,env(safe-area-inset-left));top:max(8px,env(safe-area-inset-top));display:flex;align-items:center;gap:12px;padding:6px 14px 6px 6px}
#mapRoot.play .cbar strong{display:block;font:700 19px/1.1 Cinzel,Georgia,serif;color:var(--gold)}
#mapRoot.play .cbar .who{border-left:5px solid var(--fc);padding-left:10px;white-space:nowrap}
#mapRoot.play .cbar .purse{display:grid;gap:1px;padding:3px 12px;border:1px solid var(--dusk);background:transparent;color:var(--text);font:16px/1.2 "Alegreya Sans",system-ui,sans-serif;text-align:left;white-space:nowrap}
#mapRoot.play .cbar .purse b{font-size:17px}
#mapRoot.play .cbar .purse i{font-style:normal;color:var(--quiet)}
#mapRoot.play .cbar .purse .low,#mapRoot.play .cbar .purse .low i{color:var(--ember)}
#mapRoot.play .cbar .on{background:var(--raised)}
#mapRoot.play .mbar{display:none;top:calc(max(8px,env(safe-area-inset-top)) + 68px)}
#mapRoot.play.tools .mbar{display:flex}
#mapRoot.play .mbar h1,#mapRoot.play .mbar .mcbtn{display:none}
#mapRoot.play .mbar .on{background:var(--gold);color:var(--coin)}
#mapRoot.play .msurvey{min-height:46px;border-color:var(--gold);border-radius:6px;background:var(--coin);color:var(--text);font:700 17px/1.15 "Alegreya Sans",system-ui,sans-serif}
#mapRoot.play .mlegend{top:auto;bottom:calc(max(8px,env(safe-area-inset-bottom)) + 120px);font-size:15px}
#mapRoot.play .minfo{width:290px;max-height:calc(100% - 150px)}
#mapRoot.play .minfo h2,#mapRoot.play .mmarch h2{font:700 18px/1.2 Cinzel,Georgia,serif}
#mapRoot.play table{font-size:15px}
#mapRoot.play td{white-space:normal;vertical-align:top;border-color:var(--dusk)}
#mapRoot.play .mturn{display:grid;grid-template-columns:1fr auto;gap:6px 12px}
#mapRoot.play .mturn div,#mapRoot.play .mturn button{white-space:nowrap}
#mapRoot.play .mturn{padding:6px 6px 6px 14px}
#mapRoot.play .mturn div{font:700 18px/1.15 Cinzel,Georgia,serif}
#mapRoot.play .mturn small{font:15px/1.2 "Alegreya Sans",system-ui,sans-serif}
#mapRoot.play .mturn button,#mapRoot.play .mmarch [data-do=march]{background:var(--gold);color:var(--coin)}
#mapRoot.play .mturn .mnext{order:-1;grid-column:1/3;margin-left:-8px;background:transparent;border:1px solid var(--quiet);color:var(--text)}
#mapRoot.play .mturn .mnext{white-space:pre;line-height:1.2}
#mapRoot.play .mturn .mnext.waiting{border-color:var(--gold);border-left-width:6px}
#mapRoot.play .mmarch{max-width:calc(100% - 640px);bottom:max(8px,env(safe-area-inset-bottom))}
#mapRoot.play .mmarch h2>span{font:15px "Alegreya Sans",system-ui,sans-serif}
#mapRoot.play .mmarch p{font-size:16px}
#mapRoot.play .mmarch p.no{color:var(--ember);font-weight:700}
#mapRoot.play .atag{font:700 15px/1 "Alegreya Sans",system-ui,sans-serif;background:rgba(26,18,12,.85)}
#mapRoot.play .mlabels .pass,#mapRoot.play .mlabels .xing,#mapRoot.play .mlabels .town{font-size:14px}
#mapRoot.play .mlabels .peak,#mapRoot.play .mlabels .peak small,#mapRoot.play .mlabels .river{font-size:14px}
#mapRoot.play .news{position:absolute;right:max(8px,env(safe-area-inset-right));top:max(8px,env(safe-area-inset-top));width:min(400px,46%);max-height:46%;overflow-y:auto;touch-action:pan-y;display:flex;gap:10px;align-items:flex-start;padding:10px 8px 10px 14px}
#mapRoot.play .news ul{flex:1;display:flex;flex-direction:column;gap:6px;margin:0;padding:0;list-style:none}
#mapRoot.play .news li{margin:0}
#mapRoot.play .news .was{position:sticky;bottom:-10px;z-index:1;margin-top:2px;padding:4px 0 6px;border-top:1px solid var(--dusk);background:var(--panel)}
#mapRoot.play .news .was .go{color:var(--gold);text-decoration:none}
#mapRoot.play .news>button{position:sticky;top:0;z-index:2;background:var(--panel)}
#mapRoot.play .news .no{color:var(--ember);font-weight:700}
#mapRoot.play .news button{flex:none;min-width:46px;padding:0}
#mapRoot.play .news .go{display:block;width:100%;max-width:none;min-height:0;padding:3px 0;border:0;border-radius:0;font:16px/1.35 "Alegreya Sans",system-ui,sans-serif;text-align:left;text-decoration:underline;text-decoration-color:var(--dusk);text-underline-offset:3px}
#mapRoot.play .meet{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(620px,calc(100% - 32px));max-height:calc(100% - 16px);overflow-y:auto;touch-action:pan-y;padding:18px 20px;display:flex;flex-direction:column;gap:12px;border-color:var(--gold);background:var(--panel)}
#mapRoot.play .meet header{display:flex;align-items:center;justify-content:space-between;gap:12px}
#mapRoot.play .meet .loss{color:var(--ember);font-weight:700}
#mapRoot.play .meet h2{font:700 24px/1.15 Cinzel,Georgia,serif;color:var(--gold);margin:0}
#mapRoot.play .meet p{margin:0}
#mapRoot.play .meet .sides{display:grid;grid-template-columns:1fr 1fr;gap:12px}
#mapRoot.play .meet .side{display:flex;gap:12px;padding:12px;border-radius:6px;background:var(--coin)}
#mapRoot.play .meet .side i{flex:none;width:16px;border:1px solid var(--quiet);border-radius:3px;background:linear-gradient(90deg,var(--lead) 62%,var(--trim) 62%)}
#mapRoot.play .meet .side strong{display:block;font:700 19px/1.15 Cinzel,Georgia,serif;color:var(--gold)}
#mapRoot.play .meet .side b{font-size:20px}
#mapRoot.play .meet .kt{display:inline-flex;align-items:center;gap:3px;margin-left:10px;padding:1px 7px 1px 4px;border:1px solid var(--dusk);border-radius:5px;color:var(--gold);font-weight:700;vertical-align:-4px;cursor:help}
#mapRoot.play .meet .side .kp{display:block;width:19px;height:19px;border:0;border-radius:0;background:currentColor;-webkit-mask:var(--i) center/contain no-repeat;mask:var(--i) center/contain no-repeat}
#mapRoot.play .meet .side .kp:not(:first-child){margin-left:5px}
#mapRoot.play .back{position:absolute;left:50%;top:max(8px,env(safe-area-inset-top));transform:translateX(-50%);z-index:3;padding:0 18px 0 14px;background:var(--gold);color:var(--coin);font:700 17px/1.15 "Alegreya Sans",system-ui,sans-serif;white-space:nowrap}
#mapRoot.play .back.low{top:calc(max(8px,env(safe-area-inset-top)) + 68px)}
#mapRoot.play.facing .back{display:none}
#mapRoot.play .meet{--pad:18px}
#mapRoot.play .meet .settled p:first-child{font-weight:700}
#mapRoot.play .meet .row{position:sticky;bottom:calc(-1*var(--pad));z-index:1;display:flex;gap:10px;justify-content:flex-end;margin-bottom:calc(-1*var(--pad));padding-bottom:var(--pad);background:var(--panel);box-shadow:0 -6px 6px -2px var(--panel)}
#mapRoot.play .meet .row button{min-width:120px}
#mapRoot.play.facing .mturn,#mapRoot.play.facing .mmarch{display:none}
@media (max-height:500px){
  #mapRoot.play{font-size:15px}
  #mapRoot.play button{min-height:44px;min-width:44px;font-size:15px;padding:0 12px}
  #mapRoot.play .cbar{padding:4px 12px 4px 4px;gap:8px}
  #mapRoot.play .cbar strong{font-size:16px}
  #mapRoot.play .cbar .purse{font-size:14px;line-height:1.15;padding:2px 8px}
  #mapRoot.play .cbar .purse b{font-size:15px}
  #mapRoot.play .mbar{top:calc(max(8px,env(safe-area-inset-top)) + 58px);max-width:min(560px,60%)}
  #mapRoot.play .msurvey{min-height:44px;font-size:15px}
  #mapRoot.play .news{width:min(300px,38%);max-height:calc(100% - 136px);font-size:14px;padding:6px 6px 6px 10px}
  #mapRoot.play .news.low{top:calc(max(8px,env(safe-area-inset-top)) + 58px);max-height:calc(100% - 190px)}
  #mapRoot.play.army .news{max-height:112px}
  #mapRoot.play .news .go{font-size:14px;line-height:1.3;min-height:0;padding:3px 0}
  #mapRoot.play .minfo{width:240px;max-height:calc(100% - 76px)}
  #mapRoot.play table{font-size:14px}
  #mapRoot.play .mmarch{padding:6px 10px;max-width:calc(100% - max(8px,env(safe-area-inset-left)) - max(8px,env(safe-area-inset-right)) - 190px)}
  #mapRoot.play .mlegend{bottom:calc(max(8px,env(safe-area-inset-bottom)) + 112px)}
  #mapRoot.play .minfo h2,#mapRoot.play .mmarch h2{font-size:16px}
  #mapRoot.play .mmarch h2>span,#mapRoot.play .mmarch p{font-size:14px}
  #mapRoot.play .mturn{padding:4px 4px 4px 10px;gap:10px}
  #mapRoot.play .mturn div{font-size:15px}
  #mapRoot.play .mturn small{font-size:14px}
  #mapRoot.play .atag{font-size:13px}
  #mapRoot.play .mlabels .pass,#mapRoot.play .mlabels .xing,#mapRoot.play .mlabels .town,#mapRoot.play .mlabels .peak,#mapRoot.play .mlabels .peak small,#mapRoot.play .mlabels .river{font-size:11px}
  #mapRoot.play .back{font-size:15px}
  #mapRoot.play .back.low{top:calc(max(8px,env(safe-area-inset-top)) + 58px)}
  #mapRoot.play.facing .news{display:none}
  #mapRoot.play .meet{--pad:10px;width:min(760px,calc(100% - 32px));padding:10px 16px;gap:8px}
  #mapRoot.play .meet h2{font-size:20px}
  #mapRoot.play .meet .side{padding:8px 10px}
  #mapRoot.play .meet .side strong{font-size:16px}
  #mapRoot.play .meet .side b{font-size:17px}
}
${ROSTER_CSS}${SIEGE_CSS}${SEA_CSS}${REPORT_CSS}${SQUALL_CSS}${CAPTION_CSS}${SHOW_CSS}${CARAVAN_CSS}${ENVOY_CSS}${UPRIGHT_CSS}`;

const SHOW_TIP = 'Picks what the map shows: regions, rivers, roads and names, or a survey of the land.';
const TREATIES_TIP = 'War, peace and treaties with the other factions, your envoys to them, and what theirs bring you.';
const NEWS_TIP = 'All the news since the campaign began.';
const ARMIES_TIP = 'All your armies and fleets, your generals, and who guards your cities and towns.';
/** Behind the mark on the bar: what a player who has picked nothing yet can do. */
const howTip = (touch: boolean): string => joinTips(`${touch ? 'Tap' : 'Click'} an army, a fleet, a caravan, a trade ship, a harbor, a capital or a town to pick it. ${touch ? 'Tap' : 'Point at'} any other hex to see what is there.`, moveTip(touch), 'Green arrow\tBeside the name of a city of yours: it can begin to grow now.', 'New towns\tAt a harbor that has no town an army of yours can found one. The panel of the harbor says what it takes.',
  touch ? `Show\t${SHOW_TIP}` : 'Escape lets go of what you picked, and opens the menu when nothing is.', `Next army\t${nextTip(touch)}`, `End turn\t${END_TURN}`);

const sum = (lines: readonly AccountLine[]): number => lines.reduce((n, l) => n + l.amount, 0);
const signed = (n: number): string => `${n < 0 ? '\u2212' : '+'}${Math.abs(n).toLocaleString('en-US')}`;
/** Coin and grain on the bar. `low`: what he has runs out at the end of this turn. */
export const purseLines = (r: RealmView): { name: string; now: string; change: string; low: boolean }[] => [
  { name: 'coin', now: r.treasury.coin.toLocaleString('en-US'), change: signed(sum(r.coin)), low: false },
  { name: 'grain', now: r.treasury.grain.toLocaleString('en-US'), change: signed(sum(r.grain) - r.missing), low: r.starving > 0 }];
export const purseTip = (r: RealmView): string => joinTips('What you have, and what the end of this turn adds or takes. Press it for your accounts and taxes.',
  `Coin\t${r.coin.map(l => `${l.label} ${signed(l.amount)}`).join(', ')}.`, `Grain\t${r.grain.map(l => `${l.label} ${signed(l.amount)}`).join(', ')}.`, r.starving > 0 && `Hunger\tThe grain runs out at the end of this turn, and ${count(r.starving, 'man leaves', 'men leave')}.`);

/** The phone puts the news away by itself after this long. */
const NEWS_MS = 14000, NEWS_LINE_MS = 1500;

export interface HudInput {
  root: HTMLElement; small: boolean; touch: boolean;
  menu(): void;
  /** The panel of his whole realm: coin, grain and taxes. */
  realm(): void;
  /** The window with all he has under arms (#341). Without it there is no button for it. */
  armies?(): void;
  /** The window with the other factions (#378). Without it there is no button for it. */
  treaties?(): void;
  /** The news of the whole campaign (#382). Without it there is no button for it. */
  log?(): void;
  /** Show on the map what a line of the news is about. */
  goTo(e: CampaignEvent & { readonly hex: string }): void;
}

/** The two signs and how many of an army's units carry them, and the wreath of its elite. What he cannot count has none. */
const arms = (f: Force): Node[] => {
  if (f.detail !== 'full') return [];
  const sign = (text: string, tip: string, html: string): Node => { const el = h('span', { class: 'kt', role: 'img', tabindex: '0', 'aria-label': text, 'data-tip': tip }); el.innerHTML = html; return el; };
  const k = kitCounts(f.units), best = f.units.filter(u => u.elite), names = best.map(u => u.name).join(' and ');
  return [...(best.length ? [sign(`Elite: ${names}`, ELITE_TIP.replace('\t', `\t${names}. `), ELITE_MARK)] : []), ...(k ? [sign(k.text, k.tip, k.html)] : [])];
};

export class CampaignHud {
  private readonly who = h('div', { class: 'who' });
  /** What he owns and what the end of the turn brings. Opens his realm. */
  private readonly purse = h('button', { type: 'button', class: 'purse', onclick: () => this.i.realm() });
  private readonly list = h('ul', { role: 'log', 'aria-live': 'polite', 'aria-label': 'News' });
  private readonly news: HTMLElement;
  private readonly bar: HTMLElement;
  private card: HTMLElement | null = null;
  private timer = 0;
  /** The lines about armies that walk, since the last order. */
  private readonly walked = new Map<string, HTMLElement>();

  private readonly treaties: HTMLButtonElement | null;
  constructor(private readonly i: HudInput) {
    const tools = h('button', { type: 'button', 'aria-expanded': 'false', text: 'Show', 'data-tip': SHOW_TIP, onclick: () => { const on = i.root.classList.toggle('tools'); tools.classList.toggle('on', on); tools.setAttribute('aria-expanded', String(on)); } });
    this.news = h('div', { class: 'news panel', hidden: true }, this.list, h('button', { type: 'button', 'aria-label': 'Close the news', text: '\u00d7', onclick: () => this.quiet() }));
    this.treaties = i.treaties ? h('button', { type: 'button', text: 'Treaties', 'data-tip': TREATIES_TIP, onclick: () => i.treaties?.() }) : null;
    i.root.append(h('style', { text: CSS }), this.bar = h('div', { class: 'cbar panel' }, h('button', { type: 'button', text: 'Menu', onclick: () => i.menu() }), this.who, this.purse, ...(i.armies ? [h('button', { type: 'button', text: 'Armies', 'data-tip': ARMIES_TIP, onclick: () => i.armies?.() })] : []), ...(this.treaties ? [this.treaties] : []), ...(i.log ? [h('button', { type: 'button', text: 'News', 'data-tip': NEWS_TIP, onclick: () => i.log?.() })] : []), tools, mark(joinTips(howTip(i.touch), i.touch && i.armies && `Armies\t${ARMIES_TIP}`, i.touch && i.treaties && `Treaties\t${TREATIES_TIP}`, i.touch && i.log && `News\t${NEWS_TIP}`), 'How to play')), this.news);
  }

  /** `callers`: envoys of others who wait for his answer. */
  setState(s: CampaignState, realm: RealmView, callers = 0): void {
    if (this.treaties) { this.treaties.replaceChildren('Treaties', ...(callers ? [h('b', { class: 'callers', text: String(callers) })] : [])); this.treaties.setAttribute('aria-label', callers ? `Treaties, ${callers === 1 ? 'an envoy waits' : `${callers} envoys wait`} for your answer` : 'Treaties'); }
    this.purse.replaceChildren(...purseLines(realm).map(l => h('span', { class: l.low ? 'low' : '' }, h('b', { text: l.now }), ` ${l.name} `, h('i', { text: l.change }))));
    this.purse.dataset.tip = purseTip(realm);
    this.who.style.setProperty('--fc', FACTION_COLORS[s.player].trim);
    this.who.replaceChildren(h('strong', { text: FACTION_NAMES[s.player] }), ...(this.i.small ? [] : [`${SEASON_WORDS[seasonOf(s.turn)]}, year ${yearOf(s.turn)}`])) // on a phone the season stands beside End turn only;
  }

  // ---- the way back ----

  private way: HTMLElement | null = null;
  /** He was sent here from the supply chain and can go back to it, until he does something else (`stay`). */
  offerBack(back: () => void): void {
    this.stay();
    this.way = h('button', { type: 'button', class: 'back', 'data-tip': 'Opens the supply chain again where you left it.', text: '\u2190 Back to the supply chain', onclick: () => { this.stay(); back(); } });
    this.i.root.append(this.way);
    // In the middle of the upper edge, or under the bar where that reaches so far.
    this.way.classList.toggle('low', this.way.offsetLeft - this.way.offsetWidth / 2 < this.bar.offsetLeft + this.bar.offsetWidth + 8);
  }
  stay(): void { this.way?.remove(); this.way = null; }

  // ---- news ----

  /** A new order: what happened before it is old. */
  clear(): void { this.list.replaceChildren(); this.walked.clear(); this.before = []; this.news.hidden = true; }
  /** What was told before a battle and may not have been read, for its card lay over it. It stands under what the battle brought. */
  recall(events: readonly CampaignEvent[]): void {
    if (!events.length) return;
    // Its heading stays in sight at the lower edge while what the battle brought fills the panel, and a press goes there.
    const head = h('li', { class: 'was' }, h('button', { type: 'button', class: 'go', text: `Before the battle, ${count(events.length, 'line')}`, onclick: () => { this.news.scrollTop = head.offsetTop - 8; } }));
    this.before = [head, ...events.map(e => h('li', {}, this.words(e)))];
    this.list.append(...this.before); this.shown();
  }
  private before: readonly HTMLElement[] = [];
  private words(e: CampaignEvent): HTMLElement { const { hex } = e; return hex ? h('button', { type: 'button', class: 'go', 'data-tip': 'Shows it on the map.', text: e.text, onclick: () => this.i.goTo({ ...e, hex }) }) : h('span', { text: e.text }); }
  tell(e: CampaignEvent): void {
    const walks = e.kind === 'marched' || e.kind === 'spotted' ? `${e.army}|${e.text}` : '';
    // An army that goes in and out of sight is told of each time. The last one stays: it shows where the army is now.
    this.walked.get(walks)?.remove();
    const line = this.add(this.words(e));
    if (walks) this.walked.set(walks, line);
  }
  /** The engine will not do that, and says why. */
  refuse(reason: string): void { this.clear(); this.add(h('span', { class: 'no', role: 'alert', text: reason })); }
  private add(n: Node): HTMLElement {
    const line = h('li', {}, n);
    for (const old of this.before) old.remove();
    this.list.append(line, ...this.before);
    this.shown();
    if (this.before.length) line.scrollIntoView?.({ block: 'nearest' }); else this.news.scrollTop = this.news.scrollHeight;
    return line;
  }
  private shown(): void {
    this.news.hidden = false;
    // Beside the bar, or under it where the window is too narrow for both.
    this.news.classList.toggle('low', this.i.small && this.news.offsetLeft < this.bar.offsetLeft + this.bar.offsetWidth + 6);
    this.rest();
  }
  /** On a phone the news goes by itself, but not while a card lies over it, and later when there is more to read. */
  private rest(): void {
    clearTimeout(this.timer);
    if (this.i.small && !this.card && this.list.childElementCount) this.timer = window.setTimeout(() => this.quiet(), NEWS_MS + NEWS_LINE_MS * Math.max(0, this.list.childElementCount - 4));
  }
  private quiet(): void { this.news.hidden = true; }

  // ---- two armies meet ----

  /** Who meets whom, and Fight. With an offer, Settle beside it. Comes back with the one the player presses. */
  meet(m: Meeting, place: string, offer: SettleOffer | null = null, ground: GroundWords | null = null, siege?: SiegeSpec): Promise<Choice> {
    this.unmeet();
    const side = (k: 0 | 1) => {
      const x = m.armies[k], el = h('div', { class: 'side' }, h('i', { 'aria-hidden': 'true' }), h('div', {}, ...partsOf(x).flatMap(f => [h('strong', { text: upper(f.name) }), ...(f.detail === 'full' ? [h('b', { text: menOf(f).toLocaleString('en-US') }), ` men in ${count(f.units.length, 'unit')}`, ...arms(f)] : [upper(f.size)]), h('br')]), standsAt(m, k)));
      el.style.setProperty('--lead', FACTION_COLORS[x.faction].lead); el.style.setProperty('--trim', FACTION_COLORS[x.faction].trim);
      return el;
    };
    const gate = (g: SiegeSpec) => { const w = gateWords(g, m.me === 0), p = h('p', { class: 'gate' }), pic = h('i', { 'aria-hidden': 'true' }); pic.innerHTML = gatePic(g); p.append(pic, term(w.text, w.tip, true)); return p; };
    return new Promise(done => {
      const fight = h('button', { type: 'button', class: 'main', text: 'Fight', 'data-tip': NO_RETREAT, onclick: () => { fight.disabled = true; if (settle) settle.disabled = true; fight.textContent = 'Saving'; done('fight'); } });
      const settle = offer && h('button', { type: 'button', text: 'Settle', 'data-tip': joinTips(settleTip(offer, m.me, !!m.place), SETTLE_LOSS), onclick: () => { this.unmeet(); done('settle'); } });
      this.card = h('section', { class: 'meet panel', 'aria-labelledby': 'meetTitle' }, h('header', {}, h('h2', { id: 'meetTitle', text: battleTitle(place) }), mark(joinTips(battleHelp(m, siege), offer && `Settle\t${settleTip(offer, m.me, !!m.place)} ${SETTLE_LOSS}`), 'About this battle')),
        ground && h('p', { class: 'where' }, 'Fought on: ', term(ground.place, ground.tip, true)),
        h('div', { class: 'sides' }, side(0), side(1)), siege && gate(siege), loss(m) && h('p', { class: 'loss', text: loss(m) }), offer && h('div', { class: 'settled' }, ...settleWords(offer, m.me, !!m.place).map(text => h('p', { text }))),
        h('div', { class: 'row' }, h('button', { type: 'button', text: 'Menu', onclick: () => this.i.menu() }), settle, fight));
      this.i.root.append(this.card);
      this.i.root.classList.add('facing'); clearTimeout(this.timer);
      fight.focus({ preventScroll: true });
    });
  }
  unmeet(): void { this.card?.remove(); this.card = null; this.i.root.classList.remove('facing'); if (!this.news.hidden) this.rest(); }

  close(): void { clearTimeout(this.timer); }
}
