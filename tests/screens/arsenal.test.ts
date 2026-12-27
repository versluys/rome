// The supply chain window (#359), and arming in the panel of a city: on the real engine, and on chains written by hand for the
// good, the hard and the empty cases. How they look is checked in a real browser, with screenshots.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { House } from '../../src/screens/house';
import { num } from '../../src/screens/household';
import { pageNodes, type Page } from '../../src/screens/page';
import { placeOf } from '../../src/screens/rivers';
import { kitWords } from '../../src/screens/smiths';
import { FACTION_NAMES, type CampaignState, type CampaignUnit, type CampaignView, type CityView, type Goods, type HouseOrder, type SupplyView } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { realWorld } from '../campaign/world';
import { DEAD, FULL, HARD, NONE, START, WAITING, WHOLE } from './chains';
import { FakeEl, fakePage, settle, whole } from './fake-page';

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

const api = createCampaign(realWorld()), t = api.trade!;
const ALL = ['valley', 'basin', 'southland', 'cascadia'] as const;
interface Told { readonly chain?: SupplyView | 'engine' | null; readonly city?: (c: CityView) => CityView; readonly hexes?: boolean }
/** A campaign with the panels over it. `chain`: the engine's, one written by hand, or null for a map that does not tell of it. */
function table(faction: FactionCode, { chain = 'engine', city = c => c, hexes = false }: Told = {}, change: (s: CampaignState) => CampaignState = s => s) {
  let s = change(api.newGame({ seed: 7, faction, ...(faction === 'valley' && { heir: 'livara' as const }) }));
  const given: HouseOrder[] = [], shown: unknown[] = [], keys: (string | undefined)[] = [], asked: string[] = [], game = { page: null as unknown as Page, left: 0, back: undefined as (() => void) | undefined };
  const view = {
    state: () => s, books: {
      realm: () => api.realm(s), city: (p: string) => { const c = api.city(s, p); return c && city(c); }, places: () => api.places(s), forces: () => api.forces!(s),
      trade: { caravans: () => t.caravans(s), roads: () => t.roads(s), buying: () => t.buying(s), idle: () => t.idle(s), partners: () => t.partners(s), ...(chain && { chain: () => (chain === 'engine' ? t.chain!(s) : chain) }) },
    },
    showForce: (f: unknown) => { shown.push(f); }, ...(hexes && { showHex: (hex: string, back?: () => void) => { shown.push(hex); game.back = back; } }),
    keep: (o: HouseOrder) => { const r = api.apply(s, o); if (!r.ok) return r.reason; given.push(o); s = r.state; return true; },
  } as unknown as CampaignView;
  const house = new House({ view: () => view, show: (p, key) => { game.page = p; keys.push(key); }, again: p => { game.page = p; }, leave: () => { game.left++; }, ask: async q => { asked.push((q.body ?? []).join(' ')); return 'yes'; } });
  const root = (): FakeEl => whole(pageNodes(game.page, () => undefined)), key = (k: string) => root().all('button').find(b => b.attrs['data-k'] === k);
  const press = async (k: string) => { const b = key(k); if (!b) throw new Error(`no ${k}`); if (b.disabled) throw new Error(`${k} is off`); b.fire('click'); await settle(); };
  return { game, house, given, shown, keys, asked, root, key, press, text: () => root().textContent, has: (cls: string) => root().all().filter(e => (e.attrs.class ?? e.className).split(' ').includes(cls)), state: () => s, end: () => { const r = api.apply(s, { kind: 'endTurn' }); if (!r.ok) throw new Error(r.reason); s = r.state; } };
}
const open = async (f: FactionCode, o: Told = {}, change?: (s: CampaignState) => CampaignState) => { const g = table(f, o, change); g.house.open(null); await g.press('arsenal'); return g; };
const eco = (s: CampaignState, c: Partial<NonNullable<CampaignState['economy']>>): CampaignState => ({ ...s, economy: { ...s.economy!, ...c } });
const stores = (s: CampaignState, all: Record<string, Goods>, coin = 5000): CampaignState => eco(s, { stores: all, treasury: { ...s.economy!.treasury, [s.player]: { coin, grain: 900 } } });
const pages = (g: ReturnType<typeof table>): string => g.root().all().map(e => [e.kids.filter(k => typeof k === 'string').join(''), e.attrs['aria-label'] ?? '', e.attrs['data-tip'] ?? ''].join(' ')).join('\n');

