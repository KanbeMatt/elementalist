// The lab's reactions: mixing, heating, and what it looks like (SPEC §O5). Pure.
// Uses every reaction the quizzes know, plus a few families from the same school rules that the quizzes
// only sample (acid + any carbonate, ammonium salt + base…). What isn't covered is 'unknown', never "no reaction".
import { balance } from '../chem/chem.js';
import { display } from '../chem/formula.js';
import { isSoluble, DECOMPOSES_IN_WATER, SLIGHTLY_SOLUBLE } from '../chem/solubility.js';

const keyOf = (...formulas) => [...formulas].sort().join('+');
const cationOf = (s) => s.ions?.[0].ion.id;
const anionOf = (s) => s.ions?.[1].ion.id;
const soluble = (s) => isSoluble(cationOf(s), anionOf(s));

const PLAIN_ANIONS = ['Cl^-', 'Br^-', 'I^-', 'NO3^-', 'SO4^2-', 'CO3^2-', 'PO4^3-'];
const VERY_REACTIVE = ['Li', 'Na', 'K', 'Ca', 'Ba'];
// Acids with HNO₃ oxidise these, so the simple "swap the ions" rules don't hold.
const OXIDISED_EASILY = ['Fe^2+', 'Sn^2+', 'Cu^+'];
// Sulfides that dilute acids dissolve; CuS, PbS, Ag₂S and HgS stay as they are.
const SULFIDES_WITH_ACID = ['Li^+', 'Na^+', 'K^+', 'NH4^+', 'Mg^2+', 'Ca^2+', 'Ba^2+', 'Fe^2+', 'Zn^2+', 'Mn^2+'];
const GAS_FROM = [
  { anion: 'CO3^2-', gas: ['H2O', 'CO2'], acids: ['HCl', 'HBr', 'HNO3', 'H2SO4'] },
  { anion: 'HCO3^-', gas: ['H2O', 'CO2'], acids: ['HCl', 'HBr', 'HNO3', 'H2SO4'] },
  { anion: 'SO3^2-', gas: ['H2O', 'SO2'], acids: ['HCl', 'HBr', 'H2SO4'] },
  { anion: 'S^2-', gas: ['H2S'], acids: ['HCl', 'HBr', 'H2SO4'], cations: SULFIDES_WITH_ACID },
];
const HEAT_STABLE = ['Na2CO3', 'K2CO3', 'NaOH', 'KOH'];
const NO_COLD_WATER = ['Zn', 'Fe', 'Ni', 'Sn', 'Pb', 'Cu', 'Hg', 'Ag'];
const OXIDE_WATER_UNSURE = ['Mg^2+'];

/** The game's substances plus the ones only the lab needs (NH₃). The quizzes keep using the original. */
export function labChem(chem) {
  const species = new Map([...chem.species, ['NH3', { formula: 'NH3', kind: 'simple', category: null, level: 'medium' }]]);
  return { ...chem, species, get: (f) => species.get(f) };
}

