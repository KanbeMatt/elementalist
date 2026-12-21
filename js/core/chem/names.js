// Compound names and the lenient name checker (SPEC §B3.2).
// Names come from the locale's "chem" section, so the same code works for every language.

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];

/**
 * Turns a typed name into comparable tokens:
 * lower case, hyphens/brackets → spaces, spelling variants mapped, Roman numerals as "(iii)".
 * Arabic charges ("iron(3)") become Roman too, and are reported so a warning can be shown.
 */
export function normalizeName(text, spelling = {}) {
  let arabic = false;
  const words = text.toLowerCase().normalize('NFC')
    .replace(/[-_–]/g, ' ')
    .replace(/[()[\]]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w) => (spelling[w] ?? w).split(' '));
  const tokens = words.map((w) => {
    if (ROMAN.includes(w)) return `(${w})`;
    if (/^[1-7]$/.test(w)) {
      arabic = true;
      return `(${ROMAN[Number(w) - 1]})`;
    }
    return w;
  });
  return { tokens, arabic };
}

const isRoman = (token) => /^\([ivx]+\)$/.test(token);
const join = (tokens) => tokens.join(' ');

/** Removes Vietnamese accents (and any other diacritics): "sắt(III) oxit" → "sat(III) oxit" (SPEC §E3). */
export function fold(text) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFC');
}

function fill(template, params) {
  return template.replace(/\{(\w+)\}/g, (m, k) => params[k] ?? m);
}

/**
 * Names of a compound in the current language.
 * @returns {{ display: string, accepted: string[], old: string[] }}
 */
export function compoundNames(compound, chemNames, elementName = (s) => s) {
  const ionNames = (ion) => chemNames.ions[ion.id] ?? [ion.formula];
  let accepted = [];
  let old = [];
  switch (compound.kind) {
    case 'ionic': {
      const [{ ion: cation }, { ion: anion }] = compound.ions;
      const template = chemNames.templates.ionic;
      const oldNames = (ion) => chemNames.old?.[ion.id] ?? [];
      for (const c of ionNames(cation)) for (const a of ionNames(anion)) accepted.push(fill(template, { cation: c, anion: a }));
      // Any mix with at least one old part is an old name (e.g. "natri clorua", "natri chloride").
      for (const c of [...ionNames(cation), ...oldNames(cation)]) {
        for (const a of [...ionNames(anion), ...oldNames(anion)]) {
          const name = fill(template, { cation: c, anion: a });
          if (!accepted.includes(name)) old.push(name);
        }
      }
      break;
    }
    case 'acid':
      accepted = chemNames.acids[compound.formula] ?? [];
      break;
    case 'molecular':
      accepted = chemNames.oxides[compound.formula] ?? [];
      break;
    case 'element':
      accepted = [elementName(compound.formula)];
      break;
    case 'anion': // an ion on its own (SPEC Part K): its names are the ion names
      accepted = chemNames.ions[compound.ion.id] ?? [compound.ion.formula];
      old = chemNames.old?.[compound.ion.id] ?? [];
      break;
    default:
      accepted = compound.names ?? chemNames.species[compound.formula] ?? [compound.formula]; // names: lab-only substances
  }
  if (compound.kind !== 'ionic' && compound.kind !== 'anion') old = chemNames.oldCompounds?.[compound.formula] ?? [];
  return { display: accepted[0] ?? compound.formula, accepted, old };
}

/** Every word used in any name: a typo is only corrected towards one of these. */
const vocabCache = new WeakMap();
function vocabulary(chemNames) {
  if (!vocabCache.has(chemNames)) {
    const words = new Set();
    const addAll = (list) => list.forEach((name) => normalizeName(name, chemNames.spelling).tokens.forEach((t) => !isRoman(t) && words.add(t)));
    for (const group of [chemNames.ions, chemNames.acids, chemNames.oxides, chemNames.species, chemNames.old, chemNames.oldCompounds]) {
      Object.values(group ?? {}).forEach(addAll);
    }
    addAll(chemNames.extraWords ?? []);
    vocabCache.set(chemNames, { words, folded: new Set([...words].map(fold)) });
  }
  return vocabCache.get(chemNames);
}

