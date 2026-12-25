// Decides what a battle sounds like from where the player is. It reads the battle and never writes to
// it, gives no orders and imports nothing from the sim. All it does is call SoundOut (engine.ts).
//
// Loops, blended by distance. How loud each is heard from where is in mix.ts:
//   march.feet   marching feet and clanking gear, from the moment men start to walk (Eric, Dec 22, 2026).
//                Its loudness follows how many are on the move and how far away they are, so an enemy
//                host is heard coming before it arrives.
//   march.murmur low voices under it. It starts with the march and dies away more slowly.
//   clash.crowd  the crowd of a melee, by how many men are fighting. It is faint but there from the
//                highest drone view, and stops growing 20 m out, where the single blows take over.
//   hooves.run   riders at a canter or faster. It swells as a charge comes in.
//   rout.crowd   men running away.
//   wind.field   always there. A little more the higher the camera is, and less when the battle is loud.
// Single sounds:
//   clash.near   blows. A soldier's `lunge` jumps to 1 when he strikes. The closest new blows are played,
//                each from its own direction. They fade out by 45 m, so from the drone's usual height
//                there are none.
//   the rest     units charging, striking home and breaking: units.ts. Missiles and the wounded: near.ts.
import type { BattleStateView, SoldierView } from '../render/sim-view';
import type { SoundOut } from './engine';
import { AIR, Budget, CLASH, distance, ease, FAINT, FLEEING, GALLOP, lufsOf, panTo, START_DB, volume, CROWD, FEET, FLIGHT, HOOVES, MURMUR, NEAR, WIND, type Curve, type Ear } from './mix';
import { Near } from './near';
import { CANTER, Units } from './units';

export { CROWD, FEET, LOOPS, MURMUR, NEAR, type Ear } from './mix';

/** Single blows are heard this far, metres, and how loud one at arm's length is. Above 1, so it stands out over the crowd. */
const REACH = 45, BLOW = 1.4;
/** The loops are adjusted this often, seconds: often enough to follow a zoom. */
const BED_EVERY = 0.1;

/** Loudness of one blow at a distance in metres. */
export function blowGain(d: number): number { return d >= REACH ? 0 : BLOW * (1 - d / REACH) ** 2 / (1 + d / 12); }
/** What one fighting man adds to the crowd at a distance in metres, 1 close by. */
export function crowdShare(d: number): number { return CLASH.share(d); }
/** Volume of the crowd from the sum of the shares. */
export function crowdGain(sum: number): number { return CLASH.ofShares(sum); }

/** A man is on the move above this speed, m/s. A walk is about 2; men dressing their ranks shuffle more slowly. */
const MOVING = 0.6;
/**
 * The march layers use the crowd's curve, this much quieter for the same number of men (volume, 1 is
 * equal). A whole army of 576 walking 115 m away is heard at about -32 LUFS (feet) and -36 (murmur),
 * well under the clash of the same army.
 */
const FEET_VOL = 10 ** (-8 / 20), MURMUR_VOL = 10 ** (-12 / 20);
/** Seconds the march takes to swell and to die away. Talk outlasts the last step. */
const SWELL = 0.8, FEET_FADE = 0.9, MURMUR_FADE = 4;
/** Below this part of the men in earshot on the move, there is no march: a few stragglers are not an army. */
const FEW = 0.02;
/** Below this part the march thins out to nothing, so a halt sounds like a halt. */
const FULL = 0.12;
/** The march steps back this much, dB, once this part of what is in earshot is fighting, so the clash rises out of it. */
const DUCK = 9, DUCK_AT = 0.07;
/** Two armies on the move are no louder than this (volume before the step back), so the clash has somewhere to go. */
const FEET_TOP = 0.4, MURMUR_TOP = 0.25; // halved after "Murmur and March is too loud now" (Eric, Dec 22, 2026)
/**
 * The lines meet: the crowd comes in this much louder, dB, and settles over this many seconds of battle
 * sound. A few skirmishers are not the lines meeting: it takes this part of what is in earshot. It
 * happens again only after a lull this long below that.
 */
const CRASH = 6, CRASH_FADE = 5, LULL = 12, MET = 0.02;
/** Hooves come and go this fast, seconds, and men running away. */
const GALLOP_UP = 0.35, GALLOP_DOWN = 1.2, FLIGHT_UP = 0.6, FLIGHT_DOWN = 2.5;
/** The wind gives way over this range of loudness of everything else, LUFS, by this much at most, dB, and this slowly, seconds. */
const CALM = -34, LOUD = -22, SINK = 7, SINK_TIME = 1.5;

