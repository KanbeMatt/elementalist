// Learn: the solubility chart with its rules (SPEC §O6).
import { h, clear } from '../dom.js';
import { display, displayIon } from '../../core/chem/formula.js';
import { compoundNames } from '../../core/chem/names.js';
import { buildChart, chartIons, RULES, solidColor } from '../../core/learn/solubilityChart.js';

// Kept between visits, e.g. after changing the language.
const view = { showAll: false, hidden: false, revealed: new Set(), rule: null };

/** @param env { app, t, sfx, main, ctx, practise } */
export function renderSolubilityPage(env) {
  const { app, t } = env;
  const chart = buildChart(app.chem);
  const { elementName } = env.ctx();
  const { cations, anions } = chartIons(view.showAll);
  const rules = RULES.filter((r) => view.showAll || !r.extra);
  const ionOf = (id) => app.chem.cations.get(id) ?? app.chem.anions.get(id) ?? { formula: 'H', charge: 1 };
  const ionText = (id) => displayIon(ionOf(id).formula, ionOf(id).charge);
  const ionName = (id) => app.i18n.chem.ions[id]?.[0] ?? '';
  const nameOf = (s) => compoundNames(s, app.i18n.chem, elementName).display;
  const keyOf = (cation, anion) => `${cation}|${anion}`;
  const covered = (key) => view.hidden && !view.revealed.has(key);
  const rerender = () => renderSolubilityPage(env);
  const cells = new Map(); // key → { button, cation, anion }
  const heads = new Map(); // ion id → th

  // ---------- Rules ----------
  const listIons = (ids) => ids.map(ionText).join(', ');

  function ruleText(r) {
    if (r.id === 'groupOne') return t('learn.rule.groupOne', { ions: listIons(r.cations) });
    if (r.id === 'acid') return t('learn.rule.acid');
    const shown = (list) => list.filter((x) => cations.includes(x));
    const extras = Object.entries(r.exceptFor ?? {}).flatMap(([a, list]) => shown(list).map((x) => `${ionText(x)} (${ionText(a)})`));
    const except = [...shown(r.except).map(ionText), ...extras].join(', ');
    const key = r.base === 'soluble'
      ? (except ? 'learn.rule.solubleExcept' : 'learn.rule.soluble')
      : (except ? 'learn.rule.insolubleExcept' : 'learn.rule.insoluble');
    return t(key, { anions: listIons(r.anions.filter((a) => anions.includes(a))), cations: except });
  }

  /** "Slightly soluble: Ca(OH)₂", for the rules that have such a compound. */
  function slightText(r) {
    const list = [...chart.values()].filter((cell) => cell.status === 'slight' && cell.rule === r).map((cell) => display(cell.formula));
    return list.length ? t('learn.rule.slight', { formulas: list.join(', ') }) : null;
  }

  const ruleButtons = new Map(rules.map((r, i) => {
    const slight = slightText(r);
    return [r.id, h('button', {
      type: 'button',
      class: 'sol-rule',
      onclick: () => {
        view.rule = view.rule === r.id ? null : r.id;
        env.sfx('click');
        paintRule();
      },
    },
    h('span', { class: 'sol-rule-n' }, i + 1),
    h('span', {}, ruleText(r), slight && h('span', { class: 'sol-rule-slight' }, slight)))];
  }));

  function paintRule() {
    for (const [id, b] of ruleButtons) b.setAttribute('aria-pressed', String(view.rule === id));
    table.classList.toggle('has-rule', Boolean(view.rule));
    for (const [key, { button }] of cells) button.classList.toggle('in-rule', chart.get(key).rule?.id === view.rule);
  }

  // ---------- Details ----------
  const details = h('div', { class: 'card sol-details', 'aria-live': 'polite' });

  function showDetails(key) {
    if (!key) {
      clear(details).append(h('p', { class: 'muted' }, t(view.hidden ? 'learn.sol.hintHidden' : 'learn.sol.hint')));
      return;
    }
    const { cation, anion } = cells.get(key);
    const cell = chart.get(key);
    const pair = h('p', { class: 'sol-ions' },
      h('span', { class: 'seg tone-1' }, ionText(cation)), ` ${ionName(cation)} + `,
      h('span', { class: 'seg tone-2' }, ionText(anion)), ` ${ionName(anion)}`);
    if (covered(key)) {
      clear(details).append(pair, h('p', { class: 'muted' }, t('learn.sol.guess')));
      return;
    }
    const color = ['insoluble', 'slight'].includes(cell.status) ? solidColor(app.appearance, cell.formula) : null;
    const lines = [
      cell.status !== 'none' && h('h3', {}, display(cell.formula), h('span', { class: 'sol-name' }, nameOf(cell.species))),
      pair,
      h('p', { class: `sol-status st-${cell.status}` }, t(`learn.sol.${cell.status}`)),
      color && h('p', { class: 'sol-color' },
        h('span', { class: 'swatch-solid', style: { background: app.appearance.colors[color] } }),
        t('learn.sol.color', { color: t(`color.${color}`) })),
      cell.rule && h('p', { class: 'muted' }, t('learn.sol.because', { n: rules.indexOf(cell.rule) + 1, rule: ruleText(cell.rule) })),
    ];
    clear(details).append(...lines.filter(Boolean));
  }

  // ---------- Chart ----------
  function light(cation, anion) {
    for (const [id, th] of heads) th.classList.toggle('is-lit', id === cation || id === anion);
    for (const c of cells.values()) c.button.parentElement.classList.toggle('is-lit', c.cation === cation || c.anion === anion);
  }

  function fill(key) {
    const { button, cation, anion } = cells.get(key);
    const { status } = chart.get(key);
    button.className = `sol-cell ${covered(key) ? 'is-covered' : `st-${status}`}`;
    button.textContent = covered(key) ? '?' : t(`learn.mark.${status}`);
    button.setAttribute('aria-label', `${ionText(cation)} + ${ionText(anion)}: ${covered(key) ? '?' : t(`learn.sol.${status}`)}`);
  }

  function head(id, scope) {
    const th = h('th', { scope, title: ionName(id) }, ionText(id));
    heads.set(id, th);
    return th;
  }

  function makeCell(cation, anion, row, col) {
    const key = keyOf(cation, anion);
    const look = () => {
      light(cation, anion);
      showDetails(key);
    };
    const button = h('button', {
      type: 'button',
      tabindex: row === 0 && col === 0 ? '0' : '-1', // one Tab stop; arrow keys move inside the chart
      onmouseenter: look,
      onfocus: look,
      onclick: () => {
        if (covered(key)) {
          view.revealed.add(key);
          env.sfx('click');
          fill(key);
          paintRule();
        }
        look();
      },
      onkeydown: (e) => {
        const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
        const next = step && cells.get(keyOf(cations[row + step[0]], anions[col + step[1]]));
        if (!next) return;
        e.preventDefault();
        button.tabIndex = -1;
        next.button.tabIndex = 0;
        next.button.focus();
      },
    });
    cells.set(key, { button, cation, anion });
    fill(key);
    return h('td', {}, button);
  }

  const table = h('table', { class: 'sol-table', onmouseleave: () => light(null, null) },
    h('caption', { class: 'sr-only' }, t('learn.solubility.name')),
    h('thead', {}, h('tr', {}, h('td', {}), anions.map((a) => head(a, 'col')))),
    h('tbody', {}, cations.map((x, i) => h('tr', {}, head(x, 'row'), anions.map((a, j) => makeCell(x, a, i, j))))));

  // ---------- Page ----------
  const toggle = (label, checked, onchange) => h('label', { class: 'sol-toggle' }, h('input', { type: 'checkbox', checked, onchange }), label);
  const setShowAll = (e) => {
    view.showAll = e.target.checked;
    if (!view.showAll && RULES.find((r) => r.id === view.rule)?.extra) view.rule = null;
    rerender();
  };
  const setHidden = (e) => {
    view.hidden = e.target.checked;
    view.revealed.clear();
    rerender();
  };

  clear(env.main()).append(h('section', { class: 'learn' },
    h('div', { class: 'learn-head' },
      h('div', {}, h('h2', {}, t('learn.solubility.name')), h('p', { class: 'muted' }, t('learn.solubility.desc'))),
      h('div', { class: 'learn-tools' },
        toggle(t('learn.sol.showAll'), view.showAll, setShowAll),
        toggle(t('learn.sol.hide'), view.hidden, setHidden),
        h('button', { type: 'button', class: 'primary', onclick: () => env.practise('cl.solubility') }, t('learn.practise')))),
    h('div', { class: 'sol-layout' },
      h('div', { class: 'sol-main' },
        h('div', { class: 'card sol-scroll' }, table),
        h('ul', { class: 'sol-legend' }, ['soluble', 'insoluble', 'slight', 'none'].map((s) =>
          h('li', {}, h('span', { class: `sol-cell st-${s}`, 'aria-hidden': 'true' }, t(`learn.mark.${s}`)), t(`learn.sol.${s}`))))),
      h('aside', { class: 'sol-side' }, details,
        h('div', { class: 'card' },
          h('h3', {}, t('learn.rules')),
          h('p', { class: 'muted sol-tip' }, t('learn.rules.tip')),
          h('div', { class: 'sol-rules' }, ...ruleButtons.values())))),
  ));
  paintRule();
  showDetails(null);
}
