// The battle HUD: strength bars and clock, unit cards, which order buttons show and which are lit,
// the battle log (battle-log.ts) and the toast line. It only draws; src/render/input/ wires clicks to actions.
import { SIM } from '../../sim';
import { SIM_HZ, type Side } from '../../shared/battle';
import { $, $button, show } from '../dom';
import type { Selection } from '../selection';
import { bannerHolder, type BattleStateView, type UnitView } from '../sim-view';
import { BattleLog } from './battle-log';
import { ICONS } from './icons';
import { eliteHtml, stateWord } from './elite-mark';
import { kitHtml, piecesOf } from './kit-marks';
import { waveCount, waveNames, waveOf } from './wave';

/** Under a side's strength while its last stand holds (#301). */
const STANDS = 'Making a stand';
/** Order buttons shown whenever a ready unit is selected. */
const BASIC_ORDERS = ['oHalt', 'oRun', 'oGuard', 'oWide', 'oDeep', 'oTL', 'oTR', 'oNone', 'oFocus', 'oFpv'];

/**
 * Battle seconds at a tick. Use this for display, not S.t: S.t is a running float sum of 1/30 s
 * steps that falls just short of whole seconds (59.999999999999 at tick 1800, issue #74).
 */
export function tickSeconds(tick: number): number { return tick / SIM_HZ; }

/** m:ss. The tiny epsilon keeps a value a hair under a whole second from showing one second less. */
export function fmtTime(t: number): string { const w = Math.floor(t + 1e-6), m = Math.floor(w / 60), s = w % 60; return m + ':' + String(s).padStart(2, '0'); }

/** The page works out its layout again after every change, also to the words that were there already. With 75 cards that takes a while. */
function say(el: HTMLElement, text: string): void { if (el.textContent !== text) el.textContent = text; }
const shares = new WeakMap<HTMLElement, number>(); // the browser does not give a width back in the words it was given
function fill(el: HTMLElement, share: number): void { if (shares.get(el) !== share) { shares.set(el, share); el.style.width = share + '%'; } }

export class Hud {
  private cardUnits = new Map<Element, UnitView>();
  private toastT = 0;
  /** The first picked unit, whose card the strip was last moved to. */
  private shown: UnitView | null = null;
  private inside: UnitView | null = null;
  /** Battle events down the left side (#44). Command feedback stays in the toast. */
  private readonly log: BattleLog;
  /** Starting strength per side, computed once per battle. */
  private str0: { S: BattleStateView; v: [number, number] } | null = null;
  /** During a replay, the tick it ends at: the clock then reads "played / total". */
  replayEnd: number | null = null;

  /** Under generals (#369) he sees a card for each army, and the units only of the one he leads: src/render/command/. */
  cards = true;
  /** For the layout of a large screen (desk/): the cards were made anew, and the selection has changed. */
  dealt: (() => void) | null = null; picked: (() => void) | null = null;

  /** `me`: the side the player commands. */
  constructor(private readonly state: () => BattleStateView, private readonly sel: Selection, private readonly me: Side) { this.log = new BattleLog(me); }

  private mine(): UnitView[] { return this.state().units.filter(u => u.side === this.me); }

  /** The unit a card element stands for. */
  unitOfCard(el: Element): UnitView | undefined { return this.cardUnits.get(el); }

  /** One card per unit of the player's army. */
  buildCards(): void {
    const cards = $('cards');
    cards.innerHTML = !this.cards ? '' : this.mine().map(u => `<div class="card${piecesOf(u.kit).length || u.T.elite ? ' kitted' : ''}" data-id="${u.id}" role="button" tabindex="0"><span class="gb"></span><div class="ic">${eliteHtml(u.T)}${kitHtml(u.kit, true)}${ICONS[u.T.cls] ?? ''}</div><div class="nm"></div><div class="ct"></div><div class="ml"></div><div class="bar mo"><i></i></div>${u.T.mis ? '<div class="bar am"><i></i></div>' : ''}</div>`).join('');
    this.cardUnits = new Map();
    const units = this.state().units;
    for (const el of cards.children) {
      const u = units[Number((el as HTMLElement).dataset.id)];
      if (!u) continue;
      // The number at its end tells it from others of the same name, so a long name is cut before it.
      const last = /( [IVXL]+| \d+)?( \(\d+\))?$/.exec(u.name)![0], head = document.createElement('span'), no = document.createElement('span');
      head.textContent = u.name.slice(0, u.name.length - last.length); no.textContent = last; el.querySelector('.nm')!.replaceChildren(head, no); this.cardUnits.set(el, u);
    }
    this.dealt?.();
  }

