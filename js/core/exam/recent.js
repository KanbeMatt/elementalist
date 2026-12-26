// Which questions came up in recent tests, so a new test can avoid them (SPEC §P9).

/** Short text id for a question's exact content. */
export function fingerprint(value) {
  let hash = 5381;
  for (const ch of JSON.stringify(value)) hash = (Math.imul(hash, 33) ^ ch.codePointAt(0)) >>> 0;
  return hash.toString(36);
}

/**
 * @param recent the keys of each recent test, newest first
 * @returns {{ age(key): number }} 1 = in the last test, 2 = the one before…; Infinity = not in any
 */
export function memory(recent = []) {
  const ages = new Map();
  recent.forEach((keys, i) => { for (const k of keys) if (!ages.has(k)) ages.set(k, i + 1); });
  return { age: (key) => ages.get(key) ?? Infinity };
}

/** Makes something up to `tries` times and keeps the one not seen for longest. */
export function freshest(make, ageOf, tries = 14) {
  let best = null;
  let bestAge = -1;
  for (let i = 0; i < tries && bestAge < Infinity; i++) {
    const made = make();
    if (!made) continue;
    const age = ageOf(made);
    if (age > bestAge) [best, bestAge] = [made, age];
  }
  return best;
}
