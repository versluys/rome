// What the other two heirs hold against the player (Phase 7, #420; Eric, Dec 28: "The player never sees the number"). One whole number for each, and
// more is worse. It moves only when he does something, without dice. He learns of it by how they write to him: four tones, and no more.
// Everything that leaves the engine asks `toneOf`. Nobody but this file may read `grudges`, and no reason, refusal or line of news may depend on
// anything finer than the tone, or the number could be worked out. What he does to them, and what he promises them, is in siblings.ts.
import { sidesOf, type CampaignState, type HeirId, type Letter, type LetterAbout, type PlaceId, type Reason, type SideId, type Tone, type Vow } from '../shared/campaign';
import { allied, stanceOf, under } from './peace';
import { GRUDGE, LETTERS_MOST, SIBLINGS } from './rules';
import { HEIRS, isHeir } from './story';

/** The other heirs in the player's story who still have a side. Nobody in a campaign without the story. */
export const siblings = (s: CampaignState): HeirId[] => (isHeir(s.player) ? HEIRS.filter(h => h !== s.player && sidesOf(s).includes(h) && s.out?.[h] === undefined) : []);
export const isSibling = (s: CampaignState, f: SideId): f is HeirId => isHeir(f) && siblings(s).includes(f);

/** What Yuba left between two of them. A save from before #420 starts from it too. */
const atYuba = (h: HeirId, me: SideId): number => (h === 'livara' || me === 'livara' ? GRUDGE.start.livara : GRUDGE.start.brothers);
const grudgeOf = (s: CampaignState, h: HeirId): number => s.grudges?.[h] ?? atYuba(h, s.player);
const toneFor = (n: number): Tone => (n <= GRUDGE.tones.warm ? 'warm' : n <= GRUDGE.tones.plain ? 'plain' : n <= GRUDGE.tones.cold ? 'cold' : 'silent');
/** How an heir writes to the player now. */
export const toneOf = (s: CampaignState, h: HeirId): Tone => toneFor(grudgeOf(s, h));

/** The heir holds more against him, or less. */
export function moved(s: CampaignState, h: HeirId, by: number): CampaignState {
  const was = grudgeOf(s, h), now = Math.max(GRUDGE.least, Math.min(GRUDGE.most, was + by));
  return now === was ? s : { ...s, grudges: { ...s.grudges, [h]: now } };
}

const SAID: Readonly<Record<Exclude<Tone, 'plain'>, string>> = { warm: 'They write to you as family.', cold: 'Their letters to you have turned cold.', silent: 'They no longer answer your letters.' };
/** What it weighs for an heir whether to trust the player. One weight for each tone: with the number itself in it an offer would give it away. */
export function toneReason(s: CampaignState, f: SideId): Reason | undefined {
  const tone = isSibling(s, f) ? toneOf(s, f) : 'plain';
  return tone === 'plain' ? undefined : { leans: GRUDGE.leans[tone], text: SAID[tone] };
}

/** The heir who is well ahead of the other two in land, allies counted, when there is one. */
export function leader(s: CampaignState): HeirId | undefined {
  const all = HEIRS.filter(h => sidesOf(s).includes(h) && s.out?.[h] === undefined && !s.yielded?.[h]).map(h => { const { own, allies } = under(s, h); return { h, n: own + allies }; }).sort((a, b) => b.n - a.n);
  return all.length > 1 && all[0]!.n - all[1]!.n >= SIBLINGS.ahead ? all[0]!.h : undefined;
}
/** Two heirs at war with a third who is ahead of them both. */
export function sharedFoe(s: CampaignState, a: SideId, b: SideId): HeirId | undefined {
  const x = isHeir(a) && isHeir(b) && !allied(s, a, b) ? leader(s) : undefined;
  return x && x !== a && x !== b && stanceOf(s, a, x) === 'war' && stanceOf(s, b, x) === 'war' ? x : undefined;
}

// ---- Letters ----

export const lettersOf = (s: CampaignState, h: HeirId): Letter[] => (s.letters ?? []).filter(x => x.from === h);
/** The state with one more letter. The oldest of each heir go, but never the one from which the time of an open promise is counted. */
export function write(s: CampaignState, from: HeirId, about: LetterAbout, more: { readonly place?: PlaceId; readonly vow?: Vow } = {}): CampaignState {
  const all: readonly Letter[] = [...(s.letters ?? []), { id: (s.letters?.at(-1)?.id ?? 0) + 1, from, turn: s.turn, tone: toneOf(s, from), about, ...more }];
  const own = all.filter(x => x.from === from), counted = s.promised?.some(p => p.to === from && p.kept === undefined && p.broken === undefined) ? own.filter(x => x.about === 'waiting').at(-1) : undefined, gone = new Set(own.slice(0, -LETTERS_MOST).filter(x => x !== counted));
  return { ...s, letters: all.filter(x => !gone.has(x)) };
}
/** His last letter says something other than what he thinks by now. */
export const turned = (s: CampaignState, h: HeirId): boolean => (lettersOf(s, h).at(-1)?.tone ?? toneFor(atYuba(h, s.player))) !== toneOf(s, h);
