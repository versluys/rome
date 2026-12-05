// Tests for the playtest survey (issue #48): question picking, payload building (checked
// against the Worker's own validator, so the two cannot drift apart), response handling and
// the offline queue. Owned by the Render / UI agent.
// This file sits next to the code because the Render agent may not write in tests/. Vitest
// picks it up once vite.config.ts includes "src/**/*.test.ts" (a Lead change).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validate } from '../../../worker/aar';
import { SIM } from '../../sim';
import { answerFor, buildPayload, encodePayload, MAX_BODY_BYTES, prNumber, resultFor, shaOrNull, snapshot, type BattleSnapshot } from './payload';
import { planFor } from './questions';
import { AarQueue, flushQueue, sendAar, type FetchLike, type KeyValue, type SendOutcome } from './send';
import type { Question } from './types';

const FILE: unknown = JSON.parse(readFileSync('docs/playtest/questions.json', 'utf8'));

const SAMPLE = {
  version: 1,
  standing: { id: 'standing', type: 'text', text: 'What felt wrong?', optional: true },
  fallback: [
    { id: 'pace', type: 'scale', text: 'Pace?', low: 'Slow', high: 'Fast' },
    { id: 'bad', type: 'mystery', text: 'Unknown type is skipped' },
  ],
  builds: {
    '7': {
      changed: ['A'], watch: ['B'],
      questions: [
        { id: 'q1', type: 'choice', ref: 'changed.0', text: 'One?', options: ['x', 'y'] },
        { id: 'q2', type: 'scale', ref: 'watch.0', text: 'Two?', low: 'l', high: 'h', steps: 3 },
        { id: 'q3', type: 'text', ref: 'watch.0', text: 'Three?', optional: true },
        { id: 'q4', type: 'choice', ref: 'watch.0', text: 'Four?', options: ['a', 'b'] },
        { id: 'q5', type: 'choice', ref: 'watch.0', text: 'Five is over the limit', options: ['a', 'b'] },
      ],
    },
    '8': { changed: ['Only a briefing'], watch: ['Look'], questions: [] },
  },
};

describe('planFor', () => {
  it('uses the build entry: briefing, at most 4 questions, then the standing question', () => {
    const p = planFor(SAMPLE, '7');
    expect(p.loaded).toBe(true);
    expect(p.briefing).toEqual({ changed: ['A'], watch: ['B'] });
    expect(p.questions.map(q => q.id)).toEqual(['q1', 'q2', 'q3', 'q4', 'standing']);
    expect(p.questions.at(-1)!.optional).toBe(true);
  });

  it('falls back to the feel set with no entry (production, dev) or an entry with no questions', () => {
    for (const pr of ['', undefined, '999']) {
      const p = planFor(SAMPLE, pr);
      expect(p.briefing).toBeNull();
      expect(p.questions.map(q => q.id)).toEqual(['pace', 'standing']);
    }
    const p8 = planFor(SAMPLE, '8');
    expect(p8.briefing).toEqual({ changed: ['Only a briefing'], watch: ['Look'] });
    expect(p8.questions.map(q => q.id)).toEqual(['pace', 'standing']);
  });

  it('copes with a missing file and with a key like "constructor"', () => {
    expect(planFor(null, '7')).toEqual({ loaded: false, briefing: null, questions: [] });
    expect(planFor(SAMPLE, 'constructor').briefing).toBeNull();
  });

  it('reads the real questions.json', () => {
    const p = planFor(FILE, '41');
    expect(p.briefing?.watch.length).toBeGreaterThan(0);
    expect(p.questions.length).toBeGreaterThanOrEqual(2);
    expect(p.questions.at(-1)!.id).toBe('standing');
    expect(planFor(FILE, '').questions.length).toBe(6);
  });
});

