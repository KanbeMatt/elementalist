// Metal + acid and metal + salt (displacement) reactions, from the reactivity series (SPEC Part J).
import { isSoluble } from './solubility.js';

/** The ion each metal forms in these reactions: Fe and Sn go to +2 with dilute acids and salts (§J3). */
export const METAL_ION = {
  Li: 'Li^+', Na: 'Na^+', K: 'K^+', Ca: 'Ca^2+', Ba: 'Ba^2+', Mg: 'Mg^2+', Al: 'Al^3+', Zn: 'Zn^2+',
  Fe: 'Fe^2+', Ni: 'Ni^2+', Sn: 'Sn^2+', Pb: 'Pb^2+', Cu: 'Cu^2+', Hg: 'Hg^2+', Ag: 'Ag^+',
};
const DILUTE_ACIDS = ['HCl', 'H2SO4'];
// Metals whose salt layer would stop the reaction with dilute HCl / H2SO4 (PbCl2, PbSO4).
const NO_DILUTE_ACID = ['Pb'];
// Displacement: the metal that goes in, the salts it can meet, and their anions.
const DISPLACING = ['Mg', 'Al', 'Zn', 'Fe', 'Ni', 'Sn', 'Pb', 'Cu', 'Ag'];
const SALT_METALS = ['Mg^2+', 'Al^3+', 'Zn^2+', 'Fe^2+', 'Ni^2+', 'Sn^2+', 'Pb^2+', 'Cu^2+', 'Hg^2+', 'Ag^+'];
const SALT_ANIONS = ['Cl^-', 'NO3^-', 'SO4^2-'];
// Very reactive metals in a salt solution react with the water first, then their base meets the salt (§J9).
const WATER_FIRST_METALS = { 'Na^+': 'Na', 'K^+': 'K', 'Ba^2+': 'Ba' };
const WATER_FIRST_SALT_IONS = ['Cu^2+', 'Fe^2+', 'Fe^3+', 'Mg^2+', 'Zn^2+'];

/**
 * Reactivity rank: lower = more reactive. Li and Ba aren't in the school series; they rank with the very reactive ones.
 */
export function makeRank(series, veryReactive) {
  return (symbol) => {
    const i = series.indexOf(symbol);
    if (i >= 0) return i;
    return veryReactive.includes(symbol) ? -1 : Infinity;
  };
}

/**
 * Adds metalAcid and metalSalt reactions, and returns the "no reaction" cases and Will-it-react? pairs.
 * @param o.add          chem.js add(type, reactants, products, extra)
 * @param o.species/get/ionic/cations  from buildChem
 * @param o.reactions    reactions built so far (Base + salt is reused for "water first")
 * @param o.data         data/reactions.json
 * @param o.levelOf      (...formulas) → hardest level
 */
