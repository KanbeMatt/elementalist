// Mock test: KHTN 8, end of semester I (SPEC Part P). Pure: builds a test and marks it.
// Questions are language-neutral "pieces" the screen turns into text:
//   'text' | 12 | { f: formula } | { name: formula } | { ion: [formula, charge] } | { key, params } | { text: { vi, en } }
//   | { eq: { reactants, products, coefficients, blank? } } | { list: [formula] }
import { createRng, shuffle } from '../random.js';
import { atomCounts, checkFormula, normalizeInput } from '../chem/formula.js';
import { checkName, fold } from '../chem/names.js';
import { MOLAR_VOLUME, molarMass, parseAmount, tidy } from '../chem/moles.js';
import { checkEquation, firstUnbalanced } from '../chem/equation.js';
import { calculations } from './calculations.js';
import { fingerprint, freshest, memory } from './recent.js';

export const EXAM = {
  choices: 16, // Part I
  focusChoices: 11, // of them from Bài 8–10
  choiceMark: 0.25,
  blankMark: 0.5, // Part II: 4 questions × 3 blanks
  seconds: 45 * 60,
  focus: [8, 9, 10],
};

// What KHTN 8 uses (Bài 8–11); the game knows more, but the test keeps to these.
const ACIDS = ['HCl', 'H2SO4', 'HNO3', 'H3PO4', 'H2CO3', 'H2SO3'];
const ALKALIS = ['NaOH', 'KOH', 'Ba(OH)2', 'LiOH'];
const INSOLUBLE_BASES = ['Mg(OH)2', 'Cu(OH)2', 'Fe(OH)2', 'Fe(OH)3', 'Al(OH)3', 'Zn(OH)2'];
const BASES = [...ALKALIS.slice(0, 3), 'Ca(OH)2', ...INSOLUBLE_BASES];
const OXIDES = {
  basic: ['CaO', 'Na2O', 'K2O', 'BaO', 'MgO', 'CuO', 'FeO', 'Fe2O3', 'Li2O'],
  acidic: ['CO2', 'SO2', 'SO3', 'P2O5', 'N2O5'],
  amphoteric: ['Al2O3', 'ZnO'],
  neutral: ['CO', 'NO'],
};
const ALL_OXIDES = Object.values(OXIDES).flat();
const SALTS = ['NaCl', 'CuSO4', 'ZnCl2', 'FeSO4', 'Na2SO4', 'CaCO3', 'BaSO4', 'KNO3', 'MgSO4', 'AgNO3', 'Na2CO3', 'FeCl3', 'KCl', 'K2SO4', 'MgCl2', 'CaCl2', 'BaCl2', 'Al2(SO4)3', 'Cu(NO3)2', 'NH4Cl', 'ZnSO4', 'NaNO3'];
const H_METALS = ['Mg', 'Zn', 'Fe', 'Al']; // react with dilute HCl / H₂SO₄ (p. 36)
const NOBLE_METALS = ['Cu', 'Ag'];
const OXIDE_TYPES = ['acidic', 'basic', 'amphoteric', 'neutral'];
const PAGE = { acid: 35, base: 39, oxide: 44, salt: 48 };
const NAME_PAGE = { acid: 35, base: 40, oxide: 45, salt: 49 };
const POOLS = { acid: ACIDS, base: BASES, oxide: ALL_OXIDES, salt: SALTS };

const LESSON_OF = { acid: 8, base: 9, oxide: 10, salt: 11 };
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

/** A formula with these counts, for wrong options: Fe + 2 × Cl → FeCl2, Al + 3 × SO4 → Al(SO4)3. */
function composed(cation, nc, anion, na, polyatomic) {
  const part = (f, n, poly) => (n === 1 ? f : poly ? `(${f})${n}` : `${f}${n}`);
  return part(cation, nc, cation === 'NH4') + part(anion, na, polyatomic);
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
      id: `whichIs:${kind}`, topic: `kind:${kind}`, lesson: LESSON_OF[kind], page: PAGE[kind],
      prompt: { key: `exam.q.whichIs.${kind}` },
      options: [right, ...others].map((f) => ({ f })),
      why: [{ key: `exam.why.whichIs.${kind}`, params: { formula: { f: right } } }],
      show: [right],
    };
  };
}

