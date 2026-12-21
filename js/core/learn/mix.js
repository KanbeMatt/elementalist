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
  { anion: 'CO3^2-', gas: ['H2O', 'CO2'], acids: ['HCl', 'HBr', 'HI', 'HNO3', 'H2SO4'] },
  { anion: 'HCO3^-', gas: ['H2O', 'CO2'], acids: ['HCl', 'HBr', 'HI', 'HNO3', 'H2SO4'] },
  { anion: 'SO3^2-', gas: ['H2O', 'SO2'], acids: ['HCl', 'HBr', 'H2SO4'] },
  { anion: 'S^2-', gas: ['H2S'], acids: ['HCl', 'HBr', 'H2SO4'], cations: SULFIDES_WITH_ACID },
];
const HEAT_STABLE = ['Na2CO3', 'K2CO3', 'NaOH', 'KOH'];
const NO_COLD_WATER = ['Zn', 'Fe', 'Ni', 'Sn', 'Pb', 'Cu', 'Hg', 'Ag'];
const OXIDE_WATER_UNSURE = ['Mg^2+'];

const NOBLE = ['Au', 'Pt'];
const PASSIVE = ['Al', 'Fe', 'Cr'];
export const STRENGTHS = ['dilute', 'conc', 'concHot', 'concCold'];
/** Other ways one substance can go, e.g. glucose: ferment it, or heat it strongly. */
const WAYS = ['yeast', 'strongHeat', 'burn', 'platinum', 'dissolve', 'photosynthesis', 't140', 't170', 'catalytic'];
/** Electrolysis: of the molten substance, or of its solution in water. Never by just heating. */
export const ELECTRO = ['electroMolten', 'electroSolution'];

/**
 * The game's substances plus the ones only the lab needs. The quizzes keep using the original.
 * @param extra data/labReactions.json
 */
export function labChem(chem, extra = { substances: [] }) {
  const species = new Map([...chem.species, ['NH3', { formula: 'NH3', kind: 'simple', category: null, level: 'medium' }]]);
  for (const { formula, state, names, tint = null } of extra.substances) {
    species.set(formula, { formula, kind: state === 'element' ? 'element' : 'simple', category: null, level: 'hard', extra: true, state, names, tint });
  }
  return { ...chem, species, get: (f) => species.get(f) };
}

/** "2KI + Cl2 = 2KCl + I2 | ox:Cl2 heat" → { reactants, products, coefficients, flags: { ox: 'Cl2', heat: true } } */
export function parseEquation(line) {
  const [equation, flagText = ''] = line.split(' | ');
  const [left, right] = equation.split(' = ').map((side) => side.split(' + ').map((term) => /^(\d*)(.+)$/.exec(term)));
  const flags = Object.fromEntries(flagText.split(' ').filter(Boolean).map((f) => {
    const [key, value = true] = f.split(':');
    return [key, value];
  }));
  return { reactants: left.map((m) => m[2]), products: right.map((m) => m[2]), coefficients: [...left, ...right].map((m) => Number(m[1] || 1)), flags };
}

/** What goes on the bench: water, then oxygen from the air, join in by themselves. */
function inputsOf(reactants) {
  let inputs = reactants;
  for (const helper of ['H2O', 'O2']) if (inputs.length > 2) inputs = inputs.filter((f) => f !== helper);
  return inputs;
}

