// Explanations: every answer breaks the compound into its ions (SPEC §B6a).
import { display, displayIon, signed } from './formula.js';
import { compoundNames } from './names.js';

function unitText(unit) {
  const n = unit.count > 1 ? unit.count : '';
  return display(unit.polyatomic && unit.count > 1 ? `(${unit.formula})${n}` : unit.formula + n);
}

/**
 * A breakdown block for the UI:
 * { kind: 'breakdown', segments: [{ text, tone }], legend: [{ symbol, label, count, tone }], sum, notes: [text] }
 */
export function breakdown(compound, { i18n, elementName }) {
  const chemNames = i18n.chem;
  const ionName = (ion) => chemNames.ions[ion.id]?.[0] ?? ion.formula;
  const notes = [];

  if (compound.kind === 'molecular') {
    const name = compoundNames(compound, chemNames, elementName).display;
    const [first, ...rest] = name.split(' ');
    return {
      kind: 'breakdown',
      segments: compound.atoms.map(([el, n], i) => ({ text: display(el + (n > 1 ? n : '')), tone: i + 1 })),
      legend: compound.atoms.map(([el, n], i) => ({ symbol: el, label: i === 0 ? first : rest.join(' '), count: n, tone: i + 1 })),
      sum: null,
      notes: [i18n.t('explain.prefixes')],
    };
  }

  if (compound.kind !== 'ionic' && compound.kind !== 'acid') return null;

  const parts = compound.ions.map(({ ion, count }, i) => ({ ion, count, unit: compound.units[i], tone: i + 1 }));
  const sum = parts.map((p) => (p.count > 1 ? `${p.count} × (${signed(p.ion.charge)})` : `(${signed(p.ion.charge)})`)).join(' + ') + ' = 0';

  const [cation, anion] = parts;
  if (compound.kind === 'ionic' && cation.ion.variable) {
    notes.push(i18n.t('explain.variable', {
      element: elementName(cation.ion.formula),
      charge: signed(cation.ion.charge),
      name: ionName(cation.ion),
    }));
  }
  if (compound.kind === 'acid' && anion.ion.acidRule) {
    notes.push(i18n.t(`explain.acid.${anion.ion.acidRule}`, {
      anion: ionName(anion.ion),
      acid: compoundNames(compound, chemNames, elementName).display,
    }));
  }
  if (compound.category === 'base') notes.push(i18n.t('explain.base'));
  for (const p of parts) {
    if (p.unit.polyatomic && p.count > 1) {
      notes.push(i18n.t('explain.brackets', { group: display(p.ion.formula), count: p.count, name: ionName(p.ion) }));
    }
  }

  return {
    kind: 'breakdown',
    segments: parts.map((p) => ({ text: unitText(p.unit), tone: p.tone })),
    legend: parts.map((p) => ({ symbol: displayIon(p.ion.formula, p.ion.charge), label: ionName(p.ion), count: p.count, tone: p.tone })),
    sum,
    notes,
  };
}
