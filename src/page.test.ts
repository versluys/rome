import { describe, expect, it } from 'vitest';
import { pageAt } from './page';

describe('which page an address opens', () => {
  it('opens the main menu at the root, and where it was before', () => {
    for (const p of ['/', '', '/play', '/play/']) expect(pageAt(p, '')).toBe('menu');
    expect(pageAt('/', '?from=mail')).toBe('menu'); expect(pageAt('/play', '?seed=7')).toBe('menu');
    expect(pageAt('/no-such-page', '')).toBe('menu');
  });
  it('opens the sandbox battle at /battle, with whatever it is asked for', () => {
    for (const s of ['', '?seed=7', '?big=5000', '?field=x&map=1']) expect(pageAt('/battle', s)).toBe('battle');
    expect(pageAt('/battle/', '')).toBe('battle');
  });
  it('opens the naval test battle at /naval', () => {
    for (const s of ['', '?seed=7', '?mine=fin&theirs=span']) expect(pageAt('/naval', s)).toBe('naval');
    expect(pageAt('/naval/', '')).toBe('naval');
  });
  it('keeps links to a battle from before', () => {
    for (const s of ['?seed=123', '?big=5000', '?field=x', '?input=touch', '?style=a']) expect(pageAt('/', s)).toBe('battle');
  });
  it('keeps the pages open to everyone', () => {
    expect(pageAt('/', '?view=map')).toBe('map'); expect(pageAt('/', '?view=field&f=x')).toBe('field'); expect(pageAt('/', '?view=listen')).toBe('listen');
    expect(pageAt('/', '?view=other')).toBe('menu');
  });
});
