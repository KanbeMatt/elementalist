// Everything the Learn table says about an element (SPEC §O3), and its search box. Pure.
import { gridPosition } from '../elements.js';
import { compoundNames, editDistance, fold, normalizeElementName } from '../chem/names.js';
import { isSoluble, SLIGHTLY_SOLUBLE } from '../chem/solubility.js';
import { solidColor } from './solubilityChart.js';

export const ELEMENT_TYPES = ['metal', 'nonmetal', 'metalloid', 'nobleGas', 'unknown'];
export const STATES = ['solid', 'liquid', 'gas', 'unknown'];
const FIRST_UNKNOWN_STATE = 104;

const lookup = (groups, symbol) => Object.keys(groups).find((k) => Array.isArray(groups[k]) && groups[k].includes(symbol));

export function elementType(school, el) {
  return lookup(school.types, el.symbol) ?? 'metal';
}

/** At 25 °C and 1 bar. */
export function elementState(school, el) {
  return el.number >= FIRST_UNKNOWN_STATE ? 'unknown' : lookup(school.states, el.symbol) ?? 'solid';
}

/** The element on its own: O₂ and O₃, or simply Fe. Empty when hardly any was ever made. */
function elementForms(school, el) {
  if (school.forms[el.symbol]) return school.forms[el.symbol].map(([formula, form]) => ({ formula, form }));
  return el.symbol === 'At' || elementType(school, el) === 'unknown' ? [] : [{ formula: el.symbol, form: null }];
}

/**
 * @param o { chem, school, appearance, chemNames } chemNames: the locale's "chem" section
 * @returns {{ type, state, known, forms, sources, valences, ox, oxides, hydroxides, acids, ions }}
 *   forms: the element on its own (đơn chất), [{ formula, form }]; sources: ores and places, [{ id, formula|null }]
 *   known: schools teach its valences and compounds; ions: [{ formula, charge }] used in the game
 */
export function elementInfo(el, { chem, school, appearance, chemNames }) {
  const data = school.elements[el.symbol];
  const compound = (formula) => {
    const species = chem.get(formula);
    const extra = school.compounds[formula];
    return {
      formula,
      name: species ? compoundNames(species, chemNames).display : extra.name,
      type: species?.oxideType ?? extra?.type ?? null,
    };
  };
  /** A hydroxide also says whether it dissolves and what colour the solid is, when the game knows. */
  const hydroxide = (formula) => {
    const c = compound(formula);
    const cation = chem.get(formula)?.ions?.[0].ion.id;
    if (!cation) return { ...c, solubility: null, color: null };
    const solubility = SLIGHTLY_SOLUBLE.includes(formula) ? 'slight' : isSoluble(cation, 'OH^-') ? 'soluble' : 'insoluble';
    return { ...c, solubility, color: solubility === 'insoluble' ? solidColor(appearance, formula) : null };
  };
  return {
    type: elementType(school, el),
    state: elementState(school, el),
    known: Boolean(data),
    forms: elementForms(school, el),
    sources: (school.sources[el.symbol] ?? []).map((id) => ({ id, formula: school.minerals[id] ?? null })),
    valences: data?.valences ?? [],
    ox: data?.ox ?? [],
    oxides: (data?.oxides ?? []).map(compound),
    hydroxides: (data?.hydroxides ?? []).map(hydroxide),
    acids: (data?.acids ?? []).map(compound),
    ions: [...chem.cations.values(), ...chem.anions.values()].filter((i) => i.formula === el.symbol).map(({ formula, charge }) => ({ formula, charge })),
  };
}

/**
 * The element a search means: number, symbol, name (any language listed, accents optional),
 * the start of a name, then a name one letter off. Null when nothing fits.
 */
export function findElement(text, elements, namesOf) {
  const t = text.trim();
  if (!t) return null;
  if (/^\d+$/.test(t)) return elements.find((e) => e.number === Number(t)) ?? null;
  const bySymbol = elements.find((e) => e.symbol.toLowerCase() === t.toLowerCase());
  if (bySymbol) return bySymbol;
  const key = fold(normalizeElementName(t));
  const named = elements.map((el) => ({ el, names: namesOf(el.number).map((n) => fold(normalizeElementName(n))) }));
  const first = (test) => named.find(({ names }) => names.some(test))?.el ?? null;
  return first((n) => n === key)
    ?? (key.length >= 2 ? first((n) => n.startsWith(key)) : null)
    ?? (key.length >= 5 ? first((n) => editDistance(n, key) <= 1) : null);
}

/** The nearest element in a direction on the table, skipping gaps. `step`: [rows, columns] */
export function neighbour(el, step, elements) {
  const at = gridPosition(el);
  const ahead = elements
    .map((e) => ({ e, p: gridPosition(e) }))
    .filter(({ p }) => (step[0] ? p.col === at.col && (p.row - at.row) * step[0] > 0 : p.row === at.row && (p.col - at.col) * step[1] > 0))
    .sort((a, b) => Math.abs(a.p.row - at.row) + Math.abs(a.p.col - at.col) - Math.abs(b.p.row - at.row) - Math.abs(b.p.col - at.col));
  return ahead[0]?.e ?? null;
}
