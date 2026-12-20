// Renders feedback lines from a mode, including ion breakdowns (SPEC §5, §B6a).
import { h } from './dom.js';

export function renderFeedbackLines(lines) {
  return lines.map((line, i) => {
    if (line.kind === 'breakdown') return renderBreakdown(line);
    if (line.kind === 'balance') return renderBalance(line);
    if (line.kind === 'series') return renderSeries(line);
    if (line.kind === 'moles') return renderMoles(line);
    if (line.kind === 'headRow') {
      return h('p', { class: 'fb-row' },
        h('span', { class: `fb fb-${line.head.kind} fb-head` }, line.head.text),
        line.extras.map((x) => h('span', { class: `fb fb-${x.kind}` }, x.text)));
    }
    return h('p', { class: `fb fb-${line.kind}${i === 0 ? ' fb-head' : ''}` }, line.text);
  });
}

function renderBreakdown(b) {
  return h('div', { class: 'breakdown' },
    h('p', { class: 'bd-formula' }, b.segments.map((s) => h('span', { class: `seg tone-${s.tone}` }, s.text))),
    h('ul', { class: 'bd-legend' }, b.legend.map((l) =>
      h('li', { class: `tone-${l.tone}` },
        h('strong', { class: 'bd-symbol' }, l.symbol), ' = ', l.label,
        l.count > 1 && h('span', { class: 'muted' }, ` ×${l.count}`)))),
    b.sum && h('p', { class: 'bd-sum' }, b.sum),
    b.notes.map((n) => h('p', { class: 'bd-note' }, n)),
  );
}

/** Balanced equation, atom check table and tips (SPEC §F5). */
function renderBalance(b) {
  return h('div', { class: 'breakdown balance' },
    h('p', { class: 'bd-formula bal-equation' }, b.segments.map((s) => (s.coef ? h('strong', { class: 'bal-coef' }, s.text) : s.text))),
    h('table', { class: 'bal-table' },
      h('thead', {}, h('tr', {}, h('th', {}, b.head.el), h('th', {}, b.head.left), h('th', {}, b.head.right), h('th', {}, ''))),
      h('tbody', {}, b.rows.map((r) => h('tr', {},
        h('th', {}, r.el), h('td', {}, r.left), h('td', {}, r.right), h('td', { class: 'bal-ok' }, '✓'))))),
    b.notes.map((n) => h('p', { class: 'bd-note' }, n)),
  );
}

/** Worked mole calculation (SPEC §N6): coloured molar mass, then each step. */
function renderMoles(b) {
  return h('div', { class: 'breakdown moles' },
    b.parts && h('p', { class: 'bd-formula' }, b.parts.map((p) => h('span', { class: `seg tone-${p.tone}` }, p.text))),
    b.parts && h('p', { class: 'mole-step' }, 'M = ',
      b.single ? null : b.parts.flatMap((p, i) => [i > 0 ? ' + ' : null, h('span', { class: `mole-part tone-${p.tone}` }, p.mass)]),
      b.single ? null : ' = ', h('strong', {}, b.molarMass)),
    b.steps.map((s) => h('p', { class: 'mole-step' }, `${s.formula} = ${s.numbers} = `, h('strong', { class: 'mole-result' }, s.result))),
    b.notes.map((n) => h('p', { class: 'bd-note' }, n)),
  );
}

/** Reactivity series strip with the compared metals highlighted (SPEC §J5). */
function renderSeries(b) {
  return h('div', { class: 'series' },
    h('p', { class: 'series-strip' }, b.items.map((it) => h('span', { class: `series-item${it.hi ? ' is-hi' : ''}` }, it.symbol))),
    b.mnemonic && h('p', { class: 'series-mnemonic' }, b.mnemonic),
    b.notes.map((n) => h('p', { class: 'bd-note' }, n)),
  );
}
