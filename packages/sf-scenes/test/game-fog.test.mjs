import assert from 'node:assert/strict';
import test from 'node:test';
import { fogRequested, fogSun } from '../src/game-fog.mjs';

const city = { route: { city: true } };

test('the city drive draws through Fly for Fog when the viewer or the address asks', () => {
  assert.equal(fogRequested(city), false);
  assert.equal(fogRequested({ ...city, renderer: 'fog' }), true);
  assert.equal(fogRequested({ ...city, renderer: 'fog' }, '?renderer=plain'), false);
  assert.equal(fogRequested(city, '?renderer=fog'), true);
});

test('only the city drive has the fog world to draw', () => {
  const bridge = { route: { bridge: {} }, renderer: 'fog' };
  assert.equal(fogRequested(bridge), false);
  assert.equal(fogRequested(bridge, '?renderer=fog'), false);
});

test('a flat or unlit city drive keeps the plain renderer', () => {
  for (const streaming of [{ flat: true }, { streetlights: false }]) {
    assert.equal(fogRequested({ ...city, streaming, renderer: 'fog' }), false);
    assert.equal(fogRequested({ ...city, streaming }, '?renderer=fog'), false);
  }
  assert.equal(fogRequested({ ...city, streaming: { flat: false, streetlights: true } }, '?renderer=fog'), true);
});

test('the sun follows the game clock over the city', () => {
  const noon = fogSun(Date.parse('2026-07-25T13:15:00-07:00'));
  const dusk = fogSun(Date.parse('2026-07-25T20:20:00-07:00'));
  assert.ok(noon.direction[1] > 0.8);
  assert.ok(noon.elevation > dusk.elevation);
  assert.ok(Math.abs(noon.hour - 12) < 1);
  assert.ok(dusk.hour > 18 && dusk.hour < 20);
});
