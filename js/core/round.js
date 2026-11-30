// Round engine: main round → (optional) makeover round → done (SPEC §2.4, §6),
// plus points, combos and power-ups (SPEC Part D).
// Knows nothing about chemistry; works with any mode from ./modes.
import { shuffle } from './random.js';
import { pointsFor, comboFor } from './scoring.js';
import { Inventory, earnsReward, grantReward } from './powerups.js';

export const PHASES = Object.freeze({
  MAIN: 'main',
  MAIN_RESULTS: 'main-results', // main round finished, makeover can be started or skipped
  MAKEOVER: 'makeover',
  DONE: 'done',
});

export class Round {
  /**
   * @param {object} o
   * @param {object} o.mode
   * @param {Array}  o.questions
   * @param {object} [o.ctx]       passed to mode.check / mode.hint
   * @param {Array}  [o.spares]    extra questions that Skip can swap in
   * @param {object} [o.points]    config.POINTS; null = no points
   * @param {object} [o.powerups]  config.POWERUPS; null = power-ups switched off
   */
  constructor({ mode, questions, rng = Math.random, ctx = {}, spares = [], points = null, powerups = null }) {
    if (!questions.length) throw new Error('A round needs at least one question');
    this.mode = mode;
    this.ctx = ctx;
    this.rng = rng;
    this.phase = PHASES.MAIN;
    this.mainQuestions = [...questions];
    this.makeoverQuestions = [];
    this.spares = [...spares];
    this.index = 0;
    this.results = { main: [], makeover: [] }; // [{ question, result, points, combo, reward, shielded, pending }]
    this.streak = 0;
    this.bestStreak = 0;

    this.pointsConfig = points;
    this.points = 0;
    this.bestCombo = 1;

    this.powerupConfig = powerups;
    this.inventory = powerups ? new Inventory(powerups) : null;
    this.powerupsUsed = {};
    this.usedThisQuestion = new Set();
    this.shieldActive = false;
    this.doubleLeft = 0;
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

  get entry() {
    return this.currentResults[this.index] ?? null;
  }

  /** True once the current question is fully answered (feedback is showing). */
  get answered() {
    return Boolean(this.entry && !this.entry.pending);
  }

  /** Wrong first try, waiting for the player to use Second chance or give up. */
  get awaitingRetry() {
    return Boolean(this.entry?.pending);
  }

  get isLastQuestion() {
    return this.index === this.questions.length - 1;
  }

  get score() {
    return this.results.main.filter((r) => r.result.correct).length;
  }

  /** Current combo multiplier for the HUD. */
  get combo() {
    return this.pointsConfig ? comboFor(this.streak, this.pointsConfig) : 1;
  }

  // ---------- Answering ----------

  /** meta: { timeLeftMs, totalMs } for the speed bonus. */
  submit(response, meta = {}) {
    if (!this.inProgress) throw new Error(`Cannot answer in phase ${this.phase}`);
    if (this.entry) throw new Error('Question already answered');
    const question = this.current();
    // Modes can turn Second chance off for a question (2-button questions, SPEC §G6).
    const retryAvailable = this.canUse('retry') && (this.mode.retryAllowed?.(question) ?? true);
    const result = this.mode.check(question, response, this.ctx);
    const entry = { question, result, meta, points: 0 };
    this.currentResults.push(entry);
    if (!result.correct && !result.timeout && retryAvailable) {
      entry.pending = true; // the UI offers Second chance
    } else {
      this.finalize(entry);
    }
    return result;
  }

  /** Second chance: one more try after a wrong answer (SPEC §D4). */
  retry(response, meta = {}) {
    const entry = this.entry;
    if (!entry?.pending) throw new Error('Nothing to retry');
    this.spend('retry');
    const second = this.mode.check(entry.question, response, this.ctx);
    entry.result = { ...second, retried: true, firstTry: entry.result };
    entry.meta = meta;
    this.finalize(entry);
    return entry.result;
  }

  /** Give up on Second chance (or time ran out): the first answer stands. */
  declineRetry() {
    const entry = this.entry;
    if (!entry?.pending) throw new Error('Nothing to decline');
    this.finalize(entry);
  }

  finalize(entry) {
    entry.pending = false;
    if (this.phase !== PHASES.MAIN) return;
    const { result } = entry;
    if (result.correct) {
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      if (this.pointsConfig) {
        const doubled = this.doubleLeft > 0;
        if (doubled) this.doubleLeft--;
        const { points, combo } = pointsFor({
          streak: this.streak,
          timeLeftMs: entry.meta.timeLeftMs,
          totalMs: entry.meta.totalMs,
          retry: Boolean(result.retried),
          double: doubled,
        }, this.pointsConfig);
        entry.points = points;
        entry.combo = combo;
        entry.doubled = doubled;
        this.points += points;
        this.bestCombo = Math.max(this.bestCombo, combo);
      }
      if (this.inventory && earnsReward(this.streak, this.powerupConfig)) {
        entry.reward = grantReward(this.inventory, this.rng, this.availableKinds());
      }
    } else if (this.shieldActive) {
      entry.shielded = true; // streak and combo kept
    } else {
      this.streak = 0;
    }
    this.shieldActive = false;
  }

  next() {
    if (!this.answered) throw new Error('Answer the current question first');
    this.usedThisQuestion.clear();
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

  // ---------- Power-ups ----------

  get powerupsOn() {
    return Boolean(this.inventory) && this.phase === PHASES.MAIN;
  }

  /** Kinds this round can offer at all (Scan needs mode.hint, Skip needs spare questions). */
  availableKinds() {
    if (!this.powerupConfig) return [];
    return this.powerupConfig.KINDS.filter((k) =>
      !(k === 'scan' && !this.mode.hint) && !(k === 'skip' && !this.spares.length));
  }

  canUse(kind) {
    if (!this.powerupsOn || !this.inventory.has(kind) || this.usedThisQuestion.has(kind)) return false;
    if (!this.availableKinds().includes(kind)) return false;
    if (kind === 'retry') return this.awaitingRetry || (!this.entry); // offered after a wrong answer
    return !this.entry; // all others: before answering
  }

  spend(kind) {
    this.inventory.use(kind);
    this.usedThisQuestion.add(kind);
    this.powerupsUsed[kind] = (this.powerupsUsed[kind] ?? 0) + 1;
  }

  /**
   * Uses a power-up before answering. Returns what the UI needs:
   * freeze → { seconds }, scan → { hint }, skip → { question }, shield/double → {}.
   */
  usePowerup(kind) {
    if (kind === 'retry') throw new Error('Use retry() after a wrong answer');
    if (!this.canUse(kind)) throw new Error(`Cannot use ${kind} now`);
    this.spend(kind);
    switch (kind) {
      case 'freeze':
        return { kind, seconds: this.powerupConfig.FREEZE_SECONDS };
      case 'scan':
        return { kind, hint: this.mode.hint(this.current(), this.ctx) };
      case 'shield':
        this.shieldActive = true;
        return { kind };
      case 'double':
        this.doubleLeft += this.powerupConfig.DOUBLE_ANSWERS;
        return { kind };
      case 'skip': {
        const question = this.spares.shift();
        this.mainQuestions[this.index] = question;
        this.usedThisQuestion.delete('scan'); // a new question can be scanned again
        return { kind, question };
      }
      default:
        throw new Error(`Unknown power-up ${kind}`);
    }
  }

  // ---------- Makeover ----------

  wrongMain() {
    return this.results.main.filter((r) => !r.result.correct).map((r) => r.question);
  }

  startMakeover() {
    if (this.phase !== PHASES.MAIN_RESULTS) throw new Error(`Cannot start makeover in phase ${this.phase}`);
    this.makeoverQuestions = shuffle(this.wrongMain(), this.rng);
    this.index = 0;
    this.usedThisQuestion.clear();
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
      points: this.points,
      bestCombo: this.bestCombo,
      powerupsUsed: { ...this.powerupsUsed },
      makeover: makeoverPlayed ? { fixed: fixedIds.size, total: this.results.makeover.length } : null,
      wrong,
      stillWrong,
      correct,
    };
  }
}
