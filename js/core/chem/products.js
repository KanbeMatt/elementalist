// Checking typed reaction products (SPEC §B3.4).
import { checkFormula, normalizeInput, display } from './formula.js';

/** "2NaOH + H2O, CO2↑" → ["NaOH", "H2O", "CO2"] */
export function splitProducts(text) {
  return text.split(/[+,;]/)
    .map((s) => normalizeInput(s).replace(/^\d+/, ''))
    .filter(Boolean);
}

/**
 * @returns {{ correct, warnings, hints, missing: string[], extra: string[] }}
 */
export function checkProducts(text, reaction, chem) {
  const typed = splitProducts(text);
  const expected = reaction.products.map((f) => chem.get(f));
  const matched = new Set(); // indexes into expected
  const used = new Set(); // indexes into typed
  const warnings = [];

  // An unstable acid typed instead of its breakdown products (H2CO3 for H2O + CO2) counts, with a warning.
  typed.forEach((token, ti) => {
    for (const acid of unstableAcids(chem)) {
      if (!checkFormula(token, acid).correct) continue;
      const idx = acid.unstable.map((f) => reaction.products.indexOf(f));
      if (idx.some((i) => i < 0 || matched.has(i))) continue;
      idx.forEach((i) => matched.add(i));
      used.add(ti);
      warnings.push({ key: 'check.unstable', params: { acid: display(acid.formula), products: acid.unstable.map(display).join(' + ') } });
      break;
    }
  });

  expected.forEach((species, ei) => {
    if (matched.has(ei)) return;
    const ti = typed.findIndex((token, i) => !used.has(i) && checkFormula(token, species).correct);
    if (ti < 0) return;
    matched.add(ei);
    used.add(ti);
    warnings.push(...checkFormula(typed[ti], species).warnings);
  });

  const missing = reaction.products.filter((_, i) => !matched.has(i));
  const extra = typed.filter((_, i) => !used.has(i));
  const hints = [];
  // A wrong product that's the right atoms in the wrong order/brackets gets that hint.
  for (const token of extra) {
    for (const f of missing) {
      const h = checkFormula(token, chem.get(f)).hint;
      if (h) hints.push(h);
    }
  }
  if (missing.length) hints.push({ key: 'check.missing', params: { formulas: missing.map(display).join(', ') } });
  if (extra.length) hints.push({ key: 'check.extra', params: { formulas: extra.map(display).join(', ') } });
  if (!typed.length) hints.length = 0;

  return { correct: typed.length > 0 && !missing.length && !extra.length, warnings, hints, missing, extra };
}

function unstableAcids(chem) {
  return [...chem.species.values()].filter((s) => s.kind === 'acid' && s.unstable);
}
