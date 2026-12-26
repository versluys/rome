// One troop figure while it is being modelled: geometry per material slot (North Star troops).
// It is a hero Model, so the hero's body, hands, helmets and garments build straight into it. The
// extra material slots (horse coat, trim cloth) are plain names; paint.ts gives each its color.
import { Model } from '../hero/model';
import type { Bone, MatKey } from '../hero/model';
import type { Geo, Xf } from '../hero/geom';

/** Body parts of a man and a horse. `prop1` and `prop2` are things that can leave the hand (rig.ts). */
export type Part =
  | 'torso' | 'chest' | 'pelvis' | 'neck' | 'head' | 'armR' | 'armL' | 'handR' | 'handL' | 'legR' | 'legL' | 'footR' | 'footL'
  // the bolt shooter of the Long Bolts: frame, bow arms, string, bolt, post and windlass; and the short sword they draw when it is no use any more
  | 'mFrame' | 'mArms' | 'mString' | 'mBolt' | 'mPost' | 'mCrank' | 'mSword'
  // a horn bow that bends, and its string
  | 'hornBow' | 'hornString'
  | 'skirt' | /** Hoops of iron round the legs: they rock with the thighs but do not fold. */ 'bell' | 'cloak' | 'pelt' | 'prop1' | 'prop2'
  | 'hBody' | 'hNeck' | 'hHead' | 'hReins' | 'hTail' | 'hHair' | 'hLeg0' | 'hLeg1' | 'hLeg2' | 'hLeg3';

export class Fig extends Model {
  /** The body part being built. rig.ts turns each part into bone weights, so the figure can move. */
  part: Part = 'torso';
  /** Everything built from here on belongs to this body part. */
  at(p: Part): this { this.part = p; return this; }
  /** The hero's body and kit name hero bones; here every piece goes to the current body part instead. */
  override g(_bone: Bone, mat: MatKey): Geo { return super.g(this.part as unknown as Bone, mat); }
  /** Buffer for a material slot. */
  p(slot: string): Geo { return this.g('root', slot as MatKey); }
  /** Segment count at this figure's detail. */
  k(n: number): number { return this.n(n, 4); }
  /** Copy another figure into this one through a transform (a rider onto his horse). */
  add(o: Model, m: Xf): void { for (const part of o.parts.values()) this.at(part.bone as unknown as Part).g(part.bone, part.mat).append(part.geo, m); }
}
