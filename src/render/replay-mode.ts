// Replay mode (issue #71): the end screen's Watch replay plays the finished battle again from
// tick 0. The player can pause, pick 1x, 2x or 4x with the clock's speed buttons or keys, move the
// camera, and select units to look at them, but cannot give orders. Exit replay (or Esc) goes back
// to the end screen.
//
// The replay runs on the one SIM, so the live battle's state is gone while it plays. When the
// replay reaches its end, the field is the live battle again (same hash) and Keep watching carries
// on from it. When the player leaves early, the replay runs on to the end in the background, a few
// milliseconds per frame; Keep watching comes back once it is there.
import { SIM } from '../sim';
import type { BattleCamera } from './camera/camera';
import { $, show } from './dom';
import type { Hud } from './hud/hud';
import type { Replayer } from './replay';
import { endVisible, hideEnd, reshowEnd, showEnd } from './hud/overlays';
import type { BattleActions } from './input/actions';
import type { Selection } from './selection';
import type { Session } from './session';
import type { Armies } from './soldiers/armies';
import type { Banners } from './soldiers/banners';

/**
 * Every action, sorted: 'order' changes the battle and is blocked during a replay; 'view' only
 * touches selection, camera, speed or screens and still works. A new action must be sorted here
 * or the typecheck fails, so no order can slip past the replay lock.
 */
export const ACTION_KIND: Readonly<Record<keyof BattleActions, 'order' | 'view'>> = {
  select: 'view', addToSelection: 'view', toggleSelection: 'view', selectAll: 'view', selectNone: 'view', inspect: 'view',
  move: 'order', attack: 'order', charge: 'order', faceToward: 'order', halt: 'order', toggleRun: 'order', toggleGuard: 'order', toggleLoose: 'order',
  toggleTestudo: 'order', toggleShieldWall: 'order', togglePhalanx: 'order', toggleFireAtWill: 'order', toggleSkirmish: 'order',
  wider: 'order', deeper: 'order', turnLeft: 'order', turnRight: 'order', toggleFormationMenu: 'order',
  closeFormationMenu: 'view', applyFormation: 'order', toggleGroup: 'order', rally: 'order', nextWave: 'order', toggleAuto: 'order',
  toggleSpecial: 'order', deploy: 'order', setUp: 'order', place: 'order', resetLayout: 'order',
  selectUnits: 'view', saveGroup: 'view', recallGroup: 'view', cycleUnit: 'view',
  focus: 'view', focusSelection: 'view', jumpTo: 'view', pan: 'view', rotate: 'view', zoom: 'view', spin: 'view',
  strafe: 'view', zoomAt: 'view', resetCamera: 'view', toggleFirstPerson: 'view', leaveFirstPerson: 'view',
  setSpeed: 'view', speedStep: 'view', togglePause: 'view', begin: 'order', restart: 'view',
  openFullMap: 'view', closeFullMap: 'view', toggleFullMap: 'view', closeEndScreen: 'view',
};

/** The same actions, with every order turned off while the session is replaying. */
export function lockOrdersDuringReplay(a: BattleActions, session: Pick<Session, 'replaying'>): BattleActions {
  const out: BattleActions = { ...a };
  const slots = out as unknown as Record<string, (...args: unknown[]) => void>;
  for (const k of Object.keys(ACTION_KIND) as (keyof BattleActions)[]) {
    if (ACTION_KIND[k] !== 'order') continue;
    const f = a[k] as (...args: unknown[]) => void;
    slots[k] = (...args) => { if (!session.replaying) f(...args); };
  }
  return out;
}

export interface ReplayDeps {
  readonly session: Session; readonly sel: Selection; readonly hud: Hud; readonly camera: BattleCamera;
  readonly armies: Armies; readonly banners: Banners;
}

/** How the last replay ended, for the console, QA scripts and the PR check. */
export interface ReplayCheck { readonly tick: number; readonly liveHash: string; readonly replayHash: string; readonly match: boolean }

/** Milliseconds per frame a replay left early may spend catching up with the live battle. */
const CATCH_UP_MS = 6;

export class ReplayMode {
  private acc = 0;
  private finished = false;
  /** Set when a replay reaches its end. */
  lastCheck: ReplayCheck | null = null;

