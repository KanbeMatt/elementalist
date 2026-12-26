// The last question of the mock test: write and balance the equation, then calculate (SPEC §P9).
import { shuffle } from '../random.js';
import { MOLAR_VOLUME, molarMass, tidy } from '../chem/moles.js';

const METALS = ['Mg', 'Zn', 'Fe', 'Al'];
const n0 = [0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5];
const pairs = (as, bs) => as.flatMap((a) => bs.map((b) => [a, b]));

// given / ask: [index in reactants-then-products, what is measured: m, V (gas) or C (solution)].
const SCENARIOS = {
  metalGas: { type: 'metalAcid', lesson: 8, page: 36, pairs: pairs(METALS, ['HCl', 'H2SO4']), given: [0, 'm'], ask: [3, 'V'] },
  metalSalt: { type: 'metalAcid', lesson: 8, page: 36, pairs: pairs(METALS, ['HCl', 'H2SO4']), given: [0, 'm'], ask: [2, 'm'] },
  gasMetal: { type: 'metalAcid', lesson: 8, page: 36, pairs: pairs(['Mg', 'Zn', 'Fe'], ['HCl', 'H2SO4']), given: [3, 'V'], ask: [0, 'm'] },
  neutral: { type: 'acidBase', lesson: 9, page: 41, pairs: pairs(['NaOH', 'KOH'], ['HCl', 'H2SO4', 'HNO3']), given: [0, 'C'], ask: [2, 'm'] },
  baseSolid: { type: 'acidBase', lesson: 9, page: 41, pairs: pairs(['Cu(OH)2', 'Mg(OH)2', 'Fe(OH)3'], ['HCl', 'H2SO4']), given: [0, 'm'], ask: [2, 'm'] },
  oxideSalt: { type: 'oxideAcid', lesson: 10, page: 46, pairs: pairs(['CuO', 'MgO', 'ZnO', 'CaO', 'Fe2O3', 'Al2O3'], ['HCl', 'H2SO4']).filter(([o, a]) => !(o === 'CaO' && a === 'H2SO4')), given: [0, 'm'], ask: [2, 'm'] },
  limewater: { type: 'oxideBase', lesson: 10, page: 45, pairs: pairs(['CO2', 'SO2'], ['Ca(OH)2', 'Ba(OH)2']), given: [0, 'V'], ask: [2, 'm'] },
  burnGas: { type: ['metalNonmetal', 'nonmetalOxygen'], lesson: 10, page: 44, pairs: pairs(['Mg', 'Al', 'Zn', 'S', 'C', 'P'], ['O2']), given: [0, 'm'], ask: [1, 'V'] },
  burnOxide: { type: ['metalNonmetal', 'nonmetalOxygen'], lesson: 10, page: 44, pairs: pairs(['Mg', 'Al', 'Zn', 'Cu', 'P'], ['O2']), given: [0, 'm'], ask: [2, 'm'] },
  carbonate: { type: 'acidSalt', lesson: 11, page: 50, pairs: pairs(['CaCO3', 'MgCO3', 'Na2CO3'], ['HCl']), given: [0, 'm'], ask: [4, 'V'] },
};
export const CALCULATION_KINDS = Object.keys(SCENARIOS);

/** Every scenario once, in random order, each with random substances and amounts. */
export function calculations(env) {
  return shuffle(CALCULATION_KINDS, env.rng).map((kind) => calculation(kind, env)).filter(Boolean);
}

export function calculation(kind, { chem, masses, rng }) {
  const spec = SCENARIOS[kind];
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const [a, b] = pick(spec.pairs);
  const reaction = chem.reactions.find((r) => [spec.type].flat().includes(r.type) && r.reactants.length === 2 && r.reactants[0] === a && r.reactants[1] === b);
  if (!reaction) return null;
  const all = [...reaction.reactants, ...reaction.products];
  const [gi, gKind] = spec.given;
  // The salt is always asked for as "the salt": naming it would give the equation away.
  const ai = spec.ask[1] === 'V' && kind === 'carbonate' ? all.indexOf('CO2') : spec.ask[0];
  const aKind = spec.ask[1];
  const n = pick(n0);
  const nAsk = tidy((n * reaction.coefficients[ai]) / reaction.coefficients[gi]);
  const [fg, fa] = [all[gi], all[ai]];

  const given = {};
  const M = molarMass(fg, masses);
  let whyGiven;
  if (gKind === 'm') {
    given.m = tidy(n * M);
    whyGiven = { key: 'exam.why.calc.n', params: { m: given.m, M, n } };
  } else if (gKind === 'V') {
    given.V = tidy(n * MOLAR_VOLUME);
    whyGiven = { key: 'exam.why.calc.nV', params: { V: given.V, n } };
  } else {
    given.C = pick([0.5, 1, 2]);
    given.mL = tidy((n / given.C) * 1000);
    whyGiven = { key: 'exam.why.calc.nC', params: { mL: given.mL, L: tidy(n / given.C), C: given.C, n } };
  }

  const Ma = molarMass(fa, masses);
  const value = tidy(aKind === 'V' ? nAsk * MOLAR_VOLUME : nAsk * Ma);
  const whyAsk = aKind === 'V'
    ? { key: 'exam.why.calc.V', params: { n: nAsk, V: value } }
    : { key: 'exam.why.calc.m', params: { n: nAsk, M: Ma, m: value } };
  const low = (f) => ({ name: f, lower: true });
  return {
    id: 'calculation', kind: `calc:${kind}`,
    prompt: { key: `exam.fill.calc.${kind}`, params: { ...given, a: low(a), b: low(b) } },
    blanks: [
      {
        lesson: spec.lesson, page: spec.page, shown: { key: 'exam.fill.calc.equation' },
        answer: { type: 'equation', reaction }, why: [{ key: 'exam.why.calc.equation' }], show: [fa].filter((f) => chem.get(f)?.units),
      },
      { lesson: 6, page: 28, shown: { key: 'exam.fill.calc.nOf', params: { name: low(fg) } }, answer: { type: 'number', value: n, unit: 'n' }, why: [whyGiven], show: [] },
      {
        lesson: 6, page: 28, shown: { key: `exam.fill.calc.ask.${kind}` }, answer: { type: 'number', value, unit: aKind },
        why: [{ key: 'exam.why.calc.ratio', params: { equation: { eq: reaction }, a: { f: fg }, b: { f: fa }, n, nb: nAsk } }, whyAsk], show: [],
      },
    ],
  };
}
