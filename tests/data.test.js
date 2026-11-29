import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elements, bySymbol } from './helpers.js';
import { gridPosition, tableLayout, groupLabel, FAMILIES } from '../js/core/elements.js';
import { elementPool, DIFFICULTIES } from '../js/core/pools.js';

test('118 elements, numbered 1–118, unique symbols', () => {
  assert.equal(elements.length, 118);
  elements.forEach((el, i) => assert.equal(el.number, i + 1));
  assert.equal(new Set(elements.map((e) => e.symbol)).size, 118);
});

test('every family is a known family', () => {
  for (const el of elements) assert.ok(FAMILIES.includes(el.family), `${el.symbol}: ${el.family}`);
});

test('positions match the spec (§7)', () => {
  assert.deepEqual([bySymbol('Ne').group, bySymbol('Ne').period], [18, 2]);
  assert.deepEqual([bySymbol('Fe').group, bySymbol('Fe').period], [8, 4]);
  assert.deepEqual([bySymbol('Hf').group, bySymbol('Hf').period], [4, 6]);
  assert.deepEqual([bySymbol('Og').group, bySymbol('Og').period], [18, 7]);
  const ce = bySymbol('Ce');
  assert.deepEqual([ce.group, ce.fRow, ce.fCol], [null, 'lanthanide', 2]);
  const lr = bySymbol('Lr');
  assert.deepEqual([lr.group, lr.fRow, lr.fCol], [null, 'actinide', 15]);
});

test('group labels', () => {
  assert.equal(groupLabel(1), 'IA');
  assert.equal(groupLabel(8), 'VIIIB');
  assert.equal(groupLabel(10), 'VIIIB');
  assert.equal(groupLabel(11), 'IB');
  assert.equal(groupLabel(18), 'VIIIA');
});

test('no two cells share a grid position', () => {
  const seen = new Set();
  for (const cell of tableLayout(elements)) {
    const key = `${cell.row},${cell.col}`;
    assert.ok(!seen.has(key), `duplicate cell at ${key}`);
    seen.add(key);
  }
});

test('f-block rows sit under groups 3–17', () => {
  assert.deepEqual(gridPosition(bySymbol('La')), { row: 10, col: 4 });
  assert.deepEqual(gridPosition(bySymbol('Lr')), { row: 11, col: 18 });
});

test('school masses (§4.1)', () => {
  const m = (s) => bySymbol(s).massSchool;
  assert.equal(m('O'), 16);
  assert.equal(m('Cl'), 35.5);
  assert.equal(m('Cu'), 64);
  assert.equal(m('Fe'), 56);
  assert.equal(m('Zn'), 65);
  assert.equal(m('U'), 238);
  assert.equal(m('Tc'), null);
  assert.equal(m('Pm'), null);
  for (const el of elements.filter((e) => e.number > 92)) assert.equal(el.massSchool, null, el.symbol);
});

test('pool sizes (§7)', () => {
  const sizes = Object.fromEntries(DIFFICULTIES.map((d) => [d, elementPool(d, elements).length]));
  assert.deepEqual(sizes, { easy: 20, medium: 37, hard: 92, impossible: 118 });
  const hard = elementPool('hard', elements).map((e) => e.symbol);
  assert.ok(hard.includes('Tc') && hard.includes('Pm') && hard.includes('U') && !hard.includes('Np'));
});
