// The listening page (issue #242), opened with ?view=listen. It plays the versions the Sound Designer
// made, one at a time, so Eric can pick the best of each, and checks whether his phone plays sound.
// It loads no 3D engine, no sim and no battle code.
import { askOverSilent, canAskOverSilent, followOverSilent, onGesture, openContext } from '../device';
import { loadManifest, urlOf, type Group } from '../manifest';
import { SoundSettings } from '../settings';
import { picksText, type Check, type Heard, type Notes, type Picks } from './picks';
import { Player } from './player';

const CSS = `
body.listenview>*:not(#listenRoot):not(style):not(script){display:none!important}
body.listenview{background:#1c2018}
#listenRoot{position:fixed;inset:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:max(14px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(20px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
#listenRoot .wrap{max-width:1180px;margin:0 auto}
#listenRoot h1{font:700 30px/1.1 "Cinzel",serif;color:var(--bronze2);margin:0}
#listenRoot h2{font:600 18px/1.2 "Cinzel",serif;color:var(--bronze2);margin:0}
#listenRoot p{margin:4px 0 0}
#listenRoot .sub{color:var(--mute);font-size:15px;line-height:1.35}
#listenRoot header{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 18px;margin-bottom:12px}
#listenRoot header p{flex:1 1 380px}
#listenRoot header a{color:var(--mute);font-size:14px;padding:10px 0}
#listenRoot .grid{columns:2;column-gap:14px;margin-bottom:14px}
#listenRoot .grid .panel:last-child{margin-bottom:0}
#listenRoot .panel{padding:12px 14px;margin:0 0 14px;break-inside:avoid}
#listenRoot .ver{display:flex;align-items:center;gap:10px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(185,146,79,.25)}
#listenRoot .ver p{flex:1;margin:0;font-size:15px;line-height:1.3}
#listenRoot .ver p b{color:var(--bronze2)}
#listenRoot button{min-height:44px;flex:none}
#listenRoot .play{width:104px;display:flex;align-items:center;justify-content:center;gap:8px;padding:0 8px}
#listenRoot .play i{width:0;height:0;border:7px solid transparent;border-left:11px solid currentColor;border-right:0}
#listenRoot .play.on i{width:12px;height:12px;border:0;background:currentColor}
#listenRoot .pick{width:86px;padding:0 6px}
#listenRoot [data-heard]{width:92px;white-space:nowrap}
#listenRoot .none{margin-top:10px;width:100%}
#listenRoot .note{box-sizing:border-box;width:100%;min-height:44px;margin-top:8px;padding:8px 12px;font:16px/1.3 "Alegreya Sans",sans-serif;color:var(--ink);background:#14170f;border:1px solid rgba(185,146,79,.6);border-radius:6px;-webkit-user-select:text;user-select:text}
#listenRoot .bad{color:#ffb08a}
#listenRoot .pri{background:linear-gradient(180deg,#a5803e,#6a5024);border-color:var(--bronze2);min-height:48px;font-size:16px;padding:0 20px}
#listenRoot .send{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}
#listenRoot .send p{flex:1 1 260px;margin:0}
#listenRoot textarea{flex:1 1 100%;height:150px;resize:none;padding:10px 12px;font:15px/1.35 "Alegreya Sans",sans-serif;color:var(--ink);background:#14170f;border:1px solid rgba(185,146,79,.6);border-radius:6px;-webkit-user-select:text;user-select:text;touch-action:pan-y}
#listenRoot [hidden]{display:none!important}
@media (max-width:760px){#listenRoot .grid{columns:1}}
@media (max-height:520px){
#listenRoot h1{font-size:24px}#listenRoot header{margin-bottom:8px}#listenRoot .grid{column-gap:10px;margin-bottom:10px}
#listenRoot .panel{padding:9px 10px;margin-bottom:10px}#listenRoot .ver{gap:8px}#listenRoot .play{width:88px}#listenRoot .pick{width:70px}#listenRoot .ver p{font-size:14px}#listenRoot [data-heard]{width:82px}
}
`;

const KEY = 'rome.listen';
interface Saved { picks: Picks; notes: Notes; heard: Record<string, Heard> }
function load(): Saved {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved> | null; return { picks: { ...s?.picks }, notes: { ...s?.notes }, heard: { ...s?.heard } }; } catch { return { picks: {}, notes: {}, heard: {} }; }
}

