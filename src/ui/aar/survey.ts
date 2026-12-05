// The after-battle survey: one question per screen, big touch targets, skippable. It draws
// into the #aarBox panel and reports back through callbacks; sending lives in index.ts.
// Owned by the Render / UI agent.
import { h } from './dom';
import { MAX_TEXT } from './payload';
import type { SendOutcome } from './send';
import type { Question } from './types';

/** What happened to a survey after Eric finished or skipped it. */
export interface SubmitReport {
  readonly outcome: SendOutcome;
  /** False when the send failed and the phone would not store it either. */
  readonly stored: boolean;
  /** True when the order log was too long to send and was left out. */
  readonly trimmed: boolean;
  /** Earlier queued surveys that went out with this one. */
  readonly othersSent: number;
}

export interface SurveyHooks {
  /** Send the survey; `skipped` is true when Eric pressed Skip. */
  submit(answers: Readonly<Record<string, string | number>>, skipped: boolean): Promise<SubmitReport>;
  /** Try sending again after a sign-in or a failed send. */
  retry(): Promise<SubmitReport | null>;
  close(): void;
}

const ADVANCE_MS = 220;

export class Survey {
  private i = 0;
  private answers: Record<string, string | number> = {};
  private timer = 0;

  constructor(private readonly box: HTMLElement, private readonly title: string, private readonly questions: readonly Question[], private readonly hooks: SurveyHooks) {}

  start(): void {
    if (this.questions.length) this.showQuestion(0);
    else this.showNoQuestions();
  }

  private draw(cls: string, ...nodes: (HTMLElement | null)[]): void {
    clearTimeout(this.timer);
    this.box.className = `box panel aarbox ${cls}`;
    this.box.replaceChildren(...nodes.filter((n): n is HTMLElement => n !== null));
  }

  private head(label: string, withSkip: boolean): HTMLElement {
    return h('div', { class: 'aqhead' },
      h('span', { class: 'kick' }, `${this.title} · `, h('b', { text: label })),
      withSkip ? h('button', { id: 'aqSkip', onclick: () => this.showConfirmSkip(), text: 'Skip' }) : null);
  }

  private answered(q: Question): boolean {
    const a = this.answers[q.id];
    return q.type === 'text' ? typeof a === 'string' && a.trim().length > 0 : a !== undefined;
  }

  private next(): void {
    if (this.i + 1 < this.questions.length) this.showQuestion(this.i + 1);
    else void this.send(false);
  }

  private showQuestion(i: number): void {
    this.i = i;
    const q = this.questions[i]!;
    const last = i === this.questions.length - 1;
    const back = i > 0 ? h('button', { id: 'aqBack', onclick: () => this.showQuestion(i - 1), text: 'Back' }) : null;
    const nextBtn = h('button', { id: 'aqNext', class: 'pri', onclick: () => this.next(), text: last ? 'Send' : 'Next' });
    const sync = () => { nextBtn.disabled = !q.optional && !this.answered(q); };
    const pick = (v: string | number) => {
      this.answers[q.id] = v;
      this.showQuestion(i);
      // Taps on a choice or a scale step move on by themselves; Back fixes a slip.
      if (!last) this.timer = window.setTimeout(() => this.next(), ADVANCE_MS);
    };
    const label = `${i + 1} of ${this.questions.length}${q.optional ? ', optional' : ''}`;
    const qText = h('p', { class: 'aqq', id: 'aqText', text: q.text });

    if (q.type === 'text') {
      const ta = h('textarea', { class: 'aqtext', rows: 3, maxlength: MAX_TEXT, 'aria-labelledby': 'aqText', placeholder: q.optional ? 'Optional. Leave it blank to skip.' : 'Type your answer' });
      ta.value = typeof this.answers[q.id] === 'string' ? (this.answers[q.id] as string) : '';
      ta.addEventListener('input', () => { this.answers[q.id] = ta.value; sync(); });
      sync();
      this.draw('txt', this.head(label, true), qText, h('div', { class: 'aqtrow' }, ta, h('div', { class: 'aqcol' }, nextBtn, back)));
      return;
    }

    let body: HTMLElement;
    if (q.type === 'choice') {
      body = h('div', { class: 'aqopts', role: 'radiogroup', 'aria-labelledby': 'aqText' },
        ...(q.options ?? []).map(o => h('button', {
          class: this.answers[q.id] === o ? 'aqo on' : 'aqo', role: 'radio', 'aria-checked': String(this.answers[q.id] === o),
          onclick: () => pick(o), text: o,
        })));
    } else {
      const steps = q.steps ?? 5;
      body = h('div', { class: 'aqscalewrap' },
        h('div', { class: 'aqscale', role: 'radiogroup', 'aria-labelledby': 'aqText' },
          ...Array.from({ length: steps }, (_, k) => k + 1).map(n => h('button', {
            class: this.answers[q.id] === n ? 'aqs on' : 'aqs', role: 'radio', 'aria-checked': String(this.answers[q.id] === n),
            'aria-label': n === 1 ? `1: ${q.low}` : n === steps ? `${n}: ${q.high}` : String(n),
            onclick: () => pick(n), text: String(n),
          }))),
        h('div', { class: 'aqends' }, h('span', { text: q.low ?? '' }), h('span', { text: q.high ?? '' })));
    }
    sync();
    this.draw('', this.head(label, true), qText, body, h('div', { class: 'aqfoot' }, back, nextBtn));
  }

