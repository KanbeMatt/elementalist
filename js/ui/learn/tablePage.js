// Learn: the full periodic table with a sidebar about each element (SPEC §O3).
import { h, clear } from '../dom.js';
import { FAMILIES, groupLabel, isFBlockRow, tableLayout } from '../../core/elements.js';
import { display, displayIon } from '../../core/chem/formula.js';
import { ELEMENT_TYPES, STATES, elementInfo, elementState, elementType, findElement, neighbour } from '../../core/learn/elementInfo.js';

// Kept between visits, e.g. after changing the language.
const view = { pinned: 'H', colorBy: 'family' };

const COLOR_BY = {
  family: { keys: FAMILIES, of: (el) => el.family, label: 'family' },
  type: { keys: ELEMENT_TYPES, of: (el, school) => elementType(school, el), label: 'learn.type' },
  state: { keys: STATES, of: (el, school) => elementState(school, el), label: 'learn.state' },
};

/** @param env { app, t, sfx, main, practise, nav, go, arg } arg: a symbol from the address (#learn/table/Fe) */
export function renderTablePage(env) {
  const { app, t } = env;
  const { elements, school } = app;
  const bySymbol = new Map(elements.map((e) => [e.symbol, e]));
  if (bySymbol.has(env.arg)) view.pinned = env.arg;
  const name = (el) => app.i18n.elementName(el.number);
  const cells = new Map(); // symbol → button
  const fmt = (n) => app.i18n.formatExact(n);

  // ---------- Sidebar ----------
  const side = h('aside', { class: 'card el-side', 'aria-live': 'polite' });

  const row = (label, ...value) => [h('dt', {}, t(label)), h('dd', {}, ...value)];
  const wideRow = (label, items) => [h('dt', { class: 'is-wide' }, t(label)), h('dd', { class: 'is-wide' }, list(items))];
  const signed = (n) => (n > 0 ? `+${n}` : `−${-n}`);

  const inLab = (formula) => app.chem.get(formula) || app.labData.substances.some((s) => s.formula === formula);
  /** A formula that opens in the lab, when the lab has that substance (SPEC §O3). */
  const labLink = (formula, text = display(formula)) => (inLab(formula)
    ? h('button', { type: 'button', class: 'to-lab', title: t('learn.openLab', { formula: display(formula) }), onclick: () => env.go(`lab/${formula}`) }, text)
    : text);

  function compoundItem(c) {
    const notes = [
      c.type && t(`learn.oxide.${c.type}`),
      c.solubility && t(`learn.sol.${c.solubility}`).toLocaleLowerCase(app.i18n.locale),
      c.color && t(`color.${c.color}`),
    ].filter(Boolean).join(', ');
    return h('li', {},
      h('strong', {}, labLink(c.formula)),
      c.color && h('span', { class: 'swatch-solid is-small', style: { background: app.appearance.colors[c.color] } }),
      h('span', { class: 'el-cname' }, c.name, notes && h('span', { class: 'el-note' }, ` · ${notes}`)));
  }
  const list = (items) => h('ul', { class: 'el-list' }, items.map(compoundItem));

  function show(el) {
    const info = elementInfo(el, { chem: app.chem, school, appearance: app.appearance, chemNames: app.i18n.chem });
    const others = app.i18n.elementNames(el.number).slice(1).join(', ');
    const mass = el.mass === null ? t('learn.el.noMass')
      : el.massSchool !== null && el.massSchool !== el.mass ? t('learn.el.massExact', { mass: fmt(el.massSchool), exact: fmt(el.mass) }) : fmt(el.mass);
    const place = isFBlockRow(el)
      ? t('learn.el.placeF', { family: t(`family.${el.family}`), period: el.period })
      : t('learn.el.place', { groupLabel: groupLabel(el.group), group: el.group, period: el.period });

    clear(side).append(
      h('div', { class: 'el-head' },
        h('div', { class: `el-tile fam-${el.family}` }, h('span', { class: 'el-num' }, el.number), h('span', { class: 'el-sym' }, el.symbol)),
        h('div', {}, h('h3', {}, name(el)), others && h('p', { class: 'muted' }, others))),
      h('dl', { class: 'el-facts' },
        row('learn.el.position', place),
        !isFBlockRow(el) && row('learn.el.family', t(`family.${el.family}`)),
        row('learn.el.mass', mass),
        row('learn.el.type', info.state === 'unknown' ? t(`learn.type.${info.type}`)
          : t('learn.el.typeState', { type: t(`learn.type.${info.type}`), state: t(`learn.state.${info.state}`).toLocaleLowerCase(app.i18n.locale) })),
        info.forms.length > 0 && row('learn.el.substance', info.forms.map((f, i) => [i > 0 && ', ', labLink(f.formula), f.form && ` (${t(`form.${f.form}`)})`]).flat()),
        info.valences.length > 0 && row('learn.el.valences', info.valences.join(', ')),
        app.i18n.has(`learn.el.valenceNote.${el.symbol}`) && h('dd', { class: 'is-wide el-note' }, t(`learn.el.valenceNote.${el.symbol}`)),
        info.ox.length > 0 && row('learn.el.ox', info.ox.map(signed).join(', ')),
        info.ions.length > 0 && row('learn.el.ions', info.ions.map((i) => displayIon(i.formula, i.charge)).join(', ')),
        info.oxides.length > 0 && wideRow('learn.el.oxides', info.oxides),
        info.hydroxides.length > 0 && wideRow('learn.el.hydroxides', info.hydroxides),
        info.acids.length > 0 && wideRow('learn.el.acids', info.acids),
        info.sources.length > 0 && [h('dt', { class: 'is-wide' }, t('learn.el.sources')), h('dd', { class: 'is-wide el-sources' }, info.sources.map((s) =>
          h('span', { class: 'el-source' }, t(`mineral.${s.id}`), s.formula && h('strong', {}, ' ', labLink(s.formula)))))]),
    );
    if (!info.known) side.append(h('p', { class: 'muted el-none' }, t(info.type === 'nobleGas' ? 'learn.el.noble' : 'learn.el.notCovered')));
  }

  // ---------- Table ----------
  const pinned = () => bySymbol.get(view.pinned);

  function pin(el, { focus = false } = {}) {
    view.pinned = el.symbol;
    for (const [symbol, b] of cells) {
      b.classList.toggle('is-pinned', symbol === el.symbol);
      b.setAttribute('aria-pressed', String(symbol === el.symbol));
      b.tabIndex = symbol === el.symbol ? 0 : -1; // one Tab stop; arrow keys move inside the table
    }
    history.replaceState(null, '', `#learn/table/${el.symbol}`);
    show(el);
    if (focus) cells.get(el.symbol).focus();
  }

  const colorClass = (el) => {
    const key = COLOR_BY[view.colorBy].of(el, school);
    return view.colorBy === 'family' ? `fam-${key}` : `fam-by-${key}`;
  };

  const grid = h('div', { class: 'ptable', role: 'group', 'aria-label': t('table.label'), onmouseleave: () => show(pinned()) });
  for (const cell of tableLayout(elements)) {
    const style = { gridRow: String(cell.row), gridColumn: String(cell.col) };
    if (cell.type === 'groupHeader') {
      grid.append(h('div', { class: 'group-head', style }, h('span', { class: 'group-ab' }, cell.label), h('span', { class: 'group-num' }, cell.group)));
    } else if (cell.type === 'periodLabel') {
      grid.append(h('div', { class: 'period-label', style }, cell.period));
    } else if (cell.type === 'placeholder') {
      grid.append(h('div', { class: `cell placeholder${view.colorBy === 'family' ? ` fam-${cell.family}` : ''}`, style, 'aria-hidden': 'true' }, cell.text));
    } else {
      const el = cell.element;
      const button = h('button', {
        type: 'button',
        class: `cell is-revealed ${colorClass(el)}`,
        style,
        'aria-label': `${el.number} ${el.symbol}, ${name(el)}`,
        onmouseenter: () => show(el),
        onclick: () => { env.sfx('click'); pin(el); },
        onkeydown: (e) => {
          const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
          const next = step && neighbour(el, step, elements);
          if (!next) return;
          e.preventDefault();
          pin(next, { focus: true });
        },
      }, h('span', { class: 'num' }, el.number), h('span', { class: 'sym' }, el.symbol), h('span', { class: `cell-name${name(el).length > 10 ? ' is-long' : ''}` }, name(el)));
      cells.set(el.symbol, button);
      grid.append(button);
    }
  }

  // ---------- Search and colours ----------
  const searchNote = h('span', { class: 'el-search-note muted', role: 'status' });
  const search = h('input', {
    type: 'search', class: 'el-search', placeholder: t('learn.el.search'), 'aria-label': t('learn.el.search'), autocomplete: 'off', spellcheck: 'false',
    oninput: () => {
      const found = findElement(search.value, elements, (n) => app.i18n.elementNames(n));
      searchNote.textContent = search.value.trim() && !found ? t('learn.el.notFound') : '';
      if (found) pin(found);
    },
  });

  const { keys, label } = COLOR_BY[view.colorBy];
  const legend = h('ul', { class: 'legend' }, keys.map((k) =>
    h('li', {}, h('span', { class: `swatch ${view.colorBy === 'family' ? `fam-${k}` : `fam-by-${k}`}` }), t(`${label}.${k}`))));
  const colorSwitch = h('div', { class: 'seg-switch', role: 'group', 'aria-label': t('learn.color') },
    Object.keys(COLOR_BY).map((id) => h('button', {
      type: 'button',
      'aria-pressed': String(view.colorBy === id),
      onclick: () => { view.colorBy = id; renderTablePage({ ...env, arg: null }); },
    }, t(`learn.color.${id}`))));

  clear(env.main()).append(h('section', { class: 'learn learn-table' },
    env.nav(),
    h('div', { class: 'el-layout' },
      h('div', {},
        h('div', { class: 'learn-head' },
          h('div', { class: 'learn-tools' }, search, searchNote),
          h('div', { class: 'learn-tools' }, colorSwitch,
            h('button', { type: 'button', class: 'primary', onclick: () => env.practise('locate') }, t('learn.practise')))),
        h('div', { class: 'table-wrap' }, h('div', { class: 'table-scroll' }, grid), legend)),
      side)));
  pin(pinned());
}