describe('payload', () => {
  const scale: Question = { id: 's', type: 'scale', text: 'S?', low: 'l', high: 'h', steps: 5 };
  const choice: Question = { id: 'c', type: 'choice', text: 'C?', options: ['yes', 'no'] };
  const text: Question = { id: 't', type: 'text', text: 'T?', optional: true };

  it('formats answers: option text, step number, trimmed text; unanswered left out', () => {
    expect(answerFor(choice, 'no')).toEqual({ id: 'c', q: 'C?', a: 'no' });
    expect(answerFor(choice, 'maybe')).toBeNull();
    expect(answerFor(scale, 1)).toEqual({ id: 's', q: 'S?', a: 1 });
    expect(answerFor(scale, 6)).toBeNull();
    expect(answerFor(text, '  odd  ')).toEqual({ id: 't', q: 'T?', a: 'odd' });
    expect(answerFor(text, '   ')).toBeNull();
    expect(answerFor(text, undefined)).toBeNull();
    expect((answerFor(text, 'x'.repeat(5000))!.a as string).length).toBe(2000);
  });

  it('maps build info and results', () => {
    expect(prNumber('41')).toBe(41);
    expect(prNumber('')).toBeNull();
    expect(prNumber(undefined)).toBeNull();
    expect(prNumber('0')).toBeNull();
    expect(shaOrNull('33d2f76aa')).toBe('33d2f76aa');
    expect(shaOrNull(undefined)).toBeNull();
    expect(shaOrNull('not a sha')).toBeNull();
    expect(resultFor(0, 0)).toBe('win');
    expect(resultFor(1, 0)).toBe('loss');
    expect(resultFor(-1, 0)).toBe('draw');
  });

  // A short real battle: both sides on AI, a few orders, 400 ticks.
  function playBattle(): BattleSnapshot {
    SIM.init({ seed: 4242 });
    SIM.setAI(0, true);
    SIM.setAI(1, true);
    SIM.start();
    for (let i = 0; i < 200; i++) SIM.step(SIM.DT);
    SIM.orderHalt(SIM.S.units.filter(u => u.side === 0).slice(0, 2));
    for (let i = 0; i < 200; i++) SIM.step(SIM.DT);
    return snapshot(SIM.S, SIM.ARMIES.slice(0, 2).map(a => a.name));
  }

  it('builds a body the Worker accepts, with every auto-captured fact, enough to replay the battle', () => {
    const battle = playBattle();
    const hashThen = SIM.hash();
    const plan = planFor(FILE, '41');
    const p = buildPayload({
      pr: '41', sha: 'abc1234def', playerSide: 0, battle,
      device: { ua: 'test', w: 844, h: 390, dpr: 3 },
      briefing: plan.briefing, questions: plan.questions,
      answers: { frontal: 'I did not try it', flank: 4, standing: 'Camera snagged on a hill' },
      skipped: false,
    });
    const v = validate(JSON.parse(encodePayload(p).body));
    expect(v).toEqual({ ok: true, value: p });
    expect(p.pr).toBe(41);
    expect(p.battle.seed).toBe(4242);
    expect(p.battle.ticks).toBe(400);
    expect(p.battle.durationS).toBe(13);
    expect(p.battle.armies).toEqual(SIM.ARMIES.slice(0, 2).map(a => a.name));
    expect(p.battle.casualties).toHaveLength(2);
    expect(p.battle.casualties[0]!.start).toBeGreaterThan(0);
    expect(p.answers.map(a => a.id)).toEqual(['frontal', 'flank', 'standing']);
    expect(p.skipped).toBe(false);
    expect(p.battle.orderLog.map(o => (o as { kind: string }).kind)).toEqual(['setAI', 'setAI', 'start', 'orderHalt']);

    // The snapshot is a copy: a new battle does not change it.
    SIM.init({ seed: 1 });
    expect(p.battle.orderLog).toHaveLength(4);
    // SIM.replay with the logged seed, orders and ticks reproduces the battle exactly.
    SIM.replay({ seed: p.battle.seed }, p.battle.orderLog as never, p.battle.ticks);
    expect(SIM.hash()).toBe(hashThen);
  });

  it('marks a skip with no answers as skipped, keeps partial answers, and is valid on production', () => {
    const battle: BattleSnapshot = { seed: 1, tick: 90, winner: 1, armies: ['A', 'B'], units: [], orderLog: [] };
    const base = { pr: '', sha: undefined, playerSide: 0 as const, battle, device: { ua: 'u', w: 844, h: 390, dpr: 2 }, briefing: null, questions: [scale, choice] };
    const skipped = buildPayload({ ...base, answers: {}, skipped: true });
    expect(skipped).toMatchObject({ pr: null, sha: null, result: 'loss', skipped: true, answers: [] });
    expect(validate(skipped).ok).toBe(true);
    const partial = buildPayload({ ...base, answers: { s: 2 }, skipped: true });
    expect(partial.skipped).toBe(false);
    expect(partial.answers).toEqual([{ id: 's', q: 'S?', a: 2 }]);
  });

  it('drops the order log rather than send a body over 512 KB', () => {
    const orderLog = Array.from({ length: 20000 }, (_, i) => ({ tick: i, kind: 'orderMove' as const, args: [{ units: [1, 2, 3] }, 123.456, -98.765, false] }));
    const battle: BattleSnapshot = { seed: 1, tick: 20000, winner: 0, armies: ['A', 'B'], units: [], orderLog };
    const p = buildPayload({ pr: '41', sha: undefined, playerSide: 0, battle, device: { ua: 'u', w: 1, h: 1, dpr: 1 }, briefing: null, questions: [], answers: {}, skipped: true });
    const big = JSON.stringify(p).length;
    expect(big).toBeGreaterThan(MAX_BODY_BYTES);
    const { body, trimmed } = encodePayload(p);
    expect(trimmed).toBe(true);
    expect(body.length).toBeLessThan(MAX_BODY_BYTES);
    expect(validate(JSON.parse(body)).ok).toBe(true);
  });
});

// ---------- sending ----------

const reply = (status: number, body: unknown = {}, type: ResponseType = 'basic'): ReturnType<FetchLike> =>
  Promise.resolve({ status, type, text: () => Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)) });

