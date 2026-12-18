// Typing an ion with its charge, for the Anions category (SPEC §K5): "SO4 2-", "SO4^2-", "SO42-", "SO₄²⁻", "SO4".
import { displayIon } from './formula.js';

const SUPER = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-' };
const SUB = '₀₁₂₃₄₅₆₇₈₉';

/** Plain ASCII, no spaces or brackets: "SO₄²⁻" → "SO42-", "SO4 (2-)" → "SO42-", "SO4 −2" → "SO4-2". */
function plain(text) {
  return text
    .replace(/[₀-₉]/g, (c) => String(SUB.indexOf(c)))
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, (c) => SUPER[c])
    .replace(/[−–]/g, '-')
    .replace(/[\s^()[\]{}]/g, '');
}

/**
 * Every way the typed text can be read as formula + charge.
 * "SO42-" → [{ body: 'SO42', charge: -1 }, { body: 'SO4', charge: -2 }, { body: 'SO', charge: -42 }]
 * signFirst: the sign came before the number ("SO4-2").
 */
export function readings(text) {
  const t = plain(text);
  const out = [];
  let m = t.match(/^(.*?)(\d*)([+-])$/); // number then sign: "SO42-"
  if (m) {
    const [, head, digits, sign] = m;
    for (let j = 0; j <= digits.length; j++) {
      const n = digits.slice(j);
      out.push({ body: head + digits.slice(0, j), charge: (sign === '-' ? -1 : 1) * (n ? Number(n) : 1), signFirst: false });
    }
    return out;
  }
  m = t.match(/^(.*?[A-Za-z)\d])([+-])(\d+)$/); // sign then number: "SO4-2"
  if (m) {
    const [, body, sign, n] = m;
    out.push({ body, charge: (sign === '-' ? -1 : 1) * Number(n), signFirst: true });
    return out;
  }
  out.push({ body: t, charge: null, signFirst: false }); // no charge typed
  return out;
}

/** Reads typed text the way the player most likely meant it, for the live preview. */
export function previewIon(text, knownFormulas = []) {
  const all = readings(text);
  const known = all.find((r) => knownFormulas.some((f) => f.toLowerCase() === r.body.toLowerCase()));
  const pick = known ?? all.find((r) => r.charge !== null && Math.abs(r.charge) <= 4) ?? all[0];
  return pick.charge ? displayIon(pick.body, pick.charge) : displayIon(pick.body, 0).replace(/[⁺⁻]$/, '');
}

/**
 * Checks a typed ion against the expected one (SPEC §K5).
 * @param ion       { id, formula, charge }
 * @param allIons   every ion, to say "that's sulfite" when another one was typed
 * @returns {{ correct, warnings, hint, other: ion|null }}
 */
export function checkIon(text, ion, allIons = []) {
  const shown = { ion: displayIon(ion.formula, ion.charge) };
  const all = readings(text);
  const bodyMatch = (r) => (r.body === ion.formula ? 'exact' : r.body.toLowerCase() === ion.formula.toLowerCase() ? 'case' : null);
  const hit = all.find((r) => bodyMatch(r) && r.charge === ion.charge) ?? all.find((r) => bodyMatch(r));
  if (!hit) {
    const other = allIons.find((i) => i.id !== ion.id && all.some((r) => r.body === i.formula && (r.charge === null || r.charge === i.charge)));
    return { correct: false, warnings: [], hint: other ? { key: 'check.otherIon', params: { other: displayIon(other.formula, other.charge), ...shown } } : null, other: other ?? null };
  }
  const warnings = [];
  if (bodyMatch(hit) === 'case') warnings.push({ key: 'check.capitals', params: { formula: shown.ion } });
  if (hit.charge === null) return { correct: true, warnings: [...warnings, { key: 'check.addCharge', params: shown }], hint: null, other: null };
  if (hit.charge !== ion.charge) {
    return { correct: false, warnings: [], hint: { key: 'check.ionCharge', params: { ...shown, charge: chargeText(ion.charge) } }, other: null };
  }
  if (hit.signFirst && Math.abs(ion.charge) > 1) warnings.push({ key: 'check.chargeOrder', params: { charge: chargeText(ion.charge) } });
  return { correct: true, warnings, hint: null, other: null };
}

/** -2 → "2−", -1 → "1−" */
export function chargeText(charge) {
  return `${Math.abs(charge)}${charge < 0 ? '−' : '+'}`;
}

/** Valence (hóa trị) of an ion: |charge| as a Roman numeral. */
export function valenceOf(ion) {
  return ['I', 'II', 'III', 'IV'][Math.abs(ion.charge) - 1];
}
