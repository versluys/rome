// The sound button under the clock and the small panel it opens: one mute, and a volume each
// for effects, music and voices, then a line that says how sound stands with a button to test it. On a phone that can do it, also "Play on silent". It builds its own elements and styles, so index.html does not change.
// On the campaign map the button stands in the bar at the top, after its other buttons, and the panel drops from it.
// It keeps clear of every battle control at 1440 x 900 and 844 x 390: the battle log owns the left
// edge, the minimap the right edge lower down. On a phone the open panel therefore stands to the left
// of the minimap, and in first person it drops below the "Exit first person" bar.
import { offerOverSilent } from './device';
import type { SoundEngine } from './engine';
import { BUSES, type Bus, type SoundSettings } from './settings';

const CSS = `
#snd{position:fixed;right:max(8px,env(safe-area-inset-right));top:66px;z-index:2}
#sndBtn{width:40px;height:40px;padding:0;display:flex;align-items:center;justify-content:center}
#sndBtn svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#sndBtn .x{display:none}#sndBtn.off .x{display:inline}#sndBtn.off .w{display:none}#sndBtn.off{color:var(--mute)}
#sndBox{position:absolute;top:0;right:0;width:290px;padding:8px 10px 10px}
#sndBox .head{display:flex;gap:8px}#sndMute{flex:1;white-space:nowrap}#sndClose{flex:none;font-size:18px}
/* "Play on silent" shares the first row: a row of its own would push the phone panel onto the unit cards. */
#sndBox.wide{width:324px}#sndBox.wide .head button{padding:0 8px;font-size:13px}#sndSilent{flex:none;white-space:nowrap}
#sndBtn[hidden],#sndBox[hidden],#sndSilent[hidden]{display:none}
#sndBox .row{display:flex;align-items:center;gap:8px;min-height:38px;font-size:15px}
#sndBox .row span{width:4.1em;flex:none}
#sndBox input{flex:1;min-width:0;height:36px;margin:0;accent-color:var(--bronze2);cursor:pointer}
#sndBox .say{display:flex;align-items:center;gap:8px;min-height:40px}
#sndBox p{flex:1;margin:0;font-size:13px;line-height:16px;color:var(--ink)}
#sndTest{flex:none;padding:0 10px;font-size:13px;white-space:nowrap}
@media (orientation:landscape) and (max-height:520px){#sndBox{right:122px;padding:5px 10px 6px}body.fpv #sndBox{top:52px}#sndBox .row{min-height:26px}#sndBox input{height:26px}#sndBox button{min-height:36px}#sndBox .say,#sndBox .say button{min-height:34px}}
/* The map gives every button a size of its own (#mapRoot.play button), so these are said twice as strongly. */
#snd.onmap{position:relative;top:auto!important;right:auto;z-index:auto;flex:none;width:46px;height:46px}
#snd.onmap #sndBtn{width:46px;height:46px;min-width:0;min-height:0;padding:0}
#snd.onmap #sndBox{left:auto;right:0;top:calc(100% + 12px);z-index:6}
#snd.onmap #sndBox button{min-width:36px;padding:0 10px}
@media (max-height:500px){#snd.onmap,#snd.onmap #sndBtn{width:44px;height:44px}}
`;
const NAME: Record<Bus, string> = { fx: 'Effects', music: 'Music', voice: 'Voices' };

export class SoundPanel {
  private readonly note: HTMLParagraphElement;
  private readonly box: HTMLDivElement;
  private engine: SoundEngine | null = null;
  private cues: readonly string[] = [];
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly root: HTMLDivElement;
  private readonly open: (on: boolean) => void;
  private readonly place: () => void;
  private field = 'field';

