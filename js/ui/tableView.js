// Blank periodic table with group labels and family colors (SPEC §3).
// Reusable by any mode that clicks or highlights cells.
import { h } from './dom.js';
import { tableLayout, FAMILIES, isFBlockRow, groupLabel } from '../core/elements.js';

const STATE_CLASSES = ['state-correct', 'state-wrong', 'state-answer', 'state-found', 'is-revealed', 'is-target'];
const STATE_ICONS = { correct: '✓', answer: '✓', wrong: '✗' };

/**
 * @param {Set<number>} [found] elements answered correctly this round; they stay visible (SPEC §2.2).
 *   Pass the same Set to keep them across table instances (main round → makeover).
 */
export function createTableView({ elements, i18n, onPick, found = new Set() }) {
  const cells = new Map(); // number → { button, el, sym, num, mark }
  let enabled = false;

  const grid = h('div', { class: 'ptable', role: 'group', 'aria-label': i18n.t('table.label') });

  for (const cell of tableLayout(elements)) {
    const pos = { gridRow: String(cell.row), gridColumn: String(cell.col) };
    if (cell.type === 'groupHeader') {
      grid.append(h('div', { class: 'group-head', style: pos },
        h('span', { class: 'group-ab' }, cell.label),
        h('span', { class: 'group-num' }, cell.group)));
    } else if (cell.type === 'periodLabel') {
      grid.append(h('div', { class: 'period-label', style: pos }, cell.period));
    } else if (cell.type === 'placeholder') {
      grid.append(h('div', { class: `cell placeholder fam-${cell.family}`, style: pos, 'aria-hidden': 'true' }, cell.text));
    } else {
      const el = cell.element;
      const label = isFBlockRow(el)
        ? i18n.t('table.cellF', { family: i18n.t(`family.${el.family}`), col: el.fCol })
        : i18n.t('table.cell', { groupLabel: groupLabel(el.group), period: el.period });
      const num = h('span', { class: 'num' });
      const sym = h('span', { class: 'sym' });
      const mark = h('span', { class: 'mark', 'aria-hidden': 'true' });
      const button = h('button', {
        class: `cell fam-${el.family}`,
        style: pos,
        type: 'button',
        'aria-label': label,
        onclick: () => enabled && onPick(el.number),
      }, num, sym, mark);
      button.dataset.number = el.number;
      cells.set(el.number, { button, el, sym, num, mark });
      grid.append(button);
    }
  }

  const legend = h('ul', { class: 'legend', 'aria-label': i18n.t('legend.title') },
    FAMILIES.map((f) => h('li', {}, h('span', { class: `swatch fam-${f}` }), i18n.t(`family.${f}`))));

  const root = h('div', { class: 'table-wrap' }, h('div', { class: 'table-scroll' }, grid), legend);

  function show(entry) {
    entry.sym.textContent = entry.el.symbol;
    entry.num.textContent = entry.el.number;
  }

  function hide(entry) {
    entry.sym.textContent = '';
    entry.num.textContent = '';
    entry.mark.textContent = '';
    entry.button.classList.remove(...STATE_CLASSES);
  }

  return {
    root,

    setEnabled(value) {
      enabled = value;
      grid.classList.toggle('is-disabled', !value);
    },

    /** state: 'correct' | 'wrong' | 'answer' (the right cell after a wrong answer) */
    mark(number, state) {
      const entry = cells.get(number);
      if (!entry) return;
      entry.button.classList.remove('is-target');
      entry.button.classList.add(`state-${state}`);
      entry.mark.textContent = STATE_ICONS[state];
      show(entry);
    },

    /** Shows every symbol, e.g. after an answer, so the player can study the whole table. */
    revealAll() {
      for (const entry of cells.values()) {
        entry.button.classList.add('is-revealed');
        show(entry);
      }
    },

    /** Identify: the cell the player has to name, with a pulsing outline and "?" (SPEC §H3). */
    highlightTarget(number) {
      const entry = cells.get(number);
      if (!entry) return;
      entry.button.classList.add('is-target');
      entry.sym.textContent = '?';
      entry.num.textContent = '';
    },

    /** Scan power-up: light up one row (a period of the main table, or an f-block row) and dim the rest. */
    highlightRow({ period, fRow }) {
      grid.classList.add('is-scanned');
      for (const { button, el } of cells.values()) {
        const hit = fRow ? el.fRow === fRow : el.group !== null && el.period === period;
        button.classList.toggle('scan-hit', hit);
      }
    },

    /** Keeps this element visible until resetFound(). */
    addFound(number) {
      found.add(number);
    },

    resetFound() {
      found.clear();
    },

    /** Back to a blank table, except elements already found this round. */
    clear() {
      grid.classList.remove('is-scanned');
      for (const [number, entry] of cells) {
        entry.button.classList.remove('scan-hit');
        hide(entry);
        if (found.has(number)) {
          entry.button.classList.add('state-found');
          show(entry);
        }
      }
    },
  };
}
