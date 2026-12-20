// Learn: reactions in the lab (SPEC §O5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en, memoryStorage, vi } from './helpers.js';
import { buildChem } from '../js/core/chem/chem.js';
import { atomCounts } from '../js/core/chem/formula.js';
import { createI18n } from '../js/core/i18n.js';
import { createProgress } from '../js/core/progress.js';
import { reactionRuleText } from '../js/core/modes/compounds.js';
import { buildMixes, effectsOf, equationParts, labChem, mix, optionLabel, settle } from '../js/core/learn/mix.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const game = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const chem = labChem(game);
const mixes = buildMixes(chem);
const appearance = read('data/appearance.json');
const put = (...f) => mix(mixes, f);
const heat = (...f) => mix(mixes, f, { heated: true });
const effects = (r) => effectsOf(chem, appearance, r);
const written = (r) => equationParts(r, effects(r), (k) => k).map((p) => p.text ?? (p.arrow ? ` -${p.arrow}-> ` : ' → ')).join('');

test('every reaction in the game can be made in the lab', () => {
  for (const r of game.reactions) {
    const inputs = r.promptReactants ?? r.reactants;
    const result = heat(...inputs);
    const made = result.outcome === 'choose' ? result.options.map((o) => settle(o, true).reaction) : [result.reaction];
    assert.ok(made.some((x) => x?.id === r.id), r.id);
    if (inputs.length === 2) assert.deepEqual(heat(...[...inputs].reverse()).outcome, result.outcome);
  }
  for (const p of game.reactPairs) {
    const result = put(...p.reactants);
    if (result.outcome === 'choose') continue;
    assert.equal(result.outcome, p.reacts ? 'reacts' : 'none', p.id);
  }
});

test('all reactions are balanced, and only use substances the lab has', () => {
  for (const r of mixes.byId.values()) {
    const total = {};
    [...r.reactants, ...r.products].forEach((f, i) => {
      assert.ok(chem.get(f), f);
      for (const [el, n] of Object.entries(atomCounts(f))) total[el] = (total[el] ?? 0) + n * r.coefficients[i] * (i < r.reactants.length ? 1 : -1);
    });
    assert.ok(Object.values(total).every((n) => n === 0), r.id);
  }
  assert.equal(game.get('NH3'), undefined); // the quizzes' own list is untouched
});

test('equations show ↓, ↑ and the condition', () => {
  assert.equal(written(put('CuSO4', 'NaOH').reaction), '2NaOH + CuSO₄ → Cu(OH)₂↓ + Na₂SO₄');
  assert.equal(written(put('CaCO3', 'HCl').reaction), 'CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑');
  assert.equal(written(put('CO2', 'Ca(OH)2').reaction), 'CO₂ + Ca(OH)₂ → CaCO₃↓ + H₂O');
  assert.equal(written(put('CaO', 'H2O').reaction), 'CaO + H₂O → Ca(OH)₂');
  assert.equal(written(heat('Cu(OH)2').reaction), 'Cu(OH)₂ -heat-> CuO + H₂O');
  assert.equal(written(heat('CuO', 'CO').reaction), 'CuO + CO -heat-> Cu + CO₂'); // a gas went in: no ↑
});

test('the outcomes that are not a reaction', () => {
  assert.equal(put('Fe', 'S').outcome, 'needsHeat');
  assert.equal(put('Cu', 'HCl').none.why, 'metalAcid');
  assert.equal(put('NaCl', 'KNO3').none.why, 'dissolved');
  assert.equal(put('NaCl', 'KCl').none.why, 'shared');
  assert.equal(put('NaCl', 'H2O').none.why, 'dissolves');
  assert.equal(put('AgCl', 'H2O').none.why, 'staysSolid');
  assert.equal(put('CuO', 'H2O').none.why, 'oxideWater');
  assert.equal(put('Cu', 'H2O').none.why, 'coldWater');
  assert.equal(put('CO', 'NaOH').none.why, 'neutralOxide');
  assert.equal(heat('NaOH').none.why, 'heatStable');
  assert.equal(put('NaCl', 'NaCl').outcome, 'same');
});

