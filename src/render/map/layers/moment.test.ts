// What the map looks up for (#352): a city that grew, a building that stands, a sack, and nothing for what he has just ordered.
import { expect, it } from 'vitest';
import type { Place } from '../settlements/layout';
import { momentOf } from './moment';

const at = (more: Partial<Place> = {}): Place => ({ id: 'capital:x', x: 0, z: 0, size: 3, style: 'valley', ...more });

it('names what has happened between two pictures of a place', () => {
  const work = { building: 'market', level: 1, turns: 1 } as const;
  expect(momentOf(at(), at({ size: 4 }))).toBe('grown');
  expect(momentOf(at({ city: { work } }), at({ city: { stands: { market: 1 } } }))).toBe('market');
  expect(momentOf(at({ city: { stands: { market: 1 }, work: { ...work, level: 2 } } }), at({ city: { stands: { market: 2 } } }))).toBe('market');
  expect(momentOf(at(), at({ city: { stands: { range: 1 } } }))).toBe('range'); // its works were never on the screen
  expect(momentOf(at({ city: { stands: { market: 1 } } }), at({ style: 'basin', city: { burnt: ['market'] } }))).toBe('lost');
  expect(momentOf(at({ city: { work: { building: 'wall', level: 1, turns: 1 } } }), at({ city: { walled: true } }))).toBe('wall');
  expect(momentOf(at({ founded: true, works: { turns: 1 } }), at({ founded: true }))).toBe('founded');
  expect(momentOf(at({ slip: 'h', city: { work: { building: 'shipyard', level: 1, turns: 1 } } }), at({ slip: 'h', city: {} }))).toBe('shipyard');
});
it('says nothing of works he has just ordered, of a fire that is out, or of a new holder', () => {
  expect(momentOf(at(), at({ city: { work: { building: 'market', level: 1, turns: 2 } } }))).toBeNull();
  expect(momentOf(at(), at({ city: { grows: { size: 4, turns: 2 } } }))).toBeNull();
  expect(momentOf(at({ city: { burnt: [] } }), at())).toBeNull();
  expect(momentOf(at({ size: 3 }), at({ size: 4, style: 'basin' }))).toBeNull();
  expect(momentOf(undefined, at())).toBeNull();
});
