// Settings: only what the game really has today. Both are the battle's own (its Controls page has them too)
// and are kept on this device.
import { InputPrefs, type ProfileName } from '../render/input/prefs';
import { h } from '../ui/aar/dom';
import type { Page } from './page';

export function settingsPage(backLabel: string, prefs: Pick<InputPrefs, 'profile' | 'edgeScroll' | 'setProfile' | 'setEdgeScroll'> = new InputPrefs()): Page {
  const mouse: readonly [ProfileName, string, string][] = [
    ['desktop', 'Mouse and keyboard', 'The left button selects and orders, the wheel zooms.'],
    ['touch', 'Touch', 'The left button drags the ground, as a finger does.'],
  ];
  const edge = h('input', { type: 'checkbox', checked: prefs.edgeScroll, onchange: () => prefs.setEdgeScroll(edge.checked) });
  return {
    title: 'Settings', backLabel,
    body: [h('section', { class: 'panel' }, h('h2', { text: 'Battle controls' }),
      h('fieldset', {}, h('legend', { text: 'What the mouse does' }), ...mouse.map(([id, label, says]) =>
        h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'mouse', value: id, checked: prefs.profile === id, onchange: () => prefs.setProfile(id) }), h('span', {}, label, h('small', { text: says }))))),
      h('label', { class: 'choice' }, edge, h('span', {}, 'Edge scrolling', h('small', { text: 'With mouse and keyboard, the view moves when the pointer rests at the edge of the window.' }))),
      h('p', { class: 'quiet', text: 'Touch works either way. These are kept on this device.' }))],
  };
}
