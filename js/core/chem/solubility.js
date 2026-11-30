// School solubility table for salts and bases (SPEC §B4.6).
// "Slightly soluble" counts as insoluble (SPEC §B10): Ca(OH)2, CaSO4, Ag2SO4, PbCl2.

const ALWAYS_SOLUBLE_CATIONS = ['Li^+', 'Na^+', 'K^+', 'NH4^+'];
const ALWAYS_SOLUBLE_ANIONS = ['NO3^-', 'HCO3^-', 'HSO4^-', 'H2PO4^-'];

const INSOLUBLE_WITH = {
  'Cl^-': ['Ag^+', 'Pb^2+', 'Cu^+'],
  'Br^-': ['Ag^+', 'Pb^2+', 'Cu^+'],
  'I^-': ['Ag^+', 'Pb^2+', 'Cu^+', 'Hg^2+'],
  'F^-': ['Mg^2+', 'Ca^2+', 'Ba^2+', 'Pb^2+'],
  'SO4^2-': ['Ba^2+', 'Pb^2+', 'Ca^2+', 'Ag^+'],
  'NO2^-': ['Ag^+'],
};

// For these anions everything is insoluble except the listed cations (plus the always-soluble ones).
const SOLUBLE_ONLY_WITH = {
  'OH^-': ['Ba^2+'],
  'S^2-': ['Mg^2+', 'Ca^2+', 'Ba^2+'],
  'CO3^2-': [],
  'SO3^2-': [],
  'PO4^3-': [],
  'HPO4^2-': [],
};

export function isSoluble(cationId, anionId) {
  if (ALWAYS_SOLUBLE_CATIONS.includes(cationId)) return true;
  if (ALWAYS_SOLUBLE_ANIONS.includes(anionId)) return true;
  if (anionId in SOLUBLE_ONLY_WITH) return SOLUBLE_ONLY_WITH[anionId].includes(cationId);
  return !(INSOLUBLE_WITH[anionId] ?? []).includes(cationId);
}

/** Counted as insoluble, but the explanation says "slightly soluble" (SPEC §B10, §G5). */
export const SLIGHTLY_SOLUBLE = ['Ca(OH)2', 'CaSO4', 'Ag2SO4', 'PbCl2'];

/**
 * The school rule that decides a compound's solubility, for explanations (SPEC §G5).
 * @returns {{ rule: 'cation'|'allSoluble'|'mostlySoluble'|'mostlyInsoluble', exceptions: string[] }}
 *   exceptions: cation ids that break the rule for this anion.
 */
export function solubilityRule(cationId, anionId) {
  if (ALWAYS_SOLUBLE_CATIONS.includes(cationId)) return { rule: 'cation', exceptions: [] };
  if (ALWAYS_SOLUBLE_ANIONS.includes(anionId)) return { rule: 'allSoluble', exceptions: [] };
  if (anionId in SOLUBLE_ONLY_WITH) return { rule: 'mostlyInsoluble', exceptions: SOLUBLE_ONLY_WITH[anionId] };
  if (anionId in INSOLUBLE_WITH) return { rule: 'mostlySoluble', exceptions: INSOLUBLE_WITH[anionId] };
  return { rule: 'allSoluble', exceptions: [] };
}

/** Marked "—" in school tables (they break down in water), so never asked as Soluble / Insoluble. */
export const DECOMPOSES_IN_WATER = ['Al2S3', 'Fe2S3', 'Cr2S3'];
