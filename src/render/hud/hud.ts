// The battle HUD: strength bars and clock, unit cards, which order buttons show and which are lit,
// the event log and the toast line. It only draws; src/render/input/ wires clicks to actions.
import { SIM } from '../../sim';
import { SIM_HZ } from '../../shared/battle';
import { $, $button, show } from '../dom';
import type { Selection } from '../selection';
import type { BattleStateView, UnitView } from '../sim-view';
import { ICONS } from './icons';

/** Order buttons shown whenever a ready unit is selected. */
const BASIC_ORDERS = ['oHalt', 'oRun', 'oGuard', 'oWide', 'oDeep', 'oTL', 'oTR', 'oNone', 'oFocus'];

/**
 * Battle seconds at a tick. Use this for display, not S.t: S.t is a running float sum of 1/30 s
 * steps that falls just short of whole seconds (59.999999999999 at tick 1800, issue #74).
 */
export function tickSeconds(tick: number): number { return tick / SIM_HZ; }

/** m:ss. The tiny epsilon keeps a value a hair under a whole second from showing one second less. */
export function fmtTime(t: number): string { const w = Math.floor(t + 1e-6), m = Math.floor(w / 60), s = w % 60; return m + ':' + String(s).padStart(2, '0'); }

export class Hud {
  private cardUnits = new Map<Element, UnitView>();
  private toastT = 0;
  private evIdx = 0;
  /** Starting strength per side, computed once per battle. */
  private str0: { S: BattleStateView; v: [number, number] } | null = null;
  /** During a replay, the tick it ends at: the clock then reads "played / total". */
  replayEnd: number | null = null;

  constructor(private readonly state: () => BattleStateView, private readonly sel: Selection) {}

  private mine(): UnitView[] { return this.state().units.filter(u => u.side === 0); }

  /** The unit a card element stands for. */
  unitOfCard(el: Element): UnitView | undefined { return this.cardUnits.get(el); }

  /** One card per unit of the player's army. */
  buildCards(): void {
    const cards = $('cards');
    cards.innerHTML = this.mine().map(u => `<div class="card" data-id="${u.id}" role="button" tabindex="0"><span class="gb"></span><div class="ic">${ICONS[u.T.cls] ?? ''}</div><div class="nm"></div><div class="ct"></div><div class="ml"></div><div class="bar mo"><i></i></div>${u.T.mis ? '<div class="bar am"><i></i></div>' : ''}</div>`).join('');
    this.cardUnits = new Map();
    const units = this.state().units;
    for (const el of cards.children) {
      const u = units[Number((el as HTMLElement).dataset.id)];
      if (!u) continue;
      (el.querySelector('.nm') as HTMLElement).textContent = u.name; this.cardUnits.set(el, u);
    }
  }

  /** Sync card highlights and order buttons with the selection. */
  refreshSel(): void {
    const sel = this.sel, S = this.state();
    sel.prune();
    for (const el of $('cards').children) el.classList.toggle('sel', sel.has(this.cardUnits.get(el)!));
    const us = sel.ready(), has = us.length > 0, mis = us.filter(u => u.T.mis), hv = us.filter(u => u.T.special === 'testudo'), wb = us.filter(u => u.T.special === 'wall');
    const ln = us.filter(u => u.T.cls !== 'cap');
    for (const id of BASIC_ORDERS) show(id, has);
    show('oLoose', ln.length > 0); show('oTest', hv.length > 0); show('oWall', wb.length > 0);
    show('oFire', mis.length > 0); show('oSkirm', mis.length > 0);
    show('oForm', us.length >= 2);
    const grouped = has && !!us[0]!.group && us.every(u => u.group === us[0]!.group);
    show('oGroup', us.length >= 2 || grouped); $('oGroup').textContent = grouped ? 'Ungroup' : 'Group';
    $('oRun').classList.toggle('on', has && us.every(u => u.runToggle));
    $('oGuard').classList.toggle('on', has && us.every(u => u.guard));
    $('oLoose').classList.toggle('on', ln.length > 0 && ln.every(u => u.loose && u.form === 'normal'));
    $('oTest').classList.toggle('on', hv.length > 0 && hv.every(u => u.form === 'testudo'));
    $('oWall').classList.toggle('on', wb.length > 0 && wb.every(u => u.form === 'wall'));
    $('oFire').classList.toggle('on', mis.length > 0 && mis.every(u => u.fireAtWill));
    $('oSkirm').classList.toggle('on', mis.length > 0 && mis.every(u => u.skirmish));
    $('oAuto').classList.toggle('on', S.aiSides[0]);
    if (us.length < 2) this.closeFormationMenu();
    this.refreshRally();
  }

