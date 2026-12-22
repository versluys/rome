// The model container for a hero soldier (issue #73): geometry per bone and material.
// Bones are rigid groups that the idle pose moves a little (breathing, a turn of the head, the crest
// and cloak swaying). Materials are named slots; materials.ts turns each slot into a PBR material.
// Headless: no Babylon here, so the geometry can be built and counted in a unit test.
import { Geo } from './geom';
import type { V3 } from './geom';

export type Bone = 'root' | 'torso' | 'head' | 'crest' | 'cloak';
/** Parent of each bone, and the pivot it turns about, in model space. */
export const BONES: Record<Bone, { parent: Bone | null }> = {
  root: { parent: null }, torso: { parent: 'root' }, head: { parent: 'torso' }, crest: { parent: 'head' }, cloak: { parent: 'torso' },
};

export type MatKey =
  | 'skin' | 'eye' | 'iron' | 'steel' | 'bronze' | 'gold' | 'leather' | 'leatherDark' | 'wood' | 'shaft'
  | 'tunic' | 'linen' | 'cloak' | 'trousers' | 'hair' | 'crest' | 'mail' | 'shieldFace' | 'shieldBack' | 'scale' | 'cord' | 'bone' | 'trim' | 'lino' | 'fur';

export class Model {
  readonly parts = new Map<string, { bone: Bone; mat: MatKey; geo: Geo }>();
  readonly pivots: Partial<Record<Bone, V3>> = { root: [0, 0, 0] };
  /** Level of detail: 1 is the hero; lower values divide every segment count, down to a floor. */
  constructor(readonly detail = 1) {}
  g(bone: Bone, mat: MatKey): Geo {
    const k = bone + '|' + mat;
    let p = this.parts.get(k);
    if (!p) { p = { bone, mat, geo: new Geo() }; this.parts.set(k, p); }
    return p.geo;
  }
  /** Segment count scaled by the detail level, never below `min`. */
  n(k: number, min = 3): number { return Math.max(min, Math.round(k * this.detail)); }
  get tris(): number { let t = 0; for (const p of this.parts.values()) t += p.geo.tris; return t; }
  get verts(): number { let t = 0; for (const p of this.parts.values()) t += p.geo.verts; return t; }
}

/** How one hand holds something: the wrist, and the axis of the thing held (thumb toward +axis). */
export interface Grip { wrist: V3; axis: V3; /** radius of the thing held, metres */ r: number }

/** Joint positions for one stance. The soldier faces +Z, his right hand is +X, feet on y = 0. */
export interface Pose {
  hipR: V3; kneeR: V3; ankleR: V3; footYawR: number;
  hipL: V3; kneeL: V3; ankleL: V3; footYawL: number;
  shoulderR: V3; elbowR: V3; handR: Grip;
  shoulderL: V3; elbowL: V3; handL: Grip;
  neck: V3;
  /** Eye-level centre of the head, its yaw (+ turns toward his left) and pitch (+ lifts the chin). */
  head: V3; headYaw: number; headPitch: number;
}
