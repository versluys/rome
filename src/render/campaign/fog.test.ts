// The fog of war on the page (#280). It plays the campaign on the real map with the real figures' stage and
// a page that only writes down what it is told, and proves two things: an army the player cannot see leaves
// no trace at all, and one he sees roughly is never given a number.
import { describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../campaign';
import { FACTION_NAMES, type CampaignArmy, type CampaignEvent, type CampaignState } from '../../shared/campaign';
import { neighbours } from '../../shared/march';
import { armyOf, mainOnly, put, realWorld } from '../../../tests/campaign/world';
import type { ArmiesInput } from '../map/army';
import { aimAt } from './aim';
import { CampaignArmies } from './armies';
import { film } from './film';
import { battleTitle, meeting, setupOf } from './fight';
import { hurt, inspect, rosterHtml, tagText } from './roster';
import { hexesInSight, look, toldOf, type OwnArmy } from './seen';

/** What the page was told since it opened. */
const page = vi.hoisted(() => ({ said: [] as string[], tags: new Map<string, string>(), panel: null as unknown, flags: 0, lit: [] as string[], fog: new Set<string>() }));
vi.mock('../map/army/panel', () => ({ ArmyPanel: class {
  addTag(id: string): void { page.tags.set(id, ''); }
  dropTag(id: string): void { page.tags.delete(id); }
  nameTag(id: string, t: string): void { page.tags.set(id, t); page.said.push(t); }
  show(s: unknown): void { page.panel = s; page.said.push(JSON.stringify(s)); }
  setFlags(f: unknown[]): void { page.flags = f.length; }
  topAt(): null { return null; }
  setTurn(): void {} setButton(): void {} update(_: unknown, t: Map<string, unknown>): void { page.said.push(JSON.stringify([...t])); }
} }));
vi.mock('../map/layers/march', () => ({ MarchLayer: class { setReach(h: Iterable<string> | null): void { page.lit = h ? [...h] : []; } setWay(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/fog', () => ({ FogLayer: class { show(s: Set<string>): void { page.fog = s; } setVisible(): void {} } }));

const world = realWorld(), api = createCampaign(world), land = world.regions.regions.flatMap(r => r.hexes);
/** Without the stand-in scouts (#286), so each scene has only the armies it sets. */
const fresh = (): CampaignState => mainOnly(api.newGame({ seed: 3, faction: 'valley', heir: 'livara' }));
const apart = (a: string, b: string): number => { const [q, r] = a.split(',').map(Number) as [number, number], [x, y] = b.split(',').map(Number) as [number, number]; return Math.max(Math.abs(q - x), Math.abs(r - y), Math.abs(q + r - x - y)); };
/** The Talassa army in the nearest hex where the engine shows it so. */
function foeAt(detail: 'full' | 'rough' | 'hidden', s = fresh()): CampaignState {
  const me = armyOf(s, 'valley'), foe = armyOf(s, 'basin');
  for (const hex of [...land].sort((a, b) => apart(a, me.hex) - apart(b, me.hex))) {
    if (hex === me.hex) continue;
    const t = put(s, foe.id, { hex });
    if ((api.sight(t).get(foe.id)?.detail ?? 'hidden') === detail && api.plan(without(t), me.id, hex)) return t;
  }
  throw new Error(`nowhere is ${detail}`);
}
const without = (s: CampaignState): CampaignState => ({ ...s, armies: s.armies.filter(a => a.faction !== 'basin') });
const cut = (a: CampaignArmy, share: number): CampaignArmy['units'] => a.units.map(u => ({ ...u, men: Math.max(1, Math.floor(u.men * share)) }));

/** The armies on a flat map seen from straight above, 4 px a km. */
function open(start: CampaignState) {
  page.said = []; page.tags.clear(); page.panel = null; page.lit = []; page.flags = 0;
  vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('document', { hidden: false });
  let s = start;
  const orders: string[] = [], told: CampaignEvent[] = [], pans: string[] = [];
  const camera = { dist: 200, tx: 0, tz: 0, cam: { fov: 0.8 }, toScreen: (x: number, y: number, z: number) => ({ x: x * 4, y: -z * 4 - y * 4 }), panBy: () => { pans.push('pan'); } };
  const armies = new CampaignArmies({
    ctx: { groundY: () => 0, toWorld: () => [0, 0], isSea: () => false }, camera, root: { clientWidth: 1440, clientHeight: 900 }, touch: false, small: false,
    grid: world.grid, network: { regions: world.regions, roads: world.roads, riverHexes: world.rivers }, terrain: world.terrain, movement: world.movement,
    isLand: () => true, lakeAt: () => undefined, beside: (x: number, z: number) => [x, z], mark: () => undefined, onSeason: () => undefined, gone: new AbortController().signal,
  } as unknown as ArmiesInput, api, { state: () => s, march: (a, to) => { orders.push(`${a} ${to}`); }, halt: () => undefined, endTurn: () => undefined, tell: e => { told.push(e); } });
  const at = (hex: string): [number, number] => { const [x, z] = armies.ground.stand(hex); return [x * 4, -z * 4]; };
  return {
    armies, orders, told, pans, at, ids: () => armies.qa.state().at.map(a => a.id), set: (n: CampaignState) => { s = n; },
    point: (hex: string) => armies.hover(...at(hex), { id: hex } as never), press: (hex: string, touch = false) => armies.tap(...at(hex), { id: hex } as never, touch),
    panel: () => page.panel as { name: string; title?: string; lines: string[]; march?: string; blocked?: boolean; roster?: string; small?: string } | null,
  };
}

describe('an army he cannot see', () => {
  const s = foeAt('hidden'), foe = armyOf(s, 'basin'), me = armyOf(s, 'valley');

  it('has no figure, tag, hit, room kept clear or word anywhere', () => {
    const m = open(s);
    m.armies.overlay();
    expect(m.ids()).toEqual([me.id]);
    expect([...page.tags.keys()]).toEqual([String(me.id)]);
    expect(m.armies.boxes().length).toBe(1);
    expect([...m.armies.standing().keys()]).toEqual([me.hex]);
    // Nothing picked: pointing and pressing there does what empty ground does.
    expect(m.point(foe.hex)).toBe(false);
    expect(m.press(foe.hex)).toBe(false);
    expect(m.press(foe.hex, true)).toBe(false);
    expect(m.panel()).toBeNull();
    expect(page.said.join()).not.toContain(FACTION_NAMES.basin);
  });

  it('changes nothing in what he is told, lit or offered: the page is the same as if it were not there', () => {
    const show = (x: CampaignState) => {
      const m = open(x), out: unknown[] = [];
      m.press(me.hex);
      for (const hex of [foe.hex, ...neighbours(foe.hex)]) { out.push(m.point(hex), page.panel, [...page.lit], page.flags); }
      m.press(foe.hex);
      return JSON.stringify([out, m.orders, [...page.tags], page.said, [...page.fog].length]);
    };
    expect(show(s)).toBe(show(without(s)));
  });

  it('is only ground out of sight on the card of its hex', () => {
    const m = open(s);
    expect(m.armies.sightOf(foe.hex)).toBe('Out of your sight. An army may stand here.');
    expect(m.armies.sightOf(me.hex)).toBeUndefined();
  });

  it('goes from the map when it leaves sight, picked or not', () => {
    const near = foeAt('full'), m = open(near);
    m.press(armyOf(near, 'basin').hex);
    expect(m.panel()!.name).toBe('Talassa army');
    m.set(s); m.armies.sync(s);
    expect(m.ids()).toEqual([me.id]);
    expect(m.panel()).toBeNull();
    expect(m.armies.picked).toBe(false);
  });
});

describe('an army he sees roughly', () => {
  const s = foeAt('rough'), foe = armyOf(s, 'basin'), me = armyOf(s, 'valley');

  it('has its banner, its faction and a size in words, and never a digit', () => {
    const m = open(s), seen = look(api, s).find(a => a.id === foe.id)!;
    expect('units' in seen || 'left' in seen || 'goal' in seen).toBe(false);
    expect(page.tags.get(String(foe.id))).toBe('Talassa\nseveral hundred men');
    expect(m.press(foe.hex)).toBe(true);
    const p = m.panel()!;
    expect(p.roster).toBeUndefined();
    expect(p.lines.join(' ')).toBe('Several hundred men, under Talassa. Its units cannot be made out yet. Bring an army closer to count them.');
    m.press(me.hex); m.press(me.hex); m.press(me.hex); m.point(foe.hex);
    expect(m.panel()!.title).toBe('March on the Talassa army');
    expect(m.panel()!.lines[0]).toBe('Several hundred men, as far as you can tell. It may give battle, or slip away if your army is far bigger.');
    for (const share of [1, 0.8, 0.5, 0.3, 0.1, 0.01]) {
      const x = put(s, foe.id, { units: cut(foe, share) }), a = look(api, x).find(y => y.id === foe.id)!;
      for (const words of [tagText(a), ...inspect(a).lines, JSON.stringify(a.size)]) expect(words).not.toMatch(/\d/);
      expect(rosterHtml(a)).toBeUndefined();
      // Whether it would flee tells its size, so the answer is the same for one of any size he may attack.
      if (api.canAttack(x, me.id, foe.id) === true) expect(aimAt(api, x, look(api, x).find(y => y.mine) as OwnArmy, a)).toEqual({ kind: 'unsure' });
    }
  });
});

describe('an army near enough to count, and his own', () => {
  const s = foeAt('full'), foe = armyOf(s, 'basin'), me = armyOf(s, 'valley');

  it('shows a card for every unit, with the men now, the full number and a word for the hurt', () => {
    const worn = put(s, foe.id, { units: foe.units.map((u, i) => ({ ...u, men: i === 1 ? 10 : i === 2 ? 30 : u.men })) }), m = open(worn);
    m.press(foe.hex);
    const html = m.panel()!.roster!;
    expect(html.match(/<li/g)!.length).toBe(foe.units.length);
    expect(html).toContain('<b>10</b>/40'); expect(html).toContain('Mauled');
    expect(html).toContain('<b>30</b>/40'); expect(html).toContain('>Hurt<');
    expect(html.match(/uc gen/g)!.length).toBe(1);
    expect(html).toContain('Leads the army');
    // Its march is not his to know.
    m.armies.overlay();
    expect(JSON.stringify(m.panel())).not.toMatch(/movement|"left"/);
    expect(JSON.parse(page.said[page.said.length - 1]!).find((t: [string, { left?: number }]) => t[0] === String(foe.id))[1].left).toBeUndefined();
    expect([hurt({ men: 80, full: 80 }), hurt({ men: 72, full: 80 }), hurt({ men: 71, full: 80 }), hurt({ men: 40, full: 80 })]).toEqual(['', '', 'Hurt', 'Mauled']);
  });

  it('keeps names that hold markup as text', () => {
    const a = look(api, put(s, me.id, { units: [{ ...me.units[0]!, name: '<img src=x onerror="1">' }] })).find(x => x.mine)!;
    expect(rosterHtml(a)).not.toContain('<img');
  });

  it('offers an attack only when there will be a battle', () => {
    const m = open(s);
    m.press(me.hex); m.point(foe.hex);
    expect(m.panel()).toMatchObject({ title: 'Attack the Talassa army', small: 'Click to attack.' });
    m.press(foe.hex);
    expect(m.orders).toEqual([`${me.id} ${foe.hex}`]);
  });

  it('says so when the enemy will slip away', () => {
    const m = open(put(s, foe.id, { units: cut(foe, 0.2) }));
    m.press(me.hex); m.point(foe.hex);
    expect(m.panel()!.title).toBe('March on the Talassa army');
    expect(m.panel()!.lines[0]).toContain('It is far outnumbered and will slip away, so expect no battle.');
    expect(JSON.stringify(m.panel())).not.toMatch(/attack/i);
  });

  it('gives the reason before he presses when he may not attack, and takes no order', () => {
    for (const x of [s, foeAt('rough')]) {
      const f = armyOf(x, 'basin'), weak = put(x, me.id, { units: cut(me, 0.1) }), why = api.canAttack(weak, me.id, f.id), m = open(weak);
      expect(why).not.toBe(true);
      m.press(me.hex); m.point(f.hex);
      expect(m.panel()).toMatchObject({ title: 'Cannot attack the Talassa army', lines: [why], blocked: true });
      expect(m.panel()!.march).toBeUndefined();
      m.press(f.hex); m.press(f.hex, true);
      expect(m.orders).toEqual([]);
    }
  });

  it('puts both armies of a waiting battle on the card, by the same door', () => {
    const r = api.apply(s, { kind: 'march', army: me.id, to: foe.hex });
    if (!r.ok || !r.state.battle) throw new Error('no battle');
    expect(meeting(api, r.state)!.armies.map(a => a.detail)).toEqual(['full', 'full']);
    const blind = { ...api, sight: (x: CampaignState) => new Map([...api.sight(x)].map(([id, v]) => [id, id === foe.id ? { ...v, detail: 'rough' as const } : v])) };
    const line = setupOf(blind, r.state, 'Yuba', { menu: () => undefined, decided: () => undefined, leave: () => undefined }).campaign!.lines[0]!;
    expect(line).toContain('The Talassa army has several hundred men.');
    expect(battleTitle('Yuba')).toBe('Battle at Yuba');
  });
});

describe('the ground in sight', () => {
  it('is what the engine shows of an army standing there', () => {
    const s = fresh(), t0 = performance.now(), sight = hexesInSight(api, s, land), ms = performance.now() - t0, foe = armyOf(s, 'basin');
    for (let i = 0; i < land.length; i += 137) expect(sight.has(land[i]!)).toBe(api.sight(put(s, foe.id, { hex: land[i]! })).has(foe.id));
    expect(sight.size).toBeGreaterThan(100); expect(sight.size).toBeLessThan(land.length);
    expect(ms).toBeLessThan(500);
  });
});

describe('the news on the map', () => {
  const ev = (kind: CampaignEvent['kind'], army: number, path: string[], hex = path[path.length - 1]!): CampaignEvent => ({ kind, army, hex, text: '', ...(path.length > 1 && { path }) });
  const s = fresh(), me = armyOf(s, 'valley'), foe = armyOf(s, 'basin'), before = look(api, s).filter(a => a.mine);
  const far = put(s, foe.id, { hex: '99,99' });
  const words = (events: CampaignEvent[], after = far) => film(events, before, after, look(api, after)).filter(x => x.do !== 'tell').map(x => (x.do === 'stand' ? `stand ${x.army.id} ${x.army.hex} ${x.army.detail}` : x.do === 'walk' ? `walk ${x.walks.map(w => `${w.army}:${w.path.join('>')}`).join(' ')}` : `hide ${x.army}`));

  it('shows each stretch of a march by itself, and nothing in between', () => {
    expect(words([ev('spotted', foe.id, ['1,1']), ev('marched', foe.id, ['1,1', '1,2']), ev('marched', foe.id, ['5,1', '5,2'])]))
      .toEqual([`stand ${foe.id} 1,1 rough`, `walk ${foe.id}:1,1>1,2`, `hide ${foe.id}`, `stand ${foe.id} 5,1 rough`, `walk ${foe.id}:5,1>5,2`, `hide ${foe.id}`]);
  });
  it('takes an army off that was seen in one hex and is gone', () => {
    expect(words([ev('spotted', foe.id, ['1,1']), ev('marched', foe.id, ['1,1'])])).toEqual([`stand ${foe.id} 1,1 rough`, `hide ${foe.id}`]);
  });
  it('lets an army slip away while its attacker comes on, and leaves him where he halts', () => {
    expect(words([ev('spotted', foe.id, ['1,1']), ev('slipped', foe.id, ['1,1', '1,2']), ev('marched', me.id, [me.hex, '1,1']), ev('marched', me.id, ['1,1'])]))
      .toEqual([`stand ${foe.id} 1,1 rough`, `walk ${foe.id}:1,1>1,2 ${me.id}:${me.hex}>1,1`, `hide ${foe.id}`]);
  });

  it('never puts another faction where the engine did not say he saw it, over 60 turns of armies marching about', () => {
    let now = put(fresh(), me.id, {}), n = 5, walks = 0, hides = 0;
    const roll = (k: number) => (n = (n * 48271) % 2147483647) % k;
    const ground = world.movement.hexes.map(h => h.id);
    for (let turn = 0; turn < 60; turn++) {
      if (now.battle) break;
      // The other factions have no steward yet, so the test sends them, mostly to near the player.
      const here = armyOf(now, 'valley').hex, near = ground.filter(h => apart(h, here) < 22);
      for (const a of now.armies) if (a.faction !== 'valley') now = put(now, a.id, { goal: near[roll(near.length)]!, units: cut(a, 1) });
      const old = look(api, now), r = api.apply(now, { kind: 'endTurn' });
      if (!r.ok) throw new Error(r.reason);
      const shown = new Map(old.map(a => [a.id, a.hex])), said = new Set(r.events.flatMap(e => [...(e.path ?? []), ...(e.hex ? [e.hex] : [])].map(h => `${e.army} ${h}`))), seen = look(api, r.state);
      for (const x of film(r.events, old, r.state, seen)) {
        if (x.do === 'stand') { if (!x.army.mine) expect(said.has(`${x.army.id} ${x.army.hex}`)).toBe(true); shown.set(x.army.id, x.army.hex); }
        if (x.do === 'hide') { shown.delete(x.army); hides++; }
        if (x.do === 'walk') for (const w of x.walks) { walks++; expect(shown.get(w.army)).toBe(w.path[0]); shown.set(w.army, w.path[w.path.length - 1]!); }
      }
      // Whoever marched and is still on the map is where he sees it now.
      for (const [id, hex] of shown) { const a = r.state.armies.find(y => y.id === id); if (a?.faction !== 'valley' && r.events.some(e => e.army === id)) expect(seen.find(y => y.id === id)?.hex).toBe(hex); }
      now = r.state;
      if (now.battle) { const { battle: _, ...rest } = now; now = rest; }
    }
    expect(walks).toBeGreaterThan(20); expect(hides).toBeGreaterThan(3);
  });

  it('walks what he saw on the map itself, and keeps the camera off it', async () => {
    // Talassa walks from his sight out of it.
    const near = foeAt('rough'), id = armyOf(near, 'basin').id, goal = armyOf(fresh(), 'basin').hex, r = api.apply(put(near, id, { goal }), { kind: 'endTurn' });
    if (!r.ok) throw new Error(r.reason);
    expect(r.events.some(e => e.kind === 'marched' && e.army === id)).toBe(true);
    const m = open(near), done = m.armies.play(r.events, r.state), hexes = new Set<string>();
    m.set(r.state);
    let over = false;
    void done.then(() => { over = true; });
    for (let i = 0; i < 4000 && !over; i++) { m.armies.update(0.05); await Promise.resolve(); for (const a of m.armies.qa.state().at) if (a.id === id) hexes.add(a.hex); }
    expect(over).toBe(true);
    const said = r.events.flatMap(e => (e.army === id ? [...(e.path ?? []), e.hex!] : []));
    for (const h of hexes) expect(said.concat(armyOf(near, 'basin').hex)).toContain(h);
    expect(m.ids().includes(id)).toBe(api.sight(r.state).has(id));
    expect(m.pans).toEqual([]);
    expect(toldOf({ kind: 'turn', text: '' }, r.state, [])).toBeNull();
  });
});
