// Builds the POST /api/aar body from a battle snapshot and Eric's answers.
// Format: docs/playtest/README.md; the server check is validate() in worker/aar.ts.
// Owned by the Render / UI agent.
import type { Side, StampedOrder } from '../../shared/battle';
import type { AarPayload, Answer, Briefing, Question, SideCasualties } from './types';

/** The Worker refuses bodies over 512 KB. */
export const MAX_BODY_BYTES = 512 * 1024;
/** The Worker refuses free-text answers over 2000 characters. */
export const MAX_TEXT = 2000;
const TICKS_PER_S = 30;

/** The facts the survey records about one battle, copied when the end screen appears. */
export interface BattleSnapshot {
  readonly seed: number;
  readonly tick: number;
  readonly winner: Side | -1;
  readonly armies: readonly unknown[];
  readonly units: readonly { readonly side: Side; readonly start: number; readonly killed: number; readonly fled: number }[];
  readonly orderLog: readonly StampedOrder[];
}

/** Copies what the survey needs out of the live battle state, so a restart cannot change it. */
export function snapshot(S: {
  readonly seed: number; readonly tick: number; readonly winner: Side | -1;
  readonly units: BattleSnapshot['units']; readonly orderLog: readonly StampedOrder[];
}, armies: readonly unknown[]): BattleSnapshot {
  return {
    seed: S.seed,
    tick: S.tick,
    winner: S.winner,
    armies: JSON.parse(JSON.stringify(armies)) as unknown[],
    units: S.units.map(u => ({ side: u.side, start: u.start, killed: u.killed, fled: u.fled })),
    orderLog: JSON.parse(JSON.stringify(S.orderLog)) as StampedOrder[],
  };
}

export function casualties(units: BattleSnapshot['units']): SideCasualties[] {
  const sides: SideCasualties[] = [{ start: 0, killed: 0, fled: 0 }, { start: 0, killed: 0, fled: 0 }];
  for (const u of units) {
    const c = sides[u.side];
    if (!c) continue;
    c.start += u.start; c.killed += u.killed; c.fled += u.fled;
  }
  return sides;
}

export function resultFor(winner: Side | -1, playerSide: Side): AarPayload['result'] {
  return winner === -1 ? 'draw' : winner === playerSide ? 'win' : 'loss';
}

/** VITE_PR as the payload wants it: a PR number, or null on production ("") and local dev (undefined). */
export function prNumber(pr: string | undefined): number | null {
  if (!pr || !/^\d+$/.test(pr)) return null;
  const n = Number(pr);
  return n > 0 ? n : null;
}

/** VITE_SHA if it looks like a commit hash, else null. */
export function shaOrNull(sha: string | undefined): string | null {
  return sha && /^[0-9a-f]{7,40}$/.test(sha) ? sha : null;
}

/**
 * The answer in the form the payload wants, or null if the question is left unanswered:
 * the chosen option text for choice, the step number (1 = low end) for scale, the typed text for text.
 */
export function answerFor(q: Question, raw: string | number | undefined): Answer | null {
  if (raw === undefined) return null;
  if (q.type === 'scale') {
    const steps = q.steps ?? 5;
    return typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= steps ? { id: q.id, q: q.text, a: raw } : null;
  }
  if (q.type === 'choice') return typeof raw === 'string' && q.options?.includes(raw) ? { id: q.id, q: q.text, a: raw } : null;
  const text = String(raw).trim().slice(0, MAX_TEXT);
  return text ? { id: q.id, q: q.text, a: text } : null;
}

export interface PayloadInput {
  readonly pr: string | undefined;
  readonly sha: string | undefined;
  readonly playerSide: Side;
  readonly battle: BattleSnapshot;
  readonly device: { readonly ua: string; readonly w: number; readonly h: number; readonly dpr: number };
  readonly briefing: Briefing | null;
  readonly questions: readonly Question[];
  /** Raw answers by question id. */
  readonly answers: Readonly<Record<string, string | number>>;
  /** True when Eric pressed Skip. */
  readonly skipped: boolean;
}

export function buildPayload(i: PayloadInput): AarPayload {
  const answers = i.questions.map(q => answerFor(q, i.answers[q.id])).filter((a): a is Answer => a !== null).slice(0, 12);
  const b = i.battle;
  return {
    v: 1,
    pr: prNumber(i.pr),
    sha: shaOrNull(i.sha),
    result: resultFor(b.winner, i.playerSide),
    playerSide: i.playerSide,
    battle: {
      seed: b.seed,
      ticks: b.tick,
      durationS: Math.round(b.tick / TICKS_PER_S),
      winner: b.winner,
      armies: [...b.armies],
      casualties: casualties(b.units),
      orderLog: [...b.orderLog],
    },
    device: { ua: i.device.ua.slice(0, 400), w: Math.round(i.device.w), h: Math.round(i.device.h), dpr: i.device.dpr || 1 },
    briefing: i.briefing ? { changed: [...i.briefing.changed], watch: [...i.briefing.watch] } : null,
    answers,
    // Skip with some answers given still sends those answers, so the issue shows them;
    // skipped means no answers at all.
    skipped: i.skipped && answers.length === 0,
  };
}

const bytes = (s: string) => new TextEncoder().encode(s).length;

/**
 * The JSON body to send. If it would pass the Worker's 512 KB limit (only an extremely long
 * battle could), the order log is dropped so the answers still arrive; `trimmed` says so.
 */
export function encodePayload(p: AarPayload): { body: string; trimmed: boolean } {
  const body = JSON.stringify(p);
  if (bytes(body) <= MAX_BODY_BYTES) return { body, trimmed: false };
  return { body: JSON.stringify({ ...p, battle: { ...p.battle, orderLog: [] } }), trimmed: true };
}
