// Learn: which textbook pages show a lab reaction (SPEC §O9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildChem } from '../js/core/chem/chem.js';
import { buildMixes, labChem, mix, settle } from '../js/core/learn/mix.js';
import { beyondSeries, textbookRefs } from '../js/core/learn/textbook.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const game = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const extra = read('data/labReactions.json');
const chem = labChem(game, extra);
const mixes = buildMixes(chem, extra);
const textbook = read('data/textbook.json');
const all = [...mixes.byId.values()];
const pick = (label, ...f) => {
  const r = mix(mixes, f, { heated: true });
  return r.outcome === 'choose' ? settle(r.options.find((o) => Object.values(o.labels)[0] === label), true) : r;
};

test('every textbook entry points at a reaction the lab has', () => {
  for (const ref of textbook.refs) {
    assert.ok(ref.book in textbook.books, ref.book);
    assert.ok(all.some((r) => textbookRefs({ refs: [ref] }, r).length), JSON.stringify(ref));
  }
});

test('the book page is given only for the outcome the book shows', () => {
  const pages = (r) => textbookRefs(textbook, r).filter((p) => p.series === 'KNTT').map((p) => `${p.book} ${p.page}`);
  assert.deepEqual(pages(pick('conc', 'Cu', 'H2SO4').reaction), ['H11 51', 'H12 93']);
  // Ammonia: over Pt it gives NO (Chemistry 10 and 11); burning gives N₂ (Chemistry 11).
  assert.deepEqual(pages(pick('platinum', 'NH3', 'O2').reaction), ['H10 74', 'H11 35']);
  assert.deepEqual(pages(pick('burn', 'NH3', 'O2').reaction), ['H11 35']);
  // SO₂ + O₂: with V₂O₅ → SO₃, in rain → H₂SO₄.
  assert.deepEqual(pages(mix(mixes, ['SO2', 'O2'], { heated: true }).reaction), ['H10 76', 'H11 53']);
  assert.deepEqual(pages(mix(mixes, ['SO2', 'O2']).reaction), ['H11 39']);
  // Glucose: fermenting is in KHTN 9, burning it to carbon is not.
  assert.deepEqual(pages(pick('yeast', 'C6H12O6').reaction), ['K9 120']);
  assert.deepEqual(pages(pick('strongHeat', 'C6H12O6').reaction), []);
  // Ethanol: burning (heated) and turning to vinegar (not heated) are both in KHTN 9.
  assert.deepEqual(pages(mix(mixes, ['C2H5OH', 'O2'], { heated: true }).reaction), ['K9 122']);
  assert.deepEqual(pages(mix(mixes, ['C2H5OH', 'O2']).reaction), ['K9 126']);
});

test('metals with HNO₃ are marked as beyond the series', () => {
  const copper = pick('dilute', 'Cu', 'HNO3').reaction;
  assert.equal(beyondSeries(textbook, chem, copper), true);
  assert.equal(textbookRefs(textbook, copper).filter((p) => p.series === 'KNTT').length, 0);
  assert.equal(beyondSeries(textbook, chem, mix(mixes, ['CaCO3', 'HNO3']).reaction), false);
});

test('CuSO₄ turns yellow with concentrated HCl only', () => {
  const r = mix(mixes, ['CuSO4', 'HCl']);
  assert.equal(r.outcome, 'choose');
  assert.equal(pick('dilute', 'CuSO4', 'HCl').outcome, 'none');
  assert.deepEqual(pick('conc', 'CuSO4', 'HCl').reaction.products, ['H2[CuCl4]', 'H2SO4']);
});

test('complexes are written with square brackets, as in Chemistry 12', () => {
  const formulas = extra.substances.map((s) => s.formula);
  for (const f of ['[Ag(NH3)2]Cl', '[Cu(NH3)4](OH)2', 'K2[HgI4]', 'H2[CuCl4]']) assert.ok(formulas.includes(f), f);
  assert.ok(!formulas.includes('Ag(NH3)2Cl'));
});

test('reactions left out of KNTT point to the old books or the special topics', () => {
  const where = (r) => textbookRefs(textbook, r).map((p) => `${p.series} ${p.book} ${p.page}`);
  assert.deepEqual(where(pick('dilute', 'Cu', 'HNO3').reaction).slice(0, 2), ['old O11 40', 'old N11 50']);
  assert.ok(where(mix(mixes, ['Al', 'NaOH']).reaction).includes('old O12 123'));
  // The current books come first.
  assert.equal(textbookRefs(textbook, mix(mixes, ['Fe', 'CuSO4']).reaction)[0].series, 'KNTT');
});

test('methane and chlorine need light, as in Chemistry 11 p. 86', () => {
  const dark = mix(mixes, ['CH4', 'Cl2']);
  assert.equal(dark.outcome, 'needsHeat');
  assert.equal(dark.reaction.condition, 'light');
  const lit = mix(mixes, ['CH4', 'Cl2'], { heated: true }).reaction;
  assert.deepEqual(lit.products, ['CH3Cl', 'HCl']);
  assert.deepEqual(textbookRefs(textbook, lit)[0], { book: 'H11', page: 86, series: 'KNTT' });
  assert.deepEqual(mix(mixes, ['CHCl3', 'Cl2'], { heated: true }).reaction.products, ['CCl4', 'HCl']);
});
