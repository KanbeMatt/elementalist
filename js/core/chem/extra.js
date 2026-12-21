// Reactions added for Chain Reactions (SPEC §M4, §M10): oxide + acid, oxide + base, heating,
// nonmetal + O₂, reduction, and Fe → Fe₃O₄. They also appear as Compounds categories.
import { isSoluble } from './solubility.js';

export const NEW_REACTION_TYPES = ['oxideAcid', 'oxideBase', 'heating', 'nonmetalOxygen', 'reduction'];

const ACIDS_FOR_OXIDES = ['HCl', 'H2SO4', 'HNO3'];
const SOLUBLE_BASES = ['NaOH', 'KOH', 'Ca(OH)2', 'Ba(OH)2'];
// Acidic oxide → the anion of its acid (SiO₂ is left out: it needs molten NaOH).
const OXIDE_ANION = { CO2: 'CO3^2-', SO2: 'SO3^2-', SO3: 'SO4^2-', P2O5: 'PO4^3-', N2O5: 'NO3^-' };
const CARBONATES = ['CaCO3', 'MgCO3', 'BaCO3'];
const HEAT = 'heat';

/**
 * @param o.add/species/get/ionic/cations  from buildChem
 */
export function buildExtraReactions({ add, species, get, ionic }) {
  const has = (f) => species.has(f);
  const cationOf = (c) => c.ions[0].ion;

  // New simple species: carbon and phosphorus (for nonmetal + O₂), Fe₃O₄ (Hard).
  const simple = (formula, level) => { if (!has(formula)) species.set(formula, { formula, kind: 'simple', category: null, level }); };
  simple('C', 'easy');
  simple('P', 'medium');
  simple('Fe3O4', 'hard');

  // ---------- Oxide + acid → salt + water (basic and amphoteric oxides) ----------
  for (const oxide of [...species.values()].filter((s) => s.category === 'oxide' && s.kind === 'ionic')) {
    for (const acidF of ACIDS_FOR_OXIDES) {
      if (acidF === 'HNO3' && oxide.formula === 'FeO') continue; // HNO₃ oxidises Fe²⁺ to Fe³⁺
      const salt = ionic(cationOf(oxide).id, get(acidF).ions[1].ion.id);
      if (!salt) continue;
      add('oxideAcid', [oxide.formula, acidF], [salt.formula, 'H2O'], { key: oxide.formula });
    }
  }

  // ---------- Acidic oxide + soluble base → salt + water ----------
  for (const [oxideF, anionId] of Object.entries(OXIDE_ANION)) {
    if (!has(oxideF)) continue;
    for (const baseF of SOLUBLE_BASES) {
      const base = get(baseF);
      if (!base) continue;
      const salt = ionic(cationOf(base).id, anionId);
      if (!salt) continue;
      add('oxideBase', [oxideF, baseF], [salt.formula, 'H2O'], { key: oxideF });
    }
  }

  // ---------- Heating: insoluble base → oxide + water; carbonate → oxide + CO₂ ----------
  for (const base of [...species.values()].filter((s) => s.category === 'base')) {
    const cation = cationOf(base);
    if (isSoluble(cation.id, 'OH^-') && base.formula !== 'Ca(OH)2') continue;
    const oxide = ionic(cation.id, 'O^2-');
    if (!oxide) continue;
    add('heating', [base.formula], [oxide.formula, 'H2O'], { condition: HEAT, key: base.formula });
  }
  for (const f of CARBONATES) {
    const c = get(f);
    if (!c) continue;
    const oxide = ionic(cationOf(c).id, 'O^2-');
    add('heating', [f], [oxide.formula, 'CO2'], { condition: HEAT, key: f });
  }

  // ---------- Nonmetal + O₂ ----------
  const burn = [
    [['S', 'O2'], ['SO2'], HEAT],
    [['C', 'O2'], ['CO2'], HEAT],
    [['P', 'O2'], ['P2O5'], HEAT],
    [['SO2', 'O2'], ['SO3'], 'catalyst'],
    [['CO', 'O2'], ['CO2'], HEAT],
  ];
  for (const [reactants, products, condition] of burn) {
    if ([...reactants, ...products].every(has)) add('nonmetalOxygen', reactants, products, { condition, key: reactants[0] });
  }

  // ---------- Reduction of metal oxides by H₂ or CO (t°) ----------
  const reduce = [
    ['CuO', 'Cu'], ['Fe2O3', 'Fe'], ['PbO', 'Pb'], ['ZnO', 'Zn'], ['FeO', 'Fe'], ['Fe3O4', 'Fe'],
  ];
  for (const [oxideF, metal] of reduce) {
    if (!has(oxideF) || !has(metal)) continue;
    add('reduction', [oxideF, 'H2'], [metal, 'H2O'], { condition: HEAT, key: oxideF });
    if (has('CO')) add('reduction', [oxideF, 'CO'], [metal, 'CO2'], { condition: HEAT, key: oxideF });
  }

  // ---------- Fe → Fe₃O₄ (Hard), part of Metal + nonmetal ----------
  if (has('Fe')) add('metalNonmetal', ['Fe', 'O2'], ['Fe3O4'], { condition: HEAT, key: 'Fe3O4', magnetite: true });
}