export function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

/**
 * A word that is a real chemistry word is kept as typed (so "sulfite" is never turned into "sulfate").
 * An unknown word of 5+ letters is corrected only if exactly one known word is one edit away.
 */
function correctTypos(tokens, vocab) {
  const fixed = [];
  const out = tokens.map((t) => {
    if (isRoman(t) || vocab.has(t) || t.length < 5) return t;
    const near = [...vocab].filter((w) => w.length >= 5 && Math.abs(w.length - t.length) <= 1 && editDistance(w, t) <= 1);
    if (near.length !== 1) return t;
    fixed.push(near[0]);
    return near[0];
  });
  return { tokens: out, fixed };
}

/** "{name} acid" / "axit {name}": the forms an acid name can take without its acid word. */
function acidTemplates(chemNames) {
  return chemNames.acidTemplates ?? [`{name} ${chemNames.acidWord ?? 'acid'}`];
}

/**
 * Checks a typed name.
 * Tries the answer as typed, then with one spelling slip fixed; then the same again with accents removed
 * (correct, with an accent warning).
 * @returns {{ correct: boolean, warnings: Array<{key, params}>, hint: {key, params}|null }}
 */
export function checkName(typed, compound, chemNames, elementName) {
  const names = compoundNames(compound, chemNames, elementName);
  const norm = (n) => join(normalizeName(n, chemNames.spelling).tokens);
  const shown = { name: names.display };
  const list = (kind, raw) => raw.map((name) => ({ name, kind, exact: norm(name), folded: fold(norm(name)) }));
  const all = [...list('accepted', names.accepted), ...list('old', names.old)];

  const { tokens, arabic } = normalizeName(typed, chemNames.spelling);
  const warnings = [];
  if (arabic) warnings.push({ key: 'check.roman', params: shown });

  const vocab = vocabulary(chemNames);
  const passes = [
    { key: 'exact', tokens, vocab: vocab.words },
    { key: 'folded', tokens: tokens.map(fold), vocab: vocab.folded },
  ];
  for (const pass of passes) {
    const typo = correctTypos(pass.tokens, pass.vocab);
    const candidates = [{ tokens: pass.tokens, spelling: [] }];
    if (typo.fixed.length) candidates.push({ tokens: typo.tokens, spelling: typo.fixed });
    for (const cand of candidates) {
      const s = join(cand.tokens);
      const extra = cand.spelling.length ? [{ key: 'check.spelling', params: { words: cand.spelling.join(', ') } }] : [];
      const accentWarn = (name) => (pass.key === 'folded' ? [{ key: 'check.accents', params: { name } }] : []);
      const hit = all.find((n) => n[pass.key] === s);
      if (hit) {
        const oldWarn = hit.kind === 'old' ? [{ key: 'check.oldName', params: shown }] : [];
        return { correct: true, warnings: [...warnings, ...extra, ...accentWarn(hit.name), ...oldWarn], hint: null };
      }
      if (compound.kind === 'acid') {
        for (const tpl of acidTemplates(chemNames)) {
          const full = all.find((n) => n[pass.key] === (pass.key === 'folded' ? fold(norm(fill(tpl, { name: s }))) : norm(fill(tpl, { name: s }))));
          if (full) {
            const oldWarn = full.kind === 'old' ? [{ key: 'check.oldName', params: shown }] : [];
            return { correct: true, warnings: [...warnings, ...extra, ...accentWarn(full.name), { key: 'check.addAcid', params: { name: full.name } }, ...oldWarn], hint: null };
          }
        }
      }
    }
  }

  // Right metal and anion but no Roman numeral, for a metal with two charges.
  const noRoman = (n) => join(n.split(' ').filter((t) => !isRoman(t)));
  const hasRoman = all.some((n) => n.exact.split(' ').some(isRoman));
  const typedFolded = fold(join(tokens));
  if (hasRoman && all.some((n) => fold(noRoman(n.exact)) === typedFolded)) {
    return { correct: false, warnings: [], hint: { key: 'check.whichCharge', params: shown } };
  }
  return { correct: false, warnings: [], hint: null };
}

