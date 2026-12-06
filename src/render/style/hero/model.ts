// The model container for a hero soldier (issue #73): geometry per bone and material.
// Bones are rigid groups that the idle pose moves a little (breathing, a turn of the head, the crest
// and cloak swaying). Materials are named slots; hero.ts turns each slot into a PBR material.
import { Geo } from './geom';

export type Bone = 'body' | 'torso' | 'head' | 'crest' | 'cloak';
export type MatKey =
  | 'skin' | 'eye' | 'lip' | 'iron' | 'bronze' | 'gold' | 'leather' | 'leatherDark' | 'wood' | 'tunic' | 'linen'
  | 'cloak' | 'trousers' | 'hair' | 'crest' | 'mail' | 'shieldFace' | 'shieldBack' | 'scale' | 'cord';

export class Model {
  readonly parts = new Map<string, { bone: Bone; mat: MatKey; geo: Geo }>();
  g(bone: Bone, mat: MatKey): Geo {
    const k = bone + '|' + mat;
    let p = this.parts.get(k);
    if (!p) { p = { bone, mat, geo: new Geo() }; this.parts.set(k, p); }
    return p.geo;
  }
  get tris(): number { let t = 0; for (const p of this.parts.values()) t += p.geo.tris; return t; }
}

/** Joint positions for the idle stance. Soldier faces +Z, his right hand is +X, feet on y = 0. */
export interface Pose {
  hipR: [number, number, number]; kneeR: [number, number, number]; ankleR: [number, number, number]; footYawR: number;
  hipL: [number, number, number]; kneeL: [number, number, number]; ankleL: [number, number, number]; footYawL: number;
  shoulderR: [number, number, number]; elbowR: [number, number, number]; wristR: [number, number, number];
  shoulderL: [number, number, number]; elbowL: [number, number, number]; wristL: [number, number, number];
  /** Centre of the right fist, around a vertical spear shaft. */
  gripR: [number, number, number];
  /** Head centre and its yaw (radians, + turns toward his left). */
  head: [number, number, number]; headYaw: number;
}

export const IDLE: Pose = {
  hipR: [0.095, 0.93, 0], kneeR: [0.105, 0.5, 0.025], ankleR: [0.11, 0.085, -0.005], footYawR: 0.12,
  hipL: [-0.095, 0.93, 0], kneeL: [-0.125, 0.51, 0.075], ankleL: [-0.15, 0.085, 0.05], footYawL: -0.32,
  shoulderR: [0.195, 1.405, -0.01], elbowR: [0.245, 1.13, 0.0], wristR: [0.27, 1.16, 0.235],
  shoulderL: [-0.195, 1.405, -0.01], elbowL: [-0.25, 1.12, 0.03], wristL: [-0.22, 1.0, 0.25],
  gripR: [0.285, 1.175, 0.31],
  head: [0, 1.655, 0.015], headYaw: 0.1,
};
