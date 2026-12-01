// Metal + acid and metal + salt (SPEC Part J, acceptance examples §J8 and decisions §J9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en, vi } from './helpers.js';
import { buildChem, equationText } from '../js/core/chem/chem.js';
import { compoundsMode } from '../js/core/modes/compounds.js';
import { createI18n } from '../js/core/i18n.js';
import { createRng } from '../js/core/random.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const numberBySymbol = new Map(elements.map((e) => [e.symbol, e.number]));
const ctxFor = (locale, fallback) => {
  const i18n = createI18n(locale, fallback);
  return { chem, i18n, elements, elementName: (s) => i18n.elementName(numberBySymbol.get(s)) };
};
const ctx = ctxFor(en);
const viCtx = ctxFor(vi, en);

const rx = (id) => chem.reactions.find((r) => r.id === id);
const eq = (id) => equationText(rx(id));
const generated = (reactants) => chem.reactions.some((r) => r.reactants.join('+') === reactants);
const q = (id) => ({ id: 'x', mode: 'compounds', type: 'products', category: `rx.${(rx(id) ?? chem.nonReactions.find((n) => n.id === id)).type}`, subject: id });
const check = (id, text, c = ctx) => compoundsMode.check(q(id), { text }, c);
const text = (lines) => lines.map((l) => l.text ?? l.items?.map((i) => i.symbol).join(' ') ?? '').join(' | ');

test('metal + dilute acid (§J3)', () => {
  assert.equal(eq('metalAcid:Zn+HCl'), 'Zn + 2HCl → ZnCl₂ + H₂');
  assert.equal(eq('metalAcid:Al+HCl'), '2Al + 6HCl → 2AlCl₃ + 3H₂');
  assert.equal(eq('metalAcid:Fe+H2SO4'), 'Fe + H₂SO₄ → FeSO₄ + H₂');
  assert.equal(generated('Cu+HCl'), false);
  assert.equal(generated('Pb+HCl'), false);
  assert.ok(chem.nonReactions.some((n) => n.id === 'metalAcid:Cu+HCl:none'));
});

test('very reactive metals are included and react with the water first (§J9)', () => {
  assert.equal(rx('metalAcid:Na+HCl').group, 'veryReactive');
  assert.equal(eq('metalSalt:Na+CuSO4'), '2Na + 2H₂O + CuSO₄ → Cu(OH)₂ + Na₂SO₄ + H₂');
  assert.equal(compoundsMode.prompt(q('metalSalt:Na+CuSO4'), ctx.i18n, ctx), 'Na + CuSO₄ (aq) → ?');
  assert.match(text(compoundsMode.feedback(q('metalSalt:Na+CuSO4'), check('metalSalt:Na+CuSO4', 'Cu(OH)2 + Na2SO4 + H2'), ctx)), /reacts with the water first/);
  assert.equal(check('metalSalt:Na+CuSO4', 'Cu(OH)2 + Na2SO4 + H2').correct, true);
});

test('displacement (§J3)', () => {
  assert.equal(eq('metalSalt:Fe+CuSO4'), 'Fe + CuSO₄ → FeSO₄ + Cu');
  assert.equal(eq('metalSalt:Cu+AgNO3'), 'Cu + 2AgNO₃ → Cu(NO₃)₂ + 2Ag');
  assert.equal(generated('Cu+FeSO4'), false);
  // Fe³⁺ salts only appear when a very reactive metal reacts with the water first (Na + FeCl₃ → Fe(OH)₃ …).
  assert.ok(!chem.reactions.some((r) => r.reactants.includes('FeCl3') && r.type === 'metalSalt' && r.group === 'normal'), 'no Fe³⁺ displacement');
  assert.ok(chem.nonReactions.some((n) => n.id === 'metalSalt:Cu+FeSO4:none'));
});

test('oxidising acids: Hard only, labelled, highest charge (§J9)', () => {
  const cu = rx('metalAcid:Cu+HNO3:dilute');
  assert.equal(cu.level, 'hard');
  assert.equal(equationText(cu), '3Cu + 8HNO₃ → 3Cu(NO₃)₂ + 2NO + 4H₂O');
  assert.equal(eq('metalAcid:Fe+H2SO4:concHot'), '2Fe + 6H₂SO₄ → Fe₂(SO₄)₃ + 3SO₂ + 6H₂O');
  assert.equal(compoundsMode.prompt(q('metalAcid:Cu+HNO3:conc'), viCtx.i18n, viCtx), 'Cu + HNO₃ (đặc) → ?');
  assert.ok(!chem.reactionsFor('metalAcid', 'medium').some((r) => r.oxidising));
  assert.ok(chem.reactionsFor('metalAcid', 'hard').some((r) => r.oxidising));
});

