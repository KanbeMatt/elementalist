// The lab: joining ions and finding typed substances (SPEC §O4). Pure.
import { acceptedForms, atomCounts, checkFormula, display, lcm, normalizeInput, sameCounts } from '../chem/formula.js';
import { readings } from '../chem/ion.js';
import { checkName, compoundNames, fold } from '../chem/names.js';
import { LEVELS } from '../chem/chem.js';

export const BENCH_LIMIT = 12;

/** Acids are built like everything else, so H⁺ is a piece too. */
export const HYDROGEN = { id: 'H^+', formula: 'H', charge: 1, level: 'easy' };

/** The pieces in the tray at a level. */
export function labIons(chem, level = 'hard') {
  const shown = (ion) => LEVELS.indexOf(ion.level) <= LEVELS.indexOf(level);
  return {
    cations: [HYDROGEN, ...chem.cations.values()].filter(shown),
    anions: [...chem.anions.values()].filter(shown),
  };
}

export function ionById(chem, id) {
  return id === HYDROGEN.id ? HYDROGEN : chem.cations.get(id) ?? chem.anions.get(id) ?? null;
}

/** Why two ions don't make a compound (a key under lab.why), or null when they do. */
function refusal(chem, cation, anion) {
  if (cation.id !== HYDROGEN.id) return chem.exclusion(cation.id, anion.id)?.id ?? null;
  return anion.acidSalt ? 'acidAnion' : null;
}

/** H⁺ makes an acid, or water with O²⁻ and OH⁻. */
function speciesOf(chem, cation, anion) {
  if (cation.id !== HYDROGEN.id) return chem.ionic(cation.id, anion.id);
  if (['O^2-', 'OH^-'].includes(anion.id)) return chem.get('H2O');
  return [...chem.species.values()].find((s) => s.kind === 'acid' && s.ions[1].ion.id === anion.id) ?? null;
}

/**
 * Brings two ions together, in either order.
 * @returns {{ ok: true, species, cation, anion, counts: [number, number], units: number }
 *   | { ok: false, reason: string, cation?, anion? }}  units: holes (= tabs) in the finished block
 */
export function combine(chem, idA, idB) {
  const [a, b] = [ionById(chem, idA), ionById(chem, idB)];
  if (a.charge > 0 === b.charge > 0) return { ok: false, reason: a.charge > 0 ? 'bothCations' : 'bothAnions' };
  const [cation, anion] = a.charge > 0 ? [a, b] : [b, a];
  const reason = refusal(chem, cation, anion);
  if (reason) return { ok: false, reason, cation, anion };
  const units = lcm(cation.charge, -anion.charge);
  return { ok: true, species: speciesOf(chem, cation, anion), cation, anion, counts: [units / cation.charge, units / -anion.charge], units };
}

/** The ions a substance is built from, or null for metals, molecules and so on. Water isn't taken apart. */
export function partsOf(chem, species) {
  return species?.ions ? combine(chem, species.ions[0].ion.id, species.ions[1].ion.id) : null;
}

/** Pairs that don't exist, written as compounds, so a typed "AgOH" can be explained. */
function impossible(chem) {
  return [...chem.cations.values()].flatMap((c) => [...chem.anions.values()]
    .filter((a) => chem.exclusion(c.id, a.id))
    .map((a) => ({ ...chem.ionicCompound(c, a), impossible: true })));
}

const elementKey = (counts) => counts && Object.keys(counts).sort().join(' ');

/**
 * What the player typed: a formula, a name in any of the given languages, or an ion ("SO4 2-").
 * @param languages [{ chem: chemNames, elementNames: (symbol) => names }], the current language first
 * @returns {{ type: 'species', species } | { type: 'impossible', cation, anion } | { type: 'ion', ion }
 *   | { type: 'near', species: object[] } | null}   near: same parts, wrong numbers or a missing (II)
 */
