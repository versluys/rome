// The desktop mouse scheme (issue #62, Eric's scheme of Dec 11 on PR #88): what each click and drag
// does, and that the orders a double click or a right click logs replay to the same battle.
import { describe, expect, it } from 'vitest';
import { SIM } from '../../sim';
import type { BattleCamera } from '../camera/camera';
import type { Hud } from '../hud/hud';
import type { Minimap } from '../hud/minimap';
import type { OrderMarker } from '../scene/marker';
import type { Selection } from '../selection';
import type { Session } from '../session';
import type { UnitView } from '../sim-view';
import type { Armies } from '../soldiers/armies';
import type { Banners } from '../soldiers/banners';
import { createActions } from './actions';
import { angleTo } from './formation-drag';
import { clickIntent, dragMode, nextClick, pressMode, DBL_MS, type ClickRecord, type Hit } from './mouse-map';

const own: Hit = { kind: 'own', id: 3, x: 10, z: 20 };
const own2: Hit = { kind: 'own', id: 4, x: 12, z: 20 };
const foe: Hit = { kind: 'enemy', id: 9, x: 50, z: 60 };
const ground: Hit = { kind: 'ground', x: 5, z: -7 };
const sky: Hit = { kind: 'none' };
const ORDERS = { add: false, canOrder: true }, NOSEL = { add: false, canOrder: false };

/** Clicks with one button at the same pixel, gap ms apart. */
function clicks(button: number, hits: Hit[], gap = 100): ClickRecord[] {
  const out: ClickRecord[] = []; let prev: ClickRecord | null = null;
  hits.forEach((h, i) => { prev = nextClick(prev, button, 400, 300, 1000 + i * gap, h); out.push(prev); });
  return out;
}
const single = (button: number, h: Hit): ClickRecord => nextClick(null, button, 400, 300, 1000, h);

describe('left click', () => {
  it('selects your unit, and Shift or Ctrl adds or removes it', () => {
    expect(clickIntent(single(0, own), ORDERS)).toEqual({ do: 'select', id: 3 });
    expect(clickIntent(single(0, own), NOSEL)).toEqual({ do: 'select', id: 3 });
    expect(clickIntent(single(0, own), { add: true, canOrder: true })).toEqual({ do: 'toggle', id: 3 });
  });
  it('moves the selected units to the ground and attacks an enemy', () => {
    expect(clickIntent(single(0, ground), ORDERS)).toEqual({ do: 'move', x: 5, z: -7, run: false });
    expect(clickIntent(single(0, foe), ORDERS)).toEqual({ do: 'attack', id: 9, charge: false });
  });
  it('with nothing that can take orders: an enemy shows its card, the ground does nothing', () => {
    expect(clickIntent(single(0, foe), NOSEL)).toEqual({ do: 'inspect', id: 9 });
    expect(clickIntent(single(0, ground), NOSEL)).toEqual({ do: 'none' });
    expect(clickIntent(single(0, sky), ORDERS)).toEqual({ do: 'none' });
  });
});

describe('left double click', () => {
  it('runs to the first click point: a walk, then a run to the same spot', () => {
    const [a, b] = clicks(0, [ground, { kind: 'ground', x: 5.4, z: -7.3 }]);
    expect(clickIntent(a!, ORDERS)).toEqual({ do: 'move', x: 5, z: -7, run: false });
    expect(clickIntent(b!, ORDERS)).toEqual({ do: 'move', x: 5, z: -7, run: true });
  });
  it('charges an enemy, and flies to your own unit', () => {
    expect(clickIntent(clicks(0, [foe, foe])[1]!, ORDERS)).toEqual({ do: 'attack', id: 9, charge: true });
    const [a, b] = clicks(0, [own, own]);
    expect(clickIntent(a!, ORDERS)).toEqual({ do: 'select', id: 3 });
    expect(clickIntent(b!, ORDERS)).toEqual({ do: 'focus', id: 3 });
  });
  it('a third quick click gives no further order', () => {
    const c = clicks(0, [ground, ground, ground]);
    expect(c.map(x => x.chain)).toEqual([1, 2, 3]);
    expect(clickIntent(c[2]!, ORDERS)).toEqual({ do: 'none' });
    expect(clickIntent(clicks(0, [foe, foe, foe])[2]!, ORDERS)).toEqual({ do: 'none' });
  });
  it('is two single clicks when slow, far apart, on another target or another button', () => {
    expect(clicks(0, [ground, ground], DBL_MS + 1)[1]!.chain).toBe(1);
    expect(nextClick(single(0, ground), 0, 420, 300, 1100, ground).chain).toBe(1);
    expect(clicks(0, [own, own2])[1]!.chain).toBe(1);
    expect(clicks(0, [ground, foe])[1]!.chain).toBe(1);
    expect(clicks(0, [foe, ground])[1]!.chain).toBe(1);
    expect(nextClick(single(2, ground), 0, 400, 300, 1100, ground).chain).toBe(1);
  });
});

