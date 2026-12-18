// Chain Reactions mode (SPEC Part M). It runs its own game (core/chainGame.js) instead of the Round engine;
// this object only describes it for the setup screen and progress.
export const CHAIN_STYLES = ['normal', 'endless'];

export const chainMode = {
  id: 'chain',
  ui: 'chain',
  difficulties: ['easy', 'medium', 'hard'],
  styles: CHAIN_STYLES,
  noLength: true, // Normal is always 10 arrows; Endless runs until the lives run out
  options: [{ id: 'balanced', default: false }],

  maxQuestions() {
    return 10;
  },

  itemKey(q) {
    return `chain:${q.key}`;
  },
};
