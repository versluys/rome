// Playtest survey (AAR, after-action report), issue #48. A briefing card over the start
// screen says what this build changed and what to watch for; when the victory or defeat
// screen appears, a short survey asks about it and sends the answers with the battle facts
// to POST /api/aar, which opens a GitHub issue. Spec: docs/playtest/README.md.
//
// This module never touches src/render/: it watches the start and end overlays in
// index.html (#startOv, #endOv) and reads the battle only through src/sim/index.ts.
// Owned by the Render / UI agent.
import { SIM } from '../../sim';
import type { Side } from '../../shared/battle';
import { briefingCard, briefingStrip } from './briefing';
import { byId, watchShown } from './dom';
import { buildPayload, encodePayload, snapshot, type BattleSnapshot } from './payload';
import { planFor, QUESTIONS_URL, type Plan } from './questions';
import { AarQueue, browserStore, flushQueue, sendAar, type SendOutcome } from './send';
import { Survey, type SubmitReport } from './survey';

/** The player always commands side 0 in the battle view. */
const PLAYER_SIDE: Side = 0;
const QUESTIONS_CACHE_KEY = 'rome.aar.questions.v1';

const env = import.meta.env as Record<string, string | undefined>;
const BUILD_PR = env.VITE_PR;
const BUILD_SHA = env.VITE_SHA;

