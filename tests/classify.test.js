// Classification (SPEC Part G, acceptance examples §G9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en, vi } from './helpers.js';
import { buildChem } from '../js/core/chem/chem.js';
import { compoundsMode, CLASSIFY } from '../js/core/modes/compounds.js';
import { createI18n } from '../js/core/i18n.js';
import { createRng } from '../js/core/random.js';
import { Round } from '../js/core/round.js';
import { config } from '../js/config.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const i18n = createI18n(en);
const numberBySymbol = new Map(elements.map((e) => [e.symbol, e.number]));
const elementName = (s) => i18n.elementName(numberBySymbol.get(s));
const ctx = { chem, i18n, elementName, elements };

const only = (kind) => ({
  'cat.oxide': false, 'cat.acid': false, 'cat.base': false, 'cat.salt': false, [`cl.${kind}`]: true,
});
const itemsFor = (kind, difficulty = 'hard') =>
  compoundsMode.generateRound({ chem, difficulty, length: 'all', options: only(kind), rng: createRng(1) });
const answerOf = (kind, subject) => itemsFor(kind).find((q) => q.subject === subject)?.answer;
const pair = (a, b) => chem.reactPairs.find((p) => p.reactants.includes(a) && p.reactants.includes(b));

test('answers from the spec (§B9, §G9)', () => {
  assert.equal(answerOf('oxideType', 'SO2'), 'acidic');
  assert.equal(answerOf('oxideType', 'Al2O3'), 'amphoteric');
  assert.equal(answerOf('oxideType', 'CO'), 'neutral');
  assert.equal(answerOf('oxideType', 'Na2O'), 'basic');
  assert.equal(answerOf('solubility', 'BaSO4'), 'insoluble');
  assert.equal(answerOf('solubility', 'NaNO3'), 'soluble');
  assert.equal(answerOf('solubility', 'Ca(OH)2'), 'insoluble');
  assert.equal(answerOf('solubility', 'Al2S3'), undefined, 'breaks down in water: not asked');
  assert.equal(answerOf('compoundType', 'Ca(OH)2'), 'base');
  assert.equal(answerOf('compoundType', 'NaHCO3'), 'salt');
  assert.equal(pair('BaCl2', 'Na2SO4').reacts, true);
  assert.equal(pair('AgNO3', 'NaCl').reacts, true);
  assert.equal(pair('AgNO3', 'NaCl').reason.species, 'AgCl');
  assert.equal(pair('NaCl', 'KNO3').reacts, false);
  assert.equal(pair('NaOH', 'KCl').reacts, false);
  assert.equal(pair('HNO3', 'NaCl').reacts, false);
});

test('Yes/No puts No on the left; buttons keep a fixed order', () => {
  assert.deepEqual(CLASSIFY.react, ['no', 'yes']);
  const q = itemsFor('react')[0];
  assert.deepEqual(compoundsMode.inputData(q, ctx).choices.map((c) => c.label), ['No', 'Yes']);
  assert.deepEqual(compoundsMode.inputData({ type: 'classify', kind: 'oxideType' }, ctx).choices.map((c) => c.id), CLASSIFY.oxideType);
});

test('answers are spread evenly (§G4)', () => {
  const counts = (kind, length, difficulty = 'hard') => {
    const totals = {};
    for (let seed = 1; seed <= 20; seed++) {
      for (const q of compoundsMode.generateRound({ chem, difficulty, length, options: only(kind), rng: createRng(seed) })) {
        totals[q.answer] = (totals[q.answer] ?? 0) + 1;
      }
    }
    return totals;
  };
  const type = counts('compoundType', 20); // 400 questions, 100 expected per answer
  for (const a of CLASSIFY.compoundType) assert.ok(type[a] >= 60 && type[a] <= 140, `${a}: ${type[a]}`);
  const sol = counts('solubility', 20);
  assert.ok(sol.soluble >= 160 && sol.soluble <= 240, `soluble: ${sol.soluble}`);
  const react = counts('react', 20);
  assert.ok(react.yes >= 160 && react.yes <= 240, `yes: ${react.yes}`);
});

