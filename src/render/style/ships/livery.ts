// The paint of the warships close by (#379). Eric: "the boat color scheme needs to match the faction that leads it, not the faction color
// the type is based on." The shape of a ship says what she is, and her paint whose she is. Wood, bronze and carvings stay as they were built.
import { FACTION_COLORS } from '../palettes';
import type { FactionId } from '../types';
import { hx, type C } from './build';

export interface Livery {
  /** The broad band along the side, and half of the shields. */ readonly main: C;
  /** Rails, awning and the edges of things. */ readonly trim: C;
  /** Narrow lines beside the broad band. */ readonly edge: C;
  /** Light cloth and the marks on the shields. */ readonly pale: C;
  /** Oar blades. */ readonly blade: C; /** The painted eyes. */ readonly iris: C;
  /** The streamer at the mast and a furled sail, and the streamer's second color. */ readonly flag: C; readonly tip: C;
  /** Signs of ships on this faction's color, for the screen. */ readonly ink: string;
}
const WHITE = hx('#efe8d8'), RED = hx(FACTION_COLORS.valley.trim), YELLOW = hx('#e6951f'), GILT = hx('#d9a02c'), TEAL = hx(FACTION_COLORS.basin.trim), BONE = hx('#c9c6bb');
const flags = (f: FactionId): Pick<Livery, 'flag' | 'tip'> => ({ flag: hx(FACTION_COLORS[f].trim), tip: hx(FACTION_COLORS[f].lead) });
export const LIVERY: Readonly<Record<FactionId, Livery>> = {
  valley: { main: hx(FACTION_COLORS.valley.lead), trim: RED, edge: WHITE, pale: WHITE, blade: RED, iris: hx('#3f78c4'), flag: hx('#c23a2e'), tip: hx('#f1ebdc'), ink: '#f6f3ea' },
  southland: { main: WHITE, trim: YELLOW, edge: YELLOW, pale: WHITE, blade: hx('#e2a522'), iris: hx('#c9871a'), ...flags('southland'), ink: '#8a5a12' },
  cascadia: { main: hx(FACTION_COLORS.cascadia.trim), trim: GILT, edge: GILT, pale: hx('#e9d9a8'), blade: GILT, iris: hx('#ffb648'), ...flags('cascadia'), ink: '#14402a' },
  basin: { main: hx('#2b2b33'), trim: TEAL, edge: BONE, pale: BONE, blade: TEAL, iris: TEAL, ...flags('basin'), ink: '#7fd8cf' },
};
