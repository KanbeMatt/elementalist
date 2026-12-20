// Puzzle pieces for the lab (SPEC §O4): a cation has a hole per positive charge, an anion a tab per negative one.
import { displayIon } from '../../core/chem/formula.js';

const NS = 'http://www.w3.org/2000/svg';
const WIDTH = 84;
const RADIUS = 6.5; // of a tab
const NECK = 4; // half the width of its neck
const TAB = RADIUS + Math.sqrt(RADIUS ** 2 - NECK ** 2); // how far a tab sticks out
const PAD = 2;

/** Height of one charge: smaller in tall blocks, so they fit the bench. */
const unitHeight = (units) => (units === 1 ? 40 : units <= 6 ? 30 : 23);

function s(tag, attrs, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

/** One piece with its joining edge at x = 0. Tabs and holes have the same shape, so they line up. */
function outline(charge, u) {
  const n = Math.abs(charge);
  const height = n * u;
  const r = 7;
  const centres = Array.from({ length: n }, (_, i) => (i + 0.5) * u);
  if (charge > 0) { // body on the left, holes cut into the right edge
    const holes = centres.map((y) => `V${y - NECK}A${RADIUS} ${RADIUS} 0 1 0 0 ${y + NECK}`).join('');
    return `M${r - WIDTH} 0H0${holes}V${height}H${r - WIDTH}a${r} ${r} 0 0 1 ${-r} ${-r}V${r}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
  }
  const tabs = centres.reverse().map((y) => `V${y + NECK}A${RADIUS} ${RADIUS} 0 1 1 0 ${y - NECK}`).join('');
  return `M0 0H${WIDTH - r}a${r} ${r} 0 0 1 ${r} ${r}V${height - r}a${r} ${r} 0 0 1 ${-r} ${r}H0${tabs}Z`;
}

function piece(ion, u) {
  const height = Math.abs(ion.charge) * u;
  const cation = ion.charge > 0;
  return s('g', { class: `piece ${cation ? 'is-cation' : 'is-anion'}` },
    s('path', { d: outline(ion.charge, u) }),
    s('text', { class: displayIon(ion.formula, ion.charge).length > 5 ? 'is-long' : '', x: cation ? -(WIDTH + TAB) / 2 : WIDTH / 2, y: height / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central' },
      displayIon(ion.formula, ion.charge)));
}

function frame(left, right, height) {
  const width = left + right + 2 * PAD;
  return s('svg', {
    class: 'lab-svg', 'aria-hidden': 'true', width, height: height + 2 * PAD,
    viewBox: `${-left - PAD} ${-PAD} ${width} ${height + 2 * PAD}`,
  });
}

/** A single ion. */
export function ionSvg(ion) {
  const u = unitHeight(Math.abs(ion.charge));
  const svg = ion.charge > 0 ? frame(WIDTH, 0, ion.charge * u) : frame(TAB, WIDTH, -ion.charge * u);
  svg.append(piece(ion, u));
  return svg;
}

/**
 * A finished block: cations stacked on the left, anions on the right, every tab in a hole.
 * @returns {{ svg, pieces: Array<{ el, first: boolean, cation: boolean }> }} first: one of the two ions the player joined
 */
export function blockSvg({ cation, anion, counts, units }) {
  const u = unitHeight(units);
  const svg = frame(WIDTH, WIDTH, units * u);
  const pieces = [];
  for (const [ion, count] of [[cation, counts[0]], [anion, counts[1]]]) {
    for (let i = 0; i < count; i++) {
      const slot = s('g', { transform: `translate(0 ${i * Math.abs(ion.charge) * u})` });
      const el = piece(ion, u);
      slot.append(el);
      svg.append(slot);
      pieces.push({ el, first: i === 0, cation: ion.charge > 0 });
    }
  }
  return { svg, pieces };
}
