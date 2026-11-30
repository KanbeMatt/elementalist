import fs from 'node:fs';

const read = (rel) => JSON.parse(fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8'));

export const elements = read('data/elements.json');
export const en = read('locales/en.json');

export const bySymbol = (symbol) => elements.find((e) => e.symbol === symbol);

export function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
}
export const vi = read('locales/vi.json');
