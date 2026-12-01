import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en } from './helpers.js';
import { buildChem, balance, equationText, REACTION_TYPES, LEVELS } from '../js/core/chem/chem.js';
import { checkFormula, display, atomCounts, sameCounts } from '../js/core/chem/formula.js';
import { checkName, compoundNames } from '../js/core/chem/names.js';
import { checkProducts } from '../js/core/chem/products.js';
import { isSoluble } from '../js/core/chem/solubility.js';
import { compoundsMode } from '../js/core/modes/compounds.js';
import { createI18n } from '../js/core/i18n.js';
import { createRng } from '../js/core/random.js';
import { Round } from '../js/core/round.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const i18n = createI18n(en);
const numberBySymbol = new Map(elements.map((e) => [e.symbol, e.number]));
const elementName = (s) => i18n.elementName(numberBySymbol.get(s));
const ctx = { chem, i18n, elementName, elements };

const nameOf = (f) => compoundNames(chem.get(f), i18n.chem, elementName).display;
const name = (formula, typed) => checkName(typed, chem.get(formula), i18n.chem, elementName);
const formula = (expected, typed) => checkFormula(typed, chem.get(expected));
const reaction = (type, ...reactants) => chem.reactions.find((r) => r.type === type && reactants.every((x, i) => r.reactants[i] === x));
const keys = (list) => list.map((x) => x.key);

// ---------- Generation (§B4) ----------

test('generated formulas match the spec (§B9)', () => {
  const expected = ['KCl', 'Na2O', 'MgO', 'Al2O3', 'CaCl2', 'AlCl3', 'Li2S', 'BaF2', 'Fe2O3', 'FeCl2', 'CuO', 'AgCl',
    'Ca(OH)2', 'Na2SO4', 'Al2(SO4)3', 'NH4Cl', '(NH4)2SO4', 'Mg3(PO4)2', 'Ca(NO3)2', 'SnO2', 'Cr2O3', 'NaHCO3'];
  for (const f of expected) assert.ok(chem.get(f), `${f} should exist`);
});

test('names', () => {
  assert.equal(nameOf('Fe2O3'), 'iron(III) oxide');
  assert.equal(nameOf('Al2(SO4)3'), 'aluminium sulfate');
  assert.equal(nameOf('(NH4)2SO4'), 'ammonium sulfate');
  assert.equal(nameOf('SO3'), 'sulfur trioxide');
  assert.equal(nameOf('H2SO3'), 'sulfurous acid');
  assert.equal(nameOf('Fe(OH)2'), 'iron(II) hydroxide');
  assert.equal(nameOf('KNO2'), 'potassium nitrite');
});

test('compounds that must never be generated', () => {
  for (const f of ['Al2(CO3)3', 'Fe2(CO3)3', 'CuCO3', 'AgOH', 'CuOH', 'NH4OH', 'FeI3', 'CuI2', 'Zn(HCO3)2']) {
    assert.equal(chem.get(f), undefined, `${f} should not exist`);
  }
  assert.ok(!chem.reactions.some((r) => r.reactants.includes('NaOH') && r.reactants.includes('KCl')), 'NaOH + KCl does not react');
  // Fe + Cl2 gives FeCl3 (Fe + HCl → FeCl2 is right, SPEC §J3).
  assert.ok(!chem.reactions.some((r) => r.type === 'metalNonmetal' && r.reactants[0] === 'Fe' && r.products.includes('FeCl2')));
});

test('categories', () => {
  assert.equal(chem.get('Na2O').category, 'oxide');
  assert.equal(chem.get('SO3').category, 'oxide');
  assert.equal(chem.get('H2SO4').category, 'acid');
  assert.equal(chem.get('Ca(OH)2').category, 'base');
  assert.equal(chem.get('CuSO4').category, 'salt');
});

test('difficulty pools (§B5)', () => {
  const salts = (lvl) => chem.compoundsFor('salt', lvl).map((c) => c.formula);
  assert.ok(salts('easy').includes('NaCl'));
  assert.ok(!salts('easy').includes('FeCl3'));
  assert.ok(salts('medium').includes('FeCl3'));
  assert.ok(!salts('medium').includes('NaHCO3'));
  assert.ok(salts('hard').includes('NaHCO3'));
  for (const lvl of LEVELS) {
    for (const t of REACTION_TYPES) {
      for (const r of chem.reactionsFor(t, lvl)) {
        for (const f of [...r.reactants, ...r.products]) {
          assert.ok(LEVELS.indexOf(chem.get(f).level) <= LEVELS.indexOf(lvl), `${r.id} uses ${f} above ${lvl}`);
        }
      }
    }
  }
});