  /** test: play one sound the way the battle does. */
  constructor(private readonly settings: SoundSettings, test: () => void) {
    const css = document.createElement('style'), root = document.createElement('div');
    css.textContent = CSS; document.head.append(css);
    this.root = root; root.id = 'snd';
    root.innerHTML = `<button id="sndBtn" aria-label="Sound" title="Sound" aria-expanded="false" aria-controls="sndBox"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.500z"/><path class="w" d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/><path class="x" d="M16 9.500l5 5M21 9.500l-5 5"/></svg></button>
      <div id="sndBox" class="panel" role="group" aria-label="Sound" hidden><div class="head"><button id="sndMute"></button><button id="sndSilent" title="Play sound even when the phone's silent switch is on" hidden></button><button id="sndClose" aria-label="Close the sound panel">&#215;</button></div>${BUSES.map(b => `<label class="row"><span>${NAME[b]}</span><input type="range" min="0" max="100" data-bus="${b}"></label>`).join('')}<div class="say"><p aria-live="polite"></p><button id="sndTest">Test sound</button></div></div>`;
    document.body.append(root);
    const btn = root.querySelector<HTMLButtonElement>('#sndBtn')!, mute = root.querySelector<HTMLButtonElement>('#sndMute')!, silent = root.querySelector<HTMLButtonElement>('#sndSilent')!, sliders = [...root.querySelectorAll('input')];
    this.box = root.querySelector<HTMLDivElement>('#sndBox')!; this.note = root.querySelector('p')!;

    const open = this.open = (on: boolean): void => { const offer = offerOverSilent(); silent.hidden = !offer; this.box.classList.toggle('wide', offer); this.box.hidden = !on; btn.hidden = on; btn.setAttribute('aria-expanded', String(on)); clearInterval(this.timer); if (on) { this.say(); this.timer = setInterval(() => this.say(), 300); } };
    btn.onclick = () => open(true);
    root.querySelector<HTMLButtonElement>('#sndClose')!.onclick = () => open(false);
    mute.onclick = () => settings.setMute(!settings.mute);
    root.querySelector<HTMLButtonElement>('#sndTest')!.onclick = () => { test(); this.say(); };
    silent.onclick = () => settings.setOverSilent(!settings.overSilent);
    for (const i of sliders) {
      const b = i.dataset.bus as Bus;
      i.oninput = () => settings.setLevel(b, Number(i.value) / 100);
      // The battle's hotkeys stop while a slider has the focus, so hand it back after a drag.
      i.addEventListener('pointerup', () => i.blur());
    }
    const show = (): void => {
      const m = settings.mute, s = settings.overSilent;
      btn.classList.toggle('off', m); mute.classList.toggle('on', m); mute.textContent = m ? 'Unmute' : 'Mute';
      silent.classList.toggle('on', s); silent.setAttribute('aria-pressed', String(s)); silent.textContent = `Play on silent: ${s ? 'on' : 'off'}`;
      for (const i of sliders) i.value = String(Math.round(settings.level(i.dataset.bus as Bus) * 100));
    };
    settings.onChange(show); show();

    // Stay just under the top bar, which takes two rows on a narrow screen.
    // Each battle of a campaign brings a new one, so it is looked up each time.
    let bar: HTMLElement | null = null;
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => place());
    const place = this.place = (): void => {
      const top = document.getElementById('top'), r = top?.getBoundingClientRect();
      if (top !== bar) { watch?.disconnect(); bar = top; if (top) watch?.observe(top); }
      if (r?.height) root.style.top = `${Math.round(r.bottom + 6)}px`;
    };
    window.addEventListener('resize', place);
  }

  /** The battle or the map is on the screen. `bar`: the part of the page the button goes into. Without one it stays where it is. */
  move(to: 'battle' | 'map', bar?: HTMLElement): void {
    this.root.classList.toggle('onmap', to === 'map'); this.field = to === 'map' ? 'map' : 'field';
    if (bar) bar.append(this.root);
    this.root.hidden = false; this.root.style.display = '';
    this.place(); this.say();
  }
  /** Off the page until somebody wants it again. It is kept, so there is never a second one. */
  away(): void { this.open(false); this.engine = null; this.root.classList.remove('onmap'); this.root.style.display = 'none'; document.body.append(this.root); }

  /** The sound list has loaded. */
  ready(engine: SoundEngine, cues: readonly string[]): void { this.engine = engine; this.cues = cues; engine.onSkip = () => this.say(); this.say(); }

  /** One true sentence about sound, so silence before the armies move is never mistaken for a fault. */
  private say(): void {
    const e = this.engine;
    const t = !e ? 'Loading sounds.' : !this.cues.length ? 'This build has no sounds yet.'
      : e.state === 'none' ? 'This browser will not play sound.'
      : e.skipped.length ? `${e.skipped.length} of ${e.total} sounds did not load on this device.`
      : this.settings.mute ? 'Sound is muted.'
      : e.state === 'waiting' ? `Sound is paused. ${typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches ? 'Tap' : 'Click'} the ${this.field}.`
      : 'Sound is on.';
    if (this.note.textContent !== t) this.note.textContent = t;
  }
}
