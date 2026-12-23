// The campaign on the map (issue #253). The screens at /play call openCampaign() with a new or loaded
// campaign. It shows the state, gives the player's orders to the engine in src/campaign/ and never works
// out a rule itself.
//
//   turns.ts    the course of play: orders, saves, into a battle and out again (no 3D, tested)
//   armies.ts   the armies on the map: picking, looking at a way, walking what the engine says was walked
//   hud.ts      the bar with Menu, the news, the card when two armies meet
//   seen.ts     the armies as the player sees them: everything drawn or said goes through here (#280)
//   film.ts     what is shown after an order, in which order
//   roster.ts   an army's unit cards, its tag, and the words for another faction's army
//   aim.ts      whether an army may attack another, and whether that one would stand
//   fight.ts    the pending battle as the battle view wants it (tested)
//   names.ts    keeps the names of towns he has not found out of the engine's sentences
//   outcome.ts  what a battle did to the armies (tested)
//
// The map and the battle are never open together: each is freed before the other opens, so a phone has to
// hold only one. The decoded map files are kept until the campaign closes, so coming back is quick.
//
// The briefing card and the after-battle survey (src/ui/aar/) belong to the sandbox: they ask about a
// build, not about a campaign, so a campaign battle does not open them.
import { createCampaign } from '../../campaign';
import type { CampaignApi, CampaignEvent, CampaignHost, CampaignState, CampaignView, CampaignWorld, NewCampaign, OpenCampaign } from '../../shared/campaign';
import type { FactionCode, RegionsFile } from '../../shared/hexmap';
import { h } from '../../ui/aar/dom';
import type { BattleView } from '../index';
import { loadMapFiles, openMap, type MapFiles, type MapPlace, type MapView } from '../map';
import { closeBattlePage } from '../page';
import { CampaignArmies } from './armies';
import { meeting, setupOf } from './fight';
import { CampaignHud } from './hud';
import type { BattleResult } from './outcome';
import { veiler } from './names';
import { look } from './seen';
import { Turns, type PlayerOrder, type Table } from './turns';

/** How far the camera stands off when a campaign opens, km. On a phone near enough that towns and mines are drawn. */
const OPEN_KM = 420, OPEN_KM_SMALL = 370;
const COVER = 'position:absolute;inset:0;z-index:5;display:flex;align-items:center;justify-content:center;background:var(--coin,#1a120c);color:var(--gold,#e0a93a);font:600 20px Cinzel,Georgia,serif';

function worldOf(f: MapFiles): CampaignWorld {
  const { movement, settlementsFile: settlements, surveyFiles: { resources } } = f;
  if (!movement || !settlements || !resources) throw new Error('This build of the game has no campaign map.');
  return { grid: f.networkGrid, terrain: f.networkTerrain, regions: f.network.regions, roads: f.network.roads, rivers: f.network.riverHexes, movement, settlements, resources };
}
/** The regions file with the owners of the campaign in it. */
const heldBy = (f: RegionsFile, owner: Readonly<Record<string, FactionCode>>): RegionsFile => ({ ...f, regions: f.regions.map(r => ({ ...r, faction: owner[r.id] ?? r.faction })) });

export const openCampaign: OpenCampaign = async (root, start, host) => {
  const files = await loadMapFiles().catch((e: unknown) => { console.warn(e); throw new Error('The map files could not be loaded. Check the signal and try again.'); });
  const api = createCampaign(worldOf(files)), game = new OpenGame(root, host, files, api, 'turn' in start ? start : api.newGame(start satisfies NewCampaign));
  try { await game.open(); } catch (e) { game.close(); throw e; }
  return game;
};

class OpenGame implements CampaignView, Table {
  private readonly turns: Turns;
  private map: MapView | null = null;
  private armies: CampaignArmies | null = null;
  private hud: CampaignHud | null = null;
  private battle: BattleView | null = null;
  /** Between the map and a battle, when neither is open. */
  private cover: HTMLElement | null = null;
  private place: MapPlace | null = null;
  private regions: CampaignState['regions'];
  private leave: (() => void) | null = null;
  private paused = false;
  private closed = false;
  private readonly end = new AbortController();

  constructor(private readonly root: HTMLElement, private readonly host: CampaignHost, private readonly files: MapFiles, private readonly api: CampaignApi, s: CampaignState) {
    this.turns = new Turns(api, host, this, s);
    this.regions = s.regions;
    root.style.isolation = 'isolate'; // nothing in here may rise over the menu that covers it
    window.addEventListener('keydown', e => this.key(e), { signal: this.end.signal });
  }

  /** Opens the map, and the card at once when the save stands at a battle. */
  async open(): Promise<void> {
    await this.openTheMap();
    void this.turns.start();
    if (this.closed) return;
    this.handle();
  }
  /**
   * `__campaign`, for the QA scripts. The page is public, so what a player can open in the browser's console
   * follows the fog too: the armies he sees and no more. The whole state is there only in the dev server and
   * in a build made with `npx vite build --mode qa`.
   */
  private handle(): void {
    const armies = () => this.armies?.qa ?? null, state = () => this.state(); // no armies on a map while a battle is open
    const seen = () => { const { turn, player, won, lost, battle } = state(); return { turn, player, won, lost, battle: !!battle, armies: look(this.api, state()) }; };
    const handle = {
      seen, get armies() { return armies(); }, give: (o: PlayerOrder) => this.turns.give(o),
      get open() { return { map: '__map' in window, battle: '__battle' in window }; },
      ...(import.meta.env.MODE !== 'production' && { state, api: this.api }),
    };
    (window as unknown as { __campaign: unknown }).__campaign = handle;
  }

