// Types for the playtest survey (AAR, after-action report). The formats are defined in
// docs/playtest/README.md: questions.json (read by the briefing card and the survey) and the
// POST /api/aar payload (checked by worker/aar.ts). Owned by the Render / UI agent.

export type QuestionType = 'choice' | 'scale' | 'text';

export interface Question {
  readonly id: string;
  readonly type: QuestionType;
  readonly text: string;
  /** Build questions only: the briefing line it asks about, "changed.N" or "watch.N". */
  readonly ref?: string;
  /** choice only: 2 to 5 options. */
  readonly options?: readonly string[];
  /** scale only: what each end means. */
  readonly low?: string;
  readonly high?: string;
  /** scale only: number of steps, 3 to 7, default 5. */
  readonly steps?: number;
  readonly optional?: boolean;
}

export interface BuildEntry {
  readonly changed: readonly string[];
  readonly watch: readonly string[];
  readonly questions?: readonly Question[];
}

export interface QuestionsFile {
  readonly version: 1;
  readonly standing: Question;
  readonly fallback: readonly Question[];
  readonly builds: Readonly<Record<string, BuildEntry>>;
}

/** What the briefing card showed. Sent with the survey. */
export interface Briefing { changed: string[]; watch: string[] }

export interface Answer { id: string; q: string; a: string | number }
export interface SideCasualties { start: number; killed: number; fled: number }

/** Body of POST /api/aar. Must match validate() in worker/aar.ts exactly. */
export interface AarPayload {
  v: 1;
  pr: number | null;
  sha: string | null;
  result: 'win' | 'loss' | 'draw';
  playerSide: 0 | 1;
  battle: {
    seed: number;
    ticks: number;
    durationS: number;
    winner: 0 | 1 | -1;
    armies: unknown[];
    casualties: SideCasualties[];
    orderLog: unknown[];
  };
  device: { ua: string; w: number; h: number; dpr: number };
  briefing: Briefing | null;
  answers: Answer[];
  skipped: boolean;
}
