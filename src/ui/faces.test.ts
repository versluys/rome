import { describe, expect, it } from 'vitest';
import { GENERALS } from '../data/officers';
import { FACTIONS } from '../shared/campaign';
import { faceOf, GENERAL_FACES } from './faces';

describe('the faces of generals', () => {
  it('belong to the first three names of each people, so a painted general comes first', () => {
    expect(Object.keys(GENERAL_FACES).sort()).toEqual(FACTIONS.flatMap(f => GENERALS[f].slice(0, 3)).sort());
    expect(new Set(Object.values(GENERAL_FACES)).size).toBe(12);
  });
  it('are for that one general and the heirs, and for nobody else', () => {
    expect(faceOf('General Aurelio')).toBeTruthy(); expect(faceOf('General Livara')).toBeTruthy();
    for (const n of ['General Aurelio II', 'Captain Aurelio', 'General Silvano', 'General', 'General constructor']) expect(faceOf(n)).toBeUndefined();
  });
});
