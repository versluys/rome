// What the computer does in a siege (issue #373), as attacker and as holder of the walls. Owned by the Sim agent.
// The rules it plays by are in siege.ts, and it gives the same orders as a player. Only battle.ts calls this file, and only in a battle with a siege.
import type { Side } from '../shared/battle';
import type { Host, Plan, SiegeRules, Sq } from './siege';

export function siegeMind(B: Host, R: SiegeRules) {
  const ready = (u: Sq) => u.state === 'ready';
  /** The way into the city this plan is for. */
  function held(_side: Side, A: Plan): { k: number; dir: number } { return { k: A.way ?? 0, dir: R.inward(A.way ?? 0) }; }

  /** Once a second. True when this side needs no other thoughts. */
  function think(side: Side, me: readonly Sq[], foes: readonly Sq[], A: Plan): boolean {
    const Z = B.S().siege!;
    if (side === 1) { if (Z.gate.jars && (R.under().length > 24 || Z.engines.some(e => e.state === 'working'))) R.orderFire(1); return B.standing(side, me, foes, A); }
    if (Z.gate.state === 'down') return false;
    const foot = me.filter(u => u.T.cls === 'inf' && ready(u)), able = foot.length ? foot : me;
    if (B.S().t > 5 && !me.some(u => u.order.kind === 'siege')) {
      const best = able.find(u => u.tow) ?? able.reduce((a, b) => (b.n * b.K.val > a.n * a.K.val ? b : a));
      R.orderSiege([best], { kind: 'gate' });
    }
    const bows = me.filter(u => u.T.cls === 'archer' && B.unitAmmo(u) > 0);
    if (Z.gate.rate > 0 && bows.length && !bows.some(u => u.order.does === 'shoot')) R.orderSiege([bows[0]!], { kind: 'gate' });
    return false;
  }
  return { think, held };
}