export function findSubstance(text, chem, languages) {
  const typed = text.trim();
  if (!typed) return null;
  const all = [...chem.species.values(), ...impossible(chem)];
  const found = (s) => (s.impossible
    ? { type: 'impossible', cation: s.ions[0].ion, anion: s.ions[1].ion }
    : { type: 'species', species: s });

  // An ion, only when a charge is typed: "SO4" alone could be anything.
  if (/[+\-−⁺⁻]\d*$/.test(typed)) {
    const ions = [HYDROGEN, ...chem.cations.values(), ...chem.anions.values()];
    for (const r of readings(typed)) {
      const ion = ions.find((i) => i.formula === r.body && i.charge === r.charge);
      if (ion) return { type: 'ion', ion };
    }
  }

  // A formula: exactly, then the same atoms in another order, then with the wrong capitals.
  const input = normalizeInput(typed);
  const counts = atomCounts(input);
  const byFormula = all.find((s) => acceptedForms(s).includes(input))
    ?? all.find((s) => sameCounts(atomCounts(s.formula), counts))
    ?? all.find((s) => checkFormula(input, s).correct);
  if (byFormula) return found(byFormula);

  // A name: the one needing the fewest corrections.
  const named = [];
  const unclear = [];
  for (const s of all) {
    for (const { chem: names, elementNames } of languages) {
      // A metal can have several names, old ones included ("natri"); compounds bring their own.
      for (const name of s.kind === 'element' ? elementNames(s.formula) : [null]) {
        const r = checkName(typed, s, names, () => name);
        if (r.correct) named.push({ s, warnings: r.warnings.length });
        else if (r.hint?.key === 'check.whichCharge') unclear.push(s);
      }
    }
  }
  if (named.length) return found(named.sort((a, b) => a.warnings - b.warnings)[0].s);

  const sameElements = counts ? all.filter((s) => s.ions && elementKey(atomCounts(s.formula)) === elementKey(counts)) : [];
  const near = [...new Set([...unclear, ...sameElements])].filter((s) => !s.impossible);
  return near.length ? { type: 'near', species: near.slice(0, 4) } : null;
}

/** Everything the search box can suggest: [{ species, label, keys }], simplest substances first. */
export function suggestionIndex(chem, languages) {
  const namesIn = (species, l) => {
    if (species.kind === 'element') return l.elementNames(species.formula);
    const { accepted, old } = compoundNames(species, l.chem);
    return [...accepted, ...old];
  };
  const [current] = languages;
  return [...chem.species.values()]
    .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level))
    .map((species) => ({
      species,
      label: compoundNames(species, current.chem, (symbol) => current.elementNames(symbol)[0]).display,
      keys: languages.flatMap((l) => namesIn(species, l)).map((n) => fold(n.toLowerCase())),
    }));
}

/** Suggestions for what's typed so far: names and formulas that start with it, then names that contain it. */
export function suggest(text, index, limit = 8) {
  const formula = normalizeInput(text);
  const key = fold(text.trim().toLowerCase());
  if (!key) return [];
  const starts = (e) => e.species.formula.startsWith(formula) || e.keys.some((k) => k.startsWith(key));
  const contains = (e) => key.length >= 3 && e.keys.some((k) => k.includes(key));
  const exact = (e) => e.species.formula === formula || e.keys.includes(key);
  return [...new Set([exact, starts, contains].flatMap((test) => index.filter(test)))].slice(0, limit);
}

/** "3 × (+2) + 2 × (−3) = 0" */
export function chargeSum({ cation, anion, counts }) {
  return `${counts[0]} × (+${cation.charge}) + ${counts[1]} × (−${-anion.charge}) = 0`;
}

/** The formula split into its two ions, for colouring: ["Ba₃", "(PO₄)₂"]. Null when it isn't written that way (water). */
export function formulaParts({ species, cation, anion, counts }) {
  const part = (ion, n) => display(ion.polyatomic && n > 1 ? `(${ion.formula})${n}` : ion.formula + (n > 1 ? n : ''));
  const parts = [part(cation, counts[0]), part(anion, counts[1])];
  return parts.join('') === display(species.formula) ? parts : null;
}
