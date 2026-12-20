// Values meant to be tuned without touching game logic (SPEC §9).
export const config = {
  QUESTION_TIME_SECONDS: 20, // Locate
  COMPOUND_TIME_SECONDS: 30, // Compounds (SPEC §B2)
  BALANCE_TIME_SECONDS: 45, // Balancing questions (SPEC §F2)
  CLASSIFY_TIME_SECONDS: 20, // Classification buttons (SPEC §G2)
  IDENTIFY_TIME_SECONDS: 20, // Identify mode (SPEC §H2)
  MOLE_TIME_SECONDS: 60, // Mole calculations (SPEC §N7)
  CHAIN_TIME_SECONDS: 60, // Chain Reactions, per arrow when the timer is on (SPEC §M2)

  // Sound (SPEC Part I): defaults until the player changes them.
  SOUND: { volume: 60, muted: false, ticks: true },

  // Round length choices. 'all' = every element in the difficulty's pool.
  ROUND_LENGTHS: [10, 20, 'all'],
  DEFAULT_ROUND_LENGTH: 10,
  DEFAULT_DIFFICULTY: 'easy',
  DEFAULT_MODE: 'locate',

  // Mix of Locate prompt variants (relative weights).
  LOCATE_VARIANT_MIX: { byName: 2, byNumber: 1, byMass: 1 },

  // Items still wrong after the makeover appear this many times more often.
  MISSED_ITEM_WEIGHT: 3,

  // Points (SPEC §D2). First try: tune after play-testing.
  POINTS: {
    BASE: 100,
    SPEED_BONUS_MAX: 50,
    // [minimum streak, multiplier], highest first
    COMBO: [[10, 3], [5, 2], [3, 1.5]],
    RETRY_FACTOR: 0.5, // Second chance
    DOUBLE_FACTOR: 2,
  },

  // Power-ups (SPEC §D3–D5). Order = power-up bar order = keys 1–6.
  POWERUPS: {
    KINDS: ['freeze', 'scan', 'shield', 'retry', 'double', 'skip'],
    ICONS: { freeze: '❄', scan: '◎', shield: '⛨', retry: '↺', double: '✦', skip: '⏭' },
    START_KIT: { freeze: 1, scan: 1 },
    REWARD_EVERY_STREAK: 3,
    MAX_PER_KIND: 3,
    FREEZE_SECONDS: 10,
    DOUBLE_ANSWERS: 3,
    SPARE_QUESTIONS: 6, // extra questions generated for Skip
  },

  // Add 'vi' here once locales/vi.json exists (SPEC §10).
  LANGUAGES: ['en', 'vi'],
  DEFAULT_LANGUAGE: 'en',
};
