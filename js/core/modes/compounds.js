// Compounds mode: names & formulas, reaction products (SPEC Part B), balancing (Part F) and classification (Part G).
// Same shape as every mode (SPEC §11). Needs ctx.chem (from buildChem) and ctx.i18n.

import { weightedSample } from '../random.js';
import { atomCounts, display, displayIon, checkFormula } from '../chem/formula.js';
import { compoundNames, checkName } from '../chem/names.js';
import { checkProducts, isNoReactionAnswer, metalHints } from '../chem/products.js';
import { breakdown } from '../chem/explain.js';
import { equationText, REACTION_TYPES, NEW_REACTION_TYPES, levelIndex } from '../chem/chem.js';
import { checkIon, chargeText, valenceOf } from '../chem/ion.js';
import {
  MOLE_KINDS, UNITS, MOLAR_VOLUME, amountsFor, checkAmount, massParts, massTable, molarMass, partText, quantities, usesMass, usesVolume,
} from '../chem/moles.js';
import { isSoluble, solubilityRule, SLIGHTLY_SOLUBLE, DECOMPOSES_IN_WATER } from '../chem/solubility.js';
import {
  checkCoefficients, atomTotals, termsText, equationSegments, equationWith, startTip, sharedGroups, scanCoefficient, speciesOf,
} from '../chem/balance.js';

const NAME_CATEGORIES = ['oxide', 'acid', 'base', 'salt'];
const DIRECTIONS = ['toFormula', 'toName'];
// Anions (SPEC Part K): acid radicals, OH⁻ and O²⁻. Valence and Which acid? are extra directions for them.
const ANION = 'cat.anion';
const ANION_DIRECTIONS = ['valence', 'whichAcid'];
const VALENCES = ['I', 'II', 'III'];

/** The acid a radical comes from: SO₄²⁻ → H₂SO₄, HSO₄⁻ → H₂SO₄ (one H⁺ less), H₂PO₄⁻ → H₃PO₄. OH⁻, O²⁻ → null. */
export function parentAcid(chem, ion) {
  const acidOf = (anionId) => [...chem.species.values()].find((s) => s.kind === 'acid' && s.ions[1].ion.id === anionId) ?? null;
  const direct = acidOf(ion.id);
  if (direct) return { acid: direct, partial: false };
  const core = ion.formula.replace(/^H\d?(?=[A-Z])/, '');
  if (core === ion.formula) return null;
  const coreIon = [...chem.anions.values()].find((a) => a.formula === core);
  const acid = coreIon && acidOf(coreIon.id);
  return acid ? { acid, partial: true } : null;
}

function anionsFor(chem, difficulty) {
  return [...chem.anions.values()].filter((a) => levelIndex(a.level) <= levelIndex(difficulty));
}

const catOption = (c) => `cat.${c}`;
const rxOption = (t) => `rx.${t}`;
const dirOption = (d) => `dir.${d}`;
const BALANCE = 'rx.balance';
const METAL_TYPES = ['metalAcid', 'metalSalt'];

// "No reaction" questions get half a share, so guessing "no reaction" doesn't pay (SPEC §J9).
const GROUP_WEIGHT = { none: 0.5 };

/** Each group (normal, very reactive, oxidising, no reaction) gets its share of a bucket, whatever its size (SPEC §J3). */
function spreadGroups(items) {
  const counts = {};
  for (const it of items) counts[it.group] = (counts[it.group] ?? 0) + 1;
  for (const it of items) it.share = (GROUP_WEIGHT[it.group] ?? 1) / counts[it.group];
  return items;
}

// Classification (SPEC Part G): button questions. Yes/No puts No on the left (§G10).
export const CLASSIFY = {
  compoundType: ['oxide', 'acid', 'base', 'salt'],
  oxideType: ['acidic', 'basic', 'amphoteric', 'neutral'],
  solubility: ['soluble', 'insoluble'],
  react: ['no', 'yes'],
};
const CLASSIFY_KINDS = Object.keys(CLASSIFY);
const clOption = (k) => `cl.${k}`;

/** Weights so every answer (and every group inside an answer) comes up equally often (SPEC §G4). */
function spreadEvenly(items, groupOf = (it) => it.answer) {
  const answers = new Map();
  for (const it of items) {
    const groups = answers.get(it.answer) ?? new Map();
    groups.set(groupOf(it), (groups.get(groupOf(it)) ?? 0) + 1);
    answers.set(it.answer, groups);
  }
  for (const it of items) {
    const groups = answers.get(it.answer);
    it.share = 1 / (answers.size * groups.size * groups.get(groupOf(it)));
  }
  return items;
}

function classifyItems(kind, chem, difficulty) {
  const item = (subject, answer, extra = {}) => ({ category: `cl.${kind}`, type: 'classify', kind, subject, answer, ...extra });
  switch (kind) {
    case 'compoundType':
      return spreadEvenly(NAME_CATEGORIES.flatMap((cat) => chem.compoundsFor(cat, difficulty).map((c) => item(c.formula, cat))));
    case 'oxideType':
      return spreadEvenly(chem.compoundsFor('oxide', difficulty).map((c) => item(c.formula, c.oxideType)));
    case 'solubility':
      return spreadEvenly(['base', 'salt'].flatMap((cat) => chem.compoundsFor(cat, difficulty))
        .filter((c) => !DECOMPOSES_IN_WATER.includes(c.formula))
        .map((c) => item(c.formula, isSoluble(c.ions[0].ion.id, c.ions[1].ion.id) ? 'soluble' : 'insoluble')));
    case 'react':
      return spreadEvenly(chem.reactPairsFor(difficulty).map((p) => item(p.id, p.reacts ? 'yes' : 'no', { pairType: p.pairType })), (it) => it.pairType);
    default:
      return [];
  }
}