function acidRadical({ chem, rng }) {
  const acid = chem.get(pick(known(chem, ACIDS), rng));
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
    acidSalt: { lesson: 11, page: 50, ok: (r) => ['CaCO3', 'MgCO3', 'Na2CO3'].includes(r.reactants[0]) && r.reactants[1] === 'HCl' },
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
    const pool = POOLS[kind];
    const right = chem.get(pick(known(chem, pool), rng));
    const element = right.units?.[0]?.formula ?? Object.keys(atomCounts(right.formula))[0];
    // Look-alikes: other compounds of the same element (FeO for Fe₂O₃, Fe(OH)₃…).
    const relative = kind === 'acid' ? [] : [...chem.species.values()].filter((s) => s !== right && ['oxide', 'base', 'acid', 'salt'].includes(s.category)
      && Object.keys(atomCounts(s.formula)).includes(element));
    const sameKind = known(chem, pool).filter((f) => f !== right.formula).map((f) => chem.get(f));
    const wrong = [...shuffle(relative, rng).slice(0, 2), ...shuffle(sameKind, rng)].filter((s, i, all) => all.indexOf(s) === i).slice(0, 3);
    return {
      id: `nameOf:${kind}`, lesson: LESSON_OF[kind], page: NAME_PAGE[kind],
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

// ---------- More kinds: lists, counting, choosing an equation ----------

const inKind = {
  acid: { right: ACIDS, wrong: [...SALTS, ...BASES, ...OXIDES.basic, ...OXIDES.acidic], lesson: 8, page: 36 },
  base: { right: BASES, wrong: [...SALTS, ...ACIDS, ...OXIDES.basic], lesson: 9, page: 39 },
  alkali: { right: ALKALIS, wrong: INSOLUBLE_BASES, lesson: 9, page: 40, topic: 'alkali' },
  oxide: { right: [...OXIDES.basic, ...OXIDES.acidic], wrong: [...SALTS, ...BASES, ...ACIDS], lesson: 10, page: 44 },
  acidicOxide: { right: OXIDES.acidic, wrong: [...OXIDES.basic, ...OXIDES.neutral], lesson: 10, page: 45, topic: 'oxideType' },
  basicOxide: { right: OXIDES.basic, wrong: [...OXIDES.acidic, ...OXIDES.neutral], lesson: 10, page: 46, topic: 'oxideType' },
  hMetal: { right: H_METALS, wrong: NOBLE_METALS, lesson: 8, page: 36, topic: 'copperNo' },
  salt: { right: SALTS, wrong: [...BASES, ...ACIDS, ...OXIDES.basic], lesson: 11, page: 48 },
};

/** "Which list has only acids?": three formulas each, the wrong ones with an intruder. */
function series(kind) {
  const spec = inKind[kind];
  return ({ chem, rng }) => {
    const good = shuffle(known(chem, spec.right), rng);
    const bad = shuffle(known(chem, spec.wrong), rng);
    const right = good.slice(0, 3);
    const wrong = [0, 1, 2].map((i) => shuffle([...shuffle(good, rng).slice(0, 2), bad[i % bad.length]], rng));
    return {
      id: `series:${kind}`, topic: spec.topic ?? `kind:${kind}`, lesson: spec.lesson, page: spec.page,
      prompt: { key: `exam.q.series.${kind}` },
      options: [right, ...wrong].map((list) => ({ list })),
      why: [{ key: `exam.why.kind.${kind}` }, { key: 'exam.why.series', params: { list: { list: right }, others: { list: [...new Set(wrong.map((w) => w.find((f) => spec.wrong.includes(f))))] } } }],
      show: [],
    };
  };
}

/** "Among these six, how many are oxides?" */
function countOf(kind) {
  const spec = inKind[kind];
  return ({ chem, rng }) => {
    const n = pick([2, 3, 4], rng);
    const right = shuffle(known(chem, spec.right), rng).slice(0, n);
    const list = shuffle([...right, ...shuffle(known(chem, spec.wrong), rng).slice(0, 6 - n)], rng);
    return {
      id: `count:${kind}`, topic: spec.topic ?? `kind:${kind}`, lesson: spec.lesson, page: spec.page,
      prompt: { key: `exam.q.count.${kind}`, params: { list: { list } } },
      options: [n, ...[1, 2, 3, 4, 5].filter((v) => v !== n).slice(n === 4 ? 1 : 0).slice(0, 3)],
      why: [{ key: `exam.why.kind.${kind}` }, { key: 'exam.why.count', params: { list: { list: list.filter((f) => right.includes(f)) }, n } }],
      show: [],
    };
  };
}

/** Name → formula, with wrong subscripts or look-alikes as wrong options. */
function formulaOf(kind) {
  return ({ chem, rng }) => {
    const right = chem.get(pick(known(chem, POOLS[kind]), rng));
    const wrong = right.kind === 'ionic' ? chargeSlips(right, 3)
      : right.category === 'oxide' ? moleculeSlips(right.formula, 3)
        : shuffle(known(chem, POOLS[kind]).filter((f) => f !== right.formula), rng).slice(0, 3);
    return {
      id: `formulaOf:${kind}`, lesson: LESSON_OF[kind], page: NAME_PAGE[kind],
      prompt: { key: 'exam.q.formulaOf', params: { name: { name: right.formula, lower: true } } },
      options: [right.formula, ...wrong].map((f) => ({ f })),
      why: [{ key: `exam.why.name.${kind}` }],
      show: [right.formula],
    };
  };
}

/** What dilute acid (or alkali) reacts with. The wrong options react with neither, or only with the other. */
function reactsWith(what) {
  return ({ chem, rng }) => {
    const acid = what === 'acid';
    const reagent = pick(acid ? ['HCl', 'H2SO4'] : ['NaOH', 'KOH'], rng);
    const right = pick(known(chem, acid ? [...H_METALS, ...INSOLUBLE_BASES, ...OXIDES.basic] : ['HCl', 'H2SO4', 'HNO3', ...OXIDES.acidic]), rng);
    const wrong = shuffle(known(chem, acid ? [...NOBLE_METALS, ...OXIDES.acidic, ...OXIDES.neutral] : [...OXIDES.basic.filter((f) => !['CaO', 'Na2O', 'K2O', 'BaO', 'Li2O'].includes(f)), 'NaCl', 'KCl', 'Mg(OH)2', 'Cu', ...OXIDES.neutral]), rng).slice(0, 3);
    return {
      id: `reactsWith:${what}`, lesson: acid ? 8 : 9, page: acid ? 36 : 41,
      prompt: { key: 'exam.q.reactsWith', params: { reagent: { f: reagent } } },
      options: [right, ...wrong].map((f) => ({ f })),
      why: [{ key: `exam.why.reactsWith.${what}`, params: { formula: { f: right }, reagent: { f: reagent } } }],
      show: [right],
    };
  };
}

/** Which of four equations is a neutralisation, or a metal with an acid. */
function whichEquation(type) {
  const specs = {
    acidBase: { lesson: 9, page: 41, topic: 'neutralisation', others: ['metalAcid', 'oxygen', 'heating'] },
    metalAcid: { lesson: 8, page: 36, topic: 'acidMetalGas', others: ['acidBase', 'oxygen', 'oxideAcid'] },
    oxideBase: { lesson: 10, page: 45, topic: 'acidicOxide', others: ['metalAcid', 'acidBase', 'oxideAcid'] },
  };
  const spec = specs[type];
  return ({ chem, rng }) => {
    const of = (t) => pick(chem.reactions.filter((r) => (t === 'heating'
      ? r.type === t && r.reactants.length === 1 && INSOLUBLE_BASES.includes(r.reactants[0])
      : (r.type === t || (t === 'oxygen' && ['metalNonmetal', 'nonmetalOxygen'].includes(r.type))) && EQUATION_TYPES[t].ok(r))), rng);
    const right = of(type);
    return {
      id: `whichEquation:${type}`, topic: spec.topic, lesson: spec.lesson, page: spec.page,
      prompt: { key: `exam.q.whichEquation.${type}` },
      options: [right, ...spec.others.map(of)].map((r) => ({ eq: r })),
      why: [{ key: `exam.why.eq.${type}`, params: { equation: { eq: right } } }],
      show: [],
    };
  };
}

function litmus({ rng }) {
  const [formula, colour] = pick([['HCl', 'red'], ['H2SO4', 'red'], ['HNO3', 'red'], ['NaOH', 'blue'], ['KOH', 'blue'], ['Ca(OH)2', 'blue'], ['Ba(OH)2', 'blue'], ['NaCl', 'same'], ['Na2SO4', 'same']], rng);
  return {
    id: 'litmus', topic: colour === 'red' ? 'acidLitmus' : 'baseLitmus', lesson: colour === 'red' ? 8 : 9, page: colour === 'red' ? 36 : 43,
    prompt: { key: 'exam.q.litmus', params: { formula: { f: formula } } },
    options: [colour, ...['red', 'blue', 'same', 'pink'].filter((x) => x !== colour)].map((x) => ({ key: `exam.colour.${x}` })),
    why: [{ key: `exam.why.litmus.${colour}`, params: { formula: { f: formula } } }],
    show: [formula],
  };
}

const litmusFor = (lesson) => (env) => {
  const q = litmus(env);
  return q.lesson === lesson ? q : null;
};

function phStrongest({ rng }) {
  const most = pick(['acidic', 'basic'], rng);
  const values = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], rng).slice(0, 4).sort((a, b) => (most === 'acidic' ? a - b : b - a));
  return {
    id: 'phStrongest', topic: 'comparePh', lesson: 9, page: 42,
    prompt: { key: `exam.q.phMost.${most}` },
    options: values.map((v) => ({ key: 'exam.ph', params: { value: v } })),
    why: [{ key: `exam.why.phMost.${most}`, params: { value: values[0] } }],
    show: [],
  };
}