  /** Move the strip of cards so that the card of this unit is in it. On a phone the order buttons leave room for half of them. */
  private toCard(u: UnitView | null): void {
    const strip = $('cards'), el = u && [...strip.children].find(c => this.cardUnits.get(c) === u); if (!el) return;
    const c = el.getBoundingClientRect(), s = strip.getBoundingClientRect();
    if (c.top < s.top || c.bottom > s.bottom) strip.scrollBy({ top: c.top + c.height / 2 - s.top - s.height / 2 }); // a column on a large screen
    if (c.left < s.left || c.right > s.right) strip.scrollBy({ left: c.left + c.width / 2 - s.left - s.width / 2 });
  }

  /** Sync card highlights and order buttons with the selection. */
  refreshSel(): void {
    const sel = this.sel, S = this.state();
    sel.prune();
    const strip = $('cards'), was = this.shown; this.shown = null;
    for (const el of strip.children) { const u = this.cardUnits.get(el)!, on = sel.has(u); el.classList.toggle('sel', on); if (on) this.shown ??= u; }
    const us = sel.ready(), has = us.length > 0, mis = us.filter(u => u.T.mis), hv = us.filter(u => u.T.special === 'testudo'), wb = us.filter(u => u.T.special === 'wall'), px = us.filter(u => u.T.special === 'phalanx');
    const ln = us.filter(u => u.T.cls !== 'cap');
    for (const id of BASIC_ORDERS) show(id, has);
    show('oLoose', ln.length > 0); show('oTest', hv.length > 0); show('oWall', wb.length > 0); show('oPhx', px.length > 0);
    show('oFire', mis.length > 0); show('oSkirm', mis.length > 0);
    show('oForm', us.length >= 2);
    const grouped = has && !!us[0]!.group && us.every(u => u.group === us[0]!.group);
    show('oGroup', us.length >= 2 || grouped); $('oGroup').textContent = grouped ? 'Ungroup' : 'Group';
    $('oRun').classList.toggle('on', has && us.every(u => u.runToggle));
    $('oGuard').classList.toggle('on', has && us.every(u => u.guard));
    $('oLoose').classList.toggle('on', ln.length > 0 && ln.every(u => u.loose && u.form === 'normal'));
    $('oTest').classList.toggle('on', hv.length > 0 && hv.every(u => u.form === 'testudo'));
    $('oWall').classList.toggle('on', wb.length > 0 && wb.every(u => u.form === 'wall'));
    $('oPhx').classList.toggle('on', px.length > 0 && px.every(u => u.form === 'phalanx'));
    $('oFire').classList.toggle('on', mis.length > 0 && mis.every(u => u.fireAtWill));
    $('oSkirm').classList.toggle('on', mis.length > 0 && mis.every(u => u.skirmish));
    $('oAuto').classList.toggle('on', S.aiSides[this.me]);
    if (us.length < 2) this.closeFormationMenu();
    if (this.shown !== was) this.toCard(this.shown);
    this.refreshRally(); this.picked?.();
  }

  /**
   * Rally shows while someone holds the banner, the general or the officer who took it up after his
   * death (#43), with the guard not routing; it counts down its cooldown.
   */
  refreshRally(): void {
    const S = this.state(), cu = S.captain[this.me], holder = cu && cu.state === 'ready' ? bannerHolder(cu) : null;
    show('oRally', !!holder);
    const cd = Math.ceil(S.rallyCd[this.me]), b = $button('oRally');
    if (holder) b.dataset.tip = `${holder.rank === 'general' ? 'Rally routing units near your general' : `Rally routing units near ${holder.soldier.officer || 'the officer holding the banner'}`} (R)`;
    b.disabled = cd > 0; b.textContent = cd > 0 ? 'Rally ' + cd + 's' : 'Rally';
  }

  /** Next wave (#319): there only while it would do something. */
  refreshWave(): void {
    const w = waveOf(SIM, this.me);
    show('oWave', !!w); if (!w) return;
    const n = $('waveN'), b = $('oWave'), text = waveCount(w), tip = `${b.dataset.words ??= b.dataset.tip ?? ''}${waveNames(w)}`;
    if (n.textContent !== text) n.textContent = text;
    if (b.dataset.tip !== tip) b.dataset.tip = tip;
  }

