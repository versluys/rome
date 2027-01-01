// What may stand on the screen (#300). Eric, Dec 23: "all the explanatory text needs to be in tooltips and not on
// the UI". This goes over the map's panels, cards and menus in their main states and over the battle's page, and
// holds every text on them against the list of what stays: names, numbers, states, buttons, warnings, and the
// engine's own reason when an order is refused. Any other sentence fails, so whoever adds one has to put it in a
// tooltip (`tip`, `help`), or say here why it belongs on the screen.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../campaign';
import { FACTION_NAMES, type CampaignState, type WithdrawOffer } from '../shared/campaign';
import type { HexGridFile, HexTerrainFile, MovementFile, ResourcesFile } from '../shared/hexmap';
import { neighbours } from '../shared/march';
import { armyOf, mainOnly, put, realWorld, withPrey } from '../../tests/campaign/world';
import { CampaignArmies } from './campaign/armies';
import { leaveTip, meeting, setupOf } from './campaign/fight';
import { CampaignHud } from './campaign/hud';
import { look } from './campaign/seen';
import type { ArmiesInput } from './map/army';
import { actsHtml, panelTips, restTips, wordsHtml, type PanelState } from './map/army/panel';
import { holdingRows } from './map/holdings';
import { surveys, surveyRows } from './map/surveys';
import { MAP_BUTTONS, placeCard } from './map/ui';

const page = vi.hoisted(() => ({ panel: null as unknown }));
vi.mock('./map/army/panel', async real => ({ ...await real<object>(), ArmyPanel: class { boxes = []; addTag(): void {} dropTag(): void {} nameTag(): void {} show(s: unknown): void { page.panel = s; } setFlags(): void {} topAt(): null { return null; } tagAt(): undefined { return undefined; } setTurn(): void {} setButton(): void {} setNext(): void {} update(): void {} rest(): void {} } }));
vi.mock('./map/layers/march', () => ({ MarchLayer: class { setReach(): void {} setWay(): void {} setZoom(): void {} } }));
vi.mock('./map/layers/held', () => ({ HeldLayer: class { show(): void {} setZoom(): void {} } }));
vi.mock('./map/layers/fog', () => ({ FogLayer: class { show(): void {} update(): boolean { return false; } setVisible(): void {} } }));

const world = realWorld(), engine = createCampaign(world);
/** Every reason the engine gives for refusing an order. They stay, at the moment they are given. */
const reasons = new Set<string>();
const heard = <T>(r: T): T => { if (typeof r === 'string') reasons.add(r); return r; };
const api = { ...engine, canAttack: (...a: Parameters<typeof engine.canAttack>) => heard(engine.canAttack(...a)), camps: (...a: Parameters<NonNullable<typeof engine.camps>>) => { const r = engine.camps!(...a); for (const o of r ?? []) { reasons.add(o.does); if (o.ok !== true) reasons.add(o.ok); } return r; }, canTake: (...a: Parameters<typeof engine.canTake>) => heard(engine.canTake(...a)), apply: (...a: Parameters<typeof engine.apply>) => { const r = engine.apply(...a); if (!r.ok) heard(r.reason); return r; } };

// ---- the list ----

const any = (names: Iterable<string>): string => `(?:${[...new Set(names)].map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|')})`;
const REGIONS = world.regions.regions.map(r => r.name), TOWNS = world.settlements.towns.map(t => t.name), FACTION = any(Object.values(FACTION_NAMES));
const WORDS: Readonly<Record<string, string>> = {
  n: '\\d[\\d,]*(?:\\.\\d)?', place: any([...REGIONS, ...TOWNS]), region: any(REGIONS), faction: FACTION, army: `(?:(?:${FACTION} )?army of (?:General|Captain) [A-Z][a-z]+)`, leader: '(?:General|Captain) [A-Z][a-z]+',
  load: '\\d+ (?:copper|tin|iron|bronze|arms|armor)(?:, \\d+ (?:copper|tin|iron|bronze|arms|armor))*(?: and \\d+ (?:copper|tin|iron|bronze|arms|armor))?', road: '(?:road (?:through|from|to) [A-Z][A-Za-z ]+|[A-Z][a-z]+ road)',
  // The wall of stone (#373) is a fact beside it. What it does is in the tooltip.
  // How big a place is, and of his own what goes up there or that it could grow (#352): a number and a state, no rule. What growing costs is in the tooltip.
  size: 'Size \\d(?:, (?:can grow to \\d|grows to \\d in \\d+ turns?|(?:larger )?[a-z]+ in \\d+ turns?))?(?:\\. Stone wall)?',
  engine: '(?:ram|sappers’ roof)',
  season: '(?:spring|summer|autumn|winter)', some: '(?:a handful|a few dozen|one or two hundred|a few hundred|several hundred|about a thousand|well over a thousand|thousands)', men: '(?:a handful of men|a few dozen men|one or two hundred men|a few hundred men|several hundred men|about a thousand men|well over a thousand men|thousands of men|{n} men)', unit: '[A-Z][\\w\' ]+?(?: [IVX]+)?',
};
/** `{n}` a number, `{men}` a number or a size in words, and so on. */
const like = (t: string): RegExp => { let r = t.replace(/[.?()]/g, '\\$&'); for (let i = 0; i < 2; i++) r = r.replace(/\{(\w+)\}/g, (_, k: string) => WORDS[k]!); return new RegExp(`^${r}$`, 'i'); };