/** Every reaction and every known "no reaction", by what goes in. `chem`: from labChem. */
export function buildMixes(chem) {
  const reactions = new Map(); // key → reactions (several when the acid's strength decides)
  const none = new Map(); // key → [{ none: true, why, … }]
  const byId = new Map();
  const all = [...chem.species.values()];

  function add(r, inputs = r.promptReactants ?? r.reactants) {
    const key = keyOf(...inputs);
    const reaction = { ...r, inputs };
    // Metals burn or combine with Cl₂ and S only when heated, except the very reactive ones in air.
    if (r.type === 'metalNonmetal' && !(VERY_REACTIVE.includes(r.reactants[0]) && r.reactants[1] === 'O2')) reaction.condition = 'heat';
    reactions.set(key, [...(reactions.get(key) ?? []), reaction]);
    byId.set(reaction.id, reaction);
  }
  const known = (...f) => reactions.has(keyOf(...f)) || none.has(keyOf(...f));
  function make(type, reactants, products, extra = {}) {
    if (known(...reactants) || !products.every((p) => chem.get(p))) return;
    const coefficients = balance(reactants, products);
    if (coefficients) add({ id: `lab:${type}:${reactants.join('+')}`, type, reactants, products, coefficients, ...extra });
  }
  function refuse(reactants, why, extra = {}) {
    if (!known(...reactants)) none.set(keyOf(...reactants), [{ none: true, why, ...extra }]);
  }

  // ---------- What the quizzes know ----------
  for (const r of chem.reactions) add(r);
  for (const p of chem.reactPairs) {
    if (p.metal) continue; // metals: in reactions and nonReactions already
    if (!p.reacts) refuse(p.reactants, 'dissolved', { products: p.products });
    else if (!known(...p.reactants)) add({ ...p, type: p.pairType });
  }
  for (const n of chem.nonReactions) none.set(keyOf(...n.reactants), [{ none: true, why: n.type, metal: n.metal, other: n.other, labels: n.labels }]);

  // ---------- The same rules, for the rest ----------
  const salts = all.filter((s) => s.category === 'salt');
  const bases = all.filter((s) => s.category === 'base');
  const solubleSalts = salts.filter((s) => soluble(s) && PLAIN_ANIONS.includes(anionOf(s)) && !DECOMPOSES_IN_WATER.includes(s.formula));
  const solubleBases = bases.filter((s) => soluble(s) || s.formula === 'Ca(OH)2');
  const acidOf = (anionId) => all.find((s) => s.kind === 'acid' && anionOf(s) === anionId);

  // Acid + carbonate, sulfite or sulfide → a gas.
  for (const { anion, gas, acids, cations } of GAS_FROM) {
    for (const salt of salts.filter((s) => anionOf(s) === anion && (!cations || cations.includes(cationOf(s))))) {
      for (const acid of acids) {
        if (acid === 'HNO3' && OXIDISED_EASILY.includes(cationOf(salt))) continue;
        const made = chem.ionic(cationOf(salt), anionOf(chem.get(acid)));
        if (made) make('acidSalt', [salt.formula, acid], [made.formula, ...gas], { reason: { type: 'gas', species: gas.at(-1) } });
      }
    }
  }
  // Acid + soluble salt → a precipitate, or nothing when everything stays dissolved.
  for (const salt of solubleSalts.filter((s) => ['Cl^-', 'Br^-', 'NO3^-', 'SO4^2-'].includes(anionOf(s)))) {
    for (const acid of ['HCl', 'HBr', 'HI', 'HNO3', 'H2SO4'].map(chem.get)) {
      if (OXIDISED_EASILY.includes(cationOf(salt))) continue;
      if (anionOf(acid) === anionOf(salt)) {
        if (acid.formula !== 'H2SO4') refuse([acid.formula, salt.formula], 'shared'); // H₂SO₄ + Na₂SO₄ makes NaHSO₄
        continue;
      }
      const made = chem.ionic(cationOf(salt), anionOf(acid));
      if (!made || SLIGHTLY_SOLUBLE.includes(made.formula)) continue;
      const freed = acidOf(anionOf(salt)).formula;
      if (!soluble(made)) make('acidSalt', [salt.formula, acid.formula], [made.formula, freed], { reason: { type: 'precipitate', species: made.formula } });
      // Only HCl and HNO₃: concentrated H₂SO₄ does react with solid chlorides and nitrates.
      else if (['HCl', 'HNO3'].includes(acid.formula) && anionOf(salt) !== 'Br^-') refuse([acid.formula, salt.formula], 'dissolved', { products: [made.formula, freed] });
    }
  }
  // Ammonium salt + soluble base → ammonia.
  for (const salt of salts.filter((s) => cationOf(s) === 'NH4^+' && PLAIN_ANIONS.includes(anionOf(s)))) {
    for (const base of solubleBases.filter((b) => b.formula !== 'LiOH')) {
      const made = chem.ionic(cationOf(base), anionOf(salt));
      if (made) make('ammonia', [salt.formula, base.formula], [made.formula, 'NH3', 'H2O'], { reason: { type: 'gas', species: 'NH3' } });
    }
  }
  // Hydrogen carbonates break down when heated.
  for (const salt of salts.filter((s) => anionOf(s) === 'HCO3^-' && cationOf(s) !== 'NH4^+')) {
    make('hydrogenCarbonate', [salt.formula], [chem.ionic(cationOf(salt), 'CO3^2-').formula, 'CO2', 'H2O'], { condition: 'heat' });
  }
  for (const f of HEAT_STABLE) refuse([f], 'heatStable');
  // Swapping ions changes nothing when the two already share one.
  const dissolved = [...solubleSalts, ...solubleBases];
  dissolved.forEach((a, i) => dissolved.slice(i + 1).forEach((b) => {
    if (cationOf(a) === cationOf(b) || anionOf(a) === anionOf(b)) refuse([a.formula, b.formula], 'shared');
  }));
  // Water: some things only dissolve, some don't even do that.
  for (const s of all) {
    if (s.formula === 'H2O') continue;
    if (s.kind === 'element') {
      if (NO_COLD_WATER.includes(s.formula)) refuse([s.formula, 'H2O'], 'coldWater');
    } else if (s.category === 'oxide' && s.oxideType !== 'neutral') {
      if (s.kind === 'ionic' && !OXIDE_WATER_UNSURE.includes(cationOf(s))) refuse([s.formula, 'H2O'], 'oxideWater');
    } else if (s.kind === 'acid' && !s.unstable) refuse([s.formula, 'H2O'], 'dissolves');
    else if (s.kind === 'ionic' && s.category !== 'oxide' && !DECOMPOSES_IN_WATER.includes(s.formula)) {
      refuse([s.formula, 'H2O'], SLIGHTLY_SOLUBLE.includes(s.formula) ? 'dissolvesSlightly' : soluble(s) ? 'dissolves' : 'staysSolid');
    }
  }
  // Neutral oxides react with neither water, acids nor bases.
  for (const s of all.filter((x) => x.oxideType === 'neutral')) {
    for (const other of ['H2O', 'HCl', 'H2SO4', ...solubleBases.map((b) => b.formula)]) refuse([s.formula, other], 'neutralOxide', { oxide: s.formula });
  }
  return { reactions, none, byId };
}

