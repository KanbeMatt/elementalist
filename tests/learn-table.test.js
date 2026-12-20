// Learn: the periodic table's sidebar and search (SPEC §O3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en, vi } from './helpers.js';
import { buildChem } from '../js/core/chem/chem.js';
import { atomCounts } from '../js/core/chem/formula.js';
import { createI18n } from '../js/core/i18n.js';
import { ELEMENT_TYPES, STATES, elementInfo, findElement, neighbour } from '../js/core/learn/elementInfo.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const school = read('data/school.json');
const appearance = read('data/appearance.json');
const bySymbol = (s) => elements.find((e) => e.symbol === s);
const info = (s) => elementInfo(bySymbol(s), { chem, school, appearance, chemNames: en.chem });
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7 };

test('iron, as in the spec', () => {
  const fe = info('Fe');
  assert.equal(fe.type, 'metal');
  assert.equal(fe.state, 'solid');
  assert.deepEqual(fe.valences, ['II', 'III']);
  assert.deepEqual(fe.ox, [2, 3]);
  assert.deepEqual(fe.oxides.map((o) => [o.formula, o.type]), [['FeO', 'basic'], ['Fe2O3', 'basic'], ['Fe3O4', null]]);
  assert.deepEqual(fe.hydroxides.map((o) => [o.formula, o.solubility, o.color]), [['Fe(OH)2', 'insoluble', 'paleGreen'], ['Fe(OH)3', 'insoluble', 'redBrown']]);
  assert.deepEqual(fe.ions.map((i) => i.charge), [2, 3]);
});

test('nonmetals show acids, and every element has a type and state', () => {
  assert.deepEqual(info('S').acids.map((a) => a.name), ['hydrosulfuric acid', 'sulfurous acid', 'sulfuric acid']);
  assert.equal(info('Al').oxides[0].type, 'amphoteric');
  assert.equal(info('Hg').state, 'liquid');
  assert.equal(info('Cl').state, 'gas');
  assert.equal(info('Og').type, 'unknown');
  assert.equal(info('La').known, false);
  for (const el of elements) {
    assert.ok(ELEMENT_TYPES.includes(info(el.symbol).type) && STATES.includes(info(el.symbol).state), el.symbol);
  }
});

test('school data: real symbols, named compounds that contain the element', () => {
  const symbols = new Set(elements.map((e) => e.symbol));
  const listed = [...Object.values(school.types), ...Object.values(school.states)].filter(Array.isArray).flat();
  for (const s of [...listed, ...Object.keys(school.elements)]) assert.ok(symbols.has(s), s);
  const used = new Set();
  for (const [symbol, d] of Object.entries(school.elements)) {
    for (const f of [...(d.oxides ?? []), ...(d.hydroxides ?? []), ...(d.acids ?? [])]) {
      used.add(f);
      assert.ok(atomCounts(f)?.[symbol], `${f} has no ${symbol}`);
      assert.ok(Boolean(chem.get(f)) !== Boolean(school.compounds[f]), `${f}: named in exactly one place`);
    }
  }
  for (const f of Object.keys(school.compounds)) assert.ok(used.has(f), `${f} is never shown`);
});

test('oxides and hydroxides match the listed oxidation states', () => {
  for (const [symbol, d] of Object.entries(school.elements)) {
    const charges = [];
    for (const f of d.oxides ?? []) {
      if (['H2O', 'Fe3O4'].includes(f)) continue; // Fe₃O₄ mixes +2 and +3
      const c = atomCounts(f);
      charges.push([f, (2 * c.O) / c[symbol]]);
    }
    for (const f of d.hydroxides ?? []) charges.push([f, atomCounts(f).O]);
    for (const f of d.acids ?? []) {
      const c = atomCounts(f);
      charges.push([f, 2 * (c.O ?? 0) - c.H]);
    }
    for (const [f, n] of charges) assert.ok(d.ox.includes(n), `${f}: ${symbol} is ${n}, listed ${d.ox}`);
    // Metals: each valence is also an oxidation state.
    if (!lookupNonmetal(symbol)) for (const v of d.valences) assert.ok(d.ox.includes(ROMAN[v]), `${symbol} valence ${v}`);
  }
  function lookupNonmetal(s) {
    return school.types.nonmetal.includes(s) || school.types.metalloid.includes(s);
  }
});