const PANEL = [
  // Whom or what he looks at.
  '{leader}', '{place}', 'Attack {leader}', 'Chase {leader}', 'March on {leader}', 'Attack {place}', 'Take {place}', 'March on {place}', 'Cannot attack {leader}', 'Cannot attack {place}',
  'To {place}', 'To the {place} region', 'To open country', 'No way there', 'Waiting to go on to {place}', 'Waiting to go on to {place} region', '{leader} bars the way', 'The garrison of {place} bars the way',
  // Beside the name.
  'Holding', 'Holds {place}',
  '{n} of {n} movement', '{men} in {n} units?', '{men} in {n} units?, Captain [A-Z][a-z]+', 'under {faction}', 'Capital, held by {faction}', 'Capital, held by {faction}. {size}', 'Capital. {size}', 'Capital. {men} in {n} units?. {size}', 'Town in the {region} region. {size}', 'Town in the {region} region. {men} in {n} units?. {size}', 'Capital, held by {faction}. {men} in {n} units?', 'Capital, held by {faction}. {men} in {n} units?. {size}', 'Town in the {region} region, held by {faction}', 'Town in the {region} region, held by {faction}. {size}', 'Town in the {region} region, held by {faction}. {men} in {n} units?', 'Town in the {region} region, held by {faction}. {men} in {n} units?. {size}',
  // States.
  '{n} men against {n}', '{n} men against {men}', '{n} men against {some} and {men}', 'Will fight', 'Will flee', 'Likely to flee', 'May fight or flee', 'May be gone', '{men}', '{men} inside', 'Nobody inside', 'Nobody guards it', 'Garrison not in sight',
  'Arrives this turn', 'Arrives this turn, {n} movement', '{n} turns, arrives in {season}', 'Sets out next turn', 'Stops beside it', 'Ground held by {leader}', '{leader} bars the way on', '{n} units? picked', '{n} units? picked, {n} men',
  // What he is about to lose, and why something cannot be done.
  'Snow closes {unit} next turn. An army caught there loses men.', 'Too little movement left for {leader}.', 'Too little movement left for {place}.',
  // The tin road (#257): a caravan, and the state of the roads it can take. Why one is cut is the engine's own reason.
  'Caravan of {faction}', 'Caravan of {faction} here', 'Caravan of {faction} here, {load}', 'Caravan', 'Caravan, {load}', '{load}', 'Load not in sight', 'From {faction} to {place}', 'From {faction} to {faction}', 'To {place}', '{n} turns? left', 'Waits for the snow', 'Now at {place}', 'Now in the {region} region',
  'The {road}: in use', 'The {road}: open, not in use', 'The {road} is cut. {faction} holds {place}.', 'The {road} is cut. The army of {leader} stands on it.',
  // Buttons.
  'Open {place}', 'Split off', 'Into {place}', 'Pick all', 'Pick none', 'Send out', 'Join with {leader}', 'Join with {leader}, {n} movement', 'Gather armies', 'No army picked yet', 'Gather at {leader}', '{leader}: here', '{leader}: no way', '{leader}: this turn', '{leader}: {n} turns', 'March and join', 'Cancel', 'Joins {leader}', 'Hold', 'Stop holding', 'Send', 'March', 'March up', 'Attack', 'Chase', 'Take it',
  // A walled city (#373): that the gate is shut, the ways in with what they take, the camp, and who lies before a city of his. What each way does
  // stands under its name, as on a building he can order: the three are one choice, and he picks by it. Those words are the engine's (`CampOffer.does`).
  'Break into {place}', 'Break in', 'The gate is shut', 'Build a ram', 'Dig under the wall', 'Storm it with axes', 'Your foot cuts at the gate under fire.', '{n} turns?', '{n} turns? to go', 'Now', 'In {n} turns?', 'Ready', 'March up to it',
  'Builds a {engine}', 'Builds a {engine}, {n} turns?', 'The {engine} is ready', 'Attack with the ram', 'Attack with sappers', 'Attack and dig', 'Leaves the {engine} behind', 'Camps before {place}', '{leader} camps before the gate', '{faction}: a {engine}, ready', '{faction}: a {engine}, {n} turns?',
  // A unit's card.
  '{unit}', '/{n}', '{n}', 'Hurt', 'Mauled',
].map(t => like(t.replace(/s\?/g, 'S_')).source.replace(/S_/g, 's?')).map(r => new RegExp(r, 'i'));

const decode = (t: string): string => t.replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)));
/** Every text a player can read in a piece of page. Attributes, and so the tooltips, are not on the screen. */
const texts = (html: string): string[] => html.replace(/<!--[^]*?-->/g, '').replace(/<(style|script)[^]*?<\/\1>/g, '').split(/<[^>]*>/).map(t => decode(t).replace(/\s+/g, ' ').trim().replace(/^, /, '')).filter(t => /[a-z0-9]/i.test(t));
const stays = (t: string, list: readonly RegExp[]): boolean => reasons.has(t) || list.some(r => r.test(t));
const wrong = (html: string, list: readonly RegExp[]): string[] => texts(html).flatMap(t => (stays(t, list) ? [] : t.split(/, (?=\d)/))).filter(t => !stays(t.replace(/,$/, ''), list));

// ---- the map's panel ----

