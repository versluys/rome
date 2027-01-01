// DRAFT FOR ERIC. Every word of Tavian, Livara and Cassor in the Treaties window is in this file, to be rewritten by him
// (#420). None of it is canon. It rests only on what `lore/2026-12-28-chapter-one.md` marks "decided" or "agreed".
//
// How to change a letter: LETTERS, then who writes, what it is about, and the tone. Leave what stands in braces:
//   {name}   the heir he plays             {kin}    brother or sister, as the one who writes calls him
//   {at}     "at Fresno", or "in the field" when the place is not known       {place}  "Fresno", or "that place"
// Both can write to a brother or to a sister, and a promise is always the one that is theirs (`VOW_OF` in the contract).
//
// When each is sent: `sacked` when his men take a place of theirs, `promised` as a reminder while the promise cannot be kept
// yet, `waiting` when it can be, and `broken` for the promise, or for a treaty (TREATY_BROKEN) when the letter names none.
//
// The player never learns that anybody keeps count (Eric, Dec 28). So no letter speaks of a score, points or a number.
import { FACTION_NAMES, HEIR_NAMES, type HeirId, type Letter, type LetterAbout, type Tone, type Vow } from '../shared/campaign';

type Written = Exclude<Tone, 'silent'>;
type Voice = Readonly<Record<LetterAbout, Readonly<Record<Written, string>>>>;
const AQUILAR = FACTION_NAMES.valley, ALMADENA = FACTION_NAMES.southland, MORIVIK = FACTION_NAMES.cascadia;

/** How each of them begins and ends. Livara stops using his name when she turns cold (agreed). */
const FRAME: Readonly<Record<HeirId, Readonly<Record<Written, readonly [hail: string, name: string]>>>> = {
  tavian: { warm: ['Dear {name},', `Your brother, ${HEIR_NAMES.tavian}`], plain: ['{name},', HEIR_NAMES.tavian], cold: ['To {name}.', HEIR_NAMES.tavian] },
  livara: { warm: ['Dear {name},', `Your sister, ${HEIR_NAMES.livara}`], plain: ['{name},', HEIR_NAMES.livara], cold: ['Sir,', HEIR_NAMES.livara] },
  cassor: { warm: ['{Kin},', HEIR_NAMES.cassor], plain: ['{name}.', HEIR_NAMES.cassor], cold: [`{name} of ${AQUILAR}.`, `${HEIR_NAMES.cassor}, captain of ${MORIVIK}`] },
};

/** Nineteen. Says what he feels, and is not sure of himself. */
const TAVIAN: Voice = {
  beaten: {
    warm: 'You beat me {at}. I keep going over it, and you were better. That is all it was. If you find any of my men there, please look after them.',
    plain: 'You won {at}. I will not pretend otherwise. My men want to know what you mean to do next, and so do I.',
    cold: 'I have the names of everyone I lost {at}. I am learning them. You should have to learn them too.',
  },
  spared: {
    warm: 'You let us go {at}. You did not have to. My men say your name kindly when they talk about it. So do I.',
    plain: 'You let us walk away {at}. Thank you. I do not know yet what I owe you for it.',
    cold: 'You let us go {at}. I told my men to be glad of it. I did not tell them to like you for it, and I do not.',
  },
  sacked: {
    warm: 'I heard that your men took {place}. I kept hoping the rider had it wrong. Please tell me it was not your idea.',
    plain: 'People ask me why your army came to {place}. I have no good answer for them. Do you?',
    cold: 'I know what your men did in {place}. I used to speak up for you when others would not. I have stopped.',
  },
  promised: {
    warm: 'You gave me your word that Boran goes free. We grew up like brothers, and I have not slept well since the gates shut. I still believe you. I want to tell him it was you.',
    plain: 'I gave up the throne, and you said that Boran would go free. I am keeping my half. Please do not forget yours.',
    cold: 'You promised me Boran. That is why I am with you, and it is the only reason. Do not make me remind you again.',
  },
  kept: {
    warm: 'Boran is free. I read it twice before I could sit down. You did what you said you would, and I will not forget who did it.',
    plain: 'Boran is free, and you kept your word. Thank you. I wanted to say that before anything else.',
    cold: 'Boran is free. You said you would do it and you did. There is more between us than that, but I can thank you for this.',
  },
  broken: {
    warm: 'Boran is still not free, and you told me he would be. I have been making excuses for you. I have run out of them.',
    plain: 'You said Boran would go free. He is not free. I do not know how to follow someone whose word I have to check.',
    cold: 'They took Boran hostage when he was nine. You used him to get my men, and you made him a hostage again.',
  },
  joined: {
    warm: 'It is settled, then. I give up the throne, and you have my men and me. I think we could be good at this together.',
    plain: 'I have told my generals that we are with you now. Some of them argued. I said it was my choice, and it was.',
    cold: 'I have given up the throne. My men will do what I said they would do. Do not ask me to be glad.',
  },
  waiting: {
    warm: 'Nothing stands between you and Boran now. You can open that door. Please do it soon, and tell him that I asked.',
    plain: 'You can free Boran now. You gave me your word on it, and I am asking you to remember.',
    cold: 'You could free Boran today. Every day that you do not, I think about what your word is worth.',
  },
  turned: {
    warm: 'I have been slow to write, and I am sorry. I would like to hear from you, {name}. About anything. Not only the war.',
    plain: 'I think we should keep our letters simple for now. I will tell you what I need, and you tell me what you need.',
    cold: 'I will keep this short from now on. I used to tell you everything. I do not think that was wise.',
  },
};