  // ---- what the screens ask ----

  state(): CampaignState { return this.turns.state; }
  canSave(): boolean { return !this.turns.fighting; }
  pause(on: boolean): void { this.paused = on; this.map?.pause(on); this.battle?.pause(on); }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.turns.close();
    this.end.abort();
    this.leave?.();
    this.shutMap();
    this.shutBattle();
    delete (window as unknown as { __campaign?: unknown }).__campaign;
    this.root.replaceChildren();
  }

  private key(e: KeyboardEvent): void {
    // In a battle its own keys work, and Escape asks for the menu there (input/keyboard.ts).
    if (this.paused || !this.map || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement | null)?.tagName ?? '')) return;
    const a = this.armies;
    if (e.key === 'Escape') { if (a?.picked && !a.walking) a.select(null); else this.host.menu(); }
    else if (a?.walking && (e.key === ' ' || e.key === 'Enter')) a.skip();
    else if (e.key === 'n' || e.key === 'N') a?.next();
    else return;
    e.preventDefault();
  }

  // ---- the map ----

  private async openTheMap(): Promise<void> {
    const s = this.state(), mine = look(this.api, s).find(a => a.mine), seat = this.files.network.regions.regions.find(r => r.seat && r.faction === s.player);
    const map = await openMap({
      host: this.root, files: this.files, regions: heldBy(this.files.network.regions, this.regions),
      armies: i => {
        const armies = this.armies = new CampaignArmies(i, this.api, {
          state: () => this.state(),
          march: (army, to) => { void this.turns.give({ kind: 'march', army, to }); },
          halt: army => { void this.turns.give({ kind: 'halt', army }); },
          endTurn: () => { void this.turns.give({ kind: 'endTurn' }); },
          tell: e => this.hud?.tell(e),
        }, veiler(this.files.settlementsFile!.towns, this.files.network.regions.regions));
        this.hud = new CampaignHud({ root: i.root, small: i.small, menu: () => this.host.menu(), veil: armies.veil, goTo: hex => { const [x, z] = armies.ground.net.centre(hex); i.camera.panBy(x - i.camera.tx, z - i.camera.tz); } });
        this.hud.setState(s);
        const at = s.battle?.hex ?? mine?.hex ?? seat?.hex, [x, z] = at ? armies.ground.net.centre(at) : [0, 0];
        this.place ??= { x, z, dist: i.small ? OPEN_KM_SMALL : OPEN_KM };
        return armies;
      },
      view: () => this.place!,
    });
    if (this.closed) { map.close(); return; }
    this.map = map;
    this.cover?.remove(); this.cover = null;
    if (this.paused) map.pause(true);
  }
  private shutMap(): void {
    const c = this.map?.camera;
    if (c) this.place = { x: c.tx, z: c.tz, dist: c.dist };
    this.hud?.close(); this.hud = null;
    this.map?.close(); this.map = null;
    this.armies = null;
  }
  private shutBattle(): void { this.battle?.close(); this.battle = null; closeBattlePage(); }
  private wait(text: string): void { this.cover?.remove(); this.cover = h('div', { role: 'status', style: COVER, text }); this.root.append(this.cover); }

  // ---- the course of play ----

  async show(events: readonly CampaignEvent[], after: CampaignState): Promise<void> {
    if (!this.armies || !this.hud) return;
    this.hud.clear();
    this.hud.setState(after);
    await this.armies.play(events, after);
    if (after.regions !== this.regions && this.map) { this.regions = after.regions; this.map.setRegions(heldBy(this.files.network.regions, after.regions)); }
  }
  refuse(reason: string): void { this.hud?.refuse(reason); }
  ready(): void { /* The map shows the state already. */ }

  meet(s: CampaignState): Promise<void> {
    const m = meeting(this.api, s);
    if (!this.hud || !this.armies || !s.battle || !m) return Promise.reject(new Error('there is no battle to show, or no map to show it on'));
    this.armies.select(null);
    return this.hud.meet(m, this.armies.ground.words.place(s.battle.hex));
  }

  async fight(s: CampaignState): Promise<BattleResult | null> {
    const place = this.armies!.ground.words.place(s.battle!.hex);
    this.shutMap();
    this.wait('Taking the field');
    try {
      let result: BattleResult | null = null;
      const { startBattleView } = await import('../index');
      if (this.closed) return null;
      await new Promise<void>((leave, fail) => {
        this.leave = leave; // the campaign may be closed meanwhile
        startBattleView(setupOf(this.api, s, place, {
          menu: () => this.host.menu(),
          decided: r => { result = r; },
          leave,
        })).then(view => { if (this.closed) { view.close(); return; } this.battle = view; if (this.paused) view.pause(true); }, fail);
      });
      return this.closed ? null : result;
    } finally {
      this.leave = null;
      this.shutBattle();
      if (!this.closed) { this.wait('Back to the map'); await this.openTheMap(); }
    }
  }
}
