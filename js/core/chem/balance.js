// Balancing questions: checking typed coefficients and explaining the balance (SPEC Part F).
import { atomCounts, display } from './formula.js';

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** The formulas of a reaction, reactants first. */
export function speciesOf(reaction) {
  return [...reaction.reactants, ...reaction.products];
}

/** Typed boxes → numbers: empty counts as 1; anything else that isn't a whole number ≥ 1 is null. */
export function readCoefficients(typed, count) {
  return Array.from({ length: count }, (_, i) => {
    const raw = String(typed?.[i] ?? '').trim();
    if (raw === '') return 1;
    return /^\d+$/.test(raw) && Number(raw) >= 1 ? Number(raw) : null;
  });
}

/** Elements in order of first appearance, with the atom totals on each side for the given coefficients. */
export function atomTotals(reaction, coefs) {
  const species = speciesOf(reaction);
  const nLeft = reaction.reactants.length;
  const order = [];
  const rows = new Map();
  species.forEach((f, i) => {
    const counts = atomCounts(f);
    for (const [el, n] of Object.entries(counts)) {
      if (!rows.has(el)) {
        rows.set(el, { el, left: 0, right: 0, leftTerms: [], rightTerms: [] });
        order.push(el);
      }
      const row = rows.get(el);
      const side = i < nLeft ? 'left' : 'right';
      row[side] += coefs[i] * n;
      row[`${side}Terms`].push({ coef: coefs[i], count: n });
    }
  });
  return order.map((el) => rows.get(el));
}

/**
 * Checks typed coefficients (SPEC §F4).
 * @returns {{ correct: boolean, coefs: number[]|null, notLowest?: number, unbalanced?: Array<{el, left, right}>, invalid?: boolean }}
 */
export function checkCoefficients(reaction, typed) {
  const species = speciesOf(reaction);
  const coefs = readCoefficients(typed, species.length);
  if (coefs.some((c) => c === null)) return { correct: false, coefs: null, invalid: true };
  const unbalanced = atomTotals(reaction, coefs).filter((r) => r.left !== r.right).map(({ el, left, right }) => ({ el, left, right }));
  if (unbalanced.length) return { correct: false, coefs, unbalanced };
  const divisor = coefs.reduce(gcd);
  if (divisor > 1) return { correct: false, coefs, notLowest: divisor };
  return { correct: true, coefs };
}

/** "3 × 2 = 6", "2", "2 + 1 × 2 = 4": how a side's atom count adds up. */
export function termsText(terms, total) {
  // One atom per formula: the coefficient alone says it ("4", not "4 × 1").
  const parts = terms.map(({ coef, count }) => (coef > 1 && count > 1 ? `${coef} × ${count}` : `${coef * count}`));
  const needsSum = terms.length > 1 || terms.some((t) => t.coef > 1 && t.count > 1);
  return needsSum ? `${parts.join(' + ')} = ${total}` : `${total}`;
}

/** The equation with given coefficients, as display segments: [{ text, coef: bool }]. */
export function equationSegments(reaction, coefs) {
  const nLeft = reaction.reactants.length;
  const out = [];
  speciesOf(reaction).forEach((f, i) => {
    if (i > 0) out.push({ text: i === nLeft ? ' → ' : ' + ', coef: false });
    if (coefs[i] > 1) out.push({ text: String(coefs[i]), coef: true });
    out.push({ text: display(f), coef: false });
  });
  return out;
}

/** Plain-text equation for a typed answer ("2Al + 3O₂ → Al₂O₃"). */
export function equationWith(reaction, coefs) {
  return equationSegments(reaction, coefs).map((s) => s.text).join('');
}

/**
 * Where to start balancing (SPEC §F5): metals first, then other nonmetals, then H, then O.
 * Picks the first element in that order that is unbalanced when every coefficient is 1.
 * @param isMetal (symbol) → boolean
 */
export function startTip(reaction, isMetal) {
  const ones = speciesOf(reaction).map(() => 1);
  const rank = (el) => (isMetal(el) ? 0 : el === 'H' ? 2 : el === 'O' ? 3 : 1);
  const start = atomTotals(reaction, ones)
    .filter((r) => r.left !== r.right)
    .sort((a, b) => rank(a.el) - rank(b.el))[0];
  if (!start) return null;
  const final = atomTotals(reaction, reaction.coefficients).find((r) => r.el === start.el);
  return { el: start.el, left: start.left, right: start.right, total: final.left };
}

/** Polyatomic ions that appear on both sides: balance them as one unit (e.g. SO₄, PO₄). */
export function sharedGroups(reaction, chem) {
  const groupsOf = (list) => new Set(list.flatMap((f) => (chem.get(f)?.ions ?? [])
    .filter(({ ion }) => ion.polyatomic && ion.formula !== 'OH')
    .map(({ ion }) => ion.formula)));
  const left = groupsOf(reaction.reactants);
  return [...groupsOf(reaction.products)].filter((g) => left.has(g));
}

/** The coefficient Scan fills in: the largest one (SPEC §F6). */
export function scanCoefficient(reaction) {
  const coefs = reaction.coefficients;
  const value = Math.max(...coefs);
  return { index: coefs.indexOf(value), value };
}
