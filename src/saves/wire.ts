// What the browser and the Worker have to agree on beyond src/shared/campaign.ts. Nothing here needs a page or
// a server, so both can import it.
import type { Me, SaveFile, SaveMeta } from '../shared/campaign';

/**
 * Largest save the server takes, in bytes of JSON. Measured on Dec 23, 2026: a new campaign is 6 to 7 KB, one
 * with the whole map explored 7.5 KB, one with 40 armies of 20 units as well 71 KB, and the worst that can be
 * made up 183 KB. One database row holds 2,000,000 bytes.
 */
export const SAVE_BYTES_MAX = 512 * 1024;
/** Saves one player can have on the server. */
export const SAVES_MAX = 200;

/**
 * The name of the second automatic save of a campaign: how the turn began, before his first order in it. The
 * other one has no name and holds his last orders. It is stored in the saves, so it is never changed. What the
 * player reads is saveTitle() in src/screens/words.ts.
 */
export const START_OF_TURN = 'Start of the turn';
export const isStart = (m: Pick<SaveMeta, 'kind' | 'name'>): boolean => m.kind === 'auto' && m.name !== undefined;

/**
 * Sent with every request for saves: the player this page belongs to. Somebody else may have signed in from
 * another tab since, and the cookie is then his. The server refuses when the two differ.
 */
export const PLAYER_HEADER = 'X-Rome-Player';

/** `id`: the player's number in our list, for players and admins only. It keeps their saves apart in one browser. */
export interface SignedMe extends Me { readonly id?: string }

/**
 * `stamp`: random, new each time a browser keeps a save. It tells a browser whether the copy on the server is
 * one it sent itself, when the answer was lost on the way.
 */
export interface Stamped { readonly stamp?: string }
export type SentMeta = SaveMeta & Stamped;
export type SentFile = SaveFile & Stamped;