test('checking, timer and explanations', () => {
  const q = itemsFor('solubility').find((x) => x.subject === 'Ca(OH)2');
  assert.equal(config[compoundsMode.timeSettingFor(q)], 20);
  assert.equal(compoundsMode.inputKind(q), 'choice');
  assert.equal(compoundsMode.check(q, { choice: 'insoluble' }, ctx).correct, true);
  const wrong = compoundsMode.check(q, { choice: 'soluble' }, ctx);
  assert.equal(wrong.correct, false);
  assert.equal(wrong.typed, 'Soluble');
  const text = compoundsMode.feedback(q, wrong, ctx).map((l) => l.text ?? '').join(' ');
  assert.match(text, /slightly soluble/);
  assert.match(text, /hydroxides/);

  const no = itemsFor('react').find((x) => x.subject === pair('NaCl', 'KNO3').id);
  assert.match(compoundsMode.feedback(no, compoundsMode.check(no, { choice: 'no' }, ctx), ctx).map((l) => l.text).join(' '), /no reaction/);
  const yes = itemsFor('react').find((x) => x.subject === pair('BaCl2', 'Na2SO4').id);
  const yesLines = compoundsMode.feedback(yes, compoundsMode.check(yes, { choice: 'yes' }, ctx), ctx);
  assert.ok(yesLines.some((l) => l.kind === 'equation' && l.text.includes('BaSO₄')));

  const acidSalt = itemsFor('compoundType').find((x) => x.subject === 'NaHCO3');
  assert.match(compoundsMode.feedback(acidSalt, compoundsMode.check(acidSalt, { choice: 'salt' }, ctx), ctx).map((l) => l.text ?? '').join(' '), /acid salt/);
});

test('scan: two wrong buttons go on 4-button questions, a rule on 2-button ones (§G6)', () => {
  const q = itemsFor('oxideType').find((x) => x.subject === 'SO2');
  for (let seed = 1; seed <= 5; seed++) {
    const hint = compoundsMode.hint(q, { ...ctx, rng: createRng(seed) });
    assert.equal(hint.kind, 'eliminate');
    assert.equal(hint.remove.length, 2);
    assert.ok(!hint.remove.includes('acidic'));
  }
  const sol = itemsFor('solubility').find((x) => x.subject === 'BaSO4');
  assert.equal(compoundsMode.hint(sol, ctx).kind, 'text');
});

test('second chance only on 4-button questions', () => {
  const run = (q, first, second) => {
    const round = new Round({ mode: compoundsMode, questions: [{ id: 'x', mode: 'compounds', ...q }], ctx, points: config.POINTS, powerups: config.POWERUPS });
    round.inventory.add('retry');
    round.submit({ choice: first }, { timeLeftMs: 0, totalMs: 20000 });
    if (!round.awaitingRetry) return 'no offer';
    return round.retry({ choice: second }, { timeLeftMs: 0, totalMs: 20000 }).correct;
  };
  const four = itemsFor('oxideType').find((x) => x.subject === 'SO2');
  assert.equal(run(four, 'basic', 'acidic'), true);
  const two = itemsFor('solubility').find((x) => x.subject === 'BaSO4');
  assert.equal(run(two, 'soluble', 'insoluble'), 'no offer');
});

test('every classification text exists in both languages', () => {
  const keys = [
    'setup.group.classify',
    ...Object.entries(CLASSIFY).flatMap(([kind, choices]) => [
      `mode.compounds.option.cl.${kind}`, `mode.compounds.option.cl.${kind}.desc`, `compounds.category.cl.${kind}`,
      `compounds.prompt.${kind}`, ...choices.map((c) => `compounds.choice.${kind}.${c}`),
    ]),
    ...['oxide', 'acid', 'base', 'salt', 'acidSalt'].map((k) => `explain.type.${k}`),
    ...['acidic', 'acidicWater', 'basic', 'basicWater', 'amphoteric', 'neutral'].map((k) => `explain.oxide.${k}`),
    ...['cation', 'allSoluble', 'mostlySoluble', 'mostlyInsoluble', 'allInsoluble', 'slightly'].map((k) => `explain.sol.${k}`),
    ...['precipitate', 'gas', 'no'].map((k) => `explain.react.${k}`),
    ...[...chem.anions.keys()].filter((id) => id !== 'O^2-').map((id) => `anionGroup.${id}`),
  ];
  for (const k of keys) {
    assert.ok(k in en.messages, `en: ${k}`);
    assert.ok(k in vi.messages, `vi: ${k}`);
  }
});