describe('right click', () => {
  it('turns the selected units to face the spot, on the ground or on a unit', () => {
    expect(clickIntent(single(2, ground), ORDERS)).toEqual({ do: 'face', x: 5, z: -7 });
    expect(clickIntent(single(2, foe), ORDERS)).toEqual({ do: 'face', x: 50, z: 60 });
    expect(clickIntent(clicks(2, [ground, ground])[1]!, ORDERS)).toEqual({ do: 'face', x: 5, z: -7 });
  });
  it('with nothing selected shows a unit card and never orders', () => {
    expect(clickIntent(single(2, foe), NOSEL)).toEqual({ do: 'inspect', id: 9 });
    expect(clickIntent(single(2, ground), NOSEL)).toEqual({ do: 'none' });
  });
});

describe('drags', () => {
  const base = { alt: false, ctrl: false, live: true, canLine: true };
  it('left drag draws a box; right drag draws the line, or turns the view with nothing selected', () => {
    expect(dragMode(0, base)).toBe('box');
    expect(dragMode(2, base)).toBe('line');
    expect(dragMode(2, { ...base, canLine: false })).toBe('rotate');
  });
  it('while he sets up his army, a left drag that begins on a unit of his moves it (#124)', () => {
    expect(dragMode(0, { ...base, own: true })).toBe('place');
    expect(dragMode(0, { ...base, own: false })).toBe('box');
    expect(dragMode(0, { ...base, own: true, ctrl: true })).toBe('rotate');
    expect(dragMode(2, { ...base, own: true })).toBe('line');
  });
  it('middle drag pans; Alt drag and Ctrl + left drag turn the view', () => {
    expect(pressMode(1, { alt: false, ctrl: false })).toBe('pan');
    expect(pressMode(1, { alt: true, ctrl: false })).toBe('rotate');
    expect(pressMode(0, { alt: true, ctrl: false })).toBe('rotate');
    expect(pressMode(2, { alt: true, ctrl: false })).toBe('rotate');
    expect(pressMode(0, { alt: false, ctrl: false })).toBe('press');
    expect(pressMode(2, { alt: false, ctrl: false })).toBe('press');
    expect(dragMode(0, { ...base, ctrl: true })).toBe('rotate');
    expect(dragMode(0, { ...base, live: false })).toBe('pan');
  });
});

// ---------- the orders behind charge and face, on the real sim ----------

const noop = (): void => {};
function actionsFor(selected: () => UnitView[]) {
  const session = { get S() { return SIM.S; } } as unknown as Session;
  const sel = { ready: () => selected().filter(u => u.state === 'ready'), all: selected, clear: noop, add: noop, has: () => false } as unknown as Selection;
  const hud = { refreshSel: noop, toast: noop, update: noop } as unknown as Hud;
  const marker = { show: noop } as unknown as OrderMarker;
  return createActions({ session, sel, hud, marker, camera: {} as BattleCamera, minimap: {} as Minimap, armies: {} as Armies, banners: {} as Banners });
}
const units = (): UnitView[] => SIM.S.units as unknown as UnitView[];
const CONFIG = { seed: 11 };

