// The fog of war on the page (#280). It plays the campaign on the real map with the real figures' stage and
// a page that only writes down what it is told, and proves two things: an army the player cannot see leaves
// no trace at all, and one he sees roughly is never given a number.
import { describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../campaign';
import { FACTION_NAMES, type CampaignArmy, type CampaignEvent, type CampaignState } from '../../shared/campaign';
import { neighbours } from '../../shared/march';
import { armyOf, mainOnly, put, realWorld, withPrey } from '../../../tests/campaign/world';
import type { ArmiesInput } from '../map/army';
import type { PanelState } from '../map/army/panel';
import { aimAt, aimWords, RECKON } from './aim';
import { CampaignArmies } from './armies';
import { film, type Shot } from './film';
import { battleTitle, meeting, setupOf } from './fight';
import { hurt, inspect, inspectPlace, rosterHtml, shortName, tabs, tagText } from './roster';
import { look, lookPlaces, menOf, toldOf, type OwnArmy } from './seen';

/** What the page was told since it opened. */
const page = vi.hoisted(() => ({ said: [] as string[], tags: new Map<string, string>(), panel: null as unknown, flags: 0, lit: [] as string[], fog: new Set<string>(), fades: [] as boolean[], next: null as { label: string } | null, held: [] as string[] }));
vi.mock('../map/army/panel', async real => ({ ...await real<object>(), ArmyPanel: class {
  boxes = [];
  addTag(id: string): void { page.tags.set(id, ''); }
  dropTag(id: string): void { page.tags.delete(id); }
  nameTag(id: string, t: string): void { page.tags.set(id, t); page.said.push(t); }
  show(s: unknown): void { page.panel = s; page.said.push(JSON.stringify(s)); }
  setFlags(f: unknown[]): void { page.flags = f.length; }
  topAt(): null { return null; } tagAt(): undefined { return undefined; }
  rest(at: { text: string } | null): void { if (at) page.said.push(at.text); }
  setTurn(): void {} setButton(): void {} setNext(n: { label: string } | null): void { page.next = n; } update(_: unknown, t: Map<string, unknown>): void { page.said.push(JSON.stringify([...t])); }
} }));
vi.mock('../map/layers/march', () => ({ MarchLayer: class { setReach(h: Iterable<string> | null): void { page.lit = h ? [...h] : []; } setWay(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/held', () => ({ HeldLayer: class { show(h: Map<string, unknown>): void { page.held = [...h.keys()]; } setZoom(): void {} } }));
vi.mock('../map/layers/fog', () => ({ FogLayer: class { show(s: Set<string>, fade = false): void { page.fog = s; page.fades.push(fade); } update(): boolean { return false; } setVisible(): void {} } }));

const world = realWorld(), api = createCampaign(world), land = world.regions.regions.flatMap(r => r.hexes);
/** Only the main armies, so each scene has only the armies it sets. */
const fresh = (): CampaignState => mainOnly(api.newGame({ seed: 3, faction: 'valley', heir: 'livara' }));
const apart = (a: string, b: string): number => { const [q, r] = a.split(',').map(Number) as [number, number], [x, y] = b.split(',').map(Number) as [number, number]; return Math.max(Math.abs(q - x), Math.abs(r - y), Math.abs(q + r - x - y)); };
/** The Tallas army in the nearest hex where the engine shows it so. */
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
  page.fades = []; page.said = []; page.tags.clear(); page.panel = null; page.lit = []; page.held = []; page.flags = 0;
  vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('document', { hidden: false });
  let s = start;
  const orders: string[] = [], told: CampaignEvent[] = [], pans: string[] = [];
  let known: ReadonlySet<string> = new Set();
  const camera = { apply: () => undefined, dist: 200, tx: 0, tz: 0, cam: { fov: 0.8 }, toScreen: (x: number, y: number, z: number) => ({ x: x * 4, y: -z * 4 - y * 4 }), panBy: () => { pans.push('pan'); } };
  const armies = new CampaignArmies({
    ctx: { groundY: () => 0, toWorld: () => [0, 0], isSea: () => false }, camera, root: { clientWidth: 1440, clientHeight: 900 }, touch: false, small: false,
    grid: world.grid, network: { regions: world.regions, roads: world.roads, riverHexes: world.rivers }, terrain: world.terrain, movement: world.movement,
    isLand: () => true, lakeAt: () => undefined, beside: (x: number, z: number) => [x, z], mark: () => undefined, onSeason: () => undefined, onSight: (k: ReadonlySet<string>) => { known = k; }, gone: new AbortController().signal,
  } as unknown as ArmiesInput, api, { state: () => s, march: (a, to) => { orders.push(`${a} ${to}`); }, halt: () => undefined, city: () => undefined, endTurn: () => undefined, tell: e => { told.push(e); }, order: o => { orders.push(JSON.stringify(o)); } });
  const at = (hex: string): [number, number] => { const [x, z] = armies.ground.stand(hex); return [x * 4, -z * 4]; };
  return {
    armies, orders, told, pans, at, known: () => known, ids: () => armies.qa.state().at.map(a => a.id), set: (n: CampaignState) => { s = n; },
    point: (hex: string) => armies.hover(...at(hex), { id: hex } as never), press: (hex: string, touch = false) => armies.tap(...at(hex), { id: hex } as never, touch),
    panel: () => page.panel as PanelState | null, facts: () => (page.panel as PanelState).facts!.map(f => f.text),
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
    expect(m.armies.sightOf(foe.hex)).toEqual(open(without(s)).armies.sightOf(foe.hex));
    expect(m.armies.sightOf(foe.hex)).toMatchObject({ text: expect.stringMatching(/^(Out of sight|Never seen)$/) });
    expect(m.armies.sightOf(me.hex)).toBeUndefined();
  });

  it('goes from the map when it leaves sight, picked or not', () => {
    const near = foeAt('full'), m = open(near);
    m.press(armyOf(near, 'basin').hex);
    expect(m.panel()!.name).toBe('General Theron');
    m.set(s); m.armies.sync(s);
    expect(m.ids()).toEqual([me.id]);
    expect(m.panel()).toBeNull();
    expect(m.armies.picked).toBe(false);
  });
});

describe('an army he sees roughly', () => {
  const s = foeAt('rough'), foe = armyOf(s, 'basin'), me = armyOf(s, 'valley');

  it('has its banner, its leader and a size in words, and never a digit', () => {
    const m = open(s), seen = look(api, s).find(a => a.id === foe.id)!;
    expect('units' in seen || 'left' in seen || 'goal' in seen).toBe(false);
    expect(page.tags.get(String(foe.id))).toBe('General Theron\nseveral hundred men');
    expect(m.press(foe.hex)).toBe(true);
    const p = m.panel()!;
    expect(p.roster).toBeUndefined();
    expect(p).toMatchObject({ note: 'Tallas', facts: [{ text: 'Several hundred men', tip: 'Its units cannot be made out yet. Bring an army closer to count them.' }] });
    m.press(me.hex); m.press(me.hex); m.press(me.hex); m.point(foe.hex);
    expect(m.panel()!.title).toBe('March on General Theron');
    expect(m.facts().slice(0, 2)).toEqual([`${me.units.reduce((n, u) => n + u.men, 0)} men against several hundred men`, 'May fight or flee']);
    expect(m.panel()!.facts![0]!.tip).toContain('As far as you can tell');
    for (const share of [1, 0.8, 0.5, 0.3, 0.1, 0.01]) {
      const x = put(s, foe.id, { units: cut(foe, share) }), a = look(api, x).find(y => y.id === foe.id)!;
      for (const words of [tagText(a), JSON.stringify(inspect(a)), JSON.stringify(a.size)]) expect(words).not.toMatch(/\d/);
      expect(rosterHtml(a)).toBeUndefined();
    }
  });

  it('is said to flee only when the words for its size say so, whatever its true number', () => {
    const said = new Map<string, Set<string>>();
    for (let men = 1; men < 3400; men += men < 700 ? 7 : 90) {
      const units = Array.from({ length: Math.ceil(men / 80) }, (_, i) => ({ id: 1000 + i, t: 'heavy', name: 'x', men: Math.min(80, men - 80 * i) }));
      const x = put(s, foe.id, { units }), seen = look(api, x), a = seen.find(y => y.id === foe.id)!, own = seen.find(y => y.mine) as OwnArmy, aim = aimAt(api, x, own, a);
      expect(RECKON[a.size], a.size).toBeGreaterThan(0);
      if (api.canAttack(x, me.id, foe.id) !== true) { expect(aim.kind).toBe('no'); continue; }
      (said.get(a.size) ?? said.set(a.size, new Set()).get(a.size)!).add(aim.kind);
      if (aim.kind === 'no') throw new Error('may attack');
      const w = aimWords(own, a, aim);
      if (men !== menOf(own)) expect(JSON.stringify(w)).not.toMatch(new RegExp(`\\b${men}\\b`));
      if (aim.kind === 'flees') { expect(w.title).toBe('Chase General Theron'); expect(w.facts[1]).toEqual({ text: 'Likely to flee', tip: 'It looks far outnumbered. Expect it to slip away rather than fight.' }); }
    }
    for (const [size, kinds] of said) expect([...kinds], size).toHaveLength(1);
    expect(said.get('one or two hundred men')).toEqual(new Set(['flees']));
    expect(said.get('several hundred men')).toEqual(new Set(['unsure']));
  });
});

describe('an army near enough to count, and his own', () => {
  const s = foeAt('full'), foe = armyOf(s, 'basin'), me = armyOf(s, 'valley');

  it('shows a card for every unit, with the men now, the full number and a word for the hurt', () => {
    const full = foe.units[2]!.men, left = Math.ceil(full * 0.75), worn = put(s, foe.id, { units: foe.units.map((u, i) => ({ ...u, men: i === 1 ? 10 : i === 2 ? left : u.men })) }), m = open(worn);
    m.press(foe.hex);
    const html = m.panel()!.roster!;
    expect(html.match(/<li/g)!.length).toBe(foe.units.length);
    expect(html).toContain('<b>10</b>/40'); expect(html).toContain('Mauled');
    expect(html).toContain(`<b>${left}</b>/${full}`); expect(html).toContain('>Hurt<');
    expect(html.match(/uc gen/g)!.length).toBe(1);
    expect(html).toContain('Leads the army');
    // Its march is not his to know.
    m.armies.overlay();
    expect(JSON.stringify(m.panel())).not.toMatch(/movement|"left"/i);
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
    expect(m.panel()).toMatchObject({ title: 'Attack General Theron', help: 'Click to attack.', passing: true });
    expect(m.facts()[1]).toBe('Will fight');
    m.press(foe.hex);
    expect(m.orders).toEqual([`${me.id} ${foe.hex}`]);
  });

  it('says so when the enemy will slip away', () => {
    const m = open(put(s, foe.id, { units: cut(foe, 0.2) }));
    m.press(me.hex); m.point(foe.hex);
    expect(m.panel()).toMatchObject({ title: 'Chase General Theron', help: 'Click to chase.' });
    expect(m.panel()!.facts![1]).toMatchObject({ text: 'Will flee', tip: 'It is far outnumbered and slips away, so expect no battle.' });
    expect(JSON.stringify(m.panel())).not.toMatch(/attack/i);
  });

  it('gives the reason before he presses when he may not attack, and takes no order', () => {
    for (const x of [s, foeAt('rough')]) {
      const f = armyOf(x, 'basin'), weak = put(x, me.id, { units: cut(me, 0.1) }), why = api.canAttack(weak, me.id, f.id), m = open(weak);
      expect(why).not.toBe(true);
      m.press(me.hex); m.point(f.hex);
      expect(m.panel()).toMatchObject({ title: 'Cannot attack General Theron', lines: [why], blocked: true });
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
    const sides = setupOf(blind, r.state, 'Yuba', { menu: () => undefined, decided: () => undefined, leave: () => undefined }).campaign!.sides;
    expect(sides[1].who[0]).toMatchObject({ name: 'Tallas army of General Theron', men: 'Several hundred men' });
    expect(battleTitle('Yuba')).toBe('Battle at Yuba');
  });
});

describe('the ground', () => {
  /** Runs what is on show to its end, a twentieth of a second at a time. `each` is called after every frame. */
  async function run(m: ReturnType<typeof open>, r: { events: readonly CampaignEvent[]; state: CampaignState }, each: () => void = () => undefined): Promise<void> {
    let over = false;
    m.set(r.state);
    void m.armies.play(r.events, r.state).then(() => { over = true; });
    for (let i = 0; i < 6000 && !over; i++) { m.armies.update(0.05); each(); await new Promise(f => setImmediate(f)); }
    expect(over).toBe(true);
  }
  const give = (s: CampaignState, o: Parameters<typeof api.apply>[1]) => { const r = api.apply(s, o); if (!r.ok) throw new Error(r.reason); return r; };
  /** The farthest he can go this turn. */
  const far = (s: CampaignState, id: number): string => { const from = s.armies.find(a => a.id === id)!.hex; return [...api.reach(s, id).keys()].sort((a, b) => apart(b, from) - apart(a, from))[0]!; };
  const same = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every(h => b.has(h));

  it('is what the engine says he sees, on opening', () => {
    const s = fresh(), m = open(s), g = api.ground(s);
    expect(same(page.fog, g.sight) && same(m.known(), g.known)).toBe(true);
  });

  it('opens up hex by hex while his army walks: always what the engine says from the hex the figure is in', async () => {
    const s = fresh(), me = armyOf(s, 'valley'), to = far(s, me.id), r = give(s, { kind: 'march', army: me.id, to }), m = open(s), union = new Set(api.ground(s).known), path = r.events.flatMap(e => e.path ?? []), walked: string[] = [];
    await run(m, r, () => {
      const at = m.armies.qa.state().at.find(a => a.id === me.id)!;
      if (at.hex === walked[walked.length - 1]) return;
      walked.push(at.hex);
      const g = api.groundFrom(s, me.id, at.hex);
      for (const h of g.known) union.add(h);
      expect(same(page.fog, g.sight), at.hex).toBe(true);
      expect(same(m.known(), union), at.hex).toBe(true);
      // The state is already there, and knows more: none of that may show early.
      if (at.hex !== to) expect(api.ground(r.state).known.size, at.hex).toBeGreaterThanOrEqual(union.size);
    });
    expect(walked).toEqual(path);
    expect(union.size).toBeGreaterThan(api.ground(s).known.size + 20);
    expect(same(m.known(), api.ground(r.state).known) && same(page.fog, api.ground(r.state).sight)).toBe(true);
    expect(page.fades.slice(1).every(f => f)).toBe(true);
  });

  it('is right at once after Skip, and the news then names what he found', async () => {
    const s = fresh(), me = armyOf(s, 'valley'), r = give(s, { kind: 'march', army: me.id, to: far(s, me.id) }), m = open(s);
    m.set(r.state);
    const done = m.armies.play(r.events, r.state);
    for (let i = 0; i < 30; i++) m.armies.update(0.05);
    expect(same(page.fog, api.ground(r.state).sight)).toBe(false);
    m.armies.skip();
    expect(same(page.fog, api.ground(r.state).sight) && same(m.known(), api.ground(r.state).known)).toBe(true);
    expect(page.fades[page.fades.length - 1]).toBe(false);
    await done;
    expect(m.told.map(e => e.text)).toEqual([r.events[r.events.length - 1]!.text]);
  });

  it('follows two of his armies that walk at the same time', async () => {
    const one = fresh(), me = armyOf(one, 'valley'), other = { ...me, id: 900, name: 'Second army', hex: far(one, me.id), units: me.units.map(u => ({ ...u, id: u.id + 2000 })) };
    const s: CampaignState = { ...one, nextId: 5000, armies: [...one.armies, other] }, goal = [...land].sort((a, b) => apart(a, me.hex) - apart(b, me.hex)).find(h => apart(h, me.hex) > 40 && api.plan(s, me.id, h) && api.plan(s, other.id, h))!;
    const r = give(put(put(s, me.id, { goal }), other.id, { goal }), { kind: 'endTurn' }), m = open(s);
    let both = 0;
    await run(m, r, () => {
      const at = new Map(m.armies.qa.state().at.map(a => [a.id, a]));
      if (at.get(me.id)!.walking && at.get(other.id)!.walking) both++;
      expect(same(page.fog, api.ground(put(put(s, me.id, { hex: at.get(me.id)!.hex }), other.id, { hex: at.get(other.id)!.hex })).sight)).toBe(true);
    });
    expect(both).toBeGreaterThan(20);
  });

  /** Aquilar's army, and Tallas's in a hex he first sees on the way there. */
  const ambush = () => {
    const s0 = fresh(), me = armyOf(s0, 'valley'), foe = armyOf(s0, 'basin'), to = far(s0, me.id), path = api.plan(s0, me.id, to)!.hexes;
    for (const hex of land) {
      const s = put(s0, foe.id, { hex });
      if (api.sight(s).has(foe.id)) continue;
      const r = api.apply(s, { kind: 'march', army: me.id, to });
      if (!r.ok || r.state.battle) continue;
      const cut = r.events.findIndex(e => e.kind === 'spotted'), at = r.events[0]!.path!.length;
      if (cut === 1 && at > 4 && at < path.length - 3 && r.events[2]?.kind === 'marched') return { s, r, me, foe, at: r.events[1]!.hex!, from: r.events[0]!.hex! };
    }
    throw new Error('nobody to meet on the way');
  };

  it('does not halt when somebody comes into sight: one walk, at one pace, and the army appears when he is there', async () => {
    const { s, r, me, foe, from } = ambush(), m = open(s), pos: [number, number][] = [];
    let shown = '';
    expect(r.events.filter(e => e.kind === 'marched').map(e => !!e.text)).toEqual([false, true]);
    await run(m, r, () => {
      const at = m.armies.qa.state().at, own = at.find(a => a.id === me.id)!;
      if (own.walking) pos.push([own.pos[0], own.pos[1]]);
      if (!shown && at.some(a => a.id === foe.id)) shown = own.hex;
      if (!at.some(a => a.id === foe.id)) expect(page.fog.has(armyOf(s, 'basin').hex)).toBe(false);
    });
    expect(shown).toBe(from);
    // From up to pace until the last steps he is never slower than the pace of a walk.
    const step = pos.slice(1).map((p, i) => Math.hypot(p[0] - pos[i]![0], p[1] - pos[i]![1])).slice(15, -25), top = Math.max(...step);
    expect(step.length).toBeGreaterThan(20);
    expect(Math.min(...step)).toBeGreaterThan(top * 0.7);
    expect(m.told.every(e => e.text)).toBe(true);
    expect(m.told.map(e => e.kind)).toEqual(['spotted', 'marched']);
  });

  it('tells a card what he sees of a hex, and nothing of one he has never seen', () => {
    const s = fresh(), m = open(s), g = api.ground(s), has = new Set(world.movement.hexes.filter(h => h.parts).map(h => h.id));
    expect(m.armies.sightOf(land.find(h => has.has(h) && !g.known.has(h))!)).toEqual({ text: 'Never seen', tip: 'There may be a town, a mine or an army here.' });
    expect(m.armies.sightOf(world.regions.regions.find(x => has.has(x.hex) && !g.sight.has(x.hex))!.hex)).toEqual({ text: 'Out of sight', tip: 'An army may stand here now.' });
    expect(m.armies.sightOf(armyOf(s, 'valley').hex)).toBeUndefined();
  });

  it('never prints the name of a town he has not found, from any order he can give', () => {
    const s = fresh(), me = armyOf(s, 'valley'), g = api.ground(s), hidden = world.settlements.towns.filter(t => !g.known.has(t.hex));
    let gave = 0;
    for (const t of hidden) {
      const r = api.apply(s, { kind: 'march', army: me.id, to: t.hex }), raw = r.ok ? r.events.map(e => e.text) : [r.reason], after = r.ok ? api.ground(r.state).known : g.known;
      // The engine gives none away any more (#291), so nothing has to be taken out of its words here.
      if (raw.some(x => new RegExp(`\\b(at|to|toward|for) ${t.name}\\b`).test(x)) && !after.has(t.hex)) gave++;
      const m = open(s);
      m.press(me.hex); m.point(t.hex);
      expect(JSON.stringify(m.panel())).not.toMatch(new RegExp(`(at|to|toward|for|To) ${t.name}\\b`));
    }
    expect(gave).toBe(0);
  });

  it('shows a chase: the small army runs when he comes near, and he has it in his sights again at once', async () => {
    const s = withPrey(api.newGame({ seed: 1, faction: 'valley', heir: 'livara' })), me = armyOf(s, 'valley'), foe = s.armies.find(a => a.faction === 'cascadia' && api.sight(s).has(a.id))!, m = open(s);
    m.press(me.hex); m.point(foe.hex);
    expect(m.panel()!.title).toBe('Chase the Morivik scouting party');
    expect(m.facts()[1]).toBe('Likely to flee');
    const r = give(s, { kind: 'march', army: me.id, to: foe.hex });
    let apartWhenItRan = 0, near = Infinity;
    await run(m, r, () => {
      const at = new Map(m.armies.qa.state().at.map(a => [a.id, a])), a = at.get(me.id)!, f = at.get(foe.id)!, d = Math.hypot(a.pos[0] - f.pos[0], a.pos[1] - f.pos[1]);
      if (f.walking && !apartWhenItRan) apartWhenItRan = apart(a.hex, f.hex);
      near = Math.min(near, d);
    });
    expect(apartWhenItRan).toBeGreaterThanOrEqual(3); expect(apartWhenItRan).toBeLessThanOrEqual(5);
    expect(near).toBeGreaterThan(16); // he never runs through it
    const now = r.state.armies.find(a => a.id === foe.id)!;
    expect(m.ids()).toContain(foe.id);
    m.point(now.hex);
    expect(m.panel()!.title).toBe('Chase the Morivik scouting party');
    m.press(now.hex);
    expect(m.orders).toEqual([`${me.id} ${now.hex}`]);
  });
});

describe('capitals and towns (#297)', () => {
  const s = api.newGame({ seed: 3, faction: 'valley', heir: 'livara' }), places = lookPlaces(api, s), all = [...places.values()];
  const seat = all.find(p => p.hex === armyOf(s, 'valley').hex)!, foreign = all.filter(p => !p.mine), unseen = foreign.filter(p => p.inside === 'unseen'), rough = foreign.find(p => p.inside === 'rough')!;

  it('shows of a garrison what the engine says he sees, and nothing else', () => {
    expect(seat).toMatchObject({ mine: true, inside: 'full' });
    expect(seat.units.length).toBe(s.garrisons![seat.id]!.length);
    expect(rough.units).toEqual([]);
    for (const p of unseen) expect([p.size, p.units]).toEqual(['', []]);
    for (const p of foreign) { const x = inspectPlace(p, 'Yuba'); expect(x.roster).toBeUndefined(); expect(JSON.stringify(x)).not.toMatch(/\d/); }
    expect(inspectPlace(unseen[0]!, 'Yuba').facts![0]).toMatchObject({ text: 'Garrison not in sight', tip: expect.stringContaining('You cannot see from here who is inside') });
    expect(inspectPlace({ ...seat, inside: 'nobody', units: [] }, 'Yuba').facts![0]!.text).toBe('Nobody guards it');
    expect(inspectPlace({ ...rough, inside: 'nobody' }, 'Yuba').facts![0]!.tip).toContain('It is yours when an army of yours marches in');
  });

  it('is the same page whether somebody is inside a place he cannot see or not', () => {
    const bare = { ...s, garrisons: Object.fromEntries(Object.entries(s.garrisons!).filter(([id]) => places.get(id)?.inside !== 'unseen')) }, me = armyOf(s, 'valley');
    const show = (x: CampaignState) => {
      const m = open(x), out: unknown[] = [];
      for (const p of unseen.slice(0, 12)) { m.press(p.hex); out.push(page.panel, m.armies.rowsOf(p.hex), m.armies.sightOf(p.hex)); }
      m.armies.qa.select(me.id);
      for (const p of unseen.slice(0, 12)) out.push(m.point(p.hex), page.panel, page.flags);
      return JSON.stringify([out, page.said]);
    };
    expect(Object.keys(bare.garrisons).length).toBeLessThan(Object.keys(s.garrisons!).length);
    expect(show(bare)).toBe(show(s));
  });

  it('opens on a press in its hex and closes on another, and army and place are both a press away', () => {
    const m = open(s), own = armyOf(s, 'valley');
    expect(m.press(rough.hex)).toBe(true);
    expect(m.panel()).toMatchObject({ name: rough.name });
    expect(m.armies.pinned).toBe(rough.hex);
    m.press(rough.hex);
    expect(m.panel()).toBeNull();
    // The army stands in his seat: a press on the figure picks it, and the tabs lead to the place and back.
    m.press(own.hex);
    expect(m.panel()!.tabs!.map(t => [t.id, t.on])).toEqual([[`a:${own.id}`, true], [`p:${seat.id}`, false]]);
    m.armies.panel.onTab(`p:${seat.id}`);
    expect(m.panel()).toMatchObject({ name: seat.name, help: 'Click units to send them out.' });
    expect(m.panel()!.tabs!.map(t => t.on)).toEqual([false, true]);
    m.armies.panel.onTab(`a:${own.id}`);
    expect(m.panel()!.name).toBe('General Aurelio');
    m.armies.back();
    expect(m.armies.picked).toBe(false);
  });

  it('tells two of his armies in one hex apart, and hides the tabs when there is only one thing to pick', () => {
    const seen = look(api, s).filter(a => a.mine), two = tabs(seen, seat, { army: seen[1]!.id });
    expect(two.map(t => t.label)).toEqual([`General Aurelio, ${menOf(seen[0] as OwnArmy)}`, `Captain Valerio, ${menOf(seen[1] as OwnArmy)}`, `${seat.name}, ${seat.units.length} units`]);
    expect(two.map(t => t.on)).toEqual([false, true, false]);
    expect(tabs(seen.slice(0, 1), undefined, {})).toEqual([]);
  });

  it('gives an order for the cards he picked, and says first what calling out costs', () => {
    const m = open(s), own = armyOf(s, 'valley'), [, a, b] = own.units;
    m.press(own.hex); m.armies.panel.onUnit(a!.id); m.armies.panel.onUnit(b!.id);
    expect(m.facts()).toEqual([`2 units picked, ${a!.men + b!.men} men`]);
    expect(m.panel()!.acts!.map(x => x.label)).toEqual(['Split off', `Into ${seat.name}`, 'Pick all', 'Pick none']);
    m.armies.panel.onAct('split');
    expect(JSON.parse(m.orders.pop()!)).toEqual({ kind: 'split', army: own.id, units: [a!.id, b!.id] });
    m.armies.panel.onAct('all');
    // All of them cannot be split off, so that is not offered.
    expect(m.panel()!.acts!.map(x => x.id)).toEqual(['garrison', 'none']);
    expect(m.panel()!.acts![0]!.tip).toContain('The whole army goes into');
    m.armies.back();
    expect(m.panel()!.help).toContain('Click a hex to march there');
    m.armies.panel.onTab(`p:${seat.id}`); m.armies.panel.onUnit(seat.units[0]!.id);
    expect(m.panel()!.acts![0]!.tip).toMatch(/Rested men can march at once.*a captain leads them/);
    m.armies.panel.onAct('muster');
    expect(JSON.parse(m.orders.pop()!)).toEqual({ kind: 'muster', place: seat.id, units: [seat.units[0]!.id] });
  });

  it('goes on with what an order made, and counts the armies that have not moved', async () => {
    const m = open(s), own = armyOf(s, 'valley'), r = api.apply(s, { kind: 'split', army: own.id, units: [own.units[1]!.id] });
    if (!r.ok) throw new Error(r.reason);
    expect(page.next!.label).toBe('2 armies not moved');
    m.press(own.hex);
    m.set(r.state); await m.armies.play(r.events, r.state);
    expect(m.armies.qa.state().selected).toBe(r.events[0]!.army);
    expect(page.next!.label).toBe('3 armies not moved');
    const seen = new Set<number | null>();
    for (let i = 0; i < 3; i++) { m.armies.next(); seen.add(m.armies.qa.state().selected); }
    expect(seen.size).toBe(3);
  });
});

describe('ground that is held (#297)', () => {
  /** Tallas's army, cut to a share, in the road of Aquilar's: every way there goes over the ground it holds. */
  function block(share: number): { s: CampaignState; to: string; foe: CampaignArmy } {
    const s0 = fresh(), me = armyOf(s0, 'valley'), foe = armyOf(s0, 'basin');
    for (const p of api.places(s0).values()) {
      const way = api.plan(without(s0), me.id, p.hex)?.hexes ?? [];
      for (let i = 4; i < Math.min(way.length - 2, 16); i++) {
        const s = put(s0, foe.id, { hex: way[i]!, units: cut(foe, share) }), plan = api.plan(s, me.id, p.hex);
        if (plan?.blockedBy === foe.id && plan.stops.length === 1) return { s, to: p.hex, foe: armyOf(s, 'basin') };
      }
    }
    throw new Error('nobody can be blocked');
  }

  it('shows it for the picked army only, and says who bars the way', () => {
    const { s, to, foe } = block(0.6), m = open(s), me = armyOf(s, 'valley');
    expect(page.held).toEqual([]);
    m.press(me.hex);
    expect(new Set(page.held)).toEqual(new Set(api.holds(s, me.id).keys()));
    expect(m.armies.rowsOf(foe.hex)).toContainEqual(['Ground held', 'By General Theron', 'A march ends here, and only an attack leads on past it.']);
    m.point(to);
    expect(m.panel()).toMatchObject({ title: 'General Theron bars the way', help: 'Click to march up to it.' });
    m.armies.back();
    expect(page.held).toEqual([]);
  });

  it('has the attack one press away once he stands before it, with too little march left it says so', () => {
    const { s, to, foe } = block(0.6), me = armyOf(s, 'valley'), r = api.apply(s, { kind: 'march', army: me.id, to });
    if (!r.ok) throw new Error(r.reason);
    const m = open(r.state), at = armyOf(r.state, 'valley').hex;
    m.press(at);
    expect(m.panel()!.facts).toEqual([{ text: 'General Theron bars the way on', tip: 'It holds this ground. Attack it, or march another way.' }]);
    expect(m.panel()!.acts![0]).toMatchObject({ label: 'Attack General Theron', main: true });
    m.armies.panel.onAct(m.panel()!.acts![0]!.id);
    expect(m.orders).toEqual([`${me.id} ${foe.hex}`]);
    const worn = open(put(r.state, me.id, { left: 0 }));
    worn.press(at);
    expect(worn.panel()!.lines[0]).toMatch(/too little movement left/i);
    expect((worn.panel()!.acts ?? []).filter(x => x.id.startsWith('go:'))).toEqual([]);
  });

  it('still says "chase" when the small army would run into a capital', () => {
    const s0 = fresh(), me = armyOf(s0, 'valley'), foe = armyOf(s0, 'basin'), home = [...api.places(s0).values()].filter(p => p.kind === 'capital' && p.faction === 'basin').map(p => p.hex);
    let into = 0;
    for (const c of home.slice(0, 6)) {
      const near = neighbours(c).flatMap(neighbours).find(h => apart(h, c) === 2 && land.includes(h) && api.plan(without(s0), me.id, h)), beside = near && neighbours(near).find(h => land.includes(h) && apart(h, c) === 3 && api.plan(without(s0), me.id, h));
      if (!near || !beside) continue;
      const s = put(put(s0, foe.id, { hex: near, units: cut(foe, 0.1) }), me.id, { hex: beside }), r = api.apply(s, { kind: 'march', army: me.id, to: near });
      if (!r.ok || !r.events.some(e => e.kind === 'sheltered')) continue;
      const seen = look(api, s);
      expect(aimAt(api, s, seen.find(a => a.mine) as OwnArmy, seen.find(a => !a.mine)!).kind).toBe('flees');
      // On the map it runs there and is gone, though the state after the order does not know it any more.
      const shots = JSON.stringify(film(r.events, seen, r.state, look(api, r.state), s));
      expect(shots).toContain('"flees":true');
      expect(shots).toContain(`{"do":"hide","army":${foe.id}}`);
      into++;
    }
    expect(into).toBeGreaterThan(0);
  });

  it('lets an army of his own run into a capital, and opens the place it is in now', async () => {
    const s0 = fresh(), me = armyOf(s0, 'valley'), cap = [...api.places(s0).values()].find(p => p.faction === 'valley' && p.hex !== me.hex)!, path = [me.hex, ...neighbours(me.hex).slice(0, 1)];
    const s = put(s0, me.id, { hex: path[0]! }), after: CampaignState = { ...s, armies: s.armies.filter(a => a.id !== me.id), garrisons: { [cap.id]: me.units } }, m = open(s);
    m.press(path[0]!);
    m.set(after);
    let over = false;
    void m.armies.play([{ kind: 'sheltered', army: me.id, hex: path[1]!, path, place: cap.id, text: 'It runs.' }], after).then(() => { over = true; });
    for (let i = 0; i < 2000 && !over; i++) { m.armies.update(0.05); await new Promise(f => setImmediate(f)); }
    expect(over).toBe(true);
    expect(m.ids()).toEqual([]);
    expect(m.armies.qa.state()).toMatchObject({ selected: null, place: cap.id });
  });
});

describe('the news on the map', () => {
  const ev = (kind: CampaignEvent['kind'], army: number, path: string[], hex = path[path.length - 1]!): CampaignEvent => ({ kind, army, hex, text: '', ...(path.length > 1 && { path }) });
  const s = fresh(), me = armyOf(s, 'valley'), foe = armyOf(s, 'basin'), before = look(api, s).filter(a => a.mine);
  const far = put(s, foe.id, { hex: '99,99' });
  const words = (events: CampaignEvent[], after = far) => say(film(events, before, after, look(api, after)));
  const say = (shots: readonly Shot[]): string[] => shots.filter(x => x.do !== 'tell').map(x => (x.do === 'stand' ? `stand ${x.army.id} ${x.army.hex} ${x.army.detail}` : x.do === 'walk' ? `walk ${x.walks.map(w => `${w.army}:${w.path.join('>')}${w.flees ? '!' : ''}${(w.cues ?? []).map(c => ` [${c.at}: ${say(c.shots).join(', ')}]`).join('')}`).join(' ')}` : x.do === 'sail' || x.do === 'storm' || x.do === 'sink' || x.do === 'fight' || x.do === 'seize' ? x.do : `hide ${x.army}`));

  it('shows each stretch of a march by itself, and nothing in between', () => {
    expect(words([ev('spotted', foe.id, ['1,1']), ev('marched', foe.id, ['1,1', '1,2']), ev('marched', foe.id, ['5,1', '5,2'])]))
      .toEqual([`stand ${foe.id} 1,1 rough`, `walk ${foe.id}:1,1>1,2`, `hide ${foe.id}`, `stand ${foe.id} 5,1 rough`, `walk ${foe.id}:5,1>5,2`, `hide ${foe.id}`]);
  });
  it('lets armies of others who march while the turn ends walk together', () => {
    const third = armyOf(s, 'cascadia'), both = put(far, third.id, { hex: '98,98' });
    expect(words([ev('spotted', foe.id, ['1,1']), ev('marched', foe.id, ['1,1', '1,2']), ev('spotted', third.id, ['5,1']), ev('marched', third.id, ['5,1', '5,2'])], both))
      .toEqual([`stand ${foe.id} 1,1 rough`, `stand ${third.id} 5,1 rough`, `walk ${foe.id}:1,1>1,2 ${third.id}:5,1>5,2`, `hide ${foe.id}`, `hide ${third.id}`]);
  });
  it('takes an army off that was seen in one hex and is gone', () => {
    expect(words([ev('spotted', foe.id, ['1,1']), ev('marched', foe.id, ['1,1'])])).toEqual([`stand ${foe.id} 1,1 rough`, `hide ${foe.id}`]);
  });
  it('lets an army slip away while its attacker comes on, and leaves him where he halts', () => {
    expect(words([ev('spotted', foe.id, ['1,1']), ev('slipped', foe.id, ['1,1', '1,2']), ev('marched', me.id, [me.hex, '1,1']), ev('marched', me.id, ['1,1'])]))
      .toEqual([`stand ${foe.id} 1,1 rough`, `walk ${me.id}:${me.hex}>1,1 [0: walk ${foe.id}:1,1>1,2!, hide ${foe.id}]`]);
  });
  it('joins the pieces of a march, with what came into sight on the way at its place', () => {
    const near = put(s, foe.id, { hex: '3,3' });
    const got = words([ev('marched', me.id, [me.hex, '1,1', '1,2']), ev('spotted', foe.id, ['3,3']), ev('marched', me.id, ['1,2', '1,3', '1,4', '1,5', '1,6', '1,7', '1,8']), ev('spotted', 77, ['9,9'])], near);
    expect(got).toEqual([`walk ${me.id}:${me.hex}>1,1>1,2>1,3>1,4>1,5>1,6>1,7>1,8 [2: stand ${foe.id} 3,3 rough]`]);
  });
  it('skips an event without words, and says where he arrives only when he is there', () => {
    const said = { ...ev('marched', me.id, ['1,2', '1,3']), text: 'He arrives.' }, shots = film([ev('marched', me.id, [me.hex, '1,2']), said], before, far, look(api, far));
    expect(shots.map(x => x.do)).toEqual(['walk', 'tell']);
    expect(shots[1]).toEqual({ do: 'tell', event: said });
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
        if (x.do === 'walk') for (const w of x.walks) { walks++; expect(w.cues).toBeUndefined(); expect(shown.get(w.army)).toBe(w.path[0]); shown.set(w.army, w.path[w.path.length - 1]!); }
      }
      // Whoever marched and is still on the map is where he sees it now.
      for (const [id, hex] of shown) { const a = r.state.armies.find(y => y.id === id); if (a?.faction !== 'valley' && r.events.some(e => e.army === id)) expect(seen.find(y => y.id === id)?.hex).toBe(hex); }
      now = r.state;
      if (now.battle) { const { battle: _, ...rest } = now; now = rest; }
    }
    expect(walks).toBeGreaterThan(20); expect(hides).toBeGreaterThan(3);
  });

  it('keeps every march of his whole, whoever turns up on the way, over 160 orders', () => {
    let n = 11, cues = 0, runs = 0;
    const roll = (k: number) => (n = (n * 48271) % 2147483647) % k;
    for (let k = 0; k < 160; k++) {
      const s0 = fresh(), own = armyOf(s0, 'valley'), reach = [...api.reach(s0, own.id).keys()].filter(h => apart(h, own.hex) > 8), near = land.filter(h => { const d = apart(h, own.hex); return d > 4 && d < 26; });
      let now = s0;
      for (const f of ['basin', 'southland', 'cascadia'] as const) now = put(now, armyOf(now, f).id, { hex: near[roll(near.length)]!, units: cut(armyOf(now, f), k % 2 ? 0.2 : 1) });
      const foe = now.armies.filter(a => a.faction !== 'valley' && api.sight(now).has(a.id)), to = k % 4 === 1 && foe.length ? foe[roll(foe.length)]!.hex : reach[roll(reach.length)]!, r = api.apply(now, { kind: 'march', army: own.id, to });
      if (!r.ok) continue;
      const shots = film(r.events, look(api, now), r.state, look(api, r.state)), walked: string[] = [], told: CampaignEvent[] = [];
      const go = (list: readonly Shot[], nested: boolean): void => {
        for (const x of list) {
          if (x.do === 'tell') told.push(x.event);
          if (x.do === 'stand') expect(x.army.id).not.toBe(own.id);
          if (x.do === 'walk') for (const w of x.walks) {
            if (w.army === own.id) { expect(nested).toBe(false); walked.push(...w.path.slice(walked.length ? 1 : 0)); } else if (w.flees) runs++;
            let last = 0;
            for (const c of w.cues ?? []) { cues++; expect(c.at).toBeGreaterThanOrEqual(last); expect(c.at).toBeLessThan(w.path.length); last = c.at; go(c.shots, true); }
          }
        }
      };
      go(shots, false);
      const path = r.events.filter(e => e.army === own.id && e.path && e.path.length > 1).flatMap((e, i) => e.path!.slice(i ? 1 : 0));
      expect(walked).toEqual(path);
      expect(shots.filter(x => x.do === 'walk')).toHaveLength(path.length ? 1 : 0); // one walk, without a halt
      expect(new Set(told)).toEqual(new Set(r.events.filter(e => e.text)));
    }
    expect(cues).toBeGreaterThan(12); expect(runs).toBeGreaterThan(3);
  });

  it('walks what he saw on the map itself, and keeps the camera off it', async () => {
    // Tallas walks from his sight out of it.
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

describe('more than one army at a time (Eric, Dec 24: "Press and hold is one way")', () => {
  const all = api.newGame({ seed: 3, faction: 'valley', heir: 'livara' }), [one, two] = all.armies.filter(a => a.faction === 'valley') as [CampaignArmy, CampaignArmy];
  const s: CampaignState = { ...all, armies: [one, two] };

  it('press and hold adds an army to the one that is picked, and one button sends it there', () => {
    const m = open(s);
    m.press(one.hex);
    expect(m.armies.hold(...m.at(two.hex), false)).toBe(true);
    expect(m.panel()!.title).toBe(`Gather at ${shortName(one)}`);
    expect(m.facts()[0]).toMatch(/^Captain Valerio: (this turn|\d turns)$/);
    m.armies.qa.act('gather');
    expect(m.orders).toEqual([JSON.stringify({ kind: 'gather', into: one.id, armies: [two.id] })]);
  });
  it('a button does the same without a hidden gesture, a second press takes one out, and Escape lets go', () => {
    const m = open(s);
    m.press(one.hex);
    m.armies.qa.act('gathering');
    expect(m.panel()!.title).toBe('No army picked yet');
    m.press(two.hex);
    expect(m.panel()!.acts!.map(a => a.label)).toEqual(['March and join', 'Cancel']);
    m.press(two.hex);
    expect(m.panel()!.acts!.map(a => a.label)).toEqual(['Cancel']);
    m.armies.back();
    expect(m.panel()!.name).toBe(shortName(one));
    expect(m.orders).toEqual([]);
  });
  it('offers no march when the armies would be more than 20 units together, and says so', () => {
    const big = { ...two, units: [...two.units, ...Array.from({ length: 21 - one.units.length - two.units.length }, (_, i) => ({ ...two.units[1]!, id: 90_000 + i }))] };
    const m = open({ ...s, armies: [one, big], nextId: 91_000 });
    m.press(one.hex);
    m.armies.hold(...m.at(two.hex), false);
    expect(m.panel()!.acts!.map(a => a.label)).toEqual(['Cancel']);
    expect(m.panel()!.lines).toEqual(['An army has at most 20 units, and this would be 21.']);
  });
  it('held with nothing picked it is simply picked, and there is nothing to hold on open ground', () => {
    const m = open(s);
    expect(m.armies.hold(...m.at(one.hex), true)).toBe(true);
    expect(m.panel()!.name).toBe(shortName(one));
    expect(m.armies.hold(5000, 5000, true)).toBe(false);
  });
});
