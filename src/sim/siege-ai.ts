// What the computer does in a siege (issue #373), as attacker and as holder of the walls. Owned by the Sim agent.
// The rules it plays by are in siege.ts, and it gives the same orders as a player. Only battle.ts calls this file, and only in a battle with a siege.
// Units it has dealt with this second are marked (`minded`); the usual computer in battle.ts leads the others.
import type { Side } from '../shared/battle';
import { cos, hypot, PI, sin } from './dmath';
import { CUT_RATE, DIG_RATE, ENGINE_PACE, PROPS, ROOF_AT, STONE_DEEP, type Engine, type Host, type Plan, type SiegeRules, type Sq } from './siege';
import { gateDepth, gateSide, walk, type Gate } from './walls';

/** The attacker keeps the men who wait this far from the gate, out of reach of bows on the other side, and calls them up SOON seconds before a way opens. */
export const HOLD_OFF = 80, SOON = 22;
/** A unit with fewer men than this, or this share of its start, gives the ram to a fresh one. */
export const SPENT = 30, SPENT_SHARE = 0.4;
/** With sappers and no ram the attacker keeps the men with axes from the gate until it would fall together with the wall, at most this long (seconds). A ram goes at once: see docs/sim-spec.md. */
export const TOGETHER = 500;
/** He counts on this many seconds of delay from listeners for a whole tunnel, and on fewer the further it is dug. */
export const HEARD_MARGIN = 70;
/** How far the attacker's general stays behind his foot once there is a way in (metres). */
export const GENERAL_BACK = 40;
/** With foot at one way and none at another, he calls the unit with the fewest men in contact out of the fight, not again within CALL_OUT seconds. */
export const CALL_OUT = 12;
/** The attacker gives a fight in the open door BRAWL seconds, goes on when he is stronger there by BRAWL_ODDS, and otherwise steps back for BRAWL_BACK seconds so that it shuts. */
export const BRAWL = 12, BRAWL_ODDS = 1.3, BRAWL_BACK = 14;
/** The next unit with axes comes up when the first has fewer than this share of its men left. */
export const RELIEF = 0.7;
/** One more unit may use a way while the men sent there are fewer than this for each metre of its width. */
export const WAY_CROWD = 12;
/** Behind a way into the city its defenders are counted this far round a point DEEP metres inside (metres). */
export const WAY_NEAR = 42, WAY_DEEP = 18;
/** The holder thinks again about who stands where when his answer has been a different one for this many seconds. */
export const SPLIT_CALM = 3;
/** The computer digs to a piece of wall this far to the side of the gate (metres). With the holder's foot behind that piece it waits up to LIGHT_WAIT seconds before it lights the props. */
export const DIG_ASIDE = 55, LIGHT_WAIT = 60;
/** The holder sends a unit to listen along the wall opposite the roof once the heap is this high (`dug`), LISTEN_TIME seconds at each place, LISTEN_STEP metres apart. */
export const LISTEN_FROM = 0.42, LISTEN_TIME = 24, LISTEN_STEP = 22;
/** Before a wall falls the units that will go in, or hold the hole, stand this far from it (metres). */
export const FALL_STAND = 30;
/** A sally goes out when its riders are worth at least SALLY_ODDS of the enemies near the engine, or SALLY_AXES of those at the gate once the men with axes are worn, not again within SALLY_REST seconds, and turns back after SALLY_LONG seconds of fighting or with SALLY_LEFT of its men left. */
export const SALLY_ODDS = 0.5, SALLY_AXES = 1.2, SALLY_REST = 45, SALLY_LONG = 14, SALLY_LEFT = 0.6;

/** In the last push archers and skirmishers who stand and hit nobody for this many seconds draw their swords. */
export const PUSH_THROW = 45;

interface Mind { /** Nothing happened for long, so everybody goes at him, and this stays so; and since when. */ push?: boolean; pushT?: number; /** The guard beside the engines. */ guard?: Sq; /** The unit that is out on a sally, since when, with how many men, and since when it fights. */ out?: { u: Sq; t: number; n: number; fight: number } | undefined; outT?: number; /** How many units of foot hold the hole, and since when he thinks of another number. */ split?: number; doubt?: number; first?: number; /** How long men have fought in the open door (seconds), and until when the attacker keeps away from it. */ brawl?: number; /** The work at the gate has begun. */ begun?: boolean; /** When a unit was last called out of a fight for an empty way. */ called?: number; /** That unit, the way it was called to, and whether it is round yet. */ sent?: { u: Sq; k: number; t: number; round: boolean } | undefined; back?: number; plans?: Map<number, Plan>; /** When the tunnel was ready, who listens, where along the wall and since when. */ lit?: number; ear?: { u: Sq; i: number; t: number } | undefined; ordered?: Map<number, number> }
/** A way into the city: the gate or a hole, and whether men can go through now. */
interface Way { k: number; g: Gate; free: boolean; /** Points just outside and just inside. */ ox: number; oz: number; ix: number; iz: number }