// Mole calculations (SPEC Part N): option → the kinds of question it asks.
const MOLES = {
  massToMoles: ['massToMoles'],
  molesToMass: ['molesToMass'],
  volumeToMoles: ['volumeToMoles'],
  molesToVolume: ['molesToVolume'],
  massVolume: ['massToVolume', 'volumeToMass'], // two steps, Hard only (§N10)
};
const molOption = (k) => `mol.${k}`;

function moleItems(option, chem, difficulty) {
  if (option === 'massVolume' && difficulty !== 'hard') return [];
  const item = (kind, subject, extra) => ({ category: molOption(option), type: 'moles', kind, subject, ...extra });
  if (usesVolume(MOLES[option][0])) {
    // Few gases, so the same gas may come back with another amount.
    return MOLES[option].flatMap((kind) => chem.gasesFor(difficulty).flatMap((f) =>
      amountsFor(difficulty).map((n) => item(kind, f, { n, unique: `volume:${f}:${n}` }))));
  }
  // Same share for oxides, acids, bases, salts and simple substances; the amount is drawn when the question is made.
  const groups = [...NAME_CATEGORIES.map((c) => chem.compoundsFor(c, difficulty)), chem.simpleFor(difficulty)];
  return groups.flatMap((list) => list.map((c) => item(MOLES[option][0], c.formula, { unique: `mass:${c.formula}`, share: 1 / list.length })));
}

function enabled(options, id, fallback) {
  return options[id] ?? fallback;
}

/** All possible questions for the chosen categories, grouped by category. */
function buckets({ chem, difficulty, options }) {
  const opts = withDefaults(options);
  const out = [];
  const directions = DIRECTIONS.filter((d) => opts[dirOption(d)]);
  for (const cat of NAME_CATEGORIES) {
    if (!opts[catOption(cat)] || !directions.length) continue;
    const items = chem.compoundsFor(cat, difficulty)
      .flatMap((c) => directions.map((type) => ({ category: cat, type, subject: c.formula })));
    if (items.length) out.push(items);
  }
  if (opts[ANION]) {
    const dirs = [...directions, ...ANION_DIRECTIONS.filter((d) => opts[dirOption(d)])];
    const items = anionsFor(chem, difficulty).flatMap((ion) => dirs
      .filter((dir) => dir !== 'whichAcid' || parentAcid(chem, ion)) // OH⁻ and O²⁻ come from no acid
      .map((dir) => ({ category: 'anion', type: 'anion', dir, subject: ion.id })));
    if (items.length) out.push(items);
  }
  for (const rx of REACTION_TYPES) {
    if (!opts[rxOption(rx)]) continue;
    const metal = METAL_TYPES.includes(rx);
    const allowNone = metal && difficulty === 'hard'; // "no reaction" typing questions: Hard only (SPEC §J9)
    const reactions = [...chem.reactionsFor(rx, difficulty), ...(allowNone ? chem.nonReactions.filter((n) => n.type === rx) : [])];
    const items = reactions.map((r) => ({ category: `rx.${rx}`, type: 'products', subject: r.id, group: r.group, ...(allowNone && { allowNone }) }));
    if (metal) spreadGroups(items);
    if (items.length) out.push(items);
  }
  for (const kind of CLASSIFY_KINDS) {
    if (!opts[clOption(kind)]) continue;
    const items = classifyItems(kind, chem, difficulty);
    if (items.length) out.push(items);
  }
  for (const option of Object.keys(MOLES)) {
    if (!opts[molOption(option)]) continue;
    const items = moleItems(option, chem, difficulty);
    if (items.length) out.push(items);
  }
  if (opts[BALANCE]) {
    // Every reaction type, whether or not it is ticked; equations where every coefficient is 1 have nothing to balance.
    const items = REACTION_TYPES.flatMap((rx) => chem.reactionsFor(rx, difficulty))
      .filter((r) => r.coefficients.some((c) => c > 1))
      .map((r) => ({ category: 'balance', type: 'balance', subject: r.id, rxType: r.type }));
    // Spread evenly across reaction types (SPEC §F2): each type gets the same total weight.
    const perType = {};
    for (const it of items) perType[it.rxType] = (perType[it.rxType] ?? 0) + 1;
    for (const it of items) it.share = 1 / perType[it.rxType];
    if (items.length) out.push(items);
  }
  return out;
}

const OPTIONS = [
  ...NAME_CATEGORIES.map((c) => ({ id: catOption(c), group: 'names', default: true })),
  { id: ANION, group: 'names', default: false }, // off by default, so saved setups don't change
  ...DIRECTIONS.map((d) => ({ id: dirOption(d), group: 'directions', default: true })),
  { id: dirOption('valence'), group: 'directions', default: true },
  { id: dirOption('whichAcid'), group: 'directions', default: false },
  ...CLASSIFY_KINDS.map((k) => ({ id: clOption(k), group: 'classify', default: false })),
  ...Object.keys(MOLES).map((k) => ({ id: molOption(k), group: 'moles', default: false, isNew: true })),
  ...REACTION_TYPES.map((t) => ({ id: rxOption(t), group: 'reactions', default: false, isNew: NEW_REACTION_TYPES.includes(t) })),
  { id: BALANCE, group: 'reactions', default: false },
];

function withDefaults(options = {}) {
  return Object.fromEntries(OPTIONS.map((o) => [o.id, enabled(options, o.id, o.default)]));
}