test('typing hints for the usual mistakes (§J4)', () => {
  const keys = (r) => r.hints.map((h) => h.key);
  assert.ok(keys(check('metalAcid:Zn+HCl', 'ZnCl2 + H')).includes('check.h2'));
  const fe = check('metalAcid:Fe+HCl', 'FeCl3 + H2');
  assert.equal(fe.correct, false);
  assert.ok(keys(fe).includes('check.ironII'));
  assert.ok(keys(check('metalSalt:Fe+CuSO4', 'CuSO4 + Fe')).includes('check.swapped'));
  assert.ok(keys(check('metalAcid:Zn+HCl', 'ZnCl2')).includes('check.missing'));
  assert.equal(check('metalAcid:Zn+HCl', 'H2 + ZnCl2').correct, true);
});

test('"no reaction" questions: Hard only, accepted in both languages (§J9)', () => {
  const only = (rxType) => ({ 'cat.oxide': false, 'cat.acid': false, 'cat.base': false, 'cat.salt': false, [`rx.${rxType}`]: true });
  const round = (difficulty) => compoundsMode.generateRound({ chem, difficulty, length: 'all', options: only('metalSalt'), rng: createRng(2) });
  assert.ok(!round('medium').some((x) => x.subject.endsWith(':none')));
  const hard = round('hard');
  const none = hard.find((x) => x.subject.endsWith(':none'));
  assert.ok(none, 'Hard has no-reaction questions');
  assert.equal(compoundsMode.inputKind(none), 'productsOrNone');
  assert.equal(check('metalAcid:Cu+HCl:none', 'no reaction').correct, true);
  assert.equal(check('metalAcid:Cu+HCl:none', 'Không phản ứng', viCtx).correct, true);
  assert.equal(check('metalAcid:Cu+HCl:none', 'khong phan ung', viCtx).correct, true);
  assert.equal(check('metalAcid:Cu+HCl:none', 'CuCl2 + H2').correct, false);
  const wrongNone = check('metalAcid:Zn+HCl', 'no reaction');
  assert.equal(wrongNone.correct, false);
  assert.deepEqual(wrongNone.hints, [{ key: 'check.doesReact' }]);
  assert.match(text(compoundsMode.feedback(q('metalAcid:Cu+HCl:none'), check('metalAcid:Cu+HCl:none', 'x'), ctx)), /below H/);
});

test('explanation shows the series strip; mnemonic in Vietnamese only (§J5)', () => {
  const lines = compoundsMode.feedback(q('metalAcid:Zn+HCl'), check('metalAcid:Zn+HCl', 'ZnCl2 + H2'), viCtx);
  const series = lines.find((l) => l.kind === 'series');
  assert.deepEqual(series.items.filter((i) => i.hi).map((i) => i.symbol), ['Zn', '(H)']);
  assert.equal(series.mnemonic, 'Khi nào cần may áo giáp sắt nhớ sang phố hỏi cửa hàng áo phi âu');
  assert.equal(compoundsMode.feedback(q('metalAcid:Zn+HCl'), check('metalAcid:Zn+HCl', 'ZnCl2 + H2'), ctx).find((l) => l.kind === 'series').mnemonic, null);
  assert.deepEqual(chem.reactivity, ['K', 'Na', 'Ca', 'Mg', 'Al', 'Zn', 'Fe', 'Ni', 'Sn', 'Pb', 'H', 'Cu', 'Hg', 'Ag', 'Pt', 'Au']);
});

test('also feeds Balancing and "Will it react?"', () => {
  const balance = compoundsMode.generateRound({ chem, difficulty: 'easy', length: 'all',
    options: { 'cat.oxide': false, 'cat.acid': false, 'cat.base': false, 'cat.salt': false, 'rx.balance': true }, rng: createRng(1) });
  assert.ok(balance.some((x) => x.subject === 'metalAcid:Al+HCl'));
  const pair = (a, b) => chem.reactPairs.find((p) => p.reactants.join('+') === `${a}+${b}`);
  assert.equal(pair('Zn', 'HCl').reacts, true);
  assert.equal(pair('Cu', 'HCl').reacts, false);
  assert.equal(pair('Cu', 'FeSO4').reacts, false);
  assert.equal(pair('Fe', 'CuSO4').reacts, true);
});

test('easy pool: metal + acid has Mg/Al (and very reactive ones); rounds still fill', () => {
  const easy = chem.reactionsFor('metalAcid', 'easy').filter((r) => r.group === 'normal').map((r) => r.metal);
  assert.deepEqual([...new Set(easy)].sort(), ['Al', 'Mg']);
  const qs = compoundsMode.generateRound({ chem, difficulty: 'easy', length: 10,
    options: { 'cat.oxide': false, 'cat.acid': false, 'cat.base': false, 'cat.salt': false, 'rx.metalAcid': true, 'rx.metalSalt': true }, rng: createRng(5) });
  assert.equal(qs.length, 10);
});