describe('charge and face orders', () => {
  it('a double click on an enemy sets the units running from the start, and replays', () => {
    SIM.init(CONFIG); SIM.setAI(0, false); SIM.start();
    const pick = () => units().filter(u => u.side === 0 && u.T.cls === 'inf').slice(0, 2);
    const act = actionsFor(pick);
    const target = units().find(u => u.side === 1 && u.T.cls === 'inf')!;
    for (let i = 0; i < 30; i++) SIM.step(SIM.DT);
    act.attack(target); // first click
    act.charge(target); // second click
    for (const u of pick()) {
      expect(u.order.kind).toBe('attack');
      expect((u as unknown as { running: boolean }).running).toBe(true);
      expect(u.runToggle).toBe(false); // the Run toggle is left as it was
    }
    for (let i = 0; i < 300; i++) SIM.step(SIM.DT);
    const live = SIM.hash(), log = [...SIM.S.orderLog], tick = SIM.S.tick;
    expect(log.map(o => o.kind)).toEqual(['setAI', 'start', 'orderAttack', 'orderMove', 'orderAttack']);
    SIM.replay(CONFIG, log, tick);
    expect(SIM.hash()).toBe(live);
  });

  it('a right click turns idle units to face the spot where they stand, and replays', () => {
    SIM.init(CONFIG); SIM.setAI(0, false); SIM.start();
    const pick = () => units().filter(u => u.side === 0).slice(0, 3);
    const act = actionsFor(pick);
    for (let i = 0; i < 10; i++) SIM.step(SIM.DT);
    const before = pick().map(u => [u.mx, u.mz]);
    const spot = { x: before[0]![0]! + 80, z: before[0]![1]! };
    act.faceToward(spot.x, spot.z);
    for (const u of pick()) expect(Math.abs(angleTo(u.ta, Math.atan2(spot.x - u.mx, spot.z - u.mz)))).toBeLessThan(1e-6);
    expect(SIM.S.orderLog.filter(o => o.kind === 'turnUnits').length).toBe(3);
    expect(SIM.S.orderLog.some(o => o.kind === 'orderMove')).toBe(false);
    for (let i = 0; i < 240; i++) SIM.step(SIM.DT);
    pick().forEach((u, i) => {
      expect(Math.hypot(u.mx - before[i]![0]!, u.mz - before[i]![1]!)).toBeLessThan(3); // turned in place
      expect(Math.abs(angleTo(u.a, u.ta))).toBeLessThan(0.05); // and finished turning
    });
    // A second right click on the same spot logs nothing more.
    const n = SIM.S.orderLog.length; act.faceToward(spot.x, spot.z); expect(SIM.S.orderLog.length).toBe(n);
    const live = SIM.hash(), log = [...SIM.S.orderLog], tick = SIM.S.tick;
    SIM.replay(CONFIG, log, tick);
    expect(SIM.hash()).toBe(live);
  });

  it('a right click on marching units sets the facing they take when they arrive', () => {
    SIM.init(CONFIG); SIM.setAI(0, false); SIM.start();
    const pick = () => units().filter(u => u.side === 0 && u.T.cls === 'inf').slice(0, 1);
    const act = actionsFor(pick);
    const u = pick()[0]!;
    const dest = { x: u.mx, z: u.mz + 40 };
    act.move(dest.x, dest.z, false);
    const spot = { x: dest.x - 60, z: dest.z };
    act.faceToward(spot.x, spot.z);
    expect(Math.abs(angleTo(u.order.fa!, Math.atan2(spot.x - u.order.x!, spot.z - u.order.z!)))).toBeLessThan(1e-6);
    for (let i = 0; i < 1500 && u.order.kind === 'move'; i++) SIM.step(SIM.DT);
    for (let i = 0; i < 120; i++) SIM.step(SIM.DT);
    expect(Math.hypot(u.mx - dest.x, u.mz - dest.z)).toBeLessThan(4);
    expect(Math.abs(angleTo(u.a, Math.atan2(spot.x - dest.x, spot.z - dest.z)))).toBeLessThan(0.1);
  });
});

// ---------- setting up the army, on the real sim (#124) ----------