function reactionOf(chem, id) {
  return chem.reactions.find((r) => r.id === id) ?? chem.nonReactions?.find((r) => r.id === id);
}

export const compoundsMode = {
  id: 'compounds',
  ui: 'text',
  timeSetting: 'COMPOUND_TIME_SECONDS',
  difficulties: ['easy', 'medium', 'hard'],
  roundLengths: [10, 20],
  options: OPTIONS,

  /** Error message key when the switches can't make a round, else null. */
  validateOptions(options) {
    const o = withDefaults(options);
    const anyNames = NAME_CATEGORIES.some((c) => o[catOption(c)]);
    const anyRx = REACTION_TYPES.some((t) => o[rxOption(t)]) || o[BALANCE];
    const anyClassify = CLASSIFY_KINDS.some((k) => o[clOption(k)]);
    const anyMoles = Object.keys(MOLES).some((k) => o[molOption(k)]);
    if (!anyNames && !o[ANION] && !anyRx && !anyClassify && !anyMoles) return 'setup.error.noCategory';
    if (anyNames && !DIRECTIONS.some((d) => o[dirOption(d)])) return 'setup.error.noDirection';
    if (o[ANION] && ![...DIRECTIONS, ...ANION_DIRECTIONS].some((d) => o[dirOption(d)])) return 'setup.error.noDirection';
    return null;
  },

  /** Option groups that should be shown, given the current switches. */
  visibleGroups(options) {
    const o = withDefaults(options);
    const groups = ['names', 'classify', 'moles', 'reactions'];
    if (NAME_CATEGORIES.some((c) => o[catOption(c)]) || o[ANION]) groups.splice(1, 0, 'directions');
    return groups;
  },

  maxQuestions({ chem, difficulty, options }) {
    return buckets({ chem, difficulty, options }).reduce((n, b) => n + b.length, 0);
  },

  generateRound({ chem, difficulty, length, options, weightOf = () => 1, rng = Math.random }) {
    let pools = buckets({ chem, difficulty, options });
    const count = Math.min(length === 'all' ? Infinity : length, pools.reduce((n, b) => n + b.length, 0));
    const questions = [];
    while (questions.length < count && pools.length) {
      // Pick a category evenly, then a question in it (missed ones weigh more).
      const bucket = pools[Math.floor(rng() * pools.length)];
      const [item] = weightedSample(bucket, 1, (it) => weightOf(this.itemKey(it)) * (it.share ?? 1), rng);
      const { share, unique, ...question } = item;
      if (item.type === 'moles' && item.n === undefined) {
        const amounts = amountsFor(difficulty);
        question.n = amounts[Math.floor(rng() * amounts.length)];
      }
      questions.push({ id: `compounds-${questions.length}-${item.type}-${item.subject}`, mode: 'compounds', ...question });
      // Never ask the same compound/reaction twice in a round.
      const key = (it) => it.unique ?? it.subject;
      pools = pools.map((b) => b.filter((it) => key(it) !== key(item))).filter((b) => b.length);
    }
    return questions;
  },

  itemKey(q) {
    if (q.type === 'anion') return `compounds:anion.${q.dir}:${q.subject}`;
    if (q.type === 'moles') return `compounds:moles.${q.kind}:${q.subject}`;
    return `compounds:${q.type}:${q.subject}`;
  },

  /** Timer length for this question: Balancing gets longer (SPEC §F2). */
  timeSettingFor(q) {
    if (q.type === 'balance') return 'BALANCE_TIME_SECONDS';
    if (q.type === 'moles') return 'MOLE_TIME_SECONDS';
    if (q.type === 'classify' || (q.type === 'anion' && q.dir === 'valence')) return 'CLASSIFY_TIME_SECONDS';
    return 'COMPOUND_TIME_SECONDS';
  },

  /** No Second chance on two-button questions: the second try would be a free answer (SPEC §G6). */
  retryAllowed(q) {
    if (q.type === 'anion') return true; // valence has 3 buttons (SPEC §K7)
    return !(q.type === 'classify' && CLASSIFY[q.kind].length < 3);
  },

  /** What the answer box should look like: 'formula' (with subscript preview), 'name', 'products' or 'coefficients'. */
  inputKind(q) {
    if (q.type === 'anion') return { toName: 'name', toFormula: 'ion', valence: 'choice', whichAcid: 'formula' }[q.dir];
    if (q.type === 'products' && q.allowNone) return 'productsOrNone';
    return { toFormula: 'formula', toName: 'name', products: 'products', balance: 'coefficients', classify: 'choice', moles: 'number' }[q.type];
  },

  /** Formulas for the coefficient boxes (Balancing). */
  inputData(q, ctx) {
    if (q.type === 'anion' && q.dir === 'valence') return { choices: VALENCES.map((v) => ({ id: v, label: v })) };
    if (q.type === 'anion' && q.dir === 'toFormula') return { ions: [...ctx.chem.anions.values()].map((a) => a.formula) };
    if (q.type === 'classify') return { choices: CLASSIFY[q.kind].map((id) => ({ id, label: ctx.i18n.t(`compounds.choice.${q.kind}.${id}`) })) };
    if (q.type === 'moles') return { unit: UNITS[MOLE_KINDS[q.kind].asked] };
    if (q.type !== 'balance') return null;
    const r = reactionOf(ctx.chem, q.subject);
    return { formulas: speciesOf(r), reactants: r.reactants.length };
  },

  /** A line under the question: the atomic masses a mole calculation needs (SPEC §N4). */
  promptNote(q, { i18n, elements }) {
    if (q.type !== 'moles' || !usesMass(q.kind)) return null;
    const masses = massTable(elements);
    const list = Object.keys(atomCounts(q.subject)).map((el) => `${el} = ${i18n.formatExact(masses.get(el))}`).join(', ');
    return i18n.t('compounds.mole.given', { masses: list });
  },

  categoryLabel(q, i18n) {
    return i18n.t(`compounds.category.${q.category}`);
  },

  prompt(q, i18n, ctx) {
    if (q.type === 'balance') return i18n.t('compounds.prompt.balance');
    if (q.type === 'moles') {
      return i18n.t(`compounds.prompt.moles.${q.kind}`, { amount: amountText(q, MOLE_KINDS[q.kind].given, ctx), formula: display(q.subject) });
    }
    if (q.type === 'anion') {
      const ion = ctx.chem.anions.get(q.subject);
      return i18n.t(`compounds.prompt.anion.${q.dir}`, {
        ion: displayIon(ion.formula, ion.charge), group: display(ion.formula), name: anionName(ion, ctx),
      });
    }
    if (q.type === 'classify') {
      if (q.kind === 'react') return i18n.t('compounds.prompt.react', { reactants: pairOf(ctx.chem, q.subject).reactants.map(display).join(' + ') });
      return i18n.t(`compounds.prompt.${q.kind}`, { formula: display(q.subject) });
    }
    if (q.type === 'products') {
      const r = reactionOf(ctx.chem, q.subject);
      return i18n.t('compounds.prompt.products', { reactants: reactantsText(r, i18n) });
    }
    const compound = ctx.chem.get(q.subject);
    if (q.type === 'toFormula') {
      return i18n.t('compounds.prompt.toFormula', { name: compoundNames(compound, i18n.chem, ctx.elementName).display });
    }
    return i18n.t('compounds.prompt.toName', { formula: display(compound.formula) });
  },

  /** response: { text } or { timeout: true } */
  check(q, response, ctx) {
    if (response.timeout) return { correct: false, timeout: true, warnings: [], hints: [], typed: null };
    if (q.type === 'anion') return checkAnion(q, response, ctx);
    if (q.type === 'moles') {
      const c = checkAmount(response.text ?? '', q, massTable(ctx.elements));
      return {
        correct: c.correct, timeout: false, typed: response.text,
        warnings: c.rounded ? [{ key: 'check.mole.rounded', params: { value: compoundsMode.answerText(q, ctx) } }] : [],
        hints: c.hint ? [c.hint] : [],
        hintsOnRetry: true, // these hints never contain M or the answer (§N5)
      };
    }
    if (q.type === 'classify') {
      const correct = response.choice === q.answer;
      return { correct, timeout: false, warnings: [], hints: [], choice: response.choice, typed: correct ? null : ctx.i18n.t(`compounds.choice.${q.kind}.${response.choice}`) };
    }
    if (q.type === 'balance') {
      const r = reactionOf(ctx.chem, q.subject);
      const c = checkCoefficients(r, response.coefficients);
      const hints = c.invalid ? [{ key: 'check.coefMin' }]
        : c.notLowest ? [{ key: 'check.divide', params: { n: c.notLowest } }]
          : (c.unbalanced ?? []).map((u) => ({ key: 'check.unbalanced', params: u }));
      return { correct: c.correct, timeout: false, warnings: [], hints, typed: c.coefs ? equationWith(r, c.coefs) : null, coefficients: response.coefficients };
    }
    const text = response.text ?? '';
    let r;
    if (q.type === 'products') {
      const reaction = reactionOf(ctx.chem, q.subject);
      const saysNone = isNoReactionAnswer(text, ctx.i18n.t('compounds.noReactionWords').split('|'));
      if (reaction.none) {
        return { correct: saysNone, timeout: false, warnings: [], hints: [], typed: text };
      }
      r = checkProducts(text, reaction, ctx.chem);
      if (METAL_TYPES.includes(reaction.type) && !r.correct) r.hints = [...metalHints(text, reaction, ctx.chem), ...r.hints];
      if (saysNone) r.hints = [{ key: 'check.doesReact' }];
    } else {
      const compound = ctx.chem.get(q.subject);
      const single = q.type === 'toFormula'
        ? checkFormula(text, compound)
        : checkName(text, compound, ctx.i18n.chem, ctx.elementName);
      r = { ...single, hints: single.hint ? [single.hint] : [] };
    }
    return { correct: r.correct, timeout: false, warnings: r.warnings, hints: r.hints, typed: text };
  },

  /** Scan power-up (SPEC §D5): text that narrows the answer down without giving it away. */
  hint(q, { chem, i18n, elements, rng = Math.random }) {
    if (q.type === 'moles') {
      const lines = [i18n.t(`hint.mole.${q.kind}`, { vm: i18n.formatExact(MOLAR_VOLUME) })];
      if (usesMass(q.kind)) lines.push(i18n.t('hint.mole.molarMass', { formula: display(q.subject), M: i18n.formatExact(molarMass(q.subject, massTable(elements))) }));
      return { kind: 'text', lines };
    }
    if (q.type === 'classify') return classifyHint(q, chem, i18n, rng);
    if (q.type === 'anion') return anionHint(q, chem, i18n, rng);
    if (q.type === 'balance') {
      const r = reactionOf(chem, q.subject);
      const { index, value } = scanCoefficient(r);
      return { kind: 'coef', index, value, lines: [i18n.t('hint.balance', { formula: display(speciesOf(r)[index]), value })] };
    }
    if (q.type === 'products' && METAL_TYPES.includes(reactionOf(chem, q.subject).type)) {
      // No product count here: on Hard it would give away the "no reaction" questions.
      const r = reactionOf(chem, q.subject);
      const key = r.oxidising ? 'hint.rx.metalAcidOx' : r.group === 'veryReactive' && r.type === 'metalSalt' ? 'hint.rx.metalSaltWater' : `hint.rx.${r.type}`;
      return { kind: 'text', lines: [i18n.t(key), i18n.t('hint.rx.series')] };
    }
    if (q.type === 'products') {
      const r = reactionOf(chem, q.subject);
      const rule = r.type === 'oxideWater' ? `hint.rx.oxideWater.${r.oxideType}` : `hint.rx.${r.type}`;
      return { kind: 'text', lines: [i18n.t(rule), i18n.t('hint.productCount', { count: r.products.length })] };
    }
    const compound = chem.get(q.subject);
    if (compound.kind === 'molecular') {
      const atoms = compound.atoms.map(([el, n]) => `${el} ×${n}`).join(', ');
      return { kind: 'text', lines: [i18n.t(q.type === 'toName' ? 'hint.prefixes' : 'hint.atoms', { atoms })] };
    }
    const ions = compound.ions.map(({ ion }) => displayIon(ion.formula, ion.charge)).join(' + ');
    return { kind: 'text', lines: [i18n.t(q.type === 'toName' ? 'hint.nameIons' : 'hint.ions', { ions })] };
  },

  /** The correct answer as text (results screen). */
  answerText(q, ctx) {
    if (q.type === 'balance') return equationText(reactionOf(ctx.chem, q.subject));
    if (q.type === 'classify') return ctx.i18n.t(`compounds.choice.${q.kind}.${q.answer}`);
    if (q.type === 'anion') return anionAnswer(q, ctx);
    if (q.type === 'moles') return amountText(q, MOLE_KINDS[q.kind].asked, ctx);
    if (q.type === 'products') {
      const r = reactionOf(ctx.chem, q.subject);
      return r.none ? ctx.i18n.t('compounds.answer.noReactionShort') : r.products.map(display).join(' + ');
    }
    const compound = ctx.chem.get(q.subject);
    return q.type === 'toFormula' ? display(compound.formula) : compoundNames(compound, ctx.i18n.chem, ctx.elementName).display;
  },

  /** Feedback lines, always with an explanation (SPEC §B6a). */
  feedback(q, result, ctx) {
    const { i18n, chem, elementName } = ctx;
    const lines = [{
      kind: result.correct ? 'correct' : 'wrong',
      text: i18n.t(result.correct ? 'feedback.correct' : result.timeout ? 'feedback.timeout' : 'feedback.wrong'),
    }];
    for (const w of result.warnings ?? []) lines.push({ kind: 'warning', text: i18n.t(w.key, w.params) });
    if (!result.correct) for (const h of result.hints ?? []) lines.push({ kind: 'hint', text: i18n.t(h.key, h.params) });

    if (q.type === 'moles') {
      lines.push(moleSolution(q, ctx));
      return lines;
    }

    if (q.type === 'anion') {
      lines.push(...anionExplanation(q, ctx));
      return lines;
    }

    if (q.type === 'classify') {
      lines.push({ kind: 'answer', text: i18n.t('compounds.answer.classify', { question: compoundsMode.prompt(q, i18n, ctx), answer: compoundsMode.answerText(q, ctx) }) });
      lines.push(...classifyExplanation(q, ctx));
      return lines;
    }

    if (q.type === 'balance') {
      const r = reactionOf(chem, q.subject);
      lines.push({ kind: 'info', text: reactionRule(r, ctx) });
      lines.push(balanceBlock(r, ctx));
      return lines;
    }

    if (q.type === 'products') {
      const r = reactionOf(chem, q.subject);
      if (r.none) {
        lines.push({ kind: 'answer', text: i18n.t('compounds.answer.noReaction') });
        lines.push({ kind: 'info', text: reactionRule(r, ctx) });
        lines.push(seriesBlock(r, ctx));
        return lines;
      }
      lines.push({ kind: 'answer', text: i18n.t('compounds.answer.products', { products: r.products.map(display).join(' + ') }) });
      lines.push({ kind: 'info', text: reactionRule(r, ctx) });
      if (METAL_TYPES.includes(r.type)) lines.push(seriesBlock(r, ctx));
      lines.push({ kind: 'equation', text: equationText(r) });
      for (const f of r.products) {
        const b = breakdown(chem.get(f), { i18n, elementName });
        if (b) lines.push(b);
      }
      return lines;
    }

    const compound = chem.get(q.subject);
    const name = compoundNames(compound, i18n.chem, elementName).display;
    lines.push({ kind: 'answer', text: i18n.t('compounds.answer.compound', { name, formula: display(compound.formula) }) });
    const b = breakdown(compound, { i18n, elementName });
    if (b) lines.push(b);
    return lines;
  },
};