// ---------- Formula checker (§B3.1) ----------

test('formula checker', () => {
  assert.equal(formula('Na2O', 'Na₂O').correct, true);
  assert.equal(formula('Na2O', 'Na 2 O').correct, true);
  const lower = formula('Na2O', 'na2o');
  assert.equal(lower.correct, true);
  assert.deepEqual(keys(lower.warnings), ['check.capitals']);
  assert.equal(formula('KCl', 'ClK').hint.key, 'check.order');
  assert.equal(formula('Ca(OH)2', 'CaO2H2').hint.key, 'check.brackets');
  assert.equal(formula('NaOH', 'Na(OH)').correct, true);
  assert.equal(formula('Al2O3', 'AlO').hint.key, 'check.charges');
  assert.equal(formula('H2SO4', 'SO4H2').hint.key, 'check.orderAcid');
  assert.equal(formula('NaCl', 'KCl').correct, false);
});

test('display and parsing', () => {
  assert.equal(display('Al2(SO4)3'), 'Al₂(SO₄)₃');
  assert.equal(display('2NaOH'), '2NaOH');
  assert.ok(sameCounts(atomCounts('(NH4)2SO4'), { N: 2, H: 8, S: 1, O: 4 }));
  assert.equal(atomCounts('na2o'), null);
  assert.equal(atomCounts('Ca(OH'), null);
});

// ---------- Name checker (§B3.2, §B9 table) ----------

test('name checker accepts form differences', () => {
  for (const [f, typed] of [['Fe2O3', 'iron (III) oxide'], ['Fe2O3', 'Iron III Oxide'], ['CuSO4', 'copper(II) sulphate'],
    ['SO3', 'sulfur trioxide'], ['N2O5', 'dinitrogen pentaoxide'], ['NO', 'nitric oxide'], ['Al2O3', 'aluminum oxide'],
    ['NaHCO3', 'sodium hydrogen carbonate'], ['NaHCO3', 'sodium hydrogencarbonate']]) {
    const r = name(f, typed);
    assert.equal(r.correct, true, `${typed}`);
    assert.deepEqual(r.warnings, [], `${typed} should have no warning`);
  }
});

test('name checker accepts with a warning', () => {
  const cases = [
    ['Fe2O3', 'iron(3) oxide', 'check.roman'],
    ['Fe2O3', 'ferric oxide', 'check.oldName'],
    ['CuSO4', 'copper(II) sulfat', 'check.spelling'],
    ['H2SO4', 'sulfuric', 'check.addAcid'],
    ['NaHCO3', 'sodium bicarbonate', 'check.oldName'],
  ];
  for (const [f, typed, key] of cases) {
    const r = name(f, typed);
    assert.equal(r.correct, true, typed);
    assert.ok(keys(r.warnings).includes(key), `${typed} → ${keys(r.warnings)}`);
  }
});

test('name checker rejects different compounds', () => {
  for (const [f, typed] of [['Fe2O3', 'iron(II) oxide'], ['CuSO4', 'copper(II) sulfite'], ['KNO3', 'potassium nitrite'],
    ['SO3', 'sulfur dioxide'], ['NaCl', 'sodium chlorate'], ['H2SO4', 'sulfurous acid']]) {
    assert.equal(name(f, typed).correct, false, typed);
  }
  const noCharge = name('Fe2O3', 'iron oxide');
  assert.equal(noCharge.correct, false);
  assert.equal(noCharge.hint.key, 'check.whichCharge');
});

// ---------- Reactions (§B6) ----------

