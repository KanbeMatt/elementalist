// Mock test: KHTN 8, end of semester I (SPEC Part P). Pure: builds a test and marks it.
// Questions are language-neutral "pieces" the screen turns into text:
//   'text' | 12 | { f: formula } | { name: formula } | { ion: [formula, charge] } | { key, params } | { text: { vi, en } }
//   | { eq: { reactants, products, coefficients, blank? } }
import { createRng, shuffle } from '../random.js';
import { atomCounts, checkFormula, normalizeInput } from '../chem/formula.js';
import { checkName, fold } from '../chem/names.js';
import { MOLAR_VOLUME, molarMass, parseAmount, tidy } from '../chem/moles.js';

export const EXAM = {
  choices: 16, // Part I
  focusChoices: 11, // of them from Bài 8–10
  choiceMark: 0.25,
  blankMark: 0.5, // Part II: 4 questions × 3 blanks
  seconds: 45 * 60,
  focus: [8, 9, 10],
};

// What KHTN 8 uses (Bài 8–11); the game knows more, but the test keeps to these.
const ACIDS = ['HCl', 'H2SO4', 'HNO3', 'H3PO4'];
const ALKALIS = ['NaOH', 'KOH', 'Ba(OH)2', 'LiOH'];
const INSOLUBLE_BASES = ['Mg(OH)2', 'Cu(OH)2', 'Fe(OH)2', 'Fe(OH)3', 'Al(OH)3', 'Zn(OH)2'];
const BASES = [...ALKALIS.slice(0, 3), 'Ca(OH)2', ...INSOLUBLE_BASES];
const OXIDES = {
  basic: ['CaO', 'Na2O', 'K2O', 'BaO', 'MgO', 'CuO', 'FeO', 'Fe2O3'],
  acidic: ['CO2', 'SO2', 'SO3', 'P2O5'],
  amphoteric: ['Al2O3', 'ZnO'],
  neutral: ['CO', 'NO'],
};
const ALL_OXIDES = Object.values(OXIDES).flat();
const SALTS = ['NaCl', 'CuSO4', 'ZnCl2', 'FeSO4', 'Na2SO4', 'CaCO3', 'BaSO4', 'KNO3', 'MgSO4', 'AgNO3', 'Na2CO3', 'FeCl3'];
const H_METALS = ['Mg', 'Zn', 'Fe', 'Al']; // react with dilute HCl / H₂SO₄ (p. 36)
const NOBLE_METALS = ['Cu', 'Ag'];
const GASES = ['H2', 'O2', 'Cl2', 'CO2', 'SO2', 'CO', 'NO2', 'N2'];
const OXIDE_TYPES = ['acidic', 'basic', 'amphoteric', 'neutral'];
const PAGE = { acid: 35, base: 39, oxide: 44, salt: 48 };

const LESSON_OF = { acid: 8, base: 9, oxide: 10, salt: 11 };
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

/** A formula with these counts, for wrong options: Fe + 2 × Cl → FeCl2, Al + 3 × SO4 → Al(SO4)3. */
function composed(cation, nc, anion, na, polyatomic) {
  const part = (f, n, poly) => (n === 1 ? f : poly ? `(${f})${n}` : `${f}${n}`);
  return part(cation, nc, false) + part(anion, na, polyatomic);
}

/** Up to `count` wrong formulas made from the same two ions: the classic slips with charges. */
function chargeSlips(compound, count) {
  const [c, a] = compound.units;
  const real = atomCounts(compound.formula);
  const out = [];
  for (const [nc, na] of [[1, 1], [1, 2], [2, 1], [1, 3], [3, 1], [2, 3], [3, 2], [2, 2]]) {
    const f = composed(c.formula, nc, a.formula, na, a.polyatomic);
    const counts = atomCounts(f);
    if (out.includes(f) || JSON.stringify(counts) === JSON.stringify(real)) continue;
    out.push(f);
    if (out.length === count) break;
  }
  return out;
}

const known = (chem, list) => list.filter((f) => chem.get(f));

// ---------- Part I templates ----------
// Each returns { id, lesson, page, prompt, options: [right, ...wrong], why: [piece], show: [formula] } or null.

function whichIs(kind) {
  return ({ chem, rng }) => {
    const pools = { acid: ACIDS, base: BASES, oxide: ALL_OXIDES.filter((f) => f !== 'CO' && f !== 'NO'), salt: SALTS };
    const right = pick(known(chem, pools[kind]), rng);
    const others = Object.keys(pools).filter((k) => k !== kind).map((k) => pick(known(chem, pools[k]), rng));
    return {
      id: `whichIs:${kind}`, lesson: LESSON_OF[kind], page: PAGE[kind],
      prompt: { key: `exam.q.whichIs.${kind}` },
      options: [right, ...others].map((f) => ({ f })),
      why: [{ key: `exam.why.whichIs.${kind}`, params: { formula: { f: right } } }],
      show: [right],
    };
  };
}

