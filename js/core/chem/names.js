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
    default:
      accepted = chemNames.species[compound.formula] ?? [compound.formula];
  }
  if (compound.kind !== 'ionic') old = chemNames.oldCompounds?.[compound.formula] ?? [];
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
