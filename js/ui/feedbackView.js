// Renders feedback lines from a mode, including ion breakdowns (SPEC §5, §B6a).
import { h } from './dom.js';

export function renderFeedbackLines(lines) {
  return lines.map((line, i) => {
    if (line.kind === 'breakdown') return renderBreakdown(line);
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