function acidRadical({ chem, rng }) {
  const acid = chem.get(pick(known(chem, ['HCl', 'H2SO4', 'HNO3', 'H3PO4']), rng));
  const ion = acid.ions[1].ion;
  const others = shuffle(['Cl^-', 'SO4^2-', 'NO3^-', 'PO4^3-', 'SO3^2-', 'CO3^2-', 'OH^-'].filter((id) => id !== ion.id), rng)
    .slice(0, 3).map((id) => chem.anions.get(id));
  return {
    id: 'acidRadical', lesson: 8, page: 36,
    prompt: { key: 'exam.q.acidRadical', params: { acid: { f: acid.formula } } },
    options: [ion, ...others].map((i) => ({ ion: [i.formula, i.charge] })),
    why: [{ key: 'exam.why.acidRadical', params: { acid: { f: acid.formula }, ion: { ion: [ion.formula, ion.charge] } } }],
    show: [acid.formula],
  };
}

function noReactMetal({ rng }) {
  const right = pick(NOBLE_METALS, rng);
  const acid = pick(['HCl', 'H2SO4'], rng);
  return {
    id: 'noReactMetal', lesson: 8, page: 36,
    prompt: { key: 'exam.q.noReactMetal', params: { acid: { f: acid } } },
    options: [right, ...shuffle(H_METALS, rng).slice(0, 3)].map((f) => ({ f })),
    why: [{ key: 'exam.why.noReactMetal', params: { metal: { f: right } } }],
    show: [],
  };
}

/** "Zn + H₂SO₄ → ? + H₂": which salt. Also neutralisation (Bài 9) and basic oxide + acid (Bài 10). */
function whichSalt(type) {
  const spec = {
    metalAcid: { lesson: 8, page: 36, ok: (r) => H_METALS.includes(r.reactants[0]) && ['HCl', 'H2SO4'].includes(r.reactants[1]) },
    acidBase: { lesson: 9, page: 41, ok: (r) => BASES.includes(r.reactants[0]) && ['HCl', 'H2SO4', 'HNO3'].includes(r.reactants[1]) },
    oxideAcid: { lesson: 10, page: 46, ok: (r) => OXIDES.basic.includes(r.reactants[0]) && ['HCl', 'H2SO4'].includes(r.reactants[1]) },
  }[type];
  return ({ chem, rng }) => {
    const reaction = pick(chem.reactions.filter((r) => r.type === type && spec.ok(r)), rng);
    if (!reaction) return null;
    const salt = chem.get(reaction.products[0]);
    const wrong = chargeSlips(salt, 3);
    if (wrong.length < 3) return null;
    return {
      id: `whichSalt:${type}`, lesson: spec.lesson, page: spec.page,
      prompt: { key: 'exam.q.whichSalt', params: { equation: { eq: { ...reaction, blank: { side: 'products', index: 0, mark: '?' }, plain: true } } } },
      options: [salt.formula, ...wrong].map((f) => ({ f })),
      why: [{ key: `exam.why.salt.${type}`, params: { equation: { eq: reaction } } }],
      show: [salt.formula],
    };
  };
}

/** Formula → name, with the names of look-alikes as wrong options. */
function nameOf(kind) {
  return ({ chem, rng }) => {
    const pool = { base: BASES, oxide: ALL_OXIDES }[kind];
    const right = chem.get(pick(known(chem, pool), rng));
    const element = right.units?.[0]?.formula ?? Object.keys(atomCounts(right.formula))[0];
    // Look-alikes: other compounds of the same element (FeO for Fe₂O₃, Fe(OH)₃…).
    const relative = [...chem.species.values()].filter((s) => s !== right && ['oxide', 'base', 'acid', 'salt'].includes(s.category)
      && Object.keys(atomCounts(s.formula)).includes(element));
    const sameKind = known(chem, pool).filter((f) => f !== right.formula).map((f) => chem.get(f));
    const wrong = [...shuffle(relative, rng).slice(0, 2), ...shuffle(sameKind, rng)].filter((s, i, all) => all.indexOf(s) === i).slice(0, 3);
    return {
      id: `nameOf:${kind}`, lesson: LESSON_OF[kind], page: kind === 'base' ? 40 : 45,
      prompt: { key: 'exam.q.nameOf', params: { formula: { f: right.formula } } },
      options: [right, ...wrong].map((s) => ({ name: s.formula })),
      why: [{ key: `exam.why.name.${kind}` }],
      show: [right.formula],
    };
  };
}

