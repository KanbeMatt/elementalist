// Learn: reactions in the lab (SPEC §O5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en, memoryStorage, vi } from './helpers.js';
import { buildChem } from '../js/core/chem/chem.js';
import { atomCounts } from '../js/core/chem/formula.js';
import { createI18n } from '../js/core/i18n.js';
import { createProgress } from '../js/core/progress.js';
import { findSubstance } from '../js/core/learn/lab.js';
import { reactionRuleText } from '../js/core/modes/compounds.js';
import { ELECTRO, buildMixes, effectsOf, equationParts, labChem, mix, optionLabel, parseEquation, settle } from '../js/core/learn/mix.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const game = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const extra = read('data/labReactions.json');
const chem = labChem(game, extra);
const mixes = buildMixes(chem, extra);
const appearance = read('data/appearance.json');
const put = (...f) => mix(mixes, f);
const heat = (...f) => mix(mixes, f, { heated: true });
const effects = (r) => effectsOf(chem, appearance, r);
const written = (r) => equationParts(r, effects(r), (k) => k).map((p) => p.text ?? (p.arrow ? ` -${p.arrow}-> ` : ' → ')).join('');

test('every reaction in the game can be made in the lab', () => {
  for (const r of game.reactions) {
    const inputs = r.promptReactants ?? r.reactants;
    const result = heat(...inputs);
    const made = result.outcome === 'choose' ? result.options.map((o) => settle(o, true).reaction) : [result.reaction];
    assert.ok(made.some((x) => x?.id === r.id), r.id);
    if (inputs.length === 2) assert.deepEqual(heat(...[...inputs].reverse()).outcome, result.outcome);
  }
  for (const p of game.reactPairs) {
    const result = put(...p.reactants);
    if (result.outcome === 'choose') continue;
    assert.equal(result.outcome, p.reacts ? 'reacts' : 'none', p.id);
  }
});

test('all reactions are balanced, and only use substances the lab has', () => {
  for (const r of mixes.byId.values()) {
    const total = {};
    [...r.reactants, ...r.products].forEach((f, i) => {
      assert.ok(chem.get(f), f);
      for (const [el, n] of Object.entries(atomCounts(f))) total[el] = (total[el] ?? 0) + n * r.coefficients[i] * (i < r.reactants.length ? 1 : -1);
    });
    assert.ok(Object.values(total).every((n) => n === 0), r.id);
  }
  assert.equal(game.get('NH3'), undefined); // the quizzes' own list is untouched
});

test('equations show ↓, ↑ and the condition', () => {
  assert.equal(written(put('CuSO4', 'NaOH').reaction), '2NaOH + CuSO₄ → Cu(OH)₂↓ + Na₂SO₄');
  assert.equal(written(put('CaCO3', 'HCl').reaction), 'CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑');
  assert.equal(written(put('CO2', 'Ca(OH)2').reaction), 'CO₂ + Ca(OH)₂ → CaCO₃↓ + H₂O');
  assert.equal(written(put('CaO', 'H2O').reaction), 'CaO + H₂O → Ca(OH)₂');
  assert.equal(written(heat('Cu(OH)2').reaction), 'Cu(OH)₂ -heat-> CuO + H₂O');
  assert.equal(written(heat('CuO', 'CO').reaction), 'CuO + CO -heat-> Cu + CO₂'); // a gas went in: no ↑
});

test('the outcomes that are not a reaction', () => {
  assert.equal(put('Fe', 'S').outcome, 'needsHeat');
  assert.equal(put('Cu', 'HCl').none.why, 'metalAcid');
  assert.equal(put('NaCl', 'KNO3').none.why, 'dissolved');
  assert.equal(put('NaCl', 'KCl').none.why, 'shared');
  assert.equal(put('NaCl', 'H2O').none.why, 'dissolves');
  assert.equal(put('AgCl', 'H2O').none.why, 'staysSolid');
  assert.equal(put('CuO', 'H2O').none.why, 'oxideWater');
  assert.equal(put('Cu', 'H2O').none.why, 'coldWater');
  assert.equal(put('CO', 'NaOH').none.why, 'neutralOxide');
  assert.equal(heat('NaOH').none.why, 'heatStable');
  assert.equal(put('NaCl', 'NaCl').outcome, 'same');
});

test('no data means unknown, never "no reaction"', () => {
  for (const pair of [['HCl', 'HNO3'], ['AgCl', 'NaNO3'], ['Fe(NO3)2', 'HCl'], ['Cu', 'NH3'], ['KMnO4', 'NaCl'], ['CH4', 'H2SO4']]) {
    assert.equal(put(...pair).outcome, 'unknown', pair.join(' + '));
  }
  assert.equal(heat('K3PO4').outcome, 'unknown');
});

