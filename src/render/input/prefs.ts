// Which input profile drives the mouse, and the desktop settings, remembered in localStorage.
//
// The default comes from what the device can do, not from the browser's name: a fine pointer that
// can hover (a mouse or trackpad) picks the desktop profile, anything else the touch profile.
// ?input=desktop or ?input=touch in the URL overrides it for one visit (QA uses this); the
// switch in the controls overlay overrides it and is remembered.
//
// Touch gestures work in both profiles, so hybrid devices (an iPad with a keyboard, a touch
// laptop) never lose them. The profile only decides what the mouse does and which hints show.

export type ProfileName = 'desktop' | 'touch';

const KEY = 'rome.input';

interface Stored { profile?: ProfileName; edgeScroll?: boolean }

function load(): Stored {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Stored; } catch { return {}; }
}

/** What the device suggests: desktop for a fine pointer that hovers. */
export function deviceProfile(): ProfileName {
  const mm = typeof matchMedia === 'function' ? matchMedia : null;
  return mm && mm('(pointer: fine)').matches && mm('(hover: hover)').matches ? 'desktop' : 'touch';
}

export class InputPrefs {
  private stored: Stored = load();
  private urlProfile: ProfileName | null;
  private readonly listeners: (() => void)[] = [];

  constructor() {
    const q = new URLSearchParams(location.search).get('input');
    this.urlProfile = q === 'desktop' || q === 'touch' ? q : null;
  }

  get profile(): ProfileName { return this.urlProfile ?? this.stored.profile ?? deviceProfile(); }
  /** True when the mouse follows the desktop scheme. */
  get desktop(): boolean { return this.profile === 'desktop'; }
  /** Pan when the mouse rests at the edge of the window (desktop profile only). */
  get edgeScroll(): boolean { return this.stored.edgeScroll ?? true; }

  setProfile(p: ProfileName): void { this.urlProfile = null; this.save({ profile: p }); }
  setEdgeScroll(on: boolean): void { this.save({ edgeScroll: on }); }
  onChange(f: () => void): void { this.listeners.push(f); }

  private save(patch: Stored): void {
    this.stored = { ...this.stored, ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(this.stored)); } catch { /* private mode: keep it for this visit */ }
    for (const f of this.listeners) f();
  }
}
