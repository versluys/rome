// River Republic heavy infantryman, the hero model (issue #73). Owned by the Art agent.
// Polybius's line infantryman as an original design: bronze helmet with a cobalt horsehair crest,
// hinged cheek guards and a flared neck guard; a shirt of bronze scales over a cobalt wool tunic;
// leather strap apron; bronze greaves; tall curved shield; heavy javelin; short sword on the right hip.
// Stance "at ease": javelin upright in the right hand, shield resting on the ground at his left.
import { Body } from './body';
import { Model } from './model';
import type { Pose } from './model';
import { norm } from './geom';

export const RR_POSE: Pose = {
  hipR: [0.092, 0.94, 0], kneeR: [0.108, 0.51, 0.03], ankleR: [0.115, 0.085, -0.01], footYawR: 0.15,
  hipL: [-0.092, 0.94, 0], kneeL: [-0.13, 0.515, 0.07], ankleL: [-0.16, 0.085, 0.06], footYawL: -0.35,
  shoulderR: [0.19, 1.405, -0.015], elbowR: [0.25, 1.135, 0.0], handR: { wrist: [0.275, 1.075, 0.235], axis: norm([0.03, 1, 0.05]), r: 0.0145 },
  shoulderL: [-0.19, 1.405, -0.015], elbowL: [-0.29, 1.15, -0.02], handL: { wrist: [-0.345, 1.125, 0.215], axis: norm([0.8, 0, 0.6]), r: 0.02 },
  neck: [0, 1.47, -0.02],
  head: [0, 1.655, 0.02], headYaw: -0.15, headPitch: 0.03,
};

export function buildRepublic(detail = 1): Model {
  const m = new Model(detail), b = new Body(RR_POSE);
  m.pivots.torso = [0, 0.95, 0]; m.pivots.head = [0, 1.56, -0.01]; m.pivots.crest = [0, 1.8, 0]; m.pivots.cloak = [0, 1.45, -0.05];
  b.head(m, { stubble: 0.5, brow: 0.3 });
  b.neck(m);
  b.arm(m, 1); b.arm(m, -1);
  b.hand(m, 1); b.hand(m, -1);
  b.leg(m, 1); b.leg(m, -1);
  b.shoe(m, 1); b.shoe(m, -1);
  return m;
}