/** The campaign's armies on a flat map, with a page that only keeps the last panel. */
function open(s: CampaignState, touch: boolean) {
  vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('document', { hidden: false });
  const camera = { apply: () => undefined, dist: 200, tx: 0, tz: 0, cam: { fov: 0.8 }, toScreen: (x: number, y: number, z: number) => ({ x: x * 4, y: -z * 4 - y * 4 }), project: () => false, groundAt: () => ({ x: 0, z: 0 }), panBy: () => undefined };
  const armies = new CampaignArmies({
    ctx: { groundY: () => 0, toWorld: () => [0, 0], isSea: () => false }, camera, root: { clientWidth: 1440, clientHeight: 900 }, touch, small: touch,
    grid: world.grid, network: { regions: world.regions, roads: world.roads, riverHexes: world.rivers }, terrain: world.terrain, movement: world.movement,
    isLand: () => true, lakeAt: () => undefined, beside: (x: number, z: number) => [x, z], mark: () => undefined, onSeason: () => undefined, gone: new AbortController().signal,
  } as unknown as ArmiesInput, api, { state: () => s, march: () => undefined, halt: () => undefined, city: () => undefined, endTurn: () => undefined, tell: () => undefined, order: () => undefined });
  return armies;
}

describe('the panel of the map', () => {
  const seen = new Set<string>(), tips = new Set<string>();
  const check = (what: string): void => {
    const p = page.panel as PanelState | null;
    if (!p) return;
    const html = [wordsHtml(p), actsHtml(p), p.roster ?? '', ...(p.march ? [`<i>${p.march}</i>`] : [])].join('');
    expect(wrong(html, PANEL), what).toEqual([]);
    for (const t of texts(html)) seen.add(t);
    for (const t of [panelTips(p, true), restTips(p)].join('\n').split('\n')) tips.add(t);
  };
  const s0 = withPrey(engine.newGame({ seed: 3, faction: 'valley', heir: 'livara' })), land = world.regions.regions.flatMap(r => r.hexes), places = [...engine.places(s0).values()];
  // Every kind of place at least twice, and a few hexes all over the map: each look asks the engine for a way.
  const kinds = new Map<string, number>(), some = places.filter(p => { const k = [p.kind, p.faction === 'valley', p.garrison?.detail ?? 'unseen', p.garrison?.size === 'nobody'].join(); kinds.set(k, (kinds.get(k) ?? 0) + 1); return kinds.get(k)! <= 2; });

  it.each([['mouse', false], ['finger', true]] as const)('says nothing that explains, with a %s', (_, touch) => {
    for (const winter of [false, true]) {
      const s: CampaignState = winter ? { ...s0, turn: 4 } : { ...s0, turn: 3 };
      const m = open(s, touch), mine = look(engine, s).filter(a => a.mine), other = look(engine, s).filter(a => !a.mine);
      for (const a of mine) {
        m.qa.select(a.id); check(a.name);
        for (const p of some) { m.qa.look(p.hex); check(`${a.name} to ${p.name}`); }
        for (const x of other) { m.qa.look(x.hex); check(`${a.name} at ${x.name}`); }
        for (let i = 0; i < land.length; i += 397) { m.qa.look(land[i]!); check(`${a.name} to ${land[i]}`); }
        m.qa.select(null); m.qa.select(a.id);
        if (a.detail === 'full') for (const u of a.units) { m.qa.unit(u.id); check(`${u.name} picked`); }
      }
      for (const a of other) { m.qa.select(a.id); check(a.name); }
      for (const p of places) { m.qa.place(p.id); check(p.name); if (p.garrison?.units) for (const u of p.garrison.units) { m.panel.onUnit(u.id); check(`${u.name} in ${p.name}`); } }
    }
  });

  it('says nothing that explains when the enemy stands in the way, is far bigger or far smaller, or a march is under way', () => {
    const base = mainOnly(s0), me = armyOf(base, 'valley'), foe = armyOf(base, 'basin'), near = land.filter(h => neighbours(me.hex).includes(h) && engine.plan(base, me.id, h));
    for (const [touch, share] of [[false, 1], [true, 0.6], [false, 0.1]] as const) for (const hex of [near[0]!, neighbours(near[0]!).find(h => land.includes(h) && !near.includes(h) && h !== me.hex)!]) for (const left of [me.left, 0]) for (const small of [1, 0.1]) {
      const cut = (u: typeof me.units, k: number) => u.map(x => ({ ...x, men: Math.max(1, Math.floor(x.men * k)) }));
      const s = put(put(base, foe.id, { hex, units: cut(foe.units, share) }), me.id, { left, units: cut(me.units, small) }), m = open(s, touch);
      m.qa.select(me.id); check('beside him');
      for (const h of [hex, ...neighbours(hex), ...land.filter((_, i) => i % 900 === 0)]) { m.qa.look(h); check(`past him to ${h}`); }
      m.qa.select(foe.id); check('the enemy');
      // Told to hold, and an enemy who stands in his own city (#301).
      const hold = open(put(s, me.id, { stand: true }), touch);
      hold.qa.select(me.id); check('holding'); hold.qa.look(hex); check('holding, and past him');
      const goal = open(put(s, me.id, { goal: places.find(p => p.kind === 'capital' && p.faction === 'valley' && p.hex !== me.hex)!.hex }), touch);
      goal.qa.select(me.id); check('on his way');
    }
  });

  it('says nothing that explains of caravans, and of roads that are open or cut', () => {
    let goods = 0, cut = 0;
    for (const player of ['basin', 'southland', 'valley'] as const) for (const vegas of ['southland', 'valley'] as const) {
      const n = mainOnly(engine.newGame({ seed: 3, faction: player, ...(player === 'valley' && { heir: 'livara' as const }) })), way = engine.trade!.roads({ ...n, player: 'basin' }).find(r => r.between.includes('southland'))!.hexes;
      const c = { from: 'southland' as const, to: 'basin' as const, start: 'capital:mojave', goal: 'capital:groom', paid: 40 }, k = way.length >> 1;
      const s: CampaignState = { ...put(n, armyOf(n, player).id, { hex: way[k]! }), nextId: 9000, regions: { ...n.regions, vegas }, economy: { ...n.economy!, caravans: [{ ...c, id: 8000, load: { tin: 4 }, hex: way[k]!, way: way.slice(k + 1) }, { ...c, id: 8001, load: { copper: 6, tin: 2 }, hex: way[k + 1]!, way: way.slice(k + 2) }] } };
      const m = open(s, false);
      for (const id of engine.trade!.caravans(s).keys()) { m.qa.caravan(id); check(`caravan ${id}`); goods++; cut += (page.panel as PanelState).lines.length; }
      m.qa.caravan(null); m.qa.select(armyOf(s, player).id); check('beside it'); m.qa.look(way[k + 1]!); check('at it');
      for (const p of places) { m.qa.place(p.id); check(p.name); }
    }
    expect(goods).toBeGreaterThan(4); expect(cut).toBeGreaterThan(0);
  });

  it('says nothing that explains when an army holds the ground on the way', () => {
    const base = mainOnly(s0), me = armyOf(base, 'valley'), foe = armyOf(base, 'basin'), alone = { ...base, armies: base.armies.filter(a => a.id !== foe.id) }, units = foe.units.map(u => ({ ...u, men: Math.floor(u.men * 0.6) }));
    for (const p of places) {
      const way = engine.plan(alone, me.id, p.hex)?.hexes ?? [];
      for (let i = 4; i < Math.min(way.length - 2, 12); i++) {
        const s = put(base, foe.id, { hex: way[i]!, units });
        if (engine.plan(s, me.id, p.hex)?.blockedBy !== foe.id) continue;
        for (const touch of [false, true]) { const m = open(s, touch); m.qa.select(me.id); for (const h of [p.hex, ...engine.holds(s, me.id).keys()]) { m.qa.look(h); check(`past him to ${h}`); } }
        return;
      }
    }
    throw new Error('nobody can be blocked');
  });

  it('says nothing that explains when an army stands in its own city', () => {
    const base = mainOnly(s0), me = armyOf(base, 'valley'), foe = armyOf(base, 'basin'), seat = places.find(p => p.kind === 'capital' && p.faction === 'basin')!, beside = neighbours(seat.hex).find(h => land.includes(h) && engine.reach(put(base, me.id, { hex: h }), me.id).size)!;
    for (const touch of [false, true]) for (const share of [1, 0.05]) for (const garrison of [false, true]) {
      const units = foe.units.map(u => ({ ...u, men: Math.max(1, Math.floor(u.men * share)) }));
      const s = { ...put(put(base, foe.id, { hex: seat.hex, units: units.slice(garrison ? 2 : 0) }), me.id, { hex: beside }), garrisons: garrison ? { [seat.id]: units.slice(0, 2) } : {} }, m = open(s, touch);
      m.qa.select(me.id); check('beside the city'); m.qa.look(seat.hex); check('at the city');
      expect((page.panel as PanelState).title).toBe(`Attack ${seat.name}`);
      expect(JSON.stringify(page.panel)).not.toMatch(/flee|slip/i);
    }
  });

  it('says nothing that explains of breaking into a walled city, of a camp, and of one before a city of his', () => {
    const { relations: _, ...war } = s0, me = armyOf(war, 'valley'), seat = places.find(p => p.walled && p.faction === 'basin')!, base: CampaignState = { ...war, armies: [me] };
    const spot = neighbours(seat.hex).find(h => engine.plan(put(base, me.id, { hex: h }), me.id, seat.hex)?.hexes.length === 2)!, far = neighbours(spot).find(h => h !== seat.hex && !neighbours(seat.hex).includes(h) && land.includes(h))!;
    for (const touch of [false, true]) for (const [hex, camp] of [[far], [spot], ...(['ram', 'roof'] as const).flatMap(builds => [1, 0].map(left => [spot, { place: seat.id, builds, ready: base.turn + left }] as const))] as const) {
      const s = put(base, me.id, { hex, ...(camp && { camp }) }), m = open(s, touch), what = `${camp ? `${camp.builds} ${camp.ready - s.turn}` : 'no camp'} at ${hex}`;
      m.qa.select(me.id); check(`${what}, picked`); m.qa.look(far === hex ? spot : far); check(`${what}, away`); m.qa.look(seat.hex); check(`${what}, at the city`); m.tap(-999, -999, { id: seat.hex } as never, true); check(`${what}, how`);
      if (!camp) continue;
      const his = open({ ...s, player: 'basin' }, touch);
      his.qa.place(seat.id); check(`${what}, from inside`); his.qa.select(me.id); check(`${what}, seen from inside`);
    }
    for (const t of ['The gate is shut', 'Build a ram', 'Dig under the wall', 'Storm it with axes', 'The ram is ready', 'Leaves the ram behind', 'March up to it']) expect([...seen], t).toContain(t);
    expect([...seen].some(t => / camps before the gate$|: a ram, /.test(t))).toBe(true);
  });

  it('has been through all the main states', () => {
    for (const t of ['Hold', 'Stop holding', 'Holding', 'Will fight', 'Will flee', 'Likely to flee', 'May fight or flee', 'Nobody inside', 'Garrison not in sight', 'Sets out next turn', 'Stops beside it', 'Ground held by General Theron', 'No way there', 'Split off', 'Send out', 'Hurt', 'Mauled']) expect([...seen], t).toContain(t);
    expect([...seen].some(t => reasons.has(t))).toBe(true);
  });

  it('has every explanation that used to stand there in a tooltip', () => {
    const all = [...tips].join('\n');
    for (const t of ['Click a hex to march there', 'The pale area is as far as he gets this turn', 'Click units to split them off', 'or put them into', 'units to send them out', 'End the turn to rest him', 'A garrison always fights', 'and its region are yours',
      'As far as you can tell', 'slip away rather than fight', 'expect no battle', 'It may give battle', 'You cannot see from here who is inside', 'Bring an army closer', 'Slowed by ', 'Road for ', 'Attack it from there, or choose another way', 'only an attack leads on past it',
      'or march another way', 'He goes on by himself when you end the turn', 'Rested men can march at once', 'You can send them out again', 'fight together behind the gate', 'does not run from an army far bigger', 'No army runs from a city of its own', 'Click to march', 'Tap the same hex again', 'Leads the army']) expect(all, t).toContain(t);
  });

  it('would catch the sentences that stood there before', () => {
    for (const t of ['Click a hex to march there. He gets as far as the pale area this turn.', 'Click units to split them off or put them into Antelope.', 'A garrison always fights.', 'Expect it to slip away rather than fight.', 'Beat the garrison and Antelope and its region are yours.', 'Slowed by hills 8.0, dry country 2.4', 'Near enough to count.', 'Nobody is inside. It is yours when an army of yours marches in.'])
      expect(wrong(`<p>${t}</p>`, PANEL), t).not.toEqual([]);
  });
});

