// Where a reaction is in the textbooks (data/textbook.json, SPEC §O9).
import { optionLabel } from './mix.js';

const sameSet = (a, b) => a.length === b.length && a.every((f) => b.includes(f));

/** Does this textbook entry describe this reaction? */
function fits(ref, reaction) {
  const { reactants, inputs = reactants, products } = reaction;
  if (!sameSet(ref.r, inputs) && !sameSet(ref.r, reactants)) return false;
  if (ref.p && !products.includes(ref.p)) return false;
  const label = optionLabel(reaction);
  switch (ref.cond) {
    case 'dilute': return !label || label === 'dilute';
    case 'conc': return label === 'conc' || label === 'concHot';
    case 'heat': return Boolean(reaction.condition);
    case 'cold': return !reaction.condition;
    default: return true;
  }
}

const SERIES = ['KNTT', 'CD', 'old'];

/**
 * The pages that show this reaction: the current books (KNTT) first, then their special topics (CD), then the old programme.
 * @param textbook data/textbook.json
 * @returns {{ book, page, series }[]}
 */
export function textbookRefs(textbook, reaction) {
  if (!textbook || reaction.none) return [];
  const refs = textbook.refs.filter((ref) => fits(ref, reaction)).map(({ book, page }) => ({ book, page, series: textbook.books?.[book] ?? null }));
  return refs.sort((a, b) => SERIES.indexOf(a.series) - SERIES.indexOf(b.series));
}

/**
 * Is this a kind of reaction the series leaves out (metals with HNO₃)?
 * @param chem from buildChem/labChem
 */
export function beyondSeries(textbook, chem, reaction) {
  if (!textbook || reaction.none) return false;
  return textbook.notInSeries.some(({ acid, with: other }) => reaction.reactants.includes(acid)
    && other === 'metal' && reaction.reactants.some((f) => chem.get(f)?.kind === 'element'));
}
