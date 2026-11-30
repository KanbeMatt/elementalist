// "Will it react?" pairs for Classification (SPEC §G4): acid + salt, base + salt, salt + salt,
// each with a "Yes" side (something precipitates or a gas forms) and a "No" side (everything stays dissolved).
import { isSoluble } from './solubility.js';

// Anions used for generated pairs. Sulfides, sulfites and acid salts are left out:
// they hydrolyse, give off gases or react with OH⁻, which school rules don't cover simply.
const PAIR_ANIONS = ['Cl^-', 'Br^-', 'I^-', 'NO3^-', 'SO4^2-', 'CO3^2-', 'PO4^3-'];
const SOLUBLE_BASES = ['Na^+', 'K^+', 'Ba^2+'];

const cationOf = (c) => c.ions[0].ion.id;
const anionOf = (c) => c.ions[1].ion.id;
const soluble = (c) => isSoluble(cationOf(c), anionOf(c));

/**
 * @param o.species   Map formula → compound
 * @param o.get       formula → compound
 * @param o.ionic     (cationId, anionId) → compound or null (respects the exclusion list)
 * @param o.reactions all reactions (acidSalt and baseSalt are the "Yes" pairs)
 * @param o.noAcidSalt curated "No" pairs for acid + salt: [[acid, salt], …]
 * @param o.balance   (reactants, products) → coefficients
 * @param o.levelOf   (...formulas) → level of the hardest one
 * @returns Array<{ id, pairType, reactants, reacts, products, coefficients?, reason?, level }>
 */
export function buildReactPairs({ species, get, ionic, reactions, noAcidSalt, balance, levelOf }) {
  const pairs = [];
  const seen = new Set();
  const push = (pair) => {
    const key = [...pair.reactants].sort().join('+');
    if (seen.has(key)) return;
    seen.add(key);
    pairs.push({ id: `react:${pair.reactants.join('+')}`, level: levelOf(...pair.reactants, ...pair.products), ...pair });
  };

  // Yes: the reactions already used by Reactions mode.
  for (const r of reactions.filter((x) => x.type === 'acidSalt' || x.type === 'baseSalt')) {
    push({ pairType: r.type, reactants: r.reactants, reacts: true, products: r.products, coefficients: r.coefficients, reason: r.reason });
  }

  // Acid + salt, No: curated (concentrated-acid cases such as H₂SO₄ + NaCl are left out on purpose).
  for (const [acidF, saltF] of noAcidSalt) {
    const acid = get(acidF);
    const salt = get(saltF);
    const newSalt = ionic(cationOf(salt), anionOf(acid));
    const newAcid = [...species.values()].find((s) => s.category === 'acid' && anionOf(s) === anionOf(salt));
    if (!acid || !salt || !newSalt || !newAcid) throw new Error(`Bad "no reaction" pair ${acidF} + ${saltF}`);
    push({ pairType: 'acidSalt', reactants: [acidF, saltF], reacts: false, products: [newSalt.formula, newAcid.formula] });
  }

  const salts = [...species.values()].filter((s) => s.category === 'salt' && PAIR_ANIONS.includes(anionOf(s)) && soluble(s));

  // Base + salt, No: soluble base + soluble salt where both new compounds dissolve.
  // NH₄⁺ salts are left out (they give off NH₃ with a base).
  for (const base of [...species.values()].filter((s) => s.category === 'base' && SOLUBLE_BASES.includes(cationOf(s)))) {
    for (const salt of salts) {
      if (cationOf(salt) === cationOf(base) || cationOf(salt) === 'NH4^+') continue;
      const newBase = ionic(cationOf(salt), 'OH^-');
      const newSalt = ionic(cationOf(base), anionOf(salt));
      if (!newBase || !newSalt || !soluble(newBase) || !soluble(newSalt)) continue;
      push({ pairType: 'baseSalt', reactants: [base.formula, salt.formula], reacts: false, products: [newBase.formula, newSalt.formula] });
    }
  }

  // Salt + salt: two soluble salts swap ions; it reacts when a new salt is insoluble.
  for (let i = 0; i < salts.length; i++) {
    for (let j = i + 1; j < salts.length; j++) {
      const [a, b] = [salts[i], salts[j]];
      if (cationOf(a) === cationOf(b) || anionOf(a) === anionOf(b)) continue;
      const p1 = ionic(cationOf(a), anionOf(b));
      const p2 = ionic(cationOf(b), anionOf(a));
      if (!p1 || !p2) continue;
      const insoluble = [p1, p2].find((p) => !soluble(p));
      const reactants = [a.formula, b.formula];
      const products = [p1.formula, p2.formula];
      if (!insoluble) {
        push({ pairType: 'saltSalt', reactants, reacts: false, products });
        continue;
      }
      const coefficients = balance(reactants, products);
      if (!coefficients) continue;
      push({ pairType: 'saltSalt', reactants, reacts: true, products, coefficients, reason: { type: 'precipitate', species: insoluble.formula } });
    }
  }
  return pairs;
}
