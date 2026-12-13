import assert from 'node:assert/strict';
import { test } from 'node:test';
import { treeStyle } from '../src/index.mjs';

test('DataSF botanical names select family colors and different crown profiles', () => {
  const style = species => treeStyle({ treeid: 42, species });
  assert.equal(style('Tristaniopsis laurina :: Swamp Myrtle').color, style('Lophostemon confertus :: Brisbane Box').color);
  assert.equal(style('Agonis flexuosa :: Peppermint Willow').group, 'myrtle');
  assert.equal(style('Lyonothamnus floribundus subsp. asplenifolius :: Santa Cruz Ironwood').group, 'rose');
  assert.equal(style('Rhaphiolepis indica :: India Hawthorn').group, 'rose');
  assert.notEqual(style('Ficus retusa :: Fig').color, style('Platanus x hispanica :: London Plane').color);
  assert.equal(style('Phoenix canariensis :: Canary Island Date Palm').shape, 'palm');
  assert.equal(style('Pinus radiata :: Monterey Pine').shape, 'spire');
  assert.equal(style('Tree(s) ::').group, 'unknown');
  assert.equal(style('Acer rubrum :: Red Maple').group, 'other');
});

test('DBH controls size, falling back to plot width and then a seeded default', () => {
  const tree = { treeid: '8', species: 'Pyrus kawakamii' };
  const small = treeStyle({ ...tree, mapdbh: '4', plotsize: 'Width 8ft' });
  const large = treeStyle({ ...tree, mapdbh: '28' });
  const wide = treeStyle({ ...tree, mapdbh: 'n/a', plotsize: 'Width 8ft' });
  const empty = treeStyle({ ...tree, mapdbh: '0', plotsize: 'Width 0ft' });
  assert.ok(large.radius > wide.radius && wide.radius > empty.radius && empty.radius > small.radius);
  assert.ok(large.height > small.height);
  assert.deepEqual(small, treeStyle({ ...tree, mapdbh: '3-5' }));
  assert.notEqual(empty.yaw, treeStyle({ ...tree, treeid: '136' }).yaw);
});