  /** The player sets up his army (#124): a bar with Reset and Begin battle in place of the clock, and only the orders that mean something then. */
  showSetup(on: boolean): void { document.body.classList.toggle('placing', on); show('setBar', on); this.closeFormationMenu(); }

  toggleFormationMenu(): void { $('fmenu').classList.toggle('hide'); }
  closeFormationMenu(): void { $('fmenu').classList.add('hide'); }

  /** Light the speed button that matches v (0 is pause). */
  showSpeed(v: number): void { for (const b of document.querySelectorAll<HTMLElement>('[data-sp]')) b.classList.toggle('on', Number(b.dataset.sp) === v); }

  toast(t: string): void { const el = $('toast'); el.textContent = t; el.style.opacity = '1'; this.toastT = 2.2; }

  /** The unit the player stands in, or null: its name and the way out, always on screen (#227). */
  showFirstPerson(u: UnitView | null): void {
    if (u === this.inside) return;
    this.inside = u;
    document.body.classList.toggle('fpv', !!u); show('fpBar', !!u); $('oFpv').classList.toggle('on', !!u);
    if (u) { $('fpName').textContent = u.name; $('fpName').insertAdjacentHTML('beforeend', eliteHtml(u.T) + kitHtml(u.kit, true)); }
  }

  /** Per frame: fade the toast out after its time; age and fade the battle log's lines. */
  frame(dt: number): void {
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) $('toast').style.opacity = '0'; }
    this.log.frame();
  }

  /** New battle: empty the battle log. */
  reset(): void { this.log.reset(); }

  /** Refresh bars, clock, cards, log and rally. Runs five times a second. */
  update(): void {
    const S = this.state(), me = this.me; // b is the player's side of the bars, r the enemy's
    let sb = 0, sr = 0, nb = 0, nr = 0;
    for (const u of S.units) { if (u.state === 'ready') { if (u.side === me) sb += u.n * u.T.val; else sr += u.n * u.T.val; } if (u.side === me) nb += u.n; else nr += u.n; }
    const tot = sb + sr || 1, mt = nb + nr || 1;
    $('bBar').style.width = (sb / tot * 100) + '%'; $('rBar').style.width = (sr / tot * 100) + '%';
    $('bMen').style.width = (nb / mt * 100) + '%'; $('rMen').style.width = (nr / mt * 100) + '%';
    if (!this.str0 || this.str0.S !== S) {
      const v = [true, false].map(mine => S.units.filter(u => (u.side === me) === mine).reduce((a, u) => a + u.start * u.T.val, 0));
      this.str0 = { S, v: [v[0]!, v[1]!] };
    }
    const str0 = this.str0.v;
    $('bS').textContent = Math.round(sb / str0[0] * 100) + '%'; $('rS').textContent = Math.round(sr / str0[1] * 100) + '%';
    $('bN').textContent = String(nb); $('rN').textContent = String(nr); $('clock').textContent = fmtTime(tickSeconds(S.tick)) + (this.replayEnd === null ? '' : ' / ' + fmtTime(tickSeconds(this.replayEnd)));
    show('stands', S.stand[0] || S.stand[1]); $('bStand').textContent = S.stand[me] ? STANDS : ''; $('rStand').textContent = S.stand[me === 0 ? 1 : 0] ? STANDS : '';
    for (const el of $('cards').children) {
      const u = this.cardUnits.get(el)!, T = u.T, q = (s: string) => el.querySelector(s) as HTMLElement;
      say(q('.ct'), u.n + '/' + u.start);
      say(q('.ml'), stateWord(u));
      fill(q('.mo i'), u.state === 'ready' ? Math.max(4, Math.min(100, u.morale / T.mor * 100)) : u.state === 'routing' ? 100 : 0);
      if (T.mis) fill(q('.am i'), u.n ? SIM.unitAmmo(u) / (u.n * T.mis.ammo * ((u as { supply?: number }).supply ?? 1)) * 100 : 0);
      say(q('.gb'), u.group ? 'G' + u.group : ''); el.classList.toggle('insp', !!u.inspired && u.state === 'ready');
      el.classList.toggle('wav', u.mlabel === 'Wavering'); el.classList.toggle('rout', u.state === 'routing'); el.classList.toggle('dead', !SIM.active(u));
    }
    this.log.pull(S); this.refreshRally(); this.refreshWave();
  }
}