function alkali({ chem, rng }) {
  const soluble = rng() < 0.5;
  const right = pick(soluble ? ALKALIS.slice(0, 3) : INSOLUBLE_BASES, rng);
  const wrong = shuffle(soluble ? INSOLUBLE_BASES : ALKALIS, rng).slice(0, 3);
  return {
    id: 'alkali', topic: 'alkali', lesson: 9, page: 40,
    prompt: { key: soluble ? 'exam.q.alkali' : 'exam.q.insolubleBase' },
    options: [right, ...wrong].filter((f) => chem.get(f)).map((f) => ({ f })),
    why: [{ key: 'exam.why.alkali' }],
    show: [right],
  };
}

function phNature({ rng }) {
  const ranges = { acidic: [1, 2, 3, 4, 5, 6], neutral: [7], basic: [8, 9, 10, 11, 12, 13] };
  const target = pick(['acidic', 'basic', 'neutral'], rng);
  const right = pick(ranges[target], rng);
  const rest = shuffle(Object.entries(ranges).filter(([k]) => k !== target).flatMap(([, v]) => v), rng);
  // Wrong values from both other ranges.
  const wrong = [];
  for (const k of Object.keys(ranges).filter((x) => x !== target)) wrong.push(pick(ranges[k], rng));
  for (const v of rest) if (wrong.length < 3 && !wrong.includes(v)) wrong.push(v);
  return {
    id: 'phNature', topic: 'ph', lesson: 9, page: 42,
    prompt: { key: `exam.q.ph.${target}` },
    options: [right, ...wrong].map((v) => ({ key: 'exam.ph', params: { value: v } })),
    why: [{ key: 'exam.why.ph' }],
    show: [],
  };
}

function oxideType({ chem, rng }) {
  const type = pick(OXIDE_TYPES, rng);
  const formula = pick(known(chem, OXIDES[type]), rng);
  return {
    id: 'oxideType', topic: 'oxideType', lesson: 10, page: 44,
    prompt: { key: 'exam.q.oxideType', params: { formula: { f: formula } } },
    options: [type, ...OXIDE_TYPES.filter((t) => t !== type)].map((t) => ({ key: `exam.oxide.${t}` })),
    why: [{ key: `exam.why.oxide.${type}`, params: { formula: { f: formula } } }],
    show: [formula],
  };
}

/** Which oxide reacts with NaOH (an acidic one) or with HCl (a basic one). Amphoteric ones would do both, so they're never wrong options. */
function oxideReacts(withWhat) {
  return ({ chem, rng }) => {
    const rightType = withWhat === 'base' ? 'acidic' : 'basic';
    const wrongTypes = withWhat === 'base' ? ['basic', 'neutral'] : ['acidic', 'neutral'];
    const right = pick(known(chem, OXIDES[rightType]), rng);
    const wrong = shuffle(wrongTypes.flatMap((t) => known(chem, OXIDES[t])), rng).slice(0, 3);
    const reagent = withWhat === 'base' ? pick(['NaOH', 'Ca(OH)2'], rng) : pick(['HCl', 'H2SO4'], rng);
    return {
      id: `oxideReacts:${withWhat}`, lesson: 10, page: withWhat === 'base' ? 45 : 46,
      prompt: { key: 'exam.q.oxideReacts', params: { reagent: { f: reagent } } },
      options: [right, ...wrong].map((f) => ({ f })),
      why: [{ key: `exam.why.oxideReacts.${withWhat}`, params: { formula: { f: right } } }],
      show: [right],
    };
  };
}

/** "2Mg + O₂ → 2?": the oxide a metal or non-metal makes with oxygen (p. 44). */
function oxideFromOxygen({ chem, rng }) {
  const reaction = pick(chem.reactions.filter((r) => (r.type === 'metalNonmetal' && r.reactants[1] === 'O2' && ['Mg', 'Al', 'Ca', 'Ba', 'Zn', 'Cu', 'Na', 'K'].includes(r.reactants[0]))
    || (r.type === 'nonmetalOxygen' && ['S', 'C', 'P'].includes(r.reactants[0]))), rng);
  if (!reaction) return null;
  const oxide = chem.get(reaction.products[0]);
  const wrong = oxide.kind === 'ionic' ? chargeSlips(oxide, 3) : moleculeSlips(oxide.formula, 3);
  if (wrong.length < 3) return null;
  return {
    id: 'oxideFromOxygen', lesson: 10, page: 44,
    prompt: { key: 'exam.q.oxideFromOxygen', params: { equation: { eq: { ...reaction, blank: { side: 'products', index: 0, mark: '?' } } } } },
    options: [oxide.formula, ...wrong].map((f) => ({ f })),
    why: [{ key: 'exam.why.oxideFromOxygen', params: { equation: { eq: reaction } } }],
    show: [oxide.formula],
  };
}