test('no data means unknown, never "no reaction"', () => {
  for (const pair of [['Al', 'NaOH'], ['HCl', 'HNO3'], ['AgCl', 'NaNO3'], ['Fe(NO3)2', 'HCl'], ['H2SO4', 'NaCl'], ['Mg', 'H2O']]) {
    assert.equal(put(...pair).outcome, 'unknown', pair.join(' + '));
  }
  assert.equal(heat('KNO3').outcome, 'unknown');
});

test("the acid's strength is the player's choice", () => {
  const { outcome, options } = put('Cu', 'H2SO4');
  assert.equal(outcome, 'choose');
  const pick = (label) => settle(options.find((o) => optionLabel(o) === label));
  assert.equal(pick('dilute').outcome, 'none');
  assert.deepEqual(pick('conc').reaction.products, ['CuSO4', 'SO2', 'H2O']);
});

test('families the quizzes only sample', () => {
  assert.deepEqual(put('K2CO3', 'HCl').reaction.products, ['KCl', 'H2O', 'CO2']);
  assert.deepEqual(put('NH4Cl', 'NaOH').reaction.products, ['NaCl', 'NH3', 'H2O']);
  assert.deepEqual(heat('NaHCO3').reaction.products, ['Na2CO3', 'CO2', 'H2O']);
  assert.equal(put('CuS', 'HCl').outcome, 'unknown'); // dilute acids don't dissolve it
});

test('what it looks like', () => {
  const silver = effects(put('AgNO3', 'NaCl').reaction);
  assert.deepEqual(silver.solids, [{ formula: 'AgCl', kind: 'precipitate', color: 'white', texture: 'curdy' }]);
  const iron = effects(put('Fe', 'CuSO4').reaction);
  assert.deepEqual([iron.from, iron.to, iron.solids[0].kind, iron.solids[0].color], ['blue', 'paleGreen', 'metal', 'red']);
  assert.deepEqual(effects(put('HNO3', 'Cu').options.find((o) => o.gas === 'NO2')).gases, [{ formula: 'NO2', color: 'brown' }]);
  assert.equal(effects(heat('Cu(OH)2').reaction).solids[0].color, 'black');
  for (const groups of [appearance.solids, appearance.drySolids, appearance.metals, appearance.solutions, appearance.gases.colors]) {
    for (const key of Object.keys(groups)) assert.match(appearance.colors[key], /^#[0-9a-f]{6}$/);
  }
});

test('everything has its words, in both languages', () => {
  const used = new Set();
  for (const key of Object.keys(appearance.colors)) used.add(`color.${key}`);
  for (const key of Object.keys(appearance.textures)) used.add(`lab.texture.${key}`);
  for (const r of mixes.byId.values()) for (const g of effects(r).gases) used.add(`lab.gas.${g.formula}`);
  for (const [n] of mixes.none.values()) if (!['metalAcid', 'metalSalt', 'neutralOxide'].includes(n.why)) used.add(`lab.none.${n.why}`);
  for (const kind of ['precipitate', 'metal', 'solid']) used.add(`lab.see.${kind}`);
  for (const locale of [en, vi]) {
    for (const key of used) assert.ok(locale.messages[key], `${locale.locale} ${key}`);
    const i18n = createI18n(locale, en);
    const elementName = (s) => i18n.elementName(elements.find((e) => e.symbol === s).number);
    for (const r of mixes.byId.values()) {
      const text = i18n.has(`lab.rx.${r.type}`) ? i18n.t(`lab.rx.${r.type}`, { species: '' }) : reactionRuleText(r, { i18n, chem, elementName });
      assert.ok(text && !/\{|undefined/.test(text), `${r.id}: ${text}`);
    }
  }
});

test('the notebook keeps each reaction once, between visits', () => {
  const storage = memoryStorage();
  const progress = createProgress(storage);
  assert.equal(progress.addToNotebook('a'), true);
  assert.equal(progress.addToNotebook('a'), false);
  assert.deepEqual(createProgress(storage).notebook, ['a']);
});
