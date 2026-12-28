// A sea battle of a campaign, played (#379, step 3). The campaign gives a setup and hears how it ended; it knows nothing else of what is in
// here. It opens and closes as a battle on land does (`startBattleView`), so the campaign can treat both alike.
import type { SeaBattleResult, SeaBattleSetup, SeaForce } from '../../shared/naval';
import { FACTION_NAMES } from '../../shared/campaign';
import { forces, fromCampaign, sails, toCampaign, type Navy } from '../../naval';
import { createEngine } from '../scene/scene';
import { h } from '../../ui/aar/dom';
import { mark } from '../../ui/tip';
import { Game, HOW, openPage } from './index';
import { sign } from './signs';

export interface SeaBattleCalls {
  /** The Menu button, and Escape when there is nothing left to let go of. */ menu(): void;
  /** The battle is decided. Called once, in the very step, before anything more can happen on the water. */ decided(result: SeaBattleResult): void;
  /** The player has read the results. */ leave(): void;
}
export interface SeaBattleView {
  /** Stop drawing, the battle and input, and hide, while a menu covers it. */ pause(on: boolean): void;
  /** Take the battle off the page and free it. */ close(): void;
}

const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** One side on the first card: who it is, and every squadron with what is left of its hull. */
function side(f: SeaForce, mine: boolean): HTMLElement {
  return h('div', { class: 'force' }, h('b', { text: `${mine ? 'You' : 'Enemy'}: ${FACTION_NAMES[f.faction]}` }), h('small', { text: upper(f.name) }), h('ul', {}, ...f.squadrons.map(s => {
    const left = Math.ceil(s.hull), tip = `${s.name}\t${left >= 100 ? 'Whole.' : `${left} of 100 left of its hull.`}${sails({ hull: s.hull }, { to: 0, force: 1 }) ? '' : ' Its masts are gone, so it can only row.'}`;
    return h('li', { 'data-tip': tip, 'aria-label': tip.replace('\t', ': ') }, sign(s.t as Navy, f.faction), h('u', { style: `--h:${left}%` }));
  })));
}

export async function startSeaBattle(setup: SeaBattleSetup, on: SeaBattleCalls): Promise<SeaBattleView> {
  const plan = fromCampaign(setup), [mine, theirs] = forces(setup), page = openPage(); let open = true, covered = false; // a setup that makes no sense fails before anything is on the page
  page.root.classList.add('campaign');
  const free = (): void => { open = false; page.root.remove(); };
  try {
    const engine = createEngine(page.canvas);
    try {
      const game = new Game(engine, page.canvas, page.over, page.ui, {
        setup: plan, owners: [mine.faction, theirs.faction], names: mine.squadrons.map(s => s.name), first: ['Menu', () => on.menu()], menu: () => on.menu(),
        decided: b => on.decided(toCampaign(setup, b)),
        last: () => [h('span'), h('button', { type: 'button', class: 'on go', text: 'Back to the map', onclick: () => on.leave() })],
        card: begin => h('div', { class: 'nset panel', role: 'dialog', 'aria-label': 'Sea battle' }, h('header', {}, h('h1', { text: 'Sea battle' }), mark(HOW)), h('p', { text: `${upper(setup.where)}.` }), h('div', { class: 'forces' }, side(mine, true), side(theirs, false)),
          h('div', { class: 'foot' }, h('span'), h('button', { type: 'button', class: 'on go', text: 'Begin battle', onclick: begin }))),
      });
      return {
        pause: to => { if (!open || to === covered) return; covered = to; page.root.style.visibility = to ? 'hidden' : ''; page.root.inert = to; game.cover(to); },
        close: () => { if (!open) return; game.close(); delete (window as unknown as { __naval?: unknown }).__naval; engine.dispose(); free(); },
      };
    } catch (e) { engine.dispose(); throw e; }
  } catch (e) { free(); throw e; }
}
