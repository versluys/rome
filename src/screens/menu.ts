// The menu over the campaign map.
import { h } from '../ui/aar/dom';
import { button, explained, trouble, type Page } from './page';
import { SAVE_NAME_MAX, errorText, saveName } from './words';

export interface MenuActions {
  /** Why saving is refused now, or null. */
  refusal(): string | null;
  /** True when it was saved, false when the player thought better of it. */
  save(name: string): Promise<boolean>;
  go(where: 'load' | 'settings' | 'leave'): void;
}

export function menuPage(on: MenuActions): Page {
  const no = on.refusal(), wrong = trouble(), done = h('p', { role: 'status', class: 'good' });
  const box = h('input', { type: 'text', id: 'sgName', maxlength: SAVE_NAME_MAX, autocomplete: 'off' });
  let busy = false;
  const save = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    wrong.textContent = done.textContent = '';
    try {
      const n = saveName(box.value);
      if (!n.ok) { wrong.textContent = n.reason; box.focus(); return; }
      if (await on.save(n.name)) { done.textContent = `Saved as "${n.name}".`; box.value = ''; }
    } catch (e) { wrong.textContent = errorText(e); } finally { busy = false; }
  };
  const form = h('form', { onsubmit: e => { e.preventDefault(); void save(); } },
    explained(h('label', { for: 'sgName', text: 'Save under a name' }), `For example "Before the march north". ${SAVE_NAME_MAX} characters at most.\nThe game also saves by itself after your orders, at the end of every turn and just before each battle. It keeps the start of the turn as well.`), h('div', { class: 'row' }, box, h('button', { type: 'submit', class: 'main', text: 'Save' })));
  return {
    title: 'Menu', backLabel: 'Back to the map',
    body: [
      h('section', { class: 'panel' }, ...(no ? [h('h2', { text: 'Save under a name' }), h('p', { text: no })]
        : [form, wrong, done])),
      h('div', { class: 'row' }, button('Load', () => on.go('load')), button('Settings', () => on.go('settings')), button('Leave to the title', () => on.go('leave'))),
    ],
  };
}
