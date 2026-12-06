// Replay mode (issue #71): the end screen's Watch replay plays the finished battle again from
// tick 0. The player can pause, pick 1x, 2x or 4x with the clock's speed buttons, move the camera,
// and tap units to see them, but cannot give orders. Exit replay goes back to the end screen.
//
// The replay runs on the one SIM, so the live battle's state is gone while it plays. If the replay
// reaches the end, the field is the live battle again (same hash) and Keep watching carries on from
// it. If the player leaves early, the end screen comes back without Keep watching.
import { SIM } from '../sim';
import type { BattleCamera } from './camera/camera';
import { $, show } from './dom';
import type { Hud } from './hud/hud';
import { endVisible, hideEnd, reshowEnd, showEnd } from './hud/overlays';
import type { BattleActions } from './input/actions';
import type { Selection } from './selection';
import type { Session } from './session';
import type { Armies } from './soldiers/armies';
import type { Banners } from './soldiers/banners';

/** Actions that change the battle. A replay blocks them; selection, camera and speed still work. */
const ORDER_ACTIONS = [
  'move', 'attack', 'halt', 'toggleRun', 'toggleGuard', 'toggleLoose', 'toggleTestudo', 'toggleShieldWall',
  'toggleFireAtWill', 'toggleSkirmish', 'wider', 'deeper', 'turnLeft', 'turnRight', 'toggleFormationMenu',
  'applyFormation', 'toggleGroup', 'rally', 'toggleAuto', 'begin',
] as const satisfies readonly (keyof BattleActions)[];

/** The same actions, with every order turned off while the session is replaying. */
export function lockOrdersDuringReplay(a: BattleActions, session: Session): BattleActions {
  const out: BattleActions = { ...a };
  const slots = out as unknown as Record<string, (...args: unknown[]) => void>;
  for (const k of ORDER_ACTIONS) {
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

export class ReplayMode {
  private acc = 0;
  private finished = false;
  /** Set when a replay reaches its end. */
  lastCheck: ReplayCheck | null = null;

  constructor(private readonly d: ReplayDeps, private readonly act: BattleActions) {
    $('bReplay').onclick = () => this.enter();
    $('rpExit').onclick = () => this.leave();
    $('bResults').onclick = () => { const s = d.session; if (!s.replaying) showEnd(s.S, s.battleNo); };
    // Restart (top bar) and Fight again start a new battle; a replay in progress just ends.
    const restart = act.restart;
    act.restart = () => { if (d.session.replaying) this.teardown(); restart(); };
  }

  /** Start the replay from tick 0. */
  enter(): void {
    const { session, sel, hud, camera, armies, banners } = this.d;
    hideEnd(); sel.clear(); hud.closeFormationMenu();
    const r = session.startReplay();
    this.acc = 0; this.finished = false;
    document.body.classList.add('replaying');
    show('rpTag', true); show('rpExit', true); show('rpProg', true); show('bResults', false);
    $('rpExit').textContent = 'Exit replay';
    hud.replayEnd = r.rec.endTick; hud.reset();
    armies.rebuild(session.S, banners); hud.buildCards(); hud.refreshSel(); hud.update();
    camera.reset();
    this.act.setSpeed(1);
    hud.toast('Replay from the start. Orders are off.');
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
      this.progress();
    }
    if (r.done && !this.finished) this.finish();
  }

  private progress(): void {
    const r = this.d.session.replay;
    $('rpProg').style.transform = `scaleX(${r ? r.progress : 0})`;
  }

  private finish(): void {
    const r = this.d.session.replay!;
    this.finished = true;
    this.act.setSpeed(0);
    const check: ReplayCheck = { tick: r.S.tick, liveHash: r.rec.hash, replayHash: SIM.hash(), match: r.matches() };
    this.lastCheck = check;
    const msg = `[replay] tick ${check.tick}: live hash ${check.liveHash}, replay hash ${check.replayHash}`;
    if (check.match) console.info(msg + ', identical'); else console.warn(msg + ', DIFFERENT');
    $('rpExit').textContent = 'Results';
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
    session.leaveReplay(); sel.clear();
    document.body.classList.remove('replaying');
    show('rpTag', false); show('rpExit', false); show('rpProg', false);
    hud.replayEnd = null; hud.refreshSel(); hud.update();
  }

  /** Five times a second in a live battle: offer Results once the end screen has been closed. */
  update(): void {
    const s = this.d.session;
    show('bResults', !s.replaying && s.S.over && s.endShown && s.atLiveEnd && !endVisible());
  }
}
