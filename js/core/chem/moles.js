// Mole calculations (SPEC Part N): molar mass, question numbers, answer parsing and mistake detection. Pure.
import { atomCounts, display } from './formula.js';
import { levelIndex, LEVELS } from './chem.js';

/** Litres per mole of any gas at 25 °C and 1 bar (đkc). */
export const MOLAR_VOLUME = 24.79;
const OLD_MOLAR_VOLUME = 22.4; // 0 °C and 1 atm: the usual mix-up
const TOLERANCE = 0.01;

/** What each kind of question gives and asks for. */
export const MOLE_KINDS = {
  massToMoles: { given: 'm', asked: 'n' },
  molesToMass: { given: 'n', asked: 'm' },
  volumeToMoles: { given: 'V', asked: 'n' },
  molesToVolume: { given: 'n', asked: 'V' },
  massToVolume: { given: 'm', asked: 'V' },
  volumeToMass: { given: 'V', asked: 'm' },
};
export const UNITS = { n: 'mol', m: 'g', V: 'L' };

// Amounts of substance to build questions from, so the answers come out clean (§N4).
const AMOUNTS = {
  easy: [0.1, 0.2, 0.3, 0.5, 1, 2],
  medium: [0.05, 0.15, 0.25, 0.4, 0.75, 1.5],
  hard: [0.01, 0.02, 0.025, 0.035, 0.125],
};
export function amountsFor(difficulty) {
  return LEVELS.slice(0, levelIndex(difficulty) + 1).flatMap((l) => AMOUNTS[l]);
}

/** Removes floating-point dust: 0.1 × 58.5 = 5.8500000000000005 → 5.85 */
export const tidy = (x) => Number(x.toFixed(6));

export const usesMass = (kind) => Object.values(MOLE_KINDS[kind]).includes('m');
export const usesVolume = (kind) => Object.values(MOLE_KINDS[kind]).includes('V');

/** symbol → school atomic mass */
export function massTable(elements) {
  return new Map(elements.map((e) => [e.symbol, e.massSchool]));
}

export function molarMass(formula, masses) {
  return tidy(Object.entries(atomCounts(formula)).reduce((sum, [el, n]) => sum + n * masses.get(el), 0));
}

/**
 * The parts of a formula, for explaining M: ions for ionic compounds and acids, atoms otherwise.
 * Al2(SO4)3 → [{ text: 'Al₂', count: 2, atoms: [['Al', 1]] }, { text: '(SO₄)₃', count: 3, atoms: [['S', 1], ['O', 4]] }]
 */
export function massParts(formula, species = null) {
  if (species?.kind === 'ionic' || species?.kind === 'acid') {
    return species.units.map((u) => ({
      text: display(u.polyatomic && u.count > 1 ? `(${u.formula})${u.count}` : u.formula + (u.count > 1 ? u.count : '')),
      count: u.count,
      atoms: Object.entries(atomCounts(u.formula)),
    }));
  }
  return Object.entries(atomCounts(formula)).map(([el, n]) => ({ text: display(el + (n > 1 ? n : '')), count: n, atoms: [[el, 1]] }));
}

/** "3 × (32 + 4 × 16)", "2 × 27", "35.5" */
export function partText({ count, atoms }, masses, fmt = String) {
  const inner = atoms.map(([el, n]) => (n > 1 ? `${n} × ${fmt(masses.get(el))}` : fmt(masses.get(el)))).join(' + ');
  if (count === 1) return inner;
  return atoms.length > 1 || atoms[0][1] > 1 ? `${count} × (${inner})` : `${count} × ${inner}`;
}

/** n, m and V for an amount of substance. */
export function quantities(n, M) {
  return { n, m: tidy(n * M), V: tidy(n * MOLAR_VOLUME) };
}

const UNIT_WORDS = {
  n: ['mol', 'mols', 'mole', 'moles'],
  m: ['g', 'gam', 'gram', 'grams'],
  V: ['l', 'lit', 'liter', 'liters', 'litre', 'litres'],
};

