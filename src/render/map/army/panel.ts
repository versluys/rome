// The army's page furniture (#219): name tags and turn flags over the map, the march panel at the
// bottom middle, and the turn box with the End turn button at the bottom right.
// What a state means and how a thing is done is not written on it but behind it, in tooltips (src/ui/tip.ts, #300).
import { joinTips, markHtml, restOn, termHtml, tipAttr } from '../../../ui/tip';
import { faceOf } from '../../../ui/faces';
import type { MapCamera } from '../camera';

const CSS = `
#mapRoot .atag{position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;will-change:transform;font:600 13px/1 "Cinzel",Georgia,serif;color:#fff7e2;padding:4px 8px 4px 7px;border-radius:3px;background:rgba(24,16,8,.78);border:1px solid rgba(255,224,150,.45);border-left:5px solid var(--fc)}
#mapRoot .atag.sel{border-color:#ffd970;border-left-color:var(--fc);box-shadow:0 0 8px rgba(255,217,112,.5)}
#mapRoot .atag.hold span::before{content:"";display:inline-block;width:.75em;height:.9em;margin-right:.4em;vertical-align:-.08em;background:#ffd970;clip-path:polygon(0 0,100% 0,100% 58%,50% 100%,0 58%)}
#mapRoot .atag i{display:block;height:3px;margin-top:4px;background:rgba(255,255,255,.22)}
#mapRoot .atag i b{display:block;height:100%;background:#ffd970}
#mapRoot .tflag{position:absolute;left:0;top:0;pointer-events:none;width:30px;height:30px;will-change:transform}
#mapRoot .tflag svg{display:block;filter:drop-shadow(0 1px 2px rgba(0,0,0,.7))}
#mapRoot .mturn{position:absolute;right:max(8px,env(safe-area-inset-right));bottom:max(8px,env(safe-area-inset-bottom));padding:6px 6px 6px 12px;display:flex;align-items:center;gap:12px}
#mapRoot .mturn div{font:700 15px/1.15 "Cinzel",serif;color:var(--bronze2);min-width:62px}
#mapRoot .mturn small{display:block;font:12px/1.2 system-ui,sans-serif;color:var(--mute)}
#mapRoot .mturn button{min-height:44px;padding:0 14px;font-weight:700}
#mapRoot .mmarch{position:absolute;left:50%;bottom:max(34px,env(safe-area-inset-bottom));transform:translateX(-50%);width:fit-content;min-width:340px;max-width:calc(100% - 560px);padding:9px 12px}
#mapRoot .mmarch .mwords{display:flex;gap:12px;align-items:center}
#mapRoot .mmarch .txt{flex:1;min-width:0}
#mapRoot .mmarch .mtop{display:flex;align-items:center;gap:8px}
#mapRoot .mmarch .mtabs{flex:1}
#mapRoot .mmarch .mside{flex:none;display:flex;align-items:center;gap:14px}
#mapRoot .mmarch .mside .tipm{margin-left:6px}
#mapRoot .mmarch .mfacts{display:flex;flex-wrap:wrap;gap:1px 18px;max-width:none}
#mapRoot .mmarch h2{font:700 15px/1.2 "Cinzel",serif;color:var(--bronze2);margin:0}
#mapRoot .mmarch .gface{float:left;width:40px;height:40px;margin:0 9px 0 0;border:1px solid var(--bronze2);border-radius:50%;object-fit:cover}
#mapRoot .mmarch h2>span{font:12px system-ui,sans-serif;color:var(--mute);margin-left:8px}
#mapRoot .mmarch p{margin:3px 0 0;max-width:64ch;font-size:13px;line-height:1.3}
#mapRoot .mmarch p.dim{color:var(--mute);font-size:12px}
#mapRoot .mmarch p.no{color:#ffb08a;font-weight:600}
#mapRoot .mmarch .btns{display:flex;flex-direction:column;gap:6px}
#mapRoot .mmarch button{min-height:40px;min-width:78px}
#mapRoot .mfold svg{display:block;width:20px;height:20px;margin:auto;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
#mapRoot .mini .mfold svg{transform:rotate(180deg)}
#mapRoot .mrows{flex:1;min-width:0;display:flex;gap:6px;overflow-x:auto;touch-action:pan-x;scrollbar-width:none}
#mapRoot .mrows>*{flex:none!important;margin:0!important;overflow:visible!important}
/* The plain map page has the first look still. In a campaign the main button is lit by src/ui/fire.css. */
#mapRoot:not(.play) .mmarch button.main{background:linear-gradient(180deg,#8c6c33,#5e4720);border-color:var(--bronze2);color:#fff}
#mapRoot.play .mmarch h2 .hot{border-radius:3px;background:linear-gradient(var(--light),var(--gold) 45%,var(--ember));color:var(--coin);box-shadow:0 0 12px rgb(238 106 44/.55)}
#mapRoot.play .mmarch .mfacts .bad{padding:0 8px;border-radius:3px;background:var(--hatch),var(--course);color:var(--warn)}
/* One line or two of what matters, and the button. */
#mapRoot .mini h2{white-space:nowrap}
#mapRoot .mini .txt{overflow:hidden}
#mapRoot .mini h2>span{display:block;max-width:100%;margin:0!important;overflow:hidden;text-overflow:ellipsis}
#mapRoot .mmarch h2 .hot{padding:1px 7px;border-radius:4px;background:#e07a24;color:#1b1418;font-weight:700;box-shadow:0 0 10px rgba(255,150,50,.6)}
#mapRoot .mmarch .mfacts .bad{color:#ff9a5c;font-weight:700}
#mapRoot .tflag b{position:absolute;left:30px;top:1px;padding:2px 5px;border-radius:3px;background:#b3261e;color:#fff;font:700 13px/1 "Alegreya Sans",system-ui,sans-serif;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.6)}
#mapRoot .mini h2:has(+.mfacts){display:flex;flex-wrap:wrap;column-gap:8px}
#mapRoot .mini .btns,#mapRoot .asks .btns{flex-direction:row}
#mapRoot .asks .mwords{align-items:flex-start}
#mapRoot .asks .mside{align-items:center}
#mapRoot .mini .btns button{max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (max-height:500px){
  /* Never more than half of what is visible: what does not fit scrolls, and that is the cards. */
  #mapRoot .mmarch{display:flex;flex-direction:column;max-height:50%}
  #mapRoot .mmarch>*{flex:none}
  #mapRoot .mmarch .mfoot{flex:0 1 auto;min-height:0;display:flex}
  #mapRoot .mmarch .mfold{flex:none;padding:0;min-width:44px}
  #mapRoot .atag{font-size:10px;padding:3px 5px}
  #mapRoot .atag i{margin-top:2px;height:2px}
  #mapRoot .mturn{gap:8px;padding:4px 4px 4px 9px}
  #mapRoot .mturn div{font-size:13px;min-width:50px}
  #mapRoot .mturn small{font-size:11px}
  #mapRoot .mturn button{min-height:44px;padding:0 10px}
  #mapRoot .mmarch{left:max(8px,env(safe-area-inset-left));bottom:max(8px,env(safe-area-inset-bottom));transform:none;max-width:calc(100% - max(8px,env(safe-area-inset-left)) - max(8px,env(safe-area-inset-right)) - 176px);min-width:0;padding:6px 9px}
  #mapRoot .mmarch .mwords{gap:8px}
  #mapRoot .mmarch h2{font-size:14px}
  #mapRoot .mmarch p{font-size:12px;margin-top:2px}
  #mapRoot .mmarch p.dim{font-size:11px}
  #mapRoot .mmarch button{min-height:40px;min-width:70px}
  #mapRoot .mcounts{bottom:calc(max(8px,env(safe-area-inset-bottom)) + 58px)}
  #mapRoot.army .minfo{display:none}
}
`;

