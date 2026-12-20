// Mole calculations (SPEC Part N).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en, vi } from './helpers.js';
import { buildChem } from '../js/core/chem/chem.js';
import { compoundsMode } from '../js/core/modes/compounds.js';
import { massTable, molarMass, parseAmount, quantities, MOLE_KINDS } from '../js/core/chem/moles.js';
import { createI18n } from '../js/core/i18n.js';
import { createRng } from '../js/core/random.js';
import { config } from '../js/config.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const ctxFor = (locale, fallback) => ({ chem, elements, i18n: createI18n(locale, fallback), elementName: (s) => s });
const ctx = ctxFor(en);
const viCtx = ctxFor(vi, en);
const masses = massTable(elements);
const q = (kind, subject, n) => ({ type: 'moles', kind, subject, n });
const check = (question, text) => compoundsMode.check(question, { text }, ctx);
const hint = (question, text) => {
  const r = check(question, text);
  assert.equal(r.correct, false, text);
  return r.hints[0]?.key;
};
const OFF = { 'cat.oxide': false, 'cat.acid': false, 'cat.base': false, 'cat.salt': false };
const round = (options, difficulty, length, seed = 1) =>
  compoundsMode.generateRound({ chem, elements, difficulty, length, options: { ...OFF, ...options }, rng: createRng(seed) });

test('molar masses use the school atomic masses', () => {
  assert.equal(molarMass('NaCl', masses), 58.5);
  assert.equal(molarMass('Al2(SO4)3', masses), 342);
  assert.equal(molarMass('CuSO4', masses), 160);
});

test('typed amounts: dot or comma, optional unit', () => {
  for (const t of ['0.2', '0,2', '.2', '0.2 mol', '0,2mol', 'n = 0.2 mol']) assert.equal(parseAmount(t).value, 0.2, t);
  assert.equal(parseAmount('4,958 lít').unit, 'V');
  assert.equal(parseAmount('11.7 gam').unit, 'm');
  assert.equal(parseAmount('abc'), null);
});

test('acceptance examples (§N9)', () => {
  const nacl = q('massToMoles', 'NaCl', 0.2);
  assert.equal(compoundsMode.prompt(nacl, ctx.i18n, ctx), 'How many moles are in 11.7 g of NaCl?');
  assert.equal(compoundsMode.prompt(nacl, viCtx.i18n, viCtx), 'Tính số mol của 11,7 g NaCl.');
  assert.equal(compoundsMode.promptNote(nacl, viCtx), 'Cho: Na = 23, Cl = 35,5');
  for (const t of ['0.2', '0,2', '0.2 mol']) assert.deepEqual([check(nacl, t).correct, check(nacl, t).warnings], [true, []], t);
  assert.equal(hint(nacl, '0.2 g'), 'check.mole.unit');
  assert.equal(check(q('molesToMass', 'Al2(SO4)3', 0.1), '34.2').correct, true);
  assert.equal(check(q('volumeToMoles', 'CO2', 0.2), '0.2').correct, true);
  const co2 = q('molesToVolume', 'CO2', 0.2);
  assert.equal(compoundsMode.promptNote(co2, ctx), null, 'no atomic masses for a volume question');
  const rounded = check(co2, '4.96');
  assert.equal(rounded.correct, true);
  assert.deepEqual(rounded.warnings, [{ key: 'check.mole.rounded', params: { value: '4.958 L' } }]);
  assert.equal(check(co2, '5.1').correct, false, 'more than 1 % off');
});

test('common mistakes get their own hint (§N5)', () => {
  assert.equal(hint(q('molesToVolume', 'CO2', 0.2), '4.48'), 'check.mole.oldVolume');
  assert.equal(hint(q('molesToMass', 'O2', 0.5), '8'), 'check.mole.atoms');
  assert.equal(hint(q('molesToMass', 'H2O', 1), '17'), 'check.mole.subscripts');
  assert.equal(hint(q('molesToMass', 'Ca(OH)2', 0.5), '28.5'), 'check.mole.subscripts', 'the 2 after the brackets');
  assert.equal(hint(q('molesToMass', 'NaCl', 0.2), '292.5'), 'check.mole.operation');
  assert.equal(hint(q('massToMoles', 'NaCl', 0.2), '684.45'), 'check.mole.operation');
  assert.equal(hint(q('massToMoles', 'NaCl', 0.2), 'abc'), 'check.mole.number');
  assert.equal(hint(q('massToMoles', 'NaCl', 0.2), '7'), undefined, 'no guess for a random number');
});

