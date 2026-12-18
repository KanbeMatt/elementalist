// Chain Reactions (SPEC Part M): the arrow graph, Normal maps, Endless steps, and checking typed equations. Pure.
import { levelIndex, REACTION_TYPES } from './chem/chem.js';
import { atomCounts, checkFormula, normalizeInput, display } from './chem/formula.js';

/** Helper substances: never a box on the map, only the "other" reactant or a side product (§M3). */
export const HELPERS = new Set(['H2O', 'H2', 'O2', 'Cl2', 'NO', 'NO2']);

/** Elements of a formula, in order, without H and O: "Fe2(SO4)3" → ["Fe", "S"]. */
export function elementsOf(formula) {
  return [...new Set((formula.match(/[A-Z][a-z]?/g) ?? []).filter((e) => e !== 'H' && e !== 'O'))];
}

/** The element a chain follows (§M3): the metal (or NH₄'s N) of an ionic compound, else the first element that isn't H or O. */
export function keyElement(formula, chem) {
  const s = chem.get(formula);
  if (s?.kind === 'ionic') return elementsOf(s.ions[0].ion.formula)[0];
  if (s?.kind === 'acid') return elementsOf(s.ions[1].ion.formula)[0];
  return elementsOf(formula)[0];
}

/** May A → B be an arrow at this difficulty? (§M10.4) */
function allowed(a, b, difficulty, chem) {
  if (difficulty === 'hard') return true;
  if (difficulty === 'medium') {
    const ea = elementsOf(a);
    return elementsOf(b).some((e) => ea.includes(e));
  }
  return elementsOf(b).includes(keyElement(a, chem));
}

/** Every reaction available at a difficulty, salt + salt included. */
function reactionsAt(chem, difficulty) {
  const out = REACTION_TYPES.flatMap((t) => chem.reactionsFor(t, difficulty));
  for (const p of chem.reactPairs) {
    if (p.pairType === 'saltSalt' && p.reacts && levelIndex(p.level) <= levelIndex(difficulty)) {
      out.push({ id: p.id, type: 'saltSalt', reactants: p.reactants, products: p.products, coefficients: p.coefficients, reason: p.reason, level: p.level });
    }
  }
  return out;
}

/**
 * All arrows at a difficulty: Map "A>B" → { from, to, reactions: [...] }. Any of an arrow's reactions is a right answer.
 */
export function buildArrows(chem, difficulty) {
  const arrows = new Map();
  for (const r of reactionsAt(chem, difficulty)) {
    for (const a of r.reactants) {
      if (HELPERS.has(a)) continue;
      for (const b of r.products) {
        if (HELPERS.has(b) || a === b || !allowed(a, b, difficulty, chem)) continue;
        const key = `${a}>${b}`;
        if (!arrows.has(key)) arrows.set(key, { key, from: a, to: b, reactions: [] });
        arrows.get(key).reactions.push(r);
      }
    }
  }
  return arrows;
}

function outgoing(arrows) {
  const out = new Map();
  for (const a of arrows.values()) {
    if (!out.has(a.from)) out.set(a.from, []);
    out.get(a.from).push(a);
  }
  return out;
}

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

/**
 * A Normal map (§M6): `count` arrows, all connected, grown as a tree from one start with an occasional
 * extra forward arrow, at most 5 columns wide. Returns { nodes: [{ formula, col, row }], arrows: [{ n, from, to, key }] }.
 */
