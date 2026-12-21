// Learn: which textbook pages show a lab reaction (SPEC §O9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildChem } from '../js/core/chem/chem.js';
import { buildMixes, labChem, mix, optionLabel, settle } from '../js/core/learn/mix.js';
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

test('some mixtures need a third substance, added with a button', () => {
  const plain = mix(mixes, ['FeSO4', 'KMnO4']);
  assert.equal(plain.outcome, 'needsMedium');
  assert.equal(plain.reaction.medium, 'H2SO4');
  const acid = mix(mixes, ['FeSO4', 'KMnO4'], { medium: true });
  assert.equal(acid.outcome, 'reacts');
  assert.ok(acid.reaction.reactants.includes('H2SO4')); // the equation shows it
  assert.deepEqual(textbookRefs(textbook, acid.reaction)[0], { book: 'H10', page: 77, series: 'KNTT' });
  // Gold: no reaction with HNO₃ alone, but aqua regia dissolves it.
  const gold = mix(mixes, ['Au', 'HNO3']);
  assert.equal(gold.none.why, 'noble');
  assert.equal(gold.medium.medium, 'HCl');
  assert.deepEqual(mix(mixes, ['Au', 'HNO3'], { medium: true }).reaction.products, ['AuCl3', 'NO', 'H2O']);
  // Glucose + Cu(OH)₂: blue as it is, brick-red Cu₂O with NaOH and heat.
  const glucose = mix(mixes, ['C6H12O6', 'Cu(OH)2']);
  assert.equal(glucose.outcome, 'choose');
  const red = glucose.options.find((o) => o.medium === 'NaOH');
  assert.equal(settle(red, false).outcome, 'needsHeat');
  assert.ok(settle(red, true).reaction.products.includes('Cu2O'));
});

test('electrolysis is its own step, molten or in solution', () => {
  assert.equal(mix(mixes, ['NaCl'], { heated: true }).outcome, 'unknown'); // heating alone does nothing
  const ways = [...(mixes.electro.get('NaCl') ?? []), ...(mixes.electro.get('H2O+NaCl') ?? [])];
  assert.deepEqual(ways.map((r) => r.condition), ['electroMolten', 'electroSolution']);
  assert.deepEqual(ways[1].products, ['NaOH', 'H2', 'Cl2']);
  assert.deepEqual(textbookRefs(textbook, ways[0])[0], { book: 'H12', page: 78, series: 'KNTT' });
  assert.deepEqual(mixes.electro.get('CuSO4+H2O')[0].products, ['Cu', 'O2', 'H2SO4']);
});

test('ethanol and concentrated H₂SO₄: 170 °C or 140 °C', () => {
  const r = mix(mixes, ['C2H5OH'], { heated: true });
  assert.equal(r.outcome, 'choose');
  assert.deepEqual(r.options.map(optionLabel), ['t140', 't170']);
  assert.deepEqual(r.options[1].products, ['C2H4', 'H2O']);
});

test('the organic reactions of KNTT Chemistry 11 and 12 are in the lab', () => {
  const pages = (f, opts) => {
    const r = mix(mixes, f, opts);
    return textbookRefs(textbook, r.reaction ?? r.options?.at(-1)).filter((p) => p.series === 'KNTT').map((p) => `${p.book} ${p.page}`);
  };
  assert.ok(pages(['C6H5OH', 'Br2']).includes('H11 131'));
  assert.ok(pages(['C6H6', 'HNO3'], { heated: true }).includes('H11 104'));
  assert.ok(pages(['CH3COOCH3', 'NaOH'], { heated: true }).includes('H12 8'));
  assert.ok(pages(['(C17H35COO)3C3H5', 'NaOH'], { heated: true }).includes('H12 16'));
  assert.ok(pages(['C6H5NH2', 'Br2']).includes('H12 40'));
  assert.ok(pages(['C2H2', 'AgNO3'], { medium: true }).includes('H11 98'));
  assert.ok(pages(['CH3CHO', '[Ag(NH3)2]OH'], { heated: true }).includes('H11 140'));
});
