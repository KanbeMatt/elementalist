// The solubility chart (SPEC §O6): every cell, and the rules that explain it. Pure.
import { isSoluble, SLIGHTLY_SOLUBLE, DECOMPOSES_IN_WATER } from '../chem/solubility.js';

// The simple view; the rest is behind "Show all". O²⁻ isn't on the chart: school charts leave oxides out.
const SIMPLE_CATIONS = ['H^+', 'K^+', 'Na^+', 'Li^+', 'NH4^+', 'Ba^2+', 'Ca^2+', 'Mg^2+', 'Al^3+', 'Zn^2+', 'Fe^2+', 'Fe^3+', 'Pb^2+', 'Cu^2+', 'Ag^+'];
const EXTRA_CATIONS = ['Cu^+', 'Sn^2+', 'Sn^4+', 'Mn^2+', 'Cr^3+', 'Hg^2+', 'Ni^2+'];
const SIMPLE_ANIONS = ['NO3^-', 'Cl^-', 'Br^-', 'I^-', 'SO4^2-', 'OH^-', 'S^2-', 'CO3^2-', 'SO3^2-', 'PO4^3-'];
const EXTRA_ANIONS = ['F^-', 'NO2^-', 'HCO3^-', 'HSO4^-', 'H2PO4^-', 'HPO4^2-'];

export function chartIons(showAll = false) {
  return {
    cations: showAll ? [...SIMPLE_CATIONS, ...EXTRA_CATIONS] : SIMPLE_CATIONS,
    anions: showAll ? [...SIMPLE_ANIONS, ...EXTRA_ANIONS] : SIMPLE_ANIONS,
  };
}

/**
 * The rules to remember. `base`: what the anions usually do; `except`: cations that do the opposite;
 * `exceptFor`: extra exceptions for one anion. Rules about cations come before rules about anions.
 */
export const RULES = [
  { id: 'groupOne', cations: ['Li^+', 'Na^+', 'K^+', 'NH4^+'], base: 'soluble' },
  { id: 'nitrate', anions: ['NO3^-'], base: 'soluble', except: [] },
  { id: 'halide', anions: ['Cl^-', 'Br^-', 'I^-'], base: 'soluble', except: ['Ag^+', 'Pb^2+', 'Cu^+'], exceptFor: { 'I^-': ['Hg^2+'] } },
  { id: 'sulfate', anions: ['SO4^2-'], base: 'soluble', except: ['Ba^2+', 'Pb^2+', 'Ca^2+', 'Ag^+'] },
  { id: 'hydroxide', anions: ['OH^-'], base: 'insoluble', except: ['Ba^2+'] },
  { id: 'sulfide', anions: ['S^2-'], base: 'insoluble', except: ['Mg^2+', 'Ca^2+', 'Ba^2+'] },
  { id: 'carbonate', anions: ['CO3^2-', 'SO3^2-', 'PO4^3-', 'HPO4^2-'], base: 'insoluble', except: [] },
  { id: 'acid', cations: ['H^+'], base: 'soluble' },
  { id: 'fluoride', anions: ['F^-'], base: 'soluble', except: ['Mg^2+', 'Ca^2+', 'Ba^2+', 'Pb^2+'], extra: true },
  { id: 'acidSalt', anions: ['HCO3^-', 'HSO4^-', 'H2PO4^-'], base: 'soluble', except: [], extra: true },
  { id: 'nitrite', anions: ['NO2^-'], base: 'soluble', except: ['Ag^+'], extra: true },
];

/** The rule that decides a pair, and what it says: 'soluble' | 'insoluble'. */
export function ruleFor(cationId, anionId) {
  const rule = RULES.find((r) => r.cations?.includes(cationId)) ?? RULES.find((r) => r.anions?.includes(anionId));
  const isException = [...(rule.except ?? []), ...(rule.exceptFor?.[anionId] ?? [])].includes(cationId);
  const opposite = rule.base === 'soluble' ? 'insoluble' : 'soluble';
  return { rule, says: isException ? opposite : rule.base };
}

/**
 * One cell: { status: 'soluble' | 'insoluble' | 'slight' | 'none', formula, species, rule }.
 * 'none': the compound doesn't exist, or breaks down in water.
 */
export function chartCell(chem, cationId, anionId) {
  const species = [...chem.species.values()]
    .find((s) => ['ionic', 'acid'].includes(s.kind) && s.ions[0].ion.id === cationId && s.ions[1].ion.id === anionId);
  if (!species || species.unstable || DECOMPOSES_IN_WATER.includes(species.formula)) {
    return { status: 'none', formula: species?.formula ?? null, species: species ?? null, rule: null };
  }
  const dissolves = species.kind === 'acid' || isSoluble(cationId, anionId);
  const status = SLIGHTLY_SOLUBLE.includes(species.formula) ? 'slight' : dissolves ? 'soluble' : 'insoluble';
  return { status, formula: species.formula, species, rule: ruleFor(cationId, anionId).rule };
}

/** Map "cation|anion" → cell for every pair on the full chart. */
export function buildChart(chem) {
  const { cations, anions } = chartIons(true);
  return new Map(cations.flatMap((c) => anions.map((a) => [`${c}|${a}`, chartCell(chem, c, a)])));
}

/** Colour key of a solid ("redBrown"), or null when it isn't a well-known one. */
export function solidColor(appearance, formula) {
  return Object.keys(appearance.solids).find((key) => appearance.solids[key].includes(formula)) ?? null;
}