/** P2O5 → PO2, P2O3, P5O2… */
function moleculeSlips(formula, count) {
  const counts = atomCounts(formula);
  const [el] = Object.keys(counts).filter((e) => e !== 'O');
  const real = `${counts[el]}:${counts.O}`;
  const out = [];
  for (const [a, b] of [[1, 1], [1, 2], [2, 1], [2, 3], [1, 3], [2, 5], [5, 2], [3, 2]]) {
    if (`${a}:${b}` === real) continue;
    out.push(`${el}${a > 1 ? a : ''}O${b > 1 ? b : ''}`);
    if (out.length === count) break;
  }
  return out;
}

// ---------- Other lessons (Bài 3–5) ----------

function numbers(right, wrong) {
  const seen = new Set([tidy(right)]);
  const list = [right];
  for (const w of wrong) {
    const v = tidy(w);
    if (v > 0 && !seen.has(v)) { seen.add(v); list.push(v); }
  }
  return list.slice(0, 4);
}

function molarMassQ({ chem, masses, rng }) {
  const formula = pick(known(chem, ['CaCO3', 'H2SO4', 'Ca(OH)2', 'Fe2O3', 'CuSO4', 'Al2(SO4)3', 'Na2CO3', 'Fe(OH)3']), rng);
  const M = molarMass(formula, masses);
  const once = Object.keys(atomCounts(formula)).reduce((s, el) => s + masses.get(el), 0);
  const noBrackets = molarMass(formula.replace(/\)\d+/g, ')'), masses);
  const values = numbers(M, [noBrackets, once, M + 16, M - 16, M + 2]);
  if (values.length < 4) return null;
  return {
    id: 'molarMass', lesson: 3, page: 16,
    prompt: { key: 'exam.q.molarMass', params: { formula: { f: formula } } },
    options: values.map((v) => ({ key: 'exam.unit.gmol', params: { value: v } })),
    why: [{ key: 'exam.why.molarMass', params: { formula: { f: formula }, M } }],
    show: [],
  };
}

function molesFromMass({ chem, masses, rng }) {
  const formula = pick(known(chem, ['CuO', 'NaOH', 'CaCO3', 'H2SO4', 'MgO', 'Fe2O3']), rng);
  const M = molarMass(formula, masses);
  const n = pick([0.1, 0.2, 0.25, 0.5, 1.5], rng);
  const m = tidy(n * M);
  const values = numbers(n, [m * M, M / m, n * 2, n / 2]);
  return {
    id: 'molesFromMass', lesson: 3, page: 17,
    prompt: { key: 'exam.q.molesFromMass', params: { m, formula: { f: formula } } },
    options: values.map((v) => ({ key: 'exam.unit.mol', params: { value: v } })),
    why: [{ key: 'exam.why.molesFromMass', params: { m, M, n, formula: { f: formula } } }],
    show: [],
  };
}

function gasVolume({ chem, rng }) {
  const gas = pick(known(chem, ['CO2', 'O2', 'H2', 'SO2', 'Cl2']), rng);
  const n = pick([0.1, 0.2, 0.25, 0.5, 2], rng);
  const V = tidy(n * MOLAR_VOLUME);
  const values = numbers(V, [n * 22.4, MOLAR_VOLUME / n, n, V * 2]);
  return {
    id: 'gasVolume', lesson: 3, page: 18,
    prompt: { key: 'exam.q.gasVolume', params: { n, formula: { f: gas } } },
    options: values.map((v) => ({ key: 'exam.unit.L', params: { value: v } })),
    why: [{ key: 'exam.why.gasVolume', params: { n, V } }],
    show: [],
  };
}

function gasDensity({ chem, masses, rng }) {
  const pairs = [['SO2', 'O2'], ['O2', 'H2'], ['CO2', 'O2'], ['Cl2', 'O2'], ['SO2', 'H2'], ['CO2', 'H2']].filter(([a, b]) => chem.get(a) && chem.get(b));
  const [a, b] = pick(pairs, rng);
  const Ma = molarMass(a, masses);
  const Mb = molarMass(b, masses);
  const d = tidy(Math.round((Ma / Mb) * 100) / 100);
  const values = numbers(d, [Math.round((Mb / Ma) * 100) / 100, Ma - Mb, d * 2]);
  if (values.length < 4) return null;
  return {
    id: 'gasDensity', lesson: 3, page: 19,
    prompt: { key: 'exam.q.gasDensity', params: { a: { f: a }, b: { f: b } } },
    options: values.map((v) => v),
    why: [{ key: 'exam.why.gasDensity', params: { a: { f: a }, b: { f: b }, Ma, Mb, d } }],
    show: [],
  };
}