// ---------- Mole calculations (SPEC Part N) ----------

/** "11.7 g", "0,2 mol": one of a question's quantities. `what`: 'n' | 'm' | 'V' */
function amountText(q, what, { i18n, elements }) {
  const values = quantities(q.n, molarMass(q.subject, massTable(elements)));
  return `${i18n.formatExact(values[what])} ${UNITS[what]}`;
}

/** The worked solution (§N6): the molar mass split into coloured parts, then each step with its numbers. */
function moleSolution(q, ctx) {
  const { i18n, chem, elements } = ctx;
  const fmt = (x) => i18n.formatExact(x);
  const masses = massTable(elements);
  const M = molarMass(q.subject, masses);
  const values = quantities(q.n, M);
  const { given, asked } = MOLE_KINDS[q.kind];
  const factor = { m: { name: 'M', value: M }, V: { name: fmt(MOLAR_VOLUME), value: MOLAR_VOLUME } };
  const steps = [];
  const step = (left, formula, numbers, what) => steps.push({ formula: `${left} = ${formula}`, numbers, result: `${fmt(values[what])} ${UNITS[what]}` });
  if (given !== 'n') step('n', `${given} / ${factor[given].name}`, `${fmt(values[given])} / ${fmt(factor[given].value)}`, 'n');
  if (asked !== 'n') step(asked, `n × ${factor[asked].name}`, `${fmt(values.n)} × ${fmt(factor[asked].value)}`, asked);

  const parts = usesMass(q.kind) ? massParts(q.subject, chem.get(q.subject)) : null;
  return {
    kind: 'moles',
    parts: parts?.map((p, i) => ({ text: p.text, mass: partText(p, masses, fmt), tone: (i % 2) + 1 })) ?? null,
    molarMass: parts ? `${fmt(M)} g/mol` : null,
    // "= 58.5 g/mol" only when there is something to add up (M(Fe) = 56 needs no sum).
    single: parts?.length === 1 && parts[0].count === 1,
    steps,
    notes: usesVolume(q.kind) ? [i18n.t(usesMass(q.kind) ? 'explain.mole.volume' : 'explain.mole.volumeOnly', { vm: fmt(MOLAR_VOLUME) })] : [],
  };
}

