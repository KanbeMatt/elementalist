// Blank periodic table with group labels and family colors (SPEC §3).
// Reusable by any mode that clicks or highlights cells.
import { h } from './dom.js';
import { tableLayout, FAMILIES, isFBlockRow, groupLabel } from '../core/elements.js';

const STATE_ICONS = { correct: '✓', answer: '✓', wrong: '✗' };

export function createTableView({ elements, i18n, onPick }) {
  const buttons = new Map();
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
      const button = h('button', {
        class: `cell fam-${el.family}`,
        style: pos,
        type: 'button',
        'aria-label': label,
        onclick: () => enabled && onPick(el.number),
      }, h('span', { class: 'sym' }), h('span', { class: 'mark', 'aria-hidden': 'true' }));
      button.dataset.number = el.number;
      buttons.set(el.number, { button, el });
      grid.append(button);
    }
  }

  const legend = h('ul', { class: 'legend', 'aria-label': i18n.t('legend.title') },
    FAMILIES.map((f) => h('li', {}, h('span', { class: `swatch fam-${f}` }), i18n.t(`family.${f}`))));

  const root = h('div', { class: 'table-wrap' }, h('div', { class: 'table-scroll' }, grid), legend);

  return {
    root,

    setEnabled(value) {
      enabled = value;
      grid.classList.toggle('is-disabled', !value);
    },

    /** state: 'correct' | 'wrong' | 'answer' (the right cell after a wrong answer) */
    mark(number, state) {
      const entry = buttons.get(number);
      if (!entry) return;
      entry.button.classList.add(`state-${state}`);
      entry.button.querySelector('.sym').textContent = entry.el.symbol;
      entry.button.querySelector('.mark').textContent = STATE_ICONS[state];
    },

    clear() {
      for (const { button } of buttons.values()) {
        button.classList.remove('state-correct', 'state-wrong', 'state-answer');
        button.querySelector('.sym').textContent = '';
        button.querySelector('.mark').textContent = '';
      }
    },
  };
}
