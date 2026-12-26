// Mock test: KHTN 8, end of semester I (SPEC Part P).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elements, en, vi } from './helpers.js';
import { buildChem } from '../js/core/chem/chem.js';
import { massTable } from '../js/core/chem/moles.js';
import { createI18n } from '../js/core/i18n.js';
import { createProgress } from '../js/core/progress.js';
import { EXAM, checkBlank, generateExam, markExam, weakLessons } from '../js/core/exam/grade8.js';
import { memoryStorage } from './helpers.js';
import { compoundNames } from '../js/core/chem/names.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const bank = read('data/exam8.json');
const masses = massTable(elements);
const exam = (seed) => generateExam({ chem, masses, bank, seed });
const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);
const i18n = createI18n(vi, en);
const numberBySymbol = new Map(elements.map((e) => [e.symbol, e.number]));
const ctx = { chem, chemNames: i18n.chem, elementName: (s) => i18n.elementName(numberBySymbol.get(s)), lang: 'vi' };
const marksOf = (e) => {
  const out = [];
  for (const q of e.choice) out.push({ lesson: q.lesson, mark: EXAM.choiceMark });
  for (const q of e.fill) for (const b of q.blanks) out.push({ lesson: b.lesson, mark: EXAM.blankMark });
  return out;
};

test('a test: 16 questions and 12 blanks, 10 marks, at least 70% from Bài 8–10', () => {
  for (const seed of SEEDS) {
    const e = exam(seed);
    assert.equal(e.choice.length, 16, `seed ${seed}`);
    assert.equal(e.fill.length, 4);
    assert.ok(e.fill.every((q) => q.blanks.length === 3));
    const marks = marksOf(e);
    assert.equal(marks.reduce((s, m) => s + m.mark, 0), 10);
    const focus = marks.filter((m) => EXAM.focus.includes(m.lesson)).reduce((s, m) => s + m.mark, 0);
    assert.ok(focus >= 7, `seed ${seed}: ${focus}`);
    for (const lesson of EXAM.focus) assert.ok(e.choice.filter((q) => q.lesson === lesson).length >= 3, `seed ${seed}, Bài ${lesson}`);
  }
});

test('every multiple-choice question has four different options and one right answer', () => {
  for (const seed of SEEDS) {
    for (const q of exam(seed).choice) {
      assert.equal(q.options.length, 4, q.id);
      assert.equal(new Set(q.options.map((o) => JSON.stringify(o))).size, 4, `${seed} ${q.id}`);
      assert.ok(q.answer >= 0 && q.answer < 4);
    }
  }
});

test('no idea is asked twice in one test', () => {
  for (const seed of SEEDS) {
    const e = exam(seed);
    const ids = e.choice.map((q) => q.id);
    assert.equal(new Set(ids).size, ids.length, `seed ${seed}: ${ids}`);
    const topics = e.choice.map((q) => q.topic).filter(Boolean);
    assert.equal(new Set(topics).size, topics.length, `seed ${seed}: ${topics}`);
    const sentences = e.fill.find((q) => q.id === 'sentences').blanks.map((b) => b.bankId);
    const asked = new Set(e.choice.map((q) => q.topic));
    for (const id of sentences) {
      const blank = bank.blanks.find((b) => b.id === id);
      assert.ok(!asked.has(blank.topic ?? blank.id), `seed ${seed}: ${id} also in Part I`);
    }
  }
});

test('the right option really is right: salts, oxide types, names', () => {
  for (const seed of SEEDS) {
    for (const q of exam(seed).choice) {
      const right = q.options[q.answer];
      if (q.id === 'whichIs:acid') assert.equal(chem.get(right.f).category, 'acid');
      if (q.id === 'whichIs:base') assert.equal(chem.get(right.f).category, 'base');
      if (q.id === 'whichIs:oxide') assert.equal(chem.get(right.f).category, 'oxide');
      if (q.id === 'oxideType') assert.equal(right.key, `exam.oxide.${chem.get(q.prompt.params.formula.f).oxideType}`);
      if (q.id.startsWith('whichSalt')) assert.equal(right.f, q.prompt.params.equation.eq.products[0]);
      if (q.id.startsWith('nameOf')) assert.equal(right.name, q.prompt.params.formula.f);
      // Wrong options for "which oxide reacts with NaOH/HCl" are never amphoteric (those would react too).
      if (q.id.startsWith('oxideReacts')) for (const o of q.options) assert.notEqual(chem.get(o.f).oxideType, 'amphoteric');
    }
  }
});

test('every question has its page in KHTN 8', () => {
  const lastPage = 200;
  for (const seed of SEEDS.slice(0, 20)) {
    const e = exam(seed);
    for (const q of [...e.choice, ...e.fill.flatMap((f) => f.blanks)]) {
      assert.ok(Number.isInteger(q.page) && q.page >= 11 && q.page <= lastPage, JSON.stringify(q.prompt ?? q.shown));
      const lesson = bank.lessons[q.lesson];
      assert.ok(lesson, `lesson ${q.lesson}`);
      assert.ok(q.page >= lesson.page, `${q.lesson}: p. ${q.page} before the lesson starts (p. ${lesson.page})`);
    }
  }
});

test('the same seed gives the same test', () => {
  assert.deepEqual(exam(42), exam(42));
  assert.notDeepEqual(exam(42).choice, exam(43).choice);
});