  /** Rally shows while the captain lives and counts down its cooldown. */
  refreshRally(): void {
    const S = this.state(), cu = S.captain[0], alive = cu && cu.state === 'ready' && !S.capDead[0];
    show('oRally', !!alive);
    const cd = Math.ceil(S.rallyCd[0]), b = $button('oRally');
    b.disabled = cd > 0; b.textContent = cd > 0 ? 'Rally ' + cd + 's' : 'Rally';
  }

  toggleFormationMenu(): void { $('fmenu').classList.toggle('hide'); }
  closeFormationMenu(): void { $('fmenu').classList.add('hide'); }

  /** Light the speed button that matches v (0 is pause). */
  showSpeed(v: number): void { for (const b of document.querySelectorAll<HTMLElement>('[data-sp]')) b.classList.toggle('on', Number(b.dataset.sp) === v); }

  toast(t: string): void { const el = $('toast'); el.textContent = t; el.style.opacity = '1'; this.toastT = 2.2; }

  /** Per frame: fade the toast out after its time. */
  frame(dt: number): void {
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) $('toast').style.opacity = '0'; }
  }

  /** New battle: forget the event log. */
  reset(): void { this.evIdx = 0; $('log').innerHTML = ''; }

  private pushLog(): void {
    const S = this.state(), log = $('log');
    while (this.evIdx < S.events.length) {
      const e = S.events[this.evIdx++]!, d = document.createElement('div');
      d.className = 's' + (e.side < 0 ? 0 : e.side) + (e.kind ? ' ' + e.kind : ''); d.textContent = e.text; log.prepend(d);
      setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 700); }, 4200);
      while (log.children.length > 4) log.lastChild!.remove();
    }
  }

  /** Refresh bars, clock, cards, log and rally. Runs five times a second. */
  update(): void {
    const S = this.state();
    let sb = 0, sr = 0, nb = 0, nr = 0;
    for (const u of S.units) { if (u.state === 'ready') { if (u.side === 0) sb += u.n * u.T.val; else sr += u.n * u.T.val; } if (u.side === 0) nb += u.n; else nr += u.n; }
    const tot = sb + sr || 1, mt = nb + nr || 1;
    $('bBar').style.width = (sb / tot * 100) + '%'; $('rBar').style.width = (sr / tot * 100) + '%';
    $('bMen').style.width = (nb / mt * 100) + '%'; $('rMen').style.width = (nr / mt * 100) + '%';
    if (!this.str0 || this.str0.S !== S) {
      const v = ([0, 1] as const).map(sd => S.units.filter(u => u.side === sd).reduce((a, u) => a + u.start * u.T.val, 0));
      this.str0 = { S, v: [v[0]!, v[1]!] };
    }
    const str0 = this.str0.v;
    $('bS').textContent = Math.round(sb / str0[0] * 100) + '%'; $('rS').textContent = Math.round(sr / str0[1] * 100) + '%';
    $('bN').textContent = String(nb); $('rN').textContent = String(nr); $('clock').textContent = fmtTime(tickSeconds(S.tick)) + (this.replayEnd === null ? '' : ' / ' + fmtTime(tickSeconds(this.replayEnd)));
    for (const el of $('cards').children) {
      const u = this.cardUnits.get(el)!, T = u.T, q = (s: string) => el.querySelector(s) as HTMLElement;
      q('.ct').textContent = u.n + '/' + u.start;
      q('.ml').textContent = u.mlabel;
      q('.mo i').style.width = (u.state === 'ready' ? Math.max(4, Math.min(100, u.morale / T.mor * 100)) : u.state === 'routing' ? 100 : 0) + '%';
      if (T.mis) q('.am i').style.width = (u.n ? SIM.unitAmmo(u) / (u.n * T.mis.ammo) * 100 : 0) + '%';
      q('.gb').textContent = u.group ? 'G' + u.group : ''; el.classList.toggle('insp', !!u.inspired && u.state === 'ready');
      el.classList.toggle('wav', u.mlabel === 'Wavering'); el.classList.toggle('rout', u.state === 'routing'); el.classList.toggle('dead', !SIM.active(u));
    }
    this.pushLog(); this.refreshRally();
  }
}
