// The battle log (#44): a running list of battle events down the left side of the screen.
// Eric, Dec 6: "I like a running log on the side like RTW. Left side, left aligned, and they
// persist for either 10 seconds (real time, not sim time) or are pushed down by another message
// coming in. The general is dead shows a star. Captains show an eagle emblem."
//
// What goes here: every event the sim reports (S.events: routing, rallying, units destroyed, the
// general's death, an officer taking command, rally calls, the end of the battle), plus units
// starting to waver, which the log reads from each unit's morale label. Quick feedback on the
// player's own commands ("Attack ...", "Grouped") stays in the toast (Hud.toast).
//
// Newest line on top. Each line lives LINE_LIFE seconds of wall-clock time (performance.now, so it
// is the same at 1x, 4x or paused) and fades over the last LINE_FADE of them; a full log drops its
// oldest line. The log never takes a tap or a click: the battlefield under it stays live.
import type { BattleEvent, Side } from '../../shared/battle';
import { oneMan, plural } from '../../sim';
import { battlePage } from '../page';
import type { BattleStateView, UnitView } from '../sim-view';
import { EAGLE_D, STAR_D } from './icons';

/** Seconds of real time a line stays. */
export const LINE_LIFE = 10;
/** The last seconds of that over which a line fades out. */
export const LINE_FADE = 1.2;
/** Most lines on screen at once: desktop, and the phone (landscape or narrow). */
export const MAX_LINES_DESKTOP = 6, MAX_LINES_PHONE = 4;
/** A unit that wavers again within this many battle seconds of its last wavering line is not logged again. */
export const WAVER_REPEAT = 25;
/**
 * Events more than this many battle seconds old when the log first reads them are skipped. In play the
 * log reads five times a second, so nothing is skipped; this only matters when the battle jumps ahead
 * between reads (a replay seeking, a QA script stepping), so the log does not fill with old news.
 */
export const STALE_EVENT = 12;
/** Whether an event at battle time t is still worth a line. */
export const isFresh = (e: BattleEvent, t: number): boolean => t - e.t <= STALE_EVENT;

/**
 * How a line looks. 'command' is the general's death and a captain taking command or falling: a bold
 * banner in the side's colour with the star or the eagle, and the last line a full log drops. 'order'
 * is a rally call by the general or a captain: bold text with the star or the eagle, on the plain
 * background, so it does not drown out a death. The end of a last stand looks the same, without a mark. 'end' is the army breaking. 'routine' is the rest.
 */
export type LineTone = 'command' | 'order' | 'end' | 'routine';
/** The star is the general; the eagle, like a rank insignia, is a captain (an officer holding the banner). */
export type LineIcon = 'star' | 'eagle' | null;
export interface LogLine { readonly text: string; readonly side: Side | -1; readonly tone: LineTone; readonly icon: LineIcon }

/**
 * Sort one sim event into a log line. generalDown tracks, per side, whether the general's death has
 * been seen yet, and is updated here: events must be passed in order. The sim's death messages are
 * kind 'cap' and end in "is dead"; the first one on a side is always the general's, because an
 * officer only exists after the general has fallen (docs/sim-spec.md). Rally calls are also 'cap':
 * the general's while he lives, an officer's after.
 */
export function classify(e: BattleEvent, generalDown: [boolean, boolean]): LogLine {
  const side = e.side, sd: Side = side === 1 ? 1 : 0;
  if (e.kind === 'handoff') return { text: e.text, side, tone: 'command', icon: 'eagle' };
  if (e.kind === 'cap') {
    if (/ is dead$/.test(e.text)) {
      if (!generalDown[sd]) { generalDown[sd] = true; return { text: e.text, side, tone: 'command', icon: 'star' }; }
      return { text: e.text, side, tone: 'command', icon: 'eagle' };
    }
    return { text: e.text, side, tone: 'order', icon: generalDown[sd] ? 'eagle' : 'star' };
  }
  if (e.kind === 'stand' || e.kind === 'flight') return { text: e.text, side, tone: 'order', icon: null }; // a last stand is over (#301), or what is left of an army leaves the field (#369)
  if (e.kind === 'gate' || e.kind === 'wall') return { text: e.text, side: -1, tone: 'end', icon: null }; // the gate or a piece of wall is down (#373)
  if (/army is broken/.test(e.text)) return { text: e.text, side, tone: 'end', icon: null };
  return { text: e.text, side, tone: 'routine', icon: null };
}

/**
 * One line for every unit of a side that started wavering at the same look, so a shock that shakes
 * half the army (the general's death) is one line, not five. On side 0 the name decides: "Legion I is
 * wavering", "Marines are wavering"; the clans read "Bear Warband are wavering", as in the sim's own messages. One man "is" on either side.
 */