describe('sendAar', () => {
  it('posts JSON same-origin with manual redirects', async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    await sendAar('{"v":1}', (url, init) => { seen = { url, init }; return reply(201, { issue: 9, url: 'u' }); });
    expect(seen!.url).toBe('/api/aar');
    expect(seen!.init).toMatchObject({ method: 'POST', credentials: 'same-origin', redirect: 'manual', body: '{"v":1}' });
  });

  it('classifies every response in the README table', async () => {
    const run = (f: FetchLike) => sendAar('{}', f);
    expect(await run(() => reply(201, { issue: 12, url: 'https://x/12' }))).toEqual({ kind: 'sent', issue: 12, url: 'https://x/12' });
    expect(await run(() => reply(201, 'not json'))).toEqual({ kind: 'sent', issue: null, url: null });
    expect(await run(() => reply(400, { error: 'v must be 1' }))).toEqual({ kind: 'rejected', error: 'v must be 1' });
    expect(await run(() => reply(413, ''))).toEqual({ kind: 'rejected', error: 'HTTP 413' });
    expect(await run(() => reply(401))).toEqual({ kind: 'signin', status: 401 });
    expect(await run(() => reply(403))).toEqual({ kind: 'signin', status: 403 });
    expect(await run(() => reply(0, '', 'opaqueredirect'))).toEqual({ kind: 'signin', status: 0 });
    expect((await run(() => reply(502))).kind).toBe('later');
    expect((await run(() => reply(503))).kind).toBe('later');
    expect((await run(() => reply(404))).kind).toBe('later');
    expect(await run(() => Promise.reject(new TypeError('Load failed')))).toEqual({ kind: 'later', reason: 'offline' });
  });
});

// ---------- offline queue ----------

class FakeStore implements KeyValue {
  data = new Map<string, string>();
  constructor(private readonly limit = Infinity, private readonly broken = false) {}
  getItem(k: string) { if (this.broken) throw new Error('SecurityError'); return this.data.get(k) ?? null; }
  setItem(k: string, v: string) {
    if (this.broken) throw new Error('SecurityError');
    if (v.length > this.limit) throw new Error('QuotaExceededError');
    this.data.set(k, v);
  }
  removeItem(k: string) { if (this.broken) throw new Error('SecurityError'); this.data.delete(k); }
}

describe('AarQueue', () => {
  it('keeps surveys across loads, oldest first, at most 5', () => {
    const store = new FakeStore();
    const q = new AarQueue(store);
    for (let i = 0; i < 7; i++) q.add(`body${i}`, 1000 + i, `id${i}`);
    const again = new AarQueue(store); // a fresh page load
    expect(again.list().map(e => e.body)).toEqual(['body2', 'body3', 'body4', 'body5', 'body6']);
    again.remove('id3');
    expect(new AarQueue(store).list().map(e => e.id)).toEqual(['id2', 'id4', 'id5', 'id6']);
  });

  it('drops the oldest surveys when storage is full, and never throws', () => {
    const store = new FakeStore(150);
    const q = new AarQueue(store);
    q.add('x'.repeat(60), 1, 'a');
    q.add('y'.repeat(60), 2, 'b');
    expect(q.list().map(e => e.id)).toEqual(['b']);
    expect(q.add('z'.repeat(500), 3, 'c')).toBeNull();

    const broken = new AarQueue(new FakeStore(Infinity, true));
    expect(broken.add('body', 1)).toBeNull();
    expect(broken.list()).toEqual([]);
    expect(() => broken.remove('x')).not.toThrow();
    expect(new AarQueue(null).add('body', 1)).toBeNull();

    const garbage = new FakeStore();
    garbage.data.set('rome.aar.queue.v1', '{not json');
    expect(new AarQueue(garbage).list()).toEqual([]);
  });

  it('flushes on the next load: sent and rejected leave, sign-in and offline stop and keep', async () => {
    const store = new FakeStore();
    const q = new AarQueue(store);
    q.add('ok', 1, 'a'); q.add('bad', 2, 'b'); q.add('later', 3, 'c'); q.add('ok2', 4, 'd');
    const answers: Record<string, SendOutcome> = {
      ok: { kind: 'sent', issue: 1, url: null }, bad: { kind: 'rejected', error: 'no' },
      later: { kind: 'later', reason: 'offline' }, ok2: { kind: 'sent', issue: 2, url: null },
    };
    const tried: string[] = [];
    const r = await flushQueue(q, async body => { tried.push(body); return answers[body]!; });
    expect(tried).toEqual(['ok', 'bad', 'later']);
    expect(r.remaining).toBe(2);
    expect(r.stoppedBy).toEqual({ kind: 'later', reason: 'offline' });
    expect(new AarQueue(store).list().map(e => e.id)).toEqual(['c', 'd']);

    // Back online and signed in: everything goes.
    const r2 = await flushQueue(q, async () => ({ kind: 'sent', issue: 3, url: null }));
    expect(r2).toMatchObject({ remaining: 0, stoppedBy: null });
    expect(store.data.has('rome.aar.queue.v1')).toBe(false);

    // Signed out: kept.
    q.add('again', 5, 'e');
    const r3 = await flushQueue(q, async () => ({ kind: 'signin', status: 0 }));
    expect(r3.remaining).toBe(1);
    expect(r3.stoppedBy?.kind).toBe('signin');
  });
});
