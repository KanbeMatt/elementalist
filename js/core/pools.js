// Difficulty levels → element pools (SPEC §4.2).

export const DIFFICULTIES = ['easy', 'medium', 'hard', 'impossible'];

const MEDIUM_EXTRA = [
  'Ti', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Br',
  'Ag', 'Sn', 'I', 'Ba', 'Pt', 'Au', 'Hg', 'Pb',
];

const RULES = {
  easy: (el) => el.number <= 20,
  medium: (el) => el.number <= 20 || MEDIUM_EXTRA.includes(el.symbol),
  hard: (el) => el.number <= 92,
  impossible: () => true,
};

export function elementPool(difficulty, elements) {
  const rule = RULES[difficulty];
  if (!rule) throw new Error(`Unknown difficulty: ${difficulty}`);
  return elements.filter(rule);
}