describe('the supply chain of the realm', () => {
  it('is reached from the realm, says so on the map\'s silence, and hides its buttons then', async () => {
    const g = await open('valley');
    expect(g.game.page).toMatchObject({ title: `Arsenal of ${FACTION_NAMES.valley}`, backLabel: `Back to ${FACTION_NAMES.valley}` });
    const mute = table('valley', { chain: null });
    mute.house.open(null);
    expect(mute.key('arsenal')).toBeUndefined();
    mute.house.open('capital:gabriel');
    expect(mute.key('stores:arsenal')).toBeUndefined();
    mute.house.arsenal();
    expect(mute.text()).toContain('The map does not tell of your metal.');
  });

  it('shows the engine\'s numbers, gaps and mines for each faction on turn 1, and stays true for ten turns', async () => {
    for (const f of ALL) {
      const g = await open(f);
      for (let turn = 1; turn <= 10; turn++) {
        const c = t.chain!(g.state());
        g.house.open(null); await g.press('arsenal');
        const text = g.text();
        for (const x of c.gaps) { expect(text).toContain(x.text); expect(text).toContain(x.mend); }
        expect(g.has('seal')).toHaveLength(c.gaps.length * 2 + Math.min(1, c.gaps.length)); // on the picture, in the list, and the worst in words
        for (const good of ['copper', 'tin', 'iron'] as const) { const x = c.goods.find(y => y.good === good)!; expect(g.key(`step:${good}`)!.textContent).toContain(x.mined ? `+${num(x.mined - (x.spilt ?? 0))}` : 'No mine'); }
        for (const good of ['bronze', 'arms', 'armor'] as const) expect(g.key(`step:${good}`)!.textContent).toContain(num(c.goods.find(y => y.good === good)!.now));
        expect(g.key('step:men')!.textContent).toContain(`${num(c.men.arms)}of ${num(c.men.units)}`);
        for (const m of c.mines) if (m.by !== f) expect(text).toContain(m.name);
        if (g.state().battle) break;
        g.end();
      }
    }
  });

  it('opens each step, with its mines or smithies, and closes it again', async () => {
    const g = await open('southland'), c = t.chain!(g.state());
    expect(g.text()).toContain('What you have');
    await g.press('step:iron');
    for (const m of c.mines.filter(x => x.metal === 'iron' && x.by === 'southland')) expect(g.text()).toContain(m.name);
    expect(g.key('step:iron')!.attrs['aria-pressed']).toBe('true');
    await g.press('step:foundry');
    expect(g.root().all('button').filter(b => b.attrs['data-k']?.startsWith('works:foundry:'))).toHaveLength(c.works.filter(w => w.building === 'foundry').length);
    await g.press('arsenal:close');
    expect(g.key('arsenal:close')).toBeUndefined();
    await g.press('has:forge');
    expect(g.text()).toContain('Coronado, level 1');
    await g.press('works:forge:capital:coronado');
    expect(g.keys.at(-1)).toBe('building:forge');
    expect(g.game.page).toMatchObject({ title: 'Coronado', backLabel: 'Back to arsenal' });
    g.house.back();
    expect(g.game.page.title).toContain('Arsenal');
    expect(g.keys.at(-1)).toBe('works:forge:capital:coronado');
    g.house.back(); g.house.back();
    expect(g.game.left).toBe(1);
  });

  it('leads from every gap to its city or to the map, and to the part where it is mended', async () => {
    const g = await open('basin', { chain: HARD });
    // Vegas belongs to another: the map shows it. Lahontan and Groom are his.
    await g.press('gap:1');
    expect(g.shown).toEqual([{ kind: 'garrison', hex: '18,15' }]);
    expect(g.game.left).toBe(1);
    for (const [n, title, part] of [[2, 'Lahontan', 'building:foundry'], [3, 'Ruby', 'arming:arms'], [4, 'Groom', 'building:forge']] as const) {
      g.house.open(null); await g.press('arsenal'); await g.press(`gap:${n}`);
      expect(g.game.page.title).toBe(title);
      expect(g.keys.at(-1)).toBe(part);
    }
  });

  it('shows a hex without a place only when the map can, and offers the trade where nobody brings metal', async () => {
    const far: SupplyView = { ...NONE, gaps: [{ kind: 'source', good: 'tin', text: 'You mine no tin.', mend: 'Drive them off.', hex: '1,1' }] };
    expect((await open('basin', { chain: far })).key('gap:1')!.textContent).toBe('Trade');
    const g = await open('basin', { chain: far, hexes: true });
    await g.press('gap:1');
    expect(g.shown).toEqual(['1,1']);
  });

  it('is proud of a whole chain, and clear about an empty one', async () => {
    const g = await open('valley', { chain: WHOLE });
    expect(g.text()).toContain('The chain is whole');
    expect(g.text()).toMatch(/10 arms and 4 armora turn/);
    expect(g.has('seal')).toEqual([]);
    expect(g.has('chain')[0]!.attrs['aria-label']).toBe('Your metal from the mine to the men. Nothing is missing.');
    expect(g.has('bed')).toEqual([]);
    const none = await open('cascadia', { chain: NONE });
    expect(none.text()).toContain('Nothing made yet');
    expect(none.text()).toContain('You have no mine and no smithy.');
    expect(none.has('dry').length + none.has('bare').length).toBeGreaterThan(0);
    for (const s of ['copper', 'tin', 'iron', 'bronze', 'arms', 'armor', 'foundry', 'forge', 'men']) await none.press(`step:${s}`);
  });

  it('has words behind the picture, no number that is missing, and one button of a key', async () => {
    for (const f of ALL) for (const chain of ['engine', START[f], HARD, WHOLE, NONE, WAITING, DEAD, FULL] as const) {
      const g = await open(f, { chain });
      for (const s of [null, 'copper', 'tin', 'foundry', 'forge', 'arms', 'men']) {
        if (s) await g.press(`step:${s}`);
        const all = pages(g);
        expect(all).not.toMatch(/undefined|NaN|\[object|\bnull\b|\u2014|  \./);
        const keys = g.root().all('button').map(b => b.attrs['data-k']).filter(Boolean);
        expect(new Set(keys).size).toBe(keys.length);
        for (const b of g.root().all('button')) if (!b.attrs['aria-hidden']) expect((b.attrs['aria-label'] ?? b.textContent).trim()).not.toBe('');
      }
    }
  });
});

describe('a chain with no gaps that is not whole', () => {
  it('waits for what is on its way, says what else it takes, and is never called whole', async () => {
    const g = await open('valley', { chain: WAITING });
    expect(g.text()).not.toMatch(/chain is whole|Nothing is missing/);
    expect(g.key('to:gaps')!.textContent).toBe('Waiting3 turns');
    expect(g.key('word')!.textContent).toBe('The forge in Gabriel is ready in 3 turns.');
    expect(g.text()).toContain('Armor takes a forge of level 2, iron and bronze.');
    await g.press('wait:0');
    expect(g.game.page.title).toBe('Gabriel');
    // Arms and armor can be made from what lies ready, but something stands still: the gaps are the news.
    const both = await open('valley', { chain: { ...WHOLE, gaps: DEAD.gaps } });
    expect(both.text()).not.toContain('chain is whole'); expect(both.text()).toContain('Gaps');
    // An engine that does not say yet whether it is whole gets no praise either.
    const { whole: _, ...untold } = WHOLE;
    expect((await open('valley', { chain: untold })).text()).toContain('Not whole yet');
  });
  it('puts the worst gap in words into the picture, and opens what mends it', async () => {
    const g = await open('valley', { chain: DEAD });
    expect(g.key('word')!.textContent).toBe(`1${DEAD.gaps[0]!.text}`);
    expect(g.text()).toContain('Nothing next turn');
    await g.press('word');
    expect(g.key('step:forge')!.attrs['aria-pressed']).toBe('true');
    expect(g.key('here:1')).toBeDefined();
    expect((await open('valley', { chain: WHOLE })).key('word')).toBeUndefined();
  });
  it('calls a forge full and not still, says that the stores are full, and what armor takes', async () => {
    const g = await open('valley', { chain: FULL });
    expect(g.key('step:forge')!.textContent).toBe('ForgeFull');
    expect(g.text()).not.toContain('Stands still');
    expect(g.text()).toContain('The stores are full');
    expect(g.key('step:copper')!.textContent).toContain('+0Stores full');
    await g.press('step:armor');
    expect(g.has('needs').map(e => e.textContent)).toEqual(['Armor takes a forge of level 2, iron and bronze.']);
    await g.press('step:foundry');
    expect(g.has('needs').map(e => e.textContent)).toEqual(['Bronze takes a foundry, copper and tin.']);
  });
  it('comes back from the map to where he left it', async () => {
    const g = await open('basin', { chain: HARD, hexes: true });
    await g.press('step:tin');
    await g.press('here:1');
    expect(g.shown).toEqual(['18,15']);
    g.game.back!();
    expect(g.game.page).toMatchObject({ title: `Arsenal of ${FACTION_NAMES.basin}`, backLabel: `Back to ${FACTION_NAMES.basin}` });
    expect(g.key('step:tin')!.attrs['aria-pressed']).toBe('true');
    expect(g.keys.at(-1)).toBe('here:1');
  });
  it('shows men in the field where they stand', async () => {
    const chain: SupplyView = { ...HARD, gaps: [{ kind: 'men', good: 'arms', text: '3 units have none.', mend: 'March it to Groom and arm it there.', place: 'capital:groom', hex: '1,1' }] };
    const g = await open('basin', { chain, hexes: true });
    await g.press('gap:1');
    expect(g.shown).toEqual(['1,1']);
  });
});

describe('arming', () => {
  const HOME = 'capital:coronado';
  const inside = (s: CampaignState): readonly CampaignUnit[] => [...(s.garrisons![HOME] ?? []), ...s.armies.filter(a => a.faction === 'southland' && a.hex === api.places(s).get(HOME)!.hex).flatMap(a => a.units)];
  const at = (goods: Goods, coin?: number) => { const g = table('southland', {}, s => stores(s, { [HOME]: goods }, coin)); g.house.open(HOME); return g; };

  it('arms one unit with one tap, and marks it everywhere it stands', async () => {
    const g = at({ arms: 60 }), first = g.root().all('button').find(b => b.attrs['data-k']?.startsWith('arming:arms:'))!, id = Number(first.attrs['data-k']!.split(':')[2]);
    expect(g.has('kit')).toEqual([]);
    await g.press(first.attrs['data-k']!);
    expect(g.given).toEqual([{ kind: 'equip', place: HOME, units: [id], kit: { arms: true } }]);
    expect(inside(g.state()).filter(u => u.kit?.arms).map(u => u.id)).toEqual([id]);
    expect(g.key(first.attrs['data-k']!)).toBeUndefined();
    g.house.armies();
    expect(g.has('kit').map(e => e.attrs['aria-label']).join()).toMatch(/arms/);
  });

  it('arms all at once, and as many as there is enough for when it runs short', async () => {
    const many = at({ arms: 200 }), n = inside(many.state()).filter(u => api.city(many.state(), HOME)!.equip?.[u.id]).length;
    await many.press('arming:all:arms');
    expect(many.given).toHaveLength(1);
    expect(inside(many.state()).filter(u => u.kit?.arms)).toHaveLength(n);
    const few = at({ arms: 20 });
    // It says how many before the tap, and those are the ones who get them, the first of them on top.
    const told = api.city(few.state(), HOME)!.equipAll!.arms!;
    expect(few.key('arming:all:arms')!.textContent).toBe(`Arms for ${told.units.length} of ${n}${told.need} arms, ${told.coin} coin`);
    expect(few.root().all('button').find(b => b.attrs['data-k']?.startsWith('arming:arms:'))!.attrs['data-k']).toBe(`arming:arms:${told.units[0]}`);
    await few.press('arming:all:arms');
    expect(few.given).toEqual([{ kind: 'equip', place: HOME, units: told.units, kit: { arms: true } }]);
    const armed = inside(few.state()).filter(u => u.kit?.arms).length;
    expect(armed).toBeGreaterThan(0);
    expect(armed).toBeLessThan(n);
    expect(few.has('wrong')).toEqual([]);
    expect(few.has('did')[0]!.textContent).toMatch(/^\d+ arms went to .+\.$/);
  });

  it('gives both pieces, one after the other', async () => {
    const g = at({ arms: 200, armor: 200 });
    await g.press('arming:all:arms');
    await g.press('arming:all:armor');
    const both = inside(g.state()).filter(u => u.kit?.arms && u.kit.armor);
    expect(both.length).toBeGreaterThan(1);
    expect(kitWords(both)).toBe('with arms and armor');
  });

  it('says once why nobody can be armed, and leads to the arsenal', async () => {
    const g = at({}), told = g.text().match(/It takes \d+ arms, and Coronado can draw on none\./g) ?? [];
    expect(told).toHaveLength(1);
    expect(g.root().all('button').some(b => b.attrs['data-k']?.startsWith('arming:arms:'))).toBe(false);
    await g.press('arming:arsenal');
    expect(g.game.page).toMatchObject({ title: `Arsenal of ${FACTION_NAMES.southland}`, backLabel: 'Back to Coronado' });
  });

  it('trains with arms, armor or both once the engine offers it, and stays one plain tap until he asks', async () => {
    const plain = at({ arms: 60 }), t0 = api.city(plain.state(), HOME)!.offers.find(o => o.ok === true)!.t;
    if (!api.city(plain.state(), HOME)!.offers.some(o => o.kits)) expect(plain.has('with')).toEqual([]);
    const city = (c: CityView): CityView => ({ ...c, offers: c.offers.map(o => ({ ...o, kits: [{ piece: 'arms' as const, need: 8, coin: 24, does: 'Hits harder.', ok: true as const }, { piece: 'armor' as const, need: 8, coin: 40, does: 'Loses fewer men.', ok: 'It takes 8 armor, and Coronado can draw on none.' }] })) });
    const g = table('southland', { city }, s => stores(s, { [HOME]: { arms: 60 } }));
    g.house.open(HOME);
    await g.press(`train:${t0}`);
    expect(g.given).toEqual([{ kind: 'recruit', place: HOME, t: t0 }]);
    await g.press('train:with:arms');
    expect(g.text()).toContain('8 arms, 24 coin');
    expect(g.key(`train:${t0}`)!.attrs['aria-label']).toContain('with arms');
    // Both: armor is refused, so nothing half is trained.
    await g.press('train:with:armor');
    expect(g.text()).toContain('It takes 8 armor, and Coronado can draw on none.');
    expect(g.key(`train:${t0}`)!.disabled).toBe(true);
    await g.press('train:with:armor');
    await g.press('train:with:arms');
    expect(g.key(`train:${t0}`)!.disabled).toBe(false);
    expect(g.text()).not.toContain('8 arms, 24 coin');
  });
});

describe('arms that go with men', () => {
  const HOME = 'capital:coronado', city = (f: (c: CityView) => CityView) => { const g = table('southland', { city: f }, s => stores(s, { [HOME]: { arms: 60, armor: 60 } })); g.house.open(HOME); return g; };
  it('leads from a gap to the unit that gets them first', async () => {
    const chain: SupplyView = { ...HARD, gaps: [{ kind: 'men', good: 'arms', text: 'Some could have arms.', mend: 'Give them.', place: HOME }] };
    const g = await open('southland', { chain }, s => stores(s, { [HOME]: { arms: 20 } })), first = api.city(g.state(), HOME)!.equipAll!.arms!.units[0]!;
    await g.press('gap:1');
    expect(g.keys.at(-1)).toBe(`arming:arms:${first}`);
    expect(g.key(`arming:arms:${first}`)).toBeDefined();
  });
  it('stands in the price of making up losses, and marks who is in training', async () => {
    const g = city(c => ({ ...c, refill: { coin: 240, men: 40, units: [1], bronze: 2, arms: 4, armor: 3, ok: true } }));
    expect(g.key('refill:all')!.textContent).toContain('240 coin, 2 bronze, 4 arms, 3 armor, 40 men');
    const { t: type } = api.city(g.state(), HOME)!.offers.find(o => o.ok === true && !o.bronze && o.turns > 1)!;
    await g.press('train:with:arms'); await g.press('train:with:armor'); await g.press(`train:${type}`);
    expect(g.has('kit').map(e => e.attrs['aria-label'])).toEqual(['with arms and armor']);
    g.end();
    g.house.open(HOME);
    await g.press(`training:${api.city(g.state(), HOME)!.training[0]!.id}`);
    expect(g.asked).toEqual(['The men come back. The coin, the arms and the armor do not.']);
  });
  it('calls a full forge in the city full, and not still', () => {
    const g = table('valley', { chain: FULL, city: c => ({ ...c, smiths: [{ building: 'forge', makes: {}, uses: {}, why: 'Gabriel has 60 arms, and no room for more.' }] }) });
    g.house.open('capital:gabriel');
    expect(g.key('building:tile:forge')!.attrs['aria-label']).toContain('its stores are full');
    expect(g.key('building:arsenal:forge')).toBeUndefined();
  });
});

describe('foundry and forge among the buildings', () => {
  it('say what they make next turn, or why they stand still', async () => {
    const g = table('southland');
    g.house.open('capital:coronado');
    await g.press('building:tile:forge');
    expect(g.has('makes').map(e => e.textContent).join()).toContain('Next turn 6 arms out of 6 iron.');
    const s = table('basin'), idle = api.city(s.state(), 'capital:groom')!.smiths!.find(x => x.building === 'foundry')!;
    s.house.open('capital:groom');
    expect(s.key('building:tile:foundry')!.attrs['aria-label']).toBe('Foundry, level 1, stands still');
    expect(s.text()).toContain(idle.why!);
    await s.press('building:arsenal:foundry');
    expect(s.game.page.title).toContain('Arsenal');
  });
});
