// What the player is told in a siege (#373), and what the holder is not told.
import { describe, expect, it } from 'vitest';
import type { EngineView, GateView, Side, TunnelView, Unit } from '../../shared/battle';
import { about, clock, engineRow, gateRow, leaves, offer, raised, said, seesTunnel, staysWith, summed, verb, whyNot, type Plan } from './words';

const tunnel = (o: Partial<TunnelView> = {}): TunnelView => ({ x: 0, z: 26, tx: 47, tz: 66, dug: 0.5, heard: false, countered: false, falls: null, ...o });
const engine = (o: Partial<EngineView> = {}): EngineView => ({ id: 1, kind: 'roof', x: 0, z: 26, facing: 0, state: 'working', unit: 3, crew: 24, strength: 500, full: 500, fire: 0, eta: 120, tunnel: tunnel(), ...o });
const gate = (o: Partial<GateView> = {}): GateView => ({ x: 0, z: 66, width: 30, state: 'shut', strength: 300, full: 600, eta: null, watch: true, jars: 2, cutter: null, ...o });
const plan = (name: string, does: Plan['w']['does'], eta: number | null): Plan => ({ u: { name } as Unit, w: { does, eta } });

describe('times', () => {
  it('counts down to 0:01 and never says 0:00 too early', () => { expect(clock(64.2)).toBe('1:05'); expect(clock(0.4)).toBe('0:01'); expect(clock(0)).toBe('0:00'); });
  it('rounds a guess', () => { expect(about(263)).toBe('about 4:20'); expect(about(47)).toBe('about 0:45'); expect(about(1)).toBe('about 0:05'); expect(about(59)).toBe('about 1:00'); });
});

describe('what the holder may know of a tunnel', () => {
  it('is hidden until it is heard or the props burn', () => {
    expect(seesTunnel(0, engine())).toBe(true); expect(seesTunnel(1, engine())).toBe(false);
    expect(seesTunnel(1, engine({ tunnel: tunnel({ heard: true }) }))).toBe(true); expect(seesTunnel(1, engine({ tunnel: tunnel({ falls: 60 }) }))).toBe(true);
    expect(seesTunnel(0, engine({ tunnel: undefined }))).toBe(false);
  });
  it('is not in his words either: no time, no share, and not that it is ready', () => {
    for (let dug = 0; dug <= 1; dug += 0.05) for (const [state, crew, unit] of [['working', 24, 3], ['working', 3, 3], ['idle', 0, null], ['ready', 24, 3]] as const) {
      const r = engineRow(engine({ state, crew, unit, tunnel: tunnel({ dug }) }), 1, 'Legion II'), one = engineRow(engine({ tunnel: tunnel({ dug }) }), 1, null);
      expect(r).toEqual(one); expect(r.bar).toBeNull(); expect(r.note).not.toMatch(/\d|[Rr]eady|Legion/);
    }
    expect(engineRow(engine({ tunnel: tunnel({ heard: true }) }), 1, null).note).toMatch(/marked/);
  });
  it('counts down for both once the props burn', () => { for (const me of [0, 1] as Side[]) expect(engineRow(engine({ state: 'lit', tunnel: tunnel({ dug: 1, falls: 41.5 }) }), me, null).note).toBe('Wall falls in 0:42'); });
});

describe('the lines of the panel', () => {
  it('say how the gate stands', () => { expect(gateRow(gate(), 0)).toMatchObject({ note: 'Shut', bar: 0.5 }); expect(gateRow(gate({ eta: 61 }), 1)).toMatchObject({ note: 'Falls in 1:01', mood: 'bad' }); expect(gateRow(gate({ state: 'down', strength: 0 }), 0)).toMatchObject({ note: 'Down', bar: null }); });
  it('say what the attacker has to do about an engine', () => {
    expect(engineRow(engine({ state: 'ready', eta: null, tunnel: tunnel({ dug: 1 }) }), 0, 'A').note).toBe('Ready to light');
    expect(engineRow(engine({ unit: null, state: 'idle', crew: 0 }), 0, null)).toMatchObject({ note: 'Nobody digs. 50% done', mood: 'bad' });
    expect(engineRow(engine({ crew: 5 }), 0, 'A').note).toMatch(/too few/); expect(engineRow(engine({ fire: 40, strength: 320 }), 0, 'A').note).toBe('On fire, lost in 0:40');
  });
});