export function siegeMind(B: Host, R: SiegeRules) {
  const ready = (u: Sq) => u.state === 'ready', isFoot = (u: Sq) => u.T.cls === 'inf', worth = (u: Sq) => u.n * u.K.val, dist = (u: Sq, x: number, z: number) => hypot(u.mx - x, u.mz - z);
  const melee = (u: Sq) => !(u.T.mis && B.unitAmmo(u) > 0), sum = (us: readonly Sq[]) => us.reduce((n, u) => n + worth(u), 0);
  const mindOf = (A: Plan): Mind => ((A as Plan & { siege?: Mind }).siege ??= {});
  const inward = (k: number) => R.inward(k);
  const mark = (u: Sq) => { u.minded = B.S().tick; };
  /** The way into the city this plan is for. */
  function held(_side: Side, A: Plan): { k: number; dir: number } { return { k: A.way ?? 0, dir: inward(A.way ?? 0) }; }

  function waysIn(): Way[] {
    const S = B.S(), Z = S.siege!;
    return S.nav!.gates.map((g, k) => { const d = inward(k); return { k, g, free: k > 0 || Z.gate.state === 'down', ox: g.x - g.nx * d * 25, oz: g.z - g.nz * d * 25, ix: g.x + g.nx * d * WAY_DEEP, iz: g.z + g.nz * d * WAY_DEEP }; });
  }
  /** An order to walk there, unless it is on its way or there already. */
  function go(u: Sq, x: number, z: number, run: boolean, fa?: number, near = 6): void {
    mark(u); if (u.engaged) return;
    const o = u.order; if (o.kind === 'move' && hypot(o.x! - x, o.z! - z) < near) return;
    if (o.kind === 'hold' && hypot(u.cx - x, u.cz - z) < near) { if (fa !== undefined) u.ta = fa; return; }
    B.moveTo(u, B.clampXY(x), B.clampXY(z), fa, run);
  }
  function fall(u: Sq, f: Sq): void { mark(u); if (u.order.kind !== 'attack' || u.order.target !== f) B.orderAttack([u], f); }
  const nearestOf = (us: readonly Sq[], x: number, z: number) => us.reduce<Sq | null>((b, u) => (!b || dist(u, x, z) < dist(b, x, z) ? u : b), null);

  // ---------- the attacker ----------
  function attack(me: readonly Sq[], foes: readonly Sq[], A: Plan): boolean {
    const S = B.S(), Z = S.siege!, g = Z.gate, M = mindOf(A), ways = waysIn(), t = S.t;
    const foot = me.filter(isFoot), hands = foot.length ? foot : me.some(u => !u.T.mounted) ? me.filter(u => !u.T.mounted) : me.slice();
    const used = new Set<Sq>(), free = (u: Sq) => !used.has(u) && !u.engaged;
    const engines = me.some(u => !u.T.mounted) ? Z.engines.filter(e => !R.over(e)) : [], ram = engines.find(e => e.kind === 'ram');

    // a fight in the open door is a way in for whoever is stronger there, and a trap for everybody else
    const mouth = g.state === 'door' && S.soldiers.some(s => s.alive && s.side === 0 && s.state !== 'rout' && Math.abs(R.out(s.x, s.z)) < 5 && Math.abs(R.side(s.x, s.z)) < 6);
    M.brawl = mouth ? (M.brawl ?? 0) + 1 : 0;
    const [dx, dz] = R.before(0, 0), at0 = (us: readonly Sq[], r: number) => sum(us.filter(u => melee(u) && dist(u, dx, dz) < r)), press = mouth && at0(me, 45) > BRAWL_ODDS * at0(foes, 45);
    if (M.brawl > BRAWL && !press) M.back = t + BRAWL_BACK;
    const back = t < (M.back ?? -1) && g.state !== 'down';
    if (back) me.filter(u => !u.tow && R.out(u.mx, u.mz) < 34 && Math.abs(R.side(u.mx, u.mz)) < 40).forEach((u, i) => { used.add(u); mark(u); const k = ((i % 3) - 1) * 34, [x, z] = R.before(52 + 16 * Math.floor(i / 3), k); if (u.order.kind !== 'move' || hypot(u.order.x! - x, u.order.z! - z) > 40) B.moveTo(u, x, z, R.facing(true), true); });

    if (ways.some(w => w.free)) lastPush(me, foes, M); for (const u of me) if (u.minded === S.tick) used.add(u);
    // enemies who have come out: whoever is near and has his hands free goes for them, riders first
    const outside = foes.filter(f => R.out(f.mx, f.mz) > (back ? 25 : 12) && !(f.T.mis && !f.engaged && f.T.cls === 'archer'));
    for (const f of outside) {
      let have = sum(me.filter(u => (u.order.kind === 'attack' && u.order.target === f) || u.engaged && dist(u, f.mx, f.mz) < 20));
      for (const u of me) if (u.order.kind === 'attack' && u.order.target === f) { used.add(u); mark(u); }
      const help = me.filter(u => free(u) && !u.tow && u.T.cls !== 'cap' && melee(u) && u.order.does !== 'cut' && dist(u, f.mx, f.mz) < (u.T.mounted ? 160 : 80)).sort((a, b) => dist(a, f.mx, f.mz) / a.T.run - dist(b, f.mx, f.mz) / b.T.run || a.id - b.id);
      for (const u of help) { if (have > worth(f) * 1.6) break; have += worth(u); used.add(u); fall(u, f); }
    }

    // The ram goes at once, while the sappers dig: the hole then opens in the middle of the fight for the gate. It waited for them once, and stood there for seven minutes, and
    // won no more often for it. Men with axes start when the gate will last as long as the wall, but not after TOGETHER seconds: they would stand under the stones for four minutes.
    const roof = engines.find(e => e.kind === 'roof'); if (roof) dig(roof, hands, foes, used, M);
    if (!M.begun && (!!ram || t > TOGETHER || wallIn(roof, t) + (roof ? HEARD_MARGIN * (1 - (roof.tunnel?.dug ?? 0)) : 0) < gateIn(hands))) M.begun = true;
    // the ram: somebody brings it, and a fresh unit takes over from one that is spent
    if (ram && g.state !== 'down' && M.begun) crew(ram, hands, used, true);
    else if (ram?.u) { used.add(ram.u); mark(ram.u); }
    engines.forEach(e => { if (e.u) { used.add(e.u); mark(e.u); } });
    // without a ram: axes, two units that take turns
    if (!ram && g.state !== 'down' && t > 3 && !back && M.begun) {
      const at = hands.filter(u => u.order.does === 'cut' && !used.has(u));
      const able = hands.filter(u => free(u) && !at.includes(u) && u.waverT <= 0 && u.n > Math.min(SPENT, u.start * SPENT_SHARE)).sort((a, b) => b.n * (6 + b.T.arm + b.T.shd) - a.n * (6 + a.T.arm + a.T.shd) || a.id - b.id);
      const tired = !!g.cutter && g.cutter.n < g.cutter.start * RELIEF;
      while (at.length < (tired ? Math.min(2, Math.max(1, hands.length - 1)) : 1) && able.length) { const u = able.shift()!; R.orderSiege([u], { kind: 'gate' }); if (u.order.does !== 'cut') { if (u.order.does === 'shoot') { at.push(u); } else break; } else at.push(u); }
      at.forEach(u => { used.add(u); mark(u); });
    }
    bows(me, ram, used);

    if (ways.some(w => w.free) && !(ways.every(w => w.k === 0) && !me.some(u => u.tow))) A.engage = true;
    if (ways.some(w => w.free)) {
      if (!M.first) { M.first = t; A.engageT = t; }
      general(me, foot);
      if (ways.length === 1) atFall(foot.filter(free), used);
      if (ways.length === 1) { for (const u of me) if (u.minded === S.tick && !used.has(u) && u.T.cls !== 'cap') u.minded = -1; return false; } // the gate is the only way: that storm battle.ts knows
      split(ways, foot.filter(u => !used.has(u)), foes, M);
      return false;
    }
    // no way in yet
    A.engage = false;
    const soon = (g.eta !== null && g.eta < SOON) || press;
    const rest = foot.filter(u => !used.has(u)); atFall(rest, used);
    // one unit guards the engine at work
    const watchOver = engines.filter(e => e.u && R.out(e.x, e.z) < 75), big = foes.some(f => f.T.cls === 'cav') || foes.filter(isFoot).length > 3;
    if (watchOver.length && big && rest.length > 1 && !soon) {
      if (!M.guard || !rest.includes(M.guard)) M.guard = nearestOf(rest, watchOver[0]!.x, watchOver[0]!.z)!;
      const e = watchOver.find(k => k.kind === 'ram') ?? watchOver[0]!, sd = R.side(M.guard.mx, M.guard.mz) < R.side(e.x, e.z) ? -1 : 1, [x, z] = R.before(Math.max(R.out(e.x, e.z), STONE_DEEP + 14) + 8, R.side(e.x, e.z) + sd * 24);
      go(M.guard, x, z, false, R.facing(true)); used.add(M.guard);
    }
    if (soon) { const [x, z] = R.before(-30, 0); for (const u of rest) if (!used.has(u)) go(u, x, z, true, undefined, 1); }
    else line(rest.filter(u => !used.has(u)), HOLD_OFF);
    line(me.filter(u => u.T.cls === 'skirm' && !used.has(u)), HOLD_OFF + 22);
    me.filter(u => u.T.cls === 'cav' && free(u)).forEach((u, i) => { const [x, z] = R.before(HOLD_OFF + 5, (i % 2 ? -1 : 1) * 95); go(u, x, z, false, R.facing(true)); });
    me.filter(u => u.T.cls === 'cap' && free(u)).forEach(u => { const [x, z] = R.before(HOLD_OFF + 45, 0); go(u, x, z, false, R.facing(true)); });
    return false;
  }
  /** Seconds until the wall falls to the sappers, 0 when nobody digs. */
  function wallIn(e: Engine | undefined, t: number): number {
    const lit = B.S().siege!.engines.find(k => k.state === 'lit'); if (lit) return lit.tunnel!.falls ?? 0;
    if (!e || (!e.u && t > 30)) return 0;
    if (!e.goal) return t > 30 ? 0 : 1e9;
    const T = e.tunnel, dig = ROOF_AT / DIG_RATE;
    return PROPS + (T ? e.eta ?? (1 - T.dug) * dig : hypot(e.goal.x - e.x, e.goal.z - e.z) / ENGINE_PACE + dig);
  }
  /** Seconds the gate will still last once men with axes go to it now. */
  function gateIn(hands: readonly Sq[]): number {
    const g = B.S().siege!.gate, u = nearestOf(hands, g.x, g.z); return (u ? dist(u, g.x, g.z) / u.T.walk : 0) + g.strength / CUT_RATE;
  }
  /** The general stays GENERAL_BACK metres behind his foot, near enough to hearten it: a fight in a gate is no place for a few riders, and with him the army loses heart. */
  function general(me: readonly Sq[], foot: readonly Sq[]): void {
    const u = me.find(k => k.T.cls === 'cap'); if (!u || !foot.length) return;
    const on = foot.filter(k => k.engaged), us = on.length ? on : foot, n = us.length, x = us.reduce((a, k) => a + k.mx, 0) / n, z = us.reduce((a, k) => a + k.mz, 0) / n;
    const [px, pz] = R.before(Math.max(R.out(x, z) + GENERAL_BACK, -60), R.side(x, z) * 0.6);
    mark(u); if (dist(u, px, pz) > 18) go(u, px, pz, u.engaged || dist(u, px, pz) > 60, R.facing(true), 14);
    if (u.engaged && u.order.kind !== 'move') B.moveTo(u, px, pz, R.facing(true), true);
  }
  /** The sappers: to a piece of wall beside the gate where fewer defenders stand, and light the props when the hole will be worth most. */
  function dig(e: Engine, hands: readonly Sq[], foes: readonly Sq[], used: Set<Sq>, M: Mind): void {
    const S = B.S(), g = S.siege!.gate;
    crew(e, hands, used, false); if (!e.u) return;
    mark(e.u); used.add(e.u);
    if (!e.goal && !e.u.engaged && S.t > 1) {
      const at = (sd: number) => R.before(0, sd * DIG_ASIDE), men = (sd: number) => sum(foes.filter(f => R.side(f.mx, f.mz) * sd > 15)), own = R.side(e.x, e.z) < 0 ? -1 : 1, first = men(own) > men(-own) + 40 ? -own : own;
      for (const sd of [first, -first]) { const [x, z] = at(sd); R.orderSiege([e.u], { kind: 'wall', x, z }); if (e.goal) break; }
    }
    if (e.goal && !e.tunnel && e.u.order.does !== 'bring' && !e.u.engaged) R.orderSiege([e.u], { kind: 'wall', x: e.goal.tx, z: e.goal.tz });
    if (e.state !== 'ready') return;
    M.lit ??= S.t;
    const T = e.tunnel!, theirs = foes.filter(isFoot), there = theirs.filter(f => dist(f, T.tx, T.tz) < 35).length;
    if (S.t - M.lit > LIGHT_WAIT || (g.eta !== null && g.eta < PROPS + 5) || g.state === 'down' || there * 2 < Math.max(1, theirs.length)) R.orderLight(e.id);
  }
  /** While the props burn, a third of the free foot goes to the place where the wall will fall, those who dug first. */
  function atFall(foot: readonly Sq[], used: Set<Sq>): void {
    const e = B.S().siege!.engines.find(k => k.state === 'lit'); if (!e) return;
    const T = e.tunnel!, a = e.goal!.face, near = foot.slice().sort((p, q) => dist(p, T.tx, T.tz) - dist(q, T.tx, T.tz) || p.id - q.id).slice(0, Math.max(1, Math.round(foot.length / 3)));
    near.forEach((u, i) => { const k = (i - (near.length - 1) / 2) * 26; used.add(u); go(u, T.tx - sin(a) * FALL_STAND + cos(a) * k, T.tz - cos(a) * FALL_STAND - sin(a) * k, false, a); });
  }
  /** Somebody works this engine: the unit that has it, or the nearest fit one. */
  function crew(e: Engine, hands: readonly Sq[], used: Set<Sq>, atGate: boolean): void {
    const spent = (u: Sq) => u.waverT > 0 || u.n < Math.min(SPENT, u.start * 0.8) || u.n < u.start * SPENT_SHARE;
    if (e.u && !spent(e.u)) { if (atGate && e.u.order.does !== 'bring' && !e.u.engaged) R.orderSiege([e.u], { kind: 'gate' }); used.add(e.u); return; }
    const coming = hands.find(u => u.order.does === 'take' && u.order.e === e && !spent(u)); if (coming) { used.add(coming); mark(coming); return; }
    const best = nearestOf(hands.filter(u => !used.has(u) && !u.engaged && !u.tow && !spent(u)), e.x, e.z) ?? (e.u ? null : nearestOf(hands.filter(u => !used.has(u) && !u.engaged && !u.tow), e.x, e.z));
    if (best) { R.orderSiege([best], { kind: 'engine', id: e.id }); used.add(best); mark(best); }
  }
  /** One unit of archers keeps the watch down while men work at the gate, and saves its arrows for that. */
  function bows(me: readonly Sq[], ram: Engine | undefined, used: Set<Sq>): void {
    const g = B.S().siege!.gate, all = me.filter(u => u.T.cls === 'archer' && B.unitAmmo(u) > 0 && !u.engaged && !used.has(u)); if (g.state === 'down') { for (const u of me) if (u.saves) { u.saves = false; u.fireAtWill = true; } return; }
    const at = all.find(u => u.order.does === 'shoot'), work = (ram && R.out(ram.x, ram.z) < 14) || (!!g.cutter && R.out(g.cutter.mx, g.cutter.mz) < 25);
    const one = at ?? all.find(u => u.saves) ?? all.slice().sort((a, b) => B.unitAmmo(b) - B.unitAmmo(a) || a.id - b.id)[0]; if (!one) return;
    if (!one.saves) { one.saves = true; one.fireAtWill = false; }
    if (work) { if (!at) R.orderSiege([one], { kind: 'gate' }); mark(one); }
    else { const [x, z] = R.before(118, 30); go(one, x, z, false, R.facing(true)); }
  }
  /** Units side by side, `d` metres before the gate, the first in the middle; a second row behind when they are many. */
  function line(us: readonly Sq[], d: number): void {
    const n = 5; us.slice().sort((a, b) => a.homeX - b.homeX || a.id - b.id).forEach((u, i) => { const row = Math.floor(i / n), k = Math.min(n, us.length - row * n), [x, z] = R.before(d + row * 18, ((i % n) - (k - 1) / 2) * 38 * (R.side(1, 0) > R.side(0, 0) ? 1 : -1)); go(u, x, z, false, R.facing(true)); });
  }
  /** The enemy's strength behind a way. */
  const behind = (w: Way, foes: readonly Sq[]) => sum(foes.filter(f => melee(f) && hypot(f.mx - w.ix, f.mz - w.iz) < WAY_NEAR));
  /** Two ways or more are open: each unit goes where it finds the best odds, where there is still room, and not too far away. */
  function split(ways: readonly Way[], foot: readonly Sq[], foes: readonly Sq[], M: Mind): void {
    const S = B.S(), open_ = ways.filter(w => w.free), def = open_.map(w => behind(w, foes)), men = open_.map(() => 0), load = open_.map(() => 0);
    const inside = (u: Sq) => open_.every(w => gateDepth(w.g, u.mx, u.mz) * inward(w.k) > 4 || Math.abs(gateSide(w.g, u.mx, u.mz)) > 150);
    const add = (i: number, u: Sq) => { men[i]! += u.n; load[i]! += worth(u); };
    const idle: Sq[] = [];
    let N = M.sent; if (N && (!ready(N.u) || N.u.waverT > 0 || S.t - N.t > 60 || (N.round && (N.u.engaged || inside(N.u))))) N = M.sent = undefined;
    if (N) { // out of the gate, round, and in by the other way
      const w = open_.find(o => o.k === N!.k)!, u = N.u; mark(u); u.way = w.k; add(open_.indexOf(w), u);
      if (!N.round && dist(u, w.ox, w.oz) < 16) N.round = true;
      const [x, z] = N.round ? [w.ix, w.iz] : [w.ox, w.oz]; if (u.order.kind !== 'move' || hypot(u.order.x! - x, u.order.z! - z) > 3) B.moveTo(u, x, z, undefined, true);
    }
    for (const u of foot) if (u.engaged && u !== N?.u) u.way = open_.reduce((b, w) => (dist(u, w.g.x, w.g.z) < dist(u, b.g.x, b.g.z) ? w : b)).k;
    // a way that nobody uses, and all the foot in a fight: one unit from the back of it goes there, into the side of those who hold the other way
    const empty = open_.find(w => !foot.some(u => u.way === w.k));
    if (empty && !N && foot.length > 2 && foot.every(u => u.engaged) && S.t - (M.called ?? -99) > CALL_OUT) {
      const u = foot.filter(k => k.waverT <= 0 && k.pContactN < k.n * 0.25 && foot.filter(o => o.way === k.way).length > 1).sort((a, b) => a.pContactN / a.n - b.pContactN / b.n || a.id - b.id)[0];
      if (u) { M.called = S.t; M.sent = { u, k: empty.k, t: S.t, round: false }; u.way = empty.k; B.moveTo(u, empty.ox, empty.oz, undefined, true); }
    }
    for (const u of foot) {
      mark(u); if (u === M.sent?.u) continue;
      if (u.order.kind === 'move' && u.way !== undefined && open_.some(w => w.k === u.way && hypot(u.order.x! - w.ix, u.order.z! - w.iz) < 8) && !u.engaged) { add(open_.findIndex(w => w.k === u.way), u); continue; } // on its way
      if (inside(u) || u.engaged) { // it is in: at the nearest enemy, one whom not everybody goes for
        const i = u.way === undefined ? -1 : open_.findIndex(w => w.k === u.way); if (i >= 0) add(i, u);
        const o = u.order; if (u.engaged || (o.kind === 'attack' && ready(o.target!))) continue;
        let best: Sq | null = null, bs = 1e9;
        for (const f of foes) { let sc = walk(S.nav!, u.mx, u.mz, f.mx, f.mz) * (1 + 0.35 * foot.filter(k => k !== u && k.order.kind === 'attack' && k.order.target === f).length); if (f.T.mounted && !f.engaged) sc *= 2.5; if (sc < bs) { bs = sc; best = f; } }
        if (best) fall(u, best);
      } else idle.push(u);
    }
    idle.sort((a, b) => Math.min(...open_.map(w => dist(a, w.ox, w.oz))) - Math.min(...open_.map(w => dist(b, w.ox, w.oz))) || a.id - b.id);
    for (const u of idle) {
      let bi = 0, bs = -1e9;
      open_.forEach((w, i) => {
        const sc = Math.min(3, (load[i]! + worth(u)) / (def[i]! + 40)) - walk(S.nav!, u.mx, u.mz, w.ox, w.oz) / 150 - (men[i]! && men[i]! + u.n > w.g.width * WAY_CROWD ? 2 : 0) + (u.way === w.k ? 0.5 : 0);
        if (sc > bs) { bs = sc; bi = i; }
      });
      const w = open_[bi]!; u.way = w.k; add(bi, u);
      // through that way and no other: to a point right behind it
      go(u, w.ix, w.iz, true, undefined, 1);
    }
  }

  /** Nothing has happened for long (CALM_TIME), and this side is the one that attacks. From then on whoever stands about goes for the nearest enemy he can walk to, archers without arrows and riders too. */
  function lastPush(me: readonly Sq[], foes: readonly Sq[], M: Mind): void {
    const S = B.S(); if (!(M.push ||= R.stands(false))) return;
    // the last javelins are in the hands of men in the rear, who reach nobody: they would stand there with them for ever
    if (R.stands(false) && S.t - (M.pushT ??= S.t) > PUSH_THROW) for (const u of me) if (u.T.mis && !u.engaged && !u.moving && u.order.kind === 'attack') for (const s of u.soldiers) s.ammo = 0;
    const N = S.nav!, far = (u: Sq, f: Sq) => { const d = walk(N, u.mx, u.mz, f.mx, f.mz); return d < Infinity ? d : 1e6 + dist(u, f.mx, f.mz); };
    for (const u of me) if (!u.tow && (!u.engaged || u.stale > 3) && u.order.kind !== 'siege') if (u.order.kind === 'attack' && ready(u.order.target!)) mark(u); else fall(u, foes.reduce((a, b) => (far(u, b) < far(u, a) ? b : a)));
  }

  // ---------- the holder ----------
  function hold(me: readonly Sq[], foes: readonly Sq[], A: Plan): boolean {
    const S = B.S(), Z = S.siege!, g = Z.gate, M = mindOf(A);
    fire(M);
    if (Z.engines.some(e => e.u && !R.over(e)) || g.rate > 0) (A as Plan & { hotT?: number }).hotT = S.t; // men work at it: he does come
    sallyOut(me, foes, A, M);
    if (!A.sally) sappers(me, A, M);
    const mine = me.filter(u => u.minded !== S.tick);
    if (!mine.length) return true;
    if (A.sally) { Z.march = true; lastPush(me, foes, M); return false; } // it has gone over to the attack: out by the door
    if (g.eta !== null && g.eta < SOON) A.manned = true; else if (g.state !== 'down') A.manned = false;
    const ways = waysIn(), holes = ways.filter(w => w.k > 0);
    if (!holes.length) return B.standing(1, mine, foes, A);
    // two ways to hold, or more: foot goes where the enemy masses. Each way has a plan of its own, and the rules for holding a gate do the rest.
    const danger = ways.map(w => {
      let d = 20; for (const f of foes) if (melee(f)) { const near = ways.reduce((b, o) => (dist(f, o.ox, o.oz) < dist(f, b.ox, b.oz) ? o : b)), r = dist(f, w.ox, w.oz); if (near === w) d += worth(f) * (r < 60 ? 1 : r < 110 ? 0.6 : 0.25); else if (r < 70) d += worth(f) * 0.25; }
      return w.free || (g.eta !== null && g.eta < SOON) ? d : d * 0.15;
    });
    const foot = mine.filter(isFoot), all = danger.reduce((a, b) => a + b, 0), plans = (M.plans ??= new Map<number, Plan>([[0, A]])), group = new Map<number, Sq[]>(ways.map(w => [w.k, []]));
    const want = ways.map((w, i) => Math.floor(foot.length * danger[i]! / all));
    for (let rest = foot.length - want.reduce((a, b) => a + b, 0); rest > 0; rest--) { let b = 0; ways.forEach((_, i) => { if (danger[i]! / (want[i]! + 0.5) > danger[b]! / (want[b]! + 0.5)) b = i; }); want[b]!++; }
    ways.forEach((w, i) => { if (!want[i] && w.free && foot.length >= ways.filter(o => o.free).length) { const most = want.indexOf(Math.max(...want)); want[most]!--; want[i]!++; } });
    // nobody runs to and fro: the numbers change only when they have been wrong for a while
    const have = ways.map(w => foot.filter(u => u.way === w.k).length), wrong = have.some((n, i) => n !== want[i]) , fresh = foot.some(u => u.way === undefined || !ways.some(w => w.k === u.way));
    M.doubt = wrong ? (M.doubt ?? 0) + 1 : 0;
    if (fresh || M.doubt > SPLIT_CALM) {
      M.doubt = 0;
      const left = foot.slice();
      ways.forEach((w, i) => { for (const u of left.filter(o => o.engaged && o.way === w.k)) { left.splice(left.indexOf(u), 1); want[i]!--; } });
      ways.map((w, i) => ({ w, i })).sort((a, b) => danger[b.i]! - danger[a.i]!).forEach(({ w, i }) => {
        left.sort((a, b) => (b.way === w.k ? 1 : 0) - (a.way === w.k ? 1 : 0) || dist(a, w.ix, w.iz) - dist(b, w.ix, w.iz) || a.id - b.id);
        while (want[i]! > 0 && left.length) { left.shift()!.way = w.k; want[i]!--; }
      });
      for (const u of left) if (u.way === undefined) u.way = ways[0]!.k;
    }
    for (const u of foot) group.get(u.way!)!.push(u);
    const main = ways[danger.indexOf(Math.max(...danger))]!.k;
    for (const u of mine) if (!isFoot(u)) group.get(u.T.cls === 'archer' || u.T.cls === 'cav' ? 0 : main)!.push(u);
    let any = true;
    for (const w of ways) {
      const us = group.get(w.k)!; if (!us.length) continue;
      let P = plans.get(w.k); if (!P) plans.set(w.k, P = { engage: false, engageT: 0, way: w.k });
      (P as Plan & { hotT?: number }).hotT = S.t; if (w.k) P.manned = true;
      if (!B.standing(1, us, foes, P)) any = false;
      if (P.sally) A.sally = true;
    }
    if (A.sally) { for (const P of plans.values()) P.sally = true; }
    return any;
  }
  /**
   * Against sappers. He sees a roof that stops before the wall and a heap that grows, not where they dig to. From one roof that can be any piece within 30 m to
   * each side. So one unit walks along there and listens, and stays where it hears them. Once there is smoke everybody knows, and a third of his foot goes there.
   */
  function sappers(me: readonly Sq[], A: Plan, M: Mind): void {
    const S = B.S(), Z = S.siege!, foot = me.filter(u => isFoot(u) && u.minded !== S.tick && !u.engaged), g = Z.gate;
    const e = Z.engines.find(k => k.kind === 'roof' && k.tunnel && k.state !== 'done'); if (!e) { M.ear = undefined; return; }
    const T = e.tunnel!, a = e.goal!.face, all = me.filter(isFoot).length;
    if (T.falls !== null) {
      M.ear = undefined; const n = Math.min(foot.length, Math.max(1, Math.round(all / 3))); if (all < 2 && g.state === 'down') return;
      foot.sort((p, q) => dist(p, T.tx, T.tz) - dist(q, T.tx, T.tz) || p.id - q.id).slice(0, n).forEach((u, i) => { const k = (i - (n - 1) / 2) * 26; u.way = S.nav!.gates.length; go(u, T.tx + sin(a) * FALL_STAND + cos(a) * k, T.tz + cos(a) * FALL_STAND - sin(a) * k, true, a + (a > 0 ? -PI : PI)); });
      return;
    }
    const pressed = g.state === 'down' || (g.eta !== null && g.eta < SOON);
    if (T.dug < LISTEN_FROM || A.sally || all < (pressed ? 4 : 2) || (T.dug >= 1 && !T.heard)) { M.ear = undefined; return; }
    let L = M.ear; if (!L || !ready(L.u) || L.u.engaged) { const u = nearestOf(foot.filter(k => !(pressed && k.engaged)), e.x + sin(a) * (ROOF_AT + 20), e.z + cos(a) * (ROOF_AT + 20)); if (!u) return; L = M.ear = { u, i: 0, t: -1 }; }
    // only what he may know: the roof, the wall before it, and what has been heard
    const place = (i: number): [number, number] => { const k = [0, -1, 1][i % 3]! * LISTEN_STEP; return T.heard ? [T.tx + sin(a) * 10, T.tz + cos(a) * 10] : [e.x + sin(a) * (ROOF_AT + 9) + cos(a) * k, e.z + cos(a) * (ROOF_AT + 9) - sin(a) * k]; };
    const [x, z] = place(L.i); go(L.u, x, z, true, a + (a > 0 ? -PI : PI));
    if (dist(L.u, x, z) < 6) { if (L.t < 0) L.t = S.t; else if (!T.heard && S.t - L.t > LISTEN_TIME) { L.i++; L.t = -1; } }
  }
  /** Fire: the first jar when the ram is at work or men stand thick at the gate, the second when it does the most harm. One jar is kept while a ram is still to come. */
  function fire(M: Mind): void {
    const Z = B.S().siege!, g = Z.gate, t = B.S().t; if (!g.jars || g.state === 'down') return;
    const e = Z.engines.find(k => k.kind === 'ram' && !R.over(k));
    if (e && e.there) { if (e.fire <= 0 && e.state === 'working' && (g.strength < g.full * 0.85 || e.crew < 14) && (g.jars > 1 || e.strength < 300 || (g.eta !== null && g.eta < 25) || e.crew < 14)) R.orderFire(1); return; }
    if (e && e.u && g.jars < 2) return;
    if (R.under().length >= 25 && (!M.ordered || t - (M.ordered.get(0) ?? -99) > 40)) { R.orderFire(1); (M.ordered ??= new Map()).set(0, t); }
  }
  /** Riders go out at an engine that is badly guarded, or at the men with axes, and come home before they are caught. */
  function sallyOut(me: readonly Sq[], foes: readonly Sq[], A: Plan, M: Mind): void {
    const S = B.S(), Z = S.siege!, g = Z.gate, O = M.out;
    if (O) {
      const u = O.u, home = R.out(u.mx, u.mz) < -4;
      if (!ready(u) || (home && u.order.kind !== 'siege')) { M.out = undefined; M.outT = S.t; return; }
      mark(u); O.fight = u.engaged ? O.fight + 1 : 0;
      const e = u.order.e, near = sum(foes.filter(f => melee(f) && !f.tow && dist(f, u.mx, u.mz) < 45));
      if (u.order.kind === 'siege' && !home && (O.fight > SALLY_LONG || u.n < O.n * SALLY_LEFT || near > worth(u) * 2 || (e && e.fire > 0 && near > worth(u)) || (g.eta !== null && g.eta < 12) || g.state === 'down')) R.goHome(u);
      else if (u.order.kind !== 'siege' && !home && u.order.kind !== 'move' && !u.order.resume?.home) R.goHome(u); // also out of a fight that somebody else began
      return;
    }
    if (g.state !== 'shut' || S.t - (M.outT ?? -99) < SALLY_REST || A.sally || (g.eta !== null && g.eta < 25)) return;
    const riders = me.filter(u => u.T.cls === 'cav' && u.n > u.start * 0.5 && u.waverT <= 0 && !u.engaged), foot = me.filter(isFoot);
    const force = riders.length ? riders.reduce((a, b) => (worth(b) > worth(a) ? b : a)) : foot.length > 4 ? foot.reduce((a, b) => (worth(b) * b.T.run > worth(a) * a.T.run ? b : a)) : null;
    if (!force || !(force.T.mounted || !force.engaged)) return;
    const at = Z.engines.filter(e => !R.over(e) && R.out(e.x, e.z) < 60 && e.u), guards = (x: number, z: number, own: Sq | null) => sum(foes.filter(f => melee(f) && dist(f, x, z) < 50)) - (own ? worth(own) * 0.4 : 0);
    for (const e of at) if (worth(force) > SALLY_ODDS * guards(e.x, e.z, e.u)) { R.orderSiege([force], { kind: 'engine', id: e.id }); if (force.order.kind === 'siege') { mark(force); M.out = { u: force, t: S.t, n: force.n, fight: 0 }; } return; }
    if (!at.length && g.cutter && g.cutter.n < g.cutter.start * 0.6 && g.strength > 150 && R.under().length > 10 && worth(force) > SALLY_AXES * guards(g.x, g.z, null)) { R.orderSiege([force], { kind: 'gate' }); if (force.order.kind === 'siege') { mark(force); M.out = { u: force, t: S.t, n: force.n, fight: 0 }; } }
  }

  /** Once a second for each side the computer leads. True when battle.ts has nothing more to think about for it. */
  function think(side: Side, me: readonly Sq[], foes: readonly Sq[], A: Plan): boolean { return side === 0 ? attack(me, foes, A) : hold(me, foes, A); }
  return { think, held };
}