/** Room between two stacked tags, CSS px: side by side, and one over the other. */
/** What the bar at the top of the page covers, px: no tag goes up under it. */
const TOP_BAR = 74;
const TAG_GAP = 5, TAG_ROW = 1;
export const END_TURN = 'The season passes. Your armies get their movement back, those on their way march on, and the other factions move.';
export const nextTip = (touch: boolean): string => `Shows the next of your armies that has not moved this turn. One that holds its ground is left out.${touch ? '' : ' The key N does the same.'}`;

export interface PanelState {
  name: string;
  /** March left this turn. Missing for an army that is not the player's. */ left?: number; allowance?: number; /** What movement means, when it is not an army's (`MOVEMENT`). */ moves?: string;
  /** One word for what he is doing, before the rest beside the name, so that it takes no line of its own. */ state?: PanelFact;
  /** Beside the name, small. */ note?: string;
  /** The same for a small panel, when there is no note. */ brief?: string;
  /** What is being looked at, instead of the name. */ title?: string;
  /** Short states and numbers on one line, each with its meaning in a tooltip. */ facts?: readonly PanelFact[];
  /** Whole sentences: why an order is refused, or what he is about to lose. Nothing that explains. */ lines: string[]; blocked?: boolean;
  /** How it is done, for the tooltip of the panel's mark. */ help?: string;
  /** No room to say of how much. */ tight?: boolean;
  /** The panel follows the mouse over the map, so the mouse can never reach it: its tooltips open at the mouse instead (`rest`). */ passing?: boolean;
  march?: string; stop?: boolean;
  /** One of his own, so every press on the map is an order to it (Eric, Dec 25). Only the button Deselect lets it go, and it is always there. */ held?: true;
  /** Under the rest: a campaign army's unit cards, as HTML (src/render/campaign/roster.ts). A card with `data-unit` can be picked. */
  roster?: string;
  /** The cards picked, by unit id. */ picked?: ReadonlySet<number>;
  /** Over the rest: everybody who stands in this hex, when there is more than one to look at. */
  tabs?: readonly PanelTab[];
  /** Orders that are possible now. The main one is also on the small panel. */
  acts?: readonly PanelAct[];
  /** It asks him something, and nothing else can be pressed until he has answered: open on a phone too, with no buttons but those of `acts`. */ asks?: true;
}
export interface PanelTab { readonly id: string; readonly label: string; readonly on: boolean; readonly place?: boolean }
export interface PanelAct { readonly id: string; readonly label: string; /** The most likely choice. */ readonly main?: boolean; /** Also on a small panel. */ readonly small?: true; /** What it does beyond its name. */ readonly tip?: string }
export interface PanelFact { readonly text: string; readonly tip?: string; /** Not on a small panel: its heading or the map says as much. */ readonly more?: true; /** A danger. */ readonly bad?: true; /** It is ready and waits for him. */ readonly hot?: true; /** Only on a small panel: the open one has it on a card. */ readonly mini?: true }

