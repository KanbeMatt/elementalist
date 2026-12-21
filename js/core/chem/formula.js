// Chemical formulas: parsing, display, and checking typed formulas (SPEC §B3.1).

const SUBSCRIPTS = '₀₁₂₃₄₅₆₇₈₉';
const SUPERSCRIPTS = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻' };

/** "Al2(SO4)3" → "Al₂(SO₄)₃" */
export function display(formula) {
  return formula.replace(/(?<=[A-Za-z)\]])(\d+)/g, (d) => [...d].map((c) => SUBSCRIPTS[c]).join(''));
}

/** Ion with its charge: ("SO4", -2) → "SO₄²⁻" */
export function displayIon(formula, charge) {
  const abs = Math.abs(charge);
  const sign = charge > 0 ? '+' : '-';
  return display(formula) + (abs > 1 ? SUPERSCRIPTS[abs] : '') + SUPERSCRIPTS[sign];
}

/** Signed charge for explanations: 3 → "+3", -2 → "−2" */
export function signed(n) {
  return n > 0 ? `+${n}` : `−${Math.abs(n)}`;
}

/** Cleans typed input: no spaces, plain digits, no ↑↓. */
export function normalizeInput(text) {
  return text
    .replace(/[₀-₉]/g, (c) => String(SUBSCRIPTS.indexOf(c)))
    .replace(/[↑↓\s]/g, '')
    .replace(/[\[{]/g, '(')
    .replace(/[\]}]/g, ')');
}

/**
 * Parses a formula into atom counts. Case-sensitive (Co ≠ CO).
 * Returns null if the text isn't a valid formula.
 */
export function atomCounts(formula) {
  let i = 0;
  function readNumber() {
    const m = /^\d+/.exec(formula.slice(i));
    if (!m) return 1;
    i += m[0].length;
    return Number(m[0]);
  }
  function group() {
    const counts = {};
    while (i < formula.length && formula[i] !== ')' && formula[i] !== ']') {
      let part;
      if (formula[i] === '(' || formula[i] === '[') { // [ ] for complexes: [Cu(NH3)4](OH)2
        const close = formula[i] === '(' ? ')' : ']';
        i++;
        part = group();
        if (formula[i] !== close) throw new Error('unclosed bracket');
        i++;
      } else {
        const m = /^[A-Z][a-z]?/.exec(formula.slice(i));
        if (!m) throw new Error(`unexpected "${formula[i]}"`);
        i += m[0].length;
        part = { [m[0]]: 1 };
      }
      const n = readNumber();
      for (const [el, c] of Object.entries(part)) counts[el] = (counts[el] ?? 0) + c * n;
    }
    return counts;
  }
  try {
    if (!formula) return null;
    const counts = group();
    return i === formula.length ? counts : null;
  } catch {
    return null;
  }
}

export function sameCounts(a, b) {
  if (!a || !b) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

/** First element symbol in a formula ("(NH4)2SO4" → "N"). */
function firstElement(formula) {
  return /[A-Z][a-z]?/.exec(formula)?.[0] ?? null;
}

/**
 * Writes units as a formula. A unit is { formula, count, polyatomic }.
 * Polyatomic units with count > 1 are bracketed; `bracketSingles` also brackets count-1 polyatomic units.
 */
export function renderUnits(units, { bracketSingles = false } = {}) {
  return units.map((u) => {
    const n = u.count > 1 ? String(u.count) : '';
    if (u.polyatomic && (u.count > 1 || bracketSingles)) return `(${u.formula})${n}`;
    return u.formula + n;
  }).join('');
}

/** All ways of writing a compound that count as exactly right. */
export function acceptedForms(compound) {
  const forms = new Set([compound.formula]);
  if (compound.units?.some((u) => u.polyatomic && u.count === 1)) {
    forms.add(renderUnits(compound.units, { bracketSingles: true }));
  }
  return [...forms];
}

/**
 * Checks a typed formula against the expected compound.
 * @returns {{ correct: boolean, warnings: Array<{key, params}>, hint: {key, params}|null }}
 */
export function checkFormula(typed, compound) {
  const input = normalizeInput(typed);
  const forms = acceptedForms(compound);
  const shown = { formula: display(compound.formula) };
  if (forms.includes(input)) return { correct: true, warnings: [], hint: null };
  if (input && forms.some((f) => f.toLowerCase() === input.toLowerCase())) {
    return { correct: true, warnings: [{ key: 'check.capitals', params: shown }], hint: null };
  }

  const expected = atomCounts(compound.formula);
  const got = atomCounts(input);
  let hint = null;
  if (sameCounts(got, expected)) {
    const firstUnit = compound.units?.[0]?.formula ?? compound.formula;
    if (firstElement(input) !== firstElement(firstUnit)) {
      hint = { key: compound.kind === 'acid' ? 'check.orderAcid' : 'check.order', params: shown };
    } else if (compound.units?.some((u) => u.polyatomic && u.count > 1)) {
      hint = { key: 'check.brackets', params: shown };
    }
  } else if (got && expected && sameKeys(got, expected) && compound.kind === 'ionic') {
    hint = { key: 'check.charges', params: shown };
  }
  return { correct: false, warnings: [], hint };
}

function sameKeys(a, b) {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i]);
}

export function gcd(a, b) {
  return b === 0 ? a : gcd(b, a % b);
}

export function lcm(a, b) {
  return (a * b) / gcd(a, b);
}
