// The battle's sound, opened once for the page and shared by every battle on it (#253). src/audio/ has no
// way to stop: each start opens a sound system, a panel and listeners that stay. The sandbox has one
// battle view for the life of the page, a campaign opens one for each battle. So the first battle starts
// it, and later ones take their turn: sound reads whichever battle is open, and nothing between them.
// When src/audio/ can stop, a battle can start and stop its own and this file can go.
import { startBattleSound, type BattleSound } from '../audio';
import type { BattleCamera } from './camera/camera';
import type { Session } from './session';

interface Turn { readonly session: Session; readonly camera: BattleCamera; /** The battle is covered or closed. */ quiet: boolean }

let sound: BattleSound | null = null, turn: Turn | null = null;

export interface SharedSound {
  /** Real seconds. Before armies.frame, which empties S.dead and S.newStuck. */ frame(dt: number): void;
  /** Fade out while a menu covers the battle, and go on after. */ quiet(on: boolean): void;
  /** This battle is over: fade out, and take the sound button off the page. */ close(): void;
}

/** `root`: the campaign's battle page, which lies over everything else, so the sound button has to be in it. */
export function joinSound(session: Session, camera: BattleCamera, root?: HTMLElement): SharedSound {
  const mine: Turn = turn = { session, camera, quiet: false };
  sound ??= startBattleSound({
    get S() { return turn!.session.S; }, get speed() { return turn!.quiet ? 0 : turn!.session.speed; },
    get replaying() { return turn!.session.replaying; }, get atLiveEnd() { return turn!.session.atLiveEnd; },
  }, { get cam() { return turn!.camera.cam; } });
  const button = document.getElementById('snd');
  if (button) { button.hidden = false; button.style.display = ''; root?.append(button); }
  const quiet = (on: boolean): void => { if (turn !== mine) return; mine.quiet = on; if (on) sound!.frame(0); };
  return {
    frame(dt) { if (turn === mine) sound!.frame(dt); },
    quiet,
    close() {
      quiet(true);
      // Kept off the page, not thrown away: the next battle shows it again.
      if (root && button) { button.style.display = 'none'; document.body.append(button); }
    },
  };
}
