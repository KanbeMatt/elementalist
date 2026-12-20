// Learn: the lab, building compounds from ions (SPEC §O4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en, vi } from './helpers.js';
import { buildChem } from '../js/core/chem/chem.js';
import { createI18n } from '../js/core/i18n.js';
import { chargeSum, combine, findSubstance, formulaParts, labIons, partsOf, suggest, suggestionIndex } from '../js/core/learn/lab.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const language = (locale) => {
  const i18n = createI18n(locale, en);
  return { chem: i18n.chem, elementNames: (s) => i18n.elementNames(elements.find((e) => e.symbol === s).number) };
};
const languages = [language(en), language(vi)];
const find = (text) => findSubstance(text, chem, languages);
const formulaOf = (text) => find(text)?.species?.formula;

test('the missing pieces: Ba²⁺ + PO₄³⁻ needs 3 and 2', () => {
  const r = combine(chem, 'PO4^3-', 'Ba^2+'); // order doesn't matter
  assert.equal(r.species.formula, 'Ba3(PO4)2');
  assert.deepEqual(r.counts, [3, 2]);
  assert.equal(r.units, 6);
  assert.equal(chargeSum(r), '3 × (+2) + 2 × (−3) = 0');
  assert.deepEqual(formulaParts(r), ['Ba₃', '(PO₄)₂']);
});

test('H⁺ builds acids and water', () => {
  assert.equal(combine(chem, 'H^+', 'SO4^2-').species.formula, 'H2SO4');
  assert.equal(combine(chem, 'H^+', 'OH^-').species.formula, 'H2O');
  assert.deepEqual(combine(chem, 'H^+', 'O^2-').counts, [2, 1]);
  assert.equal(combine(chem, 'H^+', 'HCO3^-').reason, 'acidAnion');
});

test('pairs that do not exist say why, in both languages', () => {
  assert.equal(combine(chem, 'Al^3+', 'CO3^2-').reason, 'carbonate3');
  assert.equal(combine(chem, 'Ag^+', 'OH^-').reason, 'hydroxide');
  assert.equal(combine(chem, 'Na^+', 'K^+').reason, 'bothCations');
  assert.equal(combine(chem, 'Cl^-', 'O^2-').reason, 'bothAnions');
});

test('every pair in the tray makes a balanced compound or gives a reason', () => {
  const { cations, anions } = labIons(chem);
  assert.equal(cations.length, 22);
  for (const c of cations) {
    for (const a of anions) {
      const r = combine(chem, c.id, a.id);
      if (r.ok) {
        assert.ok(r.species, `${c.id} ${a.id}`);
        assert.equal(r.counts[0] * c.charge + r.counts[1] * a.charge, 0);
        if (r.species.formula !== 'H2O') assert.ok(formulaParts(r), r.species.formula);
      } else {
        for (const l of [en, vi]) assert.ok(l.messages[`lab.why.${r.reason}`], r.reason);
      }
    }
  }
  assert.ok(labIons(chem, 'easy').cations.every((i) => i.level === 'easy'));
});

test('typing a formula', () => {
  assert.equal(formulaOf('Ba3(PO4)2'), 'Ba3(PO4)2');
  assert.equal(formulaOf('Ba₃(PO₄)₂'), 'Ba3(PO4)2');
  assert.equal(formulaOf('fe2o3'), 'Fe2O3');
  assert.equal(formulaOf('CO'), 'CO');
  assert.equal(formulaOf('HOH'), 'H2O');
  assert.equal(find('SO4 2-').ion.id, 'SO4^2-');
  assert.equal(find('Fe3+').ion.id, 'Fe^3+');
  assert.deepEqual([find('AgOH').cation.id, find('AgOH').anion.id], ['Ag^+', 'OH^-']);
  assert.deepEqual(find('NaCl2').species.map((s) => s.formula), ['NaCl']);
  assert.deepEqual(find('FeCl').species.map((s) => s.formula), ['FeCl2', 'FeCl3']);
  assert.equal(find('Xx9'), null);
  assert.equal(find('  '), null);
});

test('typing a name in either language', () => {
  assert.equal(formulaOf('barium phosphate'), 'Ba3(PO4)2');
  assert.equal(formulaOf('bari photphat'), 'Ba3(PO4)2');
  assert.equal(formulaOf('iron(III) oxide'), 'Fe2O3');
  assert.equal(formulaOf('sulfuric acid'), 'H2SO4');
  assert.equal(formulaOf('carbon dioxide'), 'CO2');
  assert.equal(formulaOf('iron'), 'Fe');
  assert.equal(formulaOf('sắt'), 'Fe');
  assert.equal(formulaOf('natri'), 'Na'); // older names too
  assert.equal(formulaOf('natri clorua'), 'NaCl');
  assert.deepEqual(find('iron chloride').species.map((s) => s.formula).sort(), ['FeCl2', 'FeCl3']);
});

test('every substance is found by its own formula and name', () => {
  for (const s of chem.species.values()) assert.equal(formulaOf(s.formula), s.formula);
  const index = suggestionIndex(chem, languages);
  for (const { species, label } of index.filter((_, i) => i % 8 === 0)) assert.equal(formulaOf(label), species.formula, label);
});

test('suggestions while typing', () => {
  const index = suggestionIndex(chem, languages);
  const shown = (text) => suggest(text, index).map((e) => e.species.formula);
  assert.equal(shown('Na2SO4')[0], 'Na2SO4');
  assert.ok(shown('sodium c').includes('NaCl'));
  assert.equal(shown('natri')[0], 'Na');
  assert.ok(shown('natri cl').includes('NaCl'));
  assert.ok(shown('Ca(').includes('Ca(OH)2'));
  assert.equal(shown('CO')[0], 'CO');
  assert.ok(shown('a').length <= 8);
  assert.deepEqual(shown(''), []);
});

test('only compounds of ions are taken apart', () => {
  assert.deepEqual(partsOf(chem, chem.get('Al2(SO4)3')).counts, [2, 3]);
  for (const f of ['CO2', 'Fe', 'H2O', 'Fe3O4']) assert.equal(partsOf(chem, chem.get(f)), null);
});
