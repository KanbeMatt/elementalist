// Identify mode (SPEC Part H, acceptance examples §H9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elements, en, vi } from './helpers.js';
import { identifyMode } from '../js/core/modes/identify.js';
import { MODES } from '../js/core/modes/index.js';
import { createI18n } from '../js/core/i18n.js';
import { createRng } from '../js/core/random.js';
import { Round } from '../js/core/round.js';
import { config } from '../js/config.js';

const enCtx = { elements, i18n: createI18n(en) };
const viCtx = { elements, i18n: createI18n(vi, en) };
const num = (symbol) => elements.find((e) => e.symbol === symbol).number;
const q = (symbol, variant) => ({ id: 'x', mode: 'identify', variant, answer: num(symbol) });
const check = (symbol, variant, text, ctx = enCtx) => identifyMode.check(q(symbol, variant), { text }, ctx);
const keys = (r) => r.warnings.map((w) => w.key);
const text = (lines) => lines.map((l) => l.text).join(' ');

test('symbol answers (§H4)', () => {
  assert.equal(check('Na', 'symbol', 'Na').correct, true);
  assert.equal(check('Na', 'symbol', ' Na ').correct, true);
  const lower = check('Na', 'symbol', 'na');
  assert.equal(lower.correct, true);
  assert.deepEqual(keys(lower), ['identify.check.capitals']);
  const other = check('Na', 'symbol', 'N');
  assert.equal(other.correct, false);
  assert.equal(other.clicked, num('N'), 'N is marked on the board');
  assert.equal(check('Na', 'symbol', 'Nx').correct, false);
  assert.equal(check('Na', 'symbol', 'Sodium').hints[0].key, 'identify.check.isName');
});

test('name answers in English (§H4)', () => {
  assert.deepEqual(check('Na', 'name', 'sodium'), { correct: true, timeout: false, warnings: [], hints: [], typed: 'sodium', clicked: null });
  assert.equal(check('Na', 'name', 'SODIUM').correct, true);
  assert.equal(check('Al', 'name', 'aluminum').correct, true);
  assert.equal(check('S', 'name', 'sulphur').correct, true);
  const typo = check('Cl', 'name', 'chlorne');
  assert.equal(typo.correct, true);
  assert.deepEqual(keys(typo), ['check.spelling']);
  const se = check('Se', 'name', 'sulfur');
  assert.equal(se.correct, false, 'another element is never corrected');
  assert.equal(se.clicked, num('S'));
  const sym = check('Na', 'name', 'Na');
  assert.equal(sym.correct, false);
  assert.equal(sym.hints[0].key, 'identify.check.isSymbol');
});

test('name answers in Vietnamese (§H4)', () => {
  assert.equal(check('Fe', 'name', 'Sắt', viCtx).correct, true);
  assert.equal(check('Fe', 'name', 'iron', viCtx).correct, true);
  const accents = check('Fe', 'name', 'sat', viCtx);
  assert.equal(accents.correct, true);
  assert.deepEqual(keys(accents), ['check.accents']);
  assert.equal(check('Na', 'name', 'natri', viCtx).correct, true);
  assert.equal(check('Hg', 'name', 'thuy ngan', viCtx).correct, true);
  assert.equal(check('He', 'name', 'heli', viCtx).correct, true);
});

test('scan: first letter + family (§H6)', () => {
  assert.deepEqual(identifyMode.hint(q('Cl', 'name'), enCtx).lines, ['Starts with C · Halogens']);
  assert.deepEqual(identifyMode.hint(q('Fe', 'symbol'), enCtx).lines, ['Starts with F · Transition metals']);
  assert.match(identifyMode.hint(q('Fe', 'name'), viCtx).lines[0], /^Bắt đầu bằng S/);
});

test('explanation: identity, position, symbol origin, the other element (§H5)', () => {
  const fe = q('Fe', 'name');
  const lines = identifyMode.feedback(fe, identifyMode.check(fe, { text: 'copper' }, enCtx), enCtx);
  const t = text(lines);
  assert.match(t, /Fe is Iron, atomic number 26/);
  assert.match(t, /group VIIIB \(8\), period 4/);
  assert.match(t, /ferrum \(Latin\)/);
  assert.match(t, /You typed copper: that's Copper \(Cu\)/);
  assert.match(text(identifyMode.feedback(q('W', 'symbol'), { correct: true, warnings: [], hints: [] }, enCtx)), /wolfram \(German\)/);
  assert.match(text(identifyMode.feedback(q('Na', 'name'), { correct: true, warnings: [], hints: [] }, viCtx)), /Cũng chấp nhận: Natri/);
});

test('generation: pools, no repeats, both question types, 20 s', () => {
  const qs = identifyMode.generateRound({ elements, difficulty: 'easy', length: 20, options: {}, rng: createRng(3) });
  assert.equal(qs.length, 20);
  assert.ok(qs.every((x) => x.answer >= 1 && x.answer <= 20));
  assert.equal(new Set(qs.map((x) => x.answer)).size, 20);
  assert.deepEqual(new Set(qs.map((x) => x.variant)), new Set(['symbol', 'name']));
  const symbolsOnly = identifyMode.generateRound({ elements, difficulty: 'easy', length: 10, options: { name: false }, rng: createRng(3) });
  assert.ok(symbolsOnly.every((x) => x.variant === 'symbol'));
  assert.equal(identifyMode.validateOptions({ symbol: false, name: false }), 'setup.error.noQuestionType');
  assert.equal(config[identifyMode.timeSetting], 20);
  assert.ok(MODES.includes(identifyMode));
});

test('works in a round with second chance', () => {
  const round = new Round({ mode: identifyMode, questions: [q('Na', 'symbol')], ctx: enCtx, points: config.POINTS, powerups: config.POWERUPS });
  round.inventory.add('retry');
  round.submit({ text: 'K' }, { timeLeftMs: 0, totalMs: 20000 });
  assert.equal(round.awaitingRetry, true);
  assert.equal(round.retry({ text: 'Na' }, { timeLeftMs: 0, totalMs: 20000 }).correct, true);
});
