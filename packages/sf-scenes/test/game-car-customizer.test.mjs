import assert from 'node:assert/strict';
import test from 'node:test';
import { attachCarCustomizer } from '../src/game-car-customizer.mjs';
import { CarAsset, PLAYER_CAR } from '../src/vehicles/car-asset.mjs';

test('Escape releases Paint focus without configuring the car', t => {
  const fields = [];
  class Control extends EventTarget {
    append() {}
    add() {}
    blur() { this.focused = false; }
  }
  const originalDocument = globalThis.document;
  const originalOption = globalThis.Option;
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
    if (originalOption === undefined) delete globalThis.Option;
    else globalThis.Option = originalOption;
  });
  globalThis.document = { createElement: () => {
    const field = new Control();
    fields.push(field);
    return field;
  } };
  globalThis.Option = class {};

  const asset = new CarAsset(PLAYER_CAR);
  const model = asset.model;
  const update = t.mock.fn();
  attachCarCustomizer({ after() {} }, asset, update, new AbortController().signal);
  const paint = fields.find(field => field.id === 'car-paint');
  paint.focused = true;
  paint.dispatchEvent(Object.assign(new Event('keydown'), { key: ' ' }));
  assert.equal(paint.focused, true);
  paint.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  assert.equal(paint.focused, false);
  assert.equal(asset.model, model);
  assert.equal(update.mock.callCount(), 0);
});
