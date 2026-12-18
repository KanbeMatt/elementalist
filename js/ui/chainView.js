// The Chain Reactions map (SPEC §M6): substances in columns, numbered arrows between them, as an SVG.
import { display } from '../core/chem/formula.js';

const NS = 'http://www.w3.org/2000/svg';
const COL_W = 175;
const ROW_H = 78;
const BOX_W = 116;
const BOX_H = 40;
const PAD = 16;

function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  for (const c of children.flat()) if (c) el.append(c);
  return el;
}

/**
 * @param o.map       { nodes, arrows } from generateMap
 * @param o.label     (arrow) → accessible label
 * @param o.nameOf    (formula) → the substance's name, shown on hover
 * @param o.onSelect  (n) → void
 */
export function createChainView({ map, label, nameOf, onSelect }) {
  const cols = Math.max(...map.nodes.map((n) => n.col)) + 1;
  const width = PAD * 2 + (cols - 1) * COL_W + BOX_W;
  const height = PAD * 2 + 3 * ROW_H + BOX_H;
  const pos = new Map(map.nodes.map((n) => [n.formula, {
    x: PAD + n.col * COL_W,
    y: PAD + (height - PAD * 2 - BOX_H) / 2 + (n.row - (n.rows - 1) / 2) * ROW_H,
  }]));

  const markers = ['open', 'selected', 'correct', 'wrong'].map((state) =>
    svg('marker', { id: `chain-head-${state}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
      svg('path', { d: 'M0,0 L10,5 L0,10 z', class: `head head-${state}` })));

  const arrowEls = new Map();
  const arrowGroup = svg('g', { class: 'chain-arrows' });
  for (const a of map.arrows) {
    const p = pos.get(a.from);
    const q = pos.get(a.to);
    const x1 = p.x + BOX_W;
    const y1 = p.y + BOX_H / 2;
    const x2 = q.x - 4;
    const y2 = q.y + BOX_H / 2;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const line = svg('line', { x1, y1, x2, y2, class: 'chain-line', 'marker-end': 'url(#chain-head-open)' });
    const hit = svg('line', { x1, y1, x2, y2, class: 'chain-hit' }); // a wider, invisible line that's easier to click
    const badge = svg('g', { class: 'chain-badge' },
      svg('circle', { cx: mx, cy: my, r: 11 }),
      svg('text', { x: mx, y: my + 4, 'text-anchor': 'middle' }, String(a.n)));
    const group = svg('g', { class: 'chain-arrow state-open', tabindex: 0, role: 'button', 'aria-label': label(a) }, hit, line, badge);
    group.addEventListener('click', () => onSelect(a.n));
    group.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(a.n);
      }
    });
    arrowEls.set(a.n, { group, line });
    arrowGroup.append(group);
  }

  const boxes = map.nodes.map((n) => {
    const { x, y } = pos.get(n.formula);
    return svg('g', { class: 'chain-node' },
      svg('title', {}, nameOf(n.formula)),
      svg('rect', { x, y, width: BOX_W, height: BOX_H, rx: 8 }),
      svg('text', { x: x + BOX_W / 2, y: y + BOX_H / 2 + 6, 'text-anchor': 'middle' }, display(n.formula)));
  });

  const root = svg('svg', { class: 'chain-map', viewBox: `0 0 ${width} ${height}`, width, height, role: 'group' },
    svg('defs', {}, markers), arrowGroup, svg('g', {}, boxes));
  const wrap = document.createElement('div');
  wrap.className = 'chain-map-wrap';
  wrap.append(root);

  return {
    root: wrap,
    /** state: open | selected | correct | wrong (tried and missed, still open) */
    setState(n, state, { tries = 0 } = {}) {
      const el = arrowEls.get(n);
      if (!el) return;
      el.group.setAttribute('class', `chain-arrow state-${state}`);
      el.line.setAttribute('marker-end', `url(#chain-head-${state})`);
      el.group.setAttribute('aria-disabled', String(state === 'correct'));
      el.group.dataset.tries = tries;
    },
    focus(n) {
      arrowEls.get(n)?.group.focus();
    },
  };
}