export function waverLine(side: Side, names: readonly string[]): LogLine {
  const n = names.length;
  const who = n === 1 ? names[0]! : n === 2 ? `${names[0]} and ${names[1]}` : n === 3 ? `${names[0]}, ${names[1]} and ${names[2]}` : `${names[0]}, ${names[1]} and ${n - 2} more`;
  return { text: `${who} ${n === 1 && (oneMan(names[0]!) || (side === 0 && !plural(names[0]!))) ? 'is' : 'are'} wavering`, side, tone: 'routine', icon: null };
}

/** One line on screen. born is the performance.now() time it arrived, in milliseconds. */
export interface LogEntry { readonly id: number; readonly line: LogLine; readonly born: number }

/** The log's contents and timing, without the page: newest first. */
export class LogModel {
  private seq = 0;
  entries: LogEntry[] = [];

  /**
   * Add a line on top. When the log is full the oldest line drops off, but any other line goes
   * before a 'command' line (a death or a captain taking command): the general's death sets half the
   * army routing at once, and those lines must not push "Legate ... is dead" off the screen before
   * anyone reads it.
   */
  push(line: LogLine, now: number, cap: number): LogEntry {
    const e: LogEntry = { id: ++this.seq, line, born: now };
    this.entries.unshift(e);
    while (this.entries.length > Math.max(1, cap)) {
      // the oldest non-command line below the new one; if every older line is a command line, the oldest
      let drop = this.entries.length - 1;
      for (let i = drop; i > 0; i--) if (this.entries[i]!.line.tone !== 'command') { drop = i; break; }
      this.entries.splice(drop, 1);
    }
    return e;
  }

  /** Drop lines older than LINE_LIFE. */
  expire(now: number): void { this.entries = this.entries.filter(e => now - e.born < LINE_LIFE * 1000); }

  clear(): void { this.entries = []; }

  /** 1 while the line is fresh, falling to 0 over its last LINE_FADE seconds. */
  static opacity(e: LogEntry, now: number): number {
    const left = LINE_LIFE - (now - e.born) / 1000;
    return Math.max(0, Math.min(1, left / LINE_FADE));
  }
}

/** The sim says who broke as side 0 sees it: "The enemy army is broken!", "Your army is broken!". */
const BROKEN = /^(The enemy|Your)(?= army is broken)/;