/** Every reaction and every known "no reaction", by what goes in. `chem`: from labChem; `extra`: data/labReactions.json. */
export function buildMixes(chem, extra = { groups: [] }) {
  const reactions = new Map(); // key → reactions (several when the acid's strength decides)
  const none = new Map(); // key → [{ none: true, why, … }]
  const byId = new Map();
  const electro = new Map(); // key → electrolysis reactions, kept apart from mixing
  const all = [...chem.species.values()];

  function add(r, inputs = r.promptReactants ?? r.reactants) {
    const key = keyOf(...inputs);
    const reaction = { ...r, inputs };
    if (ELECTRO.includes(r.condition)) {
      electro.set(key, [...(electro.get(key) ?? []), reaction]);
      byId.set(reaction.id, reaction);
      return;
    }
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
    const key = keyOf(...reactants);
    if (none.has(key)) return;
    // Reactions that need a third substance don't count: without it, there's no reaction.
    const only = reactions.get(key)?.filter((r) => !r.medium);
    if (!only?.length) none.set(key, [{ none: true, why, ...extra }]);
    // Only the concentrated acid reacts, e.g. CuSO₄ + HCl: the dilute one is "no reaction".
    else if (only.every((r) => ['conc', 'concHot'].includes(optionLabel(r)))) {
      none.set(key, [{ none: true, why, ...extra, labels: { [Object.keys(only[0].labels)[0]]: 'dilute' } }]);
    }
  }

  // ---------- What the quizzes know ----------
  for (const r of chem.reactions) add(r);
  for (const p of chem.reactPairs) {
    if (p.metal) continue; // metals: in reactions and nonReactions already
    if (!p.reacts) refuse(p.reactants, 'dissolved', { products: p.products });
    else if (!known(...p.reactants)) add({ ...p, type: p.pairType });
  }
  for (const n of chem.nonReactions) none.set(keyOf(...n.reactants), [{ none: true, why: n.type, metal: n.metal, other: n.other, labels: n.labels }]);

  // ---------- The lab's own list ----------
  for (const { type, condition = null, list } of extra.groups) {
    for (const line of list) {
      const { flags, ...equation } = parseEquation(line);
      // with:X — a third substance the mixture needs, e.g. H₂SO₄ for KMnO₄ + FeSO₄; added with a button.
      const medium = flags.with ?? null;
      const inputs = inputsOf(medium ? equation.reactants.filter((f) => f !== medium) : equation.reactants);
      const key = keyOf(...inputs);
      const strength = STRENGTHS.find((s) => flags[s]);
      const electrolysis = flags.molten ? 'electroMolten' : flags.electro ? 'electroSolution' : null;
      const heat = electrolysis ?? (flags.heat ? 'heat' : flags.light ? 'light' : flags.cold ? null : condition);
      // else:Y — what to call the reactions already there, when this one is another way (by:X) to go.
      if (flags.else) for (const r of reactions.get(key) ?? []) r.labels ??= { [inputs[0]]: flags.else };
      if (strength) {
        // The entry that was there, if it says nothing, is about the dilute acid.
        for (const r of [...(reactions.get(key) ?? []), ...(none.get(key) ?? [])]) r.labels ??= { [flags[strength]]: 'dilute' };
      } else if (!medium && !electrolysis) none.delete(key);
      add({
        id: `lab:${type}:${inputs.join('+')}${strength ? `:${strength}` : heat && inputs.length > 1 ? `:${heat}` : ''}${medium ? `:${medium}` : ''}${flags.by && byId.has(`lab:${type}:${inputs.join('+')}`) ? `:${flags.by}` : ''}`,
        type, ...equation, extra: true,
        ...(heat && { condition: heat }),
        ...(strength && { labels: { [flags[strength]]: strength } }),
        ...(flags.by && { labels: { [inputs[0]]: flags.by } }),
        ...(medium && { medium }),
        ...((flags.wet || flags.dry) && { wet: Boolean(flags.wet) }),
        catalyst: flags.cat ?? null, gas: flags.gas ?? null, oxidiser: flags.ox ?? null, reducer: flags.red ?? null,
      }, inputs);
    }
  }
  for (const metal of PASSIVE.filter(chem.get)) {
    for (const acid of ['HNO3', 'H2SO4']) {
      const key = keyOf(metal, acid);
      none.set(key, [...(none.get(key) ?? []), { none: true, why: 'passive', metal, labels: { [acid]: 'concCold' } }]);
    }
  }
  for (const metal of NOBLE.filter(chem.get)) for (const other of ['O2', 'H2O', 'HCl', 'H2SO4', 'HNO3']) refuse([metal, other], 'noble', { metal });
  refuse(['Ag', 'O2'], 'silverAir');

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
  // Basic oxide + the acids the quizzes leave out.
  for (const oxide of all.filter((s) => s.category === 'oxide' && s.kind === 'ionic' && !['Cu^+', 'Sn^4+', 'Cr^3+'].includes(cationOf(s)))) {
    for (const acid of ['HBr', 'HI', 'H3PO4']) {
      const made = chem.ionic(cationOf(oxide), anionOf(chem.get(acid)));
      if (made) make('oxideAcidMore', [oxide.formula, acid], [made.formula, 'H2O']);
    }
  }
  // Soluble base + soluble salt, and salt + salt, with Ca(OH)₂ and the anions the quizzes leave out.
  const swappable = salts.filter((s) => soluble(s) && !SLIGHTLY_SOLUBLE.includes(s.formula) && [...PLAIN_ANIONS, 'SO3^2-', 'S^2-', 'F^-'].includes(anionOf(s))
    && !(anionOf(s) === 'S^2-' && ['Mg^2+', 'Ca^2+', 'Ba^2+'].includes(cationOf(s))));
  const swap = (type, a, b) => {
    const made = [chem.ionic(cationOf(b), anionOf(a)), chem.ionic(cationOf(a), anionOf(b))];
    if (!made[0] || !made[1] || cationOf(a) === cationOf(b) || anionOf(a) === anionOf(b)) return;
    const solid = made.find((s) => !soluble(s) && !SLIGHTLY_SOLUBLE.includes(s.formula));
    if (solid) make(type, [a.formula, b.formula], made.map((s) => s.formula), { reason: { type: 'precipitate', species: solid.formula } });
  };
  for (const base of solubleBases.filter((b) => b.formula !== 'LiOH')) {
    for (const salt of swappable.filter((s) => cationOf(s) !== 'NH4^+' && anionOf(s) !== 'S^2-')) swap('baseSalt', base, salt);
  }
  for (const a of swappable.filter((s) => ['SO3^2-', 'S^2-', 'F^-'].includes(anionOf(s)))) {
    // Al³⁺, Fe³⁺ and Cr³⁺ react with the water instead, and some ions are oxidised or reduced.
    const unsure = anionOf(a) === 'F^-' ? ['Al^3+', 'Fe^3+', 'Cr^3+', 'Sn^4+'] : ['Al^3+', 'Fe^3+', 'Cr^3+', ...(anionOf(a) === 'SO3^2-' ? ['Cu^2+', 'Hg^2+', 'Sn^4+'] : [])];
    const reactive = anionOf(a) === 'F^-' ? ['S^2-', 'SO3^2-'] : []; // handled with the sulfide or sulfite as `a`
    for (const b of swappable.filter((s) => !unsure.includes(cationOf(s)) && !reactive.includes(anionOf(s)))) swap('saltSalt', a, b);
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
  return { reactions, none, byId, electro };
}

/**
 * Puts substances together (or one on its own, to heat it).
 * @param heated the mixture is being heated
 * @returns {{ outcome: 'reacts', reaction } | { outcome: 'choose', options: object[] }
 *   | { outcome: 'needsHeat', reaction } | { outcome: 'none', none } | { outcome: 'unknown' } | { outcome: 'same' }}
 *   choose: the acid's strength decides, so the player picks; options are reactions or "no reaction" entries
 */
export function mix(mixes, formulas, { heated = false, medium = false } = {}) {
  if (formulas.length === 2 && formulas[0] === formulas[1]) return { outcome: 'same' };
  const key = keyOf(...formulas);
  const all = [...(mixes.none.get(key) ?? []), ...(mixes.reactions.get(key) ?? [])];
  // Reactions that need a third substance (H₂SO₄, NH₃…) happen only once it is added.
  const needing = all.filter((o) => o.medium);
  const plain = all.filter((o) => !o.medium);
  if (medium && needing.length) return { ...pick(needing, heated), added: needing[0].medium };
  if (!plain.length) return needing.length ? { outcome: 'needsMedium', reaction: needing[0] } : { outcome: 'unknown' };
  // It reacts one way as it is and another with the third substance, e.g. glucose + Cu(OH)₂ (+ NaOH, hot): let the player pick.
  if (needing.length && plain.every((o) => !o.none && !optionLabel(o))) return { outcome: 'choose', options: [...plain, ...needing], withMedium: true };
  return { ...pick(plain, heated), ...(needing.length && { medium: needing[0] }) };
}

function pick(options, heated) {
  if (options.length > 1 && (options.every((o) => STRENGTHS.includes(optionLabel(o))) || options.every((o) => WAYS.includes(optionLabel(o))))) {
    const order = (o) => [...STRENGTHS, ...WAYS].indexOf(optionLabel(o));
    return { outcome: 'choose', options: options.sort((a, b) => order(a) - order(b)) };
  }
  // Different products hot and cold, e.g. Cl₂ + KOH.
  return settle(options.find((o) => Boolean(o.condition) === heated) ?? options[0], heated);
}

/** The outcome of one option, e.g. after the player picked it. */
export function settle(option, heated = false) {
  if (option.none) return { outcome: 'none', none: option };
  return option.condition && !heated ? { outcome: 'needsHeat', reaction: option } : { outcome: 'reacts', reaction: option };
}

/** "dilute", "conc": what tells two options apart. */
export const optionLabel = (option) => Object.values(option.labels ?? {})[0] ?? null;

const find = (groups, item) => Object.keys(groups ?? {}).find((k) => groups[k].includes(item)) ?? null;

/** Colour of a substance as a solid, or null when it isn't a well-known one. `dry`: it formed without water. */
export const solidLook = (appearance, formula, dry = false) => {
  const groups = [appearance.solids, appearance.labSolids, appearance.drySolids];
  return (dry ? groups.reverse() : groups).map((g) => find(g, formula)).find(Boolean) ?? find(appearance.metals, formula);
};

/**
 * What can be seen: the liquid before and after, solids, gases, and whether it was heated.
 * @returns {{ wet, heat, from, to, solids: [{ formula, kind, color, texture }], gases: [{ formula, color }], liquids: formula[], dissolved: formula[], gasIn }}
 *   kind: 'precipitate' (from a solution), 'metal' or 'solid'; from/to: colour of the liquid, null = colourless;
 *   liquids: products that are a liquid of their own; gasIn: a gas went in;
 *   dissolved: solids that went in and are gone
 */
export function effectsOf(chem, appearance, reaction) {
  const { reactants, products, condition } = reaction;
  const get = (f) => chem.get(f);
  const heat = condition === 'heat' || condition === 'electroMolten'; // not light (CH₄ + Cl₂) or a solution's electrolysis
  const isGas = (f) => appearance.gases.all.includes(f) || reaction.gas === f;
  const dissolves = (f) => {
    const s = get(f);
    if (s.extra) return s.state === 'aq';
    return s.kind === 'acid' ? !isGas(f) : s.kind === 'ionic' && s.category !== 'oxide' && soluble(s) && !DECOMPOSES_IN_WATER.includes(f);
  };
  // Something has to be in water: water itself, or a dissolved substance.
  const wet = reaction.wet ?? (!heat && reactants.some((f) => ['H2O', 'Ca(OH)2'].includes(f) || dissolves(f))); // Ca(OH)₂: limewater
  const tint = (list) => {
    const inWater = list.filter(dissolves).map(get);
    return inWater.find((s) => s.tint)?.tint ?? inWater.map((s) => find(appearance.solutions, cationOf(s))).find(Boolean) ?? null;
  };
  const solids = [];
  const gases = [];
  const liquids = [];
  for (const formula of products) {
    if (formula === 'H2O') {
      if (heat && !wet) gases.push({ formula, color: null });
    } else if (isGas(formula) || (!wet && ['HCl', 'HBr', 'HI', 'HF'].includes(formula))) gases.push({ formula, color: find(appearance.gases.colors, formula) });
    else if (get(formula).state === 'l' || (!wet && get(formula).kind === 'acid')) liquids.push(formula);
    else if (!wet || !dissolves(formula)) {
      const kind = get(formula).kind === 'element' ? 'metal' : wet ? 'precipitate' : 'solid';
      solids.push({ formula, kind, color: solidLook(appearance, formula, !wet), texture: find(appearance.textures, formula) });
    }
  }
  // A solid that went into the water and left no other solid behind.
  const dissolved = wet && !solids.length
    ? reactants.filter((f) => f !== 'H2O' && !dissolves(f) && !isGas(f) && get(f).state !== 'l' && get(f).kind !== 'acid') : [];
  return { wet, heat, light: condition === 'light', dissolved, from: wet ? tint(reactants) : null, to: wet ? tint(products) : null, solids, gases, liquids, gasIn: reactants.some(isGas) };
}

/**
 * The balanced equation with ↓ and ↑, as parts: [{ text } | { arrow: conditionKey|null, catalyst }].
 * @param label (key) → text for "dilute", "conc"…
 */
export function equationParts(reaction, effects, label) {
  const { reactants, products, coefficients, labels = {} } = reaction;
  const n = (i) => (coefficients[i] > 1 ? coefficients[i] : '');
  const left = reactants.map((f, i) => `${n(i)}${display(f)}${STRENGTHS.includes(labels[f]) ? ` (${label(labels[f])})` : ''}`);
  // ↑ only when no gas went in; ↓ only for solids leaving a solution.
  const onlySlaking = ['oxideWater', 'metalWater'].includes(reaction.type); // Ca(OH)₂ here is written without ↓
  const mark = (f) => {
    if (effects.wet && !onlySlaking && effects.solids.some((s) => s.formula === f)) return '↓';
    return !effects.gasIn && f !== 'H2O' && effects.gases.some((g) => g.formula === f) ? '↑' : '';
  };
  const right = products.map((f, i) => `${n(reactants.length + i)}${display(f)}${mark(f)}`);
  return [{ text: left.join(' + ') }, { arrow: reaction.condition ?? null, catalyst: reaction.catalyst ?? null }, { text: right.join(' + ') }];
}