/** Twenty-seven. Exact and polite. She ran the accounts, and counts when she is hurt. */
const LIVARA: Voice = {
  beaten: {
    warm: 'You won {at}, and you won it well. I have gone through the day from start to finish, {name}, and found every place where I helped you. There will be fewer next time.',
    plain: 'I have the count from the fighting {at}. It favors you. I do not argue with a count.',
    cold: 'The losses {at} have been entered. They stand beside your name, which is the only place it still appears in my papers.',
  },
  spared: {
    warm: 'You could have finished us {at}, and you sent my people home instead. I had not allowed for that, {name}. I am glad to be wrong.',
    plain: 'You let my men go {at}. I asked each officer twice, because I did not believe the first report. Thank you.',
    cold: 'My men have come home. They tell me that I should thank you. Please consider it done.',
  },
  sacked: {
    warm: 'I read the report from {place} and put it away, and then I read it again. This is not like you, {name}. Tell me what happened before I have to believe it.',
    plain: 'I have a list of what we lost in {place}. It is long. What I do not have is a reason, and I would like one.',
    cold: 'What your men did in {place} will take years to put right. I have worked it out. Clearly nobody on your side did.',
  },
  promised: {
    warm: `We agreed on a treaty with ${ALMADENA}, {name}, and no conquest. They are my mother's people. I am holding you to it, gladly.`,
    plain: `For the record: I gave up the throne, and you make a treaty with ${ALMADENA} instead of a conquest. I have kept a copy.`,
    cold: `A treaty with ${ALMADENA}, and no conquest. I wrote down your words as you said them, because I thought that I might need them.`,
  },
  kept: {
    warm: `There is a treaty with ${ALMADENA}. I checked every line of it, {name}, and then I simply sat and looked at it. Thank you.`,
    plain: `The treaty with ${ALMADENA} stands. You said that you would do it, and it is done. That is rarer than people think.`,
    cold: `The treaty with ${ALMADENA} is in order. You kept your word on this. I say so because it is true.`,
  },
  broken: {
    warm: `There was to be a treaty with ${ALMADENA}, {name}. I have looked for a way to read this that is not a broken promise. I cannot find one.`,
    plain: `You promised me a treaty with ${ALMADENA}. I gave up a throne for that sentence.`,
    cold: `I have your words about ${ALMADENA} in front of me. I wanted to see whether I had misread them. I had not.`,
  },
  joined: {
    warm: 'I have given up the throne, {name}, and it was easier than I expected. Show me your accounts some time. I suspect that they need me.',
    plain: 'I give up my claim. My men are counted and ready, and we will do as agreed.',
    cold: 'I have given up the throne, as agreed. You will find everything in order. You will not find me at your table.',
  },
  waiting: {
    warm: `You have a truce with ${ALMADENA}, {name}. A small reminder, and I hope you do not need it: you promised me that it would be a treaty.`,
    plain: `The truce with ${ALMADENA} holds, so the treaty can be made. I was promised one. Please tell me when.`,
    cold: `Nothing prevents a treaty with ${ALMADENA} any longer. I have stopped asking when. I am now asking whether.`,
  },
  turned: {
    warm: 'I have been formal with you, {name}, and I would like to stop. Write to me as you used to. I miss it more than I would tell our brother.',
    plain: 'I think it is best that we keep to business for now, {name}. I will be exact, and I will be fair.',
    cold: 'I will write when there is something to report. You need not reply.',
  },
};

