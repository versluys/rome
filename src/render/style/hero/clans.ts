// Highland Clans Torcbearer, the hero model (issue #73). Owned by the Art agent.
// The chief's kin as an original design: bronze helmet with a knob crest and a horsehair tail, iron mail
// shirt with a mail shoulder cape, gold torc and arm rings, check wool cloak pinned at the shoulder,
// plaid trousers bound at the shin, oval bone-white shield with an oxblood scroll, long iron sword.
// Stance: weight on the back foot, sword low in the right hand, shield held out at his left side.
import { Body } from './body';
import { Model } from './model';
import type { Pose } from './model';
import { norm } from './geom';

export const HC_POSE: Pose = {
  hipR: [0.095, 0.94, 0], kneeR: [0.13, 0.515, 0.06], ankleR: [0.155, 0.085, 0.04], footYawR: 0.3,
  hipL: [-0.095, 0.94, 0], kneeL: [-0.11, 0.51, -0.02], ankleL: [-0.125, 0.085, -0.06], footYawL: -0.1,
  shoulderR: [0.19, 1.405, -0.015], elbowR: [0.235, 1.13, 0.03], handR: { wrist: [0.27, 0.93, 0.19], axis: norm([0.1, -0.55, 0.83]), r: 0.016 },
  shoulderL: [-0.19, 1.405, -0.015], elbowL: [-0.245, 1.13, -0.03], handL: { wrist: [-0.27, 1.08, 0.215], axis: [0, 1, 0], r: 0.016 },
  neck: [0, 1.47, -0.02],
  head: [0, 1.655, 0.02], headYaw: -0.1, headPitch: 0.08,
};

export function buildClans(detail = 1): Model {
  const m = new Model(detail), b = new Body(HC_POSE);
  m.pivots.torso = [0, 0.95, 0]; m.pivots.head = [0, 1.56, -0.01]; m.pivots.crest = [0, 1.8, 0]; m.pivots.cloak = [0, 1.45, -0.05];
  b.head(m, { stubble: 0.15, brow: 0.45 });
  b.neck(m);
  b.arm(m, 1); b.arm(m, -1);
  b.hand(m, 1); b.hand(m, -1);
  b.leg(m, 1); b.leg(m, -1);
  b.shoe(m, 1); b.shoe(m, -1);
  return m;
}
