import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elements, en, bySymbol } from './helpers.js';
import { locateMode, massAskable } from '../js/core/modes/locate.js';
import { elementPool, DIFFICULTIES } from '../js/core/pools.js';
import { createI18n } from '../js/core/i18n.js';
import { createRng } from '../js/core/random.js';
import { config } from '../js/config.js';

const i18n = createI18n(en);
const mix = config.LOCATE_VARIANT_MIX;
const ALL_ON = { byMass: true, byNumber: true };
const many = (difficulty, rounds = 40, options = ALL_ON) => {
  const rng = createRng(42);
  return Array.from({ length: rounds }, () =>
    locateMode.generateRound({ elements, difficulty, length: 'all', variantMix: mix, options, rng })).flat();
};
const variantsOf = (qs) => [...new Set(qs.map((q) => q.variant))].sort();

test('prompts', () => {
  const ne = bySymbol('Ne');
  assert.equal(locateMode.prompt({ variant: 'byName', answer: ne.number }, i18n), 'Where is Neon?');
  assert.equal(locateMode.prompt({ variant: 'byNumber', answer: 8 }, i18n), 'Where is the element with atomic number 8?');
  assert.equal(locateMode.prompt({ variant: 'byMass', answer: 17, mass: 35.5 }, i18n), 'Where is the element with atomic mass ≈ 35.5?');
});

test('number and mass questions point at the right element', () => {
  const o = bySymbol('O');
  assert.equal(locateMode.check({ answer: 8 }, { clicked: o.number }).correct, true);
  const massQs = many('impossible').filter((q) => q.variant === 'byMass');
  const o16 = massQs.find((q) => q.mass === 16);
  const cl = massQs.find((q) => q.mass === 35.5);
  assert.equal(o16.answer, 8);
  assert.equal(cl.answer, 17);
});

test('Easy never asks ≈ 40 (Ar and Ca), Medium never asks ≈ 59 (Co and Ni)', () => {
  assert.ok(!many('easy').some((q) => q.variant === 'byMass' && q.mass === 40));
  assert.ok(!many('medium').some((q) => q.variant === 'byMass' && q.mass === 59));
  const easyOk = massAskable(elementPool('easy', elements));
  assert.ok(!easyOk.has(18) && !easyOk.has(20) && easyOk.has(8));
});

test('never asks mass for elements without a standard weight', () => {
  for (const d of DIFFICULTIES) {
    for (const q of many(d, 10).filter((q) => q.variant === 'byMass')) {
      const el = elements[q.answer - 1];
      assert.notEqual(el.massSchool, null, el.symbol);
      assert.ok(el.number <= 92 && el.symbol !== 'Tc' && el.symbol !== 'Pm');
    }
  }
});

test('a round of 20 in Easy has 20 different elements, all from the pool', () => {
  const qs = locateMode.generateRound({ elements, difficulty: 'easy', length: 20, variantMix: mix, rng: createRng(1) });
  assert.equal(qs.length, 20);
  assert.equal(new Set(qs.map((q) => q.answer)).size, 20);
  assert.ok(qs.every((q) => q.answer <= 20));
  assert.equal(new Set(qs.map((q) => q.id)).size, 20);
});

test('question types follow the setup toggles (§2.1)', () => {
  // Default: name + mass, atomic number off.
  assert.deepEqual(variantsOf(many('medium', 20, {})), ['byMass', 'byName']);
  assert.deepEqual(variantsOf(many('medium', 20, ALL_ON)), ['byMass', 'byName', 'byNumber']);
  assert.deepEqual(variantsOf(many('medium', 20, { byMass: false })), ['byName']);
  assert.deepEqual(variantsOf(many('medium', 20, { byMass: false, byNumber: true })), ['byName', 'byNumber']);
  // "By name" can't be switched off.
  assert.ok(variantsOf(many('easy', 5, { byName: false })).includes('byName'));
});

test('missed items are picked more often', () => {
  const rng = createRng(7);
  let hits = 0;
  const runs = 400;
  for (let i = 0; i < runs; i++) {
    const qs = locateMode.generateRound({
      elements, difficulty: 'hard', length: 10, variantMix: mix, rng,
      weightOf: (k) => (k === 'locate:26' ? 3 : 1),
    });
    if (qs.some((q) => q.answer === 26)) hits++;
  }
  // Unweighted chance is 10/92 ≈ 11%; weighted it should be clearly higher.
  assert.ok(hits / runs > 0.2, `Fe picked in ${hits}/${runs} rounds`);
});

test('check handles clicks and timeouts', () => {
  const q = { answer: 10 };
  assert.deepEqual(locateMode.check(q, { clicked: 10 }), { correct: true, timeout: false, clicked: 10 });
  assert.deepEqual(locateMode.check(q, { clicked: 9 }), { correct: false, timeout: false, clicked: 9 });
  assert.deepEqual(locateMode.check(q, { timeout: true }), { correct: false, timeout: true, clicked: null });
});

test('feedback text (§5)', () => {
  const ctx = { i18n, elements };
  const wrong = locateMode.feedback({ variant: 'byName', answer: 10 }, { correct: false, timeout: false, clicked: 9 }, ctx);
  assert.deepEqual(wrong.map((l) => l.text), [
    'Not quite.',
    'Neon (Ne) is in group VIIIA (18), period 2 · Noble gases.',
    'You clicked Fluorine (F), group VIIA (17), period 2.',
  ]);
  const num = locateMode.feedback({ variant: 'byNumber', answer: 8 }, { correct: true, timeout: false, clicked: 8 }, ctx);
  assert.deepEqual(num.map((l) => l.text), [
    'Correct!',
    'Atomic number 8 is Oxygen (O).',
    'Oxygen (O) is in group VIA (16), period 2 · Chalcogens.',
  ]);
  const ce = locateMode.feedback({ variant: 'byName', answer: 58 }, { correct: false, timeout: true, clicked: null }, ctx);
  assert.deepEqual(ce.map((l) => l.text), ["Time's up!", 'Cerium (Ce) is in the Lanthanides row, period 6.']);
});