/** Thirty-four. Short, dry, a sailor. Says that he does not care, mostly about what he cares for. */
const CASSOR: Voice = {
  beaten: {
    warm: 'You had me {at}. Good. I would hate to lose to somebody who was no use. Next time bring more men.',
    plain: 'You won {at}. I have had worse days at sea. I am still here.',
    cold: 'You won {at}. Now they can say that the foreigner lost to a real heir. Enjoy it.',
  },
  spared: {
    warm: 'You let my men go {at}. I know captains who would not have. I will not say thank you twice, so keep this one.',
    plain: `You let us walk {at}. I do not know what you want for it. In ${AQUILAR} somebody always wants something.`,
    cold: `You let us go {at}. Do not take me for grateful. I grew up on the kindness of ${AQUILAR}, and I know what it weighs.`,
  },
  sacked: {
    warm: 'They tell me that you took {place}. I did not think I would ever see your hand in a thing like that, {kin}.',
    plain: 'So your men are in {place}. What did those people do to you?',
    cold: 'You marched into {place} like a raider. And I am the one they call a foreigner.',
  },
  promised: {
    warm: 'You said that you would strike the ruling. I have told everybody for years that I do not care about it. Do not tell them that I asked, {kin}.',
    plain: "You strike the ruling on my parents' marriage, and I give up the throne. That was the bargain. I have done my part of it.",
    cold: `You strike the ruling, or I was a fool to lay down my claim. They have called me many things in ${AQUILAR}. Not that one, yet.`,
  },
  kept: {
    warm: 'It is struck. I went to tell somebody, and then I could not say it out loud. Thank you, {kin}.',
    plain: `The ruling is gone. My parents were married, and ${AQUILAR} says so. You did that. I will remember it.`,
    cold: "The ruling is struck. It does not make us friends. It makes me my father's son, and that was the bargain.",
  },
  broken: {
    warm: 'The ruling still stands, {kin}. I told my captains that you were different. Now I have to tell them something else.',
    plain: 'You said that you would strike the ruling. It still stands. I knew better, and I said yes anyway. That part is my fault.',
    cold: 'The council erased me once. You promised to undo it, and then you did it again.',
  },
  joined: {
    warm: 'The throne is yours, then, and you have me beside you. My captains will grumble. Let them. I have followed worse than you, {kin}.',
    plain: 'I have given up the throne. My captains are with you because I told them to be. Give me something to do.',
    cold: 'I gave up the throne. I did not give up my eyes. I will fight where I said I would, and I will be watching you.',
  },
  waiting: {
    warm: `Not that I care about ${AQUILAR}. But you could strike that ruling now, and if you did I would not complain.`,
    plain: 'You can strike the ruling now. I am patient at sea. I am less patient on land.',
    cold: `You could strike the ruling today, and it still stands. I grew up waiting for ${AQUILAR} to change its mind. I will not do it twice.`,
  },
  turned: {
    warm: 'I have been short with you. It is a habit, not a judgment. When this is over I will show you the yards in the Bay, and where I learned to swear.',
    plain: 'No jokes and no insults this time. Say what you want, and I will say whether you can have it.',
    cold: 'I thought that one of you might be different. Write to me when you need something. That is what the family does.',
  },
};
/** When he has broken his word to them, and it was no promise made on the field but a treaty. */
export const TREATY_BROKEN: Readonly<Record<HeirId, Readonly<Record<Written, string>>>> = {
  tavian: {
    warm: 'We had a treaty, {name}. I told everyone that it would hold, because it was yours. I do not know what to tell them now.',
    plain: 'You broke our treaty. I would have liked to hear it from you first.',
    cold: 'I believed you when you signed. I was warned not to. I will listen to them next time.',
  },
  livara: {
    warm: 'I have our treaty here, {name}, and it does not say what you have just done. I would like to think that there is a reason.',
    plain: 'The treaty between us is broken, and not by me. I am putting that in writing, since writing is what I have left of it.',
    cold: 'I have filed our treaty with the other things that are no longer true.',
  },
  cassor: {
    warm: 'I have sailed with liars, {kin}, and you were never one of them. So tell me what happened to our treaty.',
    plain: 'You broke the treaty. Fine. Now I know how long your word keeps.',
    cold: 'They told me never to trust a paper from the family. I have been told worse things, and few that were truer.',
  },
};
export const LETTERS: Readonly<Record<HeirId, Voice>> = { tavian: TAVIAN, livara: LIVARA, cassor: CASSOR };

