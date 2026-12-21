// Builds every compound and reaction from the data files (SPEC §B4, §B6).
// Pure: takes parsed JSON, returns plain objects. Nothing here is language-specific.

import { lcm, atomCounts, renderUnits, display } from './formula.js';
import { isSoluble } from './solubility.js';
import { buildReactPairs } from './react.js';
import { buildMetalReactions } from './metals.js';
import { buildExtraReactions, NEW_REACTION_TYPES } from './extra.js';

export const LEVELS = ['easy', 'medium', 'hard'];
export const levelIndex = (level) => LEVELS.indexOf(level);
const maxLevel = (...levels) => LEVELS[Math.max(...levels.map(levelIndex))];

export const REACTION_TYPES = ['oxideWater', 'metalNonmetal', 'acidBase', 'acidSalt', 'baseSalt', 'metalWater', 'metalAcid', 'metalSalt', 'oxideAcid', 'oxideBase', 'heating', 'nonmetalOxygen', 'reduction'];
export { NEW_REACTION_TYPES };

const H_ION = { id: 'H^+', formula: 'H', charge: 1, level: 'easy' };

// Metal + nonmetal: which cation each metal forms (SPEC §B6). null = reaction not used.
const METAL_NONMETAL = {
  Li: { O2: 'Li^+', Cl2: 'Li^+', S: 'Li^+' },
  Na: { O2: 'Na^+', Cl2: 'Na^+', S: 'Na^+' },
  K: { O2: 'K^+', Cl2: 'K^+', S: 'K^+' },
  Mg: { O2: 'Mg^2+', Cl2: 'Mg^2+', S: 'Mg^2+' },
  Ca: { O2: 'Ca^2+', Cl2: 'Ca^2+', S: 'Ca^2+' },
  Al: { O2: 'Al^3+', Cl2: 'Al^3+', S: 'Al^3+' },
  Ba: { O2: 'Ba^2+', Cl2: 'Ba^2+', S: 'Ba^2+' },
  Zn: { O2: 'Zn^2+', Cl2: 'Zn^2+', S: 'Zn^2+' },
  Fe: { O2: null, Cl2: 'Fe^3+', S: 'Fe^2+' }, // Fe + O2 gives Fe3O4: not taught here
  Cu: { O2: 'Cu^2+', Cl2: 'Cu^2+', S: null },
};
const NONMETAL_ANION = { O2: 'O^2-', Cl2: 'Cl^-', S: 'S^2-' };
const WATER_METALS = ['Li', 'Na', 'K', 'Ca', 'Ba'];
const SOLUBLE_BASE_CATIONS = ['Na^+', 'K^+', 'Ba^2+'];
const ALKALI = ['Li^+', 'Na^+', 'K^+', 'NH4^+'];
const BASE_SALT_ANIONS = ['Cl^-', 'Br^-', 'I^-', 'NO3^-', 'SO4^2-', 'CO3^2-'];
const NEUTRALISING_ACIDS = ['HCl', 'H2SO4', 'HNO3', 'HBr', 'HI', 'H3PO4'];

function categoryOf(anionId) {
  if (anionId === 'O^2-') return 'oxide';
  if (anionId === 'OH^-') return 'base';
  return 'salt';
}

/** The rule that says a pair doesn't exist, if any. */
function exclusionFor(rules, cationId, anionId) {
  return rules.find((r) => {
    const cationHit = r.cations ? r.cations.includes(cationId) : r.cationsExcept ? !r.cationsExcept.includes(cationId) : true;
    const anionHit = r.anions ? r.anions.includes(anionId) : r.anionsExcept ? !r.anionsExcept.includes(anionId) : true;
    return cationHit && anionHit;
  });
}

function ionicCompound(cation, anion) {
  const L = lcm(cation.charge, -anion.charge);
  const units = [
    { formula: cation.formula, count: L / cation.charge, polyatomic: Boolean(cation.polyatomic) },
    { formula: anion.formula, count: L / -anion.charge, polyatomic: Boolean(anion.polyatomic) },
  ];
  return {
    formula: renderUnits(units),
    kind: 'ionic',
    category: categoryOf(anion.id),
    level: maxLevel(cation.level, anion.level),
    ions: [{ ion: cation, count: units[0].count }, { ion: anion, count: units[1].count }],
    units,
  };
}

/**
 * Lowest whole-number coefficients that balance the equation, or null.
 * Brute force: fine for school equations with ≤ 5 species and coefficients ≤ 12.
 */
export function balance(reactants, products) {
  const species = [...reactants, ...products].map((f) => atomCounts(f));
  if (species.some((s) => !s)) return null;
  const elements = [...new Set(species.flatMap((s) => Object.keys(s)))];
  const sides = species.map((_, i) => (i < reactants.length ? 1 : -1));
  const n = species.length;
  const coef = new Array(n).fill(1);

  for (let max = 1; max <= 12; max++) {
    const found = search(0, max);
    if (found) return found;
  }
  return null;

  function search(i, max) {
    if (i === n) {
      if (!coef.includes(max)) return null; // only combinations that use `max` (smaller ones were tried already)
      const ok = elements.every((el) => species.reduce((sum, s, k) => sum + sides[k] * coef[k] * (s[el] ?? 0), 0) === 0);
      return ok ? [...coef] : null;
    }
    for (let c = 1; c <= max; c++) {
      coef[i] = c;
      const r = search(i + 1, max);
      if (r) return r;
    }
    return null;
  }
}