/**
 * Puts substances together (or one on its own, to heat it).
 * @param heated the mixture is being heated
 * @returns {{ outcome: 'reacts', reaction } | { outcome: 'choose', options: object[] }
 *   | { outcome: 'needsHeat', reaction } | { outcome: 'none', none } | { outcome: 'unknown' } | { outcome: 'same' }}
 *   choose: the acid's strength decides, so the player picks; options are reactions or "no reaction" entries
 */
export function mix(mixes, formulas, { heated = false } = {}) {
  if (formulas.length === 2 && formulas[0] === formulas[1]) return { outcome: 'same' };
  const key = keyOf(...formulas);
  const options = [...(mixes.none.get(key) ?? []), ...(mixes.reactions.get(key) ?? [])];
  if (!options.length) return { outcome: 'unknown' };
  if (options.length > 1) return { outcome: 'choose', options };
  return settle(options[0], heated);
}

/** The outcome of one option, e.g. after the player picked it. */
export function settle(option, heated = false) {
  if (option.none) return { outcome: 'none', none: option };
  return option.condition && !heated ? { outcome: 'needsHeat', reaction: option } : { outcome: 'reacts', reaction: option };
}

/** "dilute", "conc": what tells two options apart. */
export const optionLabel = (option) => Object.values(option.labels ?? {})[0] ?? null;

const find = (groups, item) => Object.keys(groups ?? {}).find((k) => groups[k].includes(item)) ?? null;

/** Colour of a substance as a solid, or null when it isn't a well-known one. */
export const solidLook = (appearance, formula) =>
  find(appearance.solids, formula) ?? find(appearance.drySolids, formula) ?? find(appearance.metals, formula);

/**
 * What can be seen: the liquid before and after, solids, gases, and whether it was heated.
 * @returns {{ wet, heat, from, to, solids: [{ formula, kind, color, texture }], gases: [{ formula, color }] }}
 *   kind: 'precipitate' (from a solution), 'metal' or 'solid'; from/to: colour of the liquid, null = colourless
 */
export function effectsOf(chem, appearance, reaction) {
  const { reactants, products, condition } = reaction;
  const get = (f) => chem.get(f);
  const heat = Boolean(condition);
  const isGas = (f) => appearance.gases.all.includes(f);
  const dissolves = (f) => {
    const s = get(f);
    return s.kind === 'acid' ? !isGas(f) : s.kind === 'ionic' && s.category !== 'oxide' && soluble(s) && !DECOMPOSES_IN_WATER.includes(f);
  };
  // Something has to be in water: water itself, or a dissolved substance.
  const wet = !heat && (reactants.some((f) => ['H2O', 'Ca(OH)2'].includes(f) || dissolves(f))); // Ca(OH)₂: limewater
  const tint = (list) => list.filter(dissolves).map((f) => find(appearance.solutions, cationOf(get(f)))).find(Boolean) ?? null;
  const solids = [];
  const gases = [];
  for (const formula of products) {
    if (formula === 'H2O') {
      if (heat) gases.push({ formula, color: null });
    } else if (isGas(formula)) gases.push({ formula, color: find(appearance.gases.colors, formula) });
    else if (!wet || !dissolves(formula)) {
      const kind = get(formula).kind === 'element' ? 'metal' : wet ? 'precipitate' : 'solid';
      solids.push({ formula, kind, color: solidLook(appearance, formula), texture: find(appearance.textures, formula) });
    }
  }
  return { wet, heat, from: wet ? tint(reactants) : null, to: wet ? tint(products) : null, solids, gases };
}

/**
 * The balanced equation with ↓ and ↑, as parts: [{ text } | { arrow: conditionKey|null }].
 * @param label (key) → text for "dilute", "conc"…
 */
export function equationParts(reaction, effects, label) {
  const { reactants, products, coefficients, labels = {} } = reaction;
  const n = (i) => (coefficients[i] > 1 ? coefficients[i] : '');
  const left = reactants.map((f, i) => `${n(i)}${display(f)}${labels[f] && labels[f] !== 'solution' ? ` (${label(labels[f])})` : ''}`);
  // ↑ only when no gas went in; ↓ only for solids leaving a solution.
  const gasIn = reactants.some((f) => ['H2', 'O2', 'Cl2', 'CO', 'CO2', 'SO2', 'SO3'].includes(f));
  const onlySlaking = ['oxideWater', 'metalWater'].includes(reaction.type); // Ca(OH)₂ here is written without ↓
  const mark = (f) => {
    if (effects.wet && !onlySlaking && effects.solids.some((s) => s.formula === f)) return '↓';
    return !gasIn && f !== 'H2O' && effects.gases.some((g) => g.formula === f) ? '↑' : '';
  };
  const right = products.map((f, i) => `${n(reactants.length + i)}${display(f)}${mark(f)}`);
  return [{ text: left.join(' + ') }, { arrow: reaction.condition ?? null }, { text: right.join(' + ') }];
}
