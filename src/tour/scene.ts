// The game inside the frame of the highlight reel (#441): `/tour?scene=map`, `field`, `walls` or `sea`. It opens the same views the game does, from a
// prepared start, and gives the page around it a handle to do what the buttons below the frame say.
import type { CampaignState } from '../shared/campaign';
import type { Act, SceneName } from './stages';

export interface Handle {
  /** The game is on the screen and can be used. */ ready: boolean;
  /** It could not be opened. */ failed: boolean;
  /** False when there is nothing to do it to any more, so the frame has to open anew. */ act(a: Act): boolean;
  /** Takes the first card of a battle away. */ begin(): void;
  /** Set by the page around it: the visitor has finished a battle. */ done?: () => void;
}
declare global { interface Window { __tour?: Handle } }

const press = (q: string): boolean => { const b = document.querySelector<HTMLButtonElement>(q); if (!b || b.disabled) return false; b.click(); return true; };
/** Menus lead out of the scene, to pages an outsider cannot use. */
const hide = (css: string): void => { const s = document.createElement('style'); s.textContent = `${css}{display:none!important}`; document.head.append(s); };

export async function startScene(name: SceneName): Promise<void> {
  const t: Handle = window.__tour = { ready: false, failed: false, act: () => true, begin: () => undefined };
  try { await (name === 'map' ? map(t) : name === 'sea' ? sea(t) : field(t, name === 'walls')); t.ready = true; } catch (e) { t.failed = true; console.error('this stage did not open', e); }
}

const SPOTS: Partial<Record<Act, string>> = { shasta: '-25,2', tahoe: '-12,12', bay: '-27,28', whitney: '-2,25' };
async function map(t: Handle): Promise<void> {
  const [{ App }, { dress }, { MemoryStore, REEL, reelSave }, { default: saved }] = await Promise.all([import('../screens/app'), import('../screens/look'), import('./memory'), import('./campaign.json'), import('../screens/screens.css'), import('../ui/fire.css'), import('../screens/firelight.css'), import('../screens/arsenal.css')]);
  const root = document.createElement('div'); root.className = 'sierra'; dress(root); root.addEventListener('touchstart', () => undefined, { passive: true }); document.body.append(root);
  const state = saved as unknown as CampaignState, game = await new App(root, new MemoryStore(reelSave(state))).showcase(REEL);
  const theirs = (s: CampaignState) => s.armies.find(a => a.faction === 'basin' && /Nikandros/.test(a.name)), hers = (s: CampaignState) => s.armies.find(a => a.faction === s.player && /Livara/.test(a.name));
  hide('#battle #restart,.nbar>button:first-child'); // and in the battles he fights from here
  for (const b of root.querySelectorAll<HTMLElement>('#mapRoot button')) if (b.textContent?.trim() === 'Menu') b.hidden = true;
  t.act = a => {
    const v = game.view(), s = v?.state();
    if (!v || !s || !v.canSave() || s.battle || s.seaBattle) return false; // he is in a battle, or about to be
    const go = (hex: string | undefined): boolean => { if (!hex) return false; game.map(); v.showHex?.(hex); return true; };
    switch (a) {
      case 'chain': game.house.arsenal(); return true;
      case 'city': if (s.regions.gabriel !== s.player) return false; game.house.open('capital:gabriel'); return true;
      case 'streets': return go([...v.books.places().values()].find(p => p.id === 'capital:gabriel')?.hex);
      case 'caravan': return go([...(v.books.trade?.caravans().values() ?? [])].sort((x, y) => (y.load?.tin ?? 0) - (x.load?.tin ?? 0))[0]?.hex);
      case 'enemy': return go(theirs(s)?.hex);
      case 'army': { const x = hers(s); if (!x) return false; game.map(); v.showForce?.({ kind: 'army', id: x.id, hex: x.hex }); return true; }
      default: return SPOTS[a] === undefined || go(SPOTS[a]);
    }
  };
}

async function field(t: Handle, walls: boolean): Promise<void> {
  const [{ startBattleView }, { SIM }, { FACTION_NAMES }, land, siege] = await Promise.all([import('../render'), import('../sim'), import('../shared/campaign'), import('../render/land/site'), import('../render/siege/setup')]);
  const site = walls ? null : await import('../render/field/files').then(f => f.loadFields()).then(l => land.siteOfField(l.fields.find(f => f.id === 'sutter-buttes')!)).catch(() => null);
  const [a, b] = walls ? siege.siegeArmies() : SIM.ARMIES, names = [FACTION_NAMES.valley, FACTION_NAMES.cascadia] as const, men = (x: typeof a) => `${x!.units.reduce((n, u) => n + SIM.TYPES[u.t]!.men, 0)} men`;
  /** In the field they stand closer than in the game, so that a visitor sees them meet. */
  const near = (x: NonNullable<typeof a>, name: string) => ({ ...x, name, ...(!walls && { units: x.units.map(u => ({ ...u, z: Math.sign(u.z) * (Math.abs(u.z) - 45) })) }) });
  const armies = [near(a!, names[0]), near(b!, names[1])] as const, over = (): void => t.done?.();
  await startBattleView({
    me: 0, factions: ['valley', 'cascadia'], names, site,
    config: () => ({ seed: 7, armies, ...(walls && { walls: siege.CITY_WALLS, siege: siege.specOf({ side: 0, ram: true, roof: true, trial: false }) }) }),
    campaign: { title: walls ? 'Storm a city' : 'Battle under the Buttes', warning: '', help: 'Break them, or make them run.', menu: () => undefined, decided: () => undefined, leave: over, sides: [{ who: [{ name: names[0], men: men(a) }], stand: 'Yours.' }, { who: [{ name: names[1], men: men(b) }], stand: walls ? 'Holds the wall.' : 'The computer leads them.' }] },
  });
  hide('#battle #restart,#battle #bSetup'); document.getElementById('bAgain')!.textContent = 'Go on';
  t.begin = () => { press('#bBegin'); };
  t.act = a => {
    if (a === 'ranks') { press('#oNone'); (document.querySelectorAll<HTMLElement>('#cards .card')[3])?.click(); press('#oFpv'); return true; }
    if (a === 'captain') { press('#oAll'); press('#oAuto'); }
    return true;
  };
}

async function sea(t: Handle): Promise<void> {
  const { startSeaBattle } = await import('../render/naval/campaign'), ship = (id: number, type: string, name: string) => ({ id, t: type, name, hull: 100, ships: 3 });
  await startSeaBattle({ seed: 4, player: 0, where: 'off the Golden Gate', sides: [
    { faction: 'valley', name: 'Aquilar fleet', squadrons: [ship(1, 'span', 'First Span'), ship(2, 'sunbeak', 'First Sunbeak'), ship(3, 'fin', 'First Fin')] },
    { faction: 'cascadia', name: 'Morivik fleet', squadrons: [ship(4, 'fin', 'Grey Fin'), ship(5, 'fin', 'Black Fin'), ship(6, 'span', 'River Span')] }] },
  { menu: () => undefined, decided: () => undefined, leave: () => t.done?.() });
  hide('.nbar>button:first-child');
  const end = document.querySelector('.nui'); // the last button speaks of a map, and there is none here
  if (end) new MutationObserver(() => { for (const b of end.querySelectorAll('button')) if (b.textContent === 'Back to the map') b.textContent = 'Go on'; }).observe(end, { childList: true, subtree: true });
  t.begin = () => { press('.nset .go'); press('.nbar button[aria-label=Speed]'); }; // twice as fast: they meet within a minute
  t.act = a => a !== 'pick' || press('.ncard');
}
