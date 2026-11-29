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