/** One loop that follows a kind of men: who does it now, against all who could, and from where. */
class Layer {
  private all = 0; private now = 0; private x = 0; private z = 0; private part = 0;
  constructor(private readonly cue: string, private readonly curve: Curve, private readonly up: number, private readonly down: number) {}
  clear(): void { this.part = 0; }
  begin(): void { this.all = this.now = this.x = this.z = 0; }
  /** A man at a distance. weight: 0 if he does not do it, 1 if he does, more if he counts for more. */
  add(d: number, dx: number, dz: number, weight: number): void {
    const w = this.curve.share(d); this.all += w;
    if (weight > 0) { this.now += w * weight; this.x += w * weight * dx; this.z += w * weight * dz; }
  }
  /** The men are eased, not the volume, so a zoom is followed at once. Returns the volume it was set to. */
  end(out: SoundOut, ear: Ear, dt: number): number {
    this.part = ease(this.part, this.all > 0 ? this.now / this.all : 0, dt, this.up, this.down);
    const g = this.part > 0.002 && this.all > 0 ? this.curve.ofShares(this.all * this.part) : 0, v = lufsOf(this.cue) + START_DB + 20 * Math.log10(g || 1e-6) > FAINT ? g : 0;
    out.bed(this.cue, v, this.now > 0 ? panTo(ear, this.x / this.now, this.z / this.now, Math.hypot(this.x, this.z) / this.now) : 0);
    return v;
  }
}

/** What a man is, noted once at the start of a battle. */
const RIDER = 1, SHOOTER = 2;

export class BattleListener {
  private S: BattleStateView | null = null;
  private last = new Float32Array(0);
  /** By soldier: what he is, his unit's place in S.units, and his `surge` and `mcd` when last seen. */
  private kind = new Uint8Array(0); private unit = new Int16Array(0); private surge = new Float32Array(0); private mcd = new Float32Array(0);
  /** False until every man's lunge has been noted once, so a battle joined half way does not start with a crash. */
  private primed = false;
  private quiet = true;
  /** Blows that may still be played. It refills with real time, so 4x speed plays no more of them than 1x. */
  private readonly blows: Budget;
  private bedT = 0;
  /** How much of what is in earshot is on the move, 0 to 1, eased. The men are eased, not the volume, so a zoom is followed at once. */
  private feet = 0; private murmur = 0;
  /** What is left of the crash when the lines met, 1 to 0, and seconds since the lines were last locked. */
  private crash = 0; private lull = LULL;
  /** How far the wind has given way, 0 to 1. */
  private sunk = 0;
  /** Closest blows of this frame, nearest first. */
  private readonly pick: { i: number; d: number }[] = [];
  private readonly hooves = new Layer(HOOVES, GALLOP, GALLOP_UP, GALLOP_DOWN);
  private readonly flight = new Layer(FLIGHT, FLEEING, FLIGHT_UP, FLIGHT_DOWN);
  private readonly units: Units;
  private readonly near: Near;

  /** perSecond: single blows a second at most. */
  constructor(private readonly out: SoundOut, perSecond: number) {
    this.blows = new Budget(perSecond, perSecond / 4); this.units = new Units(out); this.near = new Near(out);
  }

  private begin(S: BattleStateView): void {
    const men = S.soldiers, n = men.length, at = new Map<SoldierView, number>();
    this.S = S; this.last = new Float32Array(n); this.surge = new Float32Array(n); this.mcd = new Float32Array(n); this.kind = new Uint8Array(n); this.unit = new Int16Array(n).fill(-1);
    for (let i = 0; i < n; i++) at.set(men[i]!, i);
    (S.units ?? []).forEach((u, k) => { for (const s of u.soldiers) { const i = at.get(s); if (i !== undefined) { this.unit[i] = k; this.kind[i] = (u.T.mounted ? RIDER : 0) | (u.T.mis ? SHOOTER : 0); } } });
    this.primed = false; this.feet = this.murmur = this.crash = this.sunk = 0; this.lull = LULL; this.hooves.clear(); this.flight.clear();
    this.units.begin(S); this.near.begin(S);
  }