  private showConfirmSkip(): void {
    const given = this.questions.filter(q => this.answered(q)).length;
    this.draw('',
      this.head('Skip the questions?', false),
      h('p', { class: 'aqq', text: given
        ? `Send the ${given} answer${given === 1 ? '' : 's'} you gave, with the battle facts?`
        : 'Send just the battle facts?' }),
      h('p', { class: 'sub', text: 'The facts are the result, both armies, losses and every order, enough to replay this battle.' }),
      h('div', { class: 'aqfoot' },
        h('button', { id: 'aqResume', onclick: () => this.showQuestion(this.i), text: 'Back to questions' }),
        h('button', { id: 'aqDrop', onclick: () => this.hooks.close(), text: "Don't send" }),
        h('button', { id: 'aqSendFacts', class: 'pri', onclick: () => void this.send(true), text: 'Send' })));
  }

  private showNoQuestions(): void {
    this.draw('',
      this.head('Battle report', false),
      h('p', { class: 'aqq', text: 'The questions could not load. Send the battle facts anyway?' }),
      h('p', { class: 'sub', text: 'The facts are the result, both armies, losses and every order, enough to replay this battle.' }),
      h('div', { class: 'aqfoot' },
        h('button', { id: 'aqDrop', onclick: () => this.hooks.close(), text: "Don't send" }),
        h('button', { id: 'aqSendFacts', class: 'pri', onclick: () => void this.send(true), text: 'Send' })));
  }

  private async send(skipped: boolean): Promise<void> {
    this.draw('', this.head('Sending', false), h('p', { class: 'aqq', text: 'Sending your report…' }));
    this.showResult(await this.hooks.submit({ ...this.answers }, skipped));
  }

  private async retry(): Promise<void> {
    this.draw('', this.head('Sending', false), h('p', { class: 'aqq', text: 'Trying again…' }));
    const r = await this.hooks.retry();
    if (r) this.showResult(r);
    else this.showSentAll();
  }

  private showSentAll(): void {
    this.draw('', this.head('Sent', false), h('p', { class: 'aqq', text: 'Nothing is waiting to send.' }),
      h('div', { class: 'aqfoot' }, h('button', { id: 'aqClose', class: 'pri', onclick: () => this.hooks.close(), text: 'Close' })));
  }

  showResult(r: SubmitReport): void {
    const o = r.outcome;
    const done = o.kind === 'sent' || o.kind === 'rejected';
    const close = h('button', { id: 'aqClose', class: done ? 'pri' : undefined, onclick: () => this.hooks.close(), text: 'Close' });
    const again = h('button', { id: 'aqRetry', class: o.kind === 'later' ? 'pri' : undefined, onclick: () => void this.retry(), text: 'Try again' });
    const extra: (HTMLElement | null)[] = [
      r.trimmed ? h('p', { class: 'sub', text: 'The order log was too long to send and was left out.' }) : null,
      r.othersSent ? h('p', { class: 'sub', text: `Also sent ${r.othersSent} earlier report${r.othersSent === 1 ? '' : 's'} saved on this phone.` }) : null,
    ];
    if (o.kind === 'sent') {
      this.draw('', this.head('Sent', false),
        h('p', { class: 'aqq', text: 'Report filed. Thank you.' }),
        o.url ? h('p', {}, h('a', { href: o.url, target: '_blank', rel: 'noopener', text: o.issue ? `Open issue #${o.issue}` : 'Open the issue' })) : null,
        ...extra, h('div', { class: 'aqfoot' }, close));
      return;
    }
    if (o.kind === 'rejected') {
      this.draw('', this.head('Not sent', false),
        h('p', { class: 'aqq', text: 'The server could not read this report, so it was not kept.' }),
        h('p', { class: 'sub', text: `Reason: ${o.error}` }), ...extra, h('div', { class: 'aqfoot' }, close));
      return;
    }
    const kept = r.stored ? 'Saved on this phone.' : 'Not sent, and this browser would not save it for later.';
    if (o.kind === 'signin') {
      this.draw('', this.head('Sign in to send', false),
        h('p', { class: 'aqq', text: `${kept} Sign in once, then come back and press Try again.` }),
        ...extra,
        h('div', { class: 'aqfoot' },
          close, again,
          h('a', { class: 'btn', id: 'aqSignIn', href: '/api/aar', target: '_blank', rel: 'noopener', text: 'Sign in' })));
      return;
    }
    this.draw('', this.head('Saved for later', false),
      h('p', { class: 'aqq', text: r.stored ? 'Saved on this phone. It will send the next time the game loads.' : kept }),
      h('p', { class: 'sub', text: o.reason === 'offline' ? 'The phone looks offline.' : `The server said: ${o.reason}.` }),
      ...extra, h('div', { class: 'aqfoot' }, close, again));
  }
}
