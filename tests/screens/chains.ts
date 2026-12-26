// Supply chains written by hand against the contract (#359): one for each faction on turn 1, one that is whole, one that is
// broken late in a campaign, and an empty one. The names, hexes and numbers are those of the real map and of `rules.ts`.
import type { Good, SupplyGap, SupplyGood, SupplyMine, SupplyView, SupplyWorks } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';

const GOODS: readonly Good[] = ['copper', 'tin', 'iron', 'bronze', 'arms', 'armor'];
type Row = readonly [now: number, coming: number, mined: number, made: number, used: number, lasts?: number];
const goods = (rows: Partial<Record<Good, Row>>): SupplyGood[] => GOODS.map(good => { const [now, coming, mined, made, used, lasts] = rows[good] ?? [0, 0, 0, 0, 0]; return { good, now, coming, mined, made, used, ...(lasts !== undefined && { lasts }) }; });
const mine = (by: FactionCode, metal: SupplyMine['metal'], name: string, hex: string, major: boolean, to?: string): SupplyMine =>
  ({ site: name.toLowerCase().replace(/ /g, '-'), name, hex, metal, major, by, ...(to !== undefined && { to: `capital:${to}`, gives: major ? (metal === 'tin' ? 3 : 6) : metal === 'tin' ? 1 : 2 }) });
const still = (place: string, building: SupplyWorks['building'], level: 1 | 2, why: string): SupplyWorks => ({ place: `capital:${place}`, building, level, makes: {}, uses: {}, why });
const gap = (kind: SupplyGap['kind'], good: Good, text: string, mend: string, at: Partial<Pick<SupplyGap, 'place' | 'hex'>> = {}): SupplyGap => ({ kind, good, text, mend, ...at });

