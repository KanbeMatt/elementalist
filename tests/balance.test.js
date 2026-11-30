// Balancing (SPEC Part F, acceptance examples §F9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en, vi } from './helpers.js';
import { buildChem } from '../js/core/chem/chem.js';
import { checkCoefficients, atomTotals, termsText, startTip, sharedGroups, scanCoefficient, equationWith } from '../js/core/chem/balance.js';
import { compoundsMode } from '../js/core/modes/compounds.js';
import { createI18n } from '../js/core/i18n.js';
import { createRng } from '../js/core/random.js';
import { Round } from '../js/core/round.js';
import { config } from '../js/config.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const i18n = createI18n(en);
const numberBySymbol = new Map(elements.map((e) => [e.symbol, e.number]));
const elementName = (s) => i18n.elementName(numberBySymbol.get(s));
const ctx = { chem, i18n, elementName, elements };

const rx = (reactants, products) => {
  const r = chem.reactions.find((x) => x.reactants.join() === reactants.join() && x.products.join() === products.join());
  assert.ok(r, `${reactants} → ${products} should exist`);
  return r;
};
const alO2 = rx(['Al', 'O2'], ['Al2O3']);
const metals = new Set([...chem.cations.values()].map((c) => c.formula));

test('Al + O₂ → Al₂O₃ checking (§F4)', () => {
  assert.equal(checkCoefficients(alO2, ['4', '3', '2']).correct, true);
  assert.deepEqual(checkCoefficients(alO2, ['8', '6', '4']), { correct: false, coefs: [8, 6, 4], notLowest: 2 });
  assert.deepEqual(checkCoefficients(alO2, ['2', '3', '1']).unbalanced, [{ el: 'O', left: 6, right: 3 }]);
  assert.deepEqual(checkCoefficients(alO2, ['', '', '']).unbalanced.map((u) => u.el), ['Al', 'O']);
  assert.equal(checkCoefficients(alO2, ['0', '3', '2']).invalid, true);
});

test('empty boxes count as 1, and other equations from the spec', () => {
  assert.equal(checkCoefficients(rx(['P2O5', 'H2O'], ['H3PO4']), ['', '3', '2']).correct, true);
  assert.equal(checkCoefficients(rx(['Ca(OH)2', 'H3PO4'], ['Ca3(PO4)2', 'H2O']), ['3', '2', '1', '6']).correct, true);
  assert.equal(checkCoefficients(rx(['Na2CO3', 'HCl'], ['NaCl', 'H2O', 'CO2']), ['1', '2', '2', '1', '1']).correct, true);
});

test('explanation pieces: atom table, start tip, shared groups', () => {
  const rows = atomTotals(alO2, alO2.coefficients).map((r) => [r.el, termsText(r.leftTerms, r.left), termsText(r.rightTerms, r.right)]);
  assert.deepEqual(rows, [['Al', '4', '2 × 2 = 4'], ['O', '3 × 2 = 6', '2 × 3 = 6']]);
  assert.deepEqual(startTip(alO2, (el) => metals.has(el)), { el: 'Al', left: 1, right: 2, total: 4 });
  assert.deepEqual(sharedGroups(rx(['Ca(OH)2', 'H3PO4'], ['Ca3(PO4)2', 'H2O']), chem), ['PO4']);
  assert.equal(equationWith(alO2, [2, 3, 1]), '2Al + 3O₂ → Al₂O₃');
});

test('scan fills in the largest coefficient (§F6)', () => {
  assert.deepEqual(scanCoefficient(alO2), { index: 0, value: 4 });
  const q = { type: 'balance', category: 'balance', subject: alO2.id };
  const hint = compoundsMode.hint(q, ctx);
  assert.equal(hint.kind, 'coef');
  assert.equal(hint.index, 0);
  assert.equal(hint.value, 4);
});

test('generation: no all-1 equations, spread across reaction types (§F2)', () => {
  const options = { 'cat.oxide': false, 'cat.acid': false, 'cat.base': false, 'cat.salt': false, 'rx.balance': true };
  assert.equal(compoundsMode.validateOptions(options), null);
  const seen = new Map();
  for (let seed = 1; seed <= 10; seed++) {
    const qs = compoundsMode.generateRound({ chem, difficulty: 'medium', length: 20, options, rng: createRng(seed) });
    assert.equal(qs.length, 20);
    const types = new Set();
    for (const q of qs) {
      const r = chem.reactions.find((x) => x.id === q.subject);
      assert.equal(q.type, 'balance');
      assert.ok(r.coefficients.some((c) => c > 1), `${q.subject} has nothing to balance`);
      types.add(r.type);
      seen.set(r.type, (seen.get(r.type) ?? 0) + 1);
    }
    assert.ok(types.size >= 4, `only ${types.size} reaction types`);
  }
  // Base + salt has most equations but must not dominate.
  assert.ok(seen.get('baseSalt') < 200 * 0.35, `baseSalt: ${seen.get('baseSalt')} of 200`);
});

test('balance questions: 45 s timer, coefficient boxes, feedback always has the atom table', () => {
  const q = { type: 'balance', category: 'balance', subject: alO2.id };
  assert.equal(config[compoundsMode.timeSettingFor(q)], 45);
  assert.equal(config[compoundsMode.timeSettingFor({ type: 'toName' })], 30);
  assert.equal(compoundsMode.inputKind(q), 'coefficients');
  assert.deepEqual(compoundsMode.inputData(q, ctx), { formulas: ['Al', 'O2', 'Al2O3'], reactants: 2 });
  for (const typed of [['4', '3', '2'], ['8', '6', '4']]) {
    const result = compoundsMode.check(q, { coefficients: typed }, ctx);
    const block = compoundsMode.feedback(q, result, ctx).find((l) => l.kind === 'balance');
    assert.ok(block, 'atom table shown');
    assert.equal(block.rows.length, 2);
  }
  const wrong = compoundsMode.check(q, { coefficients: ['8', '6', '4'] }, ctx);
  assert.deepEqual(wrong.hints, [{ key: 'check.divide', params: { n: 2 } }]);
  assert.equal(wrong.typed, '8Al + 6O₂ → 4Al₂O₃');
  assert.equal(compoundsMode.answerText(q, ctx), '4Al + 3O₂ → 2Al₂O₃');
});

test('second chance on a balance question keeps the round going', () => {
  const q = { id: 'b1', mode: 'compounds', type: 'balance', category: 'balance', subject: alO2.id };
  const round = new Round({ mode: compoundsMode, questions: [q], ctx, points: config.POINTS, powerups: config.POWERUPS });
  round.inventory.add('retry');
  round.submit({ coefficients: ['2', '3', '1'] }, { timeLeftMs: 0, totalMs: 45000 });
  assert.equal(round.awaitingRetry, true);
  assert.equal(round.retry({ coefficients: ['4', '3', '2'] }, { timeLeftMs: 0, totalMs: 45000 }).correct, true);
});

test('Vietnamese has the balancing text', () => {
  for (const k of Object.keys(en.messages).filter((k) => k.includes('balance') || k.startsWith('check.'))) {
    assert.ok(k in vi.messages, k);
  }
});
