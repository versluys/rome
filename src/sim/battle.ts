// @ts-nocheck
// Battle simulation, ported from the Battle Sandbox artifact. No rendering, no DOM.
// Owned by the Sim agent. Typing this file is tracked in its own issue; until then the
// public surface is typed in src/shared/battle.ts.
//
// Determinism: every random roll uses the seeded rng, and all transcendental math comes
// from ./dmath so Safari and Chrome compute identical battles.
import { Rng } from './rng';
import { PI, sq, hypot, sin, cos, atan2, exp, log } from './dmath';
import type { Kit } from '../shared/battle';
import { TYPES, ARMIES } from '../data/units';
import { OFFICERS } from '../data/officers';
import { FIT_FAR, layZones, reach, readPens, spot, stay } from './deploy';
import { LATTICE, clear, clipLand, dryLand, findWay, gradeAt, heightAt, openSpot, overWater, pointAt, readGround, roomAlong, steepAt, stepLand, wetAt } from './ground';
import { NO_RALLY, makeGenerals } from './generals';
import { plural } from './names';
import { RUBBLE_PACE, siegeRules } from './siege';
import { siegeMind } from './siege-ai';
import { blocked, buildNav, clip, gateDepth, gateOnLine, gateSide, nearWall, open, route, slide, throughGate, walk, WALL_CLEAR } from './walls';

/**
 * Better arms and armor from a forge (#359). They change the chance that a blow or a missile kills, and nothing else. With arms
 * KIT_ARMS more of a man's blows kill, and as many more of his arrows and javelins (KIT_SHOT). Armor stops KIT_ARMOR of the blows
 * and missiles that would have killed him, less KIT_WORN for each point of armor his type wears anyway, but never less than
 * KIT_LEAST: a man in hides gains much and a man in plate little.
 */
export const KIT_ARMS = 0.13, KIT_SHOT = 0.13, KIT_ARMOR = 0.17, KIT_WORN = 0.012, KIT_LEAST = 0.04;
/** How much more a man with arms, or with armor for each blow in a hundred it stops, counts for whoever weighs units and armies: the computer, and the odds that morale goes by. */
export const KIT_VAL_ARMS = 0.12, KIT_VAL_ARMOR = 1;
/**
 * What a kit does for a unit of type T: the chance that its blow (`hit`) or its missile (`shot`) kills and the chance that one
 * against it does (`hurt`) are multiplied by these, all 1 without a kit. `val` is what one of its men is worth. This is the only
 * place that reads a kit, and `u.T` stays the plain type.
 */
export function outfit(T, kit?: Kit) {
  if (T.elite) kit = undefined; // an elite wears the best there is already
  const stops = kit?.armor ? Math.max(KIT_LEAST, KIT_ARMOR - KIT_WORN * T.arm) : 0, arms = !!kit?.arms;
  return { hit: arms ? 1 + KIT_ARMS : 1, shot: arms ? 1 + KIT_SHOT : 1, hurt: 1 - stops, val: T.val * (arms ? 1 + KIT_VAL_ARMS : 1) * (1 + KIT_VAL_ARMOR * stops) };
}

/**
 * Men wholly in iron (#359): an elite with IRON or more points of armor, the Sealed Men. Foot hardly hurts them and they hardly hurt a
 * good shield line, so such a fight stood for ten minutes and more. Two things end it. Foot gives no ground to them before it wavers:
 * they are too slow to press it, and a line that steps back has only its corners in the fight. And nobody can move in such a weight for
 * ever: once they have fought for WEARY_FREE seconds without a rest they lose defense, up to WEARY_DEF points over WEARY_GROW seconds
 * more. Rest brings it back WEARY_REST times as fast as it went. Whom heavy horse has ridden down lies there IRON_UP times as long as another man.
 */
export const IRON = 14, WEARY_FREE = 60, WEARY_GROW = 120, WEARY_DEF = 6, WEARY_REST = 2, IRON_UP = 3;
/**
 * The last men of a fight with an elite (#359): once one side is down to LAST_MEN, everybody within LAST_NEAR metres goes straight at the
 * other. In their ranks a Legion and the last of the Mourned, who hardly ever run, walked round each other for ever.
 */
export const LAST_MEN = 3, LAST_NEAR = 8;
export function lastFew(a, b): boolean { return !!(a.T.elite || b.T.elite) && Math.min(a.n, b.n) <= LAST_MEN; }
export function inIron(T): boolean { return !!T.elite && T.arm >= IRON; }
/** Points of defense a man has lost in iron whose unit has fought `t` seconds. */
export function wearyLoss(t: number): number { return t > WEARY_FREE ? WEARY_DEF * Math.min(1, (t - WEARY_FREE) / WEARY_GROW) : 0; }

/**
 * The heavy bolt of a machine (`MissileStats.kind` 2, #359) flies flat and fast, so it is not judged at the place where it comes down but all
 * along its way: it strikes the first man it reaches below his height (a rider's is RIDER_HIGH), friend or foe, but never one of the unit that shot it, and is spent on him.
 * It is aimed at BOLT_AIM metres above the ground. A wall of WALL_HIGH metres stops one that comes lower than that.
 */
export const MAN_HIGH = 1.8, RIDER_HIGH = 2.4, BOLT_AIM = 1, WALL_HIGH = 5;
/**
 * A machine rests on the ground when it shoots (#359). It takes BOLT_SET seconds to set up once the unit stands and BOLT_PACK to pack up before it walks or turns
 * (`rested`, 0 to 1). On its rest it turns BOLT_ARC radians to either side. Nobody shoots a bolt through his friends: where it flies lower than a
 * rider there must be none within BOLT_LANE metres of its way, or BOLT_WIDE on the second half of it, where it may stray.
 */
export const BOLT_SET = 5, BOLT_PACK = 3, BOLT_ARC = 0.6, BOLT_LANE = 0.9, BOLT_WIDE = 2.5;
export function machine(T): boolean { return !!T.mis && T.mis.kind === 2; }
/**
 * Nobody stands still under bolts he cannot answer (#359): BOLT_WAIT seconds after the first of them hits, a computer army without machines of its own goes over to
 * the attack, and one that makes a stand in the open leaves its place after BOLT_STAND. The computer moves its own machines when friends have been in their way for BOLT_MASKED
 * seconds, keeps them BOLT_BEHIND metres behind the middle of its foot, and its riders and its foot turn on whoever comes within BOLT_GUARD metres of them.
 */
export const BOLT_WAIT = 20, BOLT_STAND = 40, BOLT_MASKED = 6, BOLT_BEHIND = 14, BOLT_GUARD = 65;
/**
 * Horse archers (`MissileStats.riding`, #359: the Whistling Bows) shoot while they ride, also backward, and keep their distance. Every RIDE_LOOK seconds the unit picks
 * its next RIDE_STEP metres: round its enemy at RIDE_RING of its range, RIDE_FOOT metres clear of foot that fights hand to hand and RIDE_HORSE of horse, and not closer than RIDE_EDGE
 * to the edge of the field, to steep ground, water or a wall if there is another way. It rather stays RIDE_OUT metres from the middle of the enemy army. Who shoots cannot gallop flat out: it goes at RIDE_PACE of its running speed, so fast horse
 * gains on it, and whoever stands and shoots at it aims ahead by RIDE_LEAD of the way it goes while the arrow flies. Its arrows stray RIDE_SPREAD times as far as those of men who stand. Foot that stands and is not in a fight turns its shields to them wherever they ride: who runs after them shows them his back.
 */
export const RIDE_LOOK = 0.4, RIDE_STEP = 28, RIDE_RING = 0.75, RIDE_FOOT = 38, RIDE_HORSE = 65, RIDE_EDGE = 60, RIDE_OUT = 150, RIDE_PACE = 0.75, RIDE_LEAD = 1, RIDE_SPREAD = 1.3;
export function rides(T): boolean { return !!T.mounted && !!T.mis && !!T.mis.riding; }
/** The captain's arrow (#359): it goes first at a new enemy, and the others shoot when it has landed. `Unit.mark` lasts until nobody has shot at him for MARK_FADE seconds. */
export const MARK_FADE = 5;
/**
 * The computer and horse archers (#359). Its own look for new prey every PREY_TIME seconds and break off a melee after BREAK_CLEAR. Its horse chases them for CHASE_TIME seconds at most, if it is
 * faster at all, and then leaves them alone for CHASE_REST. Archers shoot at them first: they count as SHOOT_RIDERS times as far away.
 */
export const PREY_TIME = 25, BREAK_CLEAR = 2.5, CHASE_TIME = 30, CHASE_REST = 20, SHOOT_RIDERS = 0.8;
/**
 * The computer and the elites on foot (#359). One that lives from its charge, the Mourned, has one charge in it: a phalanx counts as PICK_POINTS times as far
 * away when it picks an enemy, foot in good armor (ARMORED points or more) as PICK_ARMOR times, and foot that is in a fight already as PICK_BUSY times. Until its own line has
 * met the enemy it stays RESERVE metres behind it, for at most RESERVE_TIME seconds of the attack, unless an enemy comes within RESERVE_NEAR metres. Heavy horse rides at men in iron up to PREY metres away before anybody else.
 * It charges them at once, from whatever side: they carry no shield, and while it looked for their flank they turned with it and caught it at the walk.
 */
export const PICK_POINTS = 2.5, PICK_ARMOR = 0.7, PICK_BUSY = 0.6, ARMORED = 5, RESERVE = 22, RESERVE_TIME = 60, RESERVE_NEAR = 30, PREY = 220;
/** An elite on foot that lives from its charge: the Mourned. */
export function oneCharge(T): boolean { return !!T.elite && T.cls === 'inf' && T.chg >= HOLD_CHARGERS; }

/** Body radius of a foot soldier, metres. Weapon reach values in TYPES are tuned against it. */
export const FOOT_RAD = 0.4;

/**
 * How close (centre to centre, metres) a soldier with weapon reach `reach` must be to strike a
 * target with body radius `targetRad`. Reach counts to the edge of the target's body, so a horse
 * (radius 0.95) can be struck from 0.55 m further away than a man. Without this, separate() keeps
 * a foot soldier and a horse 1.35 m apart and an infantryman (reach 1.15) could never hit a rider
 * (issue #12).
 */
export function meleeReach(reach: number, targetRad: number): number {
  return reach + Math.max(0, targetRad - FOOT_RAD);
}

/**
 * Cohesion (#70): how well a foot unit keeps its shape, 1 for drilled ranks down to a loose mass. In
 * melee it falls by COH_LOSS x (1 - discipline) a second, to a floor of COH_FLOOR x discipline; out of
 * melee it comes back at COH_BACK[0] + COH_BACK[1] x discipline a second. Below discipline 0.5 a unit
 * never forms up perfectly (cohesionCap). Riders, loose order and the special formations do not use it.
 */
export const COH_LOSS = 0.015, COH_FLOOR = 0.5, COH_BACK = [0.02, 0.06] as const;
/**
 * A disordered unit feels attacks on its flank and rear more: the morale they cost is multiplied by up
 * to 1 + COH_FLANK as its cohesion goes to 0. A frontal fight is not affected, so a warband that turns
 * into a crowd still fights as well as before; it just breaks sooner when something hits its side.
 */
export const COH_FLANK = 0.5;
/** Discipline of a unit type, 0 to 1 (`disc` in src/data/units.ts), 0.6 if it has none. */
export function discipline(T): number { return T.disc ?? 0.6; }
export function cohesionCap(disc: number): number { return Math.min(1, 0.7 + 0.6 * disc); }
/** Cohesion after `dt` more seconds, in melee or not. */
export function cohesionStep(coh: number, disc: number, engaged: boolean, dt: number): number {
  if (engaged) return Math.max(Math.min(coh, COH_FLOOR * disc), coh - COH_LOSS * (1 - disc) * dt);
  return Math.min(cohesionCap(disc), coh + (COH_BACK[0] + COH_BACK[1] * disc) * dt);
}
/** How far a unit's shape has gone, 0 (drilled) to 1 (a mass). */
export function disorder(u): number {
  return u.T.mounted || u.loose || u.form !== 'normal' ? 0 : 1 - u.coh;
}
/** Seconds between a man falling and the ranks closing up over him (#70): 0.3 s for Legions, 1.3 s for a warband. Riders close up at once. */
export function closeUpDelay(disc: number): number { return 2 * (1 - disc); }

/**
 * World position of soldier `s`'s formation slot in unit `u`: files run left to right across the
 * unit's facing, ranks run back from the front, centred on the unit's anchor (cx, cz).
 */
export function formationSlot(u, s): [number, number] {
  const sp = u.T.sp * u.F.sp, rk = u.T.rk * u.F.rk;
  // disorder (#70): files and rear ranks spread, and each man strays his own way. The front
  // rank strays only sideways, so the line two units fight along stays a line (#55).
  const L = disorder(u), stray = s.rank > 0 ? 0.9 : 0;
  const lx = (s.file - (u.curFiles - 1) / 2) * sp * (1 + 0.15 * L) + s.strayX * 0.7 * L;
  const lz = -(s.rank - (u.depth - 1) / 2) * rk - waverDrift(u, s.rank) - s.rank * rk * 0.35 * L + s.strayZ * stray * L;
  const ca = cos(u.a), sa = sin(u.a);
  return [u.cx + lx * ca + lz * sa, u.cz - lx * sa + lz * ca];
}

/**
 * A wavering foot unit's rear ranks edge back (#123): the men at the back, who are not fighting, drift
 * WAVER_DRIFT metres per rank behind their usual places, growing over the first 4 s of the stage, so the
 * formation visibly loosens from the back while its front rank holds. Returns metres for rank `rank`.
 */
export const WAVER_DRIFT = 0.4;
export function waverDrift(u, rank: number): number {
  return u.waverT > 0 && rank > 0 && !u.T.mounted ? WAVER_DRIFT * rank * Math.min(1, u.waverT / 4) : 0;
}

/**
 * How far (metres) a foot soldier may step out of his slot to fight, and how far beyond his weapon
 * reach he looks for an enemy to fight. About half the gap to the next file, so the line stays a
 * line; loose formations get more room (issue #3).
 */
export function stepOut(u): number {
  return Math.max(0.7, u.T.sp * u.F.sp * 0.5) * (u.guard ? 0.7 : 1);
}

/**
 * Line cavalry bogs down in a static melee (issue #18). After `CAV_BOG_GRACE` seconds of melee
 * the riders lose attack and defence, growing to the caps after a further 10 s. Returns
 * [attack penalty, defence penalty]. In RTW cavalry won by charging, pulling out and charging again.
 */
export const CAV_BOG_GRACE = 4;
/**
 * Seconds the general's guard stays in a melee it charged into before it pulls out (#144), unless
 * the foe is wavering or routing. Before #144 the guard stayed until it was down to 6 of its 16
 * riders, so a general who charged the side of a 110-man warband usually died there, and the side
 * that lost its general first lost 19 of the 20 AI battles where one fell.
 */
export const CAP_MELEE_MAX = 6;
/**
 * Should the general's guard pull out of its melee (#144)? Like line cavalry (cavThink rule 1): out of
 * a fight with foot that is still holding, or with riders who outweigh the guard by more than 5 to 4,
 * once it has had CAP_MELEE_MAX seconds to deliver its charge. It stays in against a wavering foe, and
 * against missile troops, which riders are there to ride down (pulling out of archers let them shoot
 * the guard as it rode away and back: archers beat Legate's Horse 16 of 20 in the matchup arena).
 */
export function capPullOut(meleeT: number, foeMounted: boolean, foeHolding: boolean, myWeight: number, foeWeight: number, foeMissile = false): boolean {
  if (meleeT < CAP_MELEE_MAX || !foeHolding || foeMissile) return false;
  return !foeMounted || myWeight < foeWeight * 0.8;
}
/**
 * Skirmishers in skirmish mode throw one volley, then withdraw to reset (#106), like Roman velites
 * (light javelin men who threw and fell back). The volley ends when every man
 * has thrown, or VOLLEY_MAX seconds after the first javelin, so men out of range do not hold it up.
 * They then run straight back until they are VOLLEY_CLEAR metres outside their own javelin range of the
 * unit they threw at (Eric, Dec 21: the first version ran behind the infantry, far too long), and come
 * forward again to throw the next one. With an enemy chasing, they run VOLLEY_BACK metres at a time.
 */
export const VOLLEY_MAX = 4;
export const VOLLEY_CLEAR = 4;
export const VOLLEY_BACK = 45;
/**
 * Enemy melee troops this close (metres, nearest man) send skirmishers back: SKIRM_EVADE once the
 * volley has begun, or for riders at any time; SKIRM_STAND for foot when no javelin of this volley has
 * been thrown yet, so skirmishers chased by foot can turn, throw and run again.
 */
export const SKIRM_EVADE = 38;
export const SKIRM_STAND = 24;
/** Seconds a line cavalry rider keeps his charge after his unit closes to 12 m (#87); foot keep 2.5. */
export const CAV_CHARGE_WINDOW = 4;
export function cavBogPenalty(meleeT: number): [number, number] {
  const k = Math.max(0, Math.min(1, (meleeT - CAV_BOG_GRACE) / 10));
  return [4 * k, 3 * k];
}

/**
 * How a line cavalry charge strike lands, by where it hits the target unit (issue #18).
 * `dotU` is the attacker's direction seen from the target unit's facing: above 0.2 is the front,
 * below -0.4 the rear, in between the side. `form` and `guard` describe the target unit, `soft` is
 * true for missile troops, skirmishers and loose order, `tgtMounted` and the two weights cover rider
 * against rider. Returns [charge bonus multiplier, knock-back multiplier, hit chance multiplier,
 * counter-strike multiplier]. A counter-strike multiplier above 0 means the braced front strikes
 * back at the rider at once, with that multiplier on its hit chance. A frontal charge on formed,
 * unbraced foot is [1, 1, 1, 0]: the rule that held before #18.
 */
export function mountedChargeFactor(dotU: number, form: string, guard: boolean, soft: boolean, tgtMounted: boolean,
  atkWeight: string | undefined, tgtWeight: string | undefined): [number, number, number, number] {
  if (dotU < -0.4) return [1.5, 1.3, 3, 0];  // rear: the riders go straight through
  if (dotU < 0.2) return [1.25, 1.15, 2, 0]; // side
  if (tgtMounted) {
    const a = atkWeight === 'heavy', t = tgtWeight === 'heavy';
    return a === t ? [1, 1, 1, 0] : a ? [1.25, 1.3, 1.5, 0] : [0.6, 0.6, 1, 0];
  }
  if (form === 'phalanx') return [0, 0, 1, 3];                 // a wall of spear points
  if (form === 'wall' || form === 'testudo') return [0.5, 0.4, 1, 2];
  if (guard) return [0.7, 0.6, 1, 2];                          // braced to receive the charge
  if (soft) return [1, 1.15, 2, 0];                            // light troops: ridden over
  return [1, 1, 1, 0];                                         // formed foot, not braced
}

/** Flank pressure from one rider's charge strike into the side or rear of foot: heavy horse shocks twice as much as light (#278, rule R11). */
export function chargeShock(weight: string | undefined): number { return weight === 'heavy' ? 4 : 2; }

/**
 * The phalanx (#276, rule R10): a block of spearmen with overlapping shields. Strikes that come at its front, from
 * ahead of the unit and of the man they are aimed at, meet PHX_FRONT points more defence, and a charge into its front, on foot or on
 * horseback, gives no bonus and pushes nobody back. It walks at PHX_SPEED and turns at PHX_TURN of the usual pace and
 * never runs or charges. Attacks on its side and rear cost PHX_FLANK times the usual flank pressure. It gives no ground until it wavers, and its men do not leave the ranks to chase or to fold round an enemy.
 */
export const PHX_FRONT = 4, PHX_SPEED = 0.7, PHX_TURN = 0.4, PHX_FLANK = 2;
/**
 * The computer raises a phalanx once enemy melee troops are within FORM_NEAR metres (their nearest man, from the middle of the unit), and
 * lowers it to march when none is within FORM_FAR and it is not in a fight. The gap between the two keeps it from flickering (#277).
 * A shield wall goes up for horse that rides at the front of the unit from as near as that, and for foot that lives from its charge and runs
 * at it from within WALL_FOOT metres. It comes down by the same rule, after a charge on foot in WALL_SHOCK seconds. Kept longer it
 * moves Almadena up against all three others (docs/sim-spec.md).
 */
export const FORM_NEAR = 45, FORM_FAR = 60, WALL_FOOT = 25, WALL_SHOCK = 8;
/** Should the computer's unit be in formation now? `up`: it is already, `near`: metres to the nearest enemy that matters. */
export function keepsFormation(up: boolean, near: number, engaged: boolean): boolean { return near < FORM_NEAR || (up && (engaged || near < FORM_FAR)); }
/**
 * The computer stops shooting and attacks when its strength falls under LOSING of the enemy's. An army that began with less than SMALL of
 * his strength measures from there: at half his strength it goes at 0.44 (#266).
 */
export const LOSING = 0.8, SMALL = 0.9;
/** Does a strike from this direction meet the points of a phalanx? `dotU`: the striker seen from the unit's facing, `dotS`: seen from the man's own. */
export function phalanxFront(form: string, dotU: number, dotS: number): boolean { return form === 'phalanx' && dotU >= 0.2 && dotS > 0.2; }

/**
 * The charge surge (issue #87). When a line cavalry rider lands his charge strike on foot, he keeps
 * driving into the target for a short distance instead of stopping at its front rank, knocking
 * down the men in his path. Arguments as for mountedChargeFactor. Returns [surge depth in metres,
 * chance to knock down each man in the path]. Deepest from the rear, less from the side, short into
 * a formed front, little into a braced one and none into a phalanx front or into other riders.
 * Heavy cavalry drives SURGE_HEAVY times as deep.
 */
export const SURGE_HEAVY = 1.25;
export function chargeSurge(dotU: number, form: string, guard: boolean, soft: boolean, tgtMounted: boolean): [number, number] {
  if (tgtMounted) return [0, 0];
  if (dotU < -0.4) return [6, 0.9];                       // rear: straight through the ranks
  if (dotU < 0.2) return [5, 0.8];                        // side
  if (form === 'phalanx') return [0, 0];
  if (form === 'wall' || form === 'testudo') return [0.8, 0.15];
  if (guard) return [1.2, 0.25];
  if (soft) return [5, 0.9];                              // light troops are ridden over
  return [1.5, 0.4];                                      // formed foot, not braced
}
/**
 * Metres of surge spent when a man in the rider's path is knocked down, and when he keeps his feet
 * and stops the horse. A rider in a surge drives at 2 m/s plus half his run speed, scaled down as
 * the surge runs out.
 */
export const SURGE_KNOCK_COST = 0.5, SURGE_BLOCK_COST = 1.5;
/** Seconds a knocked-down man stays on the ground: SURGE_DOWN plus up to SURGE_DOWN_RND more. */
export const SURGE_DOWN = 1.2, SURGE_DOWN_RND = 1.3;
/**
 * Riders fold round a flank (#87): a line cavalry rider with no enemy in reach rides at an enemy
 * foot soldier within RIDER_FOLD_R metres whose unit shows him its side or rear, up to
 * RIDER_FOLD_LEASH metres from his slot.
 */
export const RIDER_FOLD_R = 12, RIDER_FOLD_LEASH = 10;
/**
 * Riding clear never backs into the edge of the field (#94): the cavalry AI's ride-clear and
 * pull-out points stay at least CAV_EDGE metres inside the field edge, swinging the ride towards
 * the middle by 45 degree steps (CAV_SWING, in units of 45 degrees, tried in order) until they do.
 */
export const CAV_EDGE = 50;
/** Riders of the computer who wait stay this far out of range of enemies who shoot over a wall, and leave at a run once one has them within BOW_NEAR of his range (metres, #397). */
export const BOW_CLEAR = 20, BOW_NEAR = 3;
const CAV_SWING = [1, -1, 2, -2, 3, -3];
const CAV_SWING_COS = [1, Math.SQRT1_2, 0, -Math.SQRT1_2], CAV_SWING_SIN = [0, Math.SQRT1_2, 1, Math.SQRT1_2];
/**
 * Line cavalry with no foot left beside it, chased by foot (#94), charges the chaser only once it is
 * fresh: the morale its flank pressure and recent losses cost (as `morale` counts them) is under
 * CAV_FRESH. Until then it rides clear whenever the chaser is within CAV_SHAKEN_GAP metres.
 */
export const CAV_FRESH = 1, CAV_SHAKEN_GAP = 70;

// ---------- the general, and who carries the banner after him (issue #43) ----------

/**
 * The general's command: friendly units within CAP_INSPIRE_R metres of him get +CAP_INSPIRE morale;
 * his rally turns routing units within CAP_RALLY_R metres, gives them CAP_RALLY_BONUS morale
 * (fading over about 20 s), and can be called again after CAP_RALLY_CD seconds.
 */
export const CAP_INSPIRE = 2, CAP_INSPIRE_R = 70, CAP_RALLY_R = 90, CAP_RALLY_BONUS = 6, CAP_RALLY_CD = 50;
/**
 * An officer who has taken up the fallen general's banner (#43) commands the same way, but less:
 * a smaller aura over a shorter range, a rally that reaches less far, lifts less (the same bonus a
 * unit gets when it rallies on its own) and comes round less often. He is tougher than a plain
 * rider of the guard but not as hard to kill as the general (4 hit points).
 */
export const OFFICER_INSPIRE = 1, OFFICER_INSPIRE_R = 45, OFFICER_RALLY_R = 60, OFFICER_RALLY_BONUS = 4, OFFICER_RALLY_CD = 80;
export const OFFICER_HP = 2;
/**
 * Seconds the banner lies on the ground after its bearer falls, before the nearest surviving rider
 * of the guard takes it up. If the guard is gone by then, nobody takes over.
 */
export const BANNER_PICKUP = 3;
/**
 * Officer names when an army list brings none, per side, in the order they take the banner: the River
 * Republic and the Highland Clans are Aquilar's and Morivik's armies. A campaign army brings its own
 * (`ArmySpec.officers`). Once a list runs out, BANNER_FALLBACK is used.
 */
const SIDE_OFFICERS: readonly [readonly string[], readonly string[]] = [OFFICERS.valley, OFFICERS.cascadia];
export const BANNER_FALLBACK = 'The standard-bearer';

// ---------- morale: hold, then collapse (issue #4) ----------

/** Morale below this is Wavering. A unit that falls below it starts to collapse. */
export const WAVER = 2.5;
/**
 * Casualty penalty scale and cap (issues #4, #123). See casualtyPenalty. With CAS_K = 30 a lone heavy
 * infantry unit in an even melee with another starts to waver at about 55% losses and breaks at
 * about 64%, a little over three minutes in. It was 47 (wavering and breaking at about 48%) before #123.
 */
export const CAS_K = 30, CAS_CAP = 14;
/**
 * The pace of melee (#123): every melee strike's chance to kill is multiplied by MELEE_PACE, except
 * riders' charge strikes, riders' strikes into the side or rear of a unit, riders fighting riders,
 * and the braced front's strike back at the rider it meets. So a line fight lasts minutes, not one,
 * while the cavalry and general's charge into a flank or rear keeps the force #18 and #87 gave it,
 * and a cavalry fight is as quick as before. Trampling (knockDown) does not use it either.
 */
export const MELEE_PACE = 0.45;
/**
 * The multiplier on one melee strike's chance to kill (#123). `mounted` and `tgtMounted`: striker and
 * target ride; `charging`: it is the striker's charge strike; `dotU`: the striker seen from the
 * target unit's facing (below 0.2 is its side or rear); `counter`: the braced front's strike back
 * (anything but 1).
 */
export function meleePace(mounted: boolean, tgtMounted: boolean, charging: boolean, dotU: number, counter: number): number {
  if (counter !== 1) return 1;
  if (mounted && (charging || tgtMounted || dotU < 0.2)) return 1;
  return MELEE_PACE;
}
/**
 * The shock of a charge on foot (#326). A man's one charge strike at a foot soldier kills with this multiple of the chance
 * of a blow at full pace, and never with less than MELEE_PACE. `chg`: his charge, after his formation and the slope.
 * Only what it has above SHOCK_FROM counts, SHOCK_K for each point and SHOCK_MAX at most, so a unit with a charge of 5
 * walks into contact as before and one that lives from its charge (8 and more) opens the fight with it.
 * Armor takes it away evenly, all of it at SHOCK_ARMOR. Men on guard meet it with SHOCK_GUARD of it and a shield wall or
 * testudo with SHOCK_WALL, both from the front only (`dotU` as in meleePace). The points of a phalanx stop it altogether (strike).
 * It is spent with that strike, so the unit hits hard once and then fights like any other.
 */
export const SHOCK_FROM = 6, SHOCK_K = 1.5, SHOCK_MAX = 6, SHOCK_ARMOR = 10, SHOCK_GUARD = 0.7, SHOCK_WALL = 0.5;
export function footShock(chg: number, armor: number, dotU: number, form: string, guard: boolean): number {
  const push = Math.min(SHOCK_MAX, SHOCK_K * Math.max(0, chg - SHOCK_FROM)) * Math.max(0, 1 - armor / SHOCK_ARMOR);
  return push * (dotU < 0.2 ? 1 : form === 'wall' || form === 'testudo' ? SHOCK_WALL : guard ? SHOCK_GUARD : 1);
}
/**
 * Most morale a foot unit loses to flank and rear attacks, at 0.2 per point of flank pressure (#123;
 * riders keep the old cap of 4). It was 4 for everyone. Only pressure above 20 reaches the new part
 * of the range: a charge into the side or rear (25 to 80), not a line whose end files are lapped
 * (about 5 to 15). With casualties costing less and the old cap, a unit charged in the side while
 * locked in melee sat just above the Wavering line for minutes with the riders in its flank.
 */
export const FLANK_CAP = 8;
/**
 * Steady friends within this distance (centre to centre, metres) add +1 morale each, up to +2.
 * 60 m takes in the next unit along a line; before #4 it was 40 m, closer than units in the
 * default armies ever stand (52 m), so a line never counted its neighbours.
 */
export const STEADY_R = 60;
/**
 * Morale lost by missile troops (archers, skirmishers) while melee troops (foot or riders) have
 * them caught hand to hand (issue #4). They are not equipped or drilled for it; in RTW they broke
 * fast once caught. Two missile units scuffling with each other do not count.
 */
export const MIS_MELEE = 2;

/**
 * Morale lost to casualties, from the share of the unit lost (0 to 1). It grows with the square of
 * the losses: the first men down barely matter, then each further loss bites harder, so a good
 * unit stays Steady for most of a fight and then crosses the Wavering line quickly. Capped so a
 * rallied remnant can stand for a while.
 */
export function casualtyPenalty(lost: number): number {
  return Math.min(CAS_CAP, CAS_K * lost * lost);
}

/**
 * Shake gained per morale check while below the Wavering line (#123): SHAKE_BASE plus up to SHAKE_RND
 * more (a seeded roll), times (1 + SHAKE_ROUT x friendly units routing within 60 m, counted up to 2).
 * Alone that takes a unit from the line to 0 in about 12 s; beside a rout, in 2 to 3 s.
 */
export const SHAKE_BASE = 0.06, SHAKE_RND = 0.08, SHAKE_ROUT = 4;
/**
 * One morale check (every 0.5 s) of the collapse (issues #4, #123). `shake` is morale already lost to
 * the collapse. While the unit's situation `sit` is below WAVER the shake grows each check, much faster
 * for every friendly unit routing nearby (`routNear`, counted up to 2). Once its situation is well clear
 * of the line (a captain rides up, the enemy breaks) the shake fades. `r` is a roll in [0, 1) from the
 * seeded rng.
 */
export function collapseStep(sit: number, shake: number, routNear: number, r: number): number {
  if (sit < WAVER) return shake + (SHAKE_BASE + SHAKE_RND * r) * (1 + SHAKE_ROUT * Math.min(2, routNear));
  if (sit >= WAVER + 1.5) return Math.max(0, shake - 0.5);
  return shake;
}

/**
 * Chain rout (issue #4). When a unit routs, every friendly unit within ROUT_JOLT_R metres whose
 * morale is already below SHAKEN takes ROUT_JOLT of shake at once: a Steady neighbour shrugs the
 * rout off, a shaken one is pushed into the collapse (or further into it).
 */
export const ROUT_JOLT_R = 60, SHAKEN = 5, ROUT_JOLT = 1.5;

/**
 * The wavering stage (#123). A unit whose morale drops below WAVER starts to waver and stays Wavering
 * until its morale climbs back to WAVER + WAVER_OUT. The stage is a countdown of WAVER_MIN plus up to
 * WAVER_RND more seconds (rolled once when it starts): a unit still Wavering when it runs out breaks.
 * Until then it does not rout at 0, so the player sees it coming and has time to act. Two things cut
 * it short: a friend routing within 60 m (the chain rout) breaks it at 0, and morale at or below
 * -WAVER_FLOOR (heavy losses on top of a flank or rear charge, the general's death) breaks it at once.
 */
export const WAVER_MIN = 12, WAVER_RND = 8, WAVER_OUT = 1, WAVER_FLOOR = 6;
/**
 * Charged in the flank or rear, the stage runs out faster (#123): each check it advances by 0.5 s times
 * (1 + (flank pressure - WAVER_FLANK_FREE) / WAVER_FLANK_K), counting only pressure above
 * WAVER_FLANK_FREE. A line whose end files are lapped by a wider enemy line carries flank pressure of
 * about 5 to 15; a cavalry charge into the side of a locked unit about 25 to 35, into its rear 40 to 80.
 * So an overlapped line and a unit charged in the side keep about their full stage (10 to 19 s in the
 * charge-surge cases), and one charged in the rear wavers 2 to 6 s, mostly cut short by WAVER_FLOOR.
 * Starting the speed-up at 20 cut the stage before the first rout of a full battle from 7.5 to 4.3 s.
 */