const AQUILAR: SupplyView = {
  mines: [mine('valley', 'copper', 'Copperopolis', '-17,22', true, 'gabriel'), mine('valley', 'copper', 'West Shasta', '-27,8', true, 'shasta'), mine('valley', 'copper', 'Copper Hill', '-18,19', false, 'gabriel'), mine('valley', 'iron', 'Shasta Iron', '-26,7', true, 'shasta'),
    mine('basin', 'copper', 'Yerington', '-8,11', true), mine('southland', 'tin', 'Gorman', '-5,38', false), mine('southland', 'iron', 'Eagle Mountain', '16,34', true), mine('southland', 'iron', 'Le Cyr', '1,25', false)],
  works: [], goods: goods({ copper: [42, 0, 14, 0, 0], iron: [18, 0, 6, 0, 0] }), men: { units: 31, arms: 0, armor: 0 },
  gaps: [gap('works', 'arms', 'Your mines give 6 iron a turn, and you have no forge to work it.', 'Build a forge at Shasta, for 400 coin.', { place: 'capital:shasta' }),
    gap('source', 'tin', 'You mine no tin, and nobody brings you any.', 'Almadena mines tin. With a forge of level 2 your cities send for it.', { hex: '-5,38' }),
    gap('works', 'bronze', 'You have 42 copper, and no foundry to make bronze of it.', 'Build a foundry at Gabriel, for 300 coin.', { place: 'capital:gabriel' })],
};
const TALLAS: SupplyView = {
  mines: [mine('basin', 'copper', 'Bingham', '35,-22', true, 'portneuf'), mine('basin', 'copper', 'Ely', '18,-4', true, 'groom'), mine('basin', 'copper', 'Yerington', '-8,11', true, 'lahontan'), mine('basin', 'copper', 'Bayhorse', '21,-41', false, 'portneuf'), mine('basin', 'copper', 'Bristol', '21,2', false, 'groom'),
    mine('basin', 'copper', 'Contact', '19,-22', false, 'ruby'), mine('basin', 'copper', 'Copper Queen', '6,-7', false, 'ruby'), mine('basin', 'copper', 'Mineral', '5,-34', false, 'payette'), mine('basin', 'copper', 'Railroad', '12,-10', false, 'ruby'), mine('basin', 'copper', 'Snowstorm', '12,-58', false, 'palouse'),
    mine('basin', 'iron', 'Iron Springs', '29,1', true, 'groom'), mine('basin', 'iron', 'Buena Vista Hills', '-1,1', false, 'lahontan'), mine('basin', 'iron', 'Iron Crown', '-1,10', false, 'lahontan'), mine('basin', 'iron', 'Jackson Mountains', '-2,-8', false, 'tonopah'), mine('basin', 'iron', 'Lehigh', '3,-63', false, 'ponderay'),
    mine('valley', 'copper', 'West Shasta', '-27,8', true), mine('valley', 'iron', 'Shasta Iron', '-26,7', true), mine('cascadia', 'copper', 'Kromona', '-19,-46', false), mine('southland', 'iron', 'Eagle Mountain', '16,34', true)],
  works: ['groom', 'lahontan', 'palouse', 'payette', 'portneuf', 'ruby'].map(p => still(p, 'foundry', 1, `It takes 1 tin for 4 bronze, and ${p[0]!.toUpperCase()}${p.slice(1)} can draw on none.`)),
  goods: goods({ copper: [96, 0, 32, 0, 0], iron: [42, 0, 14, 0, 0], bronze: [16, 0, 0, 0, 0] }), men: { units: 37, arms: 0, armor: 0 },
  gaps: [gap('source', 'tin', 'You mine no tin, and nobody brings you any.', 'Almadena sells it. The next caravan sets out when you end the turn.', { place: 'capital:payette' }),
    gap('idle', 'bronze', 'Your 6 foundries stand still for want of tin.', 'With 4 tin a turn one of them would make 16 bronze.', { place: 'capital:groom' }),
    gap('works', 'arms', 'Your mines give 14 iron a turn, and you have no forge to work it.', 'Build a forge at Groom, for 400 coin.', { place: 'capital:groom' })],
};
const ALMADENA: SupplyView = {
  mines: [mine('southland', 'tin', 'Temescal', '3,41', true, 'bernardino'), mine('southland', 'tin', 'Blue Bell', '9,41', false, 'indio'), mine('southland', 'tin', 'Evening Star', '16,24', false, 'vegas'), mine('southland', 'tin', 'Gorman', '-5,38', false, 'antelope'),
    mine('southland', 'iron', 'Eagle Mountain', '16,34', true, 'eagle'), mine('southland', 'iron', 'Bessemer', '10,33', false, 'mojave'), mine('southland', 'iron', 'Cronese', '11,28', false, 'mojave'), mine('southland', 'iron', 'Iron Hat', '16,29', false, 'eagle'), mine('southland', 'iron', 'Kingston Range', '14,22', false, 'vegas'), mine('southland', 'iron', 'Le Cyr', '1,25', false, 'coso'),
    mine('valley', 'copper', 'Copperopolis', '-17,22', true), mine('basin', 'copper', 'Yerington', '-8,11', true), mine('basin', 'iron', 'Iron Springs', '29,1', true), mine('basin', 'iron', 'Iron Crown', '-1,10', false)],
  works: [...['antelope', 'bernardino', 'indio', 'vegas'].map(p => still(p, 'foundry', 1, `It takes 3 copper for 4 bronze, and ${p[0]!.toUpperCase()}${p.slice(1)} can draw on none.`)), { place: 'capital:coronado', building: 'forge', level: 1, makes: { arms: 6 }, uses: { iron: 6 } }],
  goods: goods({ tin: [18, 0, 6, 0, 0], iron: [48, 0, 16, 0, 6, 8], bronze: [16, 0, 0, 0, 0], arms: [0, 0, 0, 6, 0] }), men: { units: 31, arms: 0, armor: 0 },
  gaps: [gap('source', 'copper', 'You mine no copper, and nobody brings you any.', 'Morivik sells it for 73 coin a load. The next caravan sets out when you end the turn.', { place: 'capital:bernardino' }),
    gap('idle', 'bronze', 'Your 4 foundries stand still for want of copper.', 'With 12 copper a turn one of them would make 16 bronze.', { place: 'capital:bernardino' }),
    gap('men', 'arms', '14 units at Coronado could carry arms, and none has any.', 'Your forge there makes 6 arms a turn. Hand them out when it has.', { place: 'capital:coronado' })],
};
const MORIVIK: SupplyView = {
  mines: [mine('cascadia', 'copper', 'Kromona', '-19,-46', false, 'rainier'), mine('cascadia', 'iron', 'Petes Mountain', '-27,-24', false, 'multnomah')],
  works: [], goods: goods({ copper: [6, 0, 2, 0, 0], iron: [6, 0, 2, 0, 0] }), men: { units: 31, arms: 0, armor: 0 },
  gaps: [gap('works', 'arms', 'Your mine gives 2 iron a turn, and you have no forge to work it.', 'Build a forge at Multnomah, for 400 coin.', { place: 'capital:multnomah' }),
    gap('source', 'tin', 'You mine no tin, and nobody brings you any.', 'Almadena sells it by sea, 3 turns from Angeles to Adriatica.'),
    gap('thread', 'iron', 'All your iron comes from one mine, at Petes Mountain.', 'Hold it well, or take another.', { hex: '-27,-24' })],
};
export const START: Readonly<Record<FactionCode, SupplyView>> = { valley: AQUILAR, basin: TALLAS, southland: ALMADENA, cascadia: MORIVIK };

