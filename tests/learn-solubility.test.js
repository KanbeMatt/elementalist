// Learn: the solubility chart (SPEC §O6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { en, vi } from './helpers.js';
import { buildChem } from '../js/core/chem/chem.js';
import { isSoluble } from '../js/core/chem/solubility.js';
import { buildChart, chartIons, RULES, ruleFor, solidColor } from '../js/core/learn/solubilityChart.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const appearance = read('data/appearance.json');
const chart = buildChart(chem);
const status = (c, a) => chart.get(`${c}|${a}`).status;

test('well-known cells', () => {
  assert.equal(status('Ba^2+', 'SO4^2-'), 'insoluble');
  assert.equal(status('Na^+', 'CO3^2-'), 'soluble');
  assert.equal(status('Ca^2+', 'OH^-'), 'slight');
  assert.equal(status('Al^3+', 'CO3^2-'), 'none', 'does not exist');
  assert.equal(status('Al^3+', 'S^2-'), 'none', 'breaks down in water');
  assert.equal(status('H^+', 'CO3^2-'), 'none', 'H₂CO₃ breaks down');
  assert.equal(status('H^+', 'SO4^2-'), 'soluble');
  assert.equal(status('H^+', 'OH^-'), 'none', 'that is water');
});

test('every ion in the game is on the full chart, except O²⁻', () => {
  const { cations, anions } = chartIons(true);
  assert.deepEqual([...cations].sort(), ['H^+', ...chem.cations.keys()].sort());
  assert.deepEqual([...anions].sort(), [...chem.anions.keys()].filter((a) => a !== 'O^2-').sort());
});

test('the rules explain every cell, and agree with the quiz table', () => {
  for (const [key, cell] of chart) {
    if (cell.status === 'none') continue;
    const [c, a] = key.split('|');
    assert.ok(cell.rule, key);
    const expected = c === 'H^+' || isSoluble(c, a) ? 'soluble' : 'insoluble';
    assert.equal(ruleFor(c, a).says, expected, `${key}: rule ${cell.rule.id}`);
  }
});

test('the simple view needs only the simple rules', () => {
  const { cations, anions } = chartIons(false);
  for (const c of cations) for (const a of anions) assert.ok(!chart.get(`${c}|${a}`).rule?.extra, `${c} ${a}`);
  assert.equal(RULES.filter((r) => !r.extra).length, 8);
});

test('colours: real solids only, listed once, named in both languages', () => {
  const listed = Object.values(appearance.solids).flat();
  assert.equal(new Set(listed).size, listed.length);
  const solids = new Set([...chart.values()].filter((c) => ['insoluble', 'slight'].includes(c.status)).map((c) => c.formula));
  for (const f of listed) assert.ok(solids.has(f), `${f} is not a solid on the chart`);
  for (const key of Object.keys(appearance.solids)) {
    assert.match(appearance.colors[key], /^#[0-9a-f]{6}$/);
    assert.ok(en.messages[`color.${key}`] && vi.messages[`color.${key}`], key);
  }
  assert.equal(solidColor(appearance, 'Fe(OH)3'), 'redBrown');
  assert.equal(solidColor(appearance, 'NaCl'), null);
});

test('dynamic texts exist in both languages', () => {
  const keys = [
    ...['soluble', 'insoluble', 'slight', 'none'].flatMap((s) => [`learn.sol.${s}`, `learn.mark.${s}`]),
    'header.play', 'header.learn', 'learn.rule.soluble', 'learn.rule.solubleExcept', 'learn.rule.insoluble', 'learn.rule.insolubleExcept',
  ];
  for (const k of keys) assert.ok(en.messages[k] && vi.messages[k], k);
});
