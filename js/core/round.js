// Round engine: main round → (optional) makeover round → done (SPEC §2.4, §6).
// Knows nothing about chemistry; works with any mode from ./modes.
import { shuffle } from './random.js';

export const PHASES = Object.freeze({
  MAIN: 'main',
  MAIN_RESULTS: 'main-results', // main round finished, makeover can be started or skipped
  MAKEOVER: 'makeover',
  DONE: 'done',
});

export class Round {
  /** ctx is passed to mode.check (e.g. compound data and translations). */
  constructor({ mode, questions, rng = Math.random, ctx = {} }) {
    if (!questions.length) throw new Error('A round needs at least one question');
    this.mode = mode;
    this.ctx = ctx;
    this.rng = rng;
    this.phase = PHASES.MAIN;
    this.mainQuestions = questions;
    this.makeoverQuestions = [];
    this.index = 0;
    this.results = { main: [], makeover: [] }; // [{ question, result }]
    this.streak = 0;
    this.bestStreak = 0;
  }

  get questions() {
    return this.phase === PHASES.MAKEOVER ? this.makeoverQuestions : this.mainQuestions;
  }

  get currentResults() {
    return this.phase === PHASES.MAKEOVER ? this.results.makeover : this.results.main;
  }

  get inProgress() {
    return this.phase === PHASES.MAIN || this.phase === PHASES.MAKEOVER;
  }

  current() {
    return this.inProgress ? this.questions[this.index] : null;
  }

  /** True once the current question has been answered (feedback is showing). */
  get answered() {
    return this.currentResults.length > this.index;
  }

  get isLastQuestion() {
    return this.index === this.questions.length - 1;
  }

  get score() {
    return this.results.main.filter((r) => r.result.correct).length;
  }

  submit(response) {
    if (!this.inProgress) throw new Error(`Cannot answer in phase ${this.phase}`);
    if (this.answered) throw new Error('Question already answered');
    const question = this.current();
    const result = this.mode.check(question, response, this.ctx);
    this.currentResults.push({ question, result });
    if (this.phase === PHASES.MAIN) {
      this.streak = result.correct ? this.streak + 1 : 0;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
    }
    return result;
  }

  next() {
    if (!this.answered) throw new Error('Answer the current question first');
    if (!this.isLastQuestion) {
      this.index++;
      return;
    }
    if (this.phase === PHASES.MAIN) {
      this.phase = this.wrongMain().length ? PHASES.MAIN_RESULTS : PHASES.DONE;
    } else {
      this.phase = PHASES.DONE;
    }
  }

  wrongMain() {
    return this.results.main.filter((r) => !r.result.correct).map((r) => r.question);
  }

  startMakeover() {
    if (this.phase !== PHASES.MAIN_RESULTS) throw new Error(`Cannot start makeover in phase ${this.phase}`);
    this.makeoverQuestions = shuffle(this.wrongMain(), this.rng);
    this.index = 0;
    this.phase = PHASES.MAKEOVER;
  }

  skipMakeover() {
    if (this.phase !== PHASES.MAIN_RESULTS) throw new Error(`Cannot skip makeover in phase ${this.phase}`);
    this.phase = PHASES.DONE;
  }

  summary() {
    const total = this.mainQuestions.length;
    const score = this.score;
    const makeoverPlayed = this.results.makeover.length > 0;
    const fixedIds = new Set(this.results.makeover.filter((r) => r.result.correct).map((r) => r.question.id));
    const wrong = this.wrongMain();
    const stillWrong = wrong.filter((q) => !fixedIds.has(q.id));
    const correct = this.mainQuestions.filter((q) => !stillWrong.includes(q));
    return {
      score,
      total,
      accuracy: Math.round((score / total) * 100),
      bestStreak: this.bestStreak,
      makeover: makeoverPlayed ? { fixed: fixedIds.size, total: this.results.makeover.length } : null,
      wrong,
      stillWrong,
      correct,
    };
  }
}
