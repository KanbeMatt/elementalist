// Mock test mode (SPEC Part P). It runs its own screen (ui/examScreen.js) instead of the Round engine;
// this object only describes it for the setup screen.
export const examMode = {
  id: 'exam',
  ui: 'exam',
  difficulties: ['medium'],
  noDifficulty: true, // one test, like the real one
  noLength: true, // always 16 questions + 12 blanks
  noPowerups: true, // a test, not a game round
  options: [],

  maxQuestions() {
    return 28;
  },

  itemKey(q) {
    return `exam:${q.id}`;
  },
};