// ---------- Anions (SPEC Part K) ----------

function anionName(ion, { i18n, chem, elementName }) {
  return compoundNames({ kind: 'anion', ion, formula: ion.formula }, i18n.chem, elementName).display;
}

function checkAnion(q, response, ctx) {
  const ion = ctx.chem.anions.get(q.subject);
  const timeout = { correct: false, timeout: true, warnings: [], hints: [], typed: null };
  if (response.timeout) return timeout;
  if (q.dir === 'valence') {
    const correct = response.choice === valenceOf(ion);
    return { correct, timeout: false, warnings: [], hints: [], choice: response.choice, typed: correct ? null : response.choice };
  }
  const text = response.text ?? '';
  let r;
  if (q.dir === 'toName') {
    r = checkName(text, { kind: 'anion', ion, formula: ion.formula }, ctx.i18n.chem, ctx.elementName);
  } else if (q.dir === 'toFormula') {
    r = checkIon(text, ion, [...ctx.chem.anions.values()]);
  } else {
    r = checkFormula(text, parentAcid(ctx.chem, ion).acid);
  }
  return { correct: r.correct, timeout: false, warnings: r.warnings, hints: r.hint ? [r.hint] : [], typed: text };
}

function anionAnswer(q, ctx) {
  const ion = ctx.chem.anions.get(q.subject);
  switch (q.dir) {
    case 'toName': return anionName(ion, ctx);
    case 'toFormula': return displayIon(ion.formula, ion.charge);
    case 'valence': return valenceOf(ion);
    default: return display(parentAcid(ctx.chem, ion).acid.formula);
  }
}