test('formula blanks use the game\'s checker: capitals forgiven, wrong formulas not', () => {
  const blank = { answer: { type: 'formula', formula: 'Fe2O3' } };
  const lower = checkBlank(blank, 'fe2o3', ctx);
  assert.equal(lower.correct, true);
  assert.equal(lower.warnings[0].key, 'check.capitals');
  assert.equal(checkBlank(blank, 'Fe₂O₃', ctx).correct, true);
  assert.equal(checkBlank(blank, 'FeO', ctx).correct, false);
});

test('number blanks: comma or point, within 1%', () => {
  const blank = { answer: { type: 'number', value: 2.479, unit: 'V' } };
  assert.equal(checkBlank(blank, '2,48', ctx).correct, true);
  assert.equal(checkBlank(blank, '2.48', ctx).correct, true);
  assert.equal(checkBlank(blank, '2,479 L', ctx).correct, true);
  assert.equal(checkBlank(blank, '24,79', ctx).correct, false);
  assert.equal(checkBlank(blank, '2,479 g', ctx).correct, false); // wrong unit
  assert.equal(checkBlank(blank, '', ctx).correct, false);
});

test('word blanks: any listed wording, accents forgiven with a warning', () => {
  const blank = { answer: { type: 'words', answers: { vi: ['trung hoà', 'trung hòa'], en: ['neutralisation'] } } };
  assert.equal(checkBlank(blank, 'Trung hoà', ctx).correct, true);
  assert.equal(checkBlank(blank, 'trung hòa', ctx).correct, true);
  const plain = checkBlank(blank, 'trung hoa', ctx);
  assert.equal(plain.correct, true);
  assert.equal(plain.warnings[0].key, 'check.accents');
  assert.equal(checkBlank(blank, 'phân huỷ', ctx).correct, false);
  const ion = { answer: { type: 'words', answers: { vi: ['H+', 'H⁺'], en: ['H+'] } } };
  assert.equal(checkBlank(ion, 'H+', ctx).correct, true);
});

test('name and coefficient blanks', () => {
  assert.equal(checkBlank({ answer: { type: 'name', formula: 'Fe(OH)3' } }, 'iron(III) hydroxide', ctx).correct, true);
  assert.equal(checkBlank({ answer: { type: 'name', formula: 'Fe(OH)3' } }, 'iron(II) hydroxide', ctx).correct, false);
  assert.equal(checkBlank({ answer: { type: 'coef', value: 3 } }, '3', ctx).correct, true);
  assert.equal(checkBlank({ answer: { type: 'coef', value: 3 } }, '2', ctx).correct, false);
});

test('marking: all right is 10, nothing is 0, and weak lessons are named', () => {
  const e = exam(7);
  const right = {
    choice: e.choice.map((q) => q.answer),
    fill: e.fill.map((q) => q.blanks.map((b) => {
      const a = b.answer;
      if (a.type === 'formula') return a.formula;
      if (a.type === 'coef') return String(a.value);
      if (a.type === 'number') return String(a.value);
      if (a.type === 'name') return compoundNames(chem.get(a.formula), i18n.chem, ctx.elementName).display;
      return a.answers.vi[0];
    })),
  };
  const full = markExam(e, right, ctx);
  assert.equal(full.mark, 10);
  assert.deepEqual(weakLessons(full), []);
  const empty = markExam(e, { choice: e.choice.map(() => null), fill: e.fill.map((q) => q.blanks.map(() => '')) }, ctx);
  assert.equal(empty.mark, 0);
  assert.ok(weakLessons(empty).includes(8));
  assert.ok(weakLessons(empty).every((l) => empty.lessons[l].of >= 0.5)); // a single 0.25 question isn't a lesson to revise
});

test('the bank: every choice has 4 options, every blank one gap, in both languages', () => {
  for (const q of bank.choice) {
    assert.equal(q.options.length, 4, q.id);
    for (const lang of ['vi', 'en']) {
      assert.ok(q.q[lang] && q.why[lang], `${q.id} ${lang}`);
      assert.ok(q.options.every((o) => o[lang]), `${q.id} ${lang}`);
    }
  }
  for (const b of bank.blanks) {
    for (const lang of ['vi', 'en']) {
      assert.equal(b.text[lang].split('___').length, 2, `${b.id} ${lang}`);
      assert.ok(b.answers[lang]?.length, `${b.id} ${lang}`);
    }
  }
});

test('every text the test uses exists in both languages', () => {
  const keys = new Set();
  const walk = (p) => {
    if (!p || typeof p !== 'object') return;
    if (typeof p.key === 'string' && p.key.includes('.')) keys.add(p.key); // reactions have a key too: a formula
    for (const v of Object.values(p)) if (typeof v === 'object') walk(v);
  };
  for (const seed of SEEDS) walk(exam(seed));
  for (const locale of [en, vi]) for (const key of keys) assert.ok(locale.messages[key], `${locale.locale} ${key}`);
});

test('marks are saved: best and the last five', () => {
  const progress = createProgress(memoryStorage());
  assert.equal(progress.examRecord('k8-hk1'), null);
  assert.equal(progress.recordExam('k8-hk1', 6.5), true);
  assert.equal(progress.recordExam('k8-hk1', 5), false);
  for (const m of [7, 8, 4, 9]) progress.recordExam('k8-hk1', m);
  assert.deepEqual(progress.examRecord('k8-hk1'), { best: 9, last: [9, 4, 8, 7, 5] });
});
