import { describe, expect, it } from 'vitest';
import { MOST_SQUADRONS } from '../../shared/naval';
import { FULL, lead, MOST, NONE, owners, read, squadrons, step, total } from './choice';

describe('the choice of ships', () => {
  const d = { ...NONE, sunbeak: 3 };
  it('is read from the address, one kind or several', () => {
    expect(read('span', d)).toEqual({ ...NONE, span: FULL }); expect(read('span:9,fin:6', d)).toEqual({ span: 9, sunbeak: 0, fin: 6 });
    for (const bad of [null, '', 'whale', 'span:0', 'span:-3', 'span:x', ':', 'span:0,fin:0']) expect(read(bad, d), `${bad}`).toEqual(d);
    expect(read('fin:2.9,whale:4', d)).toEqual({ ...NONE, fin: 2 }); expect(read('span:15,fin:15', d)).toEqual({ span: 15, sunbeak: 0, fin: 5 }); expect(read('span:99', d).span).toBe(MOST); expect(read('fin:4,fin:7', d).fin).toBe(7);
  });
  it('goes up and down by one ship, never under none and never over the most', () => {
    expect(step(NONE, 'fin', -1)).toEqual(NONE); let c = NONE; for (let i = 0; i < 30; i++) c = step(c, i % 2 ? 'fin' : 'span', 1);
    expect(total(c)).toBe(MOST); expect(total(step(step(c, 'fin', -1), 'sunbeak', 1))).toBe(MOST);
  });
  it('makes squadrons of three of one kind, the last one smaller, and never more than eight', () => {
    expect(squadrons({ span: 7, sunbeak: 0, fin: 2 })).toEqual({ navies: ['span', 'span', 'span', 'fin'], sizes: [3, 3, 1, 2] });
    for (let a = 0; a <= MOST; a++) for (let b = 0; a + b <= MOST; b++) { const c = { span: a, sunbeak: b, fin: MOST - a - b }, q = squadrons(c); expect(q.sizes.reduce((n, x) => n + x, 0)).toBe(MOST); expect(q.navies.length).toBeLessThanOrEqual(MOST_SQUADRONS); expect(Math.min(...q.sizes)).toBeGreaterThan(0); }
  });
  it('gives each side its own faction, by the address or by whose ships it has most of', () => {
    const span = { ...NONE, span: 9, fin: 3 }, fin = { ...NONE, fin: 18 };
    expect(owners(null, null, span, fin)).toEqual(['valley', 'cascadia']); expect(owners('basin', null, span, fin)).toEqual(['basin', 'cascadia']); expect(owners('whale', 'southland', fin, fin)).toEqual(['cascadia', 'southland']);
    for (const [a, b] of [[null, null], ['cascadia', null], ['cascadia', 'cascadia'], [null, 'cascadia']] as const) { const o = owners(a, b, fin, fin); expect(o[0]).toBe('cascadia'); expect(o[1]).not.toBe('cascadia'); }
    expect(lead(['valley', 'basin'], 0, 'southland')).toEqual(['southland', 'basin']); expect(lead(['valley', 'basin'], 0, 'basin')).toEqual(['basin', 'valley']); expect(lead(['valley', 'basin'], 1, 'valley')).toEqual(['basin', 'valley']);
  });
});