export const WAVER_FLANK_FREE = 30, WAVER_FLANK_K = 15;
/** How many seconds of its wavering stage a unit with flank pressure `flank` uses up in `dt` seconds. */
export function waverPace(flank: number, dt: number): number {
  return dt * (1 + Math.max(0, flank - WAVER_FLANK_FREE) / WAVER_FLANK_K);
}
/**
 * Does a unit with morale `m` rout now? `routNear` counts friendly units routing within 60 m,
 * `waverRun` is how far its wavering stage has run (seconds, sped up by flank attacks; 0 when it is
 * not wavering) and `waverMin` the length of its stage.
 */
export function breaksNow(m: number, routNear: number, waverRun: number, waverMin: number): boolean {
  return m <= -WAVER_FLOOR || (m <= 0 && routNear > 0) || (waverRun > 0 && waverRun > waverMin);
}

/** Fastest a losing line gives ground, m/s. Slower than the 0.6 m/s a line closes, so the winner keeps up. */
export const GIVE_MAX = 0.4;
/**
 * How fast (m/s) a foot unit in a frontal melee gives ground (issue #4). Pressure counts recent
 * losses against the foe's (both decay over about 7 s), the morale gap, and +0.3 if this unit is
 * Wavering. Small pressure is ignored, so an even fight surges a little but mostly stands; a unit
 * that is clearly losing steps back at up to GIVE_MAX, facing the enemy.
 */
export function giveGroundSpeed(myRecent: number, foeRecent: number, myMorale: number, foeMorale: number, wavering: boolean): number {
  const p = (myRecent - foeRecent) / (myRecent + foeRecent + 3)
    + Math.max(-0.6, Math.min(0.6, (foeMorale - myMorale) / 8))
    + (wavering ? 0.3 : 0);
  return GIVE_MAX * Math.max(0, Math.min(1, (p - 0.1) / 0.4));
}

// ---------- units that come below full strength (issue #254) ----------

/**
 * Men a unit brings to this battle, from `men` on its place in the army list (#254). Missing (or not a
 * number) means the type's full strength. Anything else is made to fit instead of stopping the battle:
 * part of a man is dropped, less than 1 becomes 1, more than full strength becomes full strength.
 */
export function menBrought(T, men): number {
  if (typeof men !== 'number' || Number.isNaN(men)) return T.men;
  return Math.max(1, Math.min(T.men, Math.floor(men)));
}
/** Narrowest front a player can order (setWidth), and the narrowest a worn unit starts with if it has the men. */
export const MIN_FILES = 4;
/**
 * Men in the front rank of a unit that starts with `men` of its type's full strength (#254). It keeps the
 * type's shape on a smaller scale: files shrink with the square root of the share, so 40 of 80 Heavy
 * Infantry stand 14 wide and 3 deep where 80 stand 20 wide and 4 deep. From 5 men up a unit has at least
 * two ranks, and it is never narrower than MIN_FILES men, or all its men if it has fewer.
 */
export function startFiles(T, men: number): number {
  if (men >= T.men) return T.files;
  const f = Math.min(Math.round(T.files * Math.sqrt(men / T.men)), Math.ceil(men / 2));
  return Math.max(Math.min(MIN_FILES, men), f);
}

/**
 * Riders (of a full guard's 16) below which the general's guard no longer charges, and at least which it
 * needs to ride down a missile unit or a last enemy (CAP_FIGHT) or to go looking for a soft target (CAP_HUNT).
 */
export const CAP_MIN = 7, CAP_FIGHT = 8, CAP_HUNT = 10;
/**
 * The guard's strength as its AI counts it (#254): [riders, share]. `share` is what is left of the men it
 * brought, on the scale of a full guard: below CAP_MIN it has been mauled. `riders` is what the charge
 * thresholds read. With an army left to command that is the men really there, so a guard that comes
 * with a few riders does not throw the general away. A general with no army left has nothing to wait for:
 * he fights until he has lost the share of his men that beats a full guard, or two worn generals would
 * stand and watch each other for ever. A guard that starts full gets [n, n]: the rule before #254.
 */
export function guardStrength(n: number, start: number, full: number, alone: boolean): [number, number] {
  const share = n * full / start;
  return [alone ? share : n, share];
}

// ---------- a last stand (issue #301) ----------

/** Share of the men an army brought that must be dead before a unit of a standing army may break. */
export const STAND_SHARE = 0.5;
/**
 * When a stand ends, every unit whose morale would sit under the Wavering line gets just enough nerve to
 * stand above it, plus up to NERVE_RND points (a seeded roll). The nerve fades with a time constant of
 * NERVE_FADE seconds, so the units go one after another over some seconds, not all in the same tick.
 */
export const NERVE_RND = 3, NERVE_FADE = 10;
/** A standing army's melee troops go for an enemy who fights within STAND_HELP metres of their own place, and come back once he is further than STAND_LEASH from it. */
export const STAND_HELP = 35, STAND_LEASH = 55;
/** Riders of a standing army strike at enemies within this distance of their place (metres). */
export const STAND_RIDE = 140;
/** The computer's standing army goes over to the attack once nothing has happened for this many seconds and the enemy is the computer's too, or once the enemy is down to STAND_SALLY of its strength. */
export const STAND_QUIET = 90, STAND_SALLY = 0.25;
/** In a battle with a stand or walls: men who face each other this many seconds without one of them in reach are not in a fight, and their unit gets a new order. */
export const STALE = 8;
/** In a battle with a stand or walls: after this many seconds a general with no foot or horse left stops keeping out of the fight, and a standing army that is by then the stronger of two led by the computer comes out. After twice as long it comes out in any case. */
export const LAST_LEG = 600;
/** How far inside the gate line the front rank stands that holds the gate, metres. */
export const GATE_FRONT = 2.5;
/** A gate at least this wide (metres) is held by two or three units of foot in a half circle round its inner end; one unit alone, or a narrower gate: the strongest unit fills it. */
export const GATE_POCKET = 20;
/** A unit fighting this close to a gate, or on its way through, keeps its friends waiting outside (metres). */
export const GATE_BUSY = 22;
/** Once the unit in the gateway is down to this share of its men, or wavers, the next one presses in behind it. */
export const GATE_WORN = 0.6;
/** A gate with enemy melee troops this near to its middle (metres) is stormed: melee units sent through it do not wait for each other (#315). */
export const GATE_STORM = 45;
/** A unit that stormed a gate and is sent further in fights on against the enemy in its way, instead of turning away from him with every new order. This ends when it has been out of the fight for so long (seconds). */
export const STORM_PRESS = 15;
/** Men who charge into a gate behind their friends keep the charge this long, until they have pushed through to the enemy (seconds). */
export const STORM_CHARGE = 6;
/** Men who storm a gate at the same time, for each metre of its width. Units over that stand close behind and surge in as soon as there is room (#315). */
export const GATE_CROWD = 12;
/** Units that fight at least this far inside no longer count for that: there is room behind them for the next ones (metres). */
export const GATE_DEEP = 18;
/** A unit that storms a gate presses on until this share of its front rank is in contact. */
export const THIN = 0.25;
/** A unit makes itself as wide as the gate it goes through, but keeps at least this many ranks. */
export const GATE_RANKS = 3;
/** Units that wait to storm a gate stand this far behind each other (metres), so that the next one is in as soon as there is room. */
export const STORM_ROW = 10;
/** An enemy up to this far on u's side of a gate's line still stands in the gate; and one this much nearer to the gate than u, and right in front of it, bars its way (metres). */
export const GATE_MOUTH = 5;
/** A unit that is told to leave a fight does not strike or stop for this long (seconds). On the way out through a gate it lasts until this long after it is through. */
export const BREAK_OFF = 4;
/** Units that wait for a gate stand three abreast in front of it: this far apart from side to side, and from row to row (metres). */
export const QUEUE_SIDE = 32;
export const QUEUE_ROW = 20;
/** How far behind the gate the next one stands while a friend fights in it, and the first units left and right of the way (metres). */
export const QUEUE_BACK = 10;
/** Between the last rank of a unit on its way through and the first rank of the next (metres). */
export const QUEUE_GAP = 4;
/** The unit whose turn it is and that has not got into a free gate after this long lets the next one try (seconds). */
export const QUEUE_PATIENCE = 40;
/** A group sent to a point close behind a gate keeps the ground this near to the gate free, for those still to come (metres). */
export const GATE_EXIT = 24;
/**
 * The next wave at a gate (#319). A unit is tired once it has lost this share of its men, or is shaken (morale under SHAKEN)
 * or Wavering. It is called out only for one that has at least WAVE_FRESHER more of its men left, as a share.
 */
export const WAVE_TIRED = 0.2, WAVE_FRESHER = 0.1;
/**
 * Foot within this walk of the gate can be sent in whatever order it has (metres). Further off only foot that stands idle: no order under
 * way, not on Guard and not told to halt. A unit that is called out fights on until its relief is within WAVE_CLOSE of the gate, or waits
 * there for room. Then it goes to a place WAVE_BACK or more in front of the gate.
 */
export const WAVE_NEAR = 130, WAVE_CLOSE = 40, WAVE_BACK = 60;
/** A relief that has stood for this many checks (three a second) waits at the gate for room. */
export const WAVE_STILL = 6;
/** Until the enemy comes for the gate, the men who will hold it wait this much further in (metres), where archers have to walk up to the wall to reach them. */
export const GATE_WAIT = 60;
/** Enemy foot or riders this near (walking distance, metres): a standing unit closes its ranks and the gate is manned. */
export const STAND_READY = 55;

// ---------- real ground: slope and high ground (issue #229) ----------
// These rules apply only when the battle has real ground (`BattleConfig.ground`). Every number is a guess for Eric to judge.

/**
 * Slope changes speed. `grade` is the rise per metre in the direction one walks: 0.176 is 10 degrees. Uphill a unit walks at
 * 1 / (1 + SLOPE_UP x grade) of its speed, downhill a little faster, at most SLOPE_FAST times.
 */
export const SLOPE_UP = 3.5, SLOPE_DOWN = 0.6, SLOPE_FAST = 1.12;
export function slopePace(grade: number): number {
  return grade > 0 ? 1 / (1 + SLOPE_UP * grade) : Math.min(SLOPE_FAST, 1 - SLOPE_DOWN * grade);
}
/** Speed of a single man who scrambles over ground too steep for a formation, as a share of his usual speed. Men in flight do, and men who got lost. */
export const SCRAMBLE = 0.4;
/** A man this far from his place in the ranks (metres) climbs over steep ground to get back to it. Nearer than that he stays off it. */
export const LOST = 15;
/** Narrowest front a unit takes by itself where steep ground leaves it no more room. */
export const PASS_FILES = 5;
/** How much further a unit walks to avoid a climb on its way round steep ground: a metre at grade 1 counts as 1 + WAY_CLIMB metres. */
export const WAY_CLIMB = 4;
/**
 * High ground counts by unit: the average height of the men of one unit against the other's, for each metre between their middles
 * (at least HIGH_NEAR). The upper unit gets HIGH_MELEE attack points per unit of that grade, at most HIGH_MELEE_MAX, and the lower one loses as many.
 */
export const HIGH_MELEE = 10, HIGH_MELEE_MAX = 2.5, HIGH_NEAR = 5;
export function highMelee(grade: number): number { return Math.max(-HIGH_MELEE_MAX, Math.min(HIGH_MELEE_MAX, grade * HIGH_MELEE)); }
/** A charge downhill hits harder and one uphill weaker: the charge bonus and the depth of a charge surge are multiplied by 1 + HIGH_CHARGE x grade, between the two ends of HIGH_CHARGE_CAP. */
export const HIGH_CHARGE = 2.5, HIGH_CHARGE_CAP = [0.5, 1.5] as const;
export function highCharge(grade: number): number { return Math.max(HIGH_CHARGE_CAP[0], Math.min(HIGH_CHARGE_CAP[1], 1 + HIGH_CHARGE * grade)); }
/** Missiles reach HIGH_RANGE metres further for each metre the shooters stand higher, and as much less far uphill, at most HIGH_RANGE_CAP of their range. */
export const HIGH_RANGE = 1, HIGH_RANGE_CAP = 0.2;
/**
 * A missile is looked at once, where it comes down to the height of a man. One that is shot down a slope starts below that height, so it was looked at
 * beside the shooter and could hit nobody after that. From this many metres above the target it is looked at only once it has been clear of the ground, or is there.
 */
export const HIGH_SHOT = 3;
export function highRange(range: number, dh: number): number { return range + Math.max(-HIGH_RANGE_CAP, Math.min(HIGH_RANGE_CAP, dh * HIGH_RANGE / range)) * range; }
/** The computer: a climb of this grade in front of its line (0.05 is 3 degrees) is high ground worth holding. It then lets the enemy come, for at most HOLD_WAIT seconds longer than on level ground. */
export const HOLD_GRADE = 0.05, HOLD_WAIT = 100;
/** On high ground the computer's whole line charges down together once an enemy is this near to one of its units (metres). On level ground it goes at 75 m. */
export const HOLD_NEAR = 25;
/**
 * An army whose foot has on average a charge of HOLD_CHARGERS or more (warbands 10, legions 5) lives from its charge and uses a hill its own way (#319).
 * It goes as soon as an enemy who fights hand to hand is within HOLD_RUN metres of its foot: he is on the slope then, and there is room to run.
 */
export const HOLD_CHARGERS = 8, HOLD_RUN = 45;
/**
 * While such a line waits on high ground its riders do not wait: they ride at missile troops nobody guards up to HOLD_SORTIE metres away, so that
 * he cannot shoot the line down at his ease, and his foot comes on piecemeal. Its archers stand HOLD_ARCHERS metres behind the line.
 */
export const HOLD_SORTIE = 260, HOLD_ARCHERS = 16;
/** The computer: an enemy uphill counts as this much further away per unit of grade when it picks whom to attack. */
export const UPHILL_AWAY = 4;
/** The computer marches round to an easier side when the last ROUND_DIST metres to the enemy climb more than ROUND_GRADE. It walks ROUND_WALK metres further for each unit of grade it saves, and gives up marching after ROUND_TIME seconds. */
export const ROUND_GRADE = 0.06, ROUND_DIST = 80, ROUND_WALK = 1200, ROUND_TIME = 100;
/** The computer's standing army holds a pass if the way the enemy must come narrows to this width or less (metres) within PASS_NEAR metres of its place. */
export const PASS_WIDE = 90, PASS_NEAR = 90;
/**
 * A pass (#319). A unit is `pent` when steep ground lies within PASS_COVER metres of both its flanks and no enemy unit is behind it.
 * Nobody can get at its flanks then, and nobody can bring more men against it than stand in front of it: at Thermopylae
 * numbers did not count until there was a way round. So its flanks are judged unit against unit, and neither the
 * odds nor being the last unit on the field touch its morale. This holds for both sides.
 */
export const PASS_COVER = 6;
/** Room beside steep ground is known to half a lattice step on each side. A unit that fills a pass may stand this much wider than the room that was measured (metres). */
const FILL_EDGE = 3.5;
/**
 * Men packed into a gap too narrow for them cannot swing, step back or get out of the way of their friends, as the Persians found in
 * the pass and the Romans at Cannae. A unit loses up to CROWD_ATK points of attack when the units of its side within CROWD_NEAR metres
 * in depth are together three times as wide as the gap, nothing when they fit side by side. It counts only between steep slopes less
 * than PASS_WIDE metres apart, because in the open the crowd spreads out.
 */
export const CROWD_ATK = 5, CROWD_NEAR = 8;
/** Nor can they step aside or lift a shield: at worst a crowded unit also has CROWD_DEF points less defense. Without it, battles in a pass took up to 18 minutes (#229). A guess. */
export const CROWD_DEF = 3;
/** The computer's standing army: once the unit that fills the pass is down to this share of its men, the next one steps up beside it. */
export const PASS_WORN = 0.35;
/**
 * The computer in front of a held pass: once the units that go at it are together BYWAY_FRONT times as wide as the gap, the others
 * look every BYWAY_LOOK seconds for another way of at most BYWAY_FAR metres to a place BYWAY_BACK metres behind him.
 */
export const BYWAY_FRONT = 1.6, BYWAY_LOOK = 10, BYWAY_FAR = 600, BYWAY_BACK = 50;
// ---------- water (issue #229, rule 3) ----------
// "Deep water blocks. Fords slow men and break up their formation, so a crossing under attack is dangerous" (Eric). Every number is a guess for him to judge.
/** Men, horses and whole units wade at FORD_PACE of their speed. Men in flight, and men who got lost, swim deep water at SWIM of it. */
export const FORD_PACE = 0.5, SWIM = 0.35;
/**
 * A unit with all its men in a ford has FORD_DEF points less defense in a melee, and for part of them that part of it. A man who stands in the water gets no charge bonus.
 * So a line that holds the bank does well, and it does not follow an enemy into the water by itself (holdLine).
 */
export const FORD_DEF = 4;
/**
 * The ranks loosen in a ford: a unit's cohesion falls by FORD_LOOSE a second, for the share of its men who stand in the water, down to FORD_COH, and
 * comes back on dry land. A phalanx, shield wall or testudo falls apart once FORD_BREAK of its men wade, and cannot be formed there.
 */
export const FORD_LOOSE = 0.12, FORD_COH = 0.2, FORD_BREAK = 0.3;
/**
 * The computer counts a metre of a ford as FORD_RISK metres more when enemies who fight hand to hand stand within FORD_WATCH metres of it, so it takes another
 * one if it is not too far. It looks at the fords every FORD_LOOK seconds, FORD_LOOKS times. After that it crosses where it is shortest: two armies must not follow each other along a river for ever.
 */
export const FORD_RISK = 15, FORD_WATCH = 45, FORD_LOOK = 40, FORD_LOOKS = 3;
/**
 * The computer holds the bank if the enemy's way crosses a ford within BANK_NEAR metres of its place: its foot stands BANK_BACK metres behind the water, in rows
 * BANK_WIDE metres wide. An army that makes no stand goes over to the attack when nobody has fought for BANK_QUIET seconds and the usual wait on good ground is over.
 */
export const BANK_NEAR = 130, BANK_BACK = 3, BANK_WIDE = 70, BANK_QUIET = 45;
/** The computer's unit that touches an enemy with less than THIN of its front for this many seconds, where there is water, turns on him. One that holds the bank wheels at most BANK_TURN radians to face him. */
export const THIN_TIME = 5, BANK_TURN = 0.8;
/** The computer's missile troops do not wade ahead of its foot: they stay on this bank until this many seconds after the attack has begun. */
export const FORD_SHOTS = 60;
/** Where units wait to storm a gate: [files aside, rows back], the nearest to it first (#315). */
const STORM_PLACES = [0, -1, 1, -2, 2].flatMap(c => [0, 1, 2, 3, 4, 5, 6, 7].map(row => [c, row])).sort((a, b) => hypot(a[0] * QUEUE_SIDE, a[1] * STORM_ROW) - hypot(b[0] * QUEUE_SIDE, b[1] * STORM_ROW) || a[0] - b[0]);

