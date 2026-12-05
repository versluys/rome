// Playtest briefing: the card shown over the start screen, and a one-line reminder on the
// start screen itself, so Eric knows what this build changed and what to watch for.
// Owned by the Render / UI agent.
import { h } from './dom';
import type { Plan } from './questions';

const present = (els: (HTMLElement | null)[]): HTMLElement[] => els.filter((e): e is HTMLElement => e !== null);

function afterNote(plan: Plan): string {
  const n = plan.questions.length;
  return n ? `After the battle: ${n} short question${n === 1 ? '' : 's'}, about 2 minutes. You can skip them.` : '';
}

/** Contents of the briefing card. */
export function briefingCard(plan: Plan, onOk: () => void): HTMLElement[] {
  const ok = h('div', { class: 'act' }, h('button', { class: 'pri', id: 'brOk', onclick: onOk, text: 'Got it' }));
  const note = afterNote(plan);
  const b = plan.briefing;
  if (!b) {
    return present([
      h('p', { class: 'kick', text: 'Playtest briefing' }),
      h('h1', { text: 'Free battle' }),
      h('p', { text: plan.loaded
        ? 'Nothing new to look for in this build. Fight however you like.'
        : 'The briefing could not load, so there is nothing set to look for. Fight however you like.' }),
      note ? h('p', { class: 'sub', text: note }) : null,
      ok,
    ]);
  }
  const list = (lines: readonly string[]) => h('ul', {}, ...lines.map(l => h('li', { text: l })));
  return present([
    h('p', { class: 'kick', text: 'Playtest briefing' }),
    h('h1', { text: 'What to test' }),
    h('div', { class: 'brcols' },
      b.changed.length ? h('div', {}, h('h2', { text: 'What changed' }), list(b.changed)) : null,
      b.watch.length ? h('div', { class: 'brwatch' }, h('h2', { text: 'Watch for' }), list(b.watch)) : null),
    note ? h('p', { class: 'sub', text: note }) : null,
    ok,
  ]);
}

/** The reminder line at the top of the start screen. */
export function briefingStrip(plan: Plan, onOpen: () => void): HTMLElement[] {
  const b = plan.briefing;
  const text = b
    ? h('span', {}, h('b', { text: 'Testing: ' }), (b.watch.length ? b.watch : b.changed).join(' '))
    : h('span', {}, h('b', { text: 'Free battle: ' }), 'nothing new to look for in this build.');
  return [text, h('button', { id: 'brOpen', onclick: onOpen, text: 'Briefing' })];
}