export function buildMetalReactions({ add, species, get, ionic, cations, reactions, data, levelOf }) {
  const series = data.reactivity ?? [];
  const veryReactive = data.veryReactive ?? [];
  const rank = makeRank(series, veryReactive);
  const ion = (metal) => cations.get(METAL_ION[metal]);
  const soluble = (c) => isSoluble(c.ions[0].ion.id, c.ions[1].ion.id);

  // Every metal can appear on its own (as a reactant or a freed product).
  for (const metal of Object.keys(METAL_ION)) {
    if (!species.has(metal) && ion(metal)) {
      species.set(metal, { formula: metal, kind: 'element', category: null, level: ion(metal).level });
    }
  }

  const none = []; // "no reaction" cases: typing questions on Hard (§J9), and "No" pairs
  const pairs = [];

  // ---------- Metal + dilute acid → salt + H2 ----------
  for (const metal of Object.keys(METAL_ION)) {
    if (NO_DILUTE_ACID.includes(metal) || !ion(metal)) continue;
    for (const acidF of DILUTE_ACIDS) {
      const acid = get(acidF);
      const reactants = [metal, acidF];
      const labels = { [acidF]: 'dilute' };
      if (rank(metal) < rank('H')) {
        const salt = ionic(ion(metal).id, acid.ions[1].ion.id);
        if (!salt) continue;
        const group = rank(metal) <= rank('Ca') ? 'veryReactive' : 'normal';
        add('metalAcid', reactants, [salt.formula, 'H2'], { metal, acid: acidF, labels, group, reason: { type: 'gas', species: 'H2' } });
      } else {
        none.push({ id: `metalAcid:${metal}+${acidF}:none`, type: 'metalAcid', reactants, products: [], none: true, group: 'none',
          metal, other: 'H', acid: acidF, labels, level: levelOf(...reactants) });
      }
    }
  }

  // ---------- Oxidising acids (Hard only, curated) ----------
  for (const r of data.metalAcidOxidising ?? []) {
    const gas = r.products.find((f) => ['SO2', 'NO', 'NO2'].includes(f));
    add('metalAcid', [r.metal, r.acid], r.products, {
      id: `metalAcid:${r.metal}+${r.acid}:${r.condition}`,
      metal: r.metal, acid: r.acid, labels: { [r.acid]: r.condition }, group: 'oxidising', oxidising: true, gas, level: 'hard',
    });
  }

  // ---------- Metal + salt (displacement) ----------
  const salts = [...species.values()].filter((s) => s.category === 'salt' && SALT_METALS.includes(s.ions[0].ion.id)
    && SALT_ANIONS.includes(s.ions[1].ion.id) && soluble(s));
  for (const metal of DISPLACING) {
    if (!ion(metal)) continue;
    for (const salt of salts) {
      const saltMetal = salt.ions[0].ion.formula;
      if (saltMetal === metal) continue;
      const reactants = [metal, salt.formula];
      const labels = { [salt.formula]: 'solution' };
      if (rank(metal) < rank(saltMetal)) {
        const newSalt = ionic(ion(metal).id, salt.ions[1].ion.id);
        if (!newSalt || !soluble(newSalt) || !get(saltMetal)) continue; // an insoluble layer would stop it
        add('metalSalt', reactants, [newSalt.formula, saltMetal], {
          metal, other: saltMetal, labels, group: 'normal', reason: { type: 'displace', species: saltMetal },
        });
      } else if (metal !== 'Ag' || saltMetal !== 'Hg') {
        none.push({ id: `metalSalt:${metal}+${salt.formula}:none`, type: 'metalSalt', reactants, products: [], none: true, group: 'none',
          metal, other: saltMetal, labels, level: levelOf(...reactants) });
      }
    }
  }

  // ---------- Very reactive metal + salt solution: water first, then the base precipitates ----------
  for (const r of reactions.filter((x) => x.type === 'baseSalt')) {
    const base = get(r.reactants[0]);
    const salt = get(r.reactants[1]);
    const metal = WATER_FIRST_METALS[base.ions[0].ion.id];
    if (!metal || !WATER_FIRST_SALT_IONS.includes(salt.ions[0].ion.id) || !SALT_ANIONS.includes(salt.ions[1].ion.id)) continue;
    add('metalSalt', [metal, 'H2O', salt.formula], [...r.products, 'H2'], {
      id: `metalSalt:${metal}+${salt.formula}`,
      promptReactants: [metal, salt.formula],
      metal, base: base.formula, labels: { [salt.formula]: 'solution' }, group: 'veryReactive', reason: r.reason,
    });
  }

  // ---------- "Will it react?" pairs (Part G) ----------
  for (const r of reactions.filter((x) => (x.type === 'metalAcid' || x.type === 'metalSalt') && x.group === 'normal')) {
    pairs.push({ id: `react:${r.id}`, pairType: r.type, reactants: r.reactants, reacts: true, products: r.products,
      coefficients: r.coefficients, reason: r.reason, metal: r.metal, other: r.other ?? 'H', level: r.level });
  }
  for (const n of none) {
    pairs.push({ id: `react:${n.id}`, pairType: n.type, reactants: n.reactants, reacts: false, products: [],
      metal: n.metal, other: n.other, level: n.level });
  }
  return { none, pairs, rank };
}