describe('orders in words', () => {
  it('sum up several units by what most of them do, with the shortest time', () => {
    const all = [plan('Legion I', 'cut', 260), plan('Legion II', 'cut', 240), plan('Bowmen', 'shoot', null)];
    expect(summed(all)).toEqual({ does: 'cut', eta: 240, n: 2 }); expect(said(all.slice(0, 2), 'gate')).toBe('2 units cut the gate with axes'); expect(said(all, 'gate')).toBe('3 units go to work at the gate');
    expect(offer(all, 'gate')).toEqual({ verb: 'At the gate with axes and arrows', takes: 'Gate falls in about 4:00' }); expect(offer(all.slice(0, 1), 'gate')).toEqual({ verb: 'Cut the gate with axes', takes: 'Gate falls in about 4:20' }); expect(said([all[2]!], 'gate')).toBe('Bowmen shoot at the men above the gate'); expect(summed([])).toBeNull();
  });
  it('tell the ram from the roof', () => { expect(verb('bring', 'gate')).toBe('Bring the ram'); expect(verb('bring', 'wall')).toMatch(/Dig/); expect(verb('take', 'engine', 'roof')).toMatch(/digging/); });
  it('say why riders cannot', () => {
    const horse = { side: 0, T: { mounted: true } } as unknown as Unit, foot = { side: 0, T: {} } as unknown as Unit;
    expect(whyNot([horse], { kind: 'gate' })).toMatch(/Riders/); expect(whyNot([horse, foot], { kind: 'gate' })).toBeNull(); expect(whyNot([horse], { kind: 'engine', id: 0 }, engine({ unit: null, state: 'idle' }))).toMatch(/on foot/);
  });
  it('says on each line of the holder whom a sally goes for', () => {
    const all = [verb('sally', 'gate'), verb('sally', 'engine', 'ram'), verb('sally', 'engine', 'roof'), verb('wreck', 'engine', 'ram'), verb('wreck', 'engine', 'roof')]; expect(new Set(all).size).toBe(5); for (const v of all) expect(v.length).toBeLessThan(25);
  });
  it('sends sappers to the gate only when he takes them from their roof', () => {
    const foot = { side: 0, name: 'Legion I', T: { mounted: false } } as unknown as Unit, sappers = { ...foot, tow: { kind: 'roof' } } as unknown as Unit;
    expect(whyNot([sappers], { kind: 'gate' })).toBe(staysWith('Legion I')); expect(whyNot([sappers, foot], { kind: 'gate' })).toBeNull();
  });
  it('tells him why sappers stay with their roof', () => { expect(staysWith('Legion I')).toBe('Legion I has the sappers\u2019 roof. Press Leave it first'); });
  it('say when a sally waits behind the door, before the order and after it', () => {
    const far = { u: { name: 'Warband I' } as Unit, w: { does: 'sally', eta: null, waits: true } } as Plan, near = plan('Warband II', 'sally', null);
    expect(offer([far], 'engine', 'ram')!.takes).toMatch(/wait at the door/); expect(offer([near], 'engine', 'ram')!.takes).toBe('Out, fight, and home again'); expect(offer([far, near], 'engine', 'ram')!.takes).toBe('Out, fight, and home again');
    expect(said([far], 'engine')).toBe('Warband I waits at the door until it is near'); expect(engineRow(engine({ kind: 'ram', state: 'rolling', tunnel: undefined }), 1, null, 'Warband I').note).toBe('Warband I waits for it at the door');
  });
  it('say who leaves an engine', () => { expect(leaves('Legion I', 'ram')).toBe('Legion I leaves the ram'); expect(leaves('Marines', 'roof')).toBe('Marines leave the digging'); });
  it('say who raises the shield wall', () => { expect(raised(['Wolf Warband'])).toBe('Wolf Warband raises the shield wall'); expect(raised(['Hide Shields'])).toBe('Hide Shields raise the shield wall'); expect(raised(['A', 'B', 'C'])).toBe('3 units raise the shield wall'); });
  it('are plain, without dashes', () => { expect(JSON.stringify([said([plan('X', 'sally', null)], 'gate'), verb('sally', 'gate')])).not.toMatch(/\u2014/); });
});