/** "Which of these is an amphoteric oxide?": one of each type. */
function oxideOfType({ chem, rng }) {
  const type = pick(OXIDE_TYPES, rng);
  const one = (t) => pick(known(chem, OXIDES[t]), rng);
  const right = one(type);
  return {
    id: 'oxideOfType', topic: 'oxideType', lesson: 10, page: 46,
    prompt: { key: `exam.q.oxideOfType.${type}` },
    options: [right, ...OXIDE_TYPES.filter((t) => t !== type).map(one)].map((f) => ({ f })),
    why: [{ key: `exam.why.oxide.${type}`, params: { formula: { f: right } } }],
    show: [right],
  };
}

function massFromMoles({ chem, masses, rng }) {
  const formula = pick(known(chem, ['NaCl', 'CaCO3', 'CuSO4', 'H2SO4', 'NaOH', 'MgO', 'Fe2O3', 'KOH', 'ZnCl2']), rng);
  const n = pick([0.1, 0.2, 0.25, 0.4, 0.5, 1.5], rng);
  const M = molarMass(formula, masses);
  const m = tidy(n * M);
  const values = numbers(m, [Math.round((M / n) * 100) / 100, M, m * 2, m / 2]);
  if (values.length < 4) return null;
  return {
    id: 'massFromMoles', lesson: 3, page: 17,
    prompt: { key: 'exam.q.massFromMoles', params: { n, formula: { f: formula } } },
    options: values.map((v) => ({ key: 'exam.unit.g', params: { value: v } })),
    why: [{ key: 'exam.why.calc.m', params: { n, M, m } }],
    show: [],
  };
}