export function generateMap(arrows, { count = 10, rng = Math.random, maxDepth = 4, maxRows = 4, tries = 300 } = {}) {
  const out = outgoing(arrows);
  const starts = [...out.keys()].filter((f) => out.get(f).length >= 2);
  for (let attempt = 0; attempt < tries; attempt++) {
    const start = pick(starts, rng);
    const depth = new Map([[start, 0]]);
    const parent = new Map();
    const chosen = [];
    while (chosen.length < count) {
      const used = new Set(chosen.map((a) => a.key));
      const grow = [...depth.keys()]
        .filter((f) => depth.get(f) < maxDepth)
        .flatMap((f) => out.get(f) ?? [])
        .filter((a) => !depth.has(a.to))
        .filter((a) => [...depth.values()].filter((d) => d === depth.get(a.from) + 1).length < maxRows); // fits the screen
      // Now and then an arrow between two boxes already on the map, pointing forward.
      const cross = [...depth.keys()].flatMap((f) => out.get(f) ?? [])
        // Only to the next column, so the arrow never runs underneath another box.
        .filter((a) => depth.has(a.to) && depth.get(a.to) === depth.get(a.from) + 1 && !used.has(a.key) && parent.get(a.to) !== a.from);
      const pool = cross.length && rng() < 0.15 ? cross : grow;
      if (!pool.length) break;
      // Prefer growing from shallow boxes, so the map branches instead of making one long line.
      const weighted = pool.flatMap((a) => Array(maxDepth + 1 - depth.get(a.from)).fill(a));
      const a = pick(weighted, rng);
      if (!depth.has(a.to)) {
        depth.set(a.to, depth.get(a.from) + 1);
        parent.set(a.to, a.from);
      }
      chosen.push(a);
    }
    if (chosen.length === count) return layout(depth, parent, chosen);
  }
  return null;
}

/** Columns by depth; rows ordered under their parent so arrows cross less. */
function layout(depth, parent, chosen) {
  const cols = [];
  for (const [f, d] of depth) (cols[d] ??= []).push(f);
  const row = new Map();
  cols.forEach((list, d) => {
    if (d > 0) list.sort((x, y) => row.get(parent.get(x)) - row.get(parent.get(y)));
    list.forEach((f, i) => row.set(f, i));
  });
  const nodes = [...depth.keys()].map((f) => ({ formula: f, col: depth.get(f), row: row.get(f), rows: cols[depth.get(f)].length }));
  // Number the arrows column by column, top to bottom, like a textbook.
  const order = [...chosen].sort((x, y) => depth.get(x.from) - depth.get(y.from) || row.get(x.from) - row.get(y.from) || row.get(x.to) - row.get(y.to));
  return { nodes, arrows: order.map((a, i) => ({ n: i + 1, key: a.key, from: a.from, to: a.to, reactions: a.reactions })) };
}

/**
 * Endless (§M7): the next arrow from `current`, preferring arrows not used yet.
 * Returns { arrow, newChain } — newChain when `current` had nothing left and the chain restarts elsewhere.
 */
export function nextEndless(arrows, current, used, rng = Math.random, previous = null) {
  const out = outgoing(arrows);
  const fresh = (f) => (out.get(f) ?? []).filter((a) => !used.has(a.key));
  // Prefer arrows that lead somewhere with more to do, and don't go straight back.
  const best = (list) => {
    const good = list.filter((a) => a.to !== previous && fresh(a.to).some((b) => b.key !== a.key));
    return pick(good.length ? good : list, rng);
  };
  if (current && fresh(current).length) return { arrow: best(fresh(current)), newChain: false };
  const starts = [...out.keys()].filter((f) => fresh(f).length);
  if (!starts.length) return null;
  const start = pick(starts, rng);
  return { arrow: best(fresh(start)), newChain: Boolean(current) };
}

// ---------- Checking a typed equation (§M5) ----------

const ARROW = /\s*(?:-+>|→|⟶|=+>?|⇒)\s*/;

/** "Fe + 2HCl -> FeCl2 + H2" → { left: [{ coef, text }], right: [...] } or null when there's no arrow. */
export function parseEquation(text) {
  const sides = text.split(ARROW);
  if (sides.length !== 2 || !sides[0].trim() || !sides[1].trim()) return null;
  const terms = (side) => side.split('+').map((t) => normalizeInput(t)).filter(Boolean).map((t) => {
    const m = t.match(/^(\d*)(.*)$/);
    return { coef: m[1] ? Number(m[1]) : null, text: m[2] };
  });
  return { left: terms(sides[0]), right: terms(sides[1]) };
}

