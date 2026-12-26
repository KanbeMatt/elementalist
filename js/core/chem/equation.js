// Checking a whole typed equation: "Mg + 2HCl -> MgCl2 + H2" (SPEC §P9).
import { atomCounts, checkFormula, display, normalizeInput } from './formula.js';

const ARROW = /[-—–=]+\s*(?:t°|to|t)\s*[-—–=]*>?|[-—–=]*[>→⟶⇒]|=+/;
const TERM = /^(\d+(?:[.,]\d+)?(?:\/\d+)?)?(.+)$/;

function readNumber(text) {
  const [a, b] = text.replace(',', '.').split('/').map(Number);
  return b === undefined ? a : a / b;
}

/** "2HCl + Mg" → [{ coef: 2, formula: 'HCl' }, { coef: 1, formula: 'Mg' }] */
function readSide(text) {
  return text.split('+').map((part) => normalizeInput(part).replace(/\((?:aq|s|l|g|r|k|dd)\)$/, '')).filter(Boolean).map((part) => {
    const [, n, formula] = TERM.exec(part) ?? [null, null, part];
    return { coef: n ? readNumber(n) : 1, formula };
  });
}

/** @returns {[Term[], Term[]] | null} null when there aren't exactly two sides */
export function parseEquation(text) {
  const sides = String(text).split(ARROW).map((s) => s.trim()).filter(Boolean);
  return sides.length === 2 ? sides.map(readSide) : null;
}

/** Typed equation with small numbers, for a preview. */
export const prettyEquation = (text) => display(String(text).replace(ARROW, ' → ').replace(/\s+/g, ' '));

/**
 * The substances may be in any order on their side. Right formulas with wrong coefficients get half credit.
 * @returns {{ correct, credit: 0|0.5|1, warnings: {key, params}[], problem: {key, params}|null }}
 */
export function checkEquation(text, reaction, chem) {
  const fail = (key, params = {}, credit = 0) => ({ correct: false, credit, warnings: [], problem: { key, params } });
  const sides = parseEquation(text);
  if (!sides) return fail('exam.eq.twoSides');
  const expected = [reaction.reactants, reaction.products];
  const coefs = [];
  const warnings = [];
  for (const [i, wanted] of expected.entries()) {
    const terms = [...sides[i]];
    for (const formula of wanted) {
      const at = terms.findIndex((term) => checkFormula(term.formula, chem.get(formula)).correct);
      if (at < 0) return fail(i ? 'exam.eq.products' : 'exam.eq.reactants');
      warnings.push(...checkFormula(terms[at].formula, chem.get(formula)).warnings);
      coefs.push(terms[at].coef);
      terms.splice(at, 1);
    }
    if (terms.length) return fail(i ? 'exam.eq.products' : 'exam.eq.reactants');
  }
  const unbalanced = firstUnbalanced(reaction, coefs);
  if (unbalanced) return { ...fail('exam.eq.unbalanced', unbalanced, 0.5), warnings };
  // Balanced, but 2Mg + 4HCl… or ½O₂: right, with a note about the smallest whole numbers.
  if (coefs.some((c, i) => Math.abs(c - reaction.coefficients[i]) > 1e-9)) warnings.push({ key: 'exam.eq.simplest', params: {} });
  return { correct: true, credit: 1, warnings, problem: null };
}

/** The first element with different totals on the two sides, or null when balanced. */
export function firstUnbalanced(reaction, coefs) {
  const left = {};
  const right = {};
  [...reaction.reactants, ...reaction.products].forEach((f, i) => {
    const side = i < reaction.reactants.length ? left : right;
    for (const [el, n] of Object.entries(atomCounts(f))) side[el] = (side[el] ?? 0) + n * coefs[i];
  });
  if (coefs.some((c) => !(c > 0))) return { element: Object.keys(left)[0], left: 0, right: 0 };
  const el = Object.keys({ ...left, ...right }).find((e) => Math.abs((left[e] ?? 0) - (right[e] ?? 0)) > 1e-9);
  return el ? { element: el, left: left[el] ?? 0, right: right[el] ?? 0 } : null;
}
