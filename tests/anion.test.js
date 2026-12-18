// Anions: acid radicals, OH⁻ and O²⁻ (SPEC Part K).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en, vi } from './helpers.js';
import { buildChem } from '../js/core/chem/chem.js';
import { compoundsMode, parentAcid } from '../js/core/modes/compounds.js';
import { checkIon, previewIon, valenceOf } from '../js/core/chem/ion.js';
import { createI18n } from '../js/core/i18n.js';
import { createRng } from '../js/core/random.js';
import { Round } from '../js/core/round.js';
import { config } from '../js/config.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const numberBySymbol = new Map(elements.map((e) => [e.symbol, e.number]));
const ctxFor = (locale, fallback) => {
  const i18n = createI18n(locale, fallback);
  return { chem, i18n, elements, elementName: (s) => i18n.elementName(numberBySymbol.get(s)) };
};
const ctx = ctxFor(en);
const viCtx = ctxFor(vi, en);
const ion = (id) => chem.anions.get(id);
const q = (id, dir) => ({ id: 'x', mode: 'compounds', category: 'anion', type: 'anion', dir, subject: id });
const ask = (id, dir, response, c = ctx) => compoundsMode.check(q(id, dir), response, c);
const keys = (r) => r.warnings.map((w) => w.key);
const ONLY_ANIONS = { 'cat.oxide': false, 'cat.acid': false, 'cat.base': false, 'cat.salt': false, 'cat.anion': true };

test('typing an ion with its charge (§K5)', () => {
  const all = [...chem.anions.values()];
  const so4 = ion('SO4^2-');
  for (const t of ['SO4 2-', 'SO4^2-', 'SO4(2-)', 'SO₄²⁻', 'SO42-']) assert.deepEqual([checkIon(t, so4, all).correct, keys(checkIon(t, so4, all))], [true, []], t);
  assert.deepEqual(keys(checkIon('SO4 -2', so4, all)), ['check.chargeOrder']);
  assert.deepEqual(keys(checkIon('SO4', so4, all)), ['check.addCharge']);
  assert.deepEqual(keys(checkIon('so4 2-', so4, all)), ['check.capitals']);
  const wrongCharge = checkIon('SO4 -', so4, all);
  assert.equal(wrongCharge.correct, false);
  assert.equal(wrongCharge.hint.key, 'check.ionCharge');
  const sulfite = checkIon('SO3 2-', so4, all);
  assert.equal(sulfite.correct, false);
  assert.equal(sulfite.hint.key, 'check.otherIon');
  assert.equal(checkIon('Cl', ion('Cl^-'), all).correct, true);
  assert.equal(previewIon('SO42-', ['SO4']), 'SO₄²⁻');
});

test('names in both languages (§K4)', () => {
  assert.equal(ask('SO4^2-', 'toName', { text: 'sulfate' }).correct, true);
  assert.equal(ask('OH^-', 'toName', { text: 'hydroxide' }).correct, true);
  assert.equal(ask('O^2-', 'toName', { text: 'oxide' }).correct, true);
  const old = ask('SO4^2-', 'toName', { text: 'sunfat' }, viCtx);
  assert.equal(old.correct, true);
  assert.deepEqual(keys(old), ['check.oldName']);
  assert.equal(ask('SO4^2-', 'toName', { text: 'sulfite' }).correct, false);
  assert.equal(ask('NO3^-', 'toName', { text: 'nitrat' }, viCtx).correct, true);
});

test('valence I/II/III for every anion, Second chance allowed (§K4, §K7)', () => {
  const expected = { 'Cl^-': 'I', 'O^2-': 'II', 'OH^-': 'I', 'SO4^2-': 'II', 'PO4^3-': 'III', 'HPO4^2-': 'II', 'H2PO4^-': 'I' };
  for (const [id, v] of Object.entries(expected)) assert.equal(valenceOf(ion(id)), v, id);
  for (const a of chem.anions.values()) assert.ok(['I', 'II', 'III'].includes(valenceOf(a)), a.id);
  assert.equal(ask('PO4^3-', 'valence', { choice: 'III' }).correct, true);
  assert.equal(compoundsMode.inputKind(q('PO4^3-', 'valence')), 'choice');
  assert.equal(compoundsMode.retryAllowed(q('PO4^3-', 'valence')), true);
});

