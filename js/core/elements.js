// Helpers around the element data (data/elements.json) and table layout (SPEC §3).

/** A/B group labels, index = modern group number (1–18). */
export const GROUP_LABELS = [
  null,
  'IA', 'IIA', 'IIIB', 'IVB', 'VB', 'VIB', 'VIIB', 'VIIIB', 'VIIIB', 'VIIIB',
  'IB', 'IIB', 'IIIA', 'IVA', 'VA', 'VIA', 'VIIA', 'VIIIA',
];

/** Families in legend order. */
export const FAMILIES = [
  'hydrogen', 'alkali', 'alkaline-earth', 'transition', 'boron', 'carbon',
  'nitrogen', 'chalcogen', 'halogen', 'noble-gas', 'lanthanide', 'actinide',
];

export function groupLabel(group) {
  return GROUP_LABELS[group] ?? '';
}

export function indexByNumber(elements) {
  return new Map(elements.map((el) => [el.number, el]));
}

/** True for lanthanides and actinides, which sit in the rows below the main table. */
export function isFBlockRow(el) {
  return el.group === null;
}

// Grid layout: column 1 holds period labels, columns 2–19 hold groups 1–18.
// Row 1 holds group headers, rows 2–8 periods 1–7, row 9 is a spacer,
// rows 10–11 hold the lanthanide and actinide rows.
const F_ROWS = { lanthanide: 10, actinide: 11 };

export function gridPosition(el) {
  if (isFBlockRow(el)) return { row: F_ROWS[el.fRow], col: el.fCol + 3 };
  return { row: el.period + 1, col: el.group + 1 };
}

/** Every cell the table view needs to draw, in no particular order. */
export function tableLayout(elements) {
  const cells = [];
  for (let g = 1; g <= 18; g++) {
    cells.push({ type: 'groupHeader', row: 1, col: g + 1, group: g, label: groupLabel(g) });
  }
  for (let p = 1; p <= 7; p++) {
    cells.push({ type: 'periodLabel', row: p + 1, col: 1, period: p });
  }
  cells.push({ type: 'placeholder', row: 7, col: 4, family: 'lanthanide', text: '57–71' });
  cells.push({ type: 'placeholder', row: 8, col: 4, family: 'actinide', text: '89–103' });
  for (const el of elements) {
    cells.push({ type: 'element', ...gridPosition(el), element: el });
  }
  return cells;
}
