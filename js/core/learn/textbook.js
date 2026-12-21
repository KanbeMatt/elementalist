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

/**
 * The pages that show this reaction, earliest grade first.
 * @param textbook data/textbook.json
 * @returns {{ book, page }[]}
 */
export function textbookRefs(textbook, reaction) {
  if (!textbook || reaction.none) return [];
  return textbook.refs.filter((ref) => fits(ref, reaction)).map(({ book, page }) => ({ book, page }));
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