/** Behind the movement in the heading. */
export const MOVEMENT = 'What is left of his march this turn. A hex of flat open ground takes 1, rough or dry ground, forest, rivers and winter more, a road less. Next turn it is full again.';
/** Everything the panel has tooltips for. The mark says it all, for whoever has no mouse to point with. `acts`: what the buttons do as well. */
export const panelTips = (s: PanelState, acts: boolean): string => joinTips(s.help, ...[...(s.state ? [s.state] : []), ...(s.facts ?? [])].map(f => f.tip && `${f.text}\t${f.tip}`), s.left !== undefined && `Movement\t${s.moves ?? MOVEMENT}`, ...(acts ? s.acts ?? [] : []).map(a => a.tip && `${a.label}\t${a.tip}`));
/** For the tooltip at the mouse, while it rests on a hex. */
export const restTips = (s: PanelState): string => joinTips(...(s.facts ?? []).map(f => f.tip), s.help);

const esc = (t: string): string => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** The words of the panel. Apart from the page, so that a test can read what stands on it. */
export function wordsHtml(s: PanelState, mini = false): string {
  const says = s.state && termHtml(s.state.text, s.passing ? undefined : s.state.tip), small = [says ? (s.state!.hot ? `<b class="hot">${says}</b>` : says) : '', s.title ? esc(s.name) : '', esc(s.note ?? ''), s.left === undefined ? '' : termHtml(`${s.left.toFixed(1)}${s.tight ? '' : ` of ${s.allowance}`} movement`, s.passing ? undefined : s.moves ?? MOVEMENT)].filter(Boolean).join(', ');
  const facts = (s.facts ?? []).filter(f => mini || !f.mini).map(f => `<span${f.bad ? ' class="bad"' : ''}>${termHtml(f.text, s.passing ? undefined : f.tip)}</span>`).join('');
  const face = s.title ? undefined : faceOf(s.name); // a title says what he looks at, and not who
  return `<h2>${face ? `<img class="gface" src="${esc(face)}" alt="">` : ''}${esc(s.title ?? s.name)}<span>${small}</span></h2>${facts && `<p class="mfacts">${facts}</p>`}${s.lines.map(l => `<p${s.blocked ? ' class="no"' : ''}>${esc(l)}</p>`).join('')}`;
}
/** What a small panel says: whom he has picked, his men and movement, and the way he looks at. Its words are one place to press, which opens it, and its mark still explains all of it. */
export const smallState = (s: PanelState): PanelState => ({ ...s, ...(s.title && { tight: true }), note: s.note ?? s.brief, facts: s.facts?.filter(f => !f.more), passing: true });
/** The mark and the buttons beside the words. On a small panel there is no Done, only Deselect, and the main order and Hold are there too. */
export function sideHtml(s: PanelState, touch: boolean, folds = false, small = false): string {
  const main = s.asks ? s.acts : small ? s.acts?.filter(a => a.main || a.small) : undefined, button = (what: string, label: string, cls = '') => `<button data-do="${what}"${cls && ` class="${cls}"`}>${esc(label)}</button>`;
  return markHtml(s.passing ? '' : joinTips(panelTips(s, touch), folds && !s.asks && FOLD_TIP)) + `<div class="btns">${main?.length ? actsHtml({ ...s, acts: main }) : ''}${s.march ? button('march', s.march, 'main') : ''}${s.stop ? button('stop', 'Stop') : ''}${s.asks ? '' : s.held ? button('close', 'Deselect') : !s.stop && !s.march && !small ? button('close', 'Done') : ''}</div>`;
}
const FOLD_TIP = 'The arrow makes this small and opens it again. So does a swipe down or up.';
/** On a phone the panel is small until he opens it, because sending an army is what he does most (#303). It stays as he left it, on this device. */
const FOLD_KEY = 'sierra.panel';
export const wasFolded = (): boolean => { try { return localStorage.getItem(FOLD_KEY) !== 'open'; } catch { return true; } };
const keepFold = (folded: boolean): void => { try { localStorage.setItem(FOLD_KEY, folded ? 'small' : 'open'); } catch { /* private mode: for this visit */ } };
/** A swipe on the panel: down makes it small, up opens it. Null: no swipe. px. */
export const swipe = (dx: number, dy: number): 'small' | 'open' | null => (Math.abs(dy) < 28 || Math.abs(dy) < Math.abs(dx) * 1.3 ? null : dy > 0 ? 'small' : 'open');
export const actsHtml = (s: PanelState): string => (s.acts ?? []).map(a => `<button data-act="${esc(a.id)}"${a.main ? ' class="main"' : ''}${tipAttr(a.tip)}>${esc(a.label)}</button>`).join('');