describe('setting up the army', () => {
  const mine = () => units().filter(u => u.side === 0 && u.T.cls === 'inf').slice(0, 2);
  /** A view from far back: across the field 4 pixels a metre, away from him 0.5. */
  const flat = (x: number, y: number, z: number): [number, number] => [x * 4, -z * 0.5 - y * 3];
  /** Placing, with the ground he may use, as the Set up button leaves the session. */
  function setUp() {
    SIM.init(CONFIG);
    const z = SIM.S.zones![0], said: string[] = [];
    const session = { me: 0, placing: true, mayStand: [[z.x1, z.z1], [z.x2, z.z1], [z.x2, z.z2], [z.x1, z.z2]], get S() { return SIM.S; } } as unknown as Session;
    const sel = { ready: mine, all: mine, clear: noop, add: noop, has: () => true } as unknown as Selection;
    const hud = { refreshSel: noop, update: noop, toast: (t: string) => { said.push(t); } } as unknown as Hud;
    return { z, said, session, act: createActions({ session, sel, hud, marker: { show: noop } as unknown as OrderMarker, camera: { project: flat } as unknown as BattleCamera, minimap: {} as Minimap, armies: {} as Armies, banners: {} as Banners }) };
  }
  const at = () => mine().map(u => [u.cx, u.cz] as const), kinds = () => SIM.S.orderLog.map(o => o.kind);

  it('a click puts the selected units there together, and outside the zone only says so', () => {
    const { act, said, z } = setUp(), [a, b] = at();
    act.move((a![0] + b![0]) / 2 + 12, (a![1] + b![1]) / 2 - 9, false);
    const [a1, b1] = at();
    expect(a1![0]).toBeCloseTo(a![0] + 12); expect(a1![1]).toBeCloseTo(a![1] - 9);
    expect(b1![0] - a1![0]).toBeCloseTo(b![0] - a![0]); expect(b1![1] - a1![1]).toBeCloseTo(b![1] - a![1]);
    act.move(0, z.z2 + 30, false);
    expect(at()).toEqual([a1, b1]); expect(said).toEqual(['Outside your zone']); expect(kinds()).toEqual(['orderPlace', 'orderPlace']);
  });
  it('a click or double click meant for an enemy unit that lands between or behind its men says nothing and moves nobody', () => {
    const { act, said } = setUp(), before = at(), foe = units().find(u => u.side === 1 && u.loose)!, [m, n] = foe.soldiers;
    act.move((m!.x + n!.x) / 2, (m!.z + n!.z) / 2, false); act.move(m!.x, m!.z + 30, true); act.charge(foe);
    expect(said).toEqual([]); expect(kinds()).toEqual([]); expect(at()).toEqual(before);
    act.move(0, 0, false); expect(said).toEqual(['Outside your zone']); // the open ground between the armies
  });
  it('a drawn line gives place, front and facing at once', () => {
    const { act } = setUp(), ps = mine().map((u, i) => ({ id: u.id, x: -40 + 60 * i, z: -120, face: 0.4, files: 26, width: 26, depth: 6 }));
    act.deploy(ps, false);
    mine().forEach((u, i) => { expect(u.cx).toBeCloseTo(ps[i]!.x); expect(u.cz).toBeCloseTo(-120); expect(u.a).toBeCloseTo(0.4); expect(u.files).toBe(26); });
    expect(kinds()).toEqual(['orderPlace', 'orderPlace']);
  });
  it('gives none of the orders that belong to a battle', () => {
    const { act } = setUp(), foe = units().find(u => u.side === 1)!;
    act.attack(foe); act.charge(foe); act.halt(); act.rally(); act.nextWave(); act.toggleAuto(); act.togglePause(); act.speedStep(1);
    expect(kinds()).toEqual([]);
  });
  it('is in the log, so the battle replays from the placed layout', () => {
    const { act, session } = setUp(); act.move(30, -140, false); act.turnLeft(); act.wider(); act.toggleLoose();
    const placed = at(); (session as { placing: boolean }).placing = false;
    SIM.setAI(0, false); SIM.start(); for (let i = 0; i < 200; i++) SIM.step(SIM.DT);
    const live = SIM.hash(), log = [...SIM.S.orderLog];
    SIM.replay(CONFIG, log, 0); expect(at()).toEqual(placed);
    SIM.replay(CONFIG, log, 200); expect(SIM.hash()).toBe(live);
  });
});
