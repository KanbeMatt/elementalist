// Values meant to be tuned without touching game logic (SPEC §9).
export const config = {
  QUESTION_TIME_SECONDS: 20, // Locate
  COMPOUND_TIME_SECONDS: 30, // Compounds (SPEC §B2)

  // Round length choices. 'all' = every element in the difficulty's pool.
  ROUND_LENGTHS: [10, 20, 'all'],
  DEFAULT_ROUND_LENGTH: 10,
  DEFAULT_DIFFICULTY: 'easy',
  DEFAULT_MODE: 'locate',

  // Mix of Locate prompt variants (relative weights).
  LOCATE_VARIANT_MIX: { byName: 2, byNumber: 1, byMass: 1 },

  // Items still wrong after the makeover appear this many times more often.
  MISSED_ITEM_WEIGHT: 3,

  // Add 'vi' here once locales/vi.json exists (SPEC §10).
  LANGUAGES: ['en'],
  DEFAULT_LANGUAGE: 'en',
};
