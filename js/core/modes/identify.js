// Identify mode: one cell lights up, the player types its symbol or name (SPEC Part H).
// The reverse of Locate: same table, pools, makeover and power-ups, plus an answer box.

import { shuffle, weightedSample } from '../random.js';
import { elementPool } from '../pools.js';
import { groupLabel, isFBlockRow } from '../elements.js';
import { checkElementName, checkElementSymbol } from '../chem/names.js';

const VARIANTS = ['symbol', 'name'];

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

export const identifyMode = {
  id: 'identify',
  ui: 'table',
  input: true, // the question card holds an answer box under the prompt
  timeSetting: 'IDENTIFY_TIME_SECONDS',

  options: [
    { id: 'symbol', default: true },
    { id: 'name', default: true },
  ],

  validateOptions(options = {}) {
    return VARIANTS.some((v) => options[v] ?? true) ? null : 'setup.error.noQuestionType';
  },

  maxQuestions({ elements, difficulty }) {
    return elementPool(difficulty, elements).length;
  },

  generateRound({ elements, difficulty, length, options = {}, weightOf = () => 1, rng = Math.random }) {
    const variants = VARIANTS.filter((v) => options[v] ?? true);
    const pool = elementPool(difficulty, elements);
    const count = length === 'all' ? pool.length : Math.min(length, pool.length);
    const chosen = weightedSample(pool, count, (el) => weightOf(`identify:${el.number}`), rng);
    return shuffle(chosen, rng).map((el, i) => ({
      id: `identify-${i}-${el.number}`,
      mode: 'identify',
      variant: variants[Math.floor(rng() * variants.length)],
      answer: el.number,
    }));
  },

  itemKey(q) {
    return `identify:${q.answer}`;
  },

  /** The cell to light up (SPEC §H3). */
  target(q) {
    return q.answer;
  },

  inputKind(q) {
    return q.variant === 'symbol' ? 'symbol' : 'elementName';
  },

  prompt(q, i18n) {
    return i18n.t(`identify.prompt.${q.variant}`);
  },

  /** response: { text } or { timeout: true } */
  check(q, response, { elements, i18n }) {
    if (response.timeout) return { correct: false, timeout: true, warnings: [], hints: [], typed: null, clicked: null };
    const text = response.text ?? '';
    const target = elements[q.answer - 1];
    const r = q.variant === 'symbol'
      ? checkElementSymbol(text, target, elements, (n) => i18n.elementNames(n))
      : checkElementName(text, target, elements, (n) => i18n.elementNames(n), i18n.chem?.spelling ?? {});
    // `clicked` marks another real element on the board, like a wrong click in Locate.
    return { correct: r.correct, timeout: false, warnings: r.warnings, hints: r.hints, typed: text, clicked: r.other };
  },

  /** Scan (SPEC §H6): first letter of the answer + the family. */
  hint(q, { elements, i18n }) {
    const el = elements[q.answer - 1];
    const word = q.variant === 'symbol' ? el.symbol : i18n.elementName(el.number);
    return { kind: 'text', lines: [i18n.t('identify.hint', { letter: word.charAt(0).toUpperCase(), family: i18n.t(`family.${el.family}`) })] };
  },

  answerText(q, { i18n, elements }) {
    const el = elements[q.answer - 1];
    return `${el.symbol} · ${i18n.elementName(el.number)}`;
  },

  /** Always explained (SPEC §H5): identity, position, symbol origin, and the element that was typed instead. */
  feedback(q, result, { i18n, elements }) {
    const el = elements[q.answer - 1];
    const d = describe(el, i18n);
    const lines = [{
      kind: result.correct ? 'correct' : 'wrong',
      text: i18n.t(result.correct ? 'feedback.correct' : result.timeout ? 'feedback.timeout' : 'feedback.wrong'),
    }];
    for (const w of result.warnings ?? []) lines.push({ kind: 'warning', text: i18n.t(w.key, w.params) });
    if (!result.correct) for (const h of result.hints ?? []) lines.push({ kind: 'hint', text: i18n.t(h.key, h.params) });

    const others = i18n.elementNames(el.number).slice(1).join(', ');
    const mass = el.massSchool !== null ? i18n.formatNumber(el.massSchool) : null;
    // Identity, other accepted names and the symbol's origin share one line, so the board keeps its room.
    const identity = [i18n.t(mass ? 'identify.identity' : 'identify.identityNoMass', { ...d, mass })];
    if (others) identity.push(i18n.t('identify.alsoCalled', { names: others }));
    if (el.symbolFrom) {
      const [word, lang] = el.symbolFrom;
      identity.push(i18n.t('identify.origin', { symbol: el.symbol, word, language: i18n.t(`identify.lang.${lang}`) }));
    }
    lines.push({ kind: 'answer', text: identity.join(' ') });
    lines.push({ kind: 'info', text: i18n.t(isFBlockRow(el) ? 'feedback.positionF' : 'feedback.position', d) });
    if (!result.correct && result.clicked) {
      const other = elements[result.clicked - 1];
      lines.push({ kind: 'clicked', text: i18n.t(isFBlockRow(other) ? 'identify.typedOtherF' : 'identify.typedOther', { ...describe(other, i18n), typed: result.typed.trim() }) });
    }
    return lines;
  },
};
