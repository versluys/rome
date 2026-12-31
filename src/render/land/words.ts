// Where a battle is fought, in a few words, and what that means for the fight (#229). For the cards before a battle and
// the sandbox's list. Only what the battle's rules really do is said.
import type { BattleSite } from '../../shared/campaign';
import type { BattleMap } from '../../shared/hexmap';

/** The kind of country as a place, as it stands in the list of the sandbox, and one sentence about fighting there. */
const LAND: Readonly<Record<BattleMap, readonly [string, string, string]>> = {
  'open-plain': ['An open plain', 'Open plain', 'The ground is level, so neither side stands higher.'],
  'rolling-hills': ['Rolling hills', 'Rolling hills', 'Men who stand higher hit harder and shoot farther.'],
  'steep-hills': ['Steep hills', 'Steep hills', 'Uphill is slow, and no unit in ranks can enter the steepest slopes.'],
  'mountain-pass': ['A mountain pass', 'Mountain pass', 'Rock closes in on both sides, so a few men can hold many.'],
  'pine-forest': ['A pine forest', 'Pine forest', 'Trees hide men from your eye, but they do not slow them.'],
  'oak-savanna': ['Grassland with oaks', 'Oak savanna', 'The trees stand far apart and slow nobody.'],
  'desert-scrub': ['Desert scrub', 'Desert scrub', 'The ground is open, and the brush slows nobody.'],
  marsh: ['A marsh', 'Marsh', 'Reeds slow nobody, but there may be water to go round.'],
  'river-crossing': ['A river crossing', 'River crossing', 'A river cuts the field. Look for the shallow places where men can wade.'],
  coast: ['The coast', 'Coast', 'Level ground beside the sea.'],
};
/** What a real field is like. The map's tags speak of the whole ten miles round it. */
const FIELD: Readonly<Record<string, BattleMap>> = { 'narrow-pass': 'mountain-pass', 'kern-bend': 'river-crossing', grapevine: 'rolling-hills', 'caliente-gate': 'mountain-pass', cahuenga: 'river-crossing', 'tujunga-wash': 'steep-hills', 'swarthout-canyon': 'mountain-pass', wrightwood: 'pine-forest', 'iron-canyon': 'rolling-hills', 'redding-ford': 'river-crossing', 'shasta-hummocks': 'steep-hills', 'sutter-buttes': 'rolling-hills' };
export const kindOf = (field: string, map: BattleMap = 'rolling-hills'): BattleMap => FIELD[field] ?? map;

export interface GroundWords { /** "Cahuenga Pass", "Rolling hills". */ readonly place: string; /** For a tooltip. */ readonly tip: string }
export const OPEN_FIELD: GroundWords = { place: 'Open field', tip: 'Low, gentle ground with nothing in the way.' };
/** When the files of the ground did not come. */
export const LOST_GROUND: GroundWords = { place: 'Open field', tip: 'The real ground did not load, so this battle is fought on the open field.' };
export function groundWords(site: BattleSite | null): GroundWords {
  if (!site) return OPEN_FIELD;
  const [place, , tip] = LAND[site.name ? kindOf(site.field, site.map) : site.map];
  return { place: site.name ?? place, tip: site.made ? `${tip} ${LEDGES}` : tip };
}
/** What else holds in a narrow pass of the campaign. */
const LEDGES = 'Whoever is attacked holds the gap. His archers and skirmishers begin on the ledges above it, with four times their usual arrows and javelins.';
export const kindName = (map: BattleMap): string => LAND[map][1];