/** Scan (SPEC §K7). */
function anionHint(q, chem, i18n, rng) {
  const ion = chem.anions.get(q.subject);
  const parent = parentAcid(chem, ion);
  switch (q.dir) {
    case 'toName':
      return { kind: 'text', lines: [parent ? i18n.t('hint.anion.fromAcid', { acid: display(parent.acid.formula) }) : i18n.t(`hint.anion.${ion.id === 'OH^-' ? 'hydroxide' : 'oxide'}`)] };
    case 'toFormula':
      return { kind: 'text', lines: [i18n.t('hint.anion.charge', { charge: chargeText(ion.charge) })] };
    case 'valence': {
      const wrong = VALENCES.filter((v) => v !== valenceOf(ion));
      return { kind: 'eliminate', remove: [wrong[Math.floor(rng() * wrong.length)]], lines: [i18n.t('hint.eliminateOne')] };
    }
    default: {
      const h = parent.acid.ions[0].count;
      return { kind: 'text', lines: [i18n.t('hint.anion.hydrogens', { count: h })] };
    }
  }
}

/** Always shown (SPEC §K6): identity, where it comes from, the naming rule and an example compound. */
function anionExplanation(q, ctx) {
  const { i18n, chem } = ctx;
  const ion = chem.anions.get(q.subject);
  const shown = displayIon(ion.formula, ion.charge);
  let name = anionName(ion, ctx);
  const old = i18n.chem.old?.[ion.id]?.[0];
  if (i18n.locale === 'vi' && old) name = `${name} (${old})`;
  const lines = [{ kind: 'answer', text: i18n.t('explain.anion.identity', { ion: shown, name, charge: chargeText(ion.charge), valence: valenceOf(ion) }) }];

  const parent = parentAcid(chem, ion);
  if (parent) {
    const acid = display(parent.acid.formula);
    lines.push({ kind: 'info', text: parent.partial
      ? i18n.t('explain.anion.fromAcidPartial', { ion: shown, acid, charge: chargeText(ion.charge), valence: valenceOf(ion) })
      : i18n.t('explain.anion.fromAcid', { acid, count: -ion.charge, charge: chargeText(ion.charge), valence: valenceOf(ion) }) });
    if (ion.acidRule) {
      lines.push({ kind: 'info', text: i18n.t(`explain.acid.${ion.acidRule}`, {
        anion: anionName(ion, ctx), acid: compoundNames(parent.acid, i18n.chem, ctx.elementName).display,
      }) });
    }
  } else {
    lines.push({ kind: 'info', text: i18n.t(ion.id === 'OH^-' ? 'explain.anion.hydroxide' : 'explain.anion.oxide') });
  }

  // An example compound with this anion, so it's seen in use: the sodium one if there is one.
  const example = [...chem.species.values()].find((s) => s.kind === 'ionic' && s.ions[1].ion.id === ion.id && s.ions[0].ion.id === 'Na^+')
    ?? [...chem.species.values()].find((s) => s.kind === 'ionic' && s.ions[1].ion.id === ion.id);
  if (example) {
    lines.push({ kind: 'info', text: i18n.t('explain.anion.example', {
      formula: display(example.formula), name: compoundNames(example, i18n.chem, ctx.elementName).display,
    }) });
  }
  return lines;
}

