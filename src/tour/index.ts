// The highlight reel (#441), at /tour: six stages of the real game for people who do not know it (Eric, Jan 1: "They can interact with each stage in a
// minor way but it doesn't save as a game"). The stage is a frame with the game in it (scene.ts), and below it is a bar with what to try and the way on.
// A frame, because the map and the battles each want the whole window and a clean end: when the frame goes, all of it is gone.
import almadena from '../../assets/paintings/land-almadena.webp';
import aquilar from '../../assets/paintings/land-aquilar.webp';
import gabriel from '../../assets/paintings/gabriel.webp';
import morivik from '../../assets/paintings/land-morivik.webp';
import ridge from '../../assets/paintings/ridge.webp';
import lit from '../../assets/paintings/ridge-lit.webp';
import tallas from '../../assets/paintings/land-tallas.webp';
import { dress } from '../screens/look';
import { FACTION_NAMES, GAME_NAME } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import '../screens/screens.css';
import '../ui/fire.css';
import '../screens/firelight.css';
import './tour.css';
import { startScene, type Handle } from './scene';
import { PREMISE, STAGES, type Act, type SceneName, type Stage } from './stages';

const PICTURES: Readonly<Record<string, string>> = { land: ridge, campaign: aquilar, supply: almadena, city: gabriel, battle: tallas, sea: morivik };
const LANDS = { valley: aquilar, southland: almadena, cascadia: morivik, basin: tallas } as const;
const SCENES: readonly SceneName[] = ['map', 'field', 'walls', 'sea'];

export async function startTour(): Promise<void> {
  const scene = SCENES.find(s => s === new URLSearchParams(location.search).get('scene'));
  if (scene) return startScene(scene);
  const root = h('div', { class: 'sierra reel' }); dress(root); document.body.append(root); document.title = `${GAME_NAME}: highlights`;
  root.addEventListener('touchstart', () => undefined, { passive: true });
  new Reel(root);
}

class Reel {
  private readonly stage = h('div', { class: 'stage' });
  private readonly bar = h('div', { class: 'tries' });
  private readonly card = h('div', { class: 'cover' });
  private frame: HTMLIFrameElement | null = null;
  private scene: SceneName | null = null;
  /** Counts what was opened, so that a frame that is ready late does not touch a newer stage. */
  private turn = 0;
  private at = -1;
  constructor(private readonly root: HTMLElement) {
    root.append(this.stage, this.bar, this.card);
    addEventListener('hashchange', () => this.read()); this.read();
  }
  /** `#city` opens that stage, so a link can lead to it, and the browser's Back button goes one stage back. */
  private read(): void { const id = location.hash.slice(1), i = STAGES.findIndex(s => s.id === id); if (i >= 0) this.open(i); else if (id === 'end') this.end(); else if (id === 'premise') this.premise(); else this.start(); }
  private go(i: number): void { location.hash = STAGES[i]?.id ?? 'end'; }

  private cover(picture: string, ...inside: (Node | false)[]): void {
    this.card.classList.remove('premise'); this.card.classList.toggle('fires', picture === ridge || picture === lit); this.card.style.setProperty('--pic', `url("${picture}")`); this.card.replaceChildren(h('div', { class: 'words' }, ...inside)); this.card.hidden = false;
    this.stage.inert = this.bar.inert = true; this.card.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }
  private title(text: string): HTMLElement { return h('h1', { tabindex: '-1', text }); }
  /** All stages by name, to jump to one. */
  private list(now = -1): HTMLElement { return h('nav', { class: 'list', 'aria-label': 'Stages' }, ...STAGES.map((s, i) => h('button', { type: 'button', class: i === now ? 'on' : '', 'aria-current': i === now && 'step', text: s.name, onclick: () => this.go(i) }))); }

