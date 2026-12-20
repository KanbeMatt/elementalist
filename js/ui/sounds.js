// Sound definitions (SPEC Part I): every sound is a list of short tones, synthesized by sound.js.
// A tone: { f: Hz, t: start (s), d: length (s), wave, v: volume 0–1, to: Hz to slide to }
//         or a noise burst: { noise: true, t, d, v, filter: Hz, filterTo: Hz }.
// Change the numbers here to tune the sounds; nothing else needs to change.

const SEMITONE = 2 ** (1 / 12);
const up = (f, steps) => f * SEMITONE ** steps;

// Major-pentatonic steps: the correct blip climbs these as the streak grows (SPEC §I3).
const STREAK_STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];

export const SOUNDS = {
  /** Correct answer: two rising notes, higher with each answer in the streak. */
  correct: ({ step = 1 } = {}) => {
    const base = up(523.25, STREAK_STEPS[Math.min(step, STREAK_STEPS.length) - 1] ?? 0); // C5 upwards
    return [
      { f: base, t: 0, d: 0.09, wave: 'square', v: 0.22 },
      { f: up(base, 7), t: 0.07, d: 0.16, wave: 'square', v: 0.22 },
    ];
  },

  /** New combo level (×1.5, ×2, ×3): a quick arpeggio, longer for higher levels. */
  combo: ({ level = 1 } = {}) => {
    const notes = [0, 4, 7, 12, 16].slice(0, 2 + level);
    return notes.map((n, i) => ({ f: up(659.25, n), t: i * 0.065, d: 0.14, wave: 'square', v: 0.2 }));
  },

  wrong: [
    { f: 196, to: 130, t: 0, d: 0.28, wave: 'sawtooth', v: 0.14 },
    { f: 98, to: 82, t: 0, d: 0.28, wave: 'triangle', v: 0.25 },
  ],

  timeout: [
    { f: 880, t: 0, d: 0.05, wave: 'triangle', v: 0.18 },
    { f: 660, t: 0.12, d: 0.05, wave: 'triangle', v: 0.18 },
    { f: 165, to: 110, t: 0.24, d: 0.35, wave: 'sawtooth', v: 0.14 },
  ],

  /** Last seconds of the timer; the final second is a little higher. */
  tick: ({ last = false } = {}) => [{ f: last ? 1320 : 990, t: 0, d: 0.035, wave: 'sine', v: 0.12 }],

  /** Chain Reactions: a life lost, a short low crack. */
  lifeLost: [
    { noise: true, t: 0.18, d: 0.12, v: 0.22, filter: 1800, filterTo: 300 },
    { f: 130, to: 65, t: 0.18, d: 0.25, wave: 'square', v: 0.12 },
  ],

  /** A power-up was earned: sparkly gold chime. */
  reward: [1046.5, 1318.5, 1568, 2093].map((f, i) => ({ f, t: 0.12 + i * 0.06, d: 0.3, wave: 'triangle', v: 0.16 })),

  /** Shield saved the streak. */
  shieldSave: [
    { f: 220, t: 0.12, d: 0.18, wave: 'triangle', v: 0.3 },
    { f: 440, t: 0.14, d: 0.22, wave: 'sine', v: 0.12 },
  ],

  // Using power-ups (SPEC §I3).
  'power.freeze': [
    { noise: true, t: 0, d: 0.45, v: 0.18, filter: 6000, filterTo: 2500 },
    { f: 2093, t: 0.02, d: 0.35, wave: 'sine', v: 0.06 },
    { f: 2637, t: 0.08, d: 0.3, wave: 'sine', v: 0.05 },
  ],
  'power.scan': [{ f: 400, to: 1600, t: 0, d: 0.3, wave: 'sine', v: 0.18 }],
  'power.shield': [
    { f: 110, to: 80, t: 0, d: 0.2, wave: 'triangle', v: 0.4 },
    { noise: true, t: 0, d: 0.08, v: 0.1, filter: 900, filterTo: 300 },
  ],
  'power.retry': [
    { f: 880, to: 440, t: 0, d: 0.12, wave: 'square', v: 0.12 },
    { f: 880, to: 440, t: 0.13, d: 0.12, wave: 'square', v: 0.12 },
  ],
  'power.double': [
    { f: 1568, t: 0, d: 0.12, wave: 'triangle', v: 0.2 },
    { f: 1568, t: 0.13, d: 0.2, wave: 'triangle', v: 0.2 },
  ],
  'power.skip': [{ noise: true, t: 0, d: 0.3, v: 0.2, filter: 400, filterTo: 5000 }],

  /** The player's own button presses (Start, Next). */
  click: [{ f: 1200, t: 0, d: 0.02, wave: 'square', v: 0.06 }],

  /** Lab: a puzzle piece clicks into place; two ions that don't fit bounce apart. */
  'lab.snap': [
    { noise: true, t: 0, d: 0.03, v: 0.16, filter: 3500, filterTo: 1200 },
    { f: 520, to: 780, t: 0.01, d: 0.06, wave: 'triangle', v: 0.2 },
  ],
  'lab.fizz': [
    { noise: true, t: 0, d: 1.3, v: 0.12, filter: 5200, filterTo: 2600 },
    ...[0.1, 0.27, 0.41, 0.6, 0.78, 1].map((t, i) => ({ f: 700 + (i % 3) * 260, to: 1200 + (i % 3) * 260, t, d: 0.05, wave: 'sine', v: 0.09 })),
  ],
  'lab.plop': [
    { f: 420, to: 130, t: 0, d: 0.16, wave: 'sine', v: 0.34 },
    { f: 330, to: 110, t: 0.22, d: 0.18, wave: 'sine', v: 0.24 },
  ],
  'lab.fire': [{ noise: true, t: 0, d: 0.9, v: 0.16, filter: 500, filterTo: 1100 }],
  'lab.pour': [{ noise: true, t: 0, d: 0.45, v: 0.1, filter: 900, filterTo: 2200 }],
  'lab.bounce': [{ f: 240, to: 120, t: 0, d: 0.16, wave: 'triangle', v: 0.28 }],

  /** End of the round: three notes. */
  roundEnd: [523.25, 659.25, 783.99].map((f, i) => ({ f, t: i * 0.12, d: i === 2 ? 0.4 : 0.14, wave: 'square', v: 0.18 })),

  /** New best: five notes. */
  newBest: [523.25, 659.25, 783.99, 1046.5, 1318.5].map((f, i) => ({ f, t: i * 0.1, d: i === 4 ? 0.5 : 0.12, wave: 'square', v: 0.18 })),
};

SOUNDS.makeover = SOUNDS['power.retry']; // the same "rewind" as Second chance
