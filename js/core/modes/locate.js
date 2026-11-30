// Locate mode: "Where is Neon?" — the player clicks a cell (SPEC §2).
//
// Every mode exports the same shape (SPEC §11):
//   id, generateRound(options), check(question, response), itemKey(question),
//   prompt(question, i18n), feedback(question, result, ctx)

import { shuffle, pickWeighted, weightedSample } from '../random.js';
import { elementPool } from '../pools.js';
import { groupLabel, indexByNumber, isFBlockRow } from '../elements.js';

export const VARIANTS = ['byName', 'byNumber', 'byMass'];

/** Elements that may be asked by atomic mass in this pool (SPEC §4.3). */
export function massAskable(pool) {
  const counts = new Map();
  for (const el of pool) {
    if (el.massSchool !== null) counts.set(el.massSchool, (counts.get(el.massSchool) ?? 0) + 1);
  }
  return new Set(pool.filter((el) => el.massSchool !== null && counts.get(el.massSchool) === 1).map((el) => el.number));
}

function makeQuestion(el, variant, index) {
  const q = { id: `locate-${index}-${el.number}`, mode: 'locate', variant, answer: el.number };
  if (variant === 'byMass') q.mass = el.massSchool;
  return q;
}

export const locateMode = {
  id: 'locate',
  ui: 'table',
  timeSetting: 'QUESTION_TIME_SECONDS',

  /** Prompt variants the player can switch on/off in setup. Locked ones are always on. */
  options: [
    { id: 'byName', default: true, locked: true },
    { id: 'byMass', default: true },
    { id: 'byNumber', default: false },
  ],

  /** How many distinct questions a round can have at this difficulty. */
  maxQuestions({ elements, difficulty }) {
    return elementPool(difficulty, elements).length;
  },

  /**
   * @param {object} o
   * @param {Array}  o.elements      all 118 elements
   * @param {string} o.difficulty
   * @param {number|'all'} o.length
   * @param {object} o.variantMix    relative weights, e.g. { byName: 2, byNumber: 1, byMass: 1 }
   * @param {object} [o.options]     which optional variants are on, e.g. { byMass: true, byNumber: false }
   * @param {(itemKey: string) => number} [o.weightOf]  weighting for missed items
   * @param {() => number} [o.rng]
   */
  generateRound({ elements, difficulty, length, variantMix, options = {}, weightOf = () => 1, rng = Math.random }) {
    const enabledMix = {};
    for (const opt of this.options) {
      if (opt.locked || (options[opt.id] ?? opt.default)) enabledMix[opt.id] = variantMix[opt.id] ?? 1;
    }
    const pool = elementPool(difficulty, elements);
    const count = length === 'all' ? pool.length : Math.min(length, pool.length);
    const chosen = weightedSample(pool, count, (el) => weightOf(`locate:${el.number}`), rng);
    const massOk = massAskable(pool);
    return shuffle(chosen, rng).map((el, i) => {
      const mix = { ...enabledMix };
      if (!massOk.has(el.number)) delete mix.byMass;
      return makeQuestion(el, pickWeighted(mix, rng), i);
    });
  },

  /** response: { clicked: elementNumber } or { timeout: true } */
  check(question, response) {
    if (response.timeout) return { correct: false, timeout: true, clicked: null };
    return { correct: response.clicked === question.answer, timeout: false, clicked: response.clicked };
  },

  itemKey(question) {
    return `locate:${question.answer}`;
  },

  /** Scan power-up (SPEC §D5): light up the answer's period row (or f-block row). */
  hint(question, { elements }) {
    const el = elements[question.answer - 1];
    return { kind: 'row', period: el.period, fRow: el.fRow ?? null };
  },

  /** The correct answer as text (results screen). */
  answerText(question, { i18n, elements }) {
    const el = elements[question.answer - 1];
    return `${i18n.elementName(el.number)} (${el.symbol})`;
  },

  prompt(question, i18n) {
    switch (question.variant) {
      case 'byName':
        return i18n.t('locate.byName', { element: i18n.elementName(question.answer) });
      case 'byNumber':
        return i18n.t('locate.byNumber', { number: question.answer });
      case 'byMass':
        return i18n.t('locate.byMass', { mass: i18n.formatNumber(question.mass) });
      default:
        throw new Error(`Unknown locate variant: ${question.variant}`);
    }
  },

  /** Lines of feedback text shown after answering (SPEC §5). */
  feedback(question, result, { i18n, elements }) {
    const byNumber = indexByNumber(elements);
    const answer = byNumber.get(question.answer);
    const lines = [];
    lines.push({
      kind: result.correct ? 'correct' : 'wrong',
      text: i18n.t(result.correct ? 'feedback.correct' : result.timeout ? 'feedback.timeout' : 'feedback.wrong'),
    });
    if (question.variant === 'byNumber') {
      lines.push({ kind: 'info', text: i18n.t('feedback.identityNumber', describe(answer, i18n)) });
    } else if (question.variant === 'byMass') {
      lines.push({ kind: 'info', text: i18n.t('feedback.identityMass', { ...describe(answer, i18n), mass: i18n.formatNumber(question.mass) }) });
    }
    lines.push({ kind: 'info', text: i18n.t(isFBlockRow(answer) ? 'feedback.positionF' : 'feedback.position', describe(answer, i18n)) });
    if (!result.correct && result.clicked !== null) {
      const clicked = byNumber.get(result.clicked);
      lines.push({ kind: 'clicked', text: i18n.t(isFBlockRow(clicked) ? 'feedback.clickedF' : 'feedback.clicked', describe(clicked, i18n)) });
    }
    return lines;
  },
};

function describe(el, i18n) {
  return {
    name: i18n.elementName(el.number),
    symbol: el.symbol,
    number: el.number,
    group: el.group,
    groupLabel: groupLabel(el.group),
    period: el.period,
    family: i18n.t(`family.${el.family}`),
  };
}