test('reactions balance as in the spec', () => {
  const eq = (type, ...reactants) => equationText(reaction(type, ...reactants));
  assert.equal(eq('oxideWater', 'Na2O'), 'Na₂O + H₂O → 2NaOH');
  assert.equal(eq('oxideWater', 'P2O5'), 'P₂O₅ + 3H₂O → 2H₃PO₄');
  assert.equal(eq('metalNonmetal', 'Na', 'O2'), '4Na + O₂ → 2Na₂O');
  assert.equal(eq('metalNonmetal', 'Fe', 'Cl2'), '2Fe + 3Cl₂ → 2FeCl₃');
  assert.equal(eq('metalNonmetal', 'Fe', 'S'), 'Fe + S → FeS');
  assert.equal(eq('acidBase', 'NaOH', 'H2SO4'), '2NaOH + H₂SO₄ → Na₂SO₄ + 2H₂O');
  assert.equal(eq('acidBase', 'Ca(OH)2', 'H3PO4'), '3Ca(OH)₂ + 2H₃PO₄ → Ca₃(PO₄)₂ + 6H₂O');
  assert.equal(eq('acidSalt', 'Na2CO3', 'HCl'), 'Na₂CO₃ + 2HCl → 2NaCl + H₂O + CO₂');
  assert.equal(eq('baseSalt', 'NaOH', 'CuSO4'), '2NaOH + CuSO₄ → Cu(OH)₂ + Na₂SO₄');
  assert.equal(eq('baseSalt', 'Ba(OH)2', 'Na2SO4'), 'Ba(OH)₂ + Na₂SO₄ → 2NaOH + BaSO₄');
  assert.equal(eq('metalWater', 'K'), '2K + 2H₂O → 2KOH + H₂');
});

test('every reaction balances', () => {
  for (const r of chem.reactions) {
    const atoms = (list, offset) => list.reduce((acc, f, i) => {
      for (const [el, n] of Object.entries(atomCounts(f))) acc[el] = (acc[el] ?? 0) + n * r.coefficients[offset + i];
      return acc;
    }, {});
    assert.ok(sameCounts(atoms(r.reactants, 0), atoms(r.products, r.reactants.length)), r.id);
  }
  assert.deepEqual(balance(['Al', 'O2'], ['Al2O3']), [4, 3, 2]);
});

test('base + salt only when something precipitates', () => {
  for (const r of chem.reactionsFor('baseSalt', 'hard')) {
    const insoluble = r.products.some((f) => {
      const c = chem.get(f);
      return !isSoluble(c.ions[0].ion.id, c.ions[1].ion.id);
    });
    assert.ok(insoluble, r.id);
  }
  assert.equal(isSoluble('Ca^2+', 'OH^-'), false, 'slightly soluble counts as insoluble');
  assert.equal(isSoluble('Ba^2+', 'SO4^2-'), false);
  assert.equal(isSoluble('Na^+', 'NO3^-'), true);
});

// ---------- Products checker (§B3.4, §B9 table) ----------

test('products checker', () => {
  const check = (typed, type, ...reactants) => checkProducts(typed, reaction(type, ...reactants), chem);
  assert.equal(check('NaOH', 'oxideWater', 'Na2O').correct, true);
  assert.equal(check('2NaOH', 'oxideWater', 'Na2O').correct, true);
  assert.equal(check('H2O + NaCl', 'acidBase', 'NaOH', 'HCl').correct, true);
  const missing = check('NaCl', 'acidBase', 'NaOH', 'HCl');
  assert.equal(missing.correct, false);
  assert.deepEqual(missing.missing, ['H2O']);
  assert.equal(check('NaCl, H2O, CO2↑', 'acidSalt', 'Na2CO3', 'HCl').correct, true);
  const unstable = check('NaCl + H2CO3', 'acidSalt', 'Na2CO3', 'HCl');
  assert.equal(unstable.correct, true);
  assert.deepEqual(keys(unstable.warnings), ['check.unstable']);
  assert.equal(check('FeCl2', 'metalNonmetal', 'Fe', 'Cl2').correct, false);
  assert.equal(check('Cu(OH)2 + Na2SO4', 'baseSalt', 'NaOH', 'CuSO4').correct, true);
  assert.equal(check('KOH + H2', 'metalWater', 'K').correct, true);
  assert.equal(check('KOH + H2 + O2', 'metalWater', 'K').correct, false);
  assert.equal(check('kcl + h2o', 'acidBase', 'KOH', 'HCl').correct, true);
});

// ---------- Mode (§B1, §B2) ----------

test('rounds use only ticked categories and never repeat a compound', () => {
  const options = { 'cat.oxide': false, 'cat.acid': true, 'cat.base': false, 'cat.salt': false, 'rx.acidBase': true };
  const qs = compoundsMode.generateRound({ chem, difficulty: 'medium', length: 20, options, rng: createRng(3) });
  assert.equal(qs.length, 20);
  assert.ok(qs.every((q) => q.category === 'acid' || q.category === 'rx.acidBase'));
  assert.ok(qs.some((q) => q.category === 'acid') && qs.some((q) => q.category === 'rx.acidBase'));
  assert.equal(new Set(qs.map((q) => q.subject)).size, qs.length);
});