function pairOf(chem, id) {
  return chem.reactPairs.find((p) => p.id === id);
}

/** Scan (SPEC §G6): 4 buttons → two wrong ones go; 2 buttons → the rule to apply. */
function classifyHint(q, chem, i18n, rng) {
  const choices = CLASSIFY[q.kind];
  if (choices.length > 2) {
    const wrong = choices.filter((c) => c !== q.answer);
    const keep = wrong[Math.floor(rng() * wrong.length)];
    return { kind: 'eliminate', remove: wrong.filter((c) => c !== keep), lines: [i18n.t('hint.eliminate')] };
  }
  if (q.kind === 'solubility') {
    const anion = chem.get(q.subject).ions[1].ion;
    return { kind: 'text', lines: [i18n.t('hint.solubility', { anion: displayIon(anion.formula, anion.charge) })] };
  }
  const p = pairOf(chem, q.subject);
  return { kind: 'text', lines: [i18n.t('hint.react', { products: p.products.map(display).join(' + ') })] };
}

const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Why the answer is right (SPEC §G5): always shown. */
function classifyExplanation(q, ctx) {
  const { i18n, chem, elementName } = ctx;
  const info = (key, params) => ({ kind: 'info', text: i18n.t(key, params) });
  const ion = (i) => displayIon(i.formula, i.charge);
  const f = display(q.subject);
  switch (q.kind) {
    case 'compoundType': {
      const c = chem.get(q.subject);
      const lines = [info(`explain.type.${q.answer}`)];
      const anion = c.ions?.[1]?.ion;
      if (q.answer === 'salt' && anion?.formula.startsWith('H')) lines.push(info('explain.type.acidSalt', { formula: f, anion: ion(anion) }));
      const b = breakdown(c, { i18n, elementName });
      if (b) lines.push(b);
      return lines;
    }
    case 'oxideType': {
      const water = chem.reactions.find((r) => r.type === 'oxideWater' && r.key === q.subject);
      const params = { formula: f, equation: water ? equationText(water) : '' };
      if (q.answer === 'acidic' || q.answer === 'basic') return [info(`explain.oxide.${q.answer}${water ? 'Water' : ''}`, params)];
      return [info(`explain.oxide.${q.answer}`, params)];
    }
    case 'solubility': {
      const c = chem.get(q.subject);
      const [{ ion: cation }, { ion: anion }] = c.ions;
      const { rule, exceptions } = solubilityRule(cation.id, anion.id);
      const group = i18n.t(`anionGroup.${anion.id}`);
      const list = exceptions.map((id) => ion(chem.cations.get(id))).join(', ');
      const lines = rule === 'cation'
        ? [info('explain.sol.cation', { cation: ion(cation) })]
        : rule === 'mostlyInsoluble' && !exceptions.length
          ? [info('explain.sol.allInsoluble', { group: upperFirst(group) })] // the group starts this sentence
          : [info(`explain.sol.${rule}`, { group, cations: list })];
      if (SLIGHTLY_SOLUBLE.includes(q.subject)) lines.push(info('explain.sol.slightly', { formula: f }));
      return lines;
    }
    case 'react': {
      const p = pairOf(chem, q.subject);
      if (!p.reacts && p.metal) return [info('explain.react.noMetal', { metal: p.metal, other: p.other })];
      if (!p.reacts) return [info('explain.react.no', { products: p.products.map(display).join(' + ') })];
      return [
        info(`explain.react.${p.reason.type}`, { species: display(p.reason.species) }),
        { kind: 'equation', text: equationText(p) },
      ];
    }
    default:
      return [];
  }
}

/** Balanced equation, atom check table and tips (SPEC §F5): always shown. */
function balanceBlock(r, { i18n, chem }) {
  const metals = new Set([...chem.cations.values()].map((c) => c.formula));
  const rows = atomTotals(r, r.coefficients).map((row) => ({
    el: row.el,
    left: termsText(row.leftTerms, row.left),
    right: termsText(row.rightTerms, row.right),
  }));
  const notes = [];
  const tip = startTip(r, (el) => metals.has(el));
  if (tip) notes.push(i18n.t('explain.balance.start', tip));
  const groups = sharedGroups(r, chem);
  if (groups.length) notes.push(i18n.t('explain.balance.groups', { groups: groups.map(display).join(', ') }));
  notes.push(i18n.t('explain.balance.order'));
  return {
    kind: 'balance',
    segments: equationSegments(r, r.coefficients),
    head: { el: i18n.t('explain.balance.element'), left: i18n.t('explain.balance.left'), right: i18n.t('explain.balance.right') },
    rows,
    notes,
  };
}

/** "Cu + HNO₃ (conc.)": reactants with their conditions (SPEC §J9). */
function reactantsText(r, i18n) {
  const text = (r.promptReactants ?? r.reactants)
    .map((f) => (r.labels?.[f] ? `${display(f)} (${i18n.t(`cond.${r.labels[f]}`)})` : display(f)))
    .join(' + ');
  return r.condition ? `${text} (${i18n.t(`cond.${r.condition}`)})` : text; // heating, catalyst (SPEC §M4)
}