const svg = (d: string): string => `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON_SVG: Readonly<Record<'star' | 'eagle', string>> = { star: svg(STAR_D), eagle: svg(EAGLE_D) };

// The log's own styles. The top offsets clear the top bar (and on the phone the toast line under
// it); the width keeps it clear of the minimap and of the centred toast. Lines and box ignore the pointer.
// Side colors are the --s0 and --s1 variables set from the faction palettes (faction-colors.ts).
const CSS = `
#blog{position:fixed;left:max(8px,env(safe-area-inset-left));top:calc(max(8px,env(safe-area-inset-top)) + 66px);z-index:1;display:flex;flex-direction:column;align-items:flex-start;gap:4px;max-width:min(440px,36vw);pointer-events:none}
/* Under the line that says who makes a stand, when there is one (#301). */
#top:has(#stands:not([hidden]))~#blog{margin-top:16px}
#blog .ln{display:flex;align-items:center;gap:7px;padding:4px 10px 4px 8px;border-radius:5px;border-left:3px solid rgba(225,194,126,.6);background:rgba(18,20,15,.8);font:500 16px/1.25 "Alegreya Sans",system-ui,sans-serif;color:#ece5d0;text-align:left;text-shadow:0 1px 2px rgba(0,0,0,.7);overflow:hidden;animation:blogIn .22s ease-out}
#blog .ln.s0{border-left-color:var(--s0)}#blog .ln.s1{border-left-color:var(--s1)}
#blog .routine.s0{color:var(--s0-light)}#blog .routine.s1{color:var(--s1-light)}
#blog .command{font-weight:700;font-size:18px;color:#fff;padding:5px 12px 5px 7px;border-left-width:5px;box-shadow:0 1px 6px rgba(0,0,0,.4)}
#blog .command.s0{background:linear-gradient(90deg,rgba(var(--s0-rgb),.95),rgba(var(--s0-deep-rgb),.86));border-left-color:var(--s0-light);color:var(--s0-on);text-shadow:var(--s0-on-shadow)}
#blog .command.s1{background:linear-gradient(90deg,rgba(var(--s1-rgb),.95),rgba(var(--s1-deep-rgb),.86));border-left-color:var(--s1-light);color:var(--s1-on);text-shadow:var(--s1-on-shadow)}
#blog .order{font-weight:700}#blog .order.s0{color:var(--s0-pale)}#blog .order.s1{color:var(--s1-pale)}
#blog .ln.end{font-weight:700;color:#e1c27e;border-left-color:#e1c27e}
#blog svg{flex:none;width:26px;height:26px;fill:#ffd970;stroke:rgba(20,14,6,.95);stroke-width:1.8;stroke-linejoin:round;paint-order:stroke;overflow:visible}
@keyframes blogIn{from{max-height:0;opacity:0;transform:translateX(-10px)}to{max-height:5em;opacity:1;transform:none}}
@media (orientation:landscape) and (max-height:520px){
#blog{top:calc(max(6px,env(safe-area-inset-top)) + 84px);gap:3px;max-width:min(330px,40vw)}
#blog .ln{font-size:13px;padding:2px 8px 2px 6px}#blog .command{font-size:14px;padding:3px 10px 3px 6px;border-left-width:4px}
#blog svg{width:20px;height:20px}
}
@media (max-width:600px){#blog{top:calc(max(6px,env(safe-area-inset-top)) + 146px);max-width:70vw}#blog .ln{font-size:13px}#blog .command{font-size:14px}}
`;

/** The phone layout (landscape iPhone, or a narrow window) gets fewer lines. */
function lineCap(): number {
  const phone = typeof matchMedia === 'function' && matchMedia('(orientation: landscape) and (max-height: 520px), (max-width: 600px)').matches;
  return phone ? MAX_LINES_PHONE : MAX_LINES_DESKTOP;
}

export class BattleLog {
  private readonly el: HTMLElement;
  private readonly model = new LogModel();
  private readonly nodes = new Map<number, HTMLElement>();
  /** The battle state read last; a new one (restart, replay) starts the log afresh. */
  private S: BattleStateView | null = null;
  private evIdx = 0;
  private generalDown: [boolean, boolean] = [false, false];
  /** Per unit: whether it was wavering at the last look, and when its last wavering line was (battle seconds). */
  private waver = new Map<UnitView, { on: boolean; t: number }>();

  /** `me`: the side the player commands. His lines are colored s0, the enemy's s1. */
  constructor(private readonly me: Side, parent: HTMLElement = battlePage().root) {
    const st = document.createElement('style'); st.textContent = CSS; parent.append(st);
    this.el = document.createElement('div');
    this.el.id = 'blog'; this.el.setAttribute('role', 'log'); this.el.setAttribute('aria-live', 'polite'); this.el.setAttribute('aria-label', 'Battle log');
    parent.appendChild(this.el);
  }

  /** New battle or replay: empty the log and forget what was read. */
  reset(): void {
    this.evIdx = 0; this.generalDown = [false, false]; this.waver.clear();
    this.model.clear(); this.nodes.clear(); this.el.replaceChildren();
  }

  /** Read new sim events and new wavering units. Called from Hud.update, five times a second. */
  pull(S: BattleStateView): void {
    if (S !== this.S) { this.reset(); this.S = S; }
    const now = performance.now(), cap = lineCap();
    if (this.evIdx > S.events.length) this.evIdx = 0;
    while (this.evIdx < S.events.length) {
      const e = S.events[this.evIdx++]!, line = classify(e, this.generalDown); // classify every event: it tracks the general's death
      if (isFresh(e, S.t) && !(e.kind === 'heard' && e.side !== this.me)) this.add(line, now, cap);
    }
    const wavering: [string[], string[]] = [[], []];
    for (const u of S.units) {
      const on = u.state === 'ready' && u.mlabel === 'Wavering', w = this.waver.get(u);
      if (!w) { this.waver.set(u, { on, t: -1e9 }); continue; }
      if (on && !w.on && S.t - w.t >= WAVER_REPEAT) { w.t = S.t; wavering[u.side].push(u.name); }
      w.on = on;
    }
    for (const side of [0, 1] as const) if (wavering[side].length) this.add(waverLine(side, wavering[side]), now, cap);
  }

  private add(line: LogLine, now: number, cap: number): void {
    const e = this.model.push(line, now, cap);
    const d = document.createElement('div');
    d.className = `ln ${line.tone}` + (line.side >= 0 ? line.side === this.me ? ' s0' : ' s1' : '');
    if (line.icon) d.insertAdjacentHTML('afterbegin', ICON_SVG[line.icon]);
    const t = document.createElement('span'); t.textContent = this.me === 1 ? line.text.replace(BROKEN, w => (w === 'The enemy' ? 'Your' : 'The enemy')) : line.text; d.appendChild(t);
    this.el.prepend(d); this.nodes.set(e.id, d);
    this.prune();
  }

  /** Remove the page lines the model no longer holds. */
  private prune(): void {
    if (this.nodes.size === this.model.entries.length) return;
    const keep = new Set(this.model.entries.map(e => e.id));
    for (const [id, d] of this.nodes) if (!keep.has(id)) { d.remove(); this.nodes.delete(id); }
  }

  /** Per frame: fade lines near the end of their time and drop expired ones. */
  frame(): void {
    if (!this.model.entries.length) return;
    const now = performance.now();
    this.model.expire(now); this.prune();
    for (const e of this.model.entries) {
      const d = this.nodes.get(e.id); if (!d) continue;
      const o = LogModel.opacity(e, now), v = o >= 1 ? '' : o.toFixed(2);
      if (d.style.opacity !== v) d.style.opacity = v;
    }
  }
}