test('every simple ion in the game fits the listed oxidation states', () => {
  for (const ion of [...chem.cations.values(), ...chem.anions.values()]) {
    const d = school.elements[ion.formula];
    if (bySymbol(ion.formula)) assert.ok(d?.ox.includes(ion.charge), ion.id);
  }
});

test('search: number, symbol, names in either language, accents, start of a name, small typos', () => {
  const i18n = createI18n(vi, en);
  const find = (text) => findElement(text, elements, (n) => i18n.elementNames(n))?.symbol ?? null;
  const cases = { 26: 'Fe', fe: 'Fe', Sắt: 'Fe', sat: 'Fe', iron: 'Fe', natri: 'Na', magn: 'Mg', chlorne: 'Cl', C: 'C', 'thuy ngan': 'Hg' };
  for (const [text, symbol] of Object.entries(cases)) assert.equal(find(text), symbol, text);
  for (const text of ['', '  ', '119', 'qqqq']) assert.equal(find(text), null, text);
});

test('pure substances and ores', () => {
  assert.deepEqual(info('Fe').forms, [{ formula: 'Fe', form: null }]);
  assert.deepEqual(info('O').forms.map((f) => f.formula), ['O2', 'O3']);
  assert.deepEqual(info('Og').forms, []);
  assert.deepEqual(info('Fe').sources.slice(0, 2), [{ id: 'hematite', formula: 'Fe2O3' }, { id: 'magnetite', formula: 'Fe3O4' }]);
  assert.deepEqual(info('N').sources, [{ id: 'air', formula: null }]);
  const inFormula = (f) => new Set(f.match(/[A-Z][a-z]?/g));
  const used = new Set();
  for (const [symbol, ids] of Object.entries(school.sources)) {
    assert.ok(bySymbol(symbol), symbol);
    for (const id of ids) {
      used.add(id);
      assert.ok(en.messages[`mineral.${id}`] && vi.messages[`mineral.${id}`], id);
      if (school.minerals[id]) assert.ok(inFormula(school.minerals[id]).has(symbol), `${id} has no ${symbol}`);
    }
  }
  for (const id of Object.keys(school.minerals)) assert.ok(used.has(id), `${id} is never shown`);
  for (const [symbol, forms] of Object.entries(school.forms)) {
    for (const [formula, form] of forms) {
      assert.deepEqual([...inFormula(formula)], [symbol]);
      assert.ok(!form || (en.messages[`form.${form}`] && vi.messages[`form.${form}`]), form);
    }
  }
  for (const symbol of Object.keys(school.elements)) if (symbol !== 'Rb') assert.ok(info(symbol).sources.length, `${symbol} has no source`);
});

test('arrow keys skip gaps', () => {
  assert.equal(neighbour(bySymbol('H'), [0, 1], elements).symbol, 'He');
  assert.equal(neighbour(bySymbol('Be'), [0, 1], elements).symbol, 'B');
  assert.equal(neighbour(bySymbol('Na'), [-1, 0], elements).symbol, 'Li');
  assert.equal(neighbour(bySymbol('H'), [-1, 0], elements), null);
});

test('dynamic texts exist in both languages', () => {
  const keys = [
    ...ELEMENT_TYPES.map((k) => `learn.type.${k}`), ...STATES.map((k) => `learn.state.${k}`),
    ...['basic', 'acidic', 'amphoteric', 'neutral'].map((k) => `learn.oxide.${k}`),
    ...['family', 'type', 'state'].map((k) => `learn.color.${k}`),
    ...['table', 'solubility'].map((k) => `learn.${k}.name`),
    ...['position', 'family', 'mass', 'type', 'state', 'typeState', 'substance', 'sources', 'valences', 'ox', 'ions', 'oxides', 'hydroxides', 'acids', 'noble', 'notCovered'].map((k) => `learn.el.${k}`),
  ];
  for (const k of keys) assert.ok(en.messages[k] && vi.messages[k], k);
});