test('hints shown before a retry never contain the answer or M', () => {
  for (const kind of Object.keys(MOLE_KINDS)) {
    for (const subject of ['CO2', 'O2', 'NH3']) {
      for (const n of [0.15, 0.35, 1]) {
        const question = q(kind, subject, n);
        const answer = compoundsMode.answerText(question, ctx).split(' ')[0];
        const M = String(molarMass(subject, masses));
        for (const text of ['x', '1 kg', '4.48', '0.01', '3.36', '5000', String(n * 16), String(n * 22.4)]) {
          const r = check(question, text);
          if (r.correct) continue;
          for (const x of r.hints) {
            const shown = ctx.i18n.t(x.key, x.params).match(/\d+(\.\d+)?/g) ?? [];
            assert.ok(!shown.includes(answer) && !shown.includes(M), `${kind} ${subject}: ${x.key}`);
          }
        }
      }
    }
  }
});

test('worked solution (§N6)', () => {
  const solution = (question, c = ctx) => compoundsMode.feedback(question, { correct: true }, c).find((l) => l.kind === 'moles');
  const al = solution(q('molesToMass', 'Al2(SO4)3', 0.1));
  assert.deepEqual(al.parts.map((p) => [p.text, p.mass]), [['Al₂', '2 × 27'], ['(SO₄)₃', '3 × (32 + 4 × 16)']]);
  assert.equal(al.molarMass, '342 g/mol');
  assert.deepEqual(al.steps, [{ formula: 'm = n × M', numbers: '0.1 × 342', result: '34.2 g' }]);
  const nacl = solution(q('massToMoles', 'NaCl', 0.2), viCtx);
  assert.deepEqual(nacl.parts.map((p) => p.mass), ['23', '35,5']);
  assert.deepEqual(nacl.steps, [{ formula: 'n = m / M', numbers: '11,7 / 58,5', result: '0,2 mol' }]);
  const co2 = solution(q('volumeToMoles', 'CO2', 0.2));
  assert.equal(co2.parts, null);
  assert.equal(co2.notes.length, 1);
  const two = solution(q('massToVolume', 'CO2', 0.2));
  assert.deepEqual(two.steps.map((s) => s.result), ['0.2 mol', '4.958 L']);
});

test('every part sum adds up to the molar mass', () => {
  const questions = round({ 'mol.molesToMass': true }, 'hard', 300);
  for (const question of questions) {
    const s = compoundsMode.feedback(question, { correct: true }, ctx).find((l) => l.kind === 'moles');
    const sum = s.parts.map((p) => Function(`return ${p.mass.replace(/×/g, '*')}`)()).reduce((a, b) => a + b, 0);
    assert.equal(`${Number(sum.toFixed(6))} g/mol`, s.molarMass, question.subject);
  }
});

test('questions: gases only for volumes, two-step on Hard only, no duplicates (§N3)', () => {
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const gases = chem.gasesFor(difficulty);
    const volume = round({ 'mol.volumeToMoles': true, 'mol.molesToVolume': true }, difficulty, 26);
    assert.equal(volume.length, 26);
    assert.ok(volume.every((x) => gases.includes(x.subject) && x.n > 0));
    assert.equal(new Set(volume.map((x) => `${x.subject}:${x.n}`)).size, 26);
    const mass = round({ 'mol.massToMoles': true, 'mol.molesToMass': true }, difficulty, 26);
    assert.equal(new Set(mass.map((x) => x.subject)).size, 26, 'each compound once');
    assert.ok(mass.every((x) => x.n > 0));
  }
  assert.equal(round({ 'mol.massVolume': true }, 'medium', 10).length, 0);
  const two = round({ 'mol.massVolume': true }, 'hard', 20);
  assert.deepEqual([...new Set(two.map((x) => x.kind))].sort(), ['massToVolume', 'volumeToMass']);
});

test('salts do not dominate the mass questions', () => {
  let salts = 0;
  for (let seed = 1; seed <= 20; seed++) salts += round({ 'mol.massToMoles': true }, 'hard', 10, seed).filter((x) => chem.get(x.subject).category === 'salt').length;
  assert.ok(salts < 80, `${salts} of 200 are salts`);
});

test('N₂, NH₃ and CH₄ stay out of every other category', () => {
  for (const f of ['N2', 'NH3', 'CH4']) assert.equal(chem.get(f), undefined, f);
});

test('setup: off by default, tagged NEW, valid on their own, 60 s', () => {
  const opts = compoundsMode.options.filter((o) => o.group === 'moles');
  assert.equal(opts.length, 5);
  assert.ok(opts.every((o) => o.isNew && !o.default));
  assert.equal(compoundsMode.validateOptions({ ...OFF, 'mol.massToMoles': true }), null);
  assert.equal(config[compoundsMode.timeSettingFor(q('massToMoles', 'NaCl', 1))], 60);
  assert.deepEqual(compoundsMode.inputData(q('molesToVolume', 'CO2', 1), ctx), { unit: 'L' });
});

test('given and answer agree for every kind', () => {
  const v = quantities(0.2, 44);
  assert.deepEqual(v, { n: 0.2, m: 8.8, V: 4.958 });
  for (const [kind, { asked }] of Object.entries(MOLE_KINDS)) assert.equal(check(q(kind, 'CO2', 0.2), String(v[asked])).correct, true, kind);
});
