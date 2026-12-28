// The battle's music (#404) and its officer (#405): the cues, how loud their files are, and how loud each is heard.
// The names and the files' loudness come from those two issues. The other cues of the battle are in mix.ts.

/** The armies that have a set of music, and what the music is about. The last two are played once, when the battle is over. */
export type Set = 'aquilar' | 'morivik';
export type Mood = 'wait' | 'close' | 'fight' | 'won' | 'lost';
export const SETS = ['aquilar', 'morivik'] as const, LOOPED = ['wait', 'close', 'fight'] as const, ENDS = ['won', 'lost'] as const;
export const cueOf = (set: Set, mood: Mood): string => `battle.${set}.${mood}`;
export const BATTLE_LOOPS: readonly string[] = SETS.flatMap(s => LOOPED.map(m => cueOf(s, m)));
export const BATTLE_MUSIC: readonly string[] = [...BATTLE_LOOPS, ...SETS.flatMap(s => ENDS.map(m => cueOf(s, m)))];

export const HOLD = 'voice.hold', FLANK = 'voice.flank', CHARGE = 'voice.charge', PURSUE = 'voice.pursue', WAR_CRY = 'voice.cry', ANSWER = 'voice.crowd';
export const VOICES: readonly string[] = [HOLD, FLANK, CHARGE, PURSUE, WAR_CRY, ANSWER];
/** It goes by the voices slider, past the limiter of the effects. */
export const spoken = (cue: string): boolean => cue.startsWith('voice.');

/** Loudness of the files, LUFS, and rank (mix.ts). A voice always gets a place, and the music steps back for it. */
export const BATTLE_SORTS: Readonly<Record<string, { readonly lufs: number; readonly rank: number }>> = Object.fromEntries([
  ...BATTLE_MUSIC.map(c => [c, { lufs: -18, rank: 4 }] as const), ...VOICES.map(c => [c, { lufs: -16, rank: 7 }] as const),
]);

/** Music, LUFS at the player's ear with its slider where it starts. In a fight it lies under the clash, before it about as loud as the march. */
export const HEARD: Readonly<Record<Mood, number>> = { wait: -33, close: -32, fight: -31, won: -25, lost: -25 };
/** In a pause this much softer, dB. */
export const PAUSED = 4;
/** From high up the clash is faint, so the music of a fight is softer there too: up to this much, dB, between these two heights of the camera, metres. */
export const HIGH = { less: 8, from: 60, to: 227 } as const;
/** For a charge or a break the music steps back this much, dB, and for a voice more. Less than on the map: they come often in a battle and stand far above it already, and music that goes up and down all the time is a nuisance. */
export const BATTLE_ASIDE = 5, VOICE_ASIDE = 9;

/** The officer, LUFS with the voices slider where it starts, from wherever the player looks. Everything smaller steps back this much for him, dB, and less for the men who answer. */
export const VOICE = -17, VOICE_BACK = 11, ANSWER_BACK = 5;
