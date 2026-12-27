import { expect, it } from 'vitest';
import { apart } from './names';

it('units of one name are told apart, and the others keep theirs', () => {
  expect(apart(['Legion I', 'Marines', 'Legion I', 'Legion I'])).toEqual(['Legion I', 'Marines', 'Legion I (2)', 'Legion I (3)']);
});