/** Late in a good campaign of Aquilar: tin of its own, everything works, and most men carry arms. */
export const WHOLE: SupplyView = {
  mines: [...AQUILAR.mines.filter(m => m.by === 'valley'), mine('valley', 'tin', 'Gorman', '-5,38', false, 'antelope'), mine('valley', 'tin', 'Temescal', '3,41', true, 'bernardino'), mine('valley', 'iron', 'Le Cyr', '1,25', false, 'coso'), mine('valley', 'iron', 'Eagle Mountain', '16,34', true, 'eagle'), ...AQUILAR.mines.filter(m => m.by === 'basin')],
  works: [{ place: 'capital:gabriel', building: 'foundry', level: 2, makes: { bronze: 16 }, uses: { copper: 12, tin: 4 } }, { place: 'capital:shasta', building: 'forge', level: 2, makes: { arms: 6, armor: 4 }, uses: { iron: 10, bronze: 4 } }, { place: 'capital:moraga', building: 'forge', level: 1, makes: { arms: 4 }, uses: { iron: 4 } }],
  goods: goods({ copper: [31, 0, 14, 0, 12, 2], tin: [9, 0, 4, 0, 4, 2], iron: [22, 0, 14, 0, 14, 1], bronze: [28, 0, 0, 16, 4, 7], arms: [26, 0, 0, 10, 0], armor: [14, 0, 0, 4, 0] }), men: { units: 34, arms: 29, armor: 17 }, gaps: [], whole: true,
};
/** The middle of a hard one for Tallas: tin on the road and hanging on one road, one foundry at work, a forge going up. */
export const HARD: SupplyView = {
  mines: TALLAS.mines,
  works: [{ place: 'capital:groom', building: 'foundry', level: 1, makes: { bronze: 8 }, uses: { copper: 6, tin: 2 } }, ...TALLAS.works.slice(1), { place: 'capital:groom', building: 'forge', level: 1, makes: { arms: 6 }, uses: { iron: 6 } }, { place: 'capital:payette', building: 'forge', level: 0, turnsLeft: 2, makes: {}, uses: {} }],
  goods: goods({ copper: [180, 0, 32, 0, 6, 30], tin: [2, 8, 0, 0, 2, 1], iron: [61, 0, 14, 0, 6, 10], bronze: [11, 0, 0, 8, 0], arms: [14, 0, 0, 6, 0] }), men: { units: 42, arms: 9, armor: 0 },
  gaps: [gap('thread', 'tin', 'All your tin comes over the Mojave road.', 'Guard it at Vegas. When it is cut the next caravan takes the Owens road.', { place: 'capital:vegas', hex: '18,15' }),
    gap('idle', 'bronze', '5 of your 6 foundries stand still for want of tin.', 'Each load of 4 tin keeps one of them at work for a turn.', { place: 'capital:lahontan' }),
    gap('men', 'arms', '8 units at Ruby could carry arms, and nothing reaches them.', 'Bring them to Groom, or take the land between.', { place: 'capital:ruby' }),
    gap('works', 'armor', 'None of your forges makes armor.', 'Raise the forge at Groom to level 2, for 600 coin.', { place: 'capital:groom' })],
};
/** Nothing at all, as after the last mine is lost. */
export const NONE: SupplyView = { mines: [], works: [], goods: goods({}), men: { units: 3, arms: 0, armor: 0 }, gaps: [gap('source', 'iron', 'You have no mine, and nobody brings you iron.', 'Take a mine, or build a forge and your cities send for iron.')] };
const iron = AQUILAR.mines.filter(m => m.by === 'valley' && m.metal === 'iron'), rest = AQUILAR.mines.filter(m => !iron.includes(m)), forge = { place: 'capital:gabriel', building: 'forge' } as const;
const ARMOR = 'Armor takes a forge of level 2, iron and bronze.', BRONZE = 'Bronze takes a foundry, copper and tin.';
/** Nothing is wrong, and nothing works yet: the first forge goes up. */
export const WAITING: SupplyView = {
  mines: AQUILAR.mines, works: [{ ...forge, level: 0, turnsLeft: 3, makes: {}, uses: {} }], goods: goods({ copper: [42, 0, 14, 0, 0], iron: [18, 0, 6, 0, 0] }), men: { units: 34, arms: 0, armor: 0 }, gaps: [], whole: false,
  waits: [{ text: 'The forge in Gabriel is ready in 3 turns.', turns: 3, place: 'capital:gabriel' }], takes: { armor: ARMOR, bronze: BRONZE },
};
/** The only iron mine is lost, and the forge stands still, though somebody could sell him iron. */
export const DEAD: SupplyView = {
  mines: [...rest, ...iron.map(({ to: _, gives: __, ...m }) => ({ ...m, by: 'basin' as const }))], works: [{ ...forge, level: 1, makes: {}, uses: {}, why: 'It takes iron, and Gabriel can draw on none.' }],
  goods: goods({ copper: [60, 0, 14, 0, 0], arms: [26, 0, 0, 0, 0] }), men: { units: 34, arms: 6, armor: 0 }, whole: false, takes: { arms: 'Arms take a forge and iron.', armor: ARMOR, bronze: BRONZE },
  gaps: [gap('idle', 'iron', 'Your forge in Gabriel stands still for want of iron, and you mine none.', 'Tallas sells iron for 429 coin a load. The next caravan sets out when you end the turn.', { place: 'capital:gabriel' })],
};
/** Arms enough: the forge rests because the stores are full, and copper is lost for want of room. */
export const FULL: SupplyView = {
  mines: AQUILAR.mines, works: [{ ...forge, level: 1, makes: {}, uses: {}, full: true, why: 'Gabriel has 60 arms, and no room for more.' }],
  goods: goods({ copper: [180, 0, 14, 0, 0], iron: [60, 0, 6, 0, 0], arms: [60, 0, 0, 0, 0] }).map(g => (g.good === 'copper' ? { ...g, spilt: 14 } : g.good === 'iron' ? { ...g, spilt: 2 } : g)), men: { units: 34, arms: 34, armor: 0 }, gaps: [], whole: false, waits: [], takes: { armor: ARMOR, bronze: BRONZE },
};