  constructor(private readonly d: ReplayDeps, private readonly act: BattleActions) {
    $('bReplay').onclick = () => this.enter();
    $('rpExit').onclick = () => this.leave();
    $('bResults').onclick = () => { const s = d.session; if (!s.replaying) { show('bResults', false); showEnd(s.S, s.battleNo, s.setup); } };
    // Restart (top bar) and Fight again start a new battle; a replay in progress just ends.
    const restart = act.restart;
    act.restart = () => { if (d.session.replaying) this.teardown(); restart(); };
  }

  get active(): boolean { return this.d.session.replaying; }

  /** Start the replay from tick 0. */
  enter(): void {
    const { session, sel, hud, camera, armies, banners } = this.d;
    hideEnd(); sel.clear(); hud.closeFormationMenu();
    const r = session.startReplay();
    this.acc = 0; this.finished = false;
    document.body.classList.add('replaying');
    show('rpTag', true); show('rpExit', true); show('rpProg', true); show('bResults', false);
    $('rpExit').textContent = 'Exit replay';
    $('rpExit').dataset.tip = 'Leave the replay and go back to the results (Esc)';
    hud.replayEnd = r.rec.endTick; hud.reset();
    armies.rebuild(session.S, banners); hud.buildCards(); hud.refreshSel(); hud.update();
    camera.reset();
    this.act.setSpeed(1);
    this.progress();
  }

  /** Per frame while replaying: advance by dt real seconds at the chosen speed. */
  frame(dt: number): void {
    const r = this.d.session.replay;
    if (!r) return;
    if (this.d.session.speed > 0 && !this.finished) {
      this.acc += dt * this.d.session.speed; let k = 0;
      while (this.acc >= SIM.DT && k < 10 && r.step()) { this.acc -= SIM.DT; k++; }
      if (k >= 10) this.acc = 0;
    }
    this.progress();
    if (r.done && !this.finished) this.finish();
  }

  private progress(): void {
    const r = this.d.session.replay;
    $('rpProg').style.transform = `scaleX(${r ? r.progress : 0})`;
  }

  private check(r: Replayer): ReplayCheck {
    const check: ReplayCheck = { tick: r.S.tick, liveHash: r.rec.hash, replayHash: SIM.hash(), match: r.matches() };
    this.lastCheck = check;
    const msg = `[replay] tick ${check.tick}: live hash ${check.liveHash}, replay hash ${check.replayHash}`;
    if (check.match) console.info(msg + ', identical'); else console.warn(msg + ', DIFFERENT');
    return check;
  }

  private finish(): void {
    this.finished = true;
    this.act.setSpeed(0);
    const check = this.check(this.d.session.replay!);
    $('rpExit').textContent = 'Results';
    $('rpExit').dataset.tip = 'Back to the battle results (Esc)';
    this.d.hud.update(); this.progress();
    this.d.hud.toast(check.match ? 'End of replay' : 'End of replay. It differs from the battle: please report this.');
  }

  /** Back to the end screen. */
  leave(): void {
    const { session } = this.d;
    if (!session.replaying) return;
    this.teardown();
    session.endShown = true;
    // Only the live battle's own state may run on behind the end screen, as it did before the replay.
    this.act.setSpeed(session.atLiveEnd ? 1 : 0);
    reshowEnd(session.atLiveEnd);
  }

  /** Leave replay mode without showing anything. */
  private teardown(): void {
    const { session, sel, hud } = this.d;
    this.d.camera.leaveFirstPerson(); session.leaveReplay(); sel.clear();
    document.body.classList.remove('replaying');
    show('rpTag', false); show('rpExit', false); show('rpProg', false);
    hud.replayEnd = null; hud.refreshSel(); hud.update();
  }

  /** Per frame outside a replay: a replay left early catches up with the live battle. */
  idle(): void {
    const s = this.d.session;
    if (!s.catchUp) return;
    const r = s.catchUp;
    if (!s.stepCatchUp(CATCH_UP_MS)) return;
    this.check(r);
    // The field is the live battle again: Keep watching may carry on from it.
    if (endVisible()) { $('bKeep').hidden = false; this.act.setSpeed(1); }
  }

  /** Five times a second outside a replay: offer Results once the end screen has been closed. */
  update(): void {
    const s = this.d.session;
    show('bResults', !s.replaying && s.S.over && s.endShown && s.atLiveEnd && !endVisible());
  }
}