function balanced(left, right) {
  const total = (side) => {
    const sum = {};
    for (const { formula, coef } of side) {
      for (const [el, n] of Object.entries(atomCounts(formula) ?? {})) sum[el] = (sum[el] ?? 0) + n * (coef ?? 1);
    }
    return sum;
  };
  const a = total(left);
  const b = total(right);
  return Object.keys({ ...a, ...b }).every((el) => a[el] === b[el]);
}

/**
 * @param arrow  { from, to, reactions }
 * @returns {{ correct, warnings, hints, reaction }} — reaction: the one matched, or the closest one (for the explanation)
 */
export function checkEquation(text, arrow, chem, { requireBalanced = false } = {}) {
  const eq = parseEquation(text);
  const closest = arrow.reactions[0];
  if (!eq) return { correct: false, warnings: [], hints: [{ key: 'chain.check.noArrow' }], reaction: closest };

  // Read each typed term as one of the substances these reactions use.
  const candidates = [...new Set(arrow.reactions.flatMap((r) => [...r.reactants, ...r.products]))];
  const warnings = [];
  const read = (side) => side.map((term) => {
    for (const f of candidates) {
      const c = checkFormula(term.text, chem.get(f));
      if (c.correct) {
        warnings.push(...c.warnings);
        return { ...term, formula: f };
      }
    }
    return { ...term, formula: null };
  });
  const left = read(eq.left);
  const right = read(eq.right);
  const known = (side) => side.filter((t) => t.formula).map((t) => t.formula);
  const sameSet = (typed, wanted) => typed.length === wanted.length && wanted.every((f) => typed.includes(f));

  const match = arrow.reactions.find((r) =>
    left.every((t) => t.formula) && right.every((t) => t.formula)
    && sameSet(known(left), r.reactants) && sameSet(known(right), r.products));

  if (match) {
    const anyCoef = [...left, ...right].some((t) => t.coef !== null);
    if ((anyCoef || requireBalanced) && !balanced(left, right)) {
      return { correct: false, warnings: [], hints: [{ key: requireBalanced && !anyCoef ? 'chain.check.needBalance' : 'chain.check.unbalanced' }], reaction: match };
    }
    return { correct: true, warnings, hints: [], reaction: match, balancedTyped: anyCoef };
  }

  // Not a known reaction: say what's off, against the closest one.
  const hints = [];
  if (!known(left).includes(arrow.from)) hints.push({ key: 'chain.check.needStart', params: { formula: display(arrow.from) } });
  if (!known(right).includes(arrow.to)) hints.push({ key: 'chain.check.needEnd', params: { formula: display(arrow.to) } });
  const overlap = (r) => [...r.reactants, ...r.products].filter((f) => [...known(left), ...known(right)].includes(f)).length;
  const best = [...arrow.reactions].sort((x, y) => overlap(y) - overlap(x))[0];
  if (!hints.length) {
    const missing = [...best.reactants.filter((f) => !known(left).includes(f)), ...best.products.filter((f) => !known(right).includes(f))];
    const extra = [...left, ...right].filter((t) => !t.formula || ![...best.reactants, ...best.products].includes(t.formula)).map((t) => t.text);
    if (missing.length) hints.push({ key: 'check.missing', params: { formulas: missing.map(display).join(', ') } });
    if (extra.length) hints.push({ key: 'chain.check.extra', params: { formulas: extra.map(display).join(', ') } });
  }
  return { correct: false, warnings: [], hints, reaction: best };
}

// Hints that only say what's wrong with the *form* of an answer, never which substances belong in it.
const SAFE_HINTS = new Set(['chain.check.noArrow', 'chain.check.needStart', 'chain.check.needEnd', 'chain.check.unbalanced', 'chain.check.needBalance']);

/**
 * While a Normal arrow is still open the player can try again, so hints must not give the answer away (§M10.3):
 * "Missing: H₂SO₄" or "Not in this reaction: HCl" are dropped for a plain "that's not a reaction from A to B".
 */
export function safeHints(hints, arrow) {
  const safe = hints.filter((x) => SAFE_HINTS.has(x.key));
  return safe.length ? safe : [{ key: 'chain.check.wrongReaction', params: { from: display(arrow.from), to: display(arrow.to) } }];
}
