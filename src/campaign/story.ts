// The civil war (Phase 7, #419): Aquilar divided among its three heirs, and the council, which holds Gabriel. Who begins with what, and
// who is at war with whom. The story is Eric's (lore/2026-12-28-chapter-one.md); the regions are the first guess of docs/chapter-one-plan.md,
// and every number here is a first guess of the Lead's.
import type { ArmySlot } from '../shared/battle';
import { FACTIONS, HEIR_NAMES, peopleOf, type CampaignState, type HeirId, type SideId } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { withRelation } from './peace';
import { START_LIST, TREATY } from './rules';

type Unit = Pick<ArmySlot, 't' | 'n'>;
export interface HeirStart {
  /** His seat, by the id of its region, until the story gives him Gabriel. */
  readonly seat: string;
  readonly regions: readonly string[];
  /** The faction behind him. They begin with a truce. */
  readonly backer: FactionCode;
  readonly army: readonly Unit[];
  /** So many of a hundred men are left in each unit. */
  readonly men: number;
  /** Whether his men wear armor from a forge. */
  readonly armored?: true;
  /** Squadrons in the best harbor of his seat's region. */
  readonly ships?: number;
}

const FULL: readonly Unit[] = START_LIST.valley.units, some = (...names: string[]): Unit[] => FULL.filter(u => names.includes(u.n));
/** His army was wrecked at Yuba, Livara's is small and in the best armor, and Cassor has the biggest and the fleet (agreed with Eric, Dec 28). */
export const HEIR_STARTS: Readonly<Record<HeirId, HeirStart>> = {
  tavian: { seat: 'yuba', regions: ['yuba', 'shasta', 'mariposa', 'merced'], backer: 'basin', army: FULL, men: 60 },
  livara: { seat: 'tejon', regions: ['tejon', 'fresno', 'joaquin', 'robles'], backer: 'southland', army: some(FULL[0]!.n, 'Javelins I', 'Legion I', 'Legion II', 'Marines', 'Citizen Horse', 'Bowmen I'), men: 100, armored: true },
  cassor: { seat: 'moraga', regions: ['moraga', 'solano', 'carmel', 'mendocino', 'humboldt'], backer: 'cascadia', army: [...FULL, { t: 'heavy', n: 'Legion IV' }, { t: 'rr_marine', n: 'Marines II' }], men: 100, ships: 4 },
};
export const HEIRS = Object.keys(HEIR_NAMES) as HeirId[];
/** The council's city, by the id of its region, and the men on its walls: more than any seat has, because nobody else of its own will come. */
export const COUNCIL = { seat: 'gabriel', guard: ['inf', 'archer', 'inf', 'archer', 'inf', 'inf'] } as const;
const isHeir = (f: SideId): f is HeirId => Object.hasOwn(HEIR_STARTS, f);

/** The units a side starts with, and that its steward keeps up. */
export const listOf = (f: SideId): readonly Unit[] => (isHeir(f) ? HEIR_STARTS[f].army : START_LIST[peopleOf(f)].units);

/** Who is in the story. The three factions keep their order and come first. */
export const STORY_SIDES: readonly SideId[] = [...FACTIONS.filter(f => f !== 'valley'), ...HEIRS, 'council'];
/** Who begins with a region, when it is not its people. */
export const begins = (region: string): SideId | undefined => (region === COUNCIL.seat ? 'council' : HEIRS.find(h => HEIR_STARTS[h].regions.includes(region)));
export const STORY_SEATS: Readonly<Partial<Record<SideId, string>>> = Object.fromEntries([...HEIRS.map(h => [h, `capital:${HEIR_STARTS[h].seat}`]), ['council', `capital:${COUNCIL.seat}`]]);

/** Heirs are at war with each other and with the two factions that do not back them. Everybody is at peace with the council, and the factions among themselves. */
export function storyRelations(start: CampaignState): CampaignState {
  let s: CampaignState = { ...start, relations: {} };
  for (const [i, h] of HEIRS.entries()) {
    for (const x of HEIRS.slice(i + 1)) s = withRelation(s, h, x, { stance: 'war', since: s.turn });
    for (const f of FACTIONS) if (f !== 'valley') s = withRelation(s, h, f, f === HEIR_STARTS[h].backer ? { stance: 'truce', since: s.turn, until: s.turn + TREATY.most - 1 } : { stance: 'war', since: s.turn });
  }
  return s;
}

/** So many turns the factions leave Aquilar to its heirs, or an heir with four regions would have two neighbors three times his size on him at once. */
export const STORY_QUIET = 4;
/** Whether a faction's steward does not yet look for land in Aquilar: in the first year of the story, as long as no heir has fallen. */
export const holdsBack = (s: CampaignState, f: SideId, on: SideId): boolean =>
  !!s.sides && s.turn <= STORY_QUIET && peopleOf(f) === f && peopleOf(on) !== on && !HEIRS.some(h => s.out?.[h] !== undefined);