/**
 * Checks a typed element symbol (Identify mode, SPEC §H4).
 * Capitals are forgiven with a warning (§H10); another element's symbol is wrong and reported.
 * @param elements all elements
 * @returns {{ correct, warnings, hints, other: number|null }}
 */
export function checkElementSymbol(typed, target, elements, nameOf = () => null) {
  const t = typed.trim();
  const result = (correct, warnings = [], hints = [], other = null) => ({ correct, warnings, hints, other });
  if (t === target.symbol) return result(true);
  if (t.toLowerCase() === target.symbol.toLowerCase()) {
    return result(true, [{ key: 'identify.check.capitals', params: { symbol: target.symbol } }]);
  }
  const other = elements.find((e) => e.symbol === t) ?? elements.find((e) => e.symbol.toLowerCase() === t.toLowerCase());
  if (other) return result(false, [], [], other.number);
  // The name typed where the symbol was asked.
  const byName = elements.find((e) => (nameOf(e.number) ?? []).some((n) => normalizeElementName(n) === normalizeElementName(t)));
  if (byName?.number === target.number) return result(false, [], [{ key: 'identify.check.isName', params: { symbol: target.symbol } }]);
  return result(false, [], [], byName?.number ?? null);
}

/** Lower case, single spaces, NFC: "  Thủy  Ngân " → "thủy ngân". */
export function normalizeElementName(text, spelling = {}) {
  return text.normalize('NFC').toLowerCase().trim().split(/\s+/).map((w) => spelling[w] ?? w).join(' ');
}

/**
 * Checks a typed element name (Identify mode, SPEC §H4): every listed name counts; accents and one-letter
 * slips are forgiven with a warning, but another element's real name is never "corrected".
 * @param namesOf (number) → accepted names in the current language (first one is shown)
 * @returns {{ correct, warnings, hints, other: number|null }}
 */
export function checkElementName(typed, target, elements, namesOf, spelling = {}) {
  const norm = (n) => normalizeElementName(n, spelling);
  const t = norm(typed);
  const result = (correct, warnings = [], hints = [], other = null) => ({ correct, warnings, hints, other });
  if (!t) return result(false);
  const entries = elements.flatMap((e) => (namesOf(e.number) ?? []).map((name) => ({ number: e.number, name, exact: norm(name), folded: fold(norm(name)) })));
  const shown = namesOf(target.number)?.[0] ?? target.symbol;

  // 1. Exactly a name: right or another element.
  const exact = entries.find((e) => e.exact === t);
  if (exact) return exact.number === target.number ? result(true) : result(false, [], [], exact.number);

  // 2. The symbol typed where the name was asked.
  if (t === target.symbol.toLowerCase()) return result(false, [], [{ key: 'identify.check.isSymbol', params: { name: shown } }]);

  // 3. Same letters without accents (Vietnamese).
  const accentHits = entries.filter((e) => e.folded === fold(t));
  if (accentHits.length && accentHits.every((e) => e.number === accentHits[0].number)) {
    const hit = accentHits[0];
    return hit.number === target.number
      ? result(true, [{ key: 'check.accents', params: { name: hit.name } }])
      : result(false, [], [], hit.number);
  }

  // 4. One letter off, in a name of 5+ letters, when only one element is that close.
  if (t.length >= 5) {
    const near = entries.filter((e) => e.folded.length >= 5 && editDistance(e.folded, fold(t)) <= 1);
    const numbers = new Set(near.map((e) => e.number));
    if (numbers.size === 1 && numbers.has(target.number)) {
      return result(true, [{ key: 'check.spelling', params: { words: shown } }]);
    }
  }
  return result(false);
}