// ---- the hex card, the menus and the battle card ----

const read = <T>(f: string) => JSON.parse(readFileSync(`data/hex/${f}-10mi.json`, 'utf8')) as T;
/** Sentences have an end and go on. Lines like "Bingham, major. Held by Saltair" are two facts. */
const sentence = (t: string): boolean => /[.!?]$/.test(t) || /\b(you|your|may|can|will|when|must)\b/i.test(t);

it('the card of a hex has names and numbers, and what they mean behind them', () => {
  const movement = read<MovementFile>('movement'), resources = read<ResourcesFile>('resources'), grid = read<HexGridFile>('grid'), terrain = new Map(read<HexTerrainFile>('terrain').hexes.map(t => [t.id, t]));
  const rows = holdingRows({ resources, movement, settlements: world.settlements, regions: world.regions }), more = surveyRows({ resources, movement }), of = new Map(world.regions.regions.flatMap(r => r.hexes.map(h => [h, r] as const)));
  const labels = new Set<string>(), s = engine.newGame({ seed: 3, faction: 'valley', heir: 'livara' }), m = open(s, false);
  m.qa.select(armyOf(s, 'valley').id);
  let tipped = 0;
  grid.hexes.forEach((h, i) => {
    if (i % 5 && !rows(h.id).length) return;
    const html = placeCard(h, terrain.get(h.id), undefined, { region: of.get(h.id), holdings: rows(h.id), more: more(h.id), sight: m.sightOf(h.id), held: m.rowsOf(h.id) }, true), [, ...said] = texts(html);
    for (const [, k] of html.matchAll(/<tr[^>]*><td>(.*?)<\/td>/g)) labels.add(decode(k!));
    expect(said.filter(sentence), h.id).toEqual([]);
    if (html.includes('data-tip')) tipped++;
    // The card that follows the mouse has nothing to point at.
    expect(placeCard(h, terrain.get(h.id), undefined, { region: of.get(h.id), sight: m.sightOf(h.id) }, false)).not.toContain('data-tip');
  });
  expect(tipped).toBeGreaterThan(100);
  expect([...labels].sort()).toEqual(['Copper', 'Garrison', 'Gold', 'Ground', 'Ground held', 'Harbor', 'Held by', 'Holds', 'Iron', 'Marching cost', 'Movement', 'New town', 'Pass', 'Region', 'Sight', 'Silver', 'Size', 'Tin', 'Wall', 'Worth', 'Yields'].filter(l => l !== 'Ground held' || labels.has(l)));
});

