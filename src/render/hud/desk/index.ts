// The battle's layout for a large screen (#63): the roster of his units down the left side, a panel with the units he has
// selected and their orders at the foot, the map in the corner, and strength, clock and speeds along the top. It uses the
// buttons and cards that are on the page (../../page/battle.html) and only seats them elsewhere, so an order is the same
// order on every screen. On a smaller window everything goes back to where it was.
import type { Side } from '../../../shared/battle';
import { SIM } from '../../../sim';
import { h } from '../../../ui/aar/dom';
import { $ } from '../../dom';
import { battlePage, whileOpen } from '../../page';
import type { Selection } from '../../selection';
import type { BattleSetup } from '../../setup';
import type { BattleStateView, UnitView } from '../../sim-view';
import { eliteHtml, stateWord } from '../elite-mark';
import type { Hud } from '../hud';
import { kitHtml } from '../kit-marks';
import { faceOf, facesOf } from './faces';
import { fitRoster, WIDE } from './fit';
import { isWide } from './wide';
import { whoOf } from './who';

/** The orders to the whole army stand at the foot of the roster, and the others beside the units they are for. */
const ARMY = ['oAll', 'oNone', 'oRally', 'oAuto'];
const SPECIAL = ['oTest', 'oWall', 'oPhx'];
const write = (e: HTMLElement, t: string): void => { if (e.textContent !== t) e.textContent = t; };

export interface DeskDeps { readonly hud: Hud; readonly sel: Selection; readonly setup: BattleSetup; readonly state: () => BattleStateView; readonly coarse: () => boolean; /** The panels have moved: so much of the field lies under the roster now, pixels from the left. */ readonly moved: (left: number) => void }

export class Desk {
  private on = false;
  /** How to put each thing back where it was. */ private back: (() => void)[] = [];
  private readonly list = h('div', { class: 'list' }); private readonly foot = h('div', { class: 'foot' });
  private readonly roster = h('div', { id: 'roster', role: 'group', 'aria-label': 'Your units' }, this.list, this.foot);
  private readonly pics = h('div', { class: 'pics' }); private readonly name = h('h2'); private readonly kind = h('p', { class: 'kind' }); private readonly men = h('b'); private readonly of = h('span'); private readonly mood = h('i'); private readonly shots = h('i'); private readonly shotBar = h('span', { class: 'bar am' }, this.shots);
  private readonly now = h('p', { class: 'now' }); private readonly facts = h('p', { class: 'facts' });
  private readonly who = h('div', { id: 'who' }, this.pics, h('div', { class: 'tx' }, this.name, this.kind, h('p', { class: 'men' }, this.men, this.of), h('span', { class: 'bar mo' }, this.mood), this.shotBar, this.now, this.facts));
  private readonly deck = h('div', { id: 'deck', hidden: true, 'data-tip-clear': true }, this.who);
  private seen = '';

  constructor(private readonly d: DeskDeps) {
    const { gone } = battlePage();
    d.hud.dealt = () => this.dress(); d.hud.picked = () => this.draw();
    matchMedia(WIDE).addEventListener('change', () => this.fit(), whileOpen()); window.addEventListener('resize', () => this.fit(), whileOpen());
    gone.addEventListener('abort', () => this.leave());
    this.armies(); this.fit();
  }
  private get grand(): boolean { return !!this.d.setup.grand; }

  /** On or off for the window as it is now, and the rows as high as there is room for. */
  fit(): void {
    if (isWide() !== this.on) { if (this.on) this.leave(); else this.enter(); }
    this.d.moved(this.on && !this.grand ? this.roster.offsetLeft + this.roster.offsetWidth : 0);
    if (!this.on || this.grand) return;
    const f = fitRoster($('cards').children.length, innerHeight, this.d.coarse()), root = battlePage().root;
    root.style.setProperty('--row', `${f.row}px`); this.roster.classList.toggle('tall', f.tall); root.classList.toggle('beside', f.beside);
  }

  private seat(e: HTMLElement | null, to: HTMLElement, before: Node | null = null): void {
    if (!e) return; const mark = document.createComment(''); e.before(mark); to.insertBefore(e, before);
    this.back.push(() => { if (e.parentNode === to) mark.replaceWith(e); else mark.remove(); });
  }
  private says(id: string, text: string): void { const e = $(id), was = e.textContent; e.textContent = text; this.back.push(() => { e.textContent = was; }); }