function molesFromVolume({ rng }) {
  const gas = pick(['CO2', 'O2', 'H2', 'N2', 'SO2'], rng);
  const n = pick([0.1, 0.2, 0.3, 0.4, 0.5, 2, 3], rng);
  const V = tidy(n * MOLAR_VOLUME);
  return {
    id: 'molesFromVolume', lesson: 3, page: 18,
    prompt: { key: 'exam.q.molesFromVolume', params: { V, formula: { f: gas } } },
    options: numbers(n, [n * 2, n / 2, n * 10, n * 5]).map((v) => ({ key: 'exam.unit.mol', params: { value: v } })),
    why: [{ key: 'exam.why.calc.nV', params: { V, n } }],
    show: [],
  };
}

function particles({ rng }) {
  const gas = pick(['CO2', 'O2', 'H2O', 'Fe2O3', 'SO2', 'NaCl'], rng);
  const n = pick([0.1, 0.25, 0.5, 2, 3], rng);
  const N = tidy(n * 6.022);
  return {
    id: 'particles', topic: 'moleDef', lesson: 3, page: 16,
    prompt: { key: 'exam.q.particles', params: { n, formula: { f: gas } } },
    options: numbers(N, [6.022, tidy(6.022 / n), N * 2, N / 2]).map((v) => ({ key: 'exam.unit.particles', params: { value: v } })),
    why: [{ key: 'exam.why.particles', params: { n, N } }],
    show: [],
  };
}

function versusAir({ masses, rng }) {
  const light = ['H2', 'N2', 'CO', 'NH3', 'CH4'];
  const heavy = ['O2', 'CO2', 'SO2', 'Cl2', 'NO2'];
  const lighter = rng() < 0.5;
  const right = pick(lighter ? light : heavy, rng);
  return {
    id: 'versusAir', topic: 'caveCO2', lesson: 3, page: 19,
    prompt: { key: lighter ? 'exam.q.lighterAir' : 'exam.q.heavierAir' },
    options: [right, ...shuffle(lighter ? heavy : light, rng).slice(0, 3)].map((f) => ({ f })),
    why: [{ key: lighter ? 'exam.why.lighterAir' : 'exam.why.heavierAir', params: { formula: { f: right }, M: molarMass(right, masses) } }],
    show: [],
  };
}