it('the key of a survey is colors and names', () => {
  const all = surveys({ resources: read<ResourcesFile>('resources'), movement: read<MovementFile>('movement'), battle: JSON.parse(readFileSync('data/hex/battle-tags-10mi.json', 'utf8')) });
  expect(all.map(s => s.label)).toEqual(['Grain', 'Timber', 'Cattle', 'Wine', 'Ores', 'Marching cost', 'Coast and harbors', 'Battle maps']);
  for (const s of all) { expect(s.legend.map(l => l.text).filter(t => sentence(t) || t.split(' ').length > 5 || t.includes(':')), s.label).toEqual([]); expect(s.note).toMatch(/\.$/); }
  expect(MAP_BUTTONS.map(b => b[0])).toEqual(['Regions', 'Rivers', 'Barriers', 'Roads', 'Labels', 'Walls']);
});

/** What happens on a press, of every element that was made. */
const press: (() => void)[] = [];
/** The least of a page: it keeps what it is told. */
class El {
  kids: (El | string)[] = []; attrs: Record<string, string> = {}; hidden = false; className = ''; dataset: Record<string, string> = {}; onclick: unknown = null;
  style = { setProperty: () => undefined }; classList = { toggle: () => false, add: () => undefined, remove: () => undefined, contains: () => false }; innerHTML = '';
  constructor(readonly tag: string) {}
  setAttribute(k: string, v: string): void { this.attrs[k] = v; } addEventListener(k: string, f: () => void): void { if (k === 'click') press.push(f); } focus(): void {} remove(): void {}
  append(...n: (El | string)[]): void { this.kids.push(...n); } replaceChildren(...n: (El | string)[]): void { this.kids = n; }
  set textContent(t: string) { this.kids = [t]; }
  get said(): string[] { return this.tag === 'style' ? [] : [...this.kids.flatMap(k => (typeof k === 'string' ? [k.trim()] : k.said)), ...texts(this.innerHTML)].filter(Boolean); }
  get tips(): string[] { return [this.attrs['data-tip'] ?? this.dataset.tip ?? '', ...this.kids.flatMap(k => (typeof k === 'string' ? [] : k.tips))].filter(Boolean); }
}
const byId = new Map<string, El>();
const fake = (): void => { byId.clear(); vi.stubGlobal('document', { createElement: (t: string) => new El(t), getElementById: (id: string) => { let e = byId.get(id); if (!e) byId.set(id, e = new El('div')); return e; } }); };