/** The reactivity series as a strip, with the two metals (or the metal and H) highlighted (SPEC §J5). */
function seriesBlock(r, { i18n, chem }) {
  const marked = new Set([r.metal, r.other ?? (r.type === 'metalAcid' ? 'H' : null)].filter(Boolean));
  const notes = [];
  if (!chem.reactivity.includes(r.metal)) notes.push(i18n.t('series.outside', { metal: r.metal }));
  return {
    kind: 'series',
    items: chem.reactivity.map((s) => ({ symbol: s === 'H' ? '(H)' : s, hi: marked.has(s) })),
    mnemonic: i18n.t('series.mnemonic') || null, // Vietnamese only; empty in English
    notes,
  };
}

function metalRule(r, { i18n, chem }) {
  const d = (f) => display(f);
  if (r.none) {
    return r.type === 'metalAcid'
      ? i18n.t('explain.rx.noReaction.acid', { metal: r.metal })
      : i18n.t('explain.rx.noReaction.salt', { metal: r.metal, other: r.other });
  }
  if (r.oxidising) {
    const charge = chem.get(r.products[0]).ions[0].ion;
    const parts = [i18n.t('explain.rx.metalAcidOx', { acid: d(r.acid), condition: i18n.t(`cond.${r.labels[r.acid]}`), gas: d(r.gas) })];
    if (r.metal === 'Fe') parts.push(i18n.t('explain.rx.ironIII', { ion: displayIon(charge.formula, charge.charge) }));
    return parts.join(' ');
  }
  if (r.type === 'metalAcid') {
    const parts = [i18n.t('explain.rx.metalAcid', { metal: r.metal })];
    if (r.group === 'veryReactive') parts.push(i18n.t('explain.rx.veryReactiveAcid', { metal: r.metal }));
    if (r.metal === 'Fe') parts.push(i18n.t('explain.rx.ironII'));
    return parts.join(' ');
  }
  if (r.group === 'veryReactive') {
    return i18n.t('explain.rx.metalSaltWater', { metal: r.metal, base: d(r.base), salt: d(r.reactants[2]), precipitate: d(r.reason.species) });
  }
  const parts = [i18n.t('explain.rx.metalSalt', { metal: r.metal, other: r.other })];
  if (r.metal === 'Fe') parts.push(i18n.t('explain.rx.ironII'));
  return parts.join(' ');
}

function reactionRule(r, { i18n, chem, elementName }) {
  const d = (f) => display(f);
  if (METAL_TYPES.includes(r.type)) return metalRule(r, { i18n, chem });
  if (r.magnetite) return i18n.t('explain.rx.magnetite');
  switch (r.type) {
    case 'oxideWater':
      return i18n.t(`explain.rx.oxideWater.${r.oxideType}`, { oxide: d(r.reactants[0]), product: d(r.products[0]) });
    case 'metalNonmetal': {
      const cation = chem.cations.get(r.cation);
      const anion = chem.get(r.products[0]).ions[1].ion;
      const text = i18n.t('explain.rx.metalNonmetal', {
        metal: d(r.reactants[0]), nonmetal: d(r.reactants[1]),
        cation: displayIon(cation.formula, cation.charge), anion: displayIon(anion.formula, anion.charge),
      });
      return cation.variable
        ? `${text} ${i18n.t('explain.rx.variableMetal', { element: elementName(cation.formula), cation: displayIon(cation.formula, cation.charge) })}`
        : text;
    }
    case 'acidBase':
      return i18n.t('explain.rx.acidBase');
    case 'acidSalt':
      return i18n.t(`explain.rx.acidSalt.${r.reason.type}`, { species: d(r.reason.species) });
    case 'baseSalt':
      return i18n.t('explain.rx.baseSalt', { species: d(r.reason.species) });
    case 'metalWater':
      return i18n.t('explain.rx.metalWater', { metal: elementName(r.reactants[0]) });
    case 'oxideAcid': {
      const oxide = chem.get(r.reactants[0]);
      return i18n.t(oxide.oxideType === 'amphoteric' ? 'explain.rx.oxideAcid.amphoteric' : 'explain.rx.oxideAcid', { oxide: d(oxide.formula) });
    }
    case 'oxideBase':
      return i18n.t('explain.rx.oxideBase', { oxide: d(r.reactants[0]) });
    case 'heating':
      return chem.get(r.reactants[0]).category === 'base'
        ? i18n.t('explain.rx.heating.base', { base: d(r.reactants[0]), oxide: d(r.products[0]) })
        : i18n.t('explain.rx.heating.carbonate', { salt: d(r.reactants[0]), oxide: d(r.products[0]) });
    case 'nonmetalOxygen':
      return r.reactants[0] === 'SO2'
        ? i18n.t('explain.rx.nonmetalOxygen.so3')
        : i18n.t('explain.rx.nonmetalOxygen', { element: d(r.reactants[0]), oxide: d(r.products[0]) });
    case 'reduction':
      return i18n.t('explain.rx.reduction', { reducer: d(r.reactants[1]), oxide: d(r.reactants[0]), metal: d(r.products[0]) });
    default:
      return '';
  }
}

/** The rule line for a reaction, for other modes (Chain Reactions, SPEC §M5). */
export function reactionRuleText(r, ctx) {
  if (r.type === 'saltSalt') return ctx.i18n.t('explain.react.precipitate', { species: display(r.reason.species) });
  return reactionRule(r, ctx);
}