const esc = (s: string): string => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const env = import.meta.env as Record<string, string | undefined>;

const CHECKS: readonly { readonly id: string; readonly short: string; readonly text: string; readonly over: boolean }[] = [
  { id: 'ring', short: 'Silent switch off', text: '<b>Silent switch off.</b> Turn the volume up, then play the tone.', over: false },
  { id: 'silent', short: 'Silent switch on', text: '<b>Silent switch on.</b> Flip the switch on the side of the phone to silent, then play the tone.', over: false },
  { id: 'over', short: 'Silent switch on, asking the phone to play anyway', text: '<b>Still on silent,</b> but now the game asks the phone to play anyway.', over: true },
];

export async function startListenView(): Promise<void> {
  const css = document.createElement('style'), root = document.createElement('div');
  css.textContent = CSS; document.head.append(css);
  document.body.classList.add('listenview'); document.title = 'Rome USA: Listening page';
  root.id = 'listenRoot'; document.body.append(root);

  const saved = load(), settings = new SoundSettings();
  const save = (): void => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private mode: keep them for this visit */ } };

  let ctx: AudioContext | null = null;
  const wake = (): void => { ctx ??= openContext(); if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined); };
  onGesture(wake, () => void ctx?.suspend().catch(() => undefined), () => void ctx?.resume().catch(() => undefined));

  followOverSilent(settings);
  const { listen: groups } = await loadManifest();
  const canOver = canAskOverSilent();
  const card = (g: Group): string => `<section class="panel" data-group="${esc(g.id)}"><h2>${esc(g.title)}</h2><p class="sub">${esc(g.about)}</p>
    ${g.versions.map(v => `<div class="ver"><button class="play" data-play="${esc(v.id)}" aria-label="Play ${esc(g.title)} ${esc(v.label)}"><i></i><span>${esc(v.label)}</span></button><p>${esc(v.how)}</p><button class="pick" data-pick="${esc(v.id)}" aria-label="Pick ${esc(g.title)} ${esc(v.label)}">Pick</button></div>`).join('')}
    <button class="none" data-pick="none">None of these</button>
    <input class="note" data-note-for="${esc(g.id)}" maxlength="300" enterkeyhint="done" placeholder="What would you change?" aria-label="What would you change about ${esc(g.title)}"></section>`;
  root.innerHTML = `<div class="wrap"><header><h1>Listening page</h1><p class="sub">Play the versions of each sound and pick the best one. Tap another version while one plays to switch to it.</p><a href="/battle">Battle</a><a href="?view=map">Map</a></header>
    ${groups.length ? `<div class="grid">${groups.map(card).join('')}</div>` : '<section class="panel"><h2>No sounds yet</h2><p class="sub">This build has no recordings to compare. The phone check below still works.</p></section>'}
    <section class="panel" id="lsCheck"><h2>Phone check</h2><p class="sub">Three short tones show whether this phone plays the game's sound. On a computer, the first one is enough.</p>
    ${CHECKS.map(c => `<div class="ver" data-check="${c.id}"><button class="play" data-tone aria-label="Play tone: ${c.short}"><i></i><span>Tone</span></button><p>${c.text}<span class="sub" data-note></span></p><button class="pick" data-heard="yes">Heard</button><button class="pick" data-heard="no">Not heard</button></div>`).join('')}</section>
    <section class="panel send"><button class="pri" id="lsCopy">Copy my picks</button><p class="sub" id="lsSay" aria-live="polite">Then paste them into the chat or the pull request.</p><textarea id="lsText" readonly hidden aria-label="Your picks as text"></textarea></section></div>`;
  const $ = <T extends HTMLElement>(q: string): T => root.querySelector<T>(q)!;

  // ---------- the versions ----------
  const key = (g: string, v: string): string => `${g}/${v}`;
  const plays = new Map<string, HTMLButtonElement>();
  let playing: string | null = null;
  const fail = (k: string): void => { const p = plays.get(k)?.nextElementSibling; if (p) { p.textContent = 'This one did not play. Tap it again, or pick from the others.'; p.classList.add('bad'); } };
  const player = new Player(() => ctx, k => { playing = k; for (const [id, b] of plays) { b.classList.toggle('on', id === k); b.setAttribute('aria-pressed', String(id === k)); } }, fail);
  const showPicks = (sec: HTMLElement, g: string): void => {
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-pick]')) { const on = saved.picks[g] === b.dataset.pick; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); if (b.dataset.pick !== 'none') b.textContent = on ? 'Picked' : 'Pick'; }
  };
  for (const g of groups) {
    const sec = $(`[data-group="${quoted(g.id)}"]`);
    for (const v of g.versions) {
      const b = sec.querySelector<HTMLButtonElement>(`[data-play="${quoted(v.id)}"]`)!, k = key(g.id, v.id), url = urlOf(v.file);
      plays.set(k, b);
      if (url) player.preload(url);
      b.onclick = () => {
        wake();
        if (playing === k) player.stop();
        else if (!url || !ctx) fail(k);
        else void player.play({ key: k, group: g.id, file: v.file, url, loop: v.loop });
      };
    }
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-pick]')) b.onclick = () => {
      const p = b.dataset.pick!;
      if (saved.picks[g.id] === p) delete saved.picks[g.id]; else saved.picks[g.id] = p;
      save(); showPicks(sec, g.id);
    };
    showPicks(sec, g.id);
    const note = sec.querySelector<HTMLInputElement>('[data-note-for]')!;
    note.value = saved.notes[g.id] ?? '';
    note.oninput = () => { if (note.value) saved.notes[g.id] = note.value; else delete saved.notes[g.id]; save(); };
    note.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') note.blur(); };
  }

  // ---------- the phone check ----------
  const tone = async (over: boolean): Promise<void> => {
    player.stop();
    askOverSilent(over); wake();
    if (!ctx) return;
    await ctx.resume().catch(() => undefined);
    const t = ctx.currentTime + 0.05, g = ctx.createGain(), o = ctx.createOscillator();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.03); g.gain.setValueAtTime(0.35, t + 1); g.gain.linearRampToValueAtTime(0, t + 1.1);
    o.frequency.setValueAtTime(523, t); o.frequency.setValueAtTime(659, t + 0.5); // two notes, so it is not mistaken for a system beep
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 1.15);
  };
  for (const c of CHECKS) {
    const row = $(`[data-check="${c.id}"]`), note = row.querySelector<HTMLElement>('[data-note]')!, btn = row.querySelector<HTMLButtonElement>('[data-tone]')!;
    const show = (): void => {
      for (const b of row.querySelectorAll<HTMLButtonElement>('[data-heard]')) { const on = saved.heard[c.id] === b.dataset.heard; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      if (c.over) note.textContent = !canOver ? ' This browser cannot do this, so skip it.' : settings.overSilent ? ' Saved: the battle will play on silent on this phone.' : '';
    };
    btn.onclick = () => { btn.classList.add('on'); setTimeout(() => { btn.classList.remove('on'); askOverSilent(settings.overSilent); }, 1300); void tone(c.over); };
    for (const b of row.querySelectorAll<HTMLButtonElement>('[data-heard]')) b.onclick = () => {
      const a = b.dataset.heard as Heard;
      if (saved.heard[c.id] === a) delete saved.heard[c.id]; else saved.heard[c.id] = a;
      // His answer decides whether the battle asks the phone the same thing.
      if (c.over) { settings.setOverSilent(saved.heard[c.id] === 'yes'); askOverSilent(settings.overSilent); } // also after a tone that asked without saving
      save(); show();
    };
    if (c.over) settings.onChange(show); // the battle's sound panel can change it too
    if (c.over && !canOver) for (const b of row.querySelectorAll('button')) b.disabled = true;
    show();
  }

  // ---------- copy ----------
  $('#lsCopy').onclick = async () => {
    const checks: Check[] = CHECKS.map(c => ({ id: c.id, short: c.short, answer: saved.heard[c.id] }));
    const build = env.VITE_PR ? `PR ${env.VITE_PR} ${env.VITE_SHA ?? ''}`.trim() : env.VITE_SHA ?? 'local';
    const text = picksText(groups, saved.picks, saved.notes, checks, build, navigator.userAgent), box = $<HTMLTextAreaElement>('#lsText'), say = $('#lsSay');
    box.value = text; box.hidden = false;
    try { await navigator.clipboard.writeText(text); say.textContent = 'Copied. Paste it into the chat or the pull request.'; }
    catch { box.focus(); box.select(); say.textContent = 'This browser did not let the page copy. Select the text below and copy it.'; }
  };
}

/** Manifest ids go into attribute selectors. */
function quoted(s: string): string { return s.replace(/["\\]/g, '\\$&'); }