it('the battle card and the first card of the battle have the two armies, and a warning only for what he may lose', () => {
  fake();
  const s = engine.newGame({ seed: 3, faction: 'valley', heir: 'livara' }), me = s.armies.find(a => a.faction === 'valley' && a.name.includes('Captain'))!, p = [...engine.places(s).values()].find(x => x.id === 'capital:antelope')!, r = engine.apply(s, { kind: 'march', army: me.id, to: p.hex });
  if (!r.ok || !r.state.battle) throw new Error('no battle');
  for (const player of ['valley', 'southland'] as const) for (const offered of [false, true]) {
    const at = { ...r.state, player } as CampaignState, root = new El('div'), hud = new CampaignHud({ root: root as unknown as HTMLElement, small: true, touch: true, menu: () => undefined, realm: () => undefined, goTo: () => undefined });
    const offer = offered ? { losses: [{ least: 20, most: 45 }, { least: 60, most: 71 }], order: { kind: 'battle', winner: 0, units: [[], []] } } as const : null;
    void hud.meet(meeting(engine, at)!, 'Antelope', offer);
    const card = root.kids[root.kids.length - 1] as El, o = setupOf(engine, at, 'Antelope', { menu: () => undefined, decided: () => undefined, leave: () => undefined }).campaign!, lost = player === 'southland' ? ['If the garrison loses, Antelope and its region are lost.'] : [];
    const list = ['Battle at Antelope', '{army}', 'Garrison of {place}', '{n}', 'men in {n} unit', 'men in {n} units', 'Attacks from the south', 'Holds the north', 'Attacks from the south.', 'Holds the north.', 'Attacks from the south. Yours.', 'Holds the north. Yours.', 'Holds the gate in the north', 'Holds the gate in the north.', 'Holds the gate in the north. Yours.', '. Yours.', '.', 'Menu', 'Fight', '{men}', ...(offered ? ['Settle', 'If settled: you are sure to win the battle', 'If settled: you are sure to lose the battle', 'You lose {n} to {n} men, they lose {n} to {n} men'] : [])].map(like);
    for (const said of [card.said, [o.title, ...o.sides.flatMap(x => [...x.who.flatMap(w => [w.name, w.men]), x.stand]), o.warning].filter(Boolean)]) expect(said.filter(t => !list.some(x => x.test(t)))).toEqual(lost);
    // The range he reads is his own first, and Settle stands before Fight, which has the last word and the focus.
    expect(card.said.filter(t => /settle/i.test(t))).toEqual(offered ? [`If settled: you are sure to ${player === 'valley' ? 'win' : 'lose'} the battle`, 'Settle'] : []);
    expect(card.said.filter(t => /^You lose/.test(t))).toEqual(offered ? [`You lose ${player === 'valley' ? '20 to 45 men, they lose 60 to 71' : '60 to 71 men, they lose 20 to 45'} men`] : []);
    expect(card.said.at(-1)).toBe('Fight'); expect(card.tips.join('\n').includes('Ends the battle without playing it')).toBe(offered);
    for (const tips of [card.tips.join('\n'), o.help]) { expect(tips).toContain('Once it has begun you cannot break it off.'); expect(tips.includes('Beat the garrison and Antelope and its region are yours.')).toBe(player === 'valley'); }
  }
});

