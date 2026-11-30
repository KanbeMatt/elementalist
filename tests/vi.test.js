// Vietnamese (SPEC Part E, acceptance examples §E9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en, vi } from './helpers.js';
import { buildChem } from '../js/core/chem/chem.js';
import { checkName, compoundNames, fold } from '../js/core/chem/names.js';
import { createI18n } from '../js/core/i18n.js';
import { locateMode } from '../js/core/modes/locate.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const i18n = createI18n(vi, en);
const numberBySymbol = new Map(elements.map((e) => [e.symbol, e.number]));
const elementName = (s) => i18n.elementName(numberBySymbol.get(s));
const name = (formula, typed) => checkName(typed, chem.get(formula), i18n.chem, elementName);
const keys = (r) => r.warnings.map((w) => w.key);
const params = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('every English key exists in vi.json, with the same placeholders', () => {
  const problems = [];
  for (const [key, text] of Object.entries(en.messages)) {
    if (!(key in vi.messages)) problems.push(`missing ${key}`);
    else if (params(text).join() !== params(vi.messages[key]).join()) problems.push(`placeholders differ: ${key}`);
  }
  assert.deepEqual(problems, []);
});

test('every element has a Vietnamese name list that still accepts the English name', () => {
  for (const el of elements) {
    const list = vi.elements[el.number];
    assert.ok(list?.length, `no name for ${el.symbol}`);
    assert.ok(list.includes(en.elements[el.number][0]), `${el.symbol} should accept ${en.elements[el.number][0]}`);
  }
  assert.equal(i18n.elementName(26), 'Sắt');
  assert.equal(i18n.elementName(11), 'Sodium');
});

test('2018 names are shown', () => {
  const shown = (f) => compoundNames(chem.get(f), i18n.chem, elementName).display;
  assert.equal(shown('NaCl'), 'sodium chloride');
  assert.equal(shown('H2SO4'), 'sulfuric acid');
  assert.equal(shown('Fe2O3'), 'iron(III) oxide');
});

test('2018 and English names are correct with no warning', () => {
  assert.deepEqual(name('NaCl', 'sodium chloride'), { correct: true, warnings: [], hint: null });
  assert.deepEqual(keys(name('CuSO4', 'Copper(II) sulfate')), []);
});

test('older Vietnamese names are correct with a note', () => {
  for (const [f, typed] of [['NaCl', 'natri clorua'], ['NaOH', 'natri hiđroxit'], ['NaOH', 'natri hidroxit'],
    ['CuSO4', 'đồng(II) sunfat'], ['H2SO4', 'axit sunfuric'], ['CO2', 'cacbon đioxit'], ['NaCl', 'natri chloride']]) {
    const r = name(f, typed);
    assert.equal(r.correct, true, typed);
    assert.deepEqual(keys(r), ['check.oldName'], typed);
    assert.equal(r.warnings[0].params.name, compoundNames(chem.get(f), i18n.chem, elementName).display);
  }
});

test('missing or wrong accents: correct with an accent warning', () => {
  const r = name('Fe2O3', 'sat(III) oxit');
  assert.equal(r.correct, true);
  assert.deepEqual(keys(r), ['check.accents', 'check.oldName']);
  assert.equal(r.warnings[0].params.name, 'sắt(III) oxit');
  assert.deepEqual(keys(name('CuSO4', 'đông(II) sunfat')), ['check.accents', 'check.oldName']);
  assert.equal(fold('Đồng thủy ngân'), 'Dong thuy ngan');
});

test('chemistry mistakes are still wrong', () => {
  assert.equal(name('Na2SO3', 'natri sunfat').correct, false);
  assert.equal(name('Na2SO3', 'natri sunfit').correct, true);
  assert.equal(name('Fe2O3', 'sắt(II) oxit').correct, false);
  assert.equal(name('SO3', 'lưu huỳnh đioxit').correct, false);
  assert.equal(name('Fe2O3', 'sắt oxit').hint?.key, 'check.whichCharge');
});

test('missing "axit" in an older acid name', () => {
  const r = name('H2SO4', 'sunfuric');
  assert.equal(r.correct, true);
  assert.deepEqual(keys(r), ['check.addAcid', 'check.oldName']);
  assert.equal(r.warnings[0].params.name, 'axit sunfuric');
  assert.deepEqual(keys(name('H2SO4', 'sulfuric')), ['check.addAcid']);
});

test('numbers use the Vietnamese format', () => {
  const cl = elements.find((e) => e.symbol === 'Cl');
  const text = locateMode.prompt({ variant: 'byMass', answer: cl.number, mass: cl.massSchool, element: cl }, i18n);
  assert.match(text, /35,5/);
  assert.equal(i18n.formatNumber(1250), '1.250');
});