test('directions follow the switches', () => {
  const only = (dir) => compoundsMode.generateRound({
    chem, difficulty: 'easy', length: 10, rng: createRng(5),
    options: { 'dir.toFormula': dir === 'toFormula', 'dir.toName': dir === 'toName' },
  });
  assert.ok(only('toFormula').every((q) => q.type === 'toFormula'));
  assert.ok(only('toName').every((q) => q.type === 'toName'));
});

test('validation', () => {
  const none = { 'cat.oxide': false, 'cat.acid': false, 'cat.base': false, 'cat.salt': false };
  assert.equal(compoundsMode.validateOptions(none), 'setup.error.noCategory');
  assert.equal(compoundsMode.validateOptions({ 'dir.toFormula': false, 'dir.toName': false }), 'setup.error.noDirection');
  assert.equal(compoundsMode.validateOptions({ ...none, 'dir.toFormula': false, 'dir.toName': false, 'rx.metalWater': true }), null);
  assert.equal(compoundsMode.validateOptions({}), null);
});

test('a short metal + water pool still makes a round', () => {
  const options = { 'cat.oxide': false, 'cat.acid': false, 'cat.base': false, 'cat.salt': false, 'rx.metalWater': true };
  assert.equal(compoundsMode.maxQuestions({ chem, difficulty: 'easy', options }), 4);
  assert.equal(compoundsMode.generateRound({ chem, difficulty: 'easy', length: 10, options }).length, 4);
});

test('every answer is explained with an ion breakdown (§B6a)', () => {
  const fb = (q, correct = false) => compoundsMode.feedback(q, { correct, warnings: [], hints: [] }, ctx);
  const nacl = fb({ type: 'toName', subject: 'NaCl', category: 'salt' });
  const b = nacl.find((l) => l.kind === 'breakdown');
  assert.deepEqual(b.segments.map((s) => s.text), ['Na', 'Cl']);
  assert.deepEqual(b.legend.map((l) => `${l.symbol}=${l.label}`), ['Na⁺=sodium', 'Cl⁻=chloride']);
  assert.equal(b.sum, '(+1) + (−1) = 0');

  const fe = fb({ type: 'toFormula', subject: 'Fe2O3', category: 'oxide' }).find((l) => l.kind === 'breakdown');
  assert.equal(fe.sum, '2 × (+3) + 3 × (−2) = 0');
  assert.match(fe.notes.join(' '), /iron\(III\)/);

  const acid = fb({ type: 'toName', subject: 'H2SO4', category: 'acid' }).find((l) => l.kind === 'breakdown');
  assert.match(acid.notes.join(' '), /sulfate → sulfuric acid/);

  const so3 = fb({ type: 'toName', subject: 'SO3', category: 'oxide' }).find((l) => l.kind === 'breakdown');
  assert.deepEqual(so3.legend.map((l) => l.label), ['sulfur', 'trioxide']);

  const rx = reaction('acidSalt', 'BaCl2', 'H2SO4');
  const lines = fb({ type: 'products', subject: rx.id, category: 'rx.acidSalt' });
  assert.ok(lines.some((l) => l.kind === 'equation' && l.text === 'BaCl₂ + H₂SO₄ → BaSO₄ + 2HCl'));
  assert.ok(lines.some((l) => l.kind === 'info' && /BaSO₄ is insoluble/.test(l.text)));
  assert.ok(lines.filter((l) => l.kind === 'breakdown').length >= 2);

  // Every possible question at Hard produces an explanation line.
  const all = { 'rx.oxideWater': true, 'rx.metalNonmetal': true, 'rx.acidBase': true, 'rx.acidSalt': true, 'rx.baseSalt': true, 'rx.metalWater': true };
  const qs = compoundsMode.generateRound({ chem, difficulty: 'hard', length: 'all', options: all, rng: createRng(1) });
  for (const q of qs) {
    const out = fb(q);
    assert.ok(out.some((l) => l.kind === 'breakdown' || l.kind === 'info'), q.id);
    assert.ok(out.every((l) => l.kind === 'breakdown' || !/\{\w+\}/.test(l.text)), `unfilled template in ${q.id}`);
  }
});

test('round engine passes context to the checker', () => {
  const q = { id: 'x', mode: 'compounds', type: 'toName', subject: 'NaCl', category: 'salt' };
  const round = new Round({ mode: compoundsMode, questions: [q], ctx });
  assert.equal(round.submit({ text: 'Sodium Chloride' }).correct, true);
});