function percentConc({ rng }) {
  const [solute, total] = pick([[10, 50], [20, 100], [25, 100], [15, 150], [40, 200], [30, 250], [50, 250]], rng);
  const water = total - solute;
  const C = tidy((solute / total) * 100);
  const values = numbers(C, [Math.round((solute / water) * 10000) / 100, (total / solute), C * 2]);
  if (values.length < 4) return null;
  return {
    id: 'percentConc', lesson: 4, page: 21,
    prompt: { key: 'exam.q.percentConc', params: { solute, water } },
    options: values.map((v) => ({ key: 'exam.unit.percent', params: { value: v } })),
    why: [{ key: 'exam.why.percentConc', params: { solute, total, C } }],
    show: [],
  };
}

function molarConc({ chem, rng }) {
  const formula = pick(known(chem, ['NaCl', 'CuSO4', 'NaOH', 'KNO3']), rng);
  const [n, mL] = pick([[0.2, 500], [0.1, 200], [0.5, 250], [0.3, 600], [0.05, 100]], rng);
  const CM = tidy(n / (mL / 1000));
  const values = numbers(CM, [n / mL, n * mL / 1000, CM * 2, CM / 2]);
  return {
    id: 'molarConc', lesson: 4, page: 22,
    prompt: { key: 'exam.q.molarConc', params: { n, mL, formula: { f: formula } } },
    options: values.map((v) => ({ key: 'exam.unit.M', params: { value: v } })),
    why: [{ key: 'exam.why.molarConc', params: { n, L: tidy(mL / 1000), CM } }],
    show: [],
  };
}

function coefficient({ chem, rng }) {
  const reaction = pick(chem.reactions.filter((r) => ['metalNonmetal', 'metalAcid', 'oxideAcid'].includes(r.type)
    && r.reactants.every((f) => [...H_METALS, 'Na', 'K', 'Ca', 'Cu', 'O2', 'Cl2', 'HCl', 'H2SO4', ...OXIDES.basic, 'Al2O3', 'ZnO'].includes(f))
    && r.coefficients.some((c) => c > 1)), rng);
  if (!reaction) return null;
  const all = [...reaction.reactants, ...reaction.products];
  const at = shuffle(all.map((_, i) => i).filter((i) => reaction.coefficients[i] > 1), rng)[0];
  const value = reaction.coefficients[at];
  const side = at < reaction.reactants.length ? 'reactants' : 'products';
  const index = side === 'reactants' ? at : at - reaction.reactants.length;
  const values = [value, ...shuffle([1, 2, 3, 4, 5, 6].filter((v) => v !== value), rng).slice(0, 3)];
  return {
    id: 'coefficient', lesson: 5, page: 26,
    prompt: { key: 'exam.q.coefficient', params: { equation: { eq: { ...reaction, blank: { side, index, mark: 'x' } } } } },
    options: values,
    why: [{ key: 'exam.why.coefficient', params: { equation: { eq: reaction } } }],
    show: [],
  };
}

const TEMPLATES = {
  8: [whichIs('acid'), acidRadical, noReactMetal, whichSalt('metalAcid')],
  9: [whichIs('base'), nameOf('base'), alkali, phNature, whichSalt('acidBase')],
  10: [whichIs('oxide'), oxideType, oxideReacts('base'), oxideReacts('acid'), nameOf('oxide'), oxideFromOxygen, whichSalt('oxideAcid')],
  3: [molarMassQ, molesFromMass, gasVolume, gasDensity],
  4: [percentConc, molarConc],
  5: [coefficient],
  11: [whichIs('salt')],
};

function fromBank(item) {
  return {
    id: `bank:${item.id}`, topic: item.topic ?? item.id, lesson: item.lesson, page: item.page,
    prompt: { text: item.q },
    options: item.options.map((text) => ({ text })),
    why: [{ text: item.why }],
    show: [],
  };
}

/** A question with its options shuffled; `answer` is the right one's index. */
function shuffled(q, rng) {
  const order = shuffle(q.options.map((_, i) => i), rng);
  return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(0) };
}

/** Takes turns between the two lists, starting with either. */
function alternate(a, b, rng) {
  const [first, second] = rng() < 0.5 ? [a, b] : [b, a];
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [first[i], second[i]]).flat().filter(Boolean);
}