function soluteMass({ rng }) {
  const [m, C] = pick([[200, 5], [150, 10], [50, 20], [300, 15], [400, 0.9], [250, 8], [120, 25]], rng);
  const salt = pick(['NaCl', 'NaOH', 'KNO3', 'CuSO4'], rng);
  const ms = tidy((m * C) / 100);
  const values = numbers(ms, [m / C, m * C, ms * 2, m - ms].map((v) => Math.round(v * 100) / 100));
  if (values.length < 4) return null;
  return {
    id: 'soluteMass', lesson: 4, page: 21,
    prompt: { key: 'exam.q.soluteMass', params: { m, C, formula: { f: salt } } },
    options: values.map((v) => ({ key: 'exam.unit.g', params: { value: v } })),
    why: [{ key: 'exam.why.soluteMass', params: { m, C, ms } }],
    show: [],
  };
}

function solubilityQ({ rng }) {
  const [mct, water] = pick([[18, 50], [7.2, 20], [53, 250], [40, 200], [72, 200], [15, 60], [90, 250]], rng);
  const S = tidy((mct / water) * 100);
  const values = numbers(S, [Math.round((mct / (mct + water)) * 10000) / 100, mct, tidy(mct * 2), water / mct * 10].map((v) => Math.round(v * 100) / 100));
  if (values.length < 4) return null;
  return {
    id: 'solubilityQ', topic: 'solubility', lesson: 4, page: 21,
    prompt: { key: 'exam.q.solubility', params: { mct, water } },
    options: values.map((v) => ({ key: 'exam.unit.solubility', params: { value: v } })),
    why: [{ key: 'exam.why.solubility', params: { mct, water, S } }],
    show: [],
  };
}

function molesInSolution({ rng }) {
  const [mL, C] = pick([[200, 0.5], [500, 0.2], [100, 2], [250, 1], [300, 0.1], [400, 1.5]], rng);
  const formula = pick(['HCl', 'NaOH', 'H2SO4', 'NaCl'], rng);
  const n = tidy((mL / 1000) * C);
  const values = numbers(n, [mL * C, tidy(C / (mL / 1000)), n * 2, n * 10]);
  return {
    id: 'molesInSolution', lesson: 4, page: 22,
    prompt: { key: 'exam.q.molesInSolution', params: { mL, C, formula: { f: formula } } },
    options: values.map((v) => ({ key: 'exam.unit.mol', params: { value: v } })),
    why: [{ key: 'exam.why.calc.nC', params: { mL, L: tidy(mL / 1000), C, n } }],
    show: [],
  };
}

const schoolReactions = (chem) => chem.reactions.filter((r) => Object.entries(EQUATION_TYPES).some(([t, spec]) => (r.type === t || t === 'oxygen') && spec.ok(r)) && r.coefficients.some((c) => c > 1));

/** Four versions of one equation: only one balances. */
function balancedEquation({ chem, rng }) {
  const reaction = pick(schoolReactions(chem), rng);
  const wrong = [];
  for (let i = 0; i < 40 && wrong.length < 3; i++) {
    const coefs = reaction.coefficients.map((c) => (rng() < 0.45 ? pick([1, 2, 3].filter((v) => v !== c), rng) : c));
    if (firstUnbalanced(reaction, coefs) && !wrong.some((w) => w.join() === coefs.join())) wrong.push(coefs);
  }
  return {
    id: 'balancedEquation', lesson: 5, page: 26,
    prompt: { key: 'exam.q.balancedEquation' },
    options: [reaction.coefficients, ...wrong].map((coefficients) => ({ eq: { ...reaction, coefficients } })),
    why: [{ key: 'exam.why.coefficient', params: { equation: { eq: reaction } } }],
    show: [],
  };
}

function coefficientSum({ chem, rng }) {
  const reaction = pick(schoolReactions(chem), rng);
  const sum = reaction.coefficients.reduce((a, b) => a + b, 0);
  return {
    id: 'coefficientSum', lesson: 5, page: 26,
    prompt: { key: 'exam.q.coefficientSum', params: { equation: { eq: { ...reaction, coefficients: reaction.coefficients.map(() => 1) } } } },
    options: [sum, ...shuffle([sum - 1, sum + 1, sum + 2, sum - 2].filter((v) => v > 2), rng).slice(0, 3)],
    why: [{ key: 'exam.why.coefficientSum', params: { equation: { eq: reaction }, sum } }],
    show: [],
  };
}