export interface Tag { /** Not shown for now. */ off?: true; x: number; y: number; z: number; /** What is left of its march. Missing for an army whose march is not the player's to know. */ left?: number; selected: boolean; /** Over its banner, this many px above its feet, and not under them: an army that runs, so that the one behind it stays in the open. */ above?: number; /** It gets its place before all others: the enemy he is about to attack. */ first?: true; /** From its feet to the top of its banner, px. Its tag goes over the banner when others take the room under its feet. */ tall?: number }

export class ArmyPanel {
  private readonly box: HTMLDivElement;
  private readonly turnBox: HTMLDivElement;
  private readonly over: HTMLDivElement;
  private readonly tags = new Map<string, HTMLDivElement>();
  private flags: { el: HTMLDivElement; at: [number, number, number]; w: number }[] = [];
  private readonly main: HTMLDivElement;
  private readonly foot: HTMLDivElement;
  private readonly words: HTMLDivElement; private readonly side: HTMLDivElement; private readonly top: HTMLDivElement;
  private readonly tabRow: HTMLDivElement; private readonly actRow: HTMLDivElement; private readonly nextButton: HTMLButtonElement;
  private shownHtml = ''; private shownSide = ''; private shownFoot = ''; private shownTabs = ''; private shownActs = '';
  /** Tag sizes, measured once after each change of name. */
  private readonly sizes = new Map<string, { w: number; h: number }>();
  /** Whose tag is under a point. A finger finds a name more easily than a small ship behind a big man. */
  tagAt(x: number, y: number): string | undefined { return this.named.find(([, [l, t, r, b]]) => x >= l - 2 && x <= r + 2 && y >= t - 2 && y <= b + 2)?.[0]; }
  private named: [string, [number, number, number, number]][] = [];
  /** Where the tags are on the screen now: left, top, right, bottom. No name on the map may lie under one. */
  boxes: [number, number, number, number][] = [];
  /** Tags that would cover each other stand one under the other (a campaign, where enemies are neighbours). */
  stack = false;
  /** Played with a finger: the mark says what the buttons do, because a finger cannot point at one. */
  touch = false;
  /** A phone: the panel can be made small while the army stays picked. */
  folds = false;
  private folded = wasFolded(); private now: PanelState | null = null;
  private readonly foldButton: HTMLButtonElement; private readonly rows: HTMLDivElement;
  /** Where the mouse rests on the map, for the tooltip there. */
  private readonly spot: HTMLDivElement;
  onMarch: () => void = () => {};
  onStop: () => void = () => {};
  onClose: () => void = () => {};
  onEndTurn: () => void = () => {};
  /** A campaign: an order of `acts`, one of `tabs`, a unit card, and the button that goes to the next army. */
  onAct: (id: string) => void = () => {};
  onTab: (id: string) => void = () => {};
  onUnit: (id: number) => void = () => {};
  onNext: () => void = () => {};
  /** It was opened or made small, so it covers another part of the map. */
  onFold: () => void = () => {};