export const SIM = (() => {
  const DT = 1 / 30, G = 9.81, CELL = 3;
  let HALF = 320; // half the width of the field, metres: BattleConfig.half, or this

  function H(x, z) {
    if (S && S.land) return heightAt(S.land, x, z);
    return 5.5 * sin(x * 0.011 + 0.6) * cos(z * 0.009)
      + 2.6 * sin(x * 0.027 + 1.7) * sin(z * 0.023 + 0.4)
      + 1.2 * cos(x * 0.05 + z * 0.04)
      + 7 * exp(-(sq(x - 110) + sq(z - 40)) / 4000)
      + 5 * exp(-(sq(x + 140) + sq(z + 20)) / 5000);
  }

  // Unit stats and army lists live in src/data/units.ts (owned by the Unit Designer).

  let S = null;
  let rng = new Rng(1);
  const rnd = () => rng.next();
  function gauss() { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * log(u)) * cos(2 * PI * rnd()); }
  function angDiff(a, b) { let d = b - a; while (d > PI) d -= 2 * PI; while (d < -PI) d += 2 * PI; return d; }
  function turn(a, t, m) { const d = angDiff(a, t); return a + Math.max(-m, Math.min(m, d)); }
  const clampXY = v => Math.max(-HALF + 30, Math.min(HALF - 30, v));
  const reachTo = (s, e) => meleeReach(s.u.T.reach, e.rad);

  // ---------- spatial grid ----------
  const gkey = (ix, iz) => (ix + 2000) * 8192 + (iz + 2000);
  function buildGrid() {
    S.grid.clear();
    for (const s of S.soldiers) {
      if (!s.alive) continue;
      const k = gkey(Math.floor(s.x / CELL), Math.floor(s.z / CELL));
      let a = S.grid.get(k); if (!a) { a = []; S.grid.set(k, a); } a.push(s);
    }
  }
  function query(x, z, r, fn) {
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const a = S.grid.get(gkey(ix, iz)); if (a) for (let i = 0; i < a.length; i++) fn(a[i]);
    }
  }
  function nearestEnemy(s, r, wantRout) { // wantRout: false = only fighting enemies, true = only routing enemies
    let best = null, bd = r * r;
    query(s.x, s.z, r, o => {
      if (o.side === s.side || !o.alive || (o.state === 'rout') !== wantRout) return;
      const dx = o.x - s.x, dz = o.z - s.z, d = dx * dx + dz * dz;
      if (d < bd && !(S.nav && blocked(S.nav, s.x, s.z, o.x, o.z))) { bd = d; best = o; }
    });
    return best;
  }
  function enemyInReach(s, slack) {
    // the fighting enemy nearest to the edge of this soldier's weapon reach, if within `slack` of it
    const R = s.u.T.reach, q = R + slack + 0.6; // 0.6 m covers a rider's larger body
    let best = null, bd = slack;
    query(s.x, s.z, q, o => {
      if (o.side === s.side || !o.alive || o.state === 'rout') return;
      const dx = o.x - s.x, dz = o.z - s.z, d2 = dx * dx + dz * dz;
      if (d2 > q * q) return;
      const gap = Math.sqrt(d2) - meleeReach(R, o.rad);
      if (gap <= bd && !(S.nav && blocked(S.nav, s.x, s.z, o.x, o.z))) { bd = gap; best = o; }
    });
    return best;
  }
  function nearestOf(u, x, z) {
    let best = null, bd = 1e12;
    for (const o of u.soldiers) { if (!o.alive) continue; const d = sq(o.x - x) + sq(o.z - z); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  function randomAlive(u) {
    for (let i = 0; i < 12; i++) { const o = u.soldiers[(rnd() * u.soldiers.length) | 0]; if (o.alive) return o; }
    return nearestOf(u, u.mx, u.mz);
  }

  // ---------- formations ----------
  const active = u => u.state !== 'destroyed' && u.state !== 'gone';
  const ready = u => u.state === 'ready';
  const udist = (a, b) => hypot(a.mx - b.mx, a.mz - b.mz);
  function unitAmmo(u) { let a = 0; for (const s of u.soldiers) if (s.alive) a += s.ammo; return a; }

  function formMods(u) {
    const f = { sp: 1, rk: 1, speed: 1, run: true, atk: 0, def: 0, mAll: 0, mFront: 0, chg: 1, mor: 0 };
    if (u.form === 'testudo') Object.assign(f, { sp: 0.78, rk: 0.8, speed: 0.45, run: false, atk: -4, def: 1, mAll: 6, mFront: 4, chg: 0, mor: 1 });
    else if (u.form === 'wall') Object.assign(f, { sp: 0.85, rk: 0.9, speed: 0.6, run: false, def: 3, chg: 0, mor: 1 });
    else if (u.form === 'phalanx') Object.assign(f, { sp: 0.9, rk: 0.9, speed: PHX_SPEED, run: false, chg: 0 });
    else if (u.loose) { f.sp = 1.75; f.rk = 1.35; f.def = -2; }
    return f;
  }
  function refreshForm(u, full) { if (u.wade > FORD_BREAK) u.form = 'normal'; u.F = formMods(u); if (!u.F.run) u.running = false; assignSlots(u, full); }

  function assignSlots(u, full) {
    const al = u.soldiers.filter(s => s.alive && s.state !== 'rout');
    const n = al.length; u.formN = n; u.dirty = false;
    if (!n) return;
    const F = Math.max(1, Math.min(u.files, n));
    if (full || F !== u.curFiles || al.some(s => s.file < 0 || s.file >= F)) {
      al.sort((a, b) => (a.rank - b.rank) || (a.file - b.file));
      // a short last rank stands behind the centre, not at one end (#70)
      const last = Math.floor((n - 1) / F), off = (F - (n - last * F)) >> 1;
      al.forEach((s, i) => { s.rank = Math.floor(i / F); s.file = i % F + (s.rank === last ? off : 0); });
    } else {
      const cols = Array.from({ length: F }, () => []);
      for (const s of al) cols[s.file].push(s);
      for (const c of cols) { c.sort((a, b) => a.rank - b.rank); c.forEach((s, i) => { s.rank = i; }); }
      for (let g = 0; g < n; g++) { // keep files even: rear man of the deepest file moves to the shallowest
        let mi = 0, ma = 0;
        // among equals, men leave the files at the ends first and fill the files nearest the centre (#70)
        const mid = (F - 1) / 2, c = i => u.T.mounted ? 0 : Math.abs(i - mid);
        for (let i = 0; i < F; i++) {
          const li = cols[i].length;
          if (li < cols[mi].length || (li === cols[mi].length && c(i) < c(mi))) mi = i;
          if (li > cols[ma].length || (li === cols[ma].length && c(i) > c(ma))) ma = i;
        }
        if (cols[ma].length - cols[mi].length <= 1) break;
        const s = cols[ma].pop(); s.file = mi; s.rank = cols[mi].length; cols[mi].push(s);
      }
    }
    u.curFiles = F;
    const d0 = u.depth;
    u.depth = 1; for (const s of al) u.depth = Math.max(u.depth, s.rank + 1);
    if (u.engaged && u.depth !== d0) {
      // in melee the front rank holds its ground as the rear thins: move the anchor so the front
      // stays where it is and the men behind step up to it (issue #3)
      const k = (d0 - u.depth) / 2 * u.T.rk * u.F.rk, ox = u.cx, oz = u.cz;
      u.cx += sin(u.a) * k; u.cz += cos(u.a) * k;
      if (S.nav) keepAnchor(u, ox, oz);
      if (S.land) footing(u, ox, oz);
    }
  }
  const slotPos = formationSlot;
  const unitWidth = u => Math.min(u.files, Math.max(1, u.n)) * u.T.sp * u.F.sp;
  const halfDepth = u => (u.depth - 1) / 2 * u.T.rk * u.F.rk;

  /** Puts a man on his place in the ranks, with the small error he has had since the start, so that a line never looks ruled. */
  function toSlot(u, s) { const p = slotPos(u, s); s.x = p[0] + s.offX; s.z = p[1] + s.offZ; }

  /** `host`: whose banner it follows, a place in S.hosts. Its side, or with several armies on that side (#369) its army. */
  function makeUnit(side, d, host = side) {
    const T = TYPES[d.t], a = side === 0 ? 0 : PI;
    // from here on a unit's size is what it brought (`start`), never its type's full strength (#254)
    const men = menBrought(T, d.men), files = startFiles(T, men);
    const u = { id: S.units.length, side, T, supply: d.supply ?? 1, kit: T.elite ? undefined : d.kit, K: outfit(T, d.kit), name: d.n, cx: d.x, cz: d.z, mx: d.x, mz: d.z, a, ta: a,
      order: { kind: 'hold' }, running: false, runToggle: false, fireAtWill: true, skirmish: T.cls === 'skirm' || rides(T),
      guard: false, loose: T.cls === 'skirm', form: 'normal', files, curFiles: files, depth: 1, group: 0,
      state: 'ready', mlabel: 'Steady', morale: T.mor, start: men, n: men, killed: 0, fled: 0, kills: 0,
      recent: 0, recentK: 0, fire: 0, flank: 0, rallyBonus: 0, capShock: 0, inspired: false, routT: 0, rallies: 0,
      engaged: false, noFightT: 0, fightN: 0, contactN: 0, pFightN: 0, pContactN: 0, fN: 0, fL: 0, fR: 0, pfN: 0, pfL: 0, pfR: 0, ptx: 0, ptz: 0, tgx: 0, tgz: 0, idleT: 0, lastContact: -99, charged: false,
      pursueT: 0, moving: false, soldiers: [], homeX: d.x, homeZ: d.z, formN: men, dirty: false, lag: 0, lagSum: 0, lagN: 0,
      skT: rnd() * 0.4, fireTarget: null, fireTarget0: null, lineSet: false, meleeT: 0, flankSide: 0, cavWait: 0,
      wallT: -99, coh: cohesionCap(discipline(T)), closeT: 0, shake: 0, volN: 1, volT: 0, volPost: null, give: 0, surgeA: 0, surged: false, waverT: 0, waverRun: 0, waverMin: 0,
      high: H(d.x, d.z), slim: 0, way: null, pent: false, crowd: 0, room: 0, wade: 0, thinT: 0, firm: false, kept: false, opened: false, by: null, byT: 0, // real ground (#229)
      weary: 0, rested: machine(T) ? 1 : 0, packT: -1, aimT: 0, aimed: null, masked: false, maskT: 0, mark: null, shotBy: null, shotT: -99, rideTo: null, rideT: 0, rideX: 0, rideZ: 0, paced: false, preyT: 0, chaseT: 0, restT: 0, // a long fight with men in iron (#359)
      told: 0, halted: false, placed: false, nerve: 0, post: null, gate: null, wide: 0, stale: 0, stormT: -99, pressT: -99 }; // the stand and the walls (#301)
    u.host = host; u.F = formMods(u);
    for (let i = 0; i < men; i++) {
      const s = { u, side, alive: true, fled: false, state: 'form', x: 0, z: 0, vx: 0, vz: 0, a, file: -1, rank: i,
        target: null, cd: rnd(), chk: rnd() * 0.3, chg: 0, chasing: false, wrap: false, mcd: rnd() * 2.5,
        ammo: T.mis ? T.mis.ammo * u.supply : 0, lunge: 0, phase: rnd() * 6.28, fleeX: 0, dieT: 0, dieDir: 1,
        hp: 1, isCap: false, officer: '', rad: T.rad, down: 0, surge: 0, surge0: 0, sdx: 0, sdz: 0, kd: 0, surgeId: 0, kdBy: 0, volN: 0, hopT: 0, hop: false, hx: 0, hz: 0,
        shotA: 0, shotT: -99, strayX: sin(i * 12.9898 + 1), strayZ: sin(i * 78.233 + 2) }; // which way he strays when the ranks loosen (#70)
      u.soldiers.push(s); S.soldiers.push(s);
    }
    if (T.cls === 'cap') { const c = u.soldiers[0]; c.isCap = true; c.hp = 4; u.capSoldier = c; S.captain[host] = u; }
    assignSlots(u, true);
    for (const s of u.soldiers) { s.offX = gauss() * 0.15; s.offZ = gauss() * 0.15; toSlot(u, s); }
    S.units.push(u);
    return u;
  }

  function init(opts = {}) {
    const seed = (opts.seed ?? 1) >>> 0;
    HALF = opts.half ?? 320;
    rng = new Rng(seed);
    S = { seed, tick: 0, orderLog: [], t: 0, started: false, units: [], soldiers: [], proj: [], newStuck: [], dead: [], events: [], grid: new Map(),
      over: false, winner: -1, lostT: 0, mT: 0, aT: 0, str: [1, 1], captain: [null, null], capDead: [false, false], rallyCd: [0, 0],
      bannerT: [0, 0], bannerX: [0, 0], bannerZ: [0, 0], officers: [0, 0],
      boltT: [0, 0], // when the first bolt hit each side (#359)
      ai: [{ engage: false, engageT: 0 }, { engage: false, engageT: 0 }], aiSides: [false, true], kMelee: 0.15, kMissile: 0.4, groupSeq: 0, surgeSeq: 0 };
    S.armies = opts.armies ?? ARMIES;
    S.matchup = !!opts.matchup;
    S.walls = opts.walls ?? [];
    S.nav = buildNav(S.walls, HALF);
    S.siege = siege.make(opts.siege); // a shut gate (#373), or undefined
    S.gateSeq = 0; S.waves = [];
    GENERALS.hosts(); // whose banners there are: one a side, or one for each army of a side with `commands` (#369)
    S.ground = opts.ground;
    S.land = readGround(opts.ground, HALF, S.armies.flatMap(A => A.units.map(d => [d.x, d.z])), S.nav);
    S.armies.forEach((A, side) => A.units.forEach((d, i) => makeUnit(side, d, GENERALS.hostOf(side, i))));
    if (S.nav) for (const u of S.units) keepClear(u);
    if (S.land) for (const u of S.units) stand(u);
    S.armies.forEach((A, side) => { if (A.led === 'captain' && !S.captain[side]) captainLeads(side); });
    S.hosts.forEach((h, k) => { if (h.spec && !S.captain[k]) captainLeads(k); });
    // an army that makes a stand, until half of the men it brought are dead (#301)
    S.stand = S.hosts.map(h => !!S.armies[h.side].stand);
    if (S.siege) siege.engines();
    // where each side may set up before the start (#124)
    const placed = S.units.map(u => ({ side: u.side, x: u.cx, z: u.cz, deep: halfDepth(u) + u.T.rad }));
    S.pens = readPens(S.nav, placed, HALF); S.zones = layZones(placed, S.pens, HALF);
    computeStrength();
    // the share of its full strength each side brought, exactly 1 when every unit is full (#254)
    S.came = [0, 1].map(sd => {
      let full = 0; for (const u of S.units) if (u.side === sd) full += u.T.men * u.K.val;
      return full ? S.str[sd] / full : 1;
    });
    // how strong each side is against the other at full strength (#266)
    S.odds = [0, 1].map(sd => S.str[1 - sd] * S.came[sd] ? S.str[sd] * S.came[1 - sd] / (S.str[1 - sd] * S.came[sd]) : 1);
    GENERALS.setup();
    return S;
  }

  function computeStrength() {
    S.str = [0, 0];
    for (const u of S.units) if (ready(u)) S.str[u.side] += u.n * u.K.val;
  }
  function event(side, text, kind) { S.events.push({ side, text, t: S.t, kind: kind || '' }); }

  // ---------- the banner: the general, then an officer (#43) ----------
  /** The general's name for messages: from the army list, else the guard unit's name. */
  const generalName = host => captainOf(host) || (S.captain[host] ? S.captain[host].name : 'The general');
  const captainOf = host => { const h = S.hosts[host]; return h.spec ? h.spec.general : S.armies[h.side]?.captain; };
  /**
   * The soldier who carries the banner of a side, or of one of its armies (S.hosts, #369), and commands from it: the general while he lives, then
   * the officer who took it up. Null while the guard is not fighting (routing, gone), while the
   * banner is on the ground, or once nobody is left to carry it.
   */
  function bannerHolder(host) {
    const cu = S.captain[host];
    if (!cu || !ready(cu)) return null;
    const c = cu.capSoldier;
    return c && c.alive ? c : null;
  }
  /** Command numbers for whoever holds the banner: [inspire bonus, inspire range, rally range, rally bonus, rally cooldown]. */
  const command = host => S.capDead[host]
    ? [OFFICER_INSPIRE, OFFICER_INSPIRE_R, OFFICER_RALLY_R, OFFICER_RALLY_BONUS, OFFICER_RALLY_CD]
    : [CAP_INSPIRE, CAP_INSPIRE_R, CAP_RALLY_R, CAP_RALLY_BONUS, CAP_RALLY_CD];
  /** The name the holder goes by in messages. */
  const holderName = (host, c) => c.isCap ? S.captain[host].name : c.officer;
  /**
   * The guard is named after its general in the army list ("Legate Cassian"). Such a name is one man,
   * so its lines take the singular verb on both sides ("Chief Brannoc is routing!"), and once he is
   * dead the unit is renamed "Legate Cassian's Guard" so no later line reads as if he lived (#97).
   */
  const namedForGeneral = u => u === S.captain[u.host] && !!captainOf(u.host)
    && (u.name === captainOf(u.host) || u.name === guardName(u.host));
  const guardName = host => `${captainOf(host)}'s Guard`;
  /** Verb agreement for unit lines: side 1's unit names read as plural ("Bear Warband are routing!"), side 0's as they are ("Legion I is", "Marines are"). */
  const verb = (u, one, many) => namedForGeneral(u) || (u.side === 0 && !plural(u.name)) ? one : many;
  /**
   * The banner bearer of the guard `u` has fallen (#43). The general's death is announced and shocks
   * the army once (in kill); an officer's death is announced without a shock. Either way the banner
   * lies where he fell until BANNER_PICKUP seconds later, when takeBanner hands it on.
   */
  function bannerFalls(u, e) {
    const host = u.host;
    if (!e.isCap) event(u.side, `${e.officer} is dead`, 'cap');
    S.bannerT[host] = BANNER_PICKUP; S.bannerX[host] = e.x; S.bannerZ[host] = e.z;
  }
  /**
   * An army without a general is led by a captain (Eric, Dec 24): the first of its officers. He stands in its
   * strongest unit of foot, with an officer's voice and not a general's. After him the next officer takes over.
   */
  function captainLeads(host) {
    const { side, spec } = S.hosts[host], us = S.units.filter(u => u.host === host && u.n > 0), foot = us.filter(u => u.T.cls === 'inf'), from = foot.length ? foot : us;
    if (!from.length) return;
    const cu = from.reduce((a, b) => (b.n * b.K.val > a.n * a.K.val ? b : a)), c = cu.soldiers[0], list = S.armies[side].officers || SIDE_OFFICERS[side] || [];
    c.officer = spec ? spec.general : list[0] || BANNER_FALLBACK; c.hp = Math.max(c.hp, OFFICER_HP);
    cu.capSoldier = c; S.captain[host] = cu; S.capDead[host] = true; if (!spec) S.officers[side] = 1; // from the start the numbers of an officer
  }
  /** The nearest surviving rider of the guard takes up the banner. If none is left, nobody does. */
  function takeBanner(host) {
    S.bannerT[host] = 0;
    const cu = S.captain[host], side = S.hosts[host].side;
    if (!cu || !active(cu)) return;
    const c = nearestOf(cu, S.bannerX[host], S.bannerZ[host]);
    if (!c) return;
    const list = S.armies[side]?.officers || SIDE_OFFICERS[side] || [];
    c.officer = list[S.officers[side]] || BANNER_FALLBACK;
    S.officers[side]++;
    c.hp = Math.max(c.hp, OFFICER_HP);
    cu.capSoldier = c;
    event(side, `${c.officer} takes command`, 'handoff');
  }

  // ---------- orders ----------
  /** Stop. `resume`: a fight at a gate stopped him on his way through; he goes on when it is over (#301). */
  function halt(u, resume) { if (!resume) u.gate = null; u.order = resume ? { kind: 'hold', resume } : { kind: 'hold' }; u.cx = u.mx; u.cz = u.mz; settle(u); u.running = u.runToggle && u.F.run; u.pursueT = 0; u.moving = false; u.charged = false; u.volPost = null; }
  function disengage(u) { for (const s of u.soldiers) if (s.alive && s.state === 'fight') { s.state = 'form'; s.target = null; s.chasing = false; } u.engaged = false; }
  function moveTo(u, x, z, fa, run, extra) {
    if (!ready(u)) return;
    if (S.nav && u.engaged && pressing(u, clampXY(x), clampXY(z))) {
      // he fights in the very gate he is sent through: he does not turn his back on that enemy, he goes on when the way is free
      u.order = { kind: 'hold', resume: Object.assign({ kind: 'move', x: clampXY(x), z: clampXY(z), fa, disengage: 0 }, extra || {}) };
      u.running = (!!run || u.runToggle) && u.F.run;
      return;
    }
    const dis = u.engaged ? S.t + BREAK_OFF : 0;
    if (u.engaged) disengage(u);
    u.surgeA = 0; for (const s of u.soldiers) s.surge = 0; // a new order ends a charge surge (#87)
    u.order = Object.assign({ kind: 'move', x: clampXY(x), z: clampXY(z), fa, disengage: dis }, extra || {});
    if (S.nav) { slide(S.nav, u.order.x, u.order.z, u.order.x, u.order.z, WALL_CLEAR + 0.5); u.order.x = S.nav.x; u.order.z = S.nav.z; }
    if (S.land) { openSpot(S.land, u.order.x, u.order.z); u.order.x = S.land.x; u.order.z = S.land.z; u.way = null; u.kept = false; }
    u.cx = u.mx; u.cz = u.mz; settle(u); u.pursueT = 0; u.charged = false;
    if (!u.order.volley) { u.volPost = null; if (u.volT > 0) nextVolley(u); } // any other order ends the volley cycle (#106)
    u.running = (!!run || u.runToggle) && u.F.run;
    if (fa !== undefined) u.ta = fa;
  }
  /** An order from outside: it ends what a wave had in mind for these units (#319). */
  function told(us, halted) { for (const u of us) { u.told++; u.halted = halted; } }
  function orderMove(us, x, z, run, auto) {
    us = us.filter(ready); if (!us.length) return;
    told(us, false); for (const u of us) u.placed = true; // read in a siege only (#373)
    let gx = 0, gz = 0; for (const u of us) { gx += u.mx; gz += u.mz; } gx /= us.length; gz /= us.length;
    const far = hypot(x - gx, z - gz) > 4, fa = far ? atan2(x - gx, z - gz) : undefined;
    const grp = us.length > 1 && us.every(u => u.group && u.group === us[0].group);
    let maxSp; const taken = [];
    if (grp) maxSp = Math.min(...us.map(u => ((run || u.runToggle) && u.F.run ? u.T.run : u.T.walk) * u.F.speed));
    for (const u of us) {
      let tx = us.length > 1 ? x + (u.mx - gx) : x, tz = us.length > 1 ? z + (u.mz - gz) : z;
      if (S.nav && us.length > 1) [tx, tz] = groupPlace(u, us, x, z, tx, tz, taken);
      moveTo(u, tx, tz, fa, run, { auto: !!auto, maxSp });
    }
  }
  function orderAttack(us, target) {
    if (!target || !active(target)) return;
    for (const u of us) { if (!ready(u) || u.side === target.side) continue; told([u], false); u.placed = false; u.order = { kind: 'attack', target }; u.volPost = null; u.pursueT = 0; u.charged = false; }
  }
  function orderHalt(us) { told(us, true); for (const u of us) if (ready(u)) halt(u); }

  // ---------- the next wave at a gate (#319) ----------
  const left = u => u.n / u.start;
  const shaken = u => u.waverT > 0 || u.morale < SHAKEN;
  const tired = u => shaken(u) || left(u) <= 1 - WAVE_TIRED;
  /**
   * Who changes places at the gates where units of `us` fight: [{ out, in: [unit, enemy][], g, dir }], one entry for each gate.
   * Reads the state and changes nothing. A unit on its way in counts as in, and one on its way out as out, so a second press at once does nothing more.
   */
  function wavePlan(us) {
    const N = S.nav, plan = [], used = new Set();
    if (!N || !S.started || S.over) return plan;
    us = us.filter(ready); if (!us.length) return plan;
    const side = us[0].side; us = us.filter(u => u.side === side);
    const leaving = u => (u.gate && u.gate.out) || (u.order.kind === 'move' && S.t < u.order.disengage);
    const relieved = u => S.waves.some(w => w.out === u); // called out already, and still in the fight until his relief is there
    const idle = u => u.order.kind === 'hold' && !u.order.resume && !u.gate && !u.guard && !u.halted;
    N.gates.forEach((G, k) => {
      const at = u => hypot(u.mx - G.x, u.mz - G.z);
      const fight = us.filter(u => fighting(u) && !leaving(u) && !used.has(u) && at(u) < GATE_STORM);
      if (!fight.length) return;
      const foes = holders(side, k); if (!foes.length) return;
      // out of the fight is where they came from: the side of the gate that is the shorter walk from their first places
      const from = d => fight.reduce((n, u) => n + walk(N, u.homeX, u.homeZ, G.x + G.nx * d, G.z + G.nz * d), 0), dir = from(10) < from(-10) ? 1 : -1;
      const coming = S.units.filter(u => u.side === side && ready(u) && !fight.includes(u) && !leaving(u)
        && ((u.order.wave === k && !u.engaged) || (u.gate && u.gate.k === k && u.gate.storm && (u.gate.on || u.gate.call))));
      // foot that is out of the fight, not shaken, and close by or idle: the unworn first, then the nearest
      const near = us.filter(u => u.T.cls === 'inf' && !u.engaged && !u.pFightN && !leaving(u) && !shaken(u) && !coming.includes(u) && !used.has(u))
        .map(u => ({ u, d: walk(N, u.mx, u.mz, G.x, G.z) })).filter(e => e.d < WAVE_NEAR || (e.d < Infinity && idle(e.u)))
        .sort((a, b) => tired(a.u) - tired(b.u) || (tired(a.u) ? left(b.u) - left(a.u) : 0) || a.d - b.d || a.u.id - b.u.id).map(e => e.u);
      const worn = fight.filter(u => tired(u) && u.T.cls !== 'cap' && !relieved(u)).sort((a, b) => shaken(b) - shaken(a) || left(a) - left(b) || a.id - b.id);
      const out = []; // one goes out for each that can take a place
      for (const u of worn) { const o = near[out.length]; if (!o) break; if (shaken(u) || left(o) >= left(u) + WAVE_FRESHER) out.push(u); }
      // room as in `called`, for as many men as the gate holds
      let men = 0; const stay = [...fight.filter(u => !out.includes(u) && !relieved(u) && gateDepth(G, u.mx, u.mz) * -dir < GATE_DEEP), ...coming];
      for (const u of stay) men += u.n;
      const come = [], first = foes.reduce((a, b) => (at(b) < at(a) ? b : a));
      for (const u of near) {
        if (come.length >= out.length && tired(u)) break; // worn units only take the place of more worn ones
        if ((stay.length || come.length) && men + u.n > G.width * GATE_CROWD) break;
        const f = meleeFoe(out[come.length] || fight[come.length % fight.length]);
        men += u.n; come.push([u, f && ready(f) ? f : first]);
      }
      if (!come.length) return;
      out.length = Math.min(out.length, come.length); // nobody leaves without a relief
      for (const u of out) used.add(u);
      for (const [u] of come) used.add(u);
      plan.push({ out, in: come, k, dir });
    });
    return plan;
  }
  /** What the next wave would do (see SimApi). Null when nobody fights at a gate, or nobody can take his place. */
  function nextWave(us) {
    const p = wavePlan(us);
    return p.length ? { out: p.flatMap(w => w.out), in: p.flatMap(w => w.in.map(e => e[0])) } : null;
  }
  /** Where a unit that is called out rests: the nearest free place outside gate G, clear of the others and of the way in. */
  function restPlace(u, G, dir, taken) {
    const N = S.nav, x0 = G.x + G.nx * dir * 10, z0 = G.z + G.nz * dir * 10, side = gateSide(G, u.mx, u.mz) < 0 ? -1 : 1;
    for (let row = 0; row < 6; row++) for (const c of [side, -side, 2 * side, -2 * side, 0]) {
      const x = G.x + G.nx * dir * (WAVE_BACK + row * QUEUE_ROW) + G.tx * c * QUEUE_SIDE, z = G.z + G.nz * dir * (WAVE_BACK + row * QUEUE_ROW) + G.tz * c * QUEUE_SIDE;
      if (x !== clampXY(x) || z !== clampXY(z) || !open(N, x0, z0, x, z) || nearWall(N, x, z, 8) || (S.land && steepAt(S.land, x, z))) continue;
      if (taken.some(t => hypot(t[0] - x, t[1] - z) < QUEUE_ROW - 1)) continue;
      return [x, z];
    }
    clip(N, x0, z0, G.x + G.nx * dir * WAVE_BACK, G.z + G.nz * dir * WAVE_BACK, WALL_CLEAR + 4);
    return [N.x, N.z];
  }
  function orderNextWave(us) {
    for (const w of wavePlan(us)) {
      for (const [u, foe] of w.in) { orderAttack([u], foe); u.order.wave = w.k; u.running = u.F.run; }
      // the first who come relieve those who go out, one for one
      w.out.forEach((u, i) => { const by = w.in[i][0]; S.waves.push({ out: u, by, k: w.k, dir: w.dir, told: u.told, byTold: by.told, still: 0 }); });
    }
    waveStep();
  }
  /**
   * Three times a second while a wave is on its way: a unit that is called out leaves the fight when its relief is there, so that the gate is
   * never empty. It stays if the relief is lost or gets another order, and an order that the player gives it wins over the wave.
   */
  function waveStep() {
    S.waves = S.waves.filter(w => {
      const { out: u, by, k, dir } = w, N = S.nav, G = N.gates[k];
      if (!ready(u) || u.told !== w.told || !ready(by) || by.told !== w.byTold) return false;
      if (!by.engaged && by.order.wave !== k) { // the enemy he was sent at is beaten: on to the next one at the gate
        const foes = holders(u.side, k); if (!foes.length) return false;
        const at = o => hypot(o.mx - G.x, o.mz - G.z);
        by.order = { kind: 'attack', target: foes.reduce((a, b) => (at(b) < at(a) ? b : a)), wave: k }; by.charged = false; by.running = by.F.run;
      }
      // He is there when he is close, or has stood in his place before the gate for a while. One who has not taken his first step yet stands too.
      w.still = by.gate && by.gate.k === k && by.gate.storm && !by.moving ? w.still + 1 : 0;
      if (w.still < WAVE_STILL && walk(N, by.mx, by.mz, G.x, G.z) > WAVE_CLOSE) return true;
      const taken = [];
      for (const o of S.units) if (o.side === u.side && ready(o) && o !== u && o !== by) taken.push(o.order.kind === 'move' ? [o.order.x, o.order.z] : [o.mx, o.mz]);
      const p = restPlace(u, G, dir, taken);
      moveTo(u, p[0], p[1], atan2(-G.nx * dir, -G.nz * dir), true);
      return false;
    });
  }
  function setRun(us, v) { for (const u of us) { u.runToggle = v; if (u.order.kind !== 'attack') u.running = v && u.F.run; } }
  function setFire(us, v) { for (const u of us) if (u.T.mis) u.fireAtWill = v; }
  function setSkirm(us, v) { for (const u of us) if (u.T.mis) u.skirmish = v; }
  function setGuard(us, v) { for (const u of us) u.guard = v; }
  function setLoose(us, v) { for (const u of us) { if (u.form !== 'normal') u.form = 'normal'; u.loose = v; refreshForm(u, false); reform(u); } }
  function setSpecial(us, v) { // testudo / shield wall
    for (const u of us) { if (!u.T.special) continue; u.form = v ? u.T.special : 'normal'; if (v) u.loose = false; refreshForm(u, false); reform(u); }
  }
  function setWidth(us, delta) {
    for (const u of us) { u.slim = 0; u.kept = true; const nf = Math.max(MIN_FILES, Math.min(Math.max(MIN_FILES, u.n), (u.curFiles || u.files) + delta)); if (nf !== u.files) { u.files = nf; u.wide = 0; assignSlots(u, true); } reform(u); }
  }
  function turnUnits(us, da) {
    for (const u of us) { if (!ready(u)) continue; u.ta += da; if (u.order.kind === 'move' && u.order.fa !== undefined) u.order.fa += da; reform(u); }
  }
  function setGroup(us) {
    us = us.filter(active);
    const same = us.length && us[0].group && us.every(u => u.group === us[0].group);
    if (same) { const g = us[0].group; for (const u of S.units) if (u.group === g) u.group = 0; return 0; }
    if (us.length < 2) return 0;
    const g = ++S.groupSeq; for (const u of us) u.group = g; return g;
  }
  function applyPreset(us, kind) {
    us = us.filter(ready); if (us.length < 2) return;
    told(us, false);
    let gx = 0, gz = 0; for (const u of us) { gx += u.mx; gz += u.mz; } gx /= us.length; gz /= us.length;
    let ex = 0, ez = 0, en = 0; for (const o of S.units) if (o.side !== us[0].side && ready(o)) { ex += o.mx; ez += o.mz; en++; }
    const fa = en ? atan2(ex / en - gx, ez / en - gz) : us[0].a;
    const fw = [sin(fa), cos(fa)], rt = [cos(fa), -sin(fa)];
    const by = c => us.filter(u => u.T.cls === c);
    const inf = by('inf'), arc = by('archer'), sk = by('skirm'), cap = by('cap');
    const to = []; // [unit, x, z]
    let rows;
    if (kind === 'double') { const k = Math.ceil(inf.length / 2); rows = [[sk, 28], [inf.slice(0, k), 0], [inf.slice(k), -22], [arc, -46], [cap, -68]]; }
    else if (kind === 'missiles') rows = [[sk, 46], [arc, 22], [inf, -6], [cap, -36]];
    else rows = [[sk, 28], [inf, 0], [arc, -30], [cap, -55]];
    for (const [list, off] of rows) {
      if (!list.length) continue;
      const gap = list[0].T.cls === 'skirm' ? 22 : 6;
      const W = list.reduce((a, u) => a + unitWidth(u), 0) + gap * (list.length - 1);
      let c = -W / 2;
      for (const u of list) {
        const w = unitWidth(u), lx = c + w / 2; c += w + gap;
        to.push([u, gx + rt[0] * lx + fw[0] * off, gz + rt[1] * lx + fw[1] * off]);
      }
    }
    // line cavalry goes on the wings of the infantry line, alternating right and left (#18)
    const cav = by('cav');
    if (cav.length) {
      const iw = inf.length ? inf.reduce((a, u) => a + unitWidth(u), 0) + 6 * (inf.length - 1) : 0;
      const fOff = 0;
      const edge = [iw / 2 + 15, iw / 2 + 15];
      cav.forEach((u, i) => {
        const sd = i % 2 ? -1 : 1, w = unitWidth(u), lx = sd * (edge[i % 2] + w / 2);
        edge[i % 2] += w + 8;
        to.push([u, gx + rt[0] * lx + fw[0] * fOff, gz + rt[1] * lx + fw[1] * fOff]);
      });
    }
    if (!S.started) placeAll(to, fa);
    else for (const [u, x, z] of to) moveTo(u, x, z, fa, false);
  }

  // ---------- setting up before the start (#124) ----------
  // Only before `start`. The geometry is in deploy.ts. Nothing here draws a random number.
  /** Unit u with its front rank of `files` men, facing `a`, as deploy.ts sees it. */
  function bodyOf(u, a, files) {
    const f = Math.max(1, Math.min(files, u.n));
    return { side: u.side, a, men: u.n, files: f, least: Math.min(f, PASS_FILES), sp: u.T.sp * u.F.sp, rk: u.T.rk * u.F.rk, rad: u.T.rad };
  }
  const wants = u => u.slim || u.files; // as wide as it was told to be, also where steep ground keeps it narrower
  /** An angle as it came, or brought back to one turn. Null for anything that is no number. */
  const angle = v => { if (!Number.isFinite(v)) return null; if (Math.abs(v) > 2 * PI) v -= 2 * PI * Math.round(v / (2 * PI)); return v + 0; };
  const findSpot = (u, x, z, a, files) => spot(bodyOf(u, a, files), x, z, S.zones[u.side], S.land, S.pens, HALF - 30);
  /** Where orderPlace would put it (see SimApi). Reads the state and changes nothing. */
  function placeAt(u, x, z, facing) {
    if (!S || S.started || !isUnit(u) || !ready(u) || !Number.isFinite(x) || !Number.isFinite(z)) return null;
    const p = findSpot(u, x, z, angle(facing) ?? u.ta, wants(u));
    return p && { x: p[0], z: p[1] };
  }
  /** Unit u stands at (x, z), men and all, and remembers it as the place where it started. */
  function standAt(u, x, z, a) {
    u.a = u.ta = a; u.cx = u.mx = u.homeX = x; u.cz = u.mz = u.homeZ = z;
    if (u.slim) { u.files = u.slim; u.slim = 0; assignSlots(u, true); }
    if (S.land) fitLand(u, true);
    for (const s of u.soldiers) { toSlot(u, s); s.a = a; }
    if (S.nav) keepClear(u);
    if (S.land) {
      stand(u);
      for (const s of u.soldiers) for (let k = 7; k >= 0 && steepAt(S.land, s.x, s.z); k--) { s.x = x + (s.x - x) * k / 8; s.z = z + (s.z - z) * k / 8; } // a corner that clipLand steps over
    } else u.high = H(x, z);
    u.way = null; u.moving = false; u.lineSet = false; u.volPost = null; u.post = null;
    if (S.land && S.land.wet) { let w = 0; for (const s of u.soldiers) if (wetAt(S.land, s.x, s.z) === 1) w++; u.wade = w / u.n; }
    if (S.siege) siege.placed(u); // its engine stands before it (#373)
  }
  function wide(u, files) { u.files = files; u.slim = 0; u.kept = true; assignSlots(u, true); }
  function orderPlace(u, x, z, facing, files) {
    if (S.started || !isUnit(u) || !ready(u) || !Number.isFinite(x) || !Number.isFinite(z)) return;
    const a = angle(facing) ?? u.ta, nf = Number.isFinite(files) ? Math.max(MIN_FILES, Math.min(Math.max(MIN_FILES, u.n), Math.round(files))) : wants(u);
    const p = findSpot(u, x, z, a, nf); if (!p) return;
    if (p[2] < Math.min(nf, u.n) || nf !== wants(u)) wide(u, p[2] < Math.min(nf, u.n) ? p[2] : nf);
    told([u], false);
    u.order = { kind: 'hold' }; u.running = u.runToggle && u.F.run;
    standAt(u, p[0], p[1], a);
  }
  /**
   * Before the start a new width, facing or formation shows at once. The unit slides as far as it must to have all its men inside its zone. One that
   * stands squeezed on bad ground does not jump away from there because it raised its shields: it stays if it can do so inside the zone.
   * A unit that the army list put outside its zone stays where it is.
   */
  function reform(u) {
    if (S.started || !ready(u)) return;
    const Z = S.zones[u.side], inside = u.cx >= Z.x1 && u.cx <= Z.x2 && u.cz >= Z.z1 && u.cz <= Z.z2;
    let p = inside ? findSpot(u, u.cx, u.cz, u.ta, wants(u)) : null;
    if (p && p[2] < Math.min(wants(u), u.n)) wide(u, p[2]); // too wide for any place in the zone
    else if (p && S.land && !S.nav) {
      const q = stay(bodyOf(u, u.ta, wants(u)), u.cx, u.cz, Z, S.land, HALF - 30);
      if (q && hypot(p[0] - q[0], p[1] - q[1]) > 2 * FIT_FAR) p = q;
    }
    standAt(u, p ? p[0] : u.cx, p ? p[1] : u.cz, u.ta);
  }
  /** Units in a formation, [unit, x, z] each: the whole of it moves into the zone, so that its rows keep their distances. */
  function placeAll(list, a) {
    if (!list.length) return;
    const Z = S.zones[list[0][0].side]; let x1 = 1e9, x2 = -1e9, z1 = 1e9, z2 = -1e9;
    for (const [u, x, z] of list) { const [ex, ez] = reach(bodyOf(u, a, wants(u))); x1 = Math.min(x1, x - ex); x2 = Math.max(x2, x + ex); z1 = Math.min(z1, z - ez); z2 = Math.max(z2, z + ez); }
    const shift = (lo, hi, from, to) => hi - lo > to - from ? (from + to - lo - hi) / 2 : Math.max(0, from - lo) + Math.min(0, to - hi);
    const dx = shift(x1, x2, Z.x1, Z.x2), dz = shift(z1, z2, Z.z1, Z.z2);
    for (const [u, x, z] of list) orderPlace(u, x + dx, z + dz, a);
  }
  /** `army`: which of the side's generals, on a side with `commands` (#369). Without it all of them do. */
  function captainRally(side, army) {
    let k = 0; S.hosts.forEach((h, i) => { if (h.side === side && (!h.spec || army === undefined || army === h.army)) k += hostRally(i); });
    return k;
  }
  function hostRally(host) {
    // the general rallies; after his death the officer holding the banner does, less well (#43)
    const c = bannerHolder(host), side = S.hosts[host].side;
    if (!c || S.rallyCd[host] > 0) return 0;
    const [, , rr, rb, rcd] = command(host), who = holderName(host, c); let k = 0;
    for (const u of S.units) {
      if (u.side !== side || u.state !== 'routing' || u.n / u.start < 0.25) continue;
      if (hypot(u.mx - c.x, u.mz - c.z) < rr && !u.gaveUp && !(u.heart < NO_RALLY)) { rally(u, rb); k++; }
    }
    S.rallyCd[host] = rcd;
    event(side, k ? `${who} rallies ${k} unit${k > 1 ? 's' : ''}!` : `${who} calls the rally, but no routing units are near`, 'cap');
    return k;
  }

  // ---------- unit logic ----------
  function moveAnchor(u, x, z, dt, attack, aim) {
    let via = false, wall = false; // on the way round steep ground, or by a gate
    if (S.nav) { const w = wayPoint(u, x, z, aim); if (w) { via = wall = true; x = w[0]; z = w[1]; } }
    if (S.land) { const w = landWay(u, x, z); if (w) { via = true; x = w[0]; z = w[1]; } }
    const dx = x - u.cx, dz = z - u.cz, d = hypot(dx, dz);
    if (d < 0.4) {
      u.moving = false;
      if (u.order.kind === 'move' && !via) { u.order = { kind: 'hold' }; u.running = u.runToggle && u.F.run; }
      return;
    }
    if (packs(u, dt)) return; // a machine on its rest is packed up first (#359)
    let sp = (u.running && u.F.run ? u.T.run : u.T.walk) * u.F.speed;
    if (u.paced) sp *= RIDE_PACE; // he shoots as he rides (#359)
    if (u.order.maxSp) sp = Math.min(sp, u.order.maxSp);
    if (S.siege) sp *= siege.pace(u);
    if (S.land) sp *= slopePace(gradeAt(S.land, u.cx, u.cz, dx / d, dz / d)) * (1 - (1 - FORD_PACE) * (wetAt(S.land, u.cx, u.cz) ? 1 : u.wade)); // as slow as its men who still wade
    if (u.lag > 3) sp *= 0.6; if (u.lag > 6) sp *= 0.4;
    const st = Math.min(d, sp * dt), ox = u.cx, oz = u.cz;
    u.cx += dx / d * st; u.cz += dz / d * st; u.moving = true;
    if (S.nav) keepAnchor(u, ox, oz);
    if (S.land) { footing(u, ox, oz); if (via && !wall && d > 3) u.ta = atan2(dx, dz); }
    if (!via && !attack && d > 3 && u.order.fa === undefined) u.ta = atan2(dx, dz);
  }

  // ---------- horse archers (#359) ----------
  /** Bows on foot reach further than theirs, and shoot steadier: the plain answer to them. */
  const outshoots = f => !!f.T.mis && f.T.mis.range > 100 && !rides(f.T) && unitAmmo(f) > 0;
  /** Whom they shoot at by themselves: the one the last arrow called, as long as he is in range and in no fight, else the nearest. */
  function rideTarget(u) {
    const m = u.mark && u.mark.target;
    return m && ready(m) && !m.engaged && udist(u, m) < rangeTo(u, m) ? m : autoTarget(u);
  }
  /** One step of a unit that hunts the enemy it was sent at, or that holds its ground until somebody comes too near. */
  function rideOn(u, dt) {
    let tg = u.order.kind === 'attack' ? u.order.target : null;
    if (tg && !ready(tg)) { halt(u); tg = null; }
    const shot = tg ? (udist(u, tg) <= rangeTo(u, tg) ? tg : null) : u.fireAtWill ? rideTarget(u) : null;
    if (S.t >= u.rideT) { u.rideT = S.t + RIDE_LOOK; u.rideTo = ridePlace(u, tg); }
    u.paced = !!shot; u.running = !!u.rideTo;
    if (u.rideTo) moveAnchor(u, u.rideTo[0], u.rideTo[1], dt, true); else u.moving = false;
    const f = shot || tg; if (f) u.ta = atan2(f.mx - u.mx, f.mz - u.mz); // the line faces him wherever the horses go
    u.fireTarget = shot;
  }
  /** The next place to ride to, or null to stay. `tg`: the enemy it hunts. */
  function ridePlace(u, tg) {
    const near = [], bows = S.units.filter(f => f.side !== u.side && f !== tg && ready(f) && !f.engaged && outshoots(f));
    let chased = false;
    for (const f of S.units) {
      if (f.side === u.side || !ready(f) || (f.T.mis && unitAmmo(f) > 0) || udist(u, f) > 170) continue;
      const safe = f.T.mounted ? RIDE_HORSE : RIDE_FOOT, n = nearestOf(f, u.mx, u.mz); near.push([f, safe]);
      if (n && hypot(n.x - u.mx, n.z - u.mz) < safe) chased = chased || (f.T.mounted ? 'horse' : 'foot');
    }
    if (!tg && !chased) return null;
    const R = tg ? rangeTo(u, tg) * RIDE_RING : 0, far = tg ? udist(u, tg) : 0;
    if (tg && !chased && far > R + 5 * RIDE_STEP) { const k = (far - R) / far; return [u.mx + (tg.mx - u.mx) * k, u.mz + (tg.mz - u.mz) * k]; } // a long way: the usual way there
    const mid = middle(S.units.filter(f => f.side !== u.side && ready(f)));
    const home = chased === 'horse' ? S.units.filter(o => o.side === u.side && o !== u && ready(o) && o.T.cls === 'inf') : [], lim = HALF - RIDE_EDGE;
    const shut = (ax, az, x, z) => (S.nav && !open(S.nav, ax, az, x, z)) || !sight(ax, az, x, z) || (S.land && overWater(S.land, ax, az, x, z, 1));
    let best = null, bs = 1e9;
    for (let k = 0; k < 16; k++) {
      const c = cos(k * PI / 8), s = sin(k * PI / 8), x = u.mx + c * RIDE_STEP, z = u.mz + s * RIDE_STEP;
      if (x !== clampXY(x) || z !== clampXY(z) || shut(u.mx, u.mz, x, z)) continue;
      let sc = -8 * (c * u.rideX + s * u.rideZ); // rather on as before than back
      for (const [f, safe] of near) { const n = nearestOf(f, x, z), d = n ? hypot(n.x - x, n.z - z) : 1e9; sc += d < safe ? (safe - d) * 2.5 : Math.max(0, safe + 30 - d) * 0.3; }
      if (tg) sc += Math.abs(hypot(x - tg.mx, z - tg.mz) - R);
      for (const f of bows) sc += 0.2 * Math.max(0, f.T.mis.range - hypot(x - f.mx, z - f.mz)); // out of the archers' reach, if that can be had
      if (mid) sc += 0.25 * Math.max(0, RIDE_OUT - hypot(x - mid[0], z - mid[1])); // round the outside of his army, not through the middle of it
      sc += 3 * (Math.max(0, Math.abs(x) - lim) + Math.max(0, Math.abs(z) - lim));
      if (shut(x, z, x + c * RIDE_STEP, z + s * RIDE_STEP)) sc += 20; // a dead end
      if (home.length) sc += 0.15 * home.reduce((d, o) => Math.min(d, hypot(o.mx - x, o.mz - z)), 200); // horse is after it: towards its own foot
      if (sc < bs) { bs = sc; best = [x, z, c, s]; }
    }
    if (!best) return null; // shut in: it stands and shoots
    u.rideX = best[2]; u.rideZ = best[3];
    return best;
  }
  /** The captain's arrow (#359). At a new enemy he shoots first, and the others when his arrow has landed. `u.mark` is for Render and Sound: { target, t, by }, the enemy, when it flew and who shot it. */
  function whistle(u) {
    const tg = u.fireTarget;
    if (tg) { tg.shotBy = u; tg.shotT = S.t; }
    if (!tg) { if (u.mark && S.t - u.mark.last > MARK_FADE) u.mark = null; return; }
    if (u.mark && u.mark.target === tg) { u.mark.last = S.t; return; }
    const by = nearestOf(u, tg.mx, tg.mz); if (!by || by.ammo <= 0) return;
    const am = by.ammo; shoot(by, tg, true); if (by.ammo === am) return;
    const wait = hypot(tg.mx - by.x, tg.mz - by.z) / u.T.mis.hs;
    for (const s of u.soldiers) if (s.alive) s.mcd = s === by ? u.T.mis.reload : wait + rnd() * 0.8;
    u.mark = { target: tg, t: S.t, by, last: S.t };
    event(u.side, `${u.name}: the arrow calls ${tg.name}`, 'whistle');
  }

  // ---------- machines (#359) ----------
  /** A machine that rests on the ground has to be packed up before the unit walks or turns. True while that lasts. Always false for everybody else. */
  function packs(u, dt) {
    if (!(u.rested > 0) || u.engaged) return false;
    if (u.packT !== S.tick) u.rested = Math.max(0, u.rested - dt / BOLT_PACK);
    u.packT = S.tick; u.moving = false;
    return u.rested > 0;
  }
  /** At the end of a unit's step: it sets up once it stands and faces where it should. False while it cannot turn yet. */
  function rests(u, dt) {
    if (u.engaged) { u.rested = 0; return true; } // they let go of the machines and draw their knives
    if (Math.abs(angDiff(u.a, u.ta)) > 0.05) return !packs(u, dt);
    if (!u.moving && u.packT !== S.tick) u.rested = Math.min(1, u.rested + dt / BOLT_SET);
    return true;
  }
  /** Face the unit that is shot at. A machine on its rest turns a little by itself, so the men keep their places. */
  function face(u, tg) {
    const a = atan2(tg.mx - u.mx, tg.mz - u.mz);
    if (!(u.rested > 0) || Math.abs(angDiff(u.ta, a)) > BOLT_ARC) u.ta = a;
  }
  /** Would a bolt of unit u from (ax, az) reach (bx, bz) without a friend, a rise in the ground or a wall in its way? */
  function lineClear(u, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, d = hypot(dx, dz) || 1, hs = u.T.mis.hs, tf = d / hs, y0 = H(ax, az) + 1.5, vy = (H(bx, bz) + BOLT_AIM - y0 + 0.5 * G * tf * tf) / tf;
    const wall = S.nav && blocked(S.nav, ax, az, bx, bz);
    let free = true, px = ax, pz = az;
    for (let k = 1.5; k < d - 1.5 && free; k += 1.5) {
      const t = k / hs, x = ax + dx * k / d, z = az + dz * k / d, h = y0 + vy * t - 0.5 * G * t * t - H(x, z);
      if (h < 0 || (wall && h < WALL_HIGH && blocked(S.nav, px, pz, x, z))) return false;
      px = x; pz = z;
      if (h > RIDER_HIGH) continue;
      const r = k > d / 2 ? BOLT_WIDE : BOLT_LANE;
      query(x, z, r, o => { if (o.alive && o.side === u.side && o.u !== u && sq(o.x - x) + sq(o.z - z) < r * r) free = false; });
    }
    return free;
  }
  /** Has a line of machines of unit u at (x, z), facing o, most of its lines of shot at unit o clear? Three are tried. */
  function sees(u, o, x = u.mx, z = u.mz) {
    const a = atan2(o.mx - x, o.mz - z), rx = cos(a), rz = -sin(a), w = unitWidth(u) * 0.3, v = Math.min(w, unitWidth(o) * 0.3);
    let n = 0; for (const k of [-1, 0, 1]) if (lineClear(u, x + rx * w * k, z + rz * w * k, o.mx + rx * v * k, o.mz + rz * v * k)) n++;
    return n >= 2;
  }
  /** Whom the machines shoot at by themselves: the nearest unit in range that is in no fight and that they have a clear line to. Looked up twice a second. `masked`: there are some, but friends or the ground are in the way. */
  function boltTarget(u) {
    if (S.t < u.aimT) return u.aimed && ready(u.aimed) && !u.aimed.engaged ? u.aimed : null;
    u.aimT = S.t + 0.5; u.aimed = null;
    let bd = 1e9, some = false;
    for (const o of S.units) {
      if (o.side === u.side || !ready(o) || o.engaged) continue;
      const d = udist(u, o); if (d >= rangeTo(u, o)) continue;
      some = true;
      if (d < bd && sees(u, o)) { bd = d; u.aimed = o; }
    }
    u.masked = some && !u.aimed;
    return u.aimed;
  }

  // ---------- real ground (#229) ----------
  // Everything here runs only when the battle has real ground (S.land). The geometry is in ground.ts.
  /** The unit's anchor does not go onto ground too steep for a formation. (ox, oz) is where it was. */
  function footing(u, ox, oz) { stepLand(S.land, ox, oz, u.cx, u.cz); u.cx = S.land.x; u.cz = S.land.z; }
  /** At the start: a unit placed on steep ground stands on the nearest ground where it can. */
  function stand(u) {
    const L = S.land, x = u.cx, z = u.cz;
    openSpot(L, x, z);
    const dx = L.x - x, dz = L.z - z;
    u.cx += dx; u.cz += dz; u.mx = u.cx; u.mz = u.cz; u.homeX = u.cx; u.homeZ = u.cz;
    for (const s of u.soldiers) { clipLand(L, u.cx, u.cz, s.x + dx, s.z + dz); s.x = L.x; s.z = L.z; }
    u.high = H(u.mx, u.mz);
  }
  /** Where the unit's anchor heads now on its way to (x, z), or null for straight there: the next point of the way round steep ground. */
  function landWay(u, x, z) {
    const L = S.land;
    if (!L.any && !L.wet) return null;
    const steep = steepAt(L, x, z); // an enemy may stand where the unit cannot: then to the nearest place where it can
    if (steep) { openSpot(L, x, z); x = L.x; z = L.z; }
    if (clear(L, u.cx, u.cz, x, z) && !(L.wet && overWater(L, u.cx, u.cz, x, z, 1))) { u.way = null; return steep ? [x, z] : null; }
    let w = u.way;
    if (!w || (S.t - w.t > 1 && (hypot(w.x - x, w.z - z) > 12 || S.t - w.t > 5))) w = u.way = { x, z, t: S.t, i: 0, pts: findWay(L, u.cx, u.cz, x, z, WAY_CLIMB, undefined, S.aiSides[u.side] && !wetAt(L, u.cx, u.cz) ? S.ai[u.host].risk : null) };
    if (!w.pts.length) return null;
    while (w.i < w.pts.length - 1 && (hypot(w.pts[w.i][0] - u.cx, w.pts[w.i][1] - u.cz) < 3 || (clear(L, u.cx, u.cz, w.pts[w.i + 1][0], w.pts[w.i + 1][1], 6) && !(L.wet && overWater(L, u.cx, u.cz, w.pts[w.i + 1][0], w.pts[w.i + 1][1], 1))))) w.i++;
    if (L.wet && !steep && w.i === w.pts.length - 1 && w.x === x && w.z === z) return null; // the last leg, or an order that ends in a ford would never be done
    return w.pts[w.i];
  }
  /** Three times a second: a unit between two steep slopes takes no more width than there is, in the middle of it, and spreads out again behind. `still`: only its width, because it is being set up (#124). */
  function fitLand(u, still) {
    const L = S.land, sp = u.T.sp * u.F.sp, full = u.slim || u.files, W = Math.min(full, Math.max(1, u.n)) * sp;
    if (!L.any || u.gate || u.wide || (!u.slim && L.near[pointAt(L, u.cx, u.cz)] > W / 2 + 10)) return;
    const rx = cos(u.a), rz = -sin(u.a), max = W / 2 + 40, right = roomAlong(L, u.cx, u.cz, rx, rz, max), left = roomAlong(L, u.cx, u.cz, -rx, -rz, max);
    const n = u.files > full && u.pent && u.order.kind === 'hold' ? u.files : Math.min(full, Math.max(PASS_FILES, Math.floor((left + right) / sp)));
    if (!u.engaged && (n < u.files || (u.slim && (n === full || n > u.files + 2)))) {
      if (!u.slim) u.slim = u.files;
      u.files = n; if (n === u.slim) u.slim = 0;
      assignSlots(u, true);
    }
    // foot that stands in a pass a little wider than itself fills it from side to side, or men would slip past the ends of its line
    const fill = Math.min(Math.floor(u.n / GATE_RANKS), Math.floor((left + right + FILL_EDGE) / sp));
    if (u.pent && u.order.kind === 'hold' && !u.engaged && !u.kept && !u.T.mounted && fill > u.files) { if (!u.slim) u.slim = u.files; u.files = fill; assignSlots(u, true); }
    const need = unitWidth(u) / 2, k = right < need ? -Math.min(need - right, Math.max(0, left - need)) : left < need ? Math.min(need - left, Math.max(0, right - need)) : 0;
    if (still || Math.abs(k) < 0.5) return;
    const ox = u.cx, oz = u.cz, st = Math.max(-0.7, Math.min(0.7, k));
    u.cx += rx * st; u.cz += rz * st; footing(u, ox, oz);
    // The end of a march gives way too, sideways only: at a spot where its front has no room the unit would never arrive.
    const o = u.order;
    if (o.kind !== 'move' || hypot(o.x - u.cx, o.z - u.cz) > need + 10) return;
    const off = (o.x - u.cx) * rx + (o.z - u.cz) * rz;
    if (off * st < 0) { o.x -= off * rx; o.z -= off * rz; }
  }
  /** Three times a second: does u stand in a pass (`pent`: steep ground close to both its flanks and no enemy behind it), and how crowded is it there (`crowd`, 0 to 1)? */
  function lookPass(u) {
    const L = S.land; u.pent = false; u.crowd = 0; u.room = 0;
    const w = unitWidth(u) / 2;
    if (!L.any || L.near[pointAt(L, u.cx, u.cz)] > PASS_WIDE / 2) return;
    const fx = sin(u.a), fz = cos(u.a), right = roomAlong(L, u.cx, u.cz, fz, -fx, PASS_WIDE), left = roomAlong(L, u.cx, u.cz, -fz, fx, PASS_WIDE);
    if (left + right >= PASS_WIDE) return;
    u.pent = left < w + PASS_COVER && right < w + PASS_COVER && !S.units.some(o => o.side !== u.side && ready(o) && udist(u, o) < 60 && (o.mx - u.mx) * fx + (o.mz - u.mz) * fz < -5);
    let need = 0; u.room = left + right;
    for (const o of S.units) if (o.side === u.side && ready(o) && (o === u || udist(u, o) < PASS_WIDE) && Math.abs((o.mx - u.mx) * fx + (o.mz - u.mz) * fz) < CROWD_NEAR) need += unitWidth(o);
    u.crowd = Math.max(0, Math.min(1, (need / (left + right) - 1) / 2));
  }
  /** After all moving and pushing in a tick: nobody in the ranks was pushed or stepped onto steep ground. Men in flight and men far from their place climb. */
  function keepOff() {
    const L = S.land;
    for (const s of S.soldiers) if (s.alive && s.state !== 'rout' && !s.lost) { stepLand(L, s.ox, s.oz, s.x, s.z); s.x = L.x; s.z = L.z; }
  }
  /** Rise per metre from the middle of unit f to the middle of unit u, by the average height of their men: above 0 when u stands higher. */
  const above = (u, f) => (u.high - f.high) / Math.max(HIGH_NEAR, udist(u, f));
  /** Does unit u stand on a ledge above him: he is more than HIGH_SHOT lower and the straight way up is too steep? Then he is no danger to it until he has come round. */
  const ledge = (u, f) => !!S.land && u.high - f.high > HIGH_SHOT && !clear(S.land, f.mx, f.mz, u.mx, u.mz);
  /** How far unit u's missiles reach at unit f. */
  const rangeTo = (u, f) => S.land ? highRange(u.T.mis.range, u.high - f.high) : u.T.mis.range;
  /** Nothing too steep on the straight way between the two points. */
  const sight = (ax, az, bx, bz) => !S.land || clear(S.land, ax, az, bx, bz);

  // ---------- walls and gates (#301) ----------
  // Everything here runs only when the battle has walls (S.nav). The geometry is in walls.ts.
  /** The unit's anchor slides along a wall like a man does. (ox, oz) is where it was. */
  function keepAnchor(u, ox, oz) { slide(S.nav, ox, oz, u.cx, u.cz); u.cx = S.nav.x; u.cz = S.nav.z; }
  /** After the anchor was set to the middle of the men: if they stand on both sides of a wall, take the place of the man nearest to that middle. */
  function settle(u) {
    if (S.land) { openSpot(S.land, u.cx, u.cz); u.cx = S.land.x; u.cz = S.land.z; }
    if (!S.nav) return;
    const m = nearestOf(u, u.cx, u.cz); if (!m) return;
    if (nearWall(S.nav, u.cx, u.cz, WALL_CLEAR) || blocked(S.nav, m.x, m.z, u.cx, u.cz)) { u.cx = m.x; u.cz = m.z; }
  }
  /** At the start: nobody stands in a wall, and a unit's men all stand on the same side of it. */
  function keepClear(u) {
    const N = S.nav;
    slide(N, u.cx, u.cz, u.cx, u.cz, WALL_CLEAR + 0.5); u.cx = N.x; u.cz = N.z;
    for (const s of u.soldiers) {
      clip(N, u.cx, u.cz, s.x, s.z); slide(N, u.cx, u.cz, N.x, N.z); s.x = N.x; s.z = N.z;
      if (blocked(N, u.cx, u.cz, s.x, s.z)) { s.x = u.cx; s.z = u.cz; }
    }
  }
  /** After all moving and pushing in a tick: nobody has crossed a wall or stands in one. */
  function keepOut() {
    const N = S.nav;
    for (const s of S.soldiers) if (s.alive) { slide(N, s.ox, s.oz, s.x, s.z); s.x = N.x; s.z = N.z; }
  }
  /** The point (x, z), or the last stretch of open ground on the way to it on this side of any wall. */
  function thisSide(u, x, z) { clip(S.nav, u.mx, u.mz, x, z, WALL_CLEAR + 3); return [S.nav.x, S.nav.z]; }
  /** Is a wall between this man and where he wants to go? Then s.hx, s.hz is where he heads first. Looked up about four times a second. */
  function steer(s, x, z) {
    if (S.tick >= s.hopT) {
      s.hopT = S.tick + 8;
      const h = route(S.nav, s.x, s.z, x, z);
      s.hop = !!h;
      if (h) { throughGate(S.nav, h, s.x, s.z); s.hx = S.nav.x; s.hz = S.nav.z; }
    }
    return s.hop;
  }
  /** How far u has to walk to reach unit f. */
  const wayDist = (u, f) => walk(S.nav, u.mx, u.mz, f.mx, f.mz);
  const byWay = (u, list) => { let b = null, bd = 1e12; for (const f of list) { const d = wayDist(u, f); if (d < bd) { bd = d; b = f; } } return b; };
  /** Does the unit stand in a gateway, so that at its full width it would stick out over the walls? */
  function inGateway(u) {
    return S.nav.gates.some(g => Math.abs(gateDepth(g, u.cx, u.cz)) < halfDepth(u) + 3 && Math.abs(gateSide(g, u.cx, u.cz)) < g.width / 2 + 3);
  }
  /** In a fight with only a corner of its front. */
  const thin = u => u.pContactN < u.curFiles * THIN;
  /** The computer's unit in a pass has beaten the enemy it was sent at and is in a fight with the next one: it goes for him, instead of standing there without an order. */
  function pressOn(u) {
    // or it touches one enemy with a corner on its way to another, on a bank: after THIN_TIME it turns on the one it touches (#229)
    u.thinT = S.land.wet && thin(u) ? u.thinT + 1 : 0;
    if (u.order.kind !== 'hold' && !(u.thinT > THIN_TIME && u.order.kind === 'attack')) return;
    const f = meleeFoe(u); if (!f || !ready(f) || f === u.order.target) return;
    u.order = { kind: 'attack', target: f }; u.pursueT = 0; u.charged = true;
  }
  /** Files that fit side by side through gate g. */
  const gateFiles = (u, g) => Math.max(1, Math.floor(2 * g.half / (u.T.sp * u.F.sp)));
  /** No wider than the gate. A unit that storms it also spreads out to fill the whole gap (#315), as long as it keeps GATE_RANKS ranks. */
  function fitGate(u, g) {
    const room = gateFiles(u, g), n = Math.min(room, u.gate && u.gate.storm ? Math.max(u.curFiles, Math.floor(u.n / GATE_RANKS)) : u.curFiles);
    if (u.engaged || u.curFiles === n) return;
    if (!u.wide) u.wide = u.files;
    u.files = n; assignSlots(u, true);
  }
  const melee = u => !(u.T.mis && unitAmmo(u) > 0);
  /** The enemy's melee troops at gate k. */
  const holders = (side, k) => { const g = S.nav.gates[k]; return S.units.filter(o => o.side !== side && ready(o) && melee(o) && hypot(o.mx - g.x, o.mz - g.z) < GATE_STORM); };
  const contested = (side, k) => holders(side, k).length > 0;
  /** Does enemy o bar u's way through g in direction dir? He does in the gate, beyond it, or right between u and the gate. One who stands beside u or behind it does not. */
  const bars = (g, u, o, dir) => {
    const dep = gateDepth(g, u.mx, u.mz) * dir, e = gateDepth(g, o.mx, o.mz) * dir;
    return e > dep && (e > -GATE_MOUTH || (e > dep + GATE_MOUTH && Math.abs(gateSide(g, o.mx, o.mz) - gateSide(g, u.mx, u.mz)) < 2 * GATE_MOUTH));
  };
  /**
   * How u goes through its gate when enemy melee troops are at it (#315). `storm`: they bar the way, and its melee
   * troops go in together instead of one after another. `out`: they do not, so u is on its way out of the fight; it waits for nobody.
   */
  function gateMode(u, g) {
    const G = S.nav.gates[g.k], foes = holders(u.side, g.k), barred = foes.some(o => bars(G, u, o, g.dir));
    g.storm = foes.length > 0 && melee(u) && (g.storm || barred);
    g.out = foes.length > 0 && !g.storm && !barred;
  }
  /** In a fight, with somebody in reach. Without walls or a stand this is `engaged`, as ever. */
  const fighting = u => u.engaged && !(u.stale > STALE && (S.nav || S.land || S.armies.some(a => a.stand)));
  /** Is u in a fight at a gate that leads to (x, z)? */
  function pressing(u, x, z) {
    return S.nav.gates.some(g => {
      const dep = gateDepth(g, u.cx, u.cz), to = gateDepth(g, x, z);
      return Math.abs(dep) < (S.t - u.pressT < STORM_PRESS ? GATE_STORM : GATE_BUSY) && Math.abs(gateSide(g, u.cx, u.cz)) < g.width / 2 + 6 && Math.abs(to) > 1 && to * (to - dep) > 0
        && S.units.some(o => o.side !== u.side && ready(o) && udist(u, o) < 30 && bars(g, u, o, to > 0 ? 1 : -1));
    });
  }
  /**
   * The place of one unit of a group that is sent to (x, z). Each keeps its place in the group, as in the open.
   * But the whole group ends on the side of the walls that was pointed at: a place that is behind a wall or a
   * gate from there, or in the way of those still to come, is changed for the nearest free one round the point.
   */
  function groupPlace(u, us, x, z, tx, tz, taken) {
    const N = S.nav, crosses = us.some(o => !open(N, o.mx, o.mz, x, z));
    const good = (px, pz) => px === clampXY(px) && pz === clampXY(pz) && open(N, x, z, px, pz) && !nearWall(N, px, pz, 8)
      && !(N.gates.some(g => Math.abs(gateDepth(g, px, pz)) < (crosses ? GATE_EXIT : GATE_EXIT / 2) && Math.abs(gateSide(g, px, pz)) < g.width / 2 + 8));
    if (!good(tx, tz)) {
      const g = N.gates.length ? N.gates.reduce((a, b) => hypot(b.x - x, b.z - z) < hypot(a.x - x, a.z - z) ? b : a) : null;
      const nx = g ? g.nx : 0, nz = g ? g.nz : 1, ax = g ? g.tx : 1, az = g ? g.tz : 0;
      let bd = 1e12, bx = 0, bz = 0;
      for (let i = -5; i <= 5; i++) for (let j = -7; j <= 7; j++) {
        const px = x + ax * i * QUEUE_SIDE + nx * j * QUEUE_ROW, pz = z + az * i * QUEUE_SIDE + nz * j * QUEUE_ROW, d = hypot(px - x, pz - z);
        if (d < bd && good(px, pz) && !taken.some(t => hypot(t[0] - px, t[1] - pz) < QUEUE_ROW - 1)) { bd = d; bx = px; bz = pz; }
      }
      if (bd < 1e12) { tx = bx; tz = bz; } else { clip(N, x, z, tx, tz, WALL_CLEAR + 2); tx = N.x; tz = N.z; }
    }
    taken.push([tx, tz]);
    return [tx, tz];
  }
  /** Is a friend fighting in the gateway? Then the others wait, until he is worn. */
  function gateFight(u, k) {
    const g = S.nav.gates[k];
    return S.units.some(o => o !== u && o.side === u.side && ready(o) && fighting(o) && o.n > o.start * GATE_WORN && o.mlabel !== 'Wavering'
      && Math.abs(gateDepth(g, o.mx, o.mz)) < GATE_BUSY && Math.abs(gateSide(g, o.mx, o.mz)) < g.width / 2 + 12);
  }
  /** Is a friend on his way through whose last rank is not yet clear of u's first? Units follow each other like a column. */
  function gatePass(u, k) {
    const g = S.nav.gates[k];
    return S.units.some(o => o !== u && o.side === u.side && ready(o) && o.gate && o.gate.k === k && o.gate.on && S.t - o.gate.t < 25
      && (o.gate.dir !== u.gate.dir || (gateDepth(g, o.cx, o.cz) - gateDepth(g, u.cx, u.cz)) * o.gate.dir < halfDepth(o) + halfDepth(u) + QUEUE_GAP));
  }
  /** The friends who storm gate k with u: those on their way in, and those who fight at it. Not those on their way out, or well inside. */
  function stormers(u, k) {
    const g = S.nav.gates[k], deep = o => gateDepth(g, o.mx, o.mz) * u.gate.dir;
    return S.units.filter(o => o !== u && o.side === u.side && ready(o) && !(o.gate && o.gate.out) && deep(o) < GATE_DEEP && ((o.gate && o.gate.k === k && o.gate.on)
      || (o.engaged && Math.abs(gateDepth(g, o.mx, o.mz)) < GATE_BUSY && Math.abs(gateSide(g, o.mx, o.mz)) < g.width / 2 + 12)));
  }
  /** The other units that go through u's gate the same way and are not in it yet. */
  const others = u => S.units.filter(o => o !== u && o.side === u.side && ready(o) && o.gate && !o.gate.on && o.gate.k === u.gate.k && o.gate.dir === u.gate.dir);
  /**
   * May u storm its gate now? As many go in as there is room for, the nearest first (`call`), and he who is called
   * goes in. The others would only crush them: they wait close behind (stormPlace).
   */
  function called(u) {
    const g = u.gate, G = S.nav.gates[g.k], q = others(u).filter(melee), dist = o => hypot(o.cx - G.x, o.cz - G.z), mine = dist(u);
    if (u.engaged) g.call = true; // it was in already, and was pushed back into the mouth of the gate
    if (g.call || q.some(o => !o.gate.call && !o.engaged && (dist(o) < mine || (dist(o) === mine && o.gate.seq < g.seq)))) return g.call;
    const men = [...stormers(u, g.k), ...q.filter(o => o.gate.call)];
    g.call = !men.length || men.reduce((n, o) => n + o.n, u.n) <= G.width * GATE_CROWD;
    if (g.call) g.place = -1;
    return g.call;
  }
  /**
   * Where u waits until there is room for it in the gate: [aside, depth]. Every unit has a place of its own, in rows
   * behind those who are in, then left and right of them. When a better place falls free the unit nearest to it moves up.
   */
  function stormPlace(u, start) {
    const g = u.gate, G = S.nav.gates[g.k], wait = others(u), q = wait.filter(o => melee(o) && !o.gate.call), shots = wait.filter(o => o.gate.at);
    let rear = start; // the row behind the last man of those who are in
    for (const o of stormers(u, g.k)) rear = Math.min(rear, gateDepth(G, o.mx, o.mz) * g.dir - halfDepth(o) - halfDepth(u) - 3);
    const at = i => { const [c, row] = STORM_PLACES[i]; return [c * QUEUE_SIDE, (c ? start : Math.max(rear, start - GATE_BUSY)) - row * STORM_ROW]; };
    const taken = i => { const [a, d] = at(i); return shots.some(o => Math.abs(o.gate.at[0] - a) < 1 && Math.abs(o.gate.at[1] - d) < STORM_ROW - 1); }; // missile troops keep the places they shoot from
    const far = (o, p) => hypot(gateSide(G, o.cx, o.cz) - p[0], gateDepth(G, o.cx, o.cz) * g.dir - p[1]), rank = o => (o.gate.place < 0 ? STORM_PLACES.length : o.gate.place);
    if (g.place >= 0 && taken(g.place)) g.place = -1;
    for (let i = 0; i < rank(u); i++) {
      if (q.some(o => o.gate.place === i) || taken(i)) continue;
      const p = at(i), mine = far(u, p);
      if (!q.some(o => rank(o) > i && (far(o, p) < mine || (far(o, p) === mine && o.gate.seq < g.seq)))) g.place = i;
    }
    return g.place < 0 ? [0, start] : at(g.place);
  }
  /** The units of u's side that wait for the same gate, u among them. */
  const queueOf = u => S.units.filter(o => o.side === u.side && ready(o) && o.gate && !o.gate.on && !o.gate.storm && o.gate.k === u.gate.k && o.gate.dir === u.gate.dir);
  /**
   * Is it u's turn at the gate? One unit at a time: the nearest, and it keeps its turn until it is through, so
   * that the others stand still meanwhile. One that does not get in lets the next one try.
   */
  function hasTurn(u, busy) {
    const g = u.gate, G = S.nav.gates[g.k], q = queueOf(u);
    let lead = q.find(o => o.gate.lead);
    if (lead && !busy && S.t - lead.gate.t > QUEUE_PATIENCE && q.length > 1) { lead.gate.lead = false; lead.gate.late = S.t; lead = undefined; }
    if (!lead) {
      const d = o => hypot(o.cx - G.x, o.cz - G.z) + (o.gate.late && S.t - o.gate.late < QUEUE_PATIENCE ? 1000 : 0);
      lead = q.reduce((a, b) => d(b) < d(a) - 1e-9 ? b : a);
      lead.gate.lead = true; lead.gate.t = S.t; lead.gate.slot = null;
    }
    if (busy) lead.gate.t = S.t; // his patience counts from when the gate is free
    return lead === u;
  }
  /** Where u waits for its turn: [side, row]. The nearest units have the front row. After that nobody changes places, but a file closes up when the place ahead is free. */
  function waitSlot(u) {
    const g = u.gate, lane = contested(u.side, g.k); // the way to a gate that is stormed stays free
    if (g.slot && lane && !g.slot[0]) g.slot = null;
    if (g.slot) {
      const [c, row] = g.slot;
      if (row && !queueOf(u).some(o => o !== u && o.gate.slot && o.gate.slot[1] === row - 1 && o.gate.slot[0] === c)) g.slot = [c, row - 1];
      return g.slot;
    }
    const G = S.nav.gates[g.k], q = queueOf(u), side = gateSide(G, u.cx, u.cz), dist = o => hypot(o.cx - G.x, o.cz - G.z), mine = dist(u);
    const used = q.map(o => o !== u && o.gate.slot).filter(Boolean), rank = q.filter(o => o !== u && !o.gate.lead && (dist(o) < mine || (dist(o) === mine && o.gate.seq < g.seq))).length;
    for (let row = Math.floor(rank / 3); ; row++) {
      const free = (lane ? [-1, 1] : [0, -1, 1]).filter(c => !used.some(t => t[0] === c && t[1] === row));
      if (free.length) return (g.slot = [free.reduce((a, b) => Math.abs(b * QUEUE_SIDE - side) < Math.abs(a * QUEUE_SIDE - side) ? b : a), row]);
    }
  }
  /**
   * Where the unit's anchor heads now on its way to (x, z), or null for straight there. Round corners it goes
   * from stop to stop. Through a gate it first forms up in front of it, facing through, no wider than the gap;
   * then it goes through, one unit at a time. The others stand and wait their turn, so that they do not crush each other.
   */
  function wayPoint(u, x, z, aim) {
    const w = gateWay(u, x, z, aim);
    if (u.gate && u.gate.out) { // on its way out of the fight it goes on until it is through (#315). Its men turn and run, but the line keeps its facing: wheeling it about in the gate would block the way
      if (u.order.kind === 'move') u.order.disengage = S.t + BREAK_OFF;
      u.ta = u.a;
    }
    return w;
  }
  function gateWay(u, x, z, aim) {
    const N = S.nav;
    let g = u.gate;
    if (g && g.order !== u.order) { // a new order: to the same side of the gate he keeps his turn, or a second tap would send everybody to the back of the queue
      if (gateDepth(N.gates[g.k], aim ? aim.x : x, aim ? aim.z : z) * g.dir > 0) g.order = u.order; else g = u.gate = null;
    }
    if (g && g.on) {
      const G = N.gates[g.k], dep = gateDepth(G, u.cx, u.cz) * g.dir, end = halfDepth(u) + 4, want = gateDepth(G, x, z) * g.dir, past = aim ? gateDepth(G, aim.x, aim.z) * g.dir : want;
      if (g.out) gateMode(u, g);
      if (dep >= end - 0.5) {
        u.gate = null; g = null;
        if (u.order.kind === 'move' && u.order.fa !== undefined) u.ta = u.order.fa;
      } else if (past < 0 && dep < 0) { u.gate = null; g = null; } // what it was after has come out to this side
      else if (!g.storm && !g.out && dep < -halfDepth(u) && !u.engaged && gateFight(u, g.k)) { g.on = false; g.lead = true; g.t = S.t; } // the one ahead has met the enemy: back to the front of the queue
      else {
        const room = Math.max(0, G.half - unitWidth(u) / 2), side = Math.max(-room, Math.min(room, gateSide(G, x, z)));
        const d = (want < end ? want : end) * g.dir;
        u.ta = atan2(G.nx * g.dir, G.nz * g.dir);
        return [G.x + G.tx * side + G.nx * d, G.z + G.tz * side + G.nz * d];
      }
    }
    // the first stop on the way: a corner, or a gate
    const h = route(N, u.cx, u.cz, x, z);
    if (S.siege && ((!h && blocked(N, u.cx, u.cz, x, z)) || siege.barred(u, h ? h.gate : gateOnLine(N, u.cx, u.cz, x, z)))) { u.gate = null; return siege.wait(u); } // the gate is shut (#373): it stops before it
    const ax = aim ? aim.x : x, az = aim ? aim.z : z; // an enemy just inside a gate is behind it, even if the ranks that fight him stand outside
    let k = h ? h.gate : gateOnLine(N, u.cx, u.cz, ax, az);
    // an enemy whom a friend is fighting in the gateway itself: wait for the gate, whichever side of its line he stands on just now
    if (k < 0 && aim && !h) k = N.gates.findIndex((G, i) => !G.shut && Math.abs(gateDepth(G, aim.x, aim.z)) < 8 && Math.abs(gateSide(G, aim.x, aim.z)) < G.width / 2 && gateDepth(G, u.cx, u.cz) * gateDepth(G, aim.x, aim.z) > 0 && gateFight(u, i));
    if (k < 0) {
      u.gate = null;
      if (!h) return null;
      if (hypot(h.x - u.cx, h.z - u.cz) > 3) u.ta = atan2(h.x - u.cx, h.z - u.cz);
      return [h.x, h.z];
    }
    const G = N.gates[k], to = gateDepth(G, h ? h.fx : ax, h ? h.fz : az), from = gateDepth(G, u.cx, u.cz), dir = (to * from > 0 && Math.abs(to) < 8 ? -from : to) > 0 ? 1 : -1;
    if (!g || g.k !== k || g.dir !== dir) g = u.gate = { k, dir, on: false, order: u.order, seq: ++S.gateSeq, t: 0, lead: false, late: 0, slot: null, tick: S.tick, storm: false, out: false, call: false, place: -1, at: null };
    const dep = gateDepth(G, u.cx, u.cz) * dir, side = gateSide(G, u.cx, u.cz), face = atan2(G.nx * dir, G.nz * dir);
    gateMode(u, g);
    if (g.storm) u.stormT = u.pressT = S.t;
    if (hypot(u.cx - G.x, u.cz - G.z) < 60) fitGate(u, G);
    if (g.tick === S.tick) return [u.cx, u.cz]; // the queue forms when everybody who got this order is in it
    const start = -(halfDepth(u) + 4), room = Math.max(0, G.half - unitWidth(u) / 2) + 1.5;
    const free = g.out || (g.storm && called(u)), fight = !free && gateFight(u, k), busy = !free && (g.storm || fight || gatePass(u, k)), turn = free || (!g.storm && hasTurn(u, busy));
    if (turn && !busy && (dep > start - 1.5 || g.out) && (dep > -1 || (Math.abs(side) <= room && (g.out || Math.abs(angDiff(u.a, face)) < 0.3)))) {
      g.on = true; g.t = S.t; g.lead = false; u.ta = face;
      return [u.cx + G.nx * dir, u.cz + G.nz * dir];
    }
    let px = G.x + G.nx * dir * start, pz = G.z + G.nz * dir * start;
    g.at = null;
    if (g.storm && !turn) {
      const [aside, d] = stormPlace(u, start);
      clip(N, px, pz, G.x + G.nx * dir * d + G.tx * aside, G.z + G.nz * dir * d + G.tz * aside, WALL_CLEAR + 2);
      px = N.x; pz = N.z;
    } else if (!turn || fight) {
      // while a friend fights in the gate the next one stands a little behind him, the others in rows behind that
      const mid = turn && !contested(u.side, k), [c, row] = mid ? [0, 0] : waitSlot(u), back = start - QUEUE_BACK - (mid ? 0 : QUEUE_ROW * row + (c ? 0 : QUEUE_ROW));
      clip(N, px, pz, G.x + G.nx * dir * back + G.tx * c * QUEUE_SIDE, G.z + G.nz * dir * back + G.tz * c * QUEUE_SIDE, WALL_CLEAR + 2);
      px = N.x; pz = N.z;
      g.at = [c * QUEUE_SIDE, back];
    }
    // close to the gate he faces it and steps sideways into his place: turning the whole unit makes the men run circles round its middle
    u.ta = dep < 0 && hypot(u.cx - G.x, u.cz - G.z) < 80 ? face : atan2(px - u.cx, pz - u.cz);
    return [px, pz];
  }

  function autoTarget(u) {
    if (machine(u.T)) return boltTarget(u);
    let best = null, bd = S.land ? 1e9 : u.T.mis.range;
    for (const o of S.units) {
      if (o.side === u.side || !ready(o) || (o.engaged && !ledge(u, o))) continue; // from a ledge they shoot over their own men's heads
      let d = udist(u, o); if (S.land && d >= rangeTo(u, o)) continue; if (rides(o.T) && d < u.T.mis.range) d *= SHOOT_RIDERS; // by how much higher he stands (#229)
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  function evade(u, toFriends) {
    let threat = null, td = u.T.cls === 'skirm' ? SKIRM_EVADE : 42;
    for (const o of S.units) {
      if (o.side === u.side || !ready(o) || o.T.mis || ledge(u, o)) continue;
      const ns = nearestOf(o, u.mx, u.mz); if (!ns || (S.nav && blocked(S.nav, ns.x, ns.z, u.mx, u.mz)) || (S.land && overWater(S.land, ns.x, ns.z, u.mx, u.mz))) continue;
      const d = hypot(ns.x - u.mx, ns.z - u.mz);
      if (d < td) { td = d; threat = o; }
    }
    if (!threat) return;
    // on its way back already: it runs on, unless he now stands where it is heading. A new order every time would put the ranks back to where the men are, and it would never get away (#199)
    if (!toFriends && u.order.kind === 'move' && u.order.back && nearestMelee(u, u.order.x, u.order.z)[1] >= SKIRM_STAND) return;
    if (toFriends) {
      // fall back 25 m behind the nearest friendly unit (infantry first), on its far side from
      // the threat, so the chasers run into our line instead of chasing us round the field
      let fr = null, fd = 1e9;
      for (const o of S.units) {
        if (o.side !== u.side || o === u || !ready(o) || o.T.cls === 'cap') continue;
        const d = udist(u, o) * (o.T.cls === 'inf' ? 1 : 3);
        if (d < fd) { fd = d; fr = o; }
      }
      if (fr) {
        const bx = fr.mx - threat.mx, bz = fr.mz - threat.mz, bd = hypot(bx, bz) || 1;
        moveTo(u, fr.mx + bx / bd * 25, fr.mz + bz / bd * 25, undefined, true, { auto: true });
        return;
      }
    }
    const dx = u.mx - threat.mx, dz = u.mz - threat.mz, d = hypot(dx, dz) || 1;
    let x = u.mx + dx / d * 45, z = u.mz + dz / d * 45;
    if (S.nav) { [x, z] = thisSide(u, x, z); if (hypot(x - u.mx, z - u.mz) < 8) return; } // backed against a wall: stand
    if (S.land) { clipLand(S.land, u.mx, u.mz, x, z); x = S.land.x; z = S.land.z; if (hypot(x - u.mx, z - u.mz) < 8) return; } // or against a slope (#229)
    if (!toFriends && hypot(clampXY(x) - u.mx, clampXY(z) - u.mz) < 8) return; // or against the field edge
    moveTo(u, x, z, toFriends ? undefined : u.a, true, toFriends ? { auto: true } : { auto: true, back: true }); // the men turn and run, the line keeps its facing
  }

  // ---------- skirmisher volleys (#106) ----------
  /** The next volley: every man may throw once more, not all at the same instant. */
  function nextVolley(u) {
    u.volN++; u.volT = 0;
    for (const s of u.soldiers) if (s.alive) s.mcd = Math.max(s.mcd, 0) * 0.3 + rnd() * 1.2;
  }
  /** The nearest enemy unit of melee troops, by its nearest man to (x, z): [unit, metres]. */
  function nearestMelee(u, x, z) {
    let best = null, bd = 1e9;
    for (const o of S.units) {
      if (o.side === u.side || !ready(o) || o.T.mis || ledge(u, o)) continue;
      const ns = nearestOf(o, x, z); if (!ns || (S.nav && blocked(S.nav, ns.x, ns.z, x, z)) || (S.land && overWater(S.land, ns.x, ns.z, x, z))) continue;
      const d = hypot(ns.x - x, ns.z - z);
      if (d < bd) { bd = d; best = o; }
    }
    return [best, bd];
  }
  /** Fall back straight away from enemy unit `from`; skirmStep ends the run once the unit is out of range. */
  function withdraw(u, from) {
    // where to come back to: the attack in hand, or the ground the unit was holding
    if (!u.volPost) u.volPost = u.order.kind === 'attack' ? { target: u.order.target } : { x: u.mx, z: u.mz };
    nextVolley(u);
    const dx = u.mx - from.mx, dz = u.mz - from.mz, d = hypot(dx, dz) || 1;
    let x = u.mx + dx / d * VOLLEY_BACK, z = u.mz + dz / d * VOLLEY_BACK;
    if (S.nav) [x, z] = thisSide(u, x, z);
    if (S.land) { clipLand(S.land, u.mx, u.mz, x, z); x = S.land.x; z = S.land.z; }
    if (hypot(clampXY(x) - u.mx, clampXY(z) - u.mz) < 8) return; // backed against the field edge: stand and throw
    // the men turn and run; the line itself keeps its facing, because wheeling 46 m of line about takes too long
    moveTo(u, x, z, u.a, true, { auto: true, volley: 'back', from });
  }
  /** Troops who shoot and run: foot that chases them never catches them. Archers do so only when a player has told them to (#199). */
  const kiting = u => !!u.T.mis && !machine(u.T) && u.skirmish && !u.engaged && unitAmmo(u) > 0;
  /** Every 0.4 s for skirmishers in skirmish mode with javelins left, out of melee. */
  function skirmStep(u) {
    const o = u.order;
    if (o.kind === 'move' && o.volley === 'back') {
      const near = nearestMelee(u, u.mx, u.mz)[1];
      // out of range of the unit they threw at, and nobody on their heels: stop, then come forward
      if (near > SKIRM_EVADE && (!ready(o.from) || udist(u, o.from) > u.T.mis.range + VOLLEY_CLEAR)) {
        u.order = { kind: 'hold' }; u.cx = u.mx; u.cz = u.mz; settle(u); u.moving = false; u.running = u.runToggle && u.F.run;
        return;
      }
      // still falling back: keep going, unless the enemy now stands where we are heading
      const [e, d] = nearestMelee(u, o.x, o.z);
      if (e && d < SKIRM_STAND && near < SKIRM_EVADE) withdraw(u, e);
      return;
    }
    const [threat, td] = nearestMelee(u, u.mx, u.mz);
    if (threat && td < (u.volT > 0 || threat.T.mounted ? SKIRM_EVADE : SKIRM_STAND)) { withdraw(u, threat); return; }
    if (u.volT > 0) {
      if (u.volT < VOLLEY_MAX && u.soldiers.some(s => s.alive && s.ammo > 0 && s.volN !== u.volN)) return;
      const tg = u.fireTarget0 && active(u.fireTarget0) ? u.fireTarget0 : threat;
      if (tg && !ledge(u, tg)) withdraw(u, tg); else nextVolley(u); // on a ledge they stay and throw the next one
      return;
    }
    // reset: come forward for the next volley, unless an enemy is already in range or the way is closed
    if (o.kind !== 'hold' || !u.volPost || !u.fireAtWill && !u.volPost.target || autoTarget(u)) return;
    const post = u.volPost, R = u.T.mis.range;
    if (post.target) {
      if (ready(post.target)) { u.order = { kind: 'attack', target: post.target }; u.pursueT = 0; } else u.volPost = null;
      return;
    }
    let near = null, nd = R + 40, x = post.x, z = post.z;
    for (const e of S.units) {
      if (e.side === u.side || !ready(e) || e.engaged) continue;
      const d = hypot(e.mx - post.x, e.mz - post.z); if (d < nd) { nd = d; near = e; }
    }
    if (near) { const k = R * 0.85 / (nd || 1); x = near.mx + (post.x - near.mx) * k; z = near.mz + (post.z - near.mz) * k; }
    if (nearestMelee(u, x, z)[1] < SKIRM_EVADE + 5 || hypot(x - u.mx, z - u.mz) < 4) return;
    moveTo(u, x, z, near ? atan2(near.mx - x, near.mz - z) : u.a, true, { auto: true, volley: 'forward' });
  }

  function holdLine(u, dt, speed) {
    // Formed melee (issue #3): move the whole formation along its facing so the front rank stands
    // just inside weapon reach of the enemy men it is fighting to its front. Men fight from their
    // slots, so the contact line stays a line. Only frontal fights count; a fight on a flank or in
    // the rear does not drag the formation round. Give-ground rules (#4) can move this line back
    // as a whole by raising the standoff.
    if (u.pfN < 1) return;
    const standoff = Math.max(u.T.rad + u.pfR + 0.1, u.T.reach * 0.85);
    const gap = u.pfL - (halfDepth(u) + standoff);
    let st = 0;
    // give ground (#4): a losing line steps back as a whole, still facing the enemy, as long as the
    // enemy front keeps pressing; the winner's line closes at `speed` and follows it
    // In a pass it steps back only as far as he comes after it: half a metre out of his reach, before a man who keeps his place, two lines stood and looked at each other for minutes
    if (u.give > 0 && !u.firm && gap < (u.room > 0 || (S.land && S.land.wet) ? 0.05 : 0.5)) st = -u.give * dt;
    else if (gap > 0.05) st = Math.min(gap, speed * dt);
    else if (gap < -0.3 && u.T.cls !== 'cav' && !u.firm && !(u.pent && S.stand[u.host])) st = Math.max(gap + 0.3, -0.25 * dt); // crowded: ease back (line cavalry holds where its charge carried it, #87)
    // who holds the bank does not follow him into the water (#229): one step more and his own front rank would stand in it
    if (st > 0 && S.land && S.land.wet && u.order.kind === 'hold' && u.wade < 0.25) { const k = halfDepth(u) + 1; if (wetAt(S.land, u.cx + sin(u.a) * k, u.cz + cos(u.a) * k)) st = 0; }
    // the computer's standing units keep to their place and do not follow an enemy who gives ground (#301)
    if (u.post && st > 0 && (u.cx - u.post.x) * sin(u.a) + (u.cz - u.post.z) * cos(u.a) > u.post.slack) st = 0;
    if (st) { const ox = u.cx, oz = u.cz; u.cx += sin(u.a) * st; u.cz += cos(u.a) * st; if (S.nav) keepAnchor(u, ox, oz); if (S.land) footing(u, ox, oz); }
  }
  /** Does u storm a gate it stands in, with only a few of its front rank in contact? Then it presses on past them, or two men at the corners would stop every unit in the mouth of the gate (#315). One that still waits for room fights from where it stands. */
  const surging = u => !!S.nav && S.t - u.pressT < STORM_PRESS && u.pContactN < u.curFiles * THIN && (!u.gate || ((u.gate.on || u.gate.call) && !u.gate.out)) && S.nav.gates.some(g => Math.abs(gateDepth(g, u.cx, u.cz)) < GATE_BUSY && Math.abs(gateSide(g, u.cx, u.cz)) < g.width / 2);
  function giveCharge(u, seconds) { for (const s of u.soldiers) if (s.alive && s.state !== 'rout') s.chg = seconds; }
  /** A unit that runs into a gate the enemy holds charges him there, also when it was sent to a place behind him and not at him (#315). */
  function stormCharge(u) {
    if (S.t - u.stormT > STORM_CHARGE || !u.running || u.charged || u.engaged || !(u.F.chg > 0)) return;
    for (const o of S.units) {
      if (o.side === u.side || !ready(o)) continue;
      const ns = nearestOf(o, u.cx, u.cz);
      if (!ns || hypot(ns.x - u.cx, ns.z - u.cz) - halfDepth(u) >= 12 || blocked(S.nav, u.cx, u.cz, ns.x, ns.z)) continue;
      u.charged = true; u.surged = false;
      giveCharge(u, u.T.cls === 'cav' ? CAV_CHARGE_WINDOW : STORM_CHARGE);
      return;
    }
  }
  function unitStep(u, dt) {
    const T = u.T;
    if (u.fireTarget) u.fireTarget0 = u.fireTarget; // the last unit shot at: skirmishers fall back from it (#106)
    u.fireTarget = null;
    if (u.state !== 'ready') { if (u.state === 'routing') u.routT += dt; return; }
    if (u.pFightN > 0) { u.engaged = true; u.noFightT = 0; } else { u.noFightT += dt; if (u.noFightT > 1) { u.engaged = false; if (u.noFightT > 3) u.charged = false; } }
    // line cavalry tires in a static melee (only cav takes the penalty); the general's guard counts
    // its melee time too, to know when to pull out (#144)
    if (T.cls === 'cav' || T.cls === 'cap' || rides(T)) u.meleeT = u.engaged ? u.meleeT + dt : Math.max(0, u.meleeT - 2 * dt);

    u.skT -= dt;
    if (u.skT <= 0) { u.skT = 0.4; if (T.mis && u.skirmish && !u.engaged && (u.volT > 0 || unitAmmo(u) > 0)) { if (T.cls === 'skirm') skirmStep(u); else if (!rides(T)) evade(u); } }
    if (u.volT > 0) u.volT += dt;

    if (u.engaged && S.t - u.pressT < STORM_PRESS) u.pressT = S.t;
    if (S.land && (S.tick + u.id) % 10 === 0) { fitLand(u); lookPass(u); }
    u.stale = u.engaged && !u.pContactN ? u.stale + dt : 0;
    if (u.wide && !u.gate && !u.engaged && !inGateway(u)) { u.files = u.wide; u.wide = 0; assignSlots(u, true); } // through the gate: form up again (#301)
    if (u.order.resume && ((!u.engaged && u.noFightT > 1.5) || surging(u))) u.order = u.order.resume; // the fight at the gate is over: on through it (#301)
    const o = u.order;
    u.paced = false;
    if (rides(T) && u.mark && !u.engaged && o.kind === 'attack' && unitAmmo(u) <= 0) { u.mark = null; halt(u); return; } // the last arrow is gone: the hunt is over, and nobody charges for it (#359)
    // Told not to shoot, or to guard, they keep their place like everybody else. Otherwise a last unit that may not shoot would ride away without end.
    if (rides(T) && u.skirmish && !u.engaged && o.kind !== 'move' && unitAmmo(u) > 0 && (o.kind === 'attack' || (u.fireAtWill && !u.guard))) rideOn(u, dt);
    else if (o.kind === 'move') {
      if (u.engaged && !(o.disengage && S.t < o.disengage) && !surging(u)) halt(u, S.nav && pressing(u, o.x, o.z) ? o : undefined);
      else {
        if (rides(T) && u.fireAtWill && !u.engaged && unitAmmo(u) > 0) { u.fireTarget = rideTarget(u); u.paced = !!u.fireTarget; } // also on the way (#359)
        moveAnchor(u, o.x, o.z, dt, false);
        if (S.nav) stormCharge(u);
        if (S.nav && (u.gate ? !u.gate.on : u.wait && u.wait.tick === S.tick) && !u.moving && T.mis && u.fireAtWill && !u.engaged && unitAmmo(u) > 0) { // he waits for the gate: he may as well shoot (#301)
          const tg = autoTarget(u);
          if (tg) { face(u, tg); u.fireTarget = tg; }
        }
      }
    } else if (o.kind === 'attack') {
      const tg = o.target;
      let drop = !active(tg);
      if (!drop && tg.state === 'routing') { u.pursueT += dt; if (u.pursueT > (T.mis || u.guard ? 0 : T.cls === 'cav' ? 15 : 6)) drop = true; }
      if (drop) halt(u);
      else {
        if (tg.state !== 'routing') u.pursueT = 0;
        const useMissile = T.mis && !u.engaged && unitAmmo(u) > 0;
        if (useMissile) {
          const d = udist(u, tg), R = rangeTo(u, tg);
          if (d > (u.rested > 0 ? R : R * 0.92)) { const k = (d - R * 0.82) / d; moveAnchor(u, u.cx + (tg.mx - u.cx) * k, u.cz + (tg.mz - u.cz) * k, dt, true); }
          else u.moving = false;
          face(u, tg);
          if (!u.moving) u.fireTarget = tg;
          if (machine(T) && !u.moving && S.t >= u.aimT) { u.aimT = S.t + 0.5; u.masked = !sees(u, tg); }
        } else {
          const ns = nearestOf(tg, u.cx, u.cz);
          if (ns) {
            const dx = ns.x - u.cx, dz = ns.z - u.cz, dd = hypot(dx, dz) || 1;
            if (u.pContactN < 2) {
              // close in: stop the anchor so the front rank meets the enemy
              const stand = halfDepth(u) + T.reach * 0.6;
              u.ta = atan2(dx, dz);
              const wall = (S.nav && blocked(S.nav, u.cx, u.cz, ns.x, ns.z)) || (S.land && overWater(S.land, u.cx, u.cz, ns.x, ns.z)); // no charge through a wall (#301) or deep water (#229)
              if (((dd < 45 && !wall) || T.cls === 'cav') && u.F.run) u.running = true;
              if (wall) moveAnchor(u, ns.x, ns.z, dt, true);
              else moveAnchor(u, ns.x - dx / dd * stand, ns.z - dz / dd * stand, dt, true, ns);
              if (!wall && dd - halfDepth(u) < 12 && u.running && !u.charged && u.F.chg > 0 && !(S.land && wetAt(S.land, u.cx, u.cz))) {
                u.charged = true; u.surged = false;
                // line cavalry keeps its charge longer, so riders who wheel round the end of the line
                // they hit still arrive at the gallop (#87)
                giveCharge(u, T.cls === 'cav' ? CAV_CHARGE_WINDOW : S.t - u.stormT < STORM_CHARGE ? STORM_CHARGE : 2.5);
              }
            } else {
              // in contact: hold the line at weapon reach of the enemy front
              u.moving = false;
              if (u.surgeA > 0) {
                // charge surge (#87): the formation drives on into the target with its riders
                const st = Math.min(u.surgeA, (2 + T.run * 0.5) * dt);
                const ox = u.cx, oz = u.cz;
                u.cx += sin(u.a) * st; u.cz += cos(u.a) * st; u.surgeA -= st;
                if (S.nav) keepAnchor(u, ox, oz);
                if (S.land) footing(u, ox, oz);
              } else holdLine(u, dt, 0.6);
            }
          }
        }
      }
    } else if (o.kind === 'siege') siege.work(u, dt); // at a gate or an engine (#373)
    else {
      u.moving = false;
      if (u.engaged) holdLine(u, dt, u.guard ? 0.3 : 0.6);
      if (T.mis && u.fireAtWill && !u.engaged && unitAmmo(u) > 0) {
        const tg = autoTarget(u);
        if (tg) { face(u, tg); u.fireTarget = tg; }
      }
    }
    if (rides(T)) whistle(u);
    if (machine(T) && !rests(u, dt)) return;
    u.a = turn(u.a, u.ta, dt * (T.mounted ? 1.6 : 0.9) * (u.form === 'testudo' ? 0.5 : u.form === 'phalanx' ? PHX_TURN : 1));
  }

  // ---------- soldier logic ----------
  function kill(e, by) {
    if (--e.hp > 0) return;
    e.alive = false; e.dieT = S.t; e.dieDir = rnd() < 0.5 ? 1 : -1;
    const u = e.u; u.n--; u.killed++; u.recent += 1;
    if (!u.dirty) { u.dirty = true; u.closeT = u.T.mounted ? 0 : closeUpDelay(discipline(u.T)); }
    if (by) { by.kills++; by.recentK += 1; }
    S.dead.push(e);
    if (e.isCap && !S.capDead[u.host]) {
      // the general's death shocks the whole army, once; an officer's death does not (#43)
      S.capDead[u.host] = true;
      for (const o of S.units) if (o.host === u.host) o.capShock = 6;
      event(e.side, `${generalName(u.host)} is dead`, 'cap');
      if (namedForGeneral(u)) u.name = guardName(u.host);
    }
    if (e === u.capSoldier && u === S.captain[u.host]) bannerFalls(u, e);
  }

  /** Where (x, z) lies seen from unit f's facing, from its centre: 1 straight ahead, -1 straight behind. */
  function unitDot(f, x, z) { const dx = x - f.mx, dz = z - f.mz, d = hypot(dx, dz) || 1; return (dx * sin(f.a) + dz * cos(f.a)) / d; }

  /** Flank pressure on unit u. A phalanx feels it more (#276). */
  function press(u, n) { u.flank += u.form === 'phalanx' ? n * PHX_FLANK : n; }

  function strike(s, e, counter = 1) {
    const u = s.u, T = u.T, E = e.u.T, Fa = u.F, Fd = e.u.F;
    const dx = s.x - e.x, dz = s.z - e.z, d = hypot(dx, dz) || 1;
    const dotS = (dx * sin(e.a) + dz * cos(e.a)) / d;      // vs the soldier's own facing (shield)
    // vs the target unit's facing (flank/rear). Riders fight loose, so for a mounted target it is
    // judged unit to unit, from where the striker's unit stands (#87): foot that riders have charged
    // into are in front of them even when some of those men end up behind a rider.
    const dotU = E.mounted || (S.land && e.u.pent) ? unitDot(e.u, u.mx, u.mz) : (dx * sin(e.u.a) + dz * cos(e.u.a)) / d;
    const charging = s.chg > 0 && !(S.land && wetAt(S.land, s.x, s.z)) && !(S.siege && siege.rubble(s.x, s.z)); // nobody charges through a ford (#229) or over rubble (#373)
    // a mounted charge lands by where it hits: harder in the flank and rear, blunted by a braced
    // front, heavy against light rider against rider (#18)
    const mc = charging && T.cls === 'cav' && e.state !== 'rout'
      ? mountedChargeFactor(dotU, e.u.form, e.u.guard, !!E.mis || e.u.loose, !!E.mounted, T.weight, E.weight) : null;
    const points = phalanxFront(e.u.form, dotU, dotS) && e.state !== 'rout' && !(e.down > 0); // he runs onto the points of a phalanx (#276)
    // high ground: on real ground unit against unit (#229), on the made-up field man against man
    const up = S.land ? above(u, e.u) : 0, hc = S.land ? highCharge(up) : 1;
    let atk = T.atk + Fa.atk + (charging && !(points && !mc) ? T.chg * Fa.chg * (mc ? mc[0] : 1) * hc : 0);
    if (S.land) atk += highMelee(up) - CROWD_ATK * u.crowd;
    else atk += Math.max(-2, Math.min(2, (H(s.x, s.z) - H(e.x, e.z)) * 0.5));
    if (T.cls === 'cav') atk -= cavBogPenalty(u.meleeT)[0];
    let def;
    if (e.state === 'rout' || e.down > 0) def = E.arm * 0.5; // a fleeing or knocked-down man cannot parry (#87)
    else {
      def = E.dsk + E.arm + Fd.def + (dotS > 0.2 ? E.shd : 0) + (points ? PHX_FRONT : 0);
      if (dotU < -0.4) { def -= E.dsk * 0.7; press(e.u, 1.5); } else if (dotU < 0.2) press(e.u, 0.5);
      if (E.cls === 'cav') def -= cavBogPenalty(e.u.meleeT)[1];
      def -= FORD_DEF * e.u.wade; // a unit that is partly in a ford has no firm footing and no line (#229). 0 without water
      def -= wearyLoss(e.u.weary); // the guard of men in iron sinks in a long fight (#359). 0 for everybody else
      def -= CROWD_DEF * e.u.crowd; // nor can he step aside in the crush of a pass (#229). 0 without real ground
    }
    // a charge on foot against foot lands at once and hard; every blow after it is the slow grind of the line (#326)
    const shock = charging && !T.mounted && !E.mounted && !points && e.state !== 'rout' ? footShock(T.chg * Fa.chg * hc, E.arm, dotU, e.u.form, e.u.guard) : 0;
    const p = Math.max(0.05, Math.min(0.92, 0.5 + (atk - def) * 0.035)) * S.kMelee * (mc ? mc[2] : 1) * counter
      * Math.max(shock, meleePace(!!T.mounted, !!E.mounted, charging, dotU, counter)) // the pace of melee (#123)
      * (T.cls === 'cav' && e.state === 'rout' ? 3 : 1) // riders cut down fleeing men (#18)
      * u.K.hit * e.u.K.hurt; // better arms and armor (#359)
    if (charging) {
      const kb = (T.mounted ? (T.weight === 'heavy' ? 3.6 : 3) : 1.6) * (mc ? mc[1] : points ? 0 : 1);
      e.vx -= dx / d * kb; e.vz -= dz / d * kb; s.chg = 0;
      if (T.mounted && e.state !== 'rout' && !points) press(e.u, mc && mc[0] > 1 && !E.mounted ? chargeShock(T.weight) : mc && mc[0] < 1 ? 0.3 : 1);
    }
    u.lastContact = S.t; e.u.lastContact = S.t;
    // the charge surge (#87): the rider drives on into the target instead of stopping at its front
    const sg = mc && !E.mounted ? chargeSurge(dotU, e.u.form, e.u.guard, !!E.mis || e.u.loose, false) : null;
    if (sg && sg[0] > 0) {
      const dep = sg[0] * (T.weight === 'heavy' ? SURGE_HEAVY : 1) * hc;
      const sv = hypot(s.vx, s.vz);
      // along the rider's own run if he is still moving, otherwise straight at the man he hit
      if (sv > 1.5) { s.sdx = s.vx / sv; s.sdz = s.vz / sv; } else { s.sdx = -dx / d; s.sdz = -dz / d; }
      s.surge = s.surge0 = dep; s.kd = sg[1]; s.surgeId = ++S.surgeSeq;
      if (!u.surged) { u.surged = true; u.surgeA = dep; } // the formation follows its first riders in
    }
    if (rnd() < p) kill(e, u);
    else if (sg && e.alive && !(e.down > 0) && rnd() < sg[1]) knockDown(e, s);
    // riders who charge a braced front meet the points: the man charged strikes back at once
    if (mc && mc[3] > 0 && s.alive && e.alive && e.state !== 'rout') strike(e, s, mc[3]);
  }

  /**
   * A charging rider knocks foot soldier e off his feet (#87): he is thrown clear of the horse, lies
   * on the ground for a moment (`down`, seconds) unable to fight or parry, may be trampled, and his
   * unit feels it as flank pressure.
   */
  function knockDown(e, s) {
    const dx = e.x - s.x, dz = e.z - s.z, d = hypot(dx, dz) || 1;
    const kb = s.u.T.weight === 'heavy' ? 3.6 : 3;
    e.vx += dx / d * kb + s.sdx * 1.5; e.vz += dz / d * kb + s.sdz * 1.5;
    e.down = (SURGE_DOWN + rnd() * SURGE_DOWN_RND) * (inIron(e.u.T) && s.u.T.weight === 'heavy' ? IRON_UP : 1); e.state = 'form'; e.target = null;
    press(e.u, 0.5);
    const T = s.u.T, E = e.u.T;
    // trampled: the rider's charge strike against the man's armour alone. The horse does it, so better arms do not count (#359)
    const p = Math.max(0.05, Math.min(0.92, 0.5 + (T.atk + T.chg - E.arm) * 0.035)) * S.kMelee * e.u.K.hurt;
    s.u.lastContact = S.t; e.u.lastContact = S.t;
    if (rnd() < p) kill(e, s.u);
  }

  function shoot(s, tg, call) {
    const M = s.u.T.mis, t0 = randomAlive(tg); if (!t0) return;
    const d = hypot(t0.x - s.x, t0.z - s.z);
    if (d > (S.land ? rangeTo(s.u, tg) : M.range) * 1.05) return;
    if (M.kind === 2 && !lineClear(s.u, s.x, s.z, t0.x, t0.z)) return;
    s.ammo--;
    const spread = (M.kind === 0 ? 0.9 + d * 0.028 : 0.5 + d * 0.022) * (M.riding && s.u.moving ? RIDE_SPREAD : 1);
    const lead = d / M.hs * (rides(tg.T) && !M.riding ? RIDE_LEAD : 0.6); // men on foot aim well ahead of horse archers (#359)
    const ax = t0.x + t0.vx * lead + gauss() * spread, az = t0.z + t0.vz * lead + gauss() * spread;
    const sy = H(s.x, s.z) + 1.5, ty = H(ax, az) + (M.kind === 2 ? BOLT_AIM : 0.3);
    const dx = ax - s.x, dz = az - s.z, dh = hypot(dx, dz) || 1, tf = dh / M.hs;
    const vy = (ty - sy + 0.5 * G * tf * tf) / tf;
    S.proj.push({ x: s.x, y: sy, z: s.z, vx: dx / tf, vy, vz: dz / tf, kind: M.kind, u: s.u, atk: M.atk, ap: M.ap, tested: false, low: vy < 0 && H(s.x, s.z) - H(ax, az) > HIGH_SHOT, life: tf + 2 });
    if (M.riding) { s.shotA = atan2(dx, dz); s.shotT = S.t; if (call) S.proj[S.proj.length - 1].whistle = true; } // the horse goes on as it went, he turns in the saddle
    else s.a = atan2(dx, dz);
  }

  /** One man at his machine, `d` metres from his place (#359). He winds it as long as it rests on the ground, also when there is nobody to shoot at, and waits while a friend is in the way. */
  function boltStep(s, u, d, dt) {
    if (u.rested < 1 || s.ammo <= 0 || d >= 3) return;
    s.mcd -= dt;
    if (s.mcd > 0) return;
    if (!u.fireTarget) { s.mcd = s.phase * 0.2; return; } // wound and ready. Not all of them shoot in the same instant
    const am = s.ammo;
    shoot(s, u.fireTarget);
    s.mcd = s.ammo < am ? u.T.mis.reload * (0.85 + rnd() * 0.3) : 0.4 + rnd() * 0.4;
  }
  /** What the ground under a man leaves of his speed on real ground: he climbs a steep slope, wades a ford or swims deep water (#229). */
  function footPace(s) {
    const L = S.land, k = pointAt(L, s.x, s.z), wet = L.wet ? L.wet[k] : 0;
    return wet === 2 ? SWIM : L.steep[k] ? SCRAMBLE : wet ? FORD_PACE : 1;
  }
  function soldierStep(s, dt) {
    const u = s.u, T = u.T;
    let dvx = 0, dvz = 0, faceA = null;
    s.lunge = Math.max(0, s.lunge - dt * 2.5);
    if (S.land) s.lost = false;
    if (s.chg > 0) s.chg -= dt;

    if (s.state === 'rout') {
      const tz = s.side === 0 ? -HALF - 20 : HALF + 20;
      let gx = s.fleeX, gz = tz;
      if (S.siege) { const f = siege.flee(s, gx, gz); if (f) { gx = f.x; gz = f.z; } } // the gate to his home is shut (#373)
      if (S.nav && steer(s, gx, gz)) { gx = s.hx; gz = s.hz; }
      const dx = gx - s.x, dz = gz - s.z, d = hypot(dx, dz) || 1, sp = T.run * 0.92;
      dvx = dx / d * sp; dvz = dz / d * sp; faceA = atan2(dvx, dvz);
      if (Math.abs(s.z) > HALF || (S.siege && Math.abs(s.x) > HALF)) { s.alive = false; s.fled = true; u.n--; u.fled++; S.dead.push(s); return; }
    } else if (s.down > 0) {
      // knocked down by a charging rider (#87): on the ground, not fighting, until he gets up
      s.down = Math.max(0, s.down - dt); s.state = 'form'; s.target = null;
    } else {
      // --- who is in reach? ---
      s.chk -= dt;
      const dis = u.order.disengage && S.t < u.order.disengage;
      if (s.chk <= 0) {
        s.chk = 0.2 + rnd() * 0.15;
        s.wrap = false; s.chasing = false;
        let e = null;
        if (!dis) {
          if (T.mounted) {
            // riders fight loose: anyone within a horse's length or so
            e = nearestEnemy(s, s.chg > 0 ? 6 : (u.guard ? 1.9 : 2.5) + 0.8, false);
            if (!e && T.cls === 'cav' && !u.guard && (u.engaged || u.order.kind === 'attack')) {
              // riders fold round a flank (#87): a rider with no one in reach who sees the side or
              // rear of an enemy foot unit near him rides in on it, so the riders who overlap the
              // flank they charged wheel onto its rear instead of sitting idle. A formed front is not
              // ridden at this way.
              const w = nearestEnemy(s, RIDER_FOLD_R, false);
              if (w && !w.u.T.mounted && (u.engaged || u.order.target === w.u)) {
                const dx = s.x - w.x, dz = s.z - w.z, d = hypot(dx, dz) || 1;
                if ((dx * sin(w.u.a) + dz * cos(w.u.a)) / d < 0.2) { e = w; s.wrap = true; }
              }
            }
          } else {
            // Foot soldiers keep their place in the line (issue #3): a man fights only an enemy
            // within his weapon reach plus a short step out of his slot. Only the front rank runs
            // in to deliver a charge.
            if (s.chg > 0 && s.rank === 0) e = nearestEnemy(s, 4, false);
            if (!e) e = enemyInReach(s, stepOut(u));
            if (!e && !u.guard && u.form !== 'phalanx') {
              // Men who find an enemy's side or rear in front of them close in on it: the end files
              // of an overlapping line fold round the enemy's flank, and a unit that hits a flank
              // swarms it. A formed enemy front is only fought from the line.
              const w = nearestEnemy(s, 6, false);
              if (w && (u.engaged || (u.order.kind === 'attack' && u.order.target === w.u))) {
                const dx = s.x - w.x, dz = s.z - w.z, d = hypot(dx, dz) || 1;
                if ((dx * sin(w.u.a) + dz * cos(w.u.a)) / d < 0.2) { e = w; s.wrap = true; }
              }
            }
          }
          if (!e && !u.guard && u.form !== 'phalanx' && (S.t - u.lastContact < 7 || (T.cls === 'cav' && u.order.kind === 'attack' && u.order.target.state === 'routing'))) {
            // pursuit: line cavalry sent after a routing unit cuts down the fleeing men it rides into (#18)
            e = nearestEnemy(s, T.mounted ? 25 : 12, true); if (e) s.chasing = true;
          }
          if (!e && !u.guard && S.units.some(o => o.T.elite)) {
            const w = nearestEnemy(s, LAST_NEAR, false);
            if (w && lastFew(u, w.u)) { e = w; s.chasing = true; } // nobody keeps his rank for the last men (#359)
          }
        }
        if (e) { s.target = e; s.state = 'fight'; }
        else { s.state = 'form'; s.target = null; }
      }
      const p = s.job ? siege.place(s) : slotPos(u, s); // at the ram or in the ranks (#373)
      if (S.nav) { clip(S.nav, u.cx, u.cz, p[0], p[1]); p[0] = S.nav.x; p[1] = S.nav.z; } // no place in the ranks on the far side of a wall
      if (S.land) { clipLand(S.land, u.cx, u.cz, p[0], p[1]); p[0] = S.land.x; p[1] = S.land.z; } // nor on steep ground (#229)
      if (s.state === 'fight' && s.target && s.target.alive) {
        const e = s.target, dx = e.x - s.x, dz = e.z - s.z, d = hypot(dx, dz) || 0.01;
        const want = atan2(dx, dz);
        // men turn quickly within their front arc, slowly to face an attack from flank or rear
        faceA = Math.abs(angDiff(u.a, want)) < 1.75 || s.chasing ? want : null;
        if (faceA === null) s.a = turn(s.a, want, dt * 0.7);
        // a line giving ground (#4) keeps the men fighting to its front close to their slots, so the
        // whole front steps back; men turned to face a flank or rear attack keep their usual step
        const giving = u.give > 0 && dx * sin(u.a) + dz * cos(u.a) > 0.5 * d;
        const leash = s.chasing ? 60 : s.wrap ? (T.mounted ? RIDER_FOLD_LEASH : 5) : T.mounted ? (s.chg > 0 ? 5 : u.guard ? 1.1 : 1.8)
          : (s.chg > 0 && s.rank === 0) ? 3 : giving ? Math.min(0.3, stepOut(u)) : stepOut(u);
        const reach = reachTo(s, e), stand = reach * 0.82;
        let gx = e.x - dx / d * stand, gz = e.z - dz / d * stand;
        const lx = gx - p[0], lz = gz - p[1], ld = hypot(lx, lz);
        if (ld > leash) { gx = p[0] + lx / ld * leash; gz = p[1] + lz / ld * leash; }
        const mx = gx - s.x, mz = gz - s.z, md = hypot(mx, mz);
        // riders chasing a fleeing man match his speed instead of trailing just out of reach (#18)
        const lead = s.chasing && T.cls === 'cav' ? hypot(e.vx, e.vz) : 0;
        if (md > 0.08) { const sp = Math.min((s.chg > 0 || s.chasing) ? T.run : T.walk * 1.25, md * 3 + lead); dvx = mx / md * sp; dvz = mz / md * sp; }
        if (d <= reach && !(S.nav && blocked(S.nav, s.x, s.z, e.x, e.z))) {
          u.contactN++;
          s.cd -= dt;
          if (s.cd <= 0) { strike(s, e); s.cd = 1.2 + rnd() * 0.9; s.lunge = 1; }
        }
        u.fightN++; u.tgx += e.x; u.tgz += e.z;
        if (!s.chasing && !s.wrap) {
          // a fight to the front of the line: where is the enemy front, measured along our facing?
          const fx = sin(u.a), fz = cos(u.a);
          if (dx * fx + dz * fz > 0.5 * d) { u.fN++; u.fL += (e.x - u.cx) * fx + (e.z - u.cz) * fz; u.fR += e.rad; }
        }
      } else {
        s.state = 'form'; s.target = null;
        let dx = p[0] - s.x, dz = p[1] - s.z, d = hypot(dx, dz);
        u.lagSum += d; u.lagN++;
        if (S.land) s.lost = d > LOST;
        if (S.nav && steer(s, p[0], p[1])) { dx = s.hx - s.x; dz = s.hz - s.z; d = hypot(dx, dz) || 0.01; } // his place is behind a wall: round by the gate
        // drilled men step into a gap faster than a crowd does (#70)
        const base = (u.moving ? (u.running ? T.run : T.walk) : T.walk * (T.mounted ? 1 : 0.7 + 0.5 * discipline(T))) * u.F.speed;
        if (d > 0.08) { const sp = Math.min(Math.max(base * 1.35, T.walk * 0.6), d * 2.2 + (u.moving ? base * 0.6 : 0)); dvx = dx / d * sp; dvz = dz / d * sp; }
        faceA = (d > 1.2 && hypot(dvx, dvz) > 0.6) ? atan2(dvx, dvz) : u.a + s.strayX * 0.8 * disorder(u);
        if (u.shotBy && S.t - u.shotT < 2 && !T.mounted && !u.moving && d <= 1.2) faceA = atan2(u.shotBy.mx - s.x, u.shotBy.mz - s.z); // shields to the horse archers (#359)
        if (machine(T)) boltStep(s, u, d, dt);
        else if (u.fireTarget && s.ammo > 0) {
          s.mcd -= dt;
          // one javelin a man per volley in skirmish mode (#106)
          const volley = T.cls === 'skirm' && u.skirmish;
          if (s.mcd <= 0 && (d < 3 || (d < 15 && rides(T))) && !(volley && s.volN === u.volN)) {
            const am = s.ammo;
            shoot(s, u.fireTarget); s.mcd = T.mis.reload * (0.75 + rnd() * 0.5); faceA = s.a;
            if (volley && s.ammo < am) { s.volN = u.volN; if (!(u.volT > 0)) u.volT = dt; }
          }
        }
      }
      if (s.surge > 0) {
        // charge surge (#87): the rider drives on along his charge, slowing as the surge runs out,
        // and knocks down the men in his path. Each man knocked down costs a little of the surge;
        // a man who keeps his feet stops the horse sooner.
        const sp = 2 + T.run * 0.5 * (s.surge / s.surge0);
        dvx = s.sdx * sp; dvz = s.sdz * sp; faceA = atan2(s.sdx, s.sdz);
        s.surge -= sp * dt;
        query(s.x + s.sdx * 0.9, s.z + s.sdz * 0.9, 1.6, o => {
          if (s.surge <= 0 || o.side === s.side || !o.alive || o.state === 'rout' || o.u.T.mounted || o.down > 0 || o.kdBy === s.surgeId) return;
          if (S.nav && blocked(S.nav, s.x, s.z, o.x, o.z)) return;
          const ox = o.x - s.x, oz = o.z - s.z;
          if (ox * s.sdx + oz * s.sdz <= 0 || ox * ox + oz * oz > sq(s.rad + o.rad + 0.35)) return;
          o.kdBy = s.surgeId;
          if (rnd() < s.kd) { s.surge -= SURGE_KNOCK_COST; knockDown(o, s); } else s.surge -= SURGE_BLOCK_COST;
        });
      }
    }

    if (S.land && !(s.surge > 0)) {
      const v = hypot(dvx, dvz); // slope changes speed (#229)
      if (v > 0.01) { const f = slopePace(gradeAt(S.land, s.x, s.z, dvx / v, dvz / v)) * footPace(s); dvx *= f; dvz *= f; }
    }
    if (S.siege && siege.rubble(s.x, s.z)) { dvx *= RUBBLE_PACE; dvz *= RUBBLE_PACE; }
    const k = Math.min(1, dt * 7);
    s.vx += (dvx - s.vx) * k; s.vz += (dvz - s.vz) * k;
    s.x += s.vx * dt; s.z += s.vz * dt;
    if (s.state !== 'rout') { s.x = Math.max(-HALF + 2, Math.min(HALF - 2, s.x)); s.z = Math.max(-HALF + 2, Math.min(HALF - 2, s.z)); }
    if (faceA !== null) s.a = turn(s.a, faceA, dt * 5);
  }

  function separate() {
    for (const s of S.soldiers) {
      if (!s.alive) continue;
      let px = 0, pz = 0;
      const r0 = s.rad * 2 + 0.05;
      query(s.x, s.z, r0 + 1, o => {
        if (o === s || !o.alive) return;
        // a horse rides over a man on the ground (#87)
        if ((s.down > 0 && o.u.T.mounted) || (o.down > 0 && s.u.T.mounted)) return;
        const R = s.rad + o.rad, dx = s.x - o.x, dz = s.z - o.z, d2 = dx * dx + dz * dz;
        if (d2 < R * R) {
          if (d2 < 1e-6) { px += rnd() - 0.5; pz += rnd() - 0.5; }
          else {
            // a rider in a charge surge shoulders foot aside and is barely slowed by them (#87)
            const w = o.surge > 0 && o.rad > s.rad ? 2.5 : s.surge > 0 && s.rad > o.rad ? 0.15 : o.rad > s.rad ? 1.4 : s.rad > o.rad ? 0.5 : 1;
            const d = Math.sqrt(d2), f = (R - d) / d * w;
            px += dx * f; pz += dz * f;
          }
        }
      });
      s.x += px * 0.35; s.z += pz * 0.35;
    }
  }

  /** Missile p reaches man e. True when it kills him. */
  function struck(p, e) {
    const E = e.u.T, Fd = e.u.F, hv = hypot(p.vx, p.vz) || 1;
    const dot = (-p.vx * sin(e.a) - p.vz * cos(e.a)) / hv;
    const front = dot > 0.2 && e.state !== 'rout';
    const def = (p.ap ? E.arm * 0.5 : E.arm) + (front ? E.shd + Fd.mFront : 0) + (e.state !== 'rout' ? Fd.mAll : 0);
    const pr = Math.max(0.04, Math.min(0.9, 0.55 + (p.atk - def) * 0.06)) * S.kMissile
      * (S.siege ? siege.lee(e) : 1) * p.u.K.shot * (p.ap ? (1 + e.u.K.hurt) / 2 : e.u.K.hurt); // better arms and armor; a javelin goes through half of it (#359)
    e.u.fire += 1;
    if (p.kind === 2 && !S.boltT[e.side]) S.boltT[e.side] = S.t;
    if (rnd() >= pr) return false;
    kill(e, p.u);
    return true;
  }
  /** The stretch bolt p flew in this tick (#359): the first man in its way takes it. True when it is gone, because it killed him or stuck in a wall. */
  function boltHits(p, dt) {
    const x0 = p.x - p.vx * dt, y0 = p.y - p.vy * dt, z0 = p.z - p.vz * dt, dx = p.x - x0, dz = p.z - z0, l2 = dx * dx + dz * dz;
    if (S.nav && blocked(S.nav, x0, z0, p.x, p.z) && Math.min(y0, p.y) < H(x0, z0) + WALL_HIGH) {
      S.newStuck.push({ x: x0, y: y0, z: z0, yaw: atan2(p.vx, p.vz), pitch: -atan2(p.vy, Math.sqrt(l2) / dt), kind: p.kind });
      return true;
    }
    if (Math.min(y0, p.y) > Math.min(H(x0, z0), H(p.x, p.z)) + RIDER_HIGH + 0.5) return false;
    let best = null, bk = 2;
    query((x0 + p.x) / 2, (z0 + p.z) / 2, Math.sqrt(l2) / 2 + 1.2, o => {
      if (!o.alive || o.u === p.u) return;
      const k = Math.max(0, Math.min(1, ((o.x - x0) * dx + (o.z - z0) * dz) / (l2 || 1))), r = o.rad + 0.2;
      if (k >= bk || sq(x0 + dx * k - o.x) + sq(z0 + dz * k - o.z) > r * r) return;
      const y = y0 + (p.y - y0) * k - H(o.x, o.z);
      if (y >= 0 && y < (o.down > 0 ? 0.5 : o.u.T.mounted ? RIDER_HIGH : MAN_HIGH)) { bk = k; best = o; }
    });
    if (!best) return false;
    p.tested = true;
    if (struck(p, best)) return true;
    p.vx *= 0.1; p.vz *= 0.1; // it glances off, and falls at his feet
    return false;
  }

  function projStep(dt) {
    for (let i = S.proj.length - 1; i >= 0; i--) {
      const p = S.proj[i];
      p.vy -= G * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.life -= dt;
      const gy = H(p.x, p.z);
      if (p.kind === 2) { if (!p.tested && boltHits(p, dt)) { S.proj.splice(i, 1); continue; } }
      else if (p.low && p.life > 2) { if (p.y >= gy + 1.8) p.low = false; }
      else if (!p.tested && p.vy < 0 && p.y < gy + 1.8) {
        p.tested = true;
        let best = null, bd = 0;
        query(p.x, p.z, 2, o => {
          if (!o.alive) return;
          const r = o.rad + (p.kind === 0 ? 0.1 : 0.2), d = sq(o.x - p.x) + sq(o.z - p.z);
          if (d < r * r && (!best || d < bd)) { bd = d; best = o; }
        });
        if (best && struck(p, best)) { S.proj.splice(i, 1); continue; }
      }
      if (p.y <= gy || p.life < 0) {
        const hv = hypot(p.vx, p.vz) || 1;
        S.newStuck.push({ x: p.x, y: gy, z: p.z, yaw: atan2(p.vx, p.vz), pitch: -atan2(p.vy, hv), kind: p.kind });
        S.proj.splice(i, 1);
      }
    }
  }

  // ---------- morale ----------
  function nearestEnemyUnitDist(u) {
    let bd = 1e9;
    for (const o of S.units) if (o.side !== u.side && ready(o)) bd = Math.min(bd, udist(u, o));
    return bd;
  }
  function rout(u) {
    u.state = 'routing'; u.mlabel = 'Routing'; u.routT = 0; u.engaged = false; u.order = { kind: 'hold' }; u.waverT = u.waverRun = 0;
    for (const s of u.soldiers) if (s.alive) { s.state = 'rout'; s.target = null; s.fleeX = s.x * 0.7 + gauss() * 20; s.surge = 0; s.down = 0; }
    if (S.nav) {
      // straight for home if a wall stands across his usual slant (#301)
      const tz = u.side === 0 ? -HALF - 20 : HALF + 20;
      for (const s of u.soldiers) if (s.alive && blocked(S.nav, s.x, s.z, s.fleeX, tz) && !blocked(S.nav, s.x, s.z, s.x, tz)) s.fleeX = s.x;
    }
    u.nerve = 0; u.gate = null;
    u.give = 0; u.surgeA = 0;
    // chain rout (#4): shaken friends who see it break are jolted into the collapse; steady ones hold
    for (const o of S.units) {
      if (o === u || o.side !== u.side || !ready(o) || o.morale >= SHAKEN || udist(u, o) >= ROUT_JOLT_R) continue;
      o.shake += ROUT_JOLT;
    }
    event(u.side, `${u.name} ${verb(u, 'is', 'are')} routing!`);
  }
  /** A routing unit rallies: on its own (bonus 4), or called by the general or an officer (their rally bonus). */
  function rally(u, byCaptain) {
    u.state = 'ready'; u.rallies++; u.mlabel = 'Rallied'; u.rallyBonus = byCaptain || 4; u.recent = 0; u.flank = 0; u.fire = 0;
    u.shake = 0; u.give = 0; u.waverT = u.waverRun = 0;
    u.cx = u.mx; u.cz = u.mz; settle(u);
    let best = null, bd = 1e9; for (const o of S.units) if (o.side !== u.side && ready(o)) { const d = udist(u, o); if (d < bd) { bd = d; best = o; } }
    u.a = u.ta = best ? atan2(best.mx - u.mx, best.mz - u.mz) : u.a;
    for (const s of u.soldiers) if (s.alive) s.state = 'form';
    assignSlots(u, true); halt(u);
    if (!byCaptain) event(u.side, `${u.name} ${verb(u, 'has', 'have')} rallied`);
  }
  /** A unit's situation: its morale before the collapse. Returns [morale, the unit it fights, friends routing nearby]. */
  function situation(u) {
    const T = u.T, frac = u.n / u.start;
    let m = T.mor + u.rallyBonus + u.F.mor - u.capShock;
    if (u.heart) m += u.heart; // what its army's place in a grand battle does to it (#369, generals.ts); never set without `commands`
    m -= casualtyPenalty(1 - frac);
    m -= Math.min(5, u.recent * 0.15);
    m -= Math.min(3, u.fire * 0.06);
    m -= Math.min(T.mounted ? 4 : FLANK_CAP, u.flank * 0.2) * (1 + COH_FLANK * disorder(u)); // a crowd fears its flanks more (#70)
    const foe = u.engaged ? meleeFoe(u) : null;
    u.firm = !!foe && foe.wade > FORD_BREAK && u.wade < FORD_BREAK; // men who stand in a ford have no footing to shove those on the bank (#229)
    if (T.mis && foe && !foe.T.mis) m -= MIS_MELEE; // missile troops caught by melee troops (#4)
    if (u.recentK > u.recent * 1.5 && u.recentK > 3) m += 1.5;
    // inspired by the banner: the general's aura, or the weaker one of the officer who took it up (#43)
    const bh = bannerHolder(u.host), cmd = command(u.host);
    u.inspired = !!(bh && bh.u !== u && hypot(bh.x - u.mx, bh.z - u.mz) < cmd[1]);
    if (u.inspired) m += cmd[0];
    let routNear = 0, steadyNear = 0;
    for (const o of S.units) {
      if (o === u || o.side !== u.side || !active(o)) continue;
      const d = udist(u, o);
      if (o.state === 'routing' && d < 60) routNear++; else if (o.state === 'ready' && d < STEADY_R) steadyNear++;
    }
    m -= Math.min(4.5, routNear * 1.5); m += Math.min(2, steadyNear);
    if (u.pent) return [m, foe, routNear];
    if (!S.matchup && !S.units.some(o => o !== u && o.side === u.side && ready(o))) m -= 6; // last unit on the field (off in QA matchup mode)
    const ratio = S.str[u.side] / Math.max(1, S.str[1 - u.side]);
    if (ratio < 0.3) m -= 4; else if (ratio < 0.55) m -= 2; else if (ratio > 2) m += 1.5;
    return [m, foe, routNear];
  }
  function morale(u) {
    if (!active(u)) return;
    const T = u.T, frac = u.n / u.start;
    let [m, foe, routNear] = situation(u);
    if (foe && inIron(T)) u.weary = Math.min(WEARY_FREE + WEARY_GROW, u.weary + 0.5);
    else if (u.weary > 0) u.weary = Math.max(0, u.weary - 0.5 * WEARY_REST);
    if (u.state === 'ready' && S.stand[u.host]) {
      // a stand (#301): whatever the situation, it fights on. No shake, no wavering, no ground given.
      u.shake = 0; u.waverT = u.waverRun = 0; u.give = 0;
      u.morale = Math.max(WAVER + WAVER_OUT, m); u.mlabel = m > 9 ? 'Eager' : 'Steady';
      return;
    }
    if (u.state === 'ready') {
      m += u.nerve; // what is left of a stand that has just ended (#301)
      // hold, then collapse (#4): below the Wavering line the shake grows every check, faster
      // with friends routing nearby, until the unit breaks or something lifts it clear
      u.shake = collapseStep(m, u.shake, routNear, m < WAVER ? rnd() : 0); // roll only while collapsing
      m -= u.shake;
      u.morale = m;
      // the wavering stage (#123): it starts below the line, ends only once the unit is clear of it,
      // and holds off the rout for a while unless a shock drives morale far below 0
      if (u.waverT > 0) {
        if (m >= WAVER + WAVER_OUT) u.waverT = u.waverRun = 0;
        else { u.waverT += 0.5; u.waverRun += waverPace(u.flank, 0.5); }
      } else if (m < WAVER) { u.waverT = u.waverRun = 0.5; u.waverMin = WAVER_MIN + WAVER_RND * rnd(); }
      if (breaksNow(m, routNear, u.waverRun, u.waverMin)) rout(u);
      else {
        const wav = u.waverT > 0;
        u.mlabel = wav ? 'Wavering' : m > 9 ? 'Eager' : 'Steady';
        // give ground (#4): a foot unit losing a frontal fight steps back, facing the enemy
        u.give = !T.mounted && foe && ready(foe) && (wav || !inIron(foe.T)) && (wav || u.form !== 'phalanx') ? giveGroundSpeed(u.recent, foe.recent, m, foe.morale, wav) : 0;
      }
      return;
    }
    u.morale = m;
    if (u.state === 'routing') {
      if (frac < 0.3) u.mlabel = 'Shattered';
      else if (u.routT > 10 && u.rallies < 2 && !u.gaveUp && !(u.heart < NO_RALLY) && nearestEnemyUnitDist(u) > 60 && rnd() < 0.12) rally(u);
    }
  }

  /**
   * Is a standing army's stand over (#301)? It is once half of the men it brought are dead. From then on the
   * ordinary morale rules apply. Its units have been fighting under odds that would have broken them long
   * before, so each first gets the nerve to stay just above the Wavering line, and loses it again.
   */
  function endStand(host) {
    let start = 0, dead = 0; const { side, spec } = S.hosts[host];
    for (const u of S.units) if (u.host === host) { start += u.start; dead += u.killed; }
    if (dead < start * STAND_SHARE) return;
    S.stand[host] = false;
    for (const u of S.units) {
      if (u.host !== host || !ready(u)) continue;
      u.nerve = Math.max(0, WAVER + WAVER_OUT - situation(u)[0]) + rnd() * NERVE_RND;
    }
    event(side, `Half of ${spec ? `${spec.general}'s army` : S.armies[side].name} are dead. The rest may break now`, 'stand');
  }

  // ---------- line cavalry AI (issue #18) ----------
  /** Where (x, z) lies seen from unit f's facing: 1 straight ahead, -1 straight behind. */
  function facingDot(f, x, z) { const dx = x - f.mx, dz = z - f.mz, d = hypot(dx, dz) || 1; return (dx * sin(f.a) + dz * cos(f.a)) / d; }
  /** The enemy unit most of u's fighting men are fighting. */
  function meleeFoe(u) {
    const c = new Map(); let best = null, bn = 0;
    for (const s of u.soldiers) {
      if (!s.alive || s.state !== 'fight' || !s.target) continue;
      const k = (c.get(s.target.u) || 0) + 1; c.set(s.target.u, k);
      if (k > bn) { bn = k; best = s.target.u; }
    }
    return best;
  }
  /**
   * Ride round to the side and rear of tg instead of into its front: first level with the end of
   * its line, then behind it. Returns true while still riding, false once in place to charge.
   */
  function rideRound(u, tg) {
    const fx = sin(tg.a), fz = cos(tg.a), rx = cos(tg.a), rz = -sin(tg.a);
    const ox = u.mx - tg.mx, oz = u.mz - tg.mz;
    const dot = facingDot(tg, u.mx, u.mz);
    if (dot < -0.3) return false;
    const side = ox * rx + oz * rz >= 0 ? 1 : -1, off = unitWidth(tg) / 2 + 22, back = dot > 0.3 ? 0 : 25;
    const wx = clampXY(tg.mx + rx * side * off - fx * back), wz = clampXY(tg.mz + rz * side * off - fz * back);
    if (hypot(wx - u.mx, wz - u.mz) < 8) return false;
    if (S.land && (steepAt(S.land, wx, wz) || !sight(u.mx, u.mz, wx, wz))) return false; // steep ground in the way (#229)
    if (S.nav && !open(S.nav, u.mx, u.mz, wx, wz)) return false; // a wall or a gate in the way: nothing to ride round (#301)
    const o = u.order;
    if (o.kind !== 'move' || !o.cavRide || hypot(o.x - wx, o.z - wz) > 6) moveTo(u, wx, wz, undefined, true, { cavRide: true });
    return true;
  }
  function cavCharge(u, tg) { orderAttack([u], tg); }
  /**
   * With walls (#397): where riders who have nothing to do wait instead of at (x, z). Every enemy who can shoot over a wall or through a gate at that
   * place counts. They fall back towards their own edge of the field until none of them reaches it. Without such an enemy it is (x, z) itself.
   */
  function outOfShot(u, bows, x, z) {
    const dir = u.side === 0 ? 1 : -1; let to = z;
    for (const f of bows) {
      if (open(S.nav, x, z, f.mx, f.mz)) continue;
      const R = rangeTo(f, u) + BOW_CLEAR, w = R * R - sq(f.mx - x);
      if (w > 0 && (f.mz - to) * dir < Math.sqrt(w)) to = f.mz - dir * Math.sqrt(w);
    }
    return [x, (to - z) * dir < 0 ? clampXY(to) : z];
  }
  /** Does the way of u to (x, z) lead through a gate or a hole that the enemy holds? */
  function heldWay(u, x, z) {
    if (open(S.nav, u.mx, u.mz, x, z)) return false;
    const h = route(S.nav, u.mx, u.mz, x, z), k = h ? h.gate : gateOnLine(S.nav, u.mx, u.mz, x, z);
    return k >= 0 ? contested(u.side, k) : S.nav.gates.some((_, i) => contested(u.side, i));
  }
  /** Fresh enough to charge again: flank pressure and recent losses cost under CAV_FRESH morale (#94). */
  function cavFresh(u) { return Math.min(4, u.flank * 0.2) + Math.min(5, u.recent * 0.15) < CAV_FRESH; }
  /**
   * Ride to the point dist metres from (ox, oz) along (dx, dz), but never into the edge of the field
   * (#94): if that point lies within CAV_EDGE of an edge, swing the ride round (ox, oz) towards the
   * middle of the field, 45 degrees at a time, until it lands in open ground. Riders backing
   * straight away from a chaser used to end up pinned in a corner, where every pull-out was clamped
   * onto their own position. Away from the edges the point is exactly the one used before #94.
   */
  function cavRideClear(u, ox, oz, dx, dz, dist) {
    const d = hypot(dx, dz) || 1, lim = HALF - CAV_EDGE;
    let x = ox + dx / d * dist, z = oz + dz / d * dist;
    const shut = (px, pz) => (S.nav && !open(S.nav, u.mx, u.mz, px, pz)) || !sight(u.mx, u.mz, px, pz); // never into a wall either (#301), nor up a cliff (#229)
    if (Math.abs(x) > lim || Math.abs(z) > lim || shut(x, z)) {
      const ux = dx / d, uz = dz / d;
      // turn towards the middle first: the side where the middle of the field lies, seen along the ride
      const toMid = ux * -oz - uz * -ox >= 0 ? 1 : -1;
      const m = hypot(ox, oz) || 1;
      x = ox - ox / m * dist; z = oz - oz / m * dist; // if no swing lands in open ground: towards the middle
      for (const k of CAV_SWING) {
        const c = CAV_SWING_COS[Math.abs(k)], sn = CAV_SWING_SIN[Math.abs(k)] * (k < 0 ? -toMid : toMid);
        const rx = ux * c - uz * sn, rz = ux * sn + uz * c; // (ux, uz) turned by k x 45 degrees
        const px = ox + rx * dist, pz = oz + rz * dist;
        if (Math.abs(px) <= lim && Math.abs(pz) <= lim && !shut(px, pz)) { x = px; z = pz; break; }
      }
    }
    moveTo(u, x, z, undefined, true, { auto: true });
  }
  function cavThink(u, me, foes, A) {
    const side = u.side, dir = side === 0 ? 1 : -1, o = u.order;
    const line = me.filter(m => m.T.cls !== 'cav' && m.T.cls !== 'cap');
    const alone = !line.length; // no foot or missile troops left to fight beside
    const byD = list => list.sort((a, b) => udist(u, a) - udist(u, b))[0];
    const formedFoot = f => f.T.cls === 'inf' && f.mlabel !== 'Wavering';
    let bows = [];
    if (S.nav) {
      bows = foes.filter(f => f.T.mis && unitAmmo(f) > 0);
      // riders go for what they can ride at on their own side of a wall; with nothing else left, through the gate (#301)
      const all = foes; foes = foes.filter(f => open(S.nav, u.mx, u.mz, f.mx, f.mz));
      if (alone && A.engage && !foes.length && !u.engaged && o.kind !== 'attack') { const f = byWay(u, all); if (f) cavCharge(u, f); return; }
    }
    const chasing = f => f.order.kind === 'attack' && f.order.target === u; // f is coming after us

    // 1. In melee: hit, then pull out and reform before the riders bog down.
    if (u.engaged) {
      const foe = meleeFoe(u);
      if (!foe || u.meleeT < CAV_BOG_GRACE + 2) return;
      let out = false;
      if (!foe.T.mounted) out = foe.mlabel !== 'Wavering' && foe.state === 'ready';
      else if (foe.T.mounted) out = u.n * u.K.val < foe.n * foe.K.val * 0.8;
      if (!out) return;
      // pull out to 55 m from the foe, swinging off the field edge if it lies that way (#94)
      cavRideClear(u, foe.mx, foe.mz, u.mx - foe.mx, u.mz - foe.mz, 55);
      return;
    }

    // 2. Already charging: keep at it, unless the target is formed foot that has turned its front to us.
    // Alone, riders do not ride round foot that is chasing them: it turns with them, catches them
    // side-on as they wheel and fights them at the halt, so they charge home instead (#94).
    if (o.kind === 'attack' && active(o.target)) {
      const tg = o.target;
      if (tg.state === 'routing' || !ready(tg)) return;
      if (rides(tg.T) && !u.engaged && !tg.engaged) { // nobody chases them for ever (#359)
        if (!u.chaseT) u.chaseT = S.t;
        if (S.t - u.chaseT > CHASE_TIME && !alone) { u.chaseT = 0; u.restT = S.t + CHASE_REST; halt(u); }
        return;
      }
      u.chaseT = 0;
      if (formedFoot(tg) && !tg.engaged && !(u.T.weight === 'heavy' && inIron(tg.T)) && !(alone && (u.cavWait > 30 || chasing(tg))) && facingDot(tg, u.mx, u.mz) > 0.3 && udist(u, tg) < 70) rideRound(u, tg);
      return;
    }

    // 3. The hammer: an enemy unit locked in melee, hit in the flank or rear.
    if (A.engage) {
      const prey = u.T.weight === 'heavy' ? byD(foes.filter(f => inIron(f.T) && udist(u, f) < PREY)) : undefined; // what heavy horse is for (#359)
      const busy = prey || byD(foes.filter(f => f.engaged && f.T.cls !== 'cap' && udist(u, f) < 250));
      if (busy) { if (busy === prey || !rideRound(u, busy)) cavCharge(u, busy); return; }
    }

    // 4. Enemy foot closing on us while we stand: ride clear rather than be caught at the halt,
    // back towards our side and never into the field edge. With no line left to fall back on,
    // riding clear only leads into a corner, so riders who have got over their last fight turn and
    // charge the foot instead; shaken ones ride clear and circle until they have (#94).
    const threat = byD(foes.filter(f => formedFoot(f) && !f.engaged && udist(u, f) < 40 && facingDot(f, u.mx, u.mz) > 0.3));
    if (threat) {
      if (alone && cavFresh(u)) { cavCharge(u, threat); return; }
      cavRideClear(u, u.mx, u.mz, u.mx - threat.mx, u.mz - threat.mz - dir * 20, 45);
      return;
    }

    // 5. Pick a job.
    const guarded = f => foes.some(g => g !== f && (g.T.cls === 'inf' || g.T.cls === 'cav') && udist(g, f) < 35);
    const soft = byD(foes.filter(f => f.T.mis && !guarded(f) && !(rides(f.T) && (S.t < u.restT || u.T.run <= f.T.run * RIDE_PACE)) && udist(u, f) < (A.eager && !A.engage ? HOLD_SORTIE : A.engage || u.fire > 3 ? 200 : f.T.mis.range + 30)));
    if (soft) { cavCharge(u, soft); return; }
    const guns = me.find(m => machine(m.T)), raider = guns && byD(foes.filter(f => !f.T.mis && !inIron(f.T) && f.form !== 'phalanx' && udist(f, guns) < BOLT_GUARD && udist(u, f) < 200)); // someone is at the machines (#359)
    if (raider) { if (!raider.T.mounted && rideRound(u, raider)) return; cavCharge(u, raider); return; }
    const riders = byD(foes.filter(f => f.T.mounted && !f.engaged && (udist(u, f) < 70 || (bows.length && udist(u, f) < 200 && line.some(m => udist(m, f) < 70))) // before a wall they wait further back, and come when he rides at the line (#397)
      && !(u.T.weight !== 'heavy' && f.T.weight === 'heavy')));
    if (riders) { cavCharge(u, riders); return; }
    const fleeing = byD(S.units.filter(f => f.side !== side && f.state === 'routing' && f.n >= 4 && udist(u, f) < (A.hold ? 60 : 150) && !(S.nav && !open(S.nav, u.mx, u.mz, f.mx, f.mz))));
    if (fleeing) { cavCharge(u, fleeing); return; }
    if (A.engage) {
      const weak = byD(foes.filter(f => f.mlabel === 'Wavering' && udist(u, f) < 160));
      if (weak) { if (!rideRound(u, weak)) cavCharge(u, weak); return; }
      if (alone) {
        // nothing left to support: try the flank, and after a while charge whatever is there
        u.cavWait++;
        const any = byD(foes.slice());
        // a unit coming after us is charged head-on once we are fresh: riding round it only gets us
        // caught side-on (#94); while shaken we keep out of its way
        if (any && chasing(any) && !cavFresh(u)) { if (udist(u, any) < CAV_SHAKEN_GAP) cavRideClear(u, u.mx, u.mz, u.mx - any.mx, u.mz - any.mz, 45); return; }
        if (any) { if (u.cavWait > 30 || chasing(any) || !rideRound(u, any)) cavCharge(u, any); }
        return;
      }
    }

    // 6. Screen the flank of our line.
    if (A.wing) { A.wing(u); return; } // under a general it stands where he wants it (#369)
    const caught = bows.some(f => udist(u, f) < rangeTo(f, u) + BOW_NEAR && !open(S.nav, u.mx, u.mz, f.mx, f.mz)); // within shot of men behind a wall (#397)
    if (alone || (o.kind === 'move' && !caught)) return;
    if (!u.flankSide) {
      let mx = 0; for (const m of me) mx += m.homeX; mx /= me.length;
      u.flankSide = u.homeX > mx + 1 ? 1 : u.homeX < mx - 1 ? -1 : (u.id % 2 ? 1 : -1);
    }
    let lo = 1e9, hi = -1e9, z = 0;
    for (const m of line) { const w = unitWidth(m) / 2; lo = Math.min(lo, m.mx - w); hi = Math.max(hi, m.mx + w); z += m.mz; }
    z /= line.length;
    let tx = (u.flankSide > 0 ? hi : lo) + u.flankSide * (18 + unitWidth(u) / 2), tz = z - dir * 8;
    if (bows.length) {
      if (heldWay(u, tx, tz)) { tx = u.mx; tz = u.mz; } // the way in is not free yet: they stay on this side of the wall
      [tx, tz] = outOfShot(u, bows, tx, tz);
      if (o.kind === 'move' && hypot(o.x - tx, o.z - tz) < 15) return; // on their way there
      if (caught) { if (hypot(u.mx - tx, u.mz - tz) > 3) moveTo(u, tx, tz, dir > 0 ? 0 : PI, true); return; }
    }
    if (hypot(u.mx - tx, u.mz - tz) > 15) moveTo(u, tx, tz, dir > 0 ? 0 : PI, false);
  }

  // ---------- the computer's standing army (#301) ----------
  /**
   * The gate this side holds: the one its enemies have the shortest way through, if a wall is between the
   * two armies' starting places. `dir` is the side
   * of the gate its own men started on: 1 where the gate's normal points, else -1. Null in the open.
   */
  function gateToHold(side, foes) {
    if (!S.nav) return null;
    const mid = sd => { let x = 0, z = 0, n = 0; for (const u of S.units) if (u.side === sd) { x += u.homeX; z += u.homeZ; n++; } return n ? [x / n, z / n] : [0, 0]; };
    const a = mid(side), b = mid(1 - side), h = route(S.nav, b[0], b[1], a[0], a[1]);
    let k = gateOnLine(S.nav, b[0], b[1], a[0], a[1]);
    if (h) { k = h.gate; if (k < 0) k = S.nav.gates.reduce((m, g, i, l) => m < 0 || hypot(g.x - a[0], g.z - a[1]) < hypot(l[m].x - a[0], l[m].z - a[1]) ? i : m, -1); }
    return k < 0 ? null : { k, dir: gateDepth(S.nav.gates[k], a[0], a[1]) > 0 ? 1 : -1 };
  }
  /** Good ground near where the army started: the shift, up to 40 m, that leaves its units highest above the ground in front of them. */
  function goodGround(side, me, foes) {
    let ex = 0, ez = 0; for (const f of foes) { ex += f.mx; ez += f.mz; } ex /= foes.length; ez /= foes.length;
    let best = [0, 0], bs = -1e9;
    for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const ox = i * 20, oz = j * 20; let sc = -0.02 * hypot(ox, oz) * me.length, ok = true;
      for (const u of me) {
        const x = u.homeX + ox, z = u.homeZ + oz, dx = ex - x, dz = ez - z, d = hypot(dx, dz) || 1;
        if (x !== clampXY(x) || z !== clampXY(z) || !sight(u.homeX, u.homeZ, x, z) || (S.nav && !open(S.nav, u.homeX, u.homeZ, x, z))) { ok = false; break; }
        if (u.T.cls === 'inf') sc += H(x, z) - H(x + dx / d * 12, z + dz / d * 12);
      }
      if (ok && sc > bs) { bs = sc; best = [ox, oz]; }
    }
    return best;
  }
  /** Where each unit of a standing army belongs: [x, z, facing]. Worked out again when a unit is lost or comes back. */
  function setPosts(side, me, foes, A) {
    A.held = S.siege ? mind.held(side, A) : gateToHold(side, foes);
    const put = (u, x, z, fa, slack) => { u.post = { x: clampXY(x), z: clampXY(z), fa, slack }; };
    if (!A.held) {
      if (S.land && A.pass === undefined) A.pass = bankToHold(me, foes) || passToHold(side, me, foes);
      if (A.pass) { holdPass(me, A.pass, put); return; }
      if (!A.shift) A.shift = goodGround(side, me, foes);
      for (const u of me) put(u, u.homeX + A.shift[0], u.homeZ + A.shift[1], undefined, 6);
      return;
    }
    let G = S.nav.gates[A.held.k]; const dir = A.held.dir;
    if (S.siege && !A.held.k) G = { ...G, width: S.siege.gate.width }; // while only the door in it stands open its men belong behind the whole gate, not in the doorway (#373)
    const out = atan2(-G.nx * dir, -G.nz * dir);
    const at = (u, side, depth, fa, slack) => {
      const x0 = G.x + G.nx * dir * 4, z0 = G.z + G.nz * dir * 4; // inside whatever shape the wall has
      clip(S.nav, x0, z0, clampXY(G.x + G.tx * side + G.nx * dir * depth), clampXY(G.z + G.tz * side + G.nz * dir * depth), WALL_CLEAR + 4);
      put(u, S.nav.x, S.nav.z, fa, slack);
    };
    const inf = me.filter(u => u.T.cls === 'inf').sort((a, b) => (b === A.plug) - (a === A.plug) || b.n * b.K.val - a.n * a.K.val || a.id - b.id);
    // the strongest foot fills the gateway from just inside it, the others stand close behind, ready to step up
    A.plug = inf[0] || null;
    inf.forEach((u, i) => {
      if (!i) { u.wide = 0; at(u, 0, GATE_FRONT + halfDepth(u), out, 1.5); return; }
      const row = (i - 1) >> 1, lone = i === inf.length - 1 && i % 2;
      at(u, lone ? 0 : (i % 2 ? 1 : -1) * 17, 38 + row * 16, out, 6);
    });
    A.pocket = inf.length > 1 && G.width >= GATE_POCKET;
    if (A.pocket) {
      const w = unitWidth(inf[0]) / 2, three = inf.length > 2, R = three ? w * 1.9 : w * 1.2, th = atan2(w, R);
      inf.forEach((u, i) => {
        if (i > 2) { at(u, ((i - 3) % 2 ? 1 : -1) * 17, R + 40 + ((i - 3) >> 1) * 16, out, 6); u.front = false; return; }
        const k = three ? [0, 2, -2][i] * th : [1, -1][i] * th;
        at(u, sin(k) * (R + halfDepth(u)), cos(k) * (R + halfDepth(u)), atan2(-(G.nx * dir * cos(k) + G.tx * sin(k)), -(G.nz * dir * cos(k) + G.tz * sin(k))), 5);
        u.front = true;
      });
      A.plug = null;
    } else inf.forEach((u, i) => { u.front = !i; });
    const rowOf = (list, depth, gap) => { let w = -gap; for (const u of list) w += unitWidth(u) + gap; let c = -w / 2; for (const u of list) { const k = unitWidth(u); at(u, c + k / 2, depth, out, 6); c += k + gap; } };
    rowOf(me.filter(u => u.T.cls === 'skirm'), 24, 4);
    rowOf(me.filter(u => u.T.cls === 'archer'), 95, 6); // from here they reach the men waiting outside, and archers outside have to come up to the wall to reach them
    rowOf(me.filter(u => u.T.cls === 'cap'), 52, 6);
    rowOf(me.filter(u => u.T.cls === 'cav'), 115, 60);
  }
  /**
   * A standing army led by the computer defends: it takes its places, faces the enemy and lets him come.
   * Returns false when this side fights the ordinary way: it makes no stand, the enemy makes one too (somebody has to
   * attack), or it has gone over to the attack because the enemy is beaten or does not come.
   */
  function standing(side, me, foes, A) {
    const stand = S.armies[side].stand || !!S.siege; // whoever holds a shut gate lets him come (#373)
    if (S.armies[1 - side].stand || A.sally || !(stand || holdsBank(side, me, foes, A))) return false;
    const t = S.t;
    if (me.some(u => !u.T.mis && fighting(u))) A.meleeT = t;
    if (me.some(u => fighting(u) || u.fire > 0.5 || u.fireTarget)) A.hotT = t;
    if ((!stand && bankOver(side, A)) || (S.aiSides[1 - side] && t - (A.hotT || 0) > STAND_QUIET && t > 2 * STAND_QUIET) || (S.aiSides[1 - side] && t > LAST_LEG && (t > 2 * LAST_LEG || S.str[side] >= S.str[1 - side])) || S.str[1 - side] < S.str[side] * STAND_SALLY || (underBolts(side, me, foes, BOLT_STAND) && !A.held && !me.some(u => !u.T.mis && fighting(u))) || (S.siege && siege.stands(S.str[side] < S.str[1 - side]))) {
      A.sally = true; A.hold = false; A.engage = true; A.engageT = t;
      for (const u of me) { u.guard = false; u.post = null; if (u.T.cls === 'skirm') u.skirmish = true; else if (u.loose) { u.loose = false; refreshForm(u, false); } }
      return false;
    }
    A.hold = true;
    const key = me.map(u => u.id).join();
    if (A.key !== key) { A.key = key; setPosts(side, me, foes, A); }
    const held = A.held, G = held && S.nav.gates[held.k];
    const near = u => { let b = null, bd = 1e9; // archers who shoot from far off are not near
      for (const f of foes) { if (f.T.mis && unitAmmo(f) > 0 && udist(u, f) > 30) continue; const d = S.nav ? wayDist(u, f) : udist(u, f); if (d < bd) { bd = d; b = f; } } return [b, bd]; };
    // may u go for f: an enemy close by, or at a gate one who has got in, never one behind a wall
    // (for a half circle of foot, one whose front rank has come through the gateway, or who is fighting in it)
    const inside = f => gateDepth(G, f.mx, f.mz) * held.dir + (A.pocket ? halfDepth(f) : 0) > (A.pocket ? (f.engaged ? -6 : 1) : 5) && Math.abs(gateSide(G, f.mx, f.mz)) < 150;
    const bank = !held && A.pass && A.pass[7]; // it holds a bank: nobody goes into the water after the enemy, he has to come out
    const reach = (u, f, r) => hypot(f.mx - u.post.x, f.mz - u.post.z) < r && !(bank && (f.wade > FORD_BREAK || overWater(S.land, u.mx, u.mz, f.mx, f.mz, 1))) && !(S.nav && (held ? blocked : (...p) => !open(...p))(S.nav, u.mx, u.mz, f.mx, f.mz)) && !(held && !inside(f));
    if (held && !A.manned) A.manned = foes.some(f => !(f.T.mis && unitAmmo(f) > 0) && walk(S.nav, f.mx, f.mz, G.x + G.nx * held.dir * 4, G.z + G.nz * held.dir * 4) < STAND_READY);
    for (const u of me) {
      const T = u.T;
      u.guard = T.cls === 'inf' && !(A.pocket && u.front && foes.some(inside)) && !u.pent;
      if (u.order.kind === 'move' && u.order.auto) continue;
      if (held && T.cls === 'skirm') u.skirmish = false; // over the heads of the men in the gate, without running back
      const [foe, dist] = near(u);
      // the gate is manned when he comes near; until then its men wait further in, out of the worst of the arrows
      const p = held && T.cls !== 'cav' && T.cls !== 'archer' && (!A.manned || (T.mis && unitAmmo(u) <= 0)) ? { ...u.post, x: clampXY(u.post.x + G.nx * held.dir * GATE_WAIT), z: clampXY(u.post.z + G.nz * held.dir * GATE_WAIT) } : u.post;
      if (!T.mounted && T.cls !== 'skirm' && !u.engaged) {
        // under arrows with no enemy at hand: testudo for those who know it, loose order for the others.
        // Closed ranks, and the shield wall, when he comes.
        const shot = !u.moving && (dist > STAND_READY || (held && !u.front && !foes.some(inside))) && (u.fire > 2 || (u.fire > 0.5 && (u.loose || u.form === 'testudo')));
        const runs = !held && T.special === 'wall' && T.chg >= HOLD_CHARGERS && u.order.kind === 'attack' && ready(u.order.target) && !u.order.target.T.mounted; // sent at an enemy on foot in the open it drops the wall and charges, in a gate it keeps it (#277)
        const form = shot ? (T.special === 'testudo' ? 'testudo' : 'normal') : T.special && T.special !== 'testudo' && !runs && keepsFormation(u.form === T.special, dist, false) ? T.special : 'normal', loose = shot && form === 'normal';
        if (u.form !== form || u.loose !== loose) { u.form = form; u.loose = loose; refreshForm(u, false); }
      } else if (T.cls === 'inf' && u.form === 'testudo') { u.form = 'normal'; refreshForm(u, false); }
      if (T.cls === 'cav') {
        const list = foes.filter(f => reach(u, f, STAND_RIDE));
        if (u.engaged || list.length || u.order.kind === 'attack') { cavThink(u, me, list, A); if (u.order.kind !== 'hold') continue; }
      }
      if (T.cls === 'cap') {
        const alone = me.length === 1, [riders] = guardStrength(u.n, u.start, T.men, alone);
        if (!alone && (riders < CAP_MIN || (u.engaged && u.order.kind !== 'attack'))) { const o0 = u.order; evade(u, true); if (u.order !== o0) continue; }
        if (u.engaged && u.order.kind === 'attack') {
          const f = meleeFoe(u);
          if (f && !(alone && inIron(f.T)) && capPullOut(u.meleeT, !!f.T.mounted, f.state === 'ready' && f.mlabel !== 'Wavering', u.n * u.K.val, f.n * f.K.val, !!f.T.mis)) { cavRideClear(u, f.mx, f.mz, u.mx - f.mx, u.mz - f.mz, 55); continue; }
        }
      }
      if (bank && T.cls === 'inf' && u.order.kind === 'hold' && (!u.engaged || thin(u))) { // he comes out beside it, at a friend: it wheels to face him, with its feet dry
        let f = null, fd = STAND_HELP; for (const o of foes) if (o.engaged) { const n = nearestOf(o, u.mx, u.mz), d = n ? hypot(n.x - u.mx, n.z - u.mz) : 1e9; if (d < fd) { fd = d; f = n; } }
        if (f) { u.ta = p.fa + Math.max(-BANK_TURN, Math.min(BANK_TURN, angDiff(p.fa, atan2(f.x - u.mx, f.z - u.mz)))); if (u.engaged) continue; }
      }
      if (fighting(u)) continue;
      const cur = u.order.kind === 'attack' ? u.order.target : null;
      if (cur && ready(cur) && reach(u, cur, STAND_LEASH)) continue;
      // help a friend who is fighting close by; go for an enemy who has come right up
      const full = T.cls === 'inf' && !A.held && A.pass && me.some(m => m !== u && m.pent && m.T.cls === 'inf' && left(m) > PASS_WORN && (m.post.x - u.post.x) * sin(u.a) + (m.post.z - u.post.z) * cos(u.a) > 5); // a friend fills the pass in front of it: it would only get in his way
      if (!full && (!T.mis || (unitAmmo(u) <= 0 && !me.some(m => m.T.cls === 'inf')))) {
        let best = null, bd = 1e9;
        for (const f of foes) {
          const d = udist(u, f);
          if (d < bd && reach(u, f, STAND_HELP) && (held || f.engaged || f.T.mis) && !(T.cls === 'cap' && !(me.length === 1 || f.engaged && u.n >= CAP_FIGHT))) { bd = d; best = f; }
        }
        if (best) { orderAttack([u], best); continue; }
      }
      if (hypot(u.cx - p.x, u.cz - p.z) > 3 || cur) {
        const o = u.order;
        if (o.kind !== 'move' || hypot(o.x - p.x, o.z - p.z) > 1) moveTo(u, p.x, p.z, p.fa, hypot(u.mx - p.x, u.mz - p.z) > 20 && t > 20);
        continue;
      }
      if (u.order.kind === 'move') continue;
      if (u === A.plug && A.manned && u.form !== 'testudo') {
        // as wide as the gate, at least three deep
        const n = Math.max(1, Math.min(gateFiles(u, G), Math.ceil(u.n / 3)));
        if (u.files !== n) { u.files = n; assignSlots(u, true); }
      }
      if (p.fa !== undefined) { if (!u.fireTarget && !(bank && foes.some(f => f.engaged && udist(u, f) < STAND_HELP))) u.ta = p.fa; } else if (!u.fireTarget) { const f = foe || foes[0]; u.ta = atan2(f.mx - u.mx, f.mz - u.mz); }
    }
    return true;
  }

  // ---------- the computer on real ground (#229) ----------
  const middle = us => { let x = 0, z = 0, n = 0; for (const u of us) { x += u.mx * u.n; z += u.mz * u.n; n += u.n; } return n ? [x / n, z / n] : null; };
  const footOf = us => { const f = us.filter(u => u.T.cls === 'inf'); return f.length ? f : us; };
  /** Does an enemy who comes for this side's foot have to climb? The average rise over the last 40 m in front of each unit, towards him. */
  function holdsHigh(side, me, foes) {
    const e = middle(footOf(foes)); let sum = 0, n = 0;
    for (const u of footOf(me)) { const dx = e[0] - u.mx, dz = e[1] - u.mz, d = hypot(dx, dz) || 1, r = Math.min(40, d); sum += (u.high - H(u.mx + dx / d * r, u.mz + dz / d * r)) / r; n++; }
    return sum / n > HOLD_GRADE;
  }
  /**
   * The computer's plan for the ground. Before it attacks: where its line stands best, among places up to 80 m to the side and 60 m
   * forward of where it started. When it goes over to the attack: from which side the climb to the enemy is easiest, if marching there is worth it.
   */
  function groundPlan(side, me, foes, A) {
    const L = S.land, dir = side === 0 ? 1 : -1, foot = me.filter(u => u.T.cls === 'inf'), e = middle(footOf(foes)), inside = (x, z) => x === clampXY(x) && z === clampXY(z);
    if (!foot.length) return;
    if (!A.engage && !A.line && S.t > 5) {
      let bs = -1e9; A.line = [0, L.wet ? 0 : dir * 40]; // never through water before the attack
      for (const oz of [40, 20, 60, 0]) for (const ox of [0, -40, 40, -80, 80]) {
        // what counts is the climb in front of the line, then how much ground it covers to get there
        let sc = -Math.abs(ox) * 0.0006 - Math.abs(oz - 40) * 0.0004, ok = true;
        for (const u of foot) {
          const x = u.homeX + ox, z = u.homeZ + dir * oz, dx = e[0] - x, dz = e[1] - z, d = hypot(dx, dz) || 1;
          if (!inside(x, z) || steepAt(L, x, z) || !sight(u.mx, u.mz, x, z) || overWater(L, u.mx, u.mz, x, z, 1)) { ok = false; break; }
          sc += (H(x, z) - H(x + dx / d * 40, z + dz / d * 40)) / 40 / foot.length;
        }
        if (ok && sc > bs) { bs = sc; A.line = [ox, dir * oz]; }
      }
    }
    if (!A.engage || A.planned) return;
    A.planned = true;
    const m = middle(foot), hx = m[0] - e[0], hz = m[1] - e[1], hd = hypot(hx, hz) || 1, he = H(e[0], e[1]);
    const climb = (x, z) => (he - H(x, z)) / ROUND_DIST;
    if (hd < ROUND_DIST || climb(e[0] + hx / hd * ROUND_DIST, e[1] + hz / hd * ROUND_DIST) <= ROUND_GRADE) return;
    let bs = 1e9, best = null;
    for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
      const c = cos(k * PI / 6), sn = sin(k * PI / 6), ux = (hx * c - hz * sn) / hd, uz = (hx * sn + hz * c) / hd, x = e[0] + ux * ROUND_DIST, z = e[1] + uz * ROUND_DIST;
      if (!inside(x, z) || steepAt(L, x, z) || !clear(L, x, z, e[0], e[1])) continue;
      // he walks round at this distance, not through the enemy
      const sc = Math.abs(k) * PI / 6 * ROUND_DIST * 1.2 + ROUND_WALK * Math.max(0, climb(x, z));
      if (sc < bs) { bs = sc; best = { k, x, z, c, sn, ex: e[0], ez: e[1], until: S.t + ROUND_TIME }; }
    }
    if (best && best.k) { A.round = best; for (const u of foot) u.roundTo = [best.x + (u.mx - m[0]) * best.c - (u.mz - m[1]) * best.sn, best.z + (u.mx - m[0]) * best.sn + (u.mz - m[1]) * best.c]; }
  }
  /** One unit of foot on that march. False when it is there, when an enemy comes for it, or when it took too long: then it attacks. */
  function marchRound(u, foes, A) {
    const R = A.round, p = u.roundTo;
    if (S.t > R.until || !p || u.fire > 6) { u.roundTo = null; return false; }
    for (const f of foes) if (!f.T.mis && udist(u, f) < 50) { u.roundTo = null; return false; }
    if (hypot(u.mx - p[0], u.mz - p[1]) < 12 || (u.roundOn && u.order.kind === 'hold')) {
      // there: wait for the others, so that they go up together
      if (S.units.some(o => o.side === u.side && ready(o) && o !== u && o.roundTo && !o.engaged && o.order.kind === 'move' && hypot(o.mx - o.roundTo[0], o.mz - o.roundTo[1]) > 20)) return true;
      u.roundTo = null; return false;
    }
    if (u.order.kind !== 'move' || !u.roundOn) { u.roundOn = true; moveTo(u, p[0], p[1], atan2(R.ex - p[0], R.ez - p[1]), false); }
    return true;
  }
  /** The Mourned wait behind the line until it has met the enemy (#359). True while they do. */
  function inReserve(u, me, foes, A) {
    const foot = me.filter(o => o !== u && o.T.cls === 'inf' && !oneCharge(o.T)), dir = u.side === 0 ? 1 : -1;
    if (!foot.length || S.t - A.engageT > RESERVE_TIME || foot.some(fighting) || foes.some(f => !f.T.mis && udist(u, f) < RESERVE_NEAR)) return false;
    // behind whoever of the line is nearest to it from side to side
    const f = foot.reduce((a, b) => (Math.abs(b.mx - u.mx) < Math.abs(a.mx - u.mx) ? b : a)), x = clampXY(f.mx), z = clampXY(f.mz - dir * (RESERVE + halfDepth(f) + halfDepth(u)));
    if (!sight(u.mx, u.mz, x, z) || (S.nav && !open(S.nav, u.mx, u.mz, x, z)) || (S.land && overWater(S.land, u.mx, u.mz, x, z, 1))) return false;
    if (hypot(u.mx - x, u.mz - z) > 8) moveTo(u, x, z, dir > 0 ? 0 : PI, false); else if (u.order.kind !== 'hold') halt(u);
    return true;
  }
  /**
   * An enemy holds a pass, and as many friends as have room go at him already: the others look for another way, and come at him
   * from behind. True while u is on that march. False when there is no such way, or an enemy comes for u: then it attacks.
   */
  function byway(u, f, me, foes) {
    const L = S.land;
    if (!u.by) {
      if (!f.pent || u.engaged || S.t < u.byT) return false;
      u.byT = S.t + BYWAY_LOOK;
      const at = me.filter(o => o !== u && !o.by && o.T.cls === 'inf' && o.order.kind === 'attack' && (o.order.target === f || (o.order.target.pent && udist(o.order.target, f) < 30)));
      if (at.reduce((w, o) => w + unitWidth(o), unitWidth(u) / 2) < f.room * BYWAY_FRONT) return false;
      openSpot(L, f.mx - sin(f.a) * BYWAY_BACK, f.mz - cos(f.a) * BYWAY_BACK);
      const gx = L.x, gz = L.z, pts = findWay(L, u.cx, u.cz, gx, gz, WAY_CLIMB, { x: f.mx, z: f.mz, r: BYWAY_BACK * 0.8 });
      let d = 0; pts.forEach((p, i) => { d += hypot(p[0] - (i ? pts[i - 1][0] : u.cx), p[1] - (i ? pts[i - 1][1] : u.cz)); });
      if (!pts.length || d > BYWAY_FAR) return false;
      u.by = { pts, i: 0, on: -1 };
    }
    const b = u.by;
    if (u.engaged || foes.some(o => !o.T.mis && o !== f && !o.pent && udist(u, o) < 40)) { u.by = null; return false; }
    while (b.i < b.pts.length && hypot(b.pts[b.i][0] - u.mx, b.pts[b.i][1] - u.mz) < 12) b.i++;
    if (b.i >= b.pts.length || (b.on === b.i && u.order.kind === 'hold')) { u.by = null; u.byT = 1e9; return false; } // there: at him
    if (b.on !== b.i) { b.on = b.i; moveTo(u, b.pts[b.i][0], b.pts[b.i][1], undefined, false); }
    return true;
  }
  /**
   * The narrowest place on the enemy's way to a standing army, if it is a pass: [x, z, the way out towards him, width].
   * Null when there is open ground all the way. `me` are at their places already.
   */
  function passToHold(side, me, foes) {
    const L = S.land; if (!L.any) return null;
    const home = us => { let x = 0, z = 0; for (const u of us) { x += u.homeX; z += u.homeZ; } openSpot(L, x / us.length, z / us.length); return [L.x, L.z]; };
    const a = home(me), b = home(foes), way = [a, ...(clear(L, a[0], a[1], b[0], b[1]) ? [b] : findWay(L, a[0], a[1], b[0], b[1], WAY_CLIMB))];
    let best = null, gone = 0;
    for (let i = 0; i + 1 < way.length && gone < PASS_NEAR; i++) {
      const dx = way[i + 1][0] - way[i][0], dz = way[i + 1][1] - way[i][1], d = hypot(dx, dz); if (d < 1) continue;
      const ux = dx / d, uz = dz / d;
      for (let k = 0; k < d && gone + k < PASS_NEAR; k += 5) {
        const x = way[i][0] + ux * k, z = way[i][1] + uz * k, l = roomAlong(L, x, z, -uz, ux, PASS_WIDE), r = roomAlong(L, x, z, uz, -ux, PASS_WIDE);
        if (l + r <= PASS_WIDE && (!best || l + r < best[3] - 2)) best = [x + (-uz) * (l - r) / 2, z + ux * (l - r) / 2, atan2(ux, uz), l + r, 0, ux, uz];
      }
      gone += d;
    }
    if (best) { // in the middle of the narrow stretch: its flanks are covered for its whole depth, also after it had to give some ground
      let deep = 0;
      for (let k = 5; k <= PASS_NEAR; k += 5) {
        const x = best[0] + best[5] * k, z = best[1] + best[6] * k;
        if (roomAlong(L, x, z, -best[6], best[5], PASS_WIDE) + roomAlong(L, x, z, best[6], -best[5], PASS_WIDE) > best[3] + 5) break;
        deep = k;
      }
      best[0] += best[5] * deep / 2; best[1] += best[6] * deep / 2;
    }
    return best;
  }
  /**
   * The bank to hold (#229, rule 3): if the enemy's way crosses a ford close to this army's place, the dry ground behind it. In the form of passToHold.
   * There he comes out of the water wet, slow and out of order, between men who stand on dry land.
   */
  function bankToHold(me, foes) {
    const L = S.land; if (!L.wet) return null;
    const home = us => { let x = 0, z = 0; for (const u of us) { x += u.homeX; z += u.homeZ; } openSpot(L, x / us.length, z / us.length); return [L.x, L.z]; };
    const a = home(me), b = home(foes), way = [a, ...findWay(L, a[0], a[1], b[0], b[1], WAY_CLIMB)];
    let gone = 0, near = null;
    for (let i = 0; i + 1 < way.length; i++) {
      const dx = way[i + 1][0] - way[i][0], dz = way[i + 1][1] - way[i][1], d = hypot(dx, dz) || 1;
      for (let k = 0; k < d; k += 2.5) {
        const x = way[i][0] + dx / d * k, z = way[i][1] + dz / d * k, wet = wetAt(L, x, z);
        if (wet && !near) { if (gone + k > BANK_NEAR || gone + k < 1) return null; near = [x, z]; }
        if (near && !wet) { // over on the other side: he comes from there
          const fx = x - near[0], fz = z - near[1], f = hypot(fx, fz) || 1;
          clipLand(L, near[0], near[1], near[0] - fx / f * BANK_BACK, near[1] - fz / f * BANK_BACK);
          return [L.x, L.z, atan2(fx, fz), BANK_WIDE, 0, 0, 0, true];
        }
      }
      gone += d;
    }
    return null;
  }
  /** Does an army that makes no stand hold the bank for a while? If both are the computer's the weaker one does, because somebody has to cross. Settled once. */
  function holdsBank(side, me, foes, A) {
    if (!S.land || !S.land.wet || S.nav) return false;
    if (A.bank === undefined) A.bank = (S.str[side] < S.str[1 - side] || !S.aiSides[1 - side] || (side === 1 && S.str[0] === S.str[1])) && !!bankToHold(me, foes);
    return A.bank;
  }
  /** It has waited long enough: nobody comes, or the enemy shoots it down from the other side. */
  const bankOver = (side, A) => S.t - (A.meleeT || 0) > BANK_QUIET && (S.t > 50 + HOLD_WAIT || losingShoot(side));
  /** The computer looks which fords the enemy watches (FORD_RISK). Kept as a cost for every point of the ground, for the search of the way. */
  function watchFords(foes, A) {
    const L = S.land, wet = L.wet; if (!wet || S.t < (A.lookT || 0)) return;
    A.lookT = S.t + FORD_LOOK; A.looks = (A.looks || 0) + 1; A.risk = null;
    if (A.looks > FORD_LOOKS) { A.lookT = 1e9; return; }
    const risk = new Float64Array(L.n * L.n), near = foes.filter(f => melee(f));
    for (let k = 0; k < risk.length; k++) if (wet[k] === 1) { const x = k % L.n * LATTICE - L.half, z = (k - k % L.n) / L.n * LATTICE - L.half; if (near.some(f => hypot(f.mx - x, f.mz - z) < FORD_WATCH)) risk[k] = FORD_RISK; }
    A.risk = risk;
  }
  /** Foot across a pass, the strongest in front, as many side by side as it is wide. The others in rows close behind, missile troops above them, riders last. */
  function holdPass(me, pass, put) {
    const [px, pz, out, width] = pass, fx = sin(out), fz = cos(out), rx = cos(out), rz = -sin(out);
    const at = (u, side, back) => { clipLand(S.land, px - fx * back, pz - fz * back, px - fx * back + rx * side, pz - fz * back + rz * side); put(u, S.land.x, S.land.z, out, 2); };
    const rows = (list, back, gap, deep) => {
      while (list.length) {
        const row = [list.shift()]; let w = unitWidth(row[0]);
        while (list.length && w + gap + unitWidth(list[0]) * 0.8 <= width) { w += gap + unitWidth(list[0]); row.push(list.shift()); }
        let c = -w / 2; for (const u of row) { const k = unitWidth(u); at(u, c + k / 2, back + halfDepth(u)); c += k + gap; }
        back += deep;
      }
      return back;
    };
    // missile troops who already stand on a ledge over it, within their range, stay there
    const over = u => !!u.T.mis && u.high - H(px, pz) > HIGH_SHOT && hypot(u.mx - px, u.mz - pz) < u.T.mis.range && !clear(S.land, px, pz, u.mx, u.mz);
    me = me.filter(u => { if (over(u)) put(u, u.mx, u.mz, out, 2); return !over(u); });
    let back = rows(me.filter(u => u.T.cls === 'inf').sort((a, b) => b.n * b.K.val - a.n * a.K.val || a.id - b.id), 0, 1, 16);
    back = rows(me.filter(u => u.T.cls === 'skirm'), back, 3, 14);
    back = rows(me.filter(u => u.T.cls === 'archer'), back, 3, 14);
    back = rows(me.filter(u => u.T.cls === 'cap'), back + 4, 3, 14);
    rows(me.filter(u => u.T.cls === 'cav'), back + 4, 3, 16);
  }

  // ---------- AI ----------
  /** Walk to where missile troops will shoot from: with walls on the field, never through a gate ahead of their own foot (#301). */
  function shootFrom(u, x, z) {
    if (S.nav) {
      if (gateOnLine(S.nav, u.mx, u.mz, x, z) >= 0 && !blocked(S.nav, u.mx, u.mz, x, z)) { const g = S.nav.gates[gateOnLine(S.nav, u.mx, u.mz, x, z)], d = gateDepth(g, u.mx, u.mz), k = d / (d - gateDepth(g, x, z)); x = u.mx + (x - u.mx) * Math.max(0, k - 0.05); z = u.mz + (z - u.mz) * Math.max(0, k - 0.05); }
      else [x, z] = thisSide(u, x, z);
      if (hypot(x - u.mx, z - u.mz) < 5) return; // up against it: this will have to do
    }
    const A = S.ai[u.host];
    if (S.land && S.land.wet && !(A.engage && S.t > A.engageT + FORD_SHOTS)) { dryLand(S.land, u.mx, u.mz, x, z); x = S.land.x; z = S.land.z; if (hypot(x - u.mx, z - u.mz) < 5) return; } // not through a ford ahead of the foot (#229)
    moveTo(u, x, z, undefined, false);
  }
  /** Does foot f, which lives from its charge, run at the front of unit u? */
  function chargesAt(f, u) {
    if (f.T.mounted || f.T.chg < HOLD_CHARGERS || f.order.kind !== 'attack' || f.order.target !== u || !f.moving || !f.running || !(f.F.chg > 0) || facingDot(u, f.mx, f.mz) <= 0.5) return false;
    const m = nearestOf(f, u.mx, u.mz);
    return !!m && hypot(m.x - u.mx, m.z - u.mz) < WALL_FOOT && !(S.nav && blocked(S.nav, m.x, m.z, u.mx, u.mz));
  }
  /** The computer raises and lowers the phalanx and the shield wall of one unit of foot (#277). */
  function formUp(u, foes) {
    const T = u.T, up = u.form === T.special;
    let near = 1e9;
    if (T.special === 'phalanx') near = nearestMelee(u, u.mx, u.mz)[1];
    else {
      // horse that rides at its front. A unit that lives from its charge and has foot to run at keeps running, and lowers the wall for it unless horse still comes
      const o = u.order, rush = T.chg >= HOLD_CHARGERS, foot = rush && !u.engaged && o.kind === 'attack' && ready(o.target) && !o.target.T.mounted && !o.target.T.mis && udist(u, o.target) < FORM_FAR;
      if (!up && (u.engaged || foot)) return;
      if (!rush && !u.engaged && foes.some(f => chargesAt(f, u))) u.wallT = S.t;
      if (S.t - u.wallT < WALL_SHOCK) near = 0;
      for (const f of foes) {
        if (!f.T.mounted || !((up && !foot) || (f.moving && !f.engaged && facingDot(u, f.mx, f.mz) > 0.5 && facingDot(f, u.mx, u.mz) > 0.8))) continue;
        const ns = nearestOf(f, u.mx, u.mz); if (ns && !(S.nav && blocked(S.nav, ns.x, ns.z, u.mx, u.mz))) near = Math.min(near, hypot(ns.x - u.mx, ns.z - u.mz));
      }
    }
    const want = keepsFormation(up, near, u.engaged && T.special === 'phalanx') ? T.special : 'normal';
    if (u.form !== want) { u.form = want; if (want !== 'normal') u.loose = u.opened = false; refreshForm(u, false); }
  }
  /**
   * Is this side coming off worse before the lines meet? Its strength against the enemy's has fallen under
   * 80%. Men who never came are not a loss in this battle, so each side is first scaled up by the share of
   * its full strength it brought (#254): a worn army forms its line and shoots like any other, instead of
   * charging in the first second. Two armies that came full compare as they did before #254.
   * An army that was the smaller one from the start has lost nothing yet either (#266): below SMALL of the enemy's
   * strength the share it may fall to goes down with it, so it too forms its line and shoots first.
   */
  function losingShoot(side) {
    return S.str[side] * S.came[1 - side] < S.str[1 - side] * LOSING * Math.min(1, S.odds[side] / SMALL) * S.came[side];
  }
  /** Has this side been under bolts for so many seconds, with no machines of its own to answer (#359)? */
  function underBolts(side, me, foes, wait) {
    return S.boltT[side] > 0 && S.t - S.boltT[side] > wait && foes.some(f => machine(f.T) && unitAmmo(f) > 0) && !me.some(u => machine(u.T) && unitAmmo(u) > 0);
  }
  /**
   * The computer and its machines (#359): behind its foot, where they have an enemy in range and a clear line to him. When friends have been in the way for a while
   * it looks for another place. It does not run from whoever comes: packing up takes longer than he does.
   */
  function boltThink(u, me, foes, A) {
    if (u.engaged || unitAmmo(u) <= 0) return;
    let near = null, nd = 1e9; for (const f of foes) { const d = udist(u, f); if (d < nd) { nd = d; near = f; } }
    const R = rangeTo(u, near), dir = u.side === 0 ? 1 : -1, foot = me.filter(m => m.T.cls === 'inf');
    if (u.order.kind === 'move') { if (!u.order.lane && nd <= R * 0.9) halt(u); return; }
    if (nd > R * 0.95) {
      const k = (nd - R * 0.8) / nd, x = u.mx + (near.mx - u.mx) * k; let z = u.mz + (near.mz - u.mz) * k;
      if (foot.length) { const lim = foot.reduce((n, m) => n + m.mz, 0) / foot.length - dir * BOLT_BEHIND; if ((z - lim) * dir > 0) z = lim; } // never ahead of the foot
      if (hypot(x - u.mx, z - u.mz) > 10) shootFrom(u, x, z);
      return;
    }
    if (!u.masked) { u.maskT = S.t; return; }
    if (S.t - u.maskT < BOLT_MASKED) return;
    u.maskT = S.t + BOLT_MASKED; // if there is no better place it looks again later
    for (const back of [0, 20]) for (const aside of [25, -25, 50, -50, 80, -80]) {
      const x = u.mx + aside, z = u.mz - dir * back;
      if (x !== clampXY(x) || z !== clampXY(z) || !sight(u.mx, u.mz, x, z) || (S.nav && !open(S.nav, u.mx, u.mz, x, z)) || (S.land && overWater(S.land, u.mx, u.mz, x, z, 1))) continue;
      if (foes.some(f => !f.T.mis && hypot(f.mx - x, f.mz - z) < 60)) continue;
      const f = foes.find(f => !f.engaged && hypot(f.mx - x, f.mz - z) < R * 0.95 && sees(u, f, x, z));
      if (f) { moveTo(u, x, z, atan2(f.mx - x, f.mz - z), true, { lane: true }); return; }
    }
  }
  /**
   * The computer's horse archers (#359): from the start they hunt one unit that has no answer to them. Best is slow foot with little
   * shield and no archers beside it. They leave whoever is in a fight alone, because arrows do not ask who is a friend.
   */
  function rideThink(u, me, foes) {
    if (S.t < 3) return;
    if (u.engaged) { const f = meleeFoe(u); if (f && u.meleeT > BREAK_CLEAR && f.state === 'ready') cavRideClear(u, f.mx, f.mz, u.mx - f.mx, u.mz - f.mz, 55); return; }
    const cur = u.order.kind === 'attack' ? u.order.target : null;
    if (cur && ready(cur) && !cur.engaged && S.t < u.preyT) return;
    const bows = foes.filter(outshoots);
    const mid = middle(foes);
    /** Does the straight way to f lead through the middle of his army? */
    const across = f => { const dx = f.mx - u.mx, dz = f.mz - u.mz, k = Math.max(0, Math.min(1, ((mid[0] - u.mx) * dx + (mid[1] - u.mz) * dz) / (dx * dx + dz * dz || 1))); return k < 1 && hypot(u.mx + dx * k - mid[0], u.mz + dz * k - mid[1]) < RIDE_OUT * 0.6; };
    let best = null, bs = 1e9;
    for (const f of foes) {
      if (f.engaged || (bows.includes(f) && bows.length < foes.length)) continue; // archers last of all: they win that
      let sc = (60 + udist(u, f)) * (1 + 0.15 * f.T.shd) * (1 + 0.7 * bows.filter(b => b !== f && udist(b, f) < 100).length);
      if (kiting(f) || f.T.cls === 'cap') sc *= 2.5; else if (f.T.mounted && f.T.run >= 7.5) sc *= 1.8; else if (f.T.run < 4.2) sc *= 0.7;
      sc *= 1 + 0.2 * foes.filter(o => o !== f && udist(o, f) < 80).length; // rather one at the end of his line than one in the middle
      if (across(f)) sc *= 1.6;
      if (f === cur) sc *= 0.7;
      if (sc < bs) { bs = sc; best = f; }
    }
    if (!best) { // nobody worth an arrow: back to its own people until there is
      if (cur) halt(u);
      const m = middle(footOf(me.filter(o => o !== u))); if (!m) return;
      const x = clampXY(m[0]), z = clampXY(m[1] - (u.side === 0 ? 1 : -1) * RIDE_FOOT);
      if (u.order.kind === 'hold' && hypot(u.mx - x, u.mz - z) > 2 * RIDE_FOOT && !(S.nav && !open(S.nav, u.mx, u.mz, x, z))) moveTo(u, x, z, atan2(mid[0] - x, mid[1] - z), true);
      return;
    }
    u.preyT = S.t + PREY_TIME;
    if (best !== cur) orderAttack([u], best);
  }
  function aiThink(side) {
    const me = S.units.filter(u => u.side === side && ready(u));
    const foes = S.units.filter(u => u.side !== side && ready(u));
    if (!foes.length || !me.length) return;
    const A = S.ai[side], dir = side === 0 ? 1 : -1, t = S.t;
    let minD = 1e9;
    for (const u of me) if (u.T.cls === 'inf' || u.T.cls === 'cav') for (const f of foes) if (!rides(f.T)) minD = Math.min(minD, udist(u, f)); // horse archers who ride up do not pull it out of its line (#359)
    const archers = me.filter(u => u.T.cls === 'archer'), guns = me.find(u => machine(u.T));
    const ammo = archers.reduce((a, u) => a + unitAmmo(u), 0);
    if (S.land && !A.engage) {
      // on high ground it lets the enemy come (#229). Charging troops go when he is on the slope (#319)
      const foot = me.filter(u => u.T.cls === 'inf'), men = foot.reduce((a, u) => a + u.n, 0), rush = men > 0 && foot.reduce((a, u) => a + u.n * u.T.chg, 0) / men >= HOLD_CHARGERS;
      let far = 1e9; if (rush) for (const u of foot) for (const f of foes) if (!f.T.mis) far = Math.min(far, udist(u, f));
      A.high = holdsHigh(side, me, foes);
      A.eager = rush && A.high; if (A.eager) minD = far;
    }
    if (!A.engage && (t > (A.high ? 50 + HOLD_WAIT : 50) || minD < (A.eager ? HOLD_RUN : A.high ? HOLD_NEAR : 75) || (archers.length && ammo === 0) || losingShoot(side) || underBolts(side, me, foes, BOLT_WAIT))) { A.engage = true; A.engageT = t; }

    // captain: rally first
    // the general, or the officer holding his banner (#43), rallies first
    const bh = bannerHolder(side);
    if (bh && S.rallyCd[side] <= 0) {
      const rr = command(side)[2];
      if (S.units.some(u => u.side === side && u.state === 'routing' && u.n / u.start >= 0.25 && hypot(u.mx - bh.x, u.mz - bh.z) < rr)) captainRally(side);
    }

    if (S.siege ? mind.think(side, me, foes, A) : standing(side, me, foes, A)) return;
    if (S.land && A.engage) watchFords(foes, A);
    if (S.land) groundPlan(side, me, foes, A);

    for (const u of me) {
      if ((u.order.kind === 'move' && u.order.auto) || (S.siege && u.minded === S.tick)) continue;
      const T = u.T;
      if (T.cls === 'cav') { cavThink(u, me, foes, A); continue; }
      if (rides(T) && unitAmmo(u) > 0) { rideThink(u, me, foes); continue; }
      if (A.engage && u.idleT > 25 && T.cls !== 'cap' && !(machine(T) && (unitAmmo(u) > 0 || me.some(m => !m.T.mis))) && !oneCharge(T) && !(rides(T) && me.length > 1)) {
        let near = null, nd = 1e9; for (const f of foes) { const d = udist(u, f); if (d < nd) { nd = d; near = f; } }
        if (near) {
          if (T.mis && unitAmmo(u) > 0) { const k = Math.max(0, (nd - T.mis.range * 0.6) / nd); shootFrom(u, u.mx + (near.mx - u.mx) * k, u.mz + (near.mz - u.mz) * k); }
          else orderAttack([u], near);
          u.idleT = 0; continue;
        }
      }
      if (T.cls === 'cap') {
        const inf = me.filter(o => o.T.cls === 'inf'), alone = !me.some(o => o !== u);
        const [riders, share] = guardStrength(u.n, u.start, T.men, alone);
        if (S.t > LAST_LEG && (S.nav || S.land || S.armies.some(a => a.stand)) && !me.some(o => o.T.cls === 'inf' || o.T.cls === 'cav')) {
          // the remains of two armies must not wait for each other behind a wall for ever (#301)
          if (!u.engaged && u.order.kind !== 'attack') { const f = S.nav ? byWay(u, foes) : foes.reduce((a, b) => udist(u, a) <= udist(u, b) ? a : b); if (f) orderAttack([u], f); }
          continue;
        }
        // wait 45 m behind the middle of the infantry, where the general inspires and rallies it
        const followLine = () => {
          let x = 0, z = 0; for (const o of inf) { x += o.mx; z += o.mz; } x /= inf.length; z /= inf.length;
          const tx = x, tz = z - dir * 45;
          if (hypot(u.mx - tx, u.mz - tz) > 25 && u.order.kind !== 'move') moveTo(u, tx, tz, dir > 0 ? 0 : PI, false);
        };
        if ((riders < CAP_MIN || (u.engaged && u.order.kind !== 'attack')) && !alone) {
          // a weakened guard, or one caught in a fight it did not choose, rides clear of enemy
          // foot instead of standing to be cut down, while it still has an army to command;
          // riders can now be hit (issue #12)
          const o0 = u.order; evade(u, true); if (u.order !== o0) continue;
        }
        // a guard that came with few riders but has not been mauled still follows its infantry (#254)
        if (riders < CAP_MIN && share >= CAP_MIN && inf.length) { followLine(); continue; }
        if (riders < CAP_MIN) { if (u.order.kind !== 'move' && hypot(u.mx - u.homeX, u.mz - u.homeZ) > 20) moveTo(u, u.homeX, u.homeZ, undefined, true); continue; }
        if (u.engaged && u.order.kind === 'attack') {
          // hit and pull out (#144): the guard charges, then rides clear and charges again instead
          // of grinding in a melee until the general falls. Alone against men in iron he stays in: they walk up too slowly for it ever to end (#359)
          const foe = meleeFoe(u);
          if (foe && !(alone && inIron(foe.T)) && capPullOut(u.meleeT, !!foe.T.mounted, foe.state === 'ready' && foe.mlabel !== 'Wavering', u.n * u.K.val, foe.n * foe.K.val, !!foe.T.mis)) {
            cavRideClear(u, foe.mx, foe.mz, u.mx - foe.mx, u.mz - foe.mz, 55);
            continue;
          }
        }
        if (u.engaged || (u.order.kind === 'attack' && ready(u.order.target))) continue;
        const byD = list => list.sort((a, b) => udist(u, a) - udist(u, b))[0];
        if (u.fire > 3 && riders >= CAP_FIGHT) {
          // under missile fire from a unit no enemy melee troops are guarding: ride it down
          // instead of standing still and taking it (issue #12)
          const exposed = byD(foes.filter(f => f.T.mis && udist(u, f) < f.T.mis.range + 20
            && !foes.some(g => !g.T.mis && udist(g, f) < 40)));
          if (exposed) { orderAttack([u], exposed); continue; }
        }
        if (A.engage && t - A.engageT > 25) {
          // hit an enemy unit already locked in melee, preferably in the flank
          const busy = byD(foes.filter(f => f.engaged && f.T.cls !== 'cap'));
          if (busy && udist(u, busy) < 220 && !(S.nav && !open(S.nav, u.mx, u.mz, busy.mx, busy.mz))) {
            // its front rank faces our line, so ride round to its side and rear first (issue #12)
            const fx = sin(busy.a), fz = cos(busy.a), rx = cos(busy.a), rz = -sin(busy.a);
            const ox = u.mx - busy.mx, oz = u.mz - busy.mz, od = hypot(ox, oz) || 1;
            if ((ox * fx + oz * fz) / od > -0.3) {
              const side = ox * rx + oz * rz >= 0 ? 1 : -1, off = unitWidth(busy) / 2 + 18;
              const wx = busy.mx + rx * side * off - fx * 15, wz = busy.mz + rz * side * off - fz * 15;
              if (hypot(wx - u.mx, wz - u.mz) > 10 && sight(u.mx, u.mz, wx, wz)) { moveTo(u, wx, wz, undefined, true, { auto: true }); continue; }
            }
            orderAttack([u], busy); continue;
          }
          const soft = byD(foes.filter(f => f.T.mis || f.mlabel === 'Wavering'));
          if (soft && udist(u, soft) < 160 && !(S.nav && !open(S.nav, u.mx, u.mz, soft.mx, soft.mz)) && riders >= CAP_HUNT) { orderAttack([u], soft); continue; }
          if (!inf.length && riders >= CAP_FIGHT) { const any = byD(foes.slice()); if (any) { orderAttack([u], any); continue; } }
        }
        if (inf.length) followLine();
        continue;
      }
      if (T.cls === 'inf') {
        if (!A.engage) {
          if (A.eager && T.special !== 'testudo') {
            // it waits on high ground under arrows: loose order gives them fewer men to hit. It closes up as he comes near
            const open = !u.moving && minD > STAND_READY && (u.fire > 2 || (u.loose && u.fire > 0.5));
            if (T.special === 'phalanx') formUp(u, foes);
            if (u.form === 'phalanx') { /* he is near: closed ranks */ }
            else if (u.form !== 'normal' || u.loose !== open) { u.form = 'normal'; u.loose = u.opened = open; refreshForm(u, false); }
          } else if (T.special === 'phalanx') formUp(u, foes); // it gives no cover from arrows, so under fire alone it stays down
          else if (T.special === 'wall' && !(u.fire > 2)) formUp(u, foes); // horse that comes at a line which still waits (#277)
          else if (T.special) { const want = u.fire > 2 ? T.special : 'normal'; if (u.form !== want) { u.form = want; refreshForm(u, false); } }
          if (!u.lineSet && t > 6 && !(S.nav && !open(S.nav, u.mx, u.mz, u.homeX, -dir * 70))) { u.lineSet = true; if (A.line) moveTo(u, u.homeX + A.line[0], u.homeZ + A.line[1], dir > 0 ? 0 : PI, false); else moveTo(u, u.homeX, -dir * 70, dir > 0 ? 0 : PI, false); }
        } else {
          if (u.form === 'testudo' || u.opened) { u.form = 'normal'; if (u.opened) u.loose = u.opened = false; refreshForm(u, false); }
          if (T.special && T.special !== 'testudo') formUp(u, foes);
          if (fighting(u)) { if (u.room > 0 || (S.land && S.land.wet)) pressOn(u); continue; }
          if (A.round && marchRound(u, foes, A)) continue;
          if (oneCharge(T) && inReserve(u, me, foes, A)) continue;
          if (u.form === 'phalanx') {
            // it turns too slowly to go for one enemy while another walks up to its side: it faces whoever is nearest (#277)
            const f = nearestMelee(u, u.mx, u.mz)[0];
            if (f && sight(u.mx, u.mz, f.mx, f.mz)) { if (u.order.kind !== 'attack' || u.order.target !== f) orderAttack([u], f); continue; }
          }
          const ot = u.order.kind === 'attack' ? u.order.target : null;
          if (S.land && (u.by || (ot && ready(ot))) && byway(u, ot, me, foes)) continue;
          // keep an attack, except a chase after riders who are not fighting and have got away (#18)
          if (ot && ready(ot) && !((ot.T.cls === 'cav' || kiting(ot)) && !ot.engaged && udist(u, ot) > (ot.T.cls === 'cav' ? 40 : 30))) continue;
          let best = null, bs = 1e9;
          for (const f of foes) {
            let sc = S.nav ? wayDist(u, f) : udist(u, f); if (kiting(f)) sc *= 2.5; else if (f.T.mis) sc *= 0.85; // foot cannot catch skirmishers who throw and run either (#106)
            if (S.land) sc *= 1 + UPHILL_AWAY * Math.max(0, above(f, u)); // rather one it need not climb to (#229)
            if (f.mlabel === 'Wavering') sc *= 0.8; if (f.T.cls === 'cap') sc *= 1.3; if (f.T.cls === 'cav' && !f.engaged) sc *= 2.5; // foot cannot catch riders (#18)
            if (guns && !f.T.mis && udist(f, guns) < BOLT_GUARD) sc *= 0.5; // he is at the machines (#359)
            if (oneCharge(T)) sc *= (f.T.special === 'phalanx' ? PICK_POINTS : f.T.cls === 'inf' && f.T.arm >= ARMORED ? PICK_ARMOR : 1) * (f.engaged && f.T.cls === 'inf' ? PICK_BUSY : 1); // the Mourned (#359)
            const already = me.filter(m => m !== u && m.order.kind === 'attack' && m.order.target === f).length;
            sc *= 1 + already * 0.35;
            if (sc < bs) { bs = sc; best = f; }
          }
          if (best) orderAttack([u], best);
        }
      } else {
        if (t < (T.cls === 'skirm' ? 2 : 5)) continue;
        if (machine(T)) { boltThink(u, me, foes, A); continue; }
        if (unitAmmo(u) <= 0) {
          if (A.engage && !u.engaged && u.order.kind !== 'attack') {
            const tg = foes.filter(f => f.T.mis).sort((a, b) => udist(u, a) - udist(u, b))[0];
            if (tg && udist(u, tg) < 120) orderAttack([u], tg);
          }
          continue;
        }
        let near = null, nd = 1e9; for (const f of foes) { const d = udist(u, f); if (d < nd) { nd = d; near = f; } }
        if (!near) continue;
        const R = rangeTo(u, near);
        if (A.eager && !A.engage && A.line && T.cls === 'archer') {
          // the line waits on high ground: its archers stand close behind it, where they reach furthest down the slope, and not where the first skirmisher comes in range
          const x = clampXY(u.homeX + A.line[0]), z = clampXY(me.filter(m => m.T.cls === 'inf').reduce((z, m, i, l) => z + m.homeZ / l.length, 0) + A.line[1] - dir * HOLD_ARCHERS);
          if (hypot(u.mx - x, u.mz - z) > 8) { if (u.order.kind !== 'move') shootFrom(u, x, z); continue; }
        }
        if (nd > R * 0.95) {
          if (u.order.kind !== 'move') { const k = (nd - R * 0.8) / nd; shootFrom(u, u.mx + (near.mx - u.mx) * k, u.mz + (near.mz - u.mz) * k); }
        } else if (u.order.kind === 'move') halt(u);
      }
    }
  }

  function checkVictory() {
    if (S.over) return;
    const alive = [0, 1].map(sd => S.units.some(u => u.side === sd && ready(u)));
    if (!alive[0] || !alive[1]) {
      S.lostT++;
      if (S.lostT >= 3) {
        S.over = true; S.winner = alive[0] ? 0 : alive[1] ? 1 : -1;
        event(S.winner, S.winner === 0 ? 'The enemy army is broken!' : 'Your army is broken!');
      }
    } else S.lostT = 0;
  }

  // ---------- main step ----------
  function step(dt = DT) {
    if (!S.started) return;
    S.tick++;
    S.t += dt;
    for (let h = 0; h < S.hosts.length; h++) S.rallyCd[h] = Math.max(0, S.rallyCd[h] - dt);
    // a fallen banner is taken up after BANNER_PICKUP seconds (#43)
    for (let h = 0; h < S.hosts.length; h++) if (S.bannerT[h] > 0 && (S.bannerT[h] -= dt) <= 0) takeBanner(h);
    buildGrid();
    S.mT -= dt;
    if (S.mT <= 0) { S.mT = 0.5; computeStrength(); for (let h = 0; h < S.hosts.length; h++) if (S.stand[h]) endStand(h); for (const u of S.units) morale(u); }
    S.aT -= dt;
    if (S.aT <= 0) { S.aT = 1; for (let sd = 0; sd < 2; sd++) if (S.aiSides[sd] && !S.over && !S.commands[sd].length) aiThink(sd); checkVictory(); }
    GENERALS.step();
    if (S.waves.length && S.tick % 10 === 0) waveStep();
    if (S.siege) siege.step(dt);
    for (const u of S.units) { u.lagSum = 0; u.lagN = 0; if (active(u)) unitStep(u, dt); u.fightN = 0; u.contactN = 0; u.tgx = 0; u.tgz = 0; u.fN = 0; u.fL = 0; u.fR = 0; }
    if (S.nav || S.land) for (const s of S.soldiers) { s.ox = s.x; s.oz = s.z; }
    for (const s of S.soldiers) if (s.alive) soldierStep(s, dt);
    separate();
    if (S.siege) siege.block(); // nobody walks through the ram (#373)
    if (S.nav) keepOut();
    if (S.land) keepOff();
    projStep(dt);
    for (const u of S.units) {
      if (!active(u)) continue;
      u.lag = u.lagN ? u.lagSum / u.lagN : 0;
      u.pFightN = u.fightN; u.pContactN = u.contactN; if (u.fightN) { u.ptx = u.tgx / u.fightN; u.ptz = u.tgz / u.fightN; }
      u.pfN = u.fN; if (u.fN) { u.pfL = u.fL / u.fN; u.pfR = u.fR / u.fN; }
      u.idleT = (u.state === 'ready' && u.order.kind === 'hold' && !u.engaged && !u.fireTarget) ? (u.idleT || 0) + dt : 0;
      let sx = 0, sz = 0, c = 0;
      for (const s of u.soldiers) if (s.alive) { sx += s.x; sz += s.z; c++; }
      if (c) { u.mx = sx / c; u.mz = sz / c; }
      if (c && S.land && (S.tick + u.id) % 5 === 0) { let h = 0, w = 0; for (const s of u.soldiers) if (s.alive) { h += H(s.x, s.z); if (S.land.wet && wetAt(S.land, s.x, s.z) === 1) w++; } u.high = h / c; u.wade = w / c; if (u.wade > FORD_BREAK && u.form !== 'normal' && ready(u)) refreshForm(u, false); }
      if (u.n <= 0) {
        u.state = u.fled > 0 ? 'gone' : 'destroyed'; u.mlabel = u.fled > 0 ? 'Fled' : 'Destroyed';
        if (u.fled === 0) event(u.side, `${u.name} ${verb(u, 'has', 'have')} been destroyed`);
        continue;
      }
      const e7 = exp(-dt / 7);
      u.recent *= e7; u.recentK *= e7; u.fire *= exp(-dt / 5); u.flank *= exp(-dt / 6);
      u.rallyBonus *= exp(-dt / 20); u.capShock *= exp(-dt / 90);
      if (u.nerve) u.nerve *= exp(-dt / NERVE_FADE);
      if (u.wade && !u.T.mounted) u.coh = Math.max(Math.min(u.coh, FORD_COH), u.coh - FORD_LOOSE * u.wade * dt); // the ranks loosen in a ford (#229)
      else if (!u.T.mounted) u.coh = cohesionStep(u.coh, discipline(u.T), u.engaged, dt);
      if (u.dirty && (u.closeT -= dt) <= 0 && u.state === 'ready') assignSlots(u, false);
    }
  }


  // ---------- orders that used to be direct state writes ----------
  function start() { if (!S.started) { S.started = true; GENERALS.begin(); } }
  function setAI(side, v) { S.aiSides[side] = !!v; }

  // ---------- a shut gate (#373) ----------
  /** The next point on the way of the ram or the roof: round the corners of the wall, and round steep ground and deep water. */
  function rollWay(e, x, z, tx, tz) {
    const h = route(S.nav, x, z, tx, tz); if (h) { tx = h.x; tz = h.z; }
    const L = S.land; if (!L || (clear(L, x, z, tx, tz) && !(L.wet && overWater(L, x, z, tx, tz)))) return [tx, tz];
    let w = e.path; if (!w || w.x !== tx || w.z !== tz) w = e.path = { x: tx, z: tz, i: 0, pts: findWay(L, x, z, tx, tz, WAY_CLIMB) };
    while (w.i < w.pts.length - 1 && hypot(w.pts[w.i][0] - x, w.pts[w.i][1] - z) < 2) w.i++;
    return w.pts[w.i] || [tx, tz];
  }
  // The rules are in siege.ts, what the computer does in siege-ai.ts. This is all they get from here.
  const lent = { S: () => S, half: () => HALF, rnd, H, event, kill, halt, told, moveAnchor, moveTo, holdLine, halfDepth, unitWidth, fitGate, unitAmmo, query, orderAttack, standing, giveCharge, clampXY, shotAt: u => autoTarget(u), shootAt: (u, tg) => { face(u, tg); u.fireTarget = tg; }, outOfShot, goAt: (u, target) => { u.order = { kind: 'attack', target }; u.volPost = null; u.pursueT = 0; u.charged = false; },
    ground: (x, z, dx, dz) => (S.land ? slopePace(gradeAt(S.land, x, z, dx, dz)) * (wetAt(S.land, x, z) ? FORD_PACE : 1) : 1), way: rollWay };
  const siege = siegeRules(lent), mind = siegeMind(lent, siege), { orderSiege, orderBreach, orderFire, orderDrop, orderLight } = siege;

  // ---------- order log and replay ----------
  // Every order a player gives goes through issue(), which stamps it with the current tick.
  // Replaying the log from the same seed reproduces the battle exactly.
  const GENERALS = makeGenerals({ get S() { return S; }, get HALF() { return HALF; }, H, moveTo, halt, orderAttack, orderPlace, applyLoose: (u, form, loose) => { u.form = form; u.loose = loose; refreshForm(u, false); },
    unitAmmo, unitWidth, halfDepth, nearestOf, meleeFoe, kiting, fighting, formUp, evade, cavThink, cavRideClear, rally: hostRally, rout, event, bannerHolder, command, facingDot, rangeTo });
  const ORDER_FNS = { orderArmy: GENERALS.orderArmy, takeUnits: GENERALS.takeUnits, giveBack: GENERALS.giveBack, placeArmy: GENERALS.placeArmy, orderMove, orderAttack, orderHalt, orderNextWave, setRun, setFire, setSkirm, setGuard, setLoose,
    setSpecial, setWidth, turnUnits, setGroup, applyPreset, captainRally, start, setAI, orderPlace, orderSiege, orderBreach, orderFire, orderDrop, orderLight };
  const isUnit = a => a && typeof a === 'object' && Array.isArray(a.soldiers);
  function encode(a) {
    if (Array.isArray(a)) return { units: a.map(u => u.id) };
    if (isUnit(a)) return { unit: a.id };
    return a;
  }
  function decode(a) {
    if (a && typeof a === 'object' && Array.isArray(a.units)) return a.units.map(i => S.units[i]);
    if (a && typeof a === 'object' && typeof a.unit === 'number') return S.units[a.unit];
    return a;
  }
  function issue(kind, ...args) {
    S.orderLog.push({ tick: S.tick, kind, args: args.map(encode) });
    return ORDER_FNS[kind](...args);
  }
  function replay(opts, log, ticks) {
    init(opts);
    let i = 0;
    const give = () => { while (i < log.length && log[i].tick <= S.tick) { const e = log[i++]; S.orderLog.push(e); ORDER_FNS[e.kind](...e.args.map(decode)); } };
    if (!ticks) give(); // armies that are set up and have not started yet (#124)
    while (S.tick < ticks) {
      give();
      if (!S.started) break;
      step(DT);
    }
    return S;
  }

  // FNV-1a hash of the battle state. Equal hashes mean identical battles.
  function hash() {
    let h = 0x811c9dc5;
    const f = new Float64Array(1), b = new Uint8Array(f.buffer);
    const num = v => { f[0] = v; for (let i = 0; i < 8; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193); } };
    const str = t => { for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); } };
    num(S.t); num(S.tick); num(S.winner);
    for (const u of S.units) { str(u.state); num(u.n); num(u.morale); }
    for (const s of S.soldiers) { num(s.x); num(s.z); num(s.alive ? 1 : 0); }
    if (S.siege) siege.sum(num);
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  const wrap = k => (...a) => issue(k, ...a);

  return {
    DT, get HALF() { return HALF; }, TYPES, ARMIES, H, init, step, replay, hash, unitAmmo, active,
    orderMove: wrap('orderMove'), orderAttack: wrap('orderAttack'), orderHalt: wrap('orderHalt'),
    orderNextWave: wrap('orderNextWave'), nextWave,
    setRun: wrap('setRun'), setFire: wrap('setFire'), setSkirm: wrap('setSkirm'), setGuard: wrap('setGuard'),
    setLoose: wrap('setLoose'), setSpecial: wrap('setSpecial'), setWidth: wrap('setWidth'),
    tooSteep: (x, z) => !!(S && S.land && S.land.steep[pointAt(S.land, x, z)]), // deep water is not steep
    turnUnits: wrap('turnUnits'), setGroup: wrap('setGroup'), applyPreset: wrap('applyPreset'),
    captainRally: wrap('captainRally'), start: wrap('start'), setAI: wrap('setAI'),
    placeAt, orderPlace: wrap('orderPlace'),
    orderArmy: wrap('orderArmy'), previewArmy: GENERALS.previewArmy, takeUnits: wrap('takeUnits'), giveBack: wrap('giveBack'), placeArmy: wrap('placeArmy'),
    orderSiege: wrap('orderSiege'), orderBreach: wrap('orderBreach'), orderFire: wrap('orderFire'), orderDrop: wrap('orderDrop'), orderLight: wrap('orderLight'), siegeWork: siege.siegeWork, mayFire: siege.mayFire, wallPiece: siege.wallPiece,
    get S() { return S; },
  };
})();