function massLaw({ masses, rng }) {
  const [metal, oxide, ratio, o] = pick([['Mg', 'MgO', 1, 1], ['Cu', 'CuO', 1, 1], ['Zn', 'ZnO', 1, 1], ['Ca', 'CaO', 1, 1], ['Al', 'Al2O3', 2, 3]], rng);
  const n = pick([0.1, 0.2, 0.3, 0.4], rng);
  const m1 = tidy(n * ratio * masses.get(metal));
  const mO = tidy(n * o * 16);
  const m2 = tidy(m1 + mO);
  const values = numbers(mO, [m1 + m2, mO * 2, mO / 2, m1]);
  if (values.length < 4) return null;
  return {
    id: 'massLawCalc', topic: 'massLaw', lesson: 5, page: 25,
    prompt: { key: 'exam.q.massLaw', params: { m1, m2, metal: { name: metal, lower: true }, oxide: { f: oxide } } },
    options: values.map((v) => ({ key: 'exam.unit.g', params: { value: v } })),
    why: [{ key: 'exam.why.massLaw', params: { m1, m2, mO, oxide: { f: oxide }, metal: { f: metal } } }],
    show: [],
  };
}

/** Bài 6: moles of one substance from another, with the equation given. */
function moleRatio({ chem, rng }) {
  const reaction = pick(schoolReactions(chem), rng);
  const all = [...reaction.reactants, ...reaction.products];
  const [i, j] = shuffle(all.map((_, k) => k), rng).filter((k, _, l) => k === l[0] || reaction.coefficients[k] !== reaction.coefficients[l[0]]);
  if (j === undefined) return null;
  const n = tidy(pick([0.1, 0.2, 0.3], rng) * reaction.coefficients[i]);
  const nb = tidy((n * reaction.coefficients[j]) / reaction.coefficients[i]);
  const values = numbers(nb, [n, (n * reaction.coefficients[i]) / reaction.coefficients[j], nb * 2, nb / 2, nb * 3].map((v) => Math.round(v * 1000) / 1000));
  if (values.length < 4) return null;
  return {
    id: 'moleRatio', lesson: 6, page: 28,
    prompt: { key: 'exam.q.moleRatio', params: { equation: { eq: reaction }, n, a: { f: all[i] }, b: { f: all[j] } } },
    options: values.map((v) => ({ key: 'exam.unit.mol', params: { value: v } })),
    why: [{ key: 'exam.why.calc.ratio', params: { equation: { eq: reaction }, a: { f: all[i] }, b: { f: all[j] }, n, nb } }],
    show: [],
  };
}

function gasFromMetal({ chem, masses, rng }) {
  const metal = pick(['Mg', 'Zn', 'Fe'], rng);
  const reaction = chem.reactions.find((r) => r.type === 'metalAcid' && r.reactants[0] === metal && r.reactants[1] === 'HCl');
  const n = pick([0.1, 0.2, 0.3, 0.5], rng);
  const V = tidy(n * MOLAR_VOLUME);
  return {
    id: 'gasFromMetal', lesson: 6, page: 28,
    prompt: { key: 'exam.q.gasFromMetal', params: { m: tidy(n * masses.get(metal)), metal: { f: metal }, equation: { eq: reaction } } },
    options: numbers(V, [V * 2, V / 2, n * 22.4]).map((v) => ({ key: 'exam.unit.L', params: { value: v } })),
    why: [{ key: 'exam.why.gasFromMetal', params: { n, V, metal: { f: metal } } }],
    show: [],
  };
}

function yieldQ({ rng }) {
  const [theory, real] = pick([[5.6, 4.2], [10, 8], [20, 15], [12, 10.8], [8, 5.6], [16, 14.4], [25, 15]], rng);
  const H = tidy((real / theory) * 100);
  const values = numbers(H, [100 - H, Math.round((theory / real) * 10000) / 100, H / 2, H + 5]);
  return {
    id: 'yieldQ', lesson: 6, page: 29,
    prompt: { key: 'exam.q.yield', params: { theory, real } },
    options: values.slice(0, 4).map((v) => ({ key: 'exam.unit.percent', params: { value: v } })),
    why: [{ key: 'exam.why.yield', params: { theory, real, H } }],
    show: [],
  };
}

function solubleSalt({ chem, rng }) {
  const no = known(chem, ['AgCl', 'BaSO4', 'CaCO3', 'BaCO3', 'MgCO3']);
  const yes = known(chem, ['NaCl', 'KNO3', 'CuSO4', 'Na2SO4', 'ZnCl2', 'NaNO3', 'Na2CO3', 'AgNO3', 'K2SO4', 'BaCl2']);
  const wantNo = rng() < 0.5;
  const right = pick(wantNo ? no : yes, rng);
  return {
    id: 'solubleSalt', lesson: 11, page: 49,
    prompt: { key: wantNo ? 'exam.q.insolubleSalt' : 'exam.q.solubleSalt' },
    options: [right, ...shuffle(wantNo ? yes : no, rng).slice(0, 3)].map((f) => ({ f })),
    why: [{ key: 'exam.why.solubleSalt' }],
    show: [right],
  };
}

