import assert from 'node:assert/strict';
import test from 'node:test';
import { prism, shadowTest } from '../src/index.mjs';

const box = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
const bounds = [-40, -40, 40, 40];

test('a low eastern sun projects farther west; a western sun reverses the trail', () => {
  const building = prism([box(0, 0, 10, 10)], 0, 10);
  const steep = shadowTest([building], [1, 1, 0], 0, bounds);
  const shallow = shadowTest([building], [1, 0.5, 0], 0, bounds);
  const west = shadowTest([building], [-1, 1, 0], 0, bounds);
  assert.equal(steep([-8, 5]), true);
  assert.equal(steep([-16, 5]), false);
  assert.equal(shallow([-16, 5]), true);
  assert.equal(shallow([-16, -5]), false);
  assert.equal(west([-8, 5]), false);
  assert.equal(west([15, 5]), true);
});

test('receiver height, courtyard holes and elevated casters affect visibility', () => {
  const building = prism([box(0, 0, 10, 10), box(3, 3, 7, 7)], 5, 10);
  const zenith = shadowTest([building], [0, 1, 0], 0, bounds);
  assert.equal(zenith([5, 5]), false);
  assert.equal(zenith([1, 1]), true);
  assert.equal(shadowTest([building], [0, 1, 0], 16, bounds)([1, 1]), false);
  assert.equal(shadowTest([building], [1, 1, 0], 0, bounds)([9, 1]), false);
  assert.equal(shadowTest([building], [1, 1, 0], 12, bounds)([-2, 1]), true);
  assert.throws(() => shadowTest([building], [1, 0, 0], 0, bounds), /above the horizon/);
});
