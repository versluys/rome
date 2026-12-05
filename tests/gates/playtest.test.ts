// Gate: docs/playtest/questions.json follows the format in docs/playtest/README.md,
// so the briefing card and survey (#48) never break on a malformed entry. Owned by the Lead.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Q = {
  id?: unknown; type?: unknown; text?: unknown; ref?: unknown; options?: unknown;
  low?: unknown; high?: unknown; steps?: unknown; optional?: unknown;
};
type Build = { changed?: unknown; watch?: unknown; questions?: unknown };

const file = JSON.parse(readFileSync('docs/playtest/questions.json', 'utf8')) as {
  version?: unknown; standing?: Q; fallback?: Q[]; builds?: Record<string, Build>;
};

const isStrList = (v: unknown, min: number, max: number) =>
  Array.isArray(v) && v.length >= min && v.length <= max && v.every(s => typeof s === 'string' && s.trim().length > 0);

function checkQuestion(q: Q, where: string, build?: { changed: string[]; watch: string[] }): string[] {
  const errs: string[] = [];
  if (typeof q.id !== 'string' || !q.id) errs.push(`${where}: id missing`);
  if (typeof q.text !== 'string' || !q.text.trim()) errs.push(`${where}: text missing`);
  else if (q.text.length > 140) errs.push(`${where}: text over 140 characters`);
  if (q.type === 'choice') {
    if (!isStrList(q.options, 2, 5)) errs.push(`${where}: choice needs 2 to 5 options`);
  } else if (q.type === 'scale') {
    if (typeof q.low !== 'string' || typeof q.high !== 'string' || !q.low || !q.high)
      errs.push(`${where}: scale needs low and high descriptions`);
    if (q.steps !== undefined && !(Number.isInteger(q.steps) && (q.steps as number) >= 3 && (q.steps as number) <= 7))
      errs.push(`${where}: steps must be 3 to 7`);
  } else if (q.type !== 'text') {
    errs.push(`${where}: type must be choice, scale or text`);
  }
  if (q.optional !== undefined && typeof q.optional !== 'boolean') errs.push(`${where}: optional must be true or false`);
  if (build) {
    const m = typeof q.ref === 'string' ? /^(changed|watch)\.(\d+)$/.exec(q.ref) : null;
    if (!m) errs.push(`${where}: ref must be "changed.N" or "watch.N"`);
    else if (Number(m[2]) >= build[m[1] as 'changed' | 'watch'].length) errs.push(`${where}: ref ${q.ref} points past the briefing`);
  }
  if (/\u2014/.test(JSON.stringify(q))) errs.push(`${where}: no em-dashes`);
  return errs;
}

describe('playtest questions.json', () => {
  it('has version 1, a standing free-text question and a fallback set', () => {
    expect(file.version).toBe(1);
    expect(file.standing).toBeTruthy();
    expect(checkQuestion(file.standing!, 'standing')).toEqual([]);
    expect(file.standing!.type).toBe('text');
    expect(Array.isArray(file.fallback) && file.fallback.length >= 3 && file.fallback.length <= 5).toBe(true);
    expect(file.fallback!.flatMap((q, i) => checkQuestion(q, `fallback[${i}]`))).toEqual([]);
  });

  it('every build entry has a short briefing and at most 4 questions, each tied to a briefing line', () => {
    const errs: string[] = [];
    for (const [pr, b] of Object.entries(file.builds ?? {})) {
      if (!/^\d+$/.test(pr)) errs.push(`builds.${pr}: key must be a PR number`);
      if (!isStrList(b.changed, 1, 3)) errs.push(`builds.${pr}: changed needs 1 to 3 lines`);
      if (!isStrList(b.watch, 1, 2)) errs.push(`builds.${pr}: watch needs 1 to 2 lines`);
      const qs = (b.questions ?? []) as Q[];
      if (!Array.isArray(qs) || qs.length > 4) { errs.push(`builds.${pr}: at most 4 questions`); continue; }
      if (new Set(qs.map(q => q.id)).size !== qs.length) errs.push(`builds.${pr}: question ids repeat`);
      const brief = { changed: (b.changed ?? []) as string[], watch: (b.watch ?? []) as string[] };
      qs.forEach((q, i) => errs.push(...checkQuestion(q, `builds.${pr}.questions[${i}]`, brief)));
      if (/\u2014/.test(JSON.stringify([b.changed, b.watch]))) errs.push(`builds.${pr}: no em-dashes`);
    }
    expect(errs).toEqual([]);
  });
});