/** `used` holds topics already asked, so no idea comes up twice in one test. */
function choicesFor(lesson, count, env, used) {
  const makers = alternate(
    shuffle((TEMPLATES[lesson] ?? []).map((make) => () => make(env)), env.rng),
    shuffle(env.bank.choice.filter((b) => b.lesson === lesson).map((b) => () => fromBank(b)), env.rng),
    env.rng,
  );
  const out = [];
  for (const make of makers) {
    if (out.length === count) break;
    const q = make();
    if (!q || used.has(q.id) || used.has(q.topic) || q.options.length !== 4) continue;
    const texts = q.options.map((o) => JSON.stringify(o));
    if (new Set(texts).size !== 4) continue;
    used.add(q.id);
    if (q.topic) used.add(q.topic);
    out.push(shuffled(q, env.rng));
  }
  return out;
}

// ---------- Part II ----------

const EQUATION_TYPES = {
  metalAcid: { lesson: 8, page: 36, ok: (r) => H_METALS.includes(r.reactants[0]) && ['HCl', 'H2SO4'].includes(r.reactants[1]) },
  acidBase: { lesson: 9, page: 41, ok: (r) => BASES.includes(r.reactants[0]) && ['HCl', 'H2SO4', 'HNO3'].includes(r.reactants[1]) },
  oxideAcid: { lesson: 10, page: 46, ok: (r) => [...OXIDES.basic, ...OXIDES.amphoteric].includes(r.reactants[0]) && ['HCl', 'H2SO4'].includes(r.reactants[1]) },
  // Not P₂O₅: its phosphates are beyond the book's examples.
  oxideBase: { lesson: 10, page: 45, ok: (r) => ['CO2', 'SO2', 'SO3'].includes(r.reactants[0]) && ['NaOH', 'KOH', 'Ca(OH)2', 'Ba(OH)2'].includes(r.reactants[1]) },
  oxygen: { lesson: 10, page: 44, ok: (r) => (r.type === 'metalNonmetal' && r.reactants[1] === 'O2' && ['Mg', 'Al', 'Ca', 'Ba', 'Zn', 'Cu', 'Na', 'K'].includes(r.reactants[0])) || (r.type === 'nonmetalOxygen' && ['S', 'C', 'P'].includes(r.reactants[0])) },
};

function equations(env) {
  const { chem, rng } = env;
  const types = shuffle(Object.keys(EQUATION_TYPES), rng).slice(0, 3);
  const blanks = types.map((type, i) => {
    const spec = EQUATION_TYPES[type];
    const reaction = pick(chem.reactions.filter((r) => (r.type === type || (type === 'oxygen' && ['metalNonmetal', 'nonmetalOxygen'].includes(r.type))) && spec.ok(r)), rng);
    const all = [...reaction.reactants, ...reaction.products];
    // The last one asks for a coefficient, when there's one bigger than 1; the others for a formula.
    const coefs = all.map((_, j) => j).filter((j) => reaction.coefficients[j] > 1);
    let at;
    let answer;
    if (i === 2 && coefs.length) {
      at = pick(coefs, rng);
      answer = { type: 'coef', value: reaction.coefficients[at] };
    } else {
      const formulas = all.map((_, j) => j).filter((j) => j >= reaction.reactants.length && chem.get(all[j])?.units && all[j] !== 'H2O');
      at = formulas.length ? formulas[0] : reaction.reactants.length;
      answer = { type: 'formula', formula: all[at] };
    }
    const side = at < reaction.reactants.length ? 'reactants' : 'products';
    return {
      lesson: spec.lesson, page: spec.page,
      before: null,
      shown: { eq: { ...reaction, blank: { side, index: side === 'reactants' ? at : at - reaction.reactants.length, what: answer.type } } },
      answer,
      why: [{ key: `exam.why.eq.${type}`, params: { equation: { eq: reaction } } }],
      show: answer.type === 'formula' ? [answer.formula] : [],
    };
  });
  return { id: 'equations', prompt: { key: 'exam.fill.equations' }, blanks };
}

function sentences(env, used) {
  const blanks = EXAM.focus.map((lesson) => {
    const fresh = env.bank.blanks.filter((b) => b.lesson === lesson && !used.has(b.topic ?? b.id));
    const item = pick(fresh.length ? fresh : env.bank.blanks.filter((b) => b.lesson === lesson), env.rng);
    return {
      lesson, page: item.page,
      shown: { text: item.text },
      answer: { type: 'words', answers: item.answers },
      why: [{ text: item.why }],
      show: [],
      bankId: item.id,
    };
  });
  return { id: 'sentences', prompt: { key: 'exam.fill.sentences' }, blanks };
}

