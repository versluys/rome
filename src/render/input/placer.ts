// Dragging units to their places while the player sets up his army (#124). Both input profiles use it: the mouse picks up
// any unit of his, a finger only units he has selected, so that a finger anywhere else still moves the map. While he drags,
// ghosts show where the units will really stand; the order goes out once, when he lets go.
import type { Scene } from '@babylonjs/core/scene';
import type { BattleCamera } from '../camera/camera';
import { $ } from '../dom';
import type { Minimap } from '../hud/minimap';
import type { Selection } from '../selection';
import type { Session } from '../session';
import type { UnitView } from '../sim-view';
import { SIM } from '../../sim';
import type { BattleActions } from './actions';
import { DragPreview } from './drag-preview';
import { groundUnder } from './pick';
import { blockAt, seatShift, spotOf, strays, touches, within, type PlaceAt, type Spot } from './placing';

export interface PlacerDeps {
  readonly canvas: HTMLCanvasElement; readonly scene: Scene; readonly camera: BattleCamera; readonly session: Session; readonly sel: Selection; readonly minimap: Minimap;
  readonly H: (x: number, z: number) => number;
  /** Why no unit in ranks can stand on a spot (#229). */ readonly closed: (x: number, z: number) => readonly [string, string] | null;
}

/** How far from a man of his a finger still picks up the unit, pixels. */
const FINGER = 22;
/** Said beside the pointer while it is not over the zone. */
export const OUTSIDE = 'Outside your zone';

/** The sim's answer for a unit of the battle being set up. */
export const simPlaces = (session: Pick<Session, 'S'>): PlaceAt => (id, x, z, face) => { const u = session.S.units[id]; return u ? SIM.placeAt?.(u, x, z, face) ?? null : null; };

interface Drag { readonly from: { x: number; z: number }; /** Pixels from the spot he holds to the pointer. */ readonly ox: number; readonly oy: number; x: number; y: number; to: { x: number; z: number }; spots: Spot[] }

export class Placer {
  private drag: Drag | null = null;
  private readonly preview: DragPreview;
  private readonly note = $('placeTip');

  constructor(private readonly act: BattleActions, private readonly d: PlacerDeps) { this.preview = new DragPreview(d.scene, d.H); }

  get active(): boolean { return this.drag !== null; }
  /** The pointer, with units in hand, is not over the zone. */
  outside = false;

  private ground(cx: number, cy: number): { x: number; z: number } | null { const r = this.d.canvas.getBoundingClientRect(); return groundUnder(this.d.scene, cx - r.left, cy - r.top); }

  /** Whether a finger here is on a unit he has selected: on one of its men, or on its banner (`banner`). */
  holds(cx: number, cy: number, banner: UnitView | null | undefined): boolean {
    const { session, sel, camera, H } = this.d, us = session.placing ? sel.ready() : [];
    if (banner && us.includes(banner)) return true;
    return us.some(u => touches(function* () { for (const s of u.soldiers) if (s.alive) yield camera.project(s.x, H(s.x, s.z) + 0.9, s.z); }(), cx, cy, FINGER));
  }

  /** Pick up the selected units at this pixel. `by`: the unit whose banner he took hold of, which hangs in front of other ground. */
  begin(cx: number, cy: number, by?: UnitView | null): boolean {
    const at = by ? null : this.ground(cx, cy), from = by ? { x: by.cx, z: by.cz } : at;
    if (!from || !this.d.session.placing || !this.d.sel.ready().length) return false;
    const p = by && this.d.camera.project(from.x, this.d.H(from.x, from.z), from.z);
    this.drag = { from, ox: p ? cx - p[0] : 0, oy: p ? cy - p[1] : 0, x: cx, y: cy, to: from, spots: [] };
    this.d.camera.stopMotion();
    this.frame();
    return true;
  }
  move(cx: number, cy: number): void { if (this.drag) { this.drag.x = cx; this.drag.y = cy; } }

  /** Per frame while units are in hand: the view may have moved under the pointer too. */
  frame(): void {
    const g = this.drag, { session, sel } = this.d, zone = session.S.zones?.[session.me];
    if (!g || !zone) return;
    const p = this.ground(g.x - g.ox, g.y - g.oy), us = sel.ready();
    if (p) g.to = p;
    this.outside = !p || !within(session.mayStand, p.x, p.z);
    const at = us.map(spotOf), dx = g.to.x - g.from.x, dz = g.to.z - g.from.z, blocks = (g.spots = seatShift(at, dx, dz, zone, simPlaces(session))).map((s, i) => blockAt(us[i]!, s.x, s.z));
    this.preview.show(blocks, this.outside); this.d.minimap.ghosts = blocks;
    this.preview.lead(this.outside ? [] : strays(at, g.spots, dx, dz, session.mayStand));
    this.say(this.outside ? OUTSIDE : this.d.closed(g.to.x, g.to.z)?.[0] ?? '', g.x, g.y);
  }

  /** A word beside the pointer, or none. */
  say(text: string, cx = 0, cy = 0): void {
    const el = this.note; el.hidden = !text; if (!text) return;
    if (el.textContent !== text) el.textContent = text;
    el.style.left = Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, cx - el.offsetWidth / 2)) + 'px';
    el.style.top = Math.max($('top').getBoundingClientRect().bottom + 6, cy - el.offsetHeight - 34) + 'px';
  }

  /** Let go: the units stand where the ghosts are. */
  drop(): void { this.frame(); const g = this.drag; this.cancel(); if (g) this.act.place(g.spots); }
  /** Leave the units where they were. */
  cancel(): void { this.drag = null; this.outside = false; this.preview.hide(); this.d.minimap.ghosts = []; this.say(''); }
}
