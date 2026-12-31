// What the screens say about a campaign, a save or a player. Plain functions, no page.
import { FACTION_NAMES, HEIR_NAMES, seasonOf, yearOf, type CampaignState, type CampaignSummary, type PlayerStatus, type SaveMeta, peopleOf } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { isStart } from '../saves/wire';

/** From the faction table in ROADMAP.md. Facts only: no story until Eric's canon exists. */
export const FACTION_FACTS: Readonly<Record<FactionCode, { readonly home: string; readonly strong: string; readonly weak: string }>> = {
  valley: { home: 'Central Valley, San Francisco Bay, the delta', strong: 'Grain, manpower, the best harbor, gold.', weak: 'No tin. Open ground.' },
  basin: { home: 'Idaho, Nevada, eastern Oregon and Washington', strong: 'Silver, copper, Palouse wheat, horses, depth.', weak: `The Comstock is landlocked, the Palouse's outlet runs through ${FACTION_NAMES.cascadia}, and its two halves are over 500 miles apart.` },
  southland: { home: 'Los Angeles basin, San Diego, Inland Empire, Mojave', strong: 'Tin and iron, so the best armor.', weak: 'Water, grain, a mountain wall to the north, and wind that favors enemy fleets.' },
  cascadia: { home: 'Puget Sound, Willamette, lower Columbia', strong: 'Timber, fish, shipyards, rain-fed grain, and the Columbia mouth.', weak: 'No metal, the Columbia bar, and a river that is an invasion road.' },
};

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** "Spring, year 1". */
export const seasonText = (turn: number): string => { const s = seasonOf(turn); return `${s[0]!.toUpperCase()}${s.slice(1)}, year ${yearOf(turn)}`; };

/** "Aquilar, heir Livara". */
export const whoText = (s: CampaignSummary): string => `${FACTION_NAMES[s.faction] ?? 'Unknown faction'}${s.heir ? `, heir ${HEIR_NAMES[s.heir] ?? 'unknown'}` : ''}`;

export const recordText = (s: CampaignSummary): string => `${s.ended === 'won' ? 'Campaign won. ' : s.ended === 'lost' ? 'Campaign lost. ' : ''}${count(s.regions, 'region')}, ${count(s.won, 'battle')} won, ${s.lost} lost`;

export const saveTitle = (m: SaveMeta): string => (m.kind === 'named' ? m.name || 'Save without a name' : m.kind === 'battle' ? 'Just before a battle' : isStart(m) ? 'Automatic save, start of the turn' : 'Automatic save, your last orders');

/** In the reader's own time zone and way of writing dates. */
export function dateText(iso: string | undefined): string {
  const d = new Date(iso ?? '');
  return Number.isNaN(d.getTime()) ? 'at an unknown time' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export const STATUS_TEXT: Readonly<Record<PlayerStatus, string>> = { waiting: 'Waiting', player: 'Player', admin: 'Admin', removed: 'Not let in' };

/**
 * The summary fields of a state. The engine has the same function, but only on an engine that has read the
 * whole map. tests/screens/words.test.ts proves the two agree.
 */
export const summaryOf = (s: CampaignState): CampaignSummary => ({
  faction: peopleOf(s.player), ...(s.heir && { heir: s.heir }), turn: s.turn,
  regions: Object.values(s.regions).filter(f => f === s.player).length, won: s.won, lost: s.lost,
  ...((s.victory || s.out?.[s.player] !== undefined) && { ended: s.victory ? 'won' as const : 'lost' as const }),
});

export const SAVE_NAME_MAX = 40;
/** Tidies what the player typed as a save's name, or says what is wrong with it. */
export function saveName(typed: string): { readonly ok: true; readonly name: string } | { readonly ok: false; readonly reason: string } {
  // Control characters and the marks that turn writing around would only garble the list.
  const name = typed.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!name) return { ok: false, reason: 'Give the save a name first.' };
  if ([...name].length > SAVE_NAME_MAX) return { ok: false, reason: `That name is too long. ${SAVE_NAME_MAX} characters at most.` };
  return { ok: true, name };
}

export const errorText = (e: unknown): string => (e instanceof Error && e.message ? e.message : 'Something went wrong. Try again.');
