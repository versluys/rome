// What the title screen offers, from who is playing. This only decides what is shown: the server checks
// the player list itself on every request.
import type { Me } from '../shared/campaign';

export type Who = Me | { readonly status: 'checking' | 'unavailable'; readonly name?: undefined };
export type Choice = 'continue' | 'new' | 'load' | 'signin' | 'again' | 'players' | 'settings' | 'signout';

const STATUSES: readonly Me['status'][] = ['waiting', 'player', 'admin', 'removed', 'out', 'test'];
/** Anything the server says that is not in the contract counts as no answer. */
export const readWho = (me: Me): Who => (STATUSES.includes(me?.status) ? me : { status: 'unavailable' });

export const mayPlay = (w: Who): boolean => w.status === 'player' || w.status === 'admin' || w.status === 'test';

/** The buttons in order. The first is the one the player most likely wants. */
export function choices(w: Who, hasSave: boolean): readonly Choice[] {
  const play: Choice[] = hasSave ? ['continue', 'new', 'load'] : ['new', 'load'];
  switch (w.status) {
    case 'player': return [...play, 'settings', 'signout'];
    case 'admin': return [...play, 'players', 'settings', 'signout'];
    case 'test': return [...play, 'settings'];
    case 'out': return ['signin', 'settings'];
    case 'waiting': return ['again', 'settings', 'signout'];
    case 'removed': return ['settings', 'signout'];
    case 'unavailable': return ['again', 'settings'];
    case 'checking': return ['settings'];
  }
}

/** Plain lines above the buttons: why the campaign can or cannot be played now. */
export function says(w: Who): readonly string[] {
  switch (w.status) {
    case 'checking': return ['Looking up your sign-in.'];
    case 'out': return [
      'Sign in to start or load a campaign.',
      'The admin sees your name, your email and a summary of your campaign: faction and heir, turn, regions held, battles won and lost, and when you last played. The admin screen never opens a save.',
    ];
    case 'waiting': return [`You are signed in${w.name ? ` as ${w.name}` : ''}, but not let in yet.`, 'The admin sees you on the list. Once you are let in, New game appears here.'];
    case 'removed': return [`You are signed in${w.name ? ` as ${w.name}` : ''}, but this account may not play the campaign.`, 'Any saves you have are kept until the admin deletes them.'];
    case 'unavailable': return ['Sign-in is not available yet, or there is no signal.', 'A campaign needs it. Everything under "Open to everyone" works without it.'];
    case 'test': return ['This is a preview. Saves stay in this browser.'];
    case 'player': case 'admin': return w.name ? [`Signed in as ${w.name}.`] : ['You are signed in.'];
  }
}