  /** Once per drawn frame, before the drawing code runs. dt in real seconds. live: the battle is moving. */
  frame(S: BattleStateView, ear: Ear, dt: number, live: boolean): void {
    if (S !== this.S || S.soldiers.length !== this.last.length) { // a new battle, or a replay from the start
      this.begin(S); this.out.silence(); this.quiet = true;
    }
    if (!live) {
      if (!this.quiet) { this.out.silence(); this.quiet = true; }
      this.primed = false; // time may pass unseen (a replay catching up)
      return;
    }
    this.quiet = false;
    this.blows.refill(dt);

    const men = S.soldiers, last = this.last, pick = this.pick, room = this.blows.whole, primed = this.primed, units = this.units;
    const beds = (this.bedT -= dt) <= 0;
    let sum = 0, px = 0, pz = 0, all = 0, walk = 0, wx = 0, wz = 0;
    pick.length = 0;
    if (beds) { this.hooves.begin(); this.flight.begin(); units.count(); }
    for (let i = 0; i < men.length; i++) {
      const s = men[i]!, l = s.lunge, struck = primed && l > last[i]! + 0.1, kind = this.kind[i]!;
      last[i] = l;
      if (kind) {
        if (kind & RIDER) { const g = s.surge > 0 ? 1 : 0; if (primed && s.alive && (struck || g > this.surge[i]!)) units.drove(S, ear, this.unit[i]!, s, g > this.surge[i]!); this.surge[i] = g; }
        // his `mcd` jumps up when he has shot. New orders move it too, but never that far.
        else { const m = s.mcd; if (primed && m > this.mcd[i]! + 0.5 && m > 0.7 * s.u.T.mis!.reload && s.alive) this.near.shot(this.unit[i]!, s); this.mcd[i] = m; }
      }
      if (!s.alive || (!beds && !struck)) continue;
      const dx = s.x - ear.x, dz = s.z - ear.z, d = Math.sqrt(dx * dx + dz * dz + ear.y * ear.y);
      if (beds) {
        const w = crowdShare(d), v2 = s.vx * s.vx + s.vz * s.vz, k = this.unit[i]!, flees = s.state === 'rout', fast = (kind & RIDER) !== 0 && v2 > CANTER * CANTER; all += w;
        if (k >= 0) units.add(k, s, fast);
        if (kind & RIDER) this.hooves.add(d, dx, dz, fast ? units.swell(k) : 0);
        this.flight.add(d, dx, dz, flees ? 1 : 0);
        if (s.state === 'fight') { sum += w; px += w * dx; pz += w * dz; }
        else if (!flees && !fast && v2 > MOVING * MOVING) { walk += w; wx += w * dx; wz += w * dz; }
      }
      if (struck && d < REACH && room > 0) {
        let k = pick.length;
        while (k > 0 && pick[k - 1]!.d > d) k--;
        if (k < room) { pick.splice(k, 0, { i, d }); if (pick.length > room) pick.pop(); }
      }
    }
    for (const { i, d } of pick) {
      const s = men[i]!;
      // a little random timing and pitch, or blows of one tick would sound as one and repeats as a machine
      if (this.out.play(NEAR, { gain: blowGain(d), pan: panTo(ear, s.x - ear.x, s.z - ear.z, d), delay: Math.random() * 0.04, rate: 0.93 + Math.random() * 0.14 })) this.blows.spend();
    }
    units.frame(S, ear, dt, beds, primed); this.near.frame(S, ear, dt, primed);
    this.primed = true;
    if (beds) {
      const part = all > 0 && walk / all > FEW ? walk / all : 0, step = Math.max(BED_EVERY, dt);
      this.bedT = BED_EVERY;
      this.feet = ease(this.feet, part, step, SWELL, FEET_FADE); this.murmur = ease(this.murmur, part, step, SWELL, MURMUR_FADE);
      const pan = walk > 0 ? panTo(ear, wx / walk, wz / walk, Math.hypot(wx, wz) / walk) : 0;
      const duck = 10 ** (-DUCK / 20 * Math.min(1, all > 0 ? sum / all / DUCK_AT : 0));
      if (all > 0 && sum / all > MET) { if (this.lull >= LULL) this.crash = 1; else this.crash *= Math.exp(-step / CRASH_FADE); this.lull = 0; } else { this.lull += step; this.crash *= Math.exp(-step / CRASH_FADE); }
      const march = (v: number, vol: number, top: number): number => (v > FEW / 4 ? duck * Math.min(1, v / FULL) * Math.min(top, vol * crowdGain(all * v)) : 0);
      const feet = march(this.feet, FEET_VOL, FEET_TOP), crowd = sum > 0 ? crowdGain(sum) * 10 ** (CRASH * this.crash / 20) : 0;
      this.out.bed(FEET, feet, pan); this.out.bed(MURMUR, march(this.murmur, MURMUR_VOL, MURMUR_TOP), pan);
      this.out.bed(CROWD, crowd, sum > 0 ? panTo(ear, px / sum, pz / sum, Math.hypot(px, pz) / sum) : 0);
      const run = this.hooves.end(this.out, ear, step), flight = this.flight.end(this.out, ear, step);
      // these four files are all at -20 LUFS, so their volumes add up as they are
      const loud = -20 + START_DB + 10 * Math.log10(crowd * crowd + feet * feet + run * run + flight * flight + 1e-9);
      this.sunk = ease(this.sunk, Math.max(0, Math.min(1, (loud - CALM) / (LOUD - CALM))), step, SINK_TIME, SINK_TIME);
      this.out.bed(WIND, AIR.volumeAt(ear.y) * volume(-SINK * this.sunk), 0);
    }
  }
}