  private enter(): void {
    this.on = true; const { names, me } = this.d.setup, pow = $('top').querySelector('.pow')!, sides = h('div', { class: 'names' }, h('b', { class: 't0', text: names[me] }), h('b', { class: 't1', text: names[me ? 0 : 1] }));
    pow.prepend(sides); this.back.push(() => sides.remove());
    this.says('oTL', 'Turn left'); this.says('oTR', 'Turn right');
    if (this.grand) return; // the generals' panel seats the sound, and his army has cards of its own
    this.seat(document.getElementById('snd'), $('bKeys').parentElement!, $('bKeys'));
    const bottom = $('bottom'); bottom.append(this.roster, this.deck);
    this.seat($('orders'), this.deck); for (const id of ARMY) this.seat($(id), this.foot); this.seat($('cards'), this.list);
    this.dress(); this.draw();
  }
  private leave(): void {
    if (!this.on) return; this.on = false; for (const f of this.back.reverse()) f(); this.back = []; this.roster.remove(); this.deck.remove(); this.seen = '';
    for (const c of $('cards').querySelectorAll('.fc')) c.remove(); battlePageRoot()?.classList.remove('beside');
  }

  /** The cards are new: each gets the picture of its men. */
  private dress(): void {
    if (!this.on || this.grand) return;
    for (const c of $('cards').children) { const u = this.d.hud.unitOfCard(c); if (!u || c.querySelector('.fc')) continue; const f = h('span', { class: 'fc' }); f.style.backgroundImage = `url("${faceOf(u, this.d.setup.factions)}")`; c.prepend(f); }
    this.fit(); this.draw();
  }

  /** The units he has selected. Five times a second, and at once when he selects others. */
  draw(): void {
    if (!this.on || this.grand) return;
    const us = this.d.sel.all() as UnitView[], w = whoOf(us, stateWord as (u: never) => string), hide = !w || !this.d.state().started && !document.body.classList.contains('placing') || document.body.classList.contains('replaying');
    if (this.deck.hidden !== hide) this.deck.hidden = hide; if (hide) return;
    const key = us.map(u => u.id).join(), one = us.length === 1 ? us[0]! : null;
    if (key !== this.seen) {
      this.seen = key; const f = facesOf(us, this.d.setup.factions, 3); this.pics.dataset.n = String(f.length);
      this.pics.replaceChildren(...f.map(src => h('img', { src, alt: '' }))); write(this.name, w.title);
      if (one) this.name.insertAdjacentHTML('beforeend', eliteHtml(one.T) + kitHtml(one.kit, true));
    }
    write(this.kind, w.kind); write(this.men, String(w.men)); write(this.of, ` of ${w.start} men`); write(this.now, w.state); write(this.facts, w.facts); this.who.classList.toggle('bad', w.bad);
    this.mood.style.width = `${Math.round(w.spirit * 100)}%`;
    const mis = us.filter(u => u.T.mis && u.n), full = mis.reduce((s, u) => s + u.n * u.T.mis!.ammo, 0); this.shotBar.hidden = !full; if (full) this.shots.style.width = `${Math.round(mis.reduce((s, u) => s + SIM.unitAmmo(u), 0) / full * 100)}%`;
    // one place for the close formation, whichever his men know, so the button does not move with the army
    SPECIAL.filter(id => !$(id).hidden).forEach((id, i) => { $(id).style.gridArea = ['b2', 'b3', 'a3'][i]!; });
  }

  /** The two armies on the first card, each with the man who leads it. */
  private armies(): void {
    const { me, factions } = this.d.setup, S = this.d.state();
    battlePage().root.querySelectorAll<HTMLElement>('#startOv .vs>div').forEach((e, k) => {
      const at = (this.d.setup.campaign || this.grand || this.d.setup.elites ? k : e.classList.contains('b0') ? me : me ? 0 : 1) as Side, own = S.units.filter(u => u.side === at), u = own.find(x => (this.d.setup.elites ? x.T.elite : x.T.cls === 'cap')) ?? own[0];
      e.style.setProperty('--own', `var(--s${at === me ? 0 : 1}-light)`); // the player's color is --s0 on whichever side he fights
      if (u) e.style.setProperty('--face', `url("${faceOf(u, factions)}")`);
    });
  }
}
const battlePageRoot = (): HTMLElement | null => document.getElementById('battle');