function metalPushes({ rng }) {
  const right = pick(['Fe', 'Zn', 'Mg', 'Al'], rng);
  return {
    id: 'metalPushes', topic: 'ironCuso4', lesson: 11, page: 50,
    prompt: { key: 'exam.q.metalPushes' },
    options: [right, 'Cu', 'Ag', 'Au'].map((f) => ({ f })),
    why: [{ key: 'exam.why.metalPushes', params: { metal: { f: right } } }],
    show: [],
  };
}

function fertilizer({ rng }) {
  const [formula, kind] = pick([['NH4NO3', 'N'], ['NaNO3', 'N'], ['(NH2)2CO', 'N'], ['KCl', 'K'], ['K2SO4', 'K'], ['Ca(H2PO4)2', 'P'], ['Ca3(PO4)2', 'P']], rng);
  return {
    id: 'fertilizer', lesson: 12, page: 54,
    prompt: { key: 'exam.q.fertilizer', params: { formula: { f: formula } } },
    options: [kind, ...['N', 'P', 'K', 'NPK'].filter((k) => k !== kind)].map((k) => ({ key: `exam.fert.${k}` })),
    why: [{ key: `exam.why.fert.${kind}`, params: { formula: { f: formula } } }],
    show: [],
  };
}

const TEMPLATES = {
  8: [whichIs('acid'), acidRadical, noReactMetal, whichSalt('metalAcid'), series('acid'), series('hMetal'), countOf('acid'), countOf('hMetal'), nameOf('acid'), formulaOf('acid'), reactsWith('acid'), whichEquation('metalAcid'), litmusFor(8)],
  9: [whichIs('base'), nameOf('base'), formulaOf('base'), alkali, phNature, phStrongest, whichSalt('acidBase'), series('base'), series('alkali'), countOf('base'), countOf('alkali'), reactsWith('base'), whichEquation('acidBase'), litmusFor(9)],
  10: [whichIs('oxide'), oxideType, oxideOfType, oxideReacts('base'), oxideReacts('acid'), nameOf('oxide'), formulaOf('oxide'), oxideFromOxygen, whichSalt('oxideAcid'), series('oxide'), series('acidicOxide'), series('basicOxide'), countOf('oxide'), countOf('acidicOxide'), whichEquation('oxideBase')],
  3: [molarMassQ, molesFromMass, massFromMoles, gasVolume, molesFromVolume, gasDensity, particles, versusAir],
  4: [percentConc, molarConc, soluteMass, solubilityQ, molesInSolution],
  5: [coefficient, balancedEquation, coefficientSum, massLaw],
  6: [moleRatio, gasFromMetal, yieldQ],
  11: [whichIs('salt'), nameOf('salt'), formulaOf('salt'), series('salt'), whichSalt('acidSalt'), solubleSalt, metalPushes],
  12: [fertilizer],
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

/** What makes two questions the same: the kind, the wording and the right answer. */
const exactKey = (q) => fingerprint([q.id, q.prompt, q.options[0]]);

/**
 * Questions not seen for longest come first. A generated kind may come back after two tests when its content is new.
 * `used` holds topics already asked, so no idea comes up twice in one test.
 */
function choicesFor(lesson, count, env, used) {
  const { rng, seen } = env;
  const made = (TEMPLATES[lesson] ?? []).map((make) => freshest(() => make(env), (q) => seen.age(exactKey(q)))).filter(Boolean);
  const priority = (q, generated) => {
    if (generated && seen.age(exactKey(q)) === Infinity && seen.age(q.id) >= 3) return Infinity;
    return seen.age(q.id);
  };
  const candidates = alternate(
    shuffle(made, rng).map((q) => ({ q, age: priority(q, true) })),
    shuffle(env.bank.choice.filter((b) => b.lesson === lesson).map(fromBank), rng).map((q) => ({ q, age: priority(q, false) })),
    rng,
  ).sort((a, b) => (a.age === b.age ? 0 : b.age - a.age));
  const out = [];
  for (const { q } of candidates) {
    if (out.length === count) break;
    if (used.has(q.id) || used.has(q.topic) || q.options.length !== 4) continue;
    if (new Set(q.options.map((o) => JSON.stringify(o))).size !== 4) continue;
    used.add(q.id);
    if (q.topic) used.add(q.topic);
    env.keys.push(q.id, exactKey(q));
    out.push(shuffled(q, rng));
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
    const pool = chem.reactions.filter((r) => (r.type === type || (type === 'oxygen' && ['metalNonmetal', 'nonmetalOxygen'].includes(r.type))) && spec.ok(r));
    const reaction = freshest(() => pick(pool, rng), (r) => env.seen.age(`eq:${r.id}`));
    env.keys.push(`eq:${reaction.id}`);
    const all = [...reaction.reactants, ...reaction.products];
    // The last one asks for a coefficient, when there's one bigger than 1; the others for a formula.
    const coefs = all.map((_, j) => j).filter((j) => reaction.coefficients[j] > 1);
    let at;
    let answer;
    if (i === 2 && coefs.length) {
      at = pick(coefs, rng);
      answer = { type: 'coef', value: reaction.coefficients[at] };
    } else {
      // Usually the product that isn't water; sometimes a starting substance, worked out from the product.
      const compounds = all.map((_, j) => j).filter((j) => chem.get(all[j])?.units && all[j] !== 'H2O');
      const made = compounds.filter((j) => j >= reaction.reactants.length);
      const start = compounds.filter((j) => j < reaction.reactants.length);
      at = i === 1 && start.length ? pick(start, rng) : made[0] ?? reaction.reactants.length;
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
    const pool = shuffle(fresh.length ? fresh : env.bank.blanks.filter((b) => b.lesson === lesson), env.rng);
    const age = (b) => env.seen.age(`blank:${b.id}`);
    const item = pool.reduce((best, b) => (age(b) > age(best) ? b : best));
    used.add(item.topic ?? item.id);
    env.keys.push(`blank:${item.id}`);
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
  const blanks = kinds.map((kind, i) => {
    const toName = i === 2;
    const key = (f) => `name:${f}:${toName}`;
    const formula = freshest(() => pick(known(chem, POOLS[kind]), rng), (f) => Math.min(env.seen.age(key(f)), env.seen.age(`name:${f}:${!toName}`)));
    env.keys.push(key(formula));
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

/** The scenario not seen for longest, with substances not used lately either. */
function calculation(env) {
  const what = (q) => `${q.kind}:${q.blanks[0].answer.reaction.id}`;
  const q = freshest(() => calculations(env).reduce((best, c) => (env.seen.age(c.kind) > env.seen.age(best.kind) ? c : best)), (c) => Math.min(env.seen.age(c.kind), env.seen.age(what(c))));
  env.keys.push(q.kind, what(q));
  return q;
}

// ---------- The test ----------

/**
 * @param env { chem, masses: Map(symbol → mass), bank: data/exam8.json, recent: the `keys` of recent tests, newest first }
 * @returns {{ seed, choice: Question[], fill: { id, prompt, blanks }[], keys: string[] }}
 */
export function generateExam({ chem: allChem, masses, bank, seed = Date.now(), recent = [] }) {
  const rng = createRng(seed);
  // Grade 8 acids are dilute: no reactions of concentrated or oxidising acids.
  const chem = Object.create(allChem, { reactions: { value: allChem.reactions.filter((r) => !r.oxidising && !Object.values(r.labels ?? {}).includes('conc')) } });
  const env = { chem, masses, bank, rng, seen: memory(recent), keys: [] };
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
  return { seed, choice: shuffle([...focus, ...others], rng).sort((a, b) => a.lesson - b.lesson), fill, keys: env.keys };
}

// ---------- Marking ----------

const plainWord = (text) => normalizeInput(String(text)).toLowerCase().replace(/[.。]+$/, '').replace(/\s+/g, ' ').trim();

/**
 * Checks one blank.
 * @param ctx { chem, chemNames, elementName, lang }
 * @returns {{ correct, warnings: {key, params}[], credit?, problem? }} credit: part marks (an unbalanced equation gets 0.5)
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
  if (a.type === 'equation') return checkEquation(text, a.reaction, ctx.chem);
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

const creditOf = (r) => r.credit ?? Number(r.correct);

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
    l.got += mark * Number(got);
  };
  const choice = exam.choice.map((q, i) => {
    const right = answers.choice[i] === q.answer;
    add(q.lesson, EXAM.choiceMark, right);
    return right;
  });
  const fill = exam.fill.map((q, i) => q.blanks.map((b, j) => {
    const r = checkBlank(b, answers.fill[i]?.[j], ctx);
    add(b.lesson, EXAM.blankMark, creditOf(r));
    return r;
  }));
  const partChoice = choice.filter(Boolean).length * EXAM.choiceMark;
  const partFill = fill.flat().reduce((sum, r) => sum + creditOf(r), 0) * EXAM.blankMark;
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

