// Compounds mode: names & formulas, reaction products (SPEC Part B), balancing (Part F) and classification (Part G).
// Same shape as every mode (SPEC §11). Needs ctx.chem (from buildChem) and ctx.i18n.

import { weightedSample } from '../random.js';
import { display, displayIon, checkFormula } from '../chem/formula.js';
import { compoundNames, checkName } from '../chem/names.js';
import { checkProducts, isNoReactionAnswer, metalHints } from '../chem/products.js';
import { breakdown } from '../chem/explain.js';
import { equationText, REACTION_TYPES } from '../chem/chem.js';
import { isSoluble, solubilityRule, SLIGHTLY_SOLUBLE, DECOMPOSES_IN_WATER } from '../chem/solubility.js';
import {
  checkCoefficients, atomTotals, termsText, equationSegments, equationWith, startTip, sharedGroups, scanCoefficient, speciesOf,
} from '../chem/balance.js';

const NAME_CATEGORIES = ['oxide', 'acid', 'base', 'salt'];
const DIRECTIONS = ['toFormula', 'toName'];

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
  ...DIRECTIONS.map((d) => ({ id: dirOption(d), group: 'directions', default: true })),
  ...CLASSIFY_KINDS.map((k) => ({ id: clOption(k), group: 'classify', default: false })),
  ...REACTION_TYPES.map((t) => ({ id: rxOption(t), group: 'reactions', default: false })),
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
    if (!anyNames && !anyRx && !anyClassify) return 'setup.error.noCategory';
    if (anyNames && !DIRECTIONS.some((d) => o[dirOption(d)])) return 'setup.error.noDirection';
    return null;
  },

  /** Option groups that should be shown, given the current switches. */
  visibleGroups(options) {
    const o = withDefaults(options);
    const groups = ['names', 'classify', 'reactions'];
    if (NAME_CATEGORIES.some((c) => o[catOption(c)])) groups.splice(1, 0, 'directions');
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
      const { share, ...question } = item;
      questions.push({ id: `compounds-${questions.length}-${item.type}-${item.subject}`, mode: 'compounds', ...question });
      // Never ask the same compound/reaction twice in a round.
      pools = pools.map((b) => b.filter((it) => it.subject !== item.subject)).filter((b) => b.length);
    }
    return questions;
  },

  itemKey(q) {
    return `compounds:${q.type}:${q.subject}`;
  },

  /** Timer length for this question: Balancing gets longer (SPEC §F2). */
  timeSettingFor(q) {
    if (q.type === 'balance') return 'BALANCE_TIME_SECONDS';
    if (q.type === 'classify') return 'CLASSIFY_TIME_SECONDS';
    return 'COMPOUND_TIME_SECONDS';
  },

  /** No Second chance on two-button questions: the second try would be a free answer (SPEC §G6). */
  retryAllowed(q) {
    return !(q.type === 'classify' && CLASSIFY[q.kind].length < 3);
  },

  /** What the answer box should look like: 'formula' (with subscript preview), 'name', 'products' or 'coefficients'. */
  inputKind(q) {
    if (q.type === 'products' && q.allowNone) return 'productsOrNone';
    return { toFormula: 'formula', toName: 'name', products: 'products', balance: 'coefficients', classify: 'choice' }[q.type];
  },

  /** Formulas for the coefficient boxes (Balancing). */
  inputData(q, ctx) {
    if (q.type === 'classify') return { choices: CLASSIFY[q.kind].map((id) => ({ id, label: ctx.i18n.t(`compounds.choice.${q.kind}.${id}`) })) };
    if (q.type !== 'balance') return null;
    const r = reactionOf(ctx.chem, q.subject);
    return { formulas: speciesOf(r), reactants: r.reactants.length };
  },

  categoryLabel(q, i18n) {
    return i18n.t(`compounds.category.${q.category}`);
  },

  prompt(q, i18n, ctx) {
    if (q.type === 'balance') return i18n.t('compounds.prompt.balance');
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
  hint(q, { chem, i18n, rng = Math.random }) {
    if (q.type === 'classify') return classifyHint(q, chem, i18n, rng);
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
  return (r.promptReactants ?? r.reactants)
    .map((f) => (r.labels?.[f] ? `${display(f)} (${i18n.t(`cond.${r.labels[f]}`)})` : display(f)))
    .join(' + ');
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
    default:
      return '';
  }
}