  constructor(private readonly root: HTMLElement) {
    const style = document.createElement('style');
    style.textContent = CSS;
    root.append(style);
    const div = (cls: string) => { const d = document.createElement('div'); d.className = cls; return d; };
    this.over = div('aover'); this.over.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
    root.insertBefore(this.over, root.querySelector('.mbar'));
    this.box = div('mmarch panel'); this.box.hidden = true;
    this.main = div('mwords'); this.words = div('txt'); this.side = div('mside'); this.top = div('mtop'); this.spot = div('mspot');
    this.spot.style.cssText = 'position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;pointer-events:none';
    this.foot = div('mfoot'); this.foot.hidden = true;
    this.tabRow = div('mtabs'); this.tabRow.hidden = true; this.actRow = div('macts'); this.actRow.hidden = true;
    this.rows = div('mrows'); this.foldButton = document.createElement('button'); this.foldButton.className = 'mfold'; this.foldButton.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7l6 6 6-6"/></svg>';
    this.foldButton.addEventListener('click', e => { e.stopPropagation(); this.fold(!this.folded); });
    this.top.append(this.tabRow); this.main.append(this.words, this.side);
    this.box.append(this.top, this.main, this.foot, this.actRow);
    this.turnBox = div('mturn panel');
    this.turnBox.innerHTML = '<div></div><button class="main" aria-label="End turn">End turn</button>';
    root.append(this.box, this.turnBox, this.spot);
    this.turnBox.querySelector('button')!.addEventListener('click', () => this.onEndTurn());
    this.nextButton = document.createElement('button'); this.nextButton.className = 'mnext'; this.nextButton.hidden = true;
    this.nextButton.addEventListener('click', () => this.onNext());
    this.turnBox.append(this.nextButton);
    this.box.addEventListener('keydown', e => { const u = (e.target as HTMLElement).dataset?.unit; if (u && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); this.onUnit(Number(u)); } });
    this.box.addEventListener('click', e => {
      const at = e.target as HTMLElement, unit = at.closest<HTMLElement>('[data-unit]')?.dataset.unit, tab = at.closest<HTMLElement>('[data-tab]')?.dataset.tab, act = at.closest<HTMLElement>('[data-act]')?.dataset.act;
      if (unit) { this.onUnit(Number(unit)); return; }
      if (tab) { this.onTab(tab); return; }
      if (act) { this.onAct(act); return; }
      const b = at.closest<HTMLButtonElement>('button');
      if (!b && this.folds && this.folded && at.closest('.txt')) { this.fold(false); return; }
      if (b) ({ march: this.onMarch, stop: this.onStop, close: this.onClose } as Record<string, () => void>)[b.dataset.do!]?.();
    });
    let from: { id: number; x: number; y: number } | null = null;
    this.box.addEventListener('pointerdown', e => { from = this.folds && e.pointerType !== 'mouse' ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null; });
    this.box.addEventListener('pointerup', e => { const to = from?.id === e.pointerId ? swipe(e.clientX - from.x, e.clientY - from.y) : null; from = null; if (to && (to === 'small') !== this.folded) this.fold(to === 'small'); });
  }

  /** Make it small, or open it again. What is picked stays picked. */
  fold(on: boolean): void { this.folded = on; keepFold(on); if (this.now) { this.show(this.now); this.onFold(); } }

  setTurn(season: string, note: string): void { this.turnBox.firstElementChild!.innerHTML = `${season}<small>${note}</small>`; }
  /** What the button at the bottom right does now: end the turn, or skip the march on show. */
  setButton(label: string, tip = ''): void { const b = this.turnBox.querySelector('button')!; b.textContent = label; b.setAttribute('aria-label', label); b.dataset.tip = tip; }
  /** The button to the player's next army, with how many of them have not moved. Null when he has none. */
  setNext(s: { label: string; waiting: boolean; tip?: string } | null): void {
    const b = this.nextButton;
    b.hidden = !s;
    if (!s) return;
    if (b.textContent !== s.label) b.textContent = s.label;
    b.dataset.tip = joinTips(nextTip(this.touch), s.tip);
    b.classList.toggle('waiting', s.waiting);
  }
  /** The turn box, while the player may end the turn. */
  showTurn(on: boolean): void { this.turnBox.style.display = on ? '' : 'none'; }

  /** The march panel, or null to hide it. */
  show(s: PanelState | null): void {
    this.root.classList.toggle('army', !!s);
    // While the mouse goes over the map the panel does not get narrower than it was, so it does not jump about.
    if (!s?.passing) this.box.style.minWidth = ''; else if (!this.box.style.minWidth && !this.box.hidden) this.box.style.minWidth = `${this.box.offsetWidth}px`;
    this.box.hidden = !s;
    this.now = s;
    if (!s) return;
    const small = this.folds && this.folded && !s.asks;
    this.foldButton.hidden = !!s.asks;
    this.box.classList.toggle('mini', small); this.box.classList.toggle('asks', !!s.asks);
    const html = wordsHtml(small ? smallState(s) : s, small), side = sideHtml(s, this.touch, this.folds, small);
    if (html !== this.shownHtml) { this.words.innerHTML = html; this.shownHtml = html; }
    if (side !== this.shownSide) { this.side.innerHTML = side; this.shownSide = side; }
    // Beside the tabs when there are some, so that the button takes no room of its own.
    const above = !small && !s.asks && !!(s.tabs?.length || (this.folds && s.acts?.length)), row = above ? this.top : this.main;
    if (this.side.parentNode !== row) row.append(this.side);
    this.top.hidden = !above;
    if (this.folds) {
      // A short window has no room for a row of orders under the cards: they go before the tabs, in one row that scrolls.
      if (!this.rows.parentNode) { this.rows.append(this.actRow, this.tabRow); this.top.prepend(this.rows); }
      if (this.foldButton.parentNode !== row) row.prepend(this.foldButton);
      this.foldButton.setAttribute('aria-expanded', String(!small));
      this.foldButton.setAttribute('aria-label', small ? 'Open the panel' : 'Make the panel small');
    }
    // Apart from the words, so that the cards keep their place and how far they are scrolled.
    const foot = small ? '' : s.roster ?? '';
    if (foot !== this.shownFoot) { this.foot.innerHTML = foot; this.shownFoot = foot; }
    this.foot.hidden = !foot;
    this.box.classList.toggle('cards', !!foot);
    for (const el of this.foot.querySelectorAll<HTMLElement>('[data-unit]')) el.setAttribute('aria-pressed', String(!!s.picked?.has(Number(el.dataset.unit))));
    const tabs = (s.tabs ?? []).map(t => `<button data-tab="${esc(t.id)}" aria-pressed="${t.on}" class="${t.on ? 'on' : ''}${t.place ? ' place' : ''}">${esc(t.label)}</button>`).join('');
    if (tabs !== this.shownTabs) { this.tabRow.innerHTML = tabs; this.shownTabs = tabs; }
    this.tabRow.hidden = !tabs;
    const acts = s.asks ? '' : actsHtml(s);
    if (acts !== this.shownActs) { this.actRow.innerHTML = acts; this.shownActs = acts; }
    this.actRow.hidden = !acts;
  }

  /** The mouse has come to rest there on the map, over something the panel speaks of. Null: it has moved on. */
  rest(at: { x: number; y: number; text: string; avoid?: readonly (readonly [number, number, number, number])[] } | null): void {
    if (at && (this.spot.style.left !== `${at.x}px` || this.spot.style.top !== `${at.y}px`)) restOn(null); // another hex
    if (at) { this.spot.style.left = `${at.x}px`; this.spot.style.top = `${at.y}px`; this.spot.dataset.tip = at.text; }
    const o = this.root.getBoundingClientRect();
    restOn(at?.text ? this.spot : null, at?.avoid?.map(([l, t, r, b]) => ({ x: l + o.left, y: t + o.top, w: r - l, h: b - t })));
  }

  /** Where the panel begins on the screen, px from the top, or null when it is hidden or `x` is beside it. */
  topAt(x: number): number | null { const b = this.box; if (b.hidden) return null; const r = b.getBoundingClientRect(), o = this.root.getBoundingClientRect(); return x < r.left - o.left - 40 || x > r.right - o.left + 40 ? null : r.top - o.top; }

  /** One tag for each army, by faction on the open map and by id in a campaign. */
  addTag(code: string, name: string, color: string): void {
    this.dropTag(code);
    const el = document.createElement('div');
    el.className = 'atag'; el.style.setProperty('--fc', color);
    el.innerHTML = `<span></span><i><b></b></i>`; el.firstChild!.textContent = name;
    this.over.appendChild(el);
    this.tags.set(code, el);
  }

  dropTag(code: string): void { this.tags.get(code)?.remove(); this.tags.delete(code); this.sizes.delete(code); }
  /** `holds`: a small shield before the name, for an army that was ordered to hold (#301). */
  nameTag(code: string, name: string, holds = false): void {
    const el = this.tags.get(code), s = el?.firstChild;
    if (!s || (s.textContent === name && el.classList.contains('hold') === holds)) return;
    s.textContent = name; el.classList.toggle('hold', holds); this.sizes.delete(code);
  }

  /** Flags where each turn ends; the last is the goal. `storm`: the danger there, words for a small red sign beside it. */
  setFlags(at: { p: [number, number, number]; goal: boolean; storm?: string }[]): void {
    for (const f of this.flags) f.el.remove();
    this.flags = at.map(({ p, goal, storm }, i) => {
      const el = document.createElement('div');
      el.className = 'tflag';
      const c = storm ? '#ff8a4a' : goal ? '#ffd23c' : '#f3ead2';
      el.innerHTML = `<svg width="30" height="30" viewBox="0 0 30 30"><path d="M4 29V2" stroke="#1d120a" stroke-width="4"/><path d="M4 29V2" stroke="#e9d8b0" stroke-width="2"/><path d="M5 3h21l-5 6.5 5 6.5H5z" fill="${c}" stroke="#1d120a" stroke-width="1.5"/><text x="12.5" y="14" font-family="system-ui,sans-serif" font-size="12" font-weight="800" text-anchor="middle" fill="#1d120a">${i + 1}</text></svg>${storm ? `<b>${esc(storm)}</b>` : ''}`;
      this.over.appendChild(el);
      return { el, at: p, w: storm ? 30 + 12 + storm.length * 7 : 30 };
    });
  }

  /** Put the tags and flags in place for the camera. */
  update(camera: MapCamera, tags: ReadonlyMap<string, Tag>, allowance: number, visible: boolean): void {
    this.over.hidden = !visible;
    this.boxes = []; this.named = [];
    this.turnBox.hidden = !visible;
    if (!visible) return;
    const put = (el: HTMLElement, x: number, y: number, z: number, dx: string, dy: string) => {
      const s = camera.toScreen(x, y, z);
      el.style.display = s ? '' : 'none';
      if (s) el.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px) translate(${dx},${dy})`;
    };
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const sizeOf = (code: string, el: HTMLElement) => { let z = this.sizes.get(code); if (!z) { z = { w: el.offsetWidth, h: el.offsetHeight }; if (z.w) this.sizes.set(code, z); } return z; };
    // A tag gives way to a flag, so that the end of the way can be read beside an enemy.
    if (this.stack) for (const f of this.flags) { const s = camera.toScreen(...f.at); if (s) placed.push({ x: s.x - 4 + f.w / 2, y: s.y - 29, w: f.w, h: 30 }); }
    // The picked one first: it keeps its place.
    for (const [code, t] of this.stack ? [...tags].sort((a, b) => Number(!!b[1].first) - Number(!!a[1].first) || Number(b[1].selected) - Number(a[1].selected)) : tags) {
      const el = this.tags.get(code);
      if (!el) continue;
      if (t.off) { el.style.display = 'none'; continue; }
      let down = t.above === undefined ? 10 : -t.above - sizeOf(code, el).h - 4;
      if (this.stack) {
        const s = camera.toScreen(t.x, t.y, t.z);
        if (s) { const { w, h } = sizeOf(code, el), hit = (p: (typeof placed)[number]) => Math.abs(p.x - s.x) < (p.w + w) / 2 + TAG_GAP && s.y + down < p.y + p.h + TAG_ROW && p.y < s.y + down + h + TAG_ROW, from = down; while (placed.some(hit)) down += 4; if (t.tall !== undefined && down - from > h * 0.6) { const under = down; down = -t.tall - h - 4; if (placed.some(hit) || s.y + down < TOP_BAR) down = under; } placed.push({ x: s.x, y: s.y + down, w, h }); const box: [number, number, number, number] = [s.x - w / 2, s.y + down, s.x + w / 2, s.y + down + h]; this.boxes.push(box); this.named.push([code, box]); }
      }
      el.classList.toggle('sel', t.selected);
      const bar = el.querySelector('i') as HTMLElement;
      if (bar.hidden !== (t.left === undefined)) { bar.hidden = !bar.hidden; this.sizes.delete(code); }
      if (t.left !== undefined) (bar.firstChild as HTMLElement).style.width = `${Math.round((100 * t.left) / allowance)}%`;
      put(el, t.x, t.y, t.z, '-50%', `${down}px`);
    }
    for (const f of this.flags) put(f.el, ...f.at, '-4px', '-29px');
  }
}