test('which acid, including acid-salt radicals (§K4)', () => {
  const acid = (id) => parentAcid(chem, ion(id))?.acid.formula ?? null;
  assert.equal(acid('Cl^-'), 'HCl');
  assert.equal(acid('SO4^2-'), 'H2SO4');
  assert.equal(acid('HSO4^-'), 'H2SO4');
  assert.equal(acid('H2PO4^-'), 'H3PO4');
  assert.equal(acid('OH^-'), null);
  assert.equal(acid('O^2-'), null);
  assert.equal(ask('Cl^-', 'whichAcid', { text: 'HCl' }).correct, true);
  // OH⁻ and O²⁻ are never asked "which acid?"
  const qs = compoundsMode.generateRound({ chem, difficulty: 'hard', length: 'all', options: { ...ONLY_ANIONS, 'dir.whichAcid': true, 'dir.toName': false, 'dir.toFormula': false, 'dir.valence': false }, rng: createRng(1) });
  assert.ok(qs.length > 0 && qs.every((x) => x.dir === 'whichAcid'));
  assert.ok(!qs.some((x) => x.subject === 'OH^-' || x.subject === 'O^2-'));
});

test('pools: Easy has 5 acid radicals + OH⁻ and O²⁻; acid-salt radicals on Hard only (§K3, §K8)', () => {
  const ids = (difficulty) => new Set(compoundsMode.generateRound({ chem, difficulty, length: 'all', options: ONLY_ANIONS, rng: createRng(1) }).map((x) => x.subject));
  assert.deepEqual([...ids('easy')].sort(), ['CO3^2-', 'Cl^-', 'NO3^-', 'O^2-', 'OH^-', 'S^2-', 'SO4^2-'].sort());
  assert.ok(!ids('medium').has('HCO3^-'));
  assert.ok(ids('hard').has('HCO3^-'));
});

test('explanation: identity, origin, rule and an example (§K6)', () => {
  const text = (lines) => lines.map((l) => l.text).join(' | ');
  const so4 = text(compoundsMode.feedback(q('SO4^2-', 'toName'), ask('SO4^2-', 'toName', { text: 'sulfate' }), viCtx));
  assert.match(so4, /SO₄²⁻ là sulfate \(sunfat\) · điện tích 2− · hóa trị II/);
  assert.match(so4, /H₂SO₄: bỏ 2 H⁺/);
  assert.match(so4, /Na₂SO₄/);
  assert.match(text(compoundsMode.feedback(q('HSO4^-', 'valence'), ask('HSO4^-', 'valence', { choice: 'I' }), ctx)), /acid salts/);
  assert.match(text(compoundsMode.feedback(q('OH^-', 'toName'), ask('OH^-', 'toName', { text: 'x' }), ctx)), /hydroxide group, found in bases.*NaOH/);
});

test('mixes with Salts in one round; keys separate per question type', () => {
  const qs = compoundsMode.generateRound({ chem, difficulty: 'easy', length: 20,
    options: { 'cat.oxide': false, 'cat.acid': false, 'cat.base': false, 'cat.salt': true, 'cat.anion': true }, rng: createRng(4) });
  assert.ok(qs.some((x) => x.type === 'anion') && qs.some((x) => x.category === 'salt'));
  assert.notEqual(compoundsMode.itemKey(q('Cl^-', 'toName')), compoundsMode.itemKey(q('Cl^-', 'valence')));
  assert.equal(compoundsMode.validateOptions({ ...ONLY_ANIONS, 'dir.toName': false, 'dir.toFormula': false, 'dir.valence': false }), 'setup.error.noDirection');
});

test('a round of anion questions works end to end', () => {
  const round = new Round({ mode: compoundsMode, questions: [{ ...q('NO3^-', 'toFormula'), id: 'a' }], ctx, points: config.POINTS, powerups: config.POWERUPS });
  assert.equal(compoundsMode.prompt(round.current(), ctx.i18n, ctx), 'Write the anion nitrate, with its charge.');
  assert.equal(round.submit({ text: 'NO3-' }, { timeLeftMs: 0, totalMs: 30000 }).correct, true);
});