function names(env) {
  const { chem, rng } = env;
  const kinds = shuffle(['acid', 'base', 'oxide'], rng);
  const pools = { acid: ['HCl', 'H2SO4', 'HNO3', 'H3PO4'], base: BASES, oxide: ALL_OXIDES };
  const blanks = kinds.map((kind, i) => {
    const formula = pick(known(chem, pools[kind]), rng);
    const toName = i === 2;
    return {
      lesson: LESSON_OF[kind], page: { acid: 35, base: 40, oxide: 45 }[kind],
      shown: toName ? { key: 'exam.fill.nameOf', params: { formula: { f: formula } } } : { key: 'exam.fill.formulaOf', params: { name: { name: formula } } },
      answer: toName ? { type: 'name', formula } : { type: 'formula', formula },
      why: [{ key: `exam.why.name.${kind}` }],
      show: [formula],
    };
  });
  return { id: 'names', prompt: { key: 'exam.fill.names' }, blanks };
}

/** A worked calculation in three steps (Bài 3 and 6, with Bài 8 or 10). */
function calculation(env) {
  const { chem, masses, rng } = env;
  const n = pick([0.1, 0.15, 0.2, 0.25, 0.3], rng);
  if (rng() < 0.5) {
    const metal = pick(['Mg', 'Zn', 'Fe'], rng);
    const acid = pick(['HCl', 'H2SO4'], rng);
    const reaction = chem.reactions.find((r) => r.type === 'metalAcid' && r.reactants[0] === metal && r.reactants[1] === acid);
    const M = molarMass(metal, masses);
    const m = tidy(n * M);
    const ratio = reaction.coefficients[3] / reaction.coefficients[0];
    const nH2 = tidy(n * ratio);
    const V = tidy(nH2 * MOLAR_VOLUME);
    const step = (key, params, value, unit, why) => ({
      lesson: 6, page: 28, shown: { key, params }, answer: { type: 'number', value, unit }, why, show: [],
    });
    return {
      id: 'calculation',
      prompt: { key: 'exam.fill.calc.metal', params: { m, metal: { f: metal }, acid: { f: acid }, equation: { eq: reaction } } },
      blanks: [
        step('exam.fill.calc.n', { formula: { f: metal } }, n, 'n', [{ key: 'exam.why.calc.n', params: { m, M, n, formula: { f: metal } } }]),
        step('exam.fill.calc.n', { formula: { f: 'H2' } }, nH2, 'n', [{ key: 'exam.why.calc.ratio', params: { equation: { eq: reaction }, a: { f: metal }, b: { f: 'H2' }, n, nb: nH2 } }]),
        step('exam.fill.calc.V', { formula: { f: 'H2' } }, V, 'V', [{ key: 'exam.why.calc.V', params: { n: nH2, V } }]),
      ],
    };
  }
  const oxide = pick(known(chem, ['CuO', 'MgO', 'ZnO']), rng);
  const acid = pick(['HCl', 'H2SO4'], rng);
  const reaction = chem.reactions.find((r) => r.type === 'oxideAcid' && r.reactants[0] === oxide && r.reactants[1] === acid);
  const M = molarMass(oxide, masses);
  const m = tidy(n * M);
  const salt = reaction.products[0];
  const nAcid = tidy(n * reaction.coefficients[1] / reaction.coefficients[0]);
  const Ms = molarMass(salt, masses);
  const mSalt = tidy(n * reaction.coefficients[2] / reaction.coefficients[0] * Ms);
  const step = (key, params, value, unit, why) => ({ lesson: 6, page: 28, shown: { key, params }, answer: { type: 'number', value, unit }, why, show: [] });
  return {
    id: 'calculation',
    prompt: { key: 'exam.fill.calc.oxide', params: { m, oxide: { f: oxide }, acid: { f: acid }, equation: { eq: reaction } } },
    blanks: [
      step('exam.fill.calc.n', { formula: { f: oxide } }, n, 'n', [{ key: 'exam.why.calc.n', params: { m, M, n, formula: { f: oxide } } }]),
      step('exam.fill.calc.n', { formula: { f: acid } }, nAcid, 'n', [{ key: 'exam.why.calc.ratio', params: { equation: { eq: reaction }, a: { f: oxide }, b: { f: acid }, n, nb: nAcid } }]),
      step('exam.fill.calc.m', { formula: { f: salt } }, mSalt, 'm', [{ key: 'exam.why.calc.m', params: { n, M: Ms, m: mSalt, formula: { f: salt } } }]),
    ],
  };
}

// ---------- The test ----------