/** "0,2 mol" → { value: 0.2, unit: 'n' }. unit is null when none was typed, 'other' when it isn't known. Null if there's no number. */
export function parseAmount(text) {
  const m = text.trim().match(/^(?:[nmv]\s*=\s*)?(\d+(?:[.,]\d*)?|[.,]\d+)\s*(.*)$/i);
  if (!m) return null;
  const word = m[2].trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\.$/, '');
  const unit = word ? Object.keys(UNIT_WORDS).find((k) => UNIT_WORDS[k].includes(word)) ?? 'other' : null;
  return { value: Number(m[1].replace(',', '.')), unit };
}

const close = (x, target) => Math.abs(x - target) <= Math.abs(target) * TOLERANCE + 1e-9;

/** What the player would get for `asked` from `given` with this molar mass and molar volume. */
function solve(kind, values, M, Vm) {
  const { given, asked } = MOLE_KINDS[kind];
  const n = given === 'n' ? values.n : given === 'm' ? values.m / M : values.V / Vm;
  return asked === 'n' ? n : asked === 'm' ? n * M : n * Vm;
}

/** Multiplied instead of divided, or divided the wrong way round. */
function swapped(kind, values, M) {
  const { given, asked } = MOLE_KINDS[kind];
  const factor = { m: M, V: MOLAR_VOLUME };
  if (given !== 'n' && asked !== 'n') return [tidy(values[given] * factor[given] * factor[asked]), values[given] * factor[given] / factor[asked], values[given]];
  const f = factor[given === 'n' ? asked : given];
  return asked === 'n' ? [values[given] * f, f / values[given]] : [values.n / f, f / values.n];
}

/** The most likely slip behind a wrong number (§N5), as a hint that never gives M or the answer away. */
function mistake(x, kind, formula, values, M, masses) {
  if (usesVolume(kind) && close(x, solve(kind, values, M, OLD_MOLAR_VOLUME))) return { key: 'check.mole.oldVolume' };
  if (usesMass(kind)) {
    const counts = Object.entries(atomCounts(formula));
    if (counts.length === 1 && counts[0][1] > 1 && close(x, solve(kind, values, masses.get(counts[0][0]), MOLAR_VOLUME))) {
      return { key: 'check.mole.atoms', params: { formula: display(formula), count: counts[0][1] } };
    }
    const once = counts.reduce((sum, [el]) => sum + masses.get(el), 0); // every subscript ignored
    const noBrackets = molarMass(formula.replace(/\)\d+/g, ')'), masses); // only the ones after brackets ignored
    if ([once, noBrackets].some((wrong) => wrong !== M && close(x, solve(kind, values, wrong, MOLAR_VOLUME)))) return { key: 'check.mole.subscripts' };
  }
  if (swapped(kind, values, M).some((wrong) => close(x, wrong))) return { key: 'check.mole.operation' };
  return null;
}

/**
 * @param q { kind, subject: formula, n }
 * @returns {{ correct, rounded, hint: {key, params}|null }} rounded: right within 1 %, but not exact
 */
export function checkAmount(text, q, masses) {
  const typed = parseAmount(text);
  if (!typed) return { correct: false, rounded: false, hint: { key: 'check.mole.number' } };
  const { asked } = MOLE_KINDS[q.kind];
  if (typed.unit !== null && typed.unit !== asked) {
    return { correct: false, rounded: false, hint: { key: 'check.mole.unit', params: { unit: UNITS[asked] } } };
  }
  const M = molarMass(q.subject, masses);
  const values = quantities(q.n, M);
  if (close(typed.value, values[asked])) {
    return { correct: true, rounded: Math.abs(typed.value - values[asked]) > 1e-6, hint: null };
  }
  return { correct: false, rounded: false, hint: mistake(typed.value, q.kind, q.subject, values, M, masses) };
}