export function equationText(reaction) {
  const side = (list, offset) => list.map((f, i) => {
    const c = reaction.coefficients[offset + i];
    return (c > 1 ? c : '') + display(f);
  }).join(' + ');
  return `${side(reaction.reactants, 0)} → ${side(reaction.products, reaction.reactants.length)}`;
}

/** Builds everything once from the raw JSON files. */
export function buildChem({ ions, compounds: compoundData, reactions: reactionData }) {
  const cations = new Map(ions.cations.map((i) => [i.id, i]));
  const anions = new Map(ions.anions.map((i) => [i.id, i]));
  const species = new Map(); // formula → compound / species

  const exclusion = (cationId, anionId) => exclusionFor(compoundData.exclude, cationId, anionId) ?? null;

  // Ionic compounds: metal oxides, bases, salts.
  for (const cation of ions.cations) {
    for (const anion of ions.anions) {
      if (exclusion(cation.id, anion.id)) continue;
      const c = ionicCompound(cation, anion);
      if (!species.has(c.formula)) species.set(c.formula, c);
    }
  }
  // Metal oxides: basic, unless listed as amphoteric (SPEC §G4).
  for (const s of species.values()) {
    if (s.category === 'oxide') s.oxideType = (compoundData.amphotericOxides ?? []).includes(s.formula) ? 'amphoteric' : 'basic';
  }
  // Nonmetal oxides.
  for (const o of compoundData.nonmetalOxides) {
    species.set(o.formula, {
      formula: o.formula, kind: 'molecular', category: 'oxide', level: o.level,
      atoms: o.atoms, oxideType: o.oxideType, acid: o.acid,
      units: [{ formula: o.formula, count: 1, polyatomic: false }],
    });
  }
  // Acids.
  for (const a of compoundData.acids) {
    const anion = anions.get(a.anion);
    const hCount = -anion.charge;
    const units = [
      { formula: 'H', count: hCount, polyatomic: false },
      { formula: anion.formula, count: 1, polyatomic: Boolean(anion.polyatomic) },
    ];
    species.set(a.formula, {
      formula: a.formula, kind: 'acid', category: 'acid', level: a.level, unstable: a.unstable, strong: Boolean(a.strong),
      ions: [{ ion: H_ION, count: hCount }, { ion: anion, count: 1 }],
      units,
    });
  }
  // Simple molecules and elements (only appear in reactions).
  for (const s of compoundData.simple) {
    if (!species.has(s.formula)) species.set(s.formula, { formula: s.formula, kind: 'simple', category: null, level: 'easy' });
  }
  for (const metal of Object.keys(METAL_NONMETAL)) {
    const cationLevel = ions.cations.filter((c) => c.formula === metal).map((c) => c.level).sort((a, b) => levelIndex(a) - levelIndex(b))[0];
    species.set(metal, { formula: metal, kind: 'element', category: null, level: cationLevel ?? 'easy' });
  }

  const get = (f) => species.get(f);
  const ionic = (cationId, anionId) => {
    if (exclusion(cationId, anionId)) return null;
    return species.get(ionicCompound(cations.get(cationId), anions.get(anionId)).formula) ?? null;
  };

  // ---------- Reactions ----------
  const reactions = [];
  function add(type, reactants, products, extra = {}) {
    if (![...reactants, ...products].every(get)) throw new Error(`Unknown species in ${reactants} → ${products}`);
    const coefficients = balance(reactants, products);
    if (!coefficients) throw new Error(`Cannot balance ${reactants} → ${products}`);
    reactions.push({
      id: `${type}:${reactants.join('+')}`,
      type, reactants, products, coefficients,
      level: maxLevel(...[...reactants, ...products].map((f) => get(f).level)),
      ...extra,
    });
  }

  // Oxide + water
  for (const metal of WATER_METALS) {
    const cation = [...cations.values()].find((c) => c.formula === metal);
    const oxide = ionic(cation.id, 'O^2-');
    const base = ionic(cation.id, 'OH^-');
    add('oxideWater', [oxide.formula, 'H2O'], [base.formula], { oxideType: 'basic', key: oxide.formula });
  }
  for (const o of compoundData.nonmetalOxides.filter((x) => x.acid)) {
    add('oxideWater', [o.formula, 'H2O'], [o.acid], { oxideType: 'acidic', key: o.formula });
  }

  // Metal + nonmetal
  for (const [metal, products] of Object.entries(METAL_NONMETAL)) {
    for (const [nonmetal, cationId] of Object.entries(products)) {
      if (!cationId) continue;
      const product = ionic(cationId, NONMETAL_ANION[nonmetal]);
      if (product) add('metalNonmetal', [metal, nonmetal], [product.formula], { key: product.formula, cation: cationId });
    }
  }

  // Acid + base → salt + water
  for (const acidFormula of NEUTRALISING_ACIDS) {
    const acid = get(acidFormula);
    const anionId = acid.ions[1].ion.id;
    for (const base of [...species.values()].filter((s) => s.category === 'base')) {
      if (acidFormula === 'HNO3' && base.formula === 'Fe(OH)2') continue; // HNO₃ oxidises Fe²⁺ to Fe³⁺
      const salt = ionic(base.ions[0].ion.id, anionId);
      if (salt) add('acidBase', [base.formula, acid.formula], [salt.formula, 'H2O'], { key: salt.formula });
    }
  }

  // Acid + salt (curated)
  for (const r of reactionData.acidSalt) {
    add('acidSalt', r.reactants, r.products, { reason: r.reason, key: r.reactants[0] });
  }

  // Base + salt → new base + new salt, when something precipitates
  for (const base of [...species.values()].filter((s) => s.category === 'base' && SOLUBLE_BASE_CATIONS.includes(s.ions[0].ion.id))) {
    const baseCation = base.ions[0].ion.id;
    for (const salt of [...species.values()].filter((s) => s.category === 'salt')) {
      const [{ ion: saltCation }, { ion: saltAnion }] = salt.ions;
      if (saltCation.id === baseCation || !BASE_SALT_ANIONS.includes(saltAnion.id)) continue;
      // Alkali salts only react with Ba(OH)2 (e.g. Ba(OH)2 + Na2SO4 → BaSO4↓); NH4+ salts give off NH3 instead.
      if (saltCation.id === 'NH4^+' || (ALKALI.includes(saltCation.id) && baseCation !== 'Ba^2+')) continue;
      if (!isSoluble(saltCation.id, saltAnion.id)) continue;
      const newBase = ionic(saltCation.id, 'OH^-');
      const newSalt = ionic(baseCation, saltAnion.id);
      if (!newBase || !newSalt) continue;
      const insoluble = [newBase, newSalt].find((c) => !isSoluble(c.ions[0].ion.id, c.ions[1].ion.id));
      if (!insoluble) continue;
      add('baseSalt', [base.formula, salt.formula], [newBase.formula, newSalt.formula],
        { reason: { type: 'precipitate', species: insoluble.formula }, key: salt.formula });
    }
  }

  // Metal + water
  for (const metal of WATER_METALS) {
    const cation = [...cations.values()].find((c) => c.formula === metal);
    add('metalWater', [metal, 'H2O'], [ionic(cation.id, 'OH^-').formula, 'H2'], { key: metal });
  }

  // Metal + acid and metal + salt (SPEC Part J).
  const levelOf = (...formulas) => maxLevel(...formulas.map((f) => get(f).level));
  const metals = buildMetalReactions({ add, species, get, ionic, cations, reactions, data: reactionData, levelOf });
  // Oxide + acid/base, heating, nonmetal + O₂, reduction (SPEC §M4).
  buildExtraReactions({ add, species, get, ionic });

  // "Will it react?" pairs (SPEC §G4).
  const reactPairs = buildReactPairs({
    species, get, ionic, reactions, balance,
    noAcidSalt: reactionData.noAcidSalt ?? [],
    levelOf,
  });
  reactPairs.push(...metals.pairs);

  return {
    cations, anions, species, reactions, reactPairs,
    /** "No reaction" cases for metal + acid / metal + salt (SPEC §J9); typing questions use them on Hard only. */
    nonReactions: metals.none,
    reactivityRank: metals.rank,
    reactivity: reactionData.reactivity ?? [],
    /** "Will it react?" pairs available at a difficulty. */
    reactPairsFor(level) {
      return reactPairs.filter((p) => levelIndex(p.level) <= levelIndex(level));
    },
    get,
    /** For the lab (SPEC §O4): the compound of two ions, the rule against it, and how it would be written. */
    ionic, exclusion, ionicCompound,
    /** Compounds of a category (oxide/acid/base/salt) available at a difficulty. */
    compoundsFor(category, level) {
      return [...species.values()].filter((s) => s.category === category && levelIndex(s.level) <= levelIndex(level));
    },
    /** Formulas of gases (25 °C, 1 bar) for mole calculations (SPEC §N3). */
    gasesFor(level) {
      return (compoundData.gases ?? []).filter((g) => levelIndex(g.level) <= levelIndex(level)).map((g) => g.formula);
    },
    /** Elements and simple molecules (Fe, H2, H2O…) available at a difficulty. */
    simpleFor(level) {
      return [...species.values()].filter((s) => ['simple', 'element'].includes(s.kind) && levelIndex(s.level) <= levelIndex(level));
    },
    reactionsFor(type, level) {
      return reactions.filter((r) => r.type === type && levelIndex(r.level) <= levelIndex(level));
    },
  };
}