async function loadQuestions(): Promise<unknown> {
  const store = browserStore();
  try {
    const r = await fetch(QUESTIONS_URL, { cache: 'no-store' });
    if (r.ok) {
      const text = await r.text();
      const file: unknown = JSON.parse(text);
      try { store?.setItem(QUESTIONS_CACHE_KEY, text); } catch { /* storage full or blocked: fine */ }
      return file;
    }
  } catch { /* offline: fall back to the copy saved on an earlier load */ }
  try {
    const raw = store?.getItem(QUESTIONS_CACHE_KEY);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

export function initAar(): void {
  const startOv = byId('startOv'), endOv = byId('endOv');
  const briefOv = byId('briefOv'), brBox = byId('brBox'), strip = byId('brStrip');
  const aarOv = byId('aarOv'), aarBox = byId('aarBox'), queued = byId('aarQueued');
  if (!startOv || !endOv || !briefOv || !brBox || !strip || !aarOv || !aarBox || !queued) return;

  const queue = new AarQueue(browserStore());
  const send = (body: string) => sendAar(body, (u, init) => fetch(u, init));
  // One send at a time, so a retry on load and a new survey never send the same report twice.
  let chain: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = chain.then(fn);
    chain = p.catch(() => undefined);
    return p;
  };

  // Typing in the survey must not reach the battle's keyboard shortcuts (space pauses, R rallies).
  for (const ov of [aarOv, briefOv]) for (const t of ['keydown', 'keyup'] as const) ov.addEventListener(t, e => e.stopPropagation());

  // ---------- queued surveys ----------
  const showQueued = (stoppedBy: SendOutcome | null) => {
    const n = queue.list().length;
    queued.replaceChildren();
    queued.hidden = n === 0;
    if (!n) return;
    const what = `${n} playtest report${n === 1 ? ' is' : 's are'} saved on this phone, waiting to send.`;
    queued.append(what + ' ');
    if (stoppedBy?.kind === 'signin') {
      const a = document.createElement('a');
      a.href = '/api/aar'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Sign in';
      queued.append(a, ', then ');
    }
    const b = document.createElement('button');
    b.textContent = 'Send now';
    b.onclick = () => void exclusive(() => flushQueue(queue, send)).then(r => showQueued(r.stoppedBy));
    queued.append(b);
  };
  const flushSaved = () => {
    if (queue.list().length) void exclusive(() => flushQueue(queue, send)).then(r => showQueued(r.stoppedBy));
    else showQueued(null);
  };
  flushSaved();
  // Safari may restore the page from its back-forward cache (after the sign-in page) without reloading it.
  window.addEventListener('pageshow', e => { if (e.persisted) flushSaved(); });

  // ---------- briefing ----------
  let plan: Plan = { loaded: false, briefing: null, questions: [] };
  let cardShown = false;
  const openCard = () => {
    brBox.replaceChildren(...briefingCard(plan, () => briefOv.classList.add('hide')));
    briefOv.classList.remove('hide');
    byId('brOk')?.focus({ preventScroll: true });
  };
  const fillStrip = () => { strip.replaceChildren(...briefingStrip(plan, openCard)); strip.hidden = false; };
  let startVisible = false;
  void loadQuestions().then(file => {
    plan = planFor(file, BUILD_PR);
    fillStrip();
    // Show the card once per load, over the start screen, before the first battle.
    if (startVisible && !cardShown) { cardShown = true; openCard(); }
  });
  watchShown(startOv, visible => {
    startVisible = visible;
    // The card belongs to the start screen: starting the battle closes it.
    if (!visible) briefOv.classList.add('hide');
  });

  // ---------- survey ----------
  let pending: { body: string; id: string | null } | null = null;

  const submitBody = async (body: string, trimmed: boolean): Promise<SubmitReport> => {
    const entry = queue.add(body, Date.now());
    pending = { body, id: entry?.id ?? null };
    return exclusive(async () => {
      if (!entry) {
        const outcome = await send(body);
        if (outcome.kind === 'sent' || outcome.kind === 'rejected') pending = null;
        return { outcome, stored: false, trimmed, othersSent: 0 };
      }
      const r = await flushQueue(queue, send);
      const outcome = r.outcomes.get(entry.id) ?? r.stoppedBy ?? { kind: 'later', reason: 'not tried' };
      if (outcome.kind === 'sent' || outcome.kind === 'rejected') pending = null;
      const othersSent = [...r.outcomes].filter(([id, o]) => id !== entry.id && o.kind === 'sent').length;
      showQueued(r.stoppedBy);
      return { outcome, stored: true, trimmed, othersSent };
    });
  };

  const retry = async (): Promise<SubmitReport | null> => {
    const p = pending;
    if (!p) return null;
    if (p.id && !queue.list().some(e => e.id === p.id)) { pending = null; return null; }
    if (!p.id) {
      const outcome = await exclusive(() => send(p.body));
      if (outcome.kind === 'sent' || outcome.kind === 'rejected') pending = null;
      return { outcome, stored: false, trimmed: false, othersSent: 0 };
    }
    const id = p.id;
    return exclusive(async () => {
      const r = await flushQueue(queue, send);
      const outcome = r.outcomes.get(id) ?? r.stoppedBy ?? { kind: 'later', reason: 'not tried' };
      if (outcome.kind === 'sent' || outcome.kind === 'rejected') pending = null;
      showQueued(r.stoppedBy);
      return { outcome, stored: true, trimmed: false, othersSent: [...r.outcomes].filter(([k, o]) => k !== id && o.kind === 'sent').length };
    });
  };

  const openSurvey = () => {
    const S = SIM.S;
    const battle: BattleSnapshot = snapshot(S, SIM.ARMIES.slice(0, 2).map(a => a.name));
    const used = plan; // the briefing and questions this battle was played under
    const title = byId('eTitle')?.textContent?.trim() || 'Battle over';
    const survey = new Survey(aarBox, title, used.questions, {
      submit: (answers, skipped) => {
        const payload = buildPayload({
          pr: BUILD_PR, sha: BUILD_SHA, playerSide: PLAYER_SIDE, battle,
          device: { ua: navigator.userAgent, w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 },
          briefing: used.briefing, questions: used.questions, answers, skipped,
        });
        const { body, trimmed } = encodePayload(payload);
        return submitBody(body, trimmed);
      },
      retry,
      close: () => aarOv.classList.add('hide'),
    });
    survey.start();
    aarOv.classList.remove('hide');
  };
  // Once per battle: the end screen also comes back after a post-battle replay (issue #71) and from
  // the Results button. The battle view marks which battle it reports with data-battle.
  let surveyed: string | undefined;
  watchShown(endOv, visible => {
    if (!visible) return;
    const battle = endOv.dataset.battle;
    if (battle !== undefined && battle === surveyed) return;
    surveyed = battle;
    openSurvey();
  });
}