it('the battle card has a button to leave before it begins, and says why when that cannot be done (#439)', () => {
  fake();
  const s = engine.newGame({ seed: 3, faction: 'valley', heir: 'livara' }), me = s.armies.find(a => a.faction === 'valley' && a.name.includes('Captain'))!, p = [...engine.places(s).values()].find(x => x.id === 'capital:antelope')!, r = engine.apply(s, { kind: 'march', army: me.id, to: p.hex });
  if (!r.ok || !r.state.battle) throw new Error('no battle');
  const on = (player: 'valley' | 'southland', leave: WithdrawOffer): El => { const root = new El('div'), hud = new CampaignHud({ root: root as unknown as HTMLElement, small: true, touch: true, menu: () => undefined, realm: () => undefined, goTo: () => undefined }); void hud.meet(meeting(engine, { ...r.state, player })!, 'Antelope', null, null, undefined, leave); return root.kids.at(-1) as El; };
  const offer = (o: Partial<WithdrawOffer>): WithdrawOffer => ({ way: 'giveUp', place: 'capital:antelope', men: 1200, to: ['Yuba', 'Fresno'], ok: true, ...o });
  const given = on('southland', offer({})); expect(given.said.slice(-3)).toEqual(['Menu', 'Give it up', 'Fight']);
  expect(given.tips).toContain('No battle. Antelope and its region are lost, with everything in them. All 1,200 men get to Yuba and Fresno. It does not count as a battle lost.');
  expect(on('valley', offer({ way: 'callOff', to: [] })).tips).toContain('No battle, and nobody dies. Your army stays where it is and marches no more this turn.');
  expect(leaveTip(offer({ way: 'fallBack', to: [] }))).toBe('No battle. The enemy takes the ground. All 1,200 men get away and stay in the field. It does not count as a battle lost.');
  const shut = on('southland', offer({ ok: 'They are shut in.' })); expect(shut.said).toContain('They are shut in.'); expect(shut.said).toContain('Give it up');
});

it('the card of a battle counts the units with better arms and armor, of those he can count (#359)', () => {
  fake();
  const s = engine.newGame({ seed: 3, faction: 'valley', heir: 'livara' }), seen = look(engine, s), mine = seen.find(a => a.mine)!, them = { ...seen.find(a => a.faction !== 'valley') ?? mine, faction: 'southland', mine: false } as const;
  const kit = <T extends { detail: string }>(f: T): T => ({ ...f, detail: 'full', units: (mine as { units: readonly object[] }).units.map((u, i) => ({ ...u, ...(i < 2 && { kit: { arms: true } }) })) });
  const on = (a: object, b: object): El[] => { const root = new El('div'), hud = new CampaignHud({ root: root as unknown as HTMLElement, small: true, touch: true, menu: () => undefined, realm: () => undefined, goTo: () => undefined }); void hud.meet({ armies: [a, b], me: 0 } as never, 'Yuba'); const all = (e: El): El[] => [e, ...e.kids.flatMap(k => (typeof k === 'string' ? [] : all(k)))]; return all(root).filter(e => e.className === 'kt'); };
  const marks = on(kit(mine), kit(them));
  expect(marks).toHaveLength(2); expect(marks[0]!.attrs['aria-label']).toMatch(/^Better arms in 2 of \d+ units$/); expect(marks[0]!.said).toEqual(['2']);
  expect(on(kit(mine), { ...them, detail: 'rough', size: 'a few hundred men' })).toHaveLength(1);
  expect(on(mine, them)).toHaveLength(0);
});

it('the way back to the supply chain stands on the map until he does something else (#359)', () => {
  fake();
  const root = new El('div'), hud = new CampaignHud({ root: root as unknown as HTMLElement, small: true, touch: true, menu: () => undefined, realm: () => undefined, goTo: () => undefined });
  let went = 0;
  hud.offerBack(() => { went++; });
  const b = root.kids.at(-1) as El;
  expect(b.said).toEqual(['\u2190 Back to the supply chain']); expect(b.tips).toEqual(['Opens the supply chain again where you left it.']);
  const gone = vi.spyOn(b, 'remove'); press.at(-1)!();
  expect(went).toBe(1); expect(gone).toHaveBeenCalledOnce();
});

