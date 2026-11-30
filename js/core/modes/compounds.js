// Compounds mode: names & formulas and reaction products (SPEC Part B, v2.0).
// Same shape as every mode (SPEC §11). Needs ctx.chem (from buildChem) and ctx.i18n.

import { weightedSample } from '../random.js';
import { display, displayIon, checkFormula } from '../chem/formula.js';
import { compoundNames, checkName } from '../chem/names.js';
import { checkProducts } from '../chem/products.js';
import { breakdown } from '../chem/explain.js';
import { equationText, REACTION_TYPES } from '../chem/chem.js';

const NAME_CATEGORIES = ['oxide', 'acid', 'base', 'salt'];
const DIRECTIONS = ['toFormula', 'toName'];

const catOption = (c) => `cat.${c}`;
const rxOption = (t) => `rx.${t}`;
const dirOption = (d) => `dir.${d}`;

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
    const items = chem.reactionsFor(rx, difficulty).map((r) => ({ category: `rx.${rx}`, type: 'products', subject: r.id }));
    if (items.length) out.push(items);
  }
  return out;
}

const OPTIONS = [
  ...NAME_CATEGORIES.map((c) => ({ id: catOption(c), group: 'names', default: true })),
  ...DIRECTIONS.map((d) => ({ id: dirOption(d), group: 'directions', default: true })),
  ...REACTION_TYPES.map((t) => ({ id: rxOption(t), group: 'reactions', default: false })),
];

function withDefaults(options = {}) {
  return Object.fromEntries(OPTIONS.map((o) => [o.id, enabled(options, o.id, o.default)]));
}

function reactionOf(chem, id) {
  return chem.reactions.find((r) => r.id === id);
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
    const anyRx = REACTION_TYPES.some((t) => o[rxOption(t)]);
    if (!anyNames && !anyRx) return 'setup.error.noCategory';
    if (anyNames && !DIRECTIONS.some((d) => o[dirOption(d)])) return 'setup.error.noDirection';
    return null;
  },

  /** Option groups that should be shown, given the current switches. */
  visibleGroups(options) {
    const o = withDefaults(options);
    const groups = ['names', 'reactions'];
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
      const [item] = weightedSample(bucket, 1, (it) => weightOf(this.itemKey(it)), rng);
      questions.push({ id: `compounds-${questions.length}-${item.type}-${item.subject}`, mode: 'compounds', ...item });
      // Never ask the same compound/reaction twice in a round.
      pools = pools.map((b) => b.filter((it) => it.subject !== item.subject)).filter((b) => b.length);
    }
    return questions;
  },

  itemKey(q) {
    return `compounds:${q.type}:${q.subject}`;
  },

  /** What the answer box should look like: 'formula' (with subscript preview), 'name' or 'products'. */
  inputKind(q) {
    return { toFormula: 'formula', toName: 'name', products: 'products' }[q.type];
  },

  categoryLabel(q, i18n) {
    return i18n.t(`compounds.category.${q.category}`);
  },

  prompt(q, i18n, ctx) {
    if (q.type === 'products') {
      const r = reactionOf(ctx.chem, q.subject);
      return i18n.t('compounds.prompt.products', { reactants: r.reactants.map(display).join(' + ') });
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
    const text = response.text ?? '';
    let r;
    if (q.type === 'products') {
      r = checkProducts(text, reactionOf(ctx.chem, q.subject), ctx.chem);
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
  hint(q, { chem, i18n }) {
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
    if (q.type === 'products') return reactionOf(ctx.chem, q.subject).products.map(display).join(' + ');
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

    if (q.type === 'products') {
      const r = reactionOf(chem, q.subject);
      lines.push({ kind: 'answer', text: i18n.t('compounds.answer.products', { products: r.products.map(display).join(' + ') }) });
      lines.push({ kind: 'info', text: reactionRule(r, ctx) });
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

function reactionRule(r, { i18n, chem, elementName }) {
  const d = (f) => display(f);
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