/** What comes from one who no longer writes. Told, not written by them. */
export const SILENCE: Readonly<Record<HeirId, string>> = {
  tavian: 'A folded page with his seal. One line was begun and struck out.',
  livara: 'A page with the date in her hand, and nothing under it.',
  cassor: 'No page. Only his seal, broken in two.',
};

/** What he promises, to read after "You promise to" and "You promised to". */
export const VOWS: Readonly<Record<Vow, string>> = {
  ruling: "strike the council's ruling that the marriage of his parents did not count. It erased him from the family",
  treaty: `make a treaty with ${ALMADENA}, her mother's people, and not conquer them`,
  boran: 'free Boran, his best friend, who has been a hostage in the capital since he was nine',
};

const SHE: ReadonlySet<HeirId> = new Set<HeirId>(['livara']);
/** he, him, his. */
export const pronouns = (h: HeirId): { readonly he: string; readonly him: string; readonly his: string } => (SHE.has(h) ? { he: 'she', him: 'her', his: 'her' } : { he: 'he', him: 'him', his: 'his' });
export const capital = (t: string): string => t[0]!.toUpperCase() + t.slice(1);

/** How they write to him now, in a word. Nothing on the screen says why, or how near they are to another (Eric, Dec 28). */
export function toneWords(from: HeirId, tone: Tone): string {
  const He = capital(pronouns(from).he);
  return { warm: `${He} writes warmly.`, plain: `${He} writes plainly.`, cold: `${He} writes coldly.`, silent: `${He} no longer writes to you.` }[tone];
}

/** What it is about, over the letter, in plain words. Empty for one that only sounds different. */
function aboutWords(x: Letter, at: string, place: string): string {
  const { he, him } = pronouns(x.from);
  return {
    beaten: `You beat ${him} ${at}`, spared: `You let ${him} go ${at}`, sacked: `Your men took ${place}`, promised: `${capital(he)} reminds you of your promise`, kept: `You kept your promise to ${him}`,
    broken: x.vow ? `You broke your promise to ${him}` : `You broke your word to ${him}`, joined: `${capital(he)} gave up the throne for you`, waiting: `You can keep your promise to ${him} now`, turned: '',
  }[x.about];
}

/** A letter as the window shows it. Without a `hail` it is told and not written. */
export interface Reading { readonly about: string; readonly hail?: string; readonly body: string; readonly name?: string }
/** `to`: the heir he plays. `place`: the name of the place it speaks of, when he knows it. */
export function readLetter(x: Letter, to: HeirId, place?: string): Reading {
  const at = place ? `at ${place}` : 'in the field', there = place ?? 'that place', about = aboutWords(x, at, there);
  if (x.tone === 'silent') return { about, body: SILENCE[x.from] };
  const kin = SHE.has(to) ? 'sister' : 'brother', said: Readonly<Record<string, string>> = { name: HEIR_NAMES[to], kin, Kin: capital(kin), at, place: there };
  const fill = (t: string): string => t.replace(/\{(\w+)\}/g, (_, k: string) => said[k] ?? ''), [hail, name] = FRAME[x.from][x.tone];
  return { about, hail: fill(hail), body: fill((x.about === 'broken' && !x.vow ? TREATY_BROKEN[x.from] : LETTERS[x.from][x.about])[x.tone]), name };
}