  private start(): void {
    this.at = -1; this.close();
    this.cover(ridge, this.title(GAME_NAME), h('p', { class: 'lead', text: 'A strategy game of empires in the American West, with the economy of Rome and the land as it really is.' }),
      h('p', { text: 'Six short stages from the game as it stands today. Each one is the real thing and you can play with it. Nothing is saved.' }), h('div', { class: 'row' }, h('button', { type: 'button', class: 'main', text: 'Start', onclick: () => { location.hash = 'premise'; } })), this.list(), h('p', { class: 'turn', text: 'Turn your phone sideways.' }));
  }
  /** What the game is about, before the first stage. */
  private premise(): void {
    this.at = -1; this.close();
    this.cover(ridge, this.title(PREMISE.asks), h('p', { class: 'lead', text: PREMISE.says }),
      h('ul', { class: 'peoples' }, ...PREMISE.peoples.map(p => h('li', {}, h('img', { src: LANDS[p.side], alt: '' }), h('h2', { text: FACTION_NAMES[p.side] }), h('p', { class: 'home', text: p.home }), h('p', { text: p.has }), h('p', { class: 'lacks', text: p.lacks })))),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'main', text: 'See the land', onclick: () => this.go(0) }), h('p', { text: PREMISE.ends })));
    this.card.classList.add('premise');
  }
  private end(): void {
    this.at = STAGES.length; this.close();
    this.cover(lit, this.title('That is the game so far'), h('p', { class: 'lead', text: 'Battles on real ground, fleets, cities and supply roads, in one campaign that runs in a browser.' }), h('p', { text: 'Nothing you did here was saved. Go back to any stage and it starts fresh.' }),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'main', text: 'From the start', onclick: () => this.go(0) }), h('a', { class: 'btn', href: '/', text: 'The game itself' })), this.list());
  }

  private close(): void { this.turn++; this.frame?.remove(); this.frame = null; this.scene = null; }
  /** The game in the frame, or null while it loads. */
  private get game(): Handle | null { const t = this.frame?.contentWindow?.__tour; return t && (t.ready || t.failed) ? t : null; }
  private load(scene: SceneName): void {
    this.close(); this.scene = scene;
    this.stage.append(this.frame = h('iframe', { src: `/tour?scene=${scene}`, title: 'The game', allow: 'autoplay; fullscreen' }));
  }
  /** Waits for the frame, then does this, unless another stage was opened meanwhile. */
  private when(ready: (g: Handle) => void): void {
    const mine = this.turn, look = (): void => { if (mine !== this.turn) return; const g = this.game; if (g) ready(g); else setTimeout(look, 120); }; look();
  }

  private open(i: number): void {
    const s = STAGES[i]!; this.at = i;
    // The four stages on the map share one frame, unless the visitor left a battle waiting in it.
    if (this.scene !== s.scene || !this.game || this.game.failed || !this.game.act('none')) this.load(s.scene);
    const see = h('button', { type: 'button', class: 'main', disabled: true, text: 'Opening' });
    this.cover(PICTURES[s.id]!, h('p', { class: 'count', text: `${i + 1} of ${STAGES.length}` }), this.title(s.name), h('p', { class: 'lead', text: s.says }), h('ul', {}, ...s.facts.map(text => h('li', { text }))), h('div', { class: 'row' }, see, h('button', { type: 'button', text: 'Skip', onclick: () => this.go(i + 1) })));
    this.fill(s, i);
    this.when(g => {
      if (g.failed) { see.textContent = 'This stage did not open'; return; }
      see.disabled = false; see.textContent = 'Try it'; see.focus({ preventScroll: true });
      see.addEventListener('click', () => { this.show(); g.begin(); g.done = () => this.go(i + 1); if (s.first !== 'none') g.act(s.first); });
    });
  }
  private show(): void { this.card.hidden = true; this.stage.inert = this.bar.inert = false; this.frame?.focus(); }

  private act(a: Act): void {
    if (a === 'walls' || a === 'field') {
      if (this.scene === a) return;
      this.load(a); const s = STAGES[this.at]!; this.fill(s, this.at, true);
      this.when(g => { this.fill(s, this.at); g.begin(); g.done = () => this.go(this.at + 1); }); return;
    }
    if (!this.game) return;
    if (this.game.act(a)) { this.frame?.focus(); return; }
    // He is in a battle of the campaign, or has lost what this shows. The stage starts fresh.
    this.load(this.scene!); this.when(g => g.act(a));
  }
  private fill(s: Stage, i: number, busy = false): void {
    const tries = s.tries.map(t => (t.act === 'walls' && this.scene === 'walls' ? { text: 'Back to the field', act: 'field' as const } : t));
    this.bar.replaceChildren(h('button', { type: 'button', text: 'Back', onclick: () => (i ? this.go(i - 1) : (location.hash = 'premise')) }), h('p', {}, h('b', { text: s.name }), ' ', h('span', { role: 'status', text: busy ? 'Opening' : s.hint })),
      h('div', { class: 'acts' }, ...tries.map(t => h('button', { type: 'button', disabled: busy, text: t.text, onclick: () => this.act(t.act) }))), h('button', { type: 'button', class: 'main', text: 'Next', onclick: () => this.go(i + 1) }));
  }
}