/**
 * @param env { chem, masses: Map(symbol → mass), bank: data/exam8.json }
 * @returns {{ seed, choice: Question[], fill: { id, prompt, blanks }[] }}
 */
export function generateExam({ chem, masses, bank, seed = Date.now() }) {
  const rng = createRng(seed);
  const env = { chem, masses, bank, rng };
  const used = new Set();
  // Part I: 11 from Bài 8–10 (4, 4, 3 in some order), then one each from 5 other lessons.
  const split = shuffle([4, 4, 3], rng);
  const focus = EXAM.focus.flatMap((lesson, i) => choicesFor(lesson, split[i], env, used));
  const otherLessons = shuffle(Object.keys(bank.lessons).map(Number).filter((l) => !EXAM.focus.includes(l)), rng);
  const others = [];
  for (const lesson of otherLessons) {
    if (others.length === EXAM.choices - EXAM.focusChoices) break;
    others.push(...choicesFor(lesson, 1, env, used));
  }
  const fill = [equations(env), sentences(env, used), names(env), calculation(env)];
  return { seed, choice: shuffle([...focus, ...others], rng).sort((a, b) => a.lesson - b.lesson), fill };
}

// ---------- Marking ----------

const plainWord = (text) => normalizeInput(String(text)).toLowerCase().replace(/[.。]+$/, '').replace(/\s+/g, ' ').trim();

/**
 * Checks one blank.
 * @param ctx { chem, chemNames, elementName, lang }
 * @returns {{ correct, warnings: {key, params}[] }}
 */
export function checkBlank(blank, typed, ctx) {
  const text = String(typed ?? '').trim();
  if (!text) return { correct: false, warnings: [], empty: true };
  const a = blank.answer;
  if (a.type === 'formula') {
    const r = checkFormula(text, ctx.chem.get(a.formula));
    return { correct: r.correct, warnings: r.warnings, hint: r.hint };
  }
  if (a.type === 'name') {
    const r = checkName(text, ctx.chem.get(a.formula), ctx.chemNames, ctx.elementName);
    return { correct: r.correct, warnings: r.warnings, hint: r.hint };
  }
  if (a.type === 'coef') return { correct: /^\d+$/.test(text) && Number(text) === a.value, warnings: [] };
  if (a.type === 'number') {
    const got = parseAmount(text);
    const close = got && Math.abs(got.value - a.value) <= Math.abs(a.value) * 0.01 + 1e-9;
    const unitOk = !got?.unit || got.unit === a.unit;
    return { correct: Boolean(close && unitOk), warnings: [] };
  }
  // Words: any listed wording, in either language; accents forgiven with a warning.
  const all = [...(a.answers[ctx.lang] ?? []), ...Object.values(a.answers).flat()];
  const typedWord = plainWord(text);
  if (all.some((w) => plainWord(w) === typedWord)) return { correct: true, warnings: [] };
  const hit = all.find((w) => fold(plainWord(w)) === fold(typedWord));
  if (hit) return { correct: true, warnings: [{ key: 'check.accents', params: { name: hit } }] };
  return { correct: false, warnings: [] };
}

/**
 * Marks a whole test.
 * @param answers { choice: (index|null)[], fill: string[][] }
 * @returns {{ mark, parts: { choice, fill }, lessons: { [lesson]: { got, of } }, choice: bool[], fill: result[][] }}
 */
export function markExam(exam, answers, ctx) {
  const lessons = {};
  const add = (lesson, mark, got) => {
    const l = (lessons[lesson] ??= { got: 0, of: 0 });
    l.of += mark;
    if (got) l.got += mark;
  };
  const choice = exam.choice.map((q, i) => {
    const right = answers.choice[i] === q.answer;
    add(q.lesson, EXAM.choiceMark, right);
    return right;
  });
  const fill = exam.fill.map((q, i) => q.blanks.map((b, j) => {
    const r = checkBlank(b, answers.fill[i]?.[j], ctx);
    add(b.lesson, EXAM.blankMark, r.correct);
    return r;
  }));
  const partChoice = choice.filter(Boolean).length * EXAM.choiceMark;
  const partFill = fill.flat().filter((r) => r.correct).length * EXAM.blankMark;
  return {
    mark: Math.round((partChoice + partFill) * 4) / 4,
    parts: { choice: partChoice, fill: partFill },
    lessons,
    choice,
    fill,
  };
}

/** Lessons worth at least half a mark where under half of it was got, weakest first. */
export function weakLessons(result) {
  return Object.entries(result.lessons)
    .filter(([, l]) => l.of >= 0.5 && l.got < l.of / 2)
    .sort((a, b) => a[1].got / a[1].of - b[1].got / b[1].of)
    .map(([lesson]) => Number(lesson));
}