test("the acid's strength is the player's choice", () => {
  const { outcome, options } = put('Cu', 'H2SO4');
  assert.equal(outcome, 'choose');
  const pick = (label) => settle(options.find((o) => optionLabel(o) === label));
  assert.equal(pick('dilute').outcome, 'none');
  assert.deepEqual(pick('conc').reaction.products, ['CuSO4', 'SO2', 'H2O']);
});

test('families the quizzes only sample', () => {
  assert.deepEqual(put('K2CO3', 'HCl').reaction.products, ['KCl', 'H2O', 'CO2']);
  assert.deepEqual(put('NH4Cl', 'NaOH').reaction.products, ['NaCl', 'NH3', 'H2O']);
  assert.deepEqual(heat('NaHCO3').reaction.products, ['Na2CO3', 'CO2', 'H2O']);
  assert.equal(put('CuS', 'HCl').outcome, 'unknown'); // dilute acids don't dissolve it
});

test('what it looks like', () => {
  const silver = effects(put('AgNO3', 'NaCl').reaction);
  assert.deepEqual(silver.solids, [{ formula: 'AgCl', kind: 'precipitate', color: 'white', texture: 'curdy' }]);
  const iron = effects(put('Fe', 'CuSO4').reaction);
  assert.deepEqual([iron.from, iron.to, iron.solids[0].kind, iron.solids[0].color], ['blue', 'paleGreen', 'metal', 'red']);
  assert.deepEqual(effects(put('HNO3', 'Cu').options.find((o) => o.gas === 'NO2')).gases, [{ formula: 'NO2', color: 'brown' }]);
  assert.equal(effects(heat('Cu(OH)2').reaction).solids[0].color, 'black');
  for (const groups of [appearance.solids, appearance.labSolids, appearance.drySolids, appearance.metals, appearance.solutions, appearance.gases.colors]) {
    for (const key of Object.keys(groups)) assert.match(appearance.colors[key], /^#[0-9a-f]{6}$/);
  }
});

test('everything has its words, in both languages', () => {
  const used = new Set();
  for (const key of Object.keys(appearance.colors)) used.add(`color.${key}`);
  for (const key of Object.keys(appearance.textures)) used.add(`lab.texture.${key}`);
  for (const r of mixes.byId.values()) for (const g of effects(r).gases) used.add(`lab.gas.${g.formula}`);
  for (const list of mixes.none.values()) for (const n of list) if (!['metalAcid', 'metalSalt', 'neutralOxide'].includes(n.why)) used.add(`lab.none.${n.why}`);
  for (const kind of ['precipitate', 'metal', 'solid']) used.add(`lab.see.${kind}`);
  for (const locale of [en, vi]) {
    for (const key of used) assert.ok(locale.messages[key], `${locale.locale} ${key}`);
    const i18n = createI18n(locale, en);
    const elementName = (s) => i18n.elementName(elements.find((e) => e.symbol === s).number);
    for (const r of mixes.byId.values()) {
      const text = i18n.has(`lab.rx.${r.type}`) ? i18n.t(`lab.rx.${r.type}`, { species: 'x', ox: r.oxidiser ?? '{ox}', red: r.reducer ?? '{red}' }) : reactionRuleText(r, { i18n, chem, elementName });
      assert.ok(text && !/\{|undefined/.test(text), `${r.id}: ${text}`);
    }
  }
});

test('the notebook keeps each reaction once, between visits', () => {
  const storage = memoryStorage();
  const progress = createProgress(storage);
  assert.equal(progress.addToNotebook('a'), true);
  assert.equal(progress.addToNotebook('a'), false);
  assert.deepEqual(createProgress(storage).notebook, ['a']);
});

// ---------- The lab's own list (data/labReactions.json) ----------

test('every extra reaction can be made, with exactly its products', () => {
  const ids = new Set();
  for (const { condition, list } of extra.groups) {
    for (const line of list) {
      const { reactants, products, flags } = parseEquation(line);
      const r = [...mixes.byId.values()].find((x) => x.extra && x.reactants.join() === reactants.join() && x.products.join() === products.join());
      assert.ok(r, line);
      assert.ok(!ids.has(r.id), `twice: ${line}`);
      ids.add(r.id);
      if (ELECTRO.includes(r.condition)) { // electrolysis: its own button, never by mixing or heating
        assert.ok([...mixes.electro.values()].flat().includes(r), line);
        continue;
      }
      const hot = Boolean(flags.heat || flags.light || (condition && !flags.cold));
      const result = mix(mixes, r.inputs, { heated: hot, medium: Boolean(r.medium) });
      const made = result.outcome === 'choose' ? result.options : [result.reaction];
      assert.ok(made.includes(r), `hidden by another entry: ${line}`);
      assert.ok(r.inputs.length <= 2, line);
      for (const f of [flags.ox, flags.red].filter(Boolean)) assert.ok(reactants.includes(f), line);
    }
  }
  assert.ok(ids.size > 700);
});

test('each pair has one entry per condition', () => {
  for (const [key, options] of mixes.reactions) {
    // Reactions that need a third substance are a separate set: they happen only once it is added.
    for (const set of [options.filter((o) => o.medium), [...options.filter((o) => !o.medium), ...(mixes.none.get(key) ?? [])]]) check(key, set);
  }
  function check(key, all) {
    const kinds = all.map((o) => `${optionLabel(o)}/${o.condition ?? ''}`);
    assert.equal(new Set(kinds).size, kinds.length, `${key}: ${kinds}`);
    if (all.length > 1) assert.ok(all.every((o) => optionLabel(o)) || all.every((o) => !optionLabel(o)), key);
  }
});

test('extra substances: used, named once, and unknown to the quizzes', () => {
  const inUse = new Set([...mixes.byId.values()].flatMap((r) => [...r.reactants, ...r.products]));
  const names = new Map();
  for (const s of extra.substances) {
    assert.equal(game.get(s.formula), undefined, s.formula);
    assert.ok(inUse.has(s.formula), `${s.formula} is never used`);
    if (s.tint) assert.ok(appearance.colors[s.tint], s.formula);
    for (const n of s.names ?? []) {
      assert.ok(!names.has(n), n);
      names.set(n, s.formula);
    }
  }
  const language = { chem: createI18n(vi, en).chem, elementNames: () => [] };
  for (const [typed, formula] of [['thuốc tím', 'KMnO4'], ['thuoc tim', 'KMnO4'], ['KMnO4', 'KMnO4'], ['giấm', 'CH3COOH'], ['đất đèn', 'CaC2']]) {
    assert.equal(findSubstance(typed, chem, [language])?.species?.formula, formula, typed);
  }
});

test('hot and cold, strong and weak, give different products', () => {
  assert.deepEqual(put('Cl2', 'KOH').reaction.products, ['KCl', 'KClO', 'H2O']);
  assert.deepEqual(heat('Cl2', 'KOH').reaction.products, ['KCl', 'KClO3', 'H2O']);
  assert.deepEqual(put('Fe', 'HNO3').options.map(optionLabel), ['dilute', 'concHot', 'concCold']);
  assert.equal(put('Fe', 'HNO3').options[2].why, 'passive');
  assert.deepEqual(put('FeO', 'H2SO4').options.map(optionLabel), ['dilute', 'concHot']);
  assert.equal(put('Fe', 'H2O').outcome, 'needsHeat'); // steam
  assert.equal(put('Au', 'HNO3').none.why, 'noble');
});

test('HNO₃ never leaves iron as Fe²⁺, in the quizzes either', () => {
  for (const r of mixes.byId.values()) if (r.reactants.includes('HNO3')) assert.ok(!r.products.includes('Fe(NO3)2'), r.id);
});

test('extra reactions look right', () => {
  const red = effects(put('FeCl3', 'KSCN').reaction);
  assert.deepEqual([red.from, red.to], ['yellowBrown', 'bloodRed']);
  assert.equal(effects(put('KMnO4', 'HCl').reaction).gases[0].color, 'yellowGreen');
  assert.equal(effects(put('SO2', 'KMnO4').reaction).to, null); // purple fades
  assert.equal(written(put('CaC2', 'H2O').reaction), 'CaC₂ + 2H₂O → Ca(OH)₂↓ + C₂H₂↑');
  assert.equal(written(heat('KMnO4').reaction), '2KMnO₄ -heat-> K₂MnO₄ + MnO₂ + O₂↑');
  assert.equal(written(put('Al', 'NaOH').reaction), '2Al + 2NaOH + 2H₂O → 2NaAlO₂ + 3H₂↑');
  assert.deepEqual(effects(put('AgCl', 'NH3').reaction).dissolved, ['AgCl']);
  assert.deepEqual(effects(put('CuO', 'H2SO4').reaction).dissolved, ['CuO']);
  assert.deepEqual(effects(put('CaC2', 'H2O').reaction).dissolved, []);
  for (const r of mixes.byId.values()) assert.ok(!(r.type === 'saltSalt' && r.products.some((f) => ['Al2S3', 'Cr2S3', 'Fe2S3'].includes(f))), r.id);
  const smoke = effects(put('NH3', 'HCl').reaction);
  assert.deepEqual([smoke.wet, smoke.solids[0].color], [false, 'white']);
});
