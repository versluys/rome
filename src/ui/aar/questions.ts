// Picks the briefing and questions for this build from docs/playtest/questions.json,
// which the build serves at /playtest/questions.json. Owned by the Render / UI agent.
import type { Briefing, Question, QuestionsFile } from './types';

export const QUESTIONS_URL = '/playtest/questions.json';
/** Build questions shown at most; the standing question comes on top. */
export const MAX_BUILD_QUESTIONS = 4;

export interface Plan {
  /** True when questions.json loaded (from the network or the phone's cached copy). */
  readonly loaded: boolean;
  /** The build's briefing, or null when it has no entry (no player-visible change). */
  readonly briefing: Briefing | null;
  /** Questions in the order asked: the build's own (else the fallback set), then the standing one. */
  readonly questions: readonly Question[];
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isStr) : []);

/** A question the survey can draw, or null. Defensive: a bad entry is skipped, never thrown on. */
export function cleanQuestion(raw: unknown): Question | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const q = raw as Record<string, unknown>;
  if (!isStr(q.id) || !isStr(q.text)) return null;
  const optional = q.optional === true;
  if (q.type === 'choice') {
    const options = strs(q.options);
    return options.length >= 2 ? { id: q.id, type: 'choice', text: q.text, options, optional } : null;
  }
  if (q.type === 'scale') {
    if (!isStr(q.low) || !isStr(q.high)) return null;
    const steps = Number.isInteger(q.steps) && (q.steps as number) >= 3 && (q.steps as number) <= 7 ? (q.steps as number) : 5;
    return { id: q.id, type: 'scale', text: q.text, low: q.low, high: q.high, steps, optional };
  }
  if (q.type === 'text') return { id: q.id, type: 'text', text: q.text, optional };
  return null;
}

const cleanList = (v: unknown): Question[] =>
  (Array.isArray(v) ? v : []).map(cleanQuestion).filter((q): q is Question => q !== null);

/**
 * The briefing and questions for build `pr` (import.meta.env.VITE_PR: the PR number on previews,
 * "" on production, undefined in local dev). `file` is the parsed questions.json, or null when
 * it could not load.
 */
export function planFor(file: unknown, pr: string | undefined): Plan {
  if (typeof file !== 'object' || file === null) return { loaded: false, briefing: null, questions: [] };
  const f = file as Partial<QuestionsFile>;
  const entry = pr && f.builds && Object.prototype.hasOwnProperty.call(f.builds, pr) ? f.builds[pr] : undefined;
  const briefing = entry ? { changed: strs(entry.changed), watch: strs(entry.watch) } : null;
  const own = entry ? cleanList(entry.questions).slice(0, MAX_BUILD_QUESTIONS) : [];
  const questions = own.length ? own : cleanList(f.fallback);
  const standing = cleanQuestion(f.standing);
  // The standing question is always optional (docs/playtest/README.md).
  if (standing) questions.push({ ...standing, optional: true });
  return { loaded: true, briefing: briefing && (briefing.changed.length || briefing.watch.length) ? briefing : null, questions };
}