it('the page of the battle has names and buttons, and its rules behind the "?" button', async () => {
  const html = readFileSync('src/render/page/battle.html', 'utf8');
  expect(html).not.toMatch(/ title="/);
  const [first, rest] = [html.slice(0, html.indexOf('<div id="startOv"')), html.slice(html.indexOf('<div id="startOv"'))];
  expect(texts(first)).toEqual(['Men', '0', '0', 'Strength', '100%', '100%', 'Your army', 'Reset', 'Begin battle', 'Replay', '0:00', 'II', '1x', '2x', '4x', 'Restart', 'Results', 'Exit replay', '?', 'In the ranks:', 'Exit first person',
    'Halt', 'Run', 'First person', 'Guard', 'Loose', 'Testudo', 'Shield wall', 'Phalanx', 'Fire at will', 'Skirmish', 'Rally', 'Wider', 'Deeper', '\u21ba', '\u21bb', 'Formation', 'Group', 'All', 'None', 'Zoom to', 'Auto',
    'Arrange selected units', 'Battle line', 'Double line', 'Missiles forward', 'Cancel', 'Next wave', 'Battlefield', 'Close', 'Your army', 'Clans', 'Selected', 'Camera view'].filter(t => /[a-z0-9]/i.test(t)));
  expect(texts(rest)).toEqual(['Battle of the Ford', 'Battle sandbox v0.3', 'River Republic', 'You. Legate Cassian and his mounted guard, 3 legions of heavy infantry, 2 bowmen, 2 javelin skirmishers.',
    'Highland Clans', 'AI. Chief Brannoc and his riders, 3 big warbands, 2 archer units, 2 javelin skirmishers.', 'Begin battle', 'Set up your army', 'Watch AI vs AI', '?', 'Campaign',
    'Controls', 'Mouse follows', 'Mouse and keyboard', 'Touch', 'Edge scrolling: on', 'Close', 'Victory', 'Fight again', 'Watch replay', 'Keep watching', 'Mustering the legions', 'Loading the 3D engine'].filter(t => /[a-z0-9]/i.test(t)));
  // The orders that were on the first card are in the list behind "?".
  const { RULES } = await import('./input/help'), { MOUSE_CONTROLS } = await import('./input/desktop-profile'), { TOUCH_CONTROLS } = await import('./input/default-profile'), list = [...RULES, ...MOUSE_CONTROLS, ...TOUCH_CONTROLS].flat().join('\n');
  for (const t of ['Units break', 'Deep units keep refilling', 'pace of the slowest', 'Units within 70 m', 'once every 50 seconds', 'Missile units shoot from range', 'Double tap', 'Right drag', 'pinch to zoom', 'keep zooming in']) expect(list, t).toContain(t);
});

it('the end card says what happened, and what "fled" means behind the word', async () => {
  fake();
  const { showEnd } = await import('./hud/overlays'), unit = (side: 0 | 1) => ({ side, name: 'Legion I', start: 80, killed: 3, fled: 2, n: 75, kills: 9 });
  showEnd({ units: [unit(0), unit(1)], winner: 0, tick: 600 }, 1, { me: 0, factions: ['valley', 'southland'], names: ['Aquilar', 'Almadena'], config: () => ({ seed: 1 }), campaign: {} } as never);
  expect(byId.get('eSub')!.said).toEqual(['The army of Almadena is broken and flees the field. Battle time 0:20.']);
  expect(new Set(byId.get('eTables')!.said.filter(t => /[a-z]/i.test(t)))).toEqual(new Set(['Aquilar', 'Almadena', 'Unit', 'Start', 'Killed', 'Fled', 'Left', 'Kills', 'Legion I', 'Total']));
  expect(byId.get('eTables')!.innerHTML).not.toContain('class="kt"');
  showEnd({ units: [{ ...unit(0), kit: { arms: true } }, unit(1)], winner: 0, tick: 600 }, 1, { me: 0, factions: ['valley', 'southland'], names: ['Aquilar', 'Almadena'], config: () => ({ seed: 1 }), campaign: {} } as never);
  expect(byId.get('eTables')!.innerHTML.match(/Legion I<span class="kt" role="img" aria-label="better arms"/g)).toHaveLength(1);
  expect(byId.get('eTables')!.innerHTML).toContain('data-tip="Men of a beaten army who were still running count as fled.');
});

// ---- the source ----

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? (e.name === 'style' ? [] : files(`${dir}/${e.name}`)) : /\.(ts|html)$/.test(e.name) && !e.name.endsWith('.test.ts') ? [`${dir}/${e.name}`] : []));

it('nothing leans on the browser\'s own title, which a phone never shows', () => {
  for (const f of [...files('src/render'), ...files('src/ui'), 'index.html']) expect(readFileSync(f, 'utf8'), f).not.toMatch(/ title="|setAttribute\('title'|\b(?:b|el|button|\$\('\w+'\))\.title = |\{[^}\n]*'data-[^}\n]*title: '/);
});

it('the short messages in a battle say what happened', () => {
  const said = files('src/render').flatMap(f => [...readFileSync(f, 'utf8').matchAll(/\.toast\(([^\n]*?)\)[;,} ]/g)].map(m => m[1]!)).filter(t => /['`]/.test(t)).flatMap(t => [...t.matchAll(/'([^']{3,})'|`([^`]+)`/g)].map(m => m[1] ?? m[2]!));
  expect([...new Set(said)].sort()).toEqual(['${inside.name} left the field', '${u.name}: ${u.n} men, ${now}', 'Attack ${target.name}', 'Charge ${target.name}', 'End of replay', 'End of replay. It differs from the battle: please report this.',
    'Group ${n} is empty', 'Grouped', 'No units selected to save', 'Saved as group ${n}', 'Select a unit first', 'Speed ${session.speed}x', 'The AI now commands your army', 'Turn to face', 'Ungrouped', 'Watching the AI fight', 'You have command',
    // a siege (#373); what an order does is said by siege/words.ts, which has its own test
    '${this.tapWord} a piece of the wall, away from its corners and the gate', 'Tap it again to dig there', '${this.tapWord} the piece of wall that should fall', 'The props burn. The wall falls in a minute'].sort());
});

it('the bar has coin and grain with what the turn brings, and where it comes from in the tooltip', async () => {
  const { purseLines, purseTip } = await import('./campaign/hud'), r = engine.realm(engine.newGame({ seed: 3, faction: 'southland' }));
  const [coin, grain] = purseLines(r);
  expect(`${coin!.now} ${coin!.name} ${coin!.change}`).toMatch(/^[\d,]+ coin [+\u2212][\d,]+$/);
  expect(grain!.change).toMatch(/^\u2212/); // Almadena cannot feed itself
  expect(grain!.low).toBe(r.starving > 0);
  expect(purseTip(r)).toMatch(/Coin\t.*Mines \+\d+/);
});
