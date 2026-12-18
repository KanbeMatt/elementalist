// A Chain Reactions round (SPEC Part M): lives, points, power-ups, Normal map or Endless chain. Pure.
import { pointsFor } from './scoring.js';
import { Inventory, earnsReward, grantReward } from './powerups.js';
import { checkEquation, generateMap, nextEndless } from './chain.js';

export const LIVES = 3;
export const NORMAL_ARROWS = 10;
export const LIFE_BONUS = 50; // Normal: per ♥ left when the map is finished (§M8)

/**
 * @param o.style      'normal' | 'endless'
 * @param o.arrows     buildArrows(...) result
 * @param o.chem
 * @param o.points     config.POINTS or null
 * @param o.powerups   power-up settings or null
 * @param o.requireBalanced
 */
export class ChainGame {
  constructor({ style, arrows, chem, rng = Math.random, points = null, powerups = null, requireBalanced = false }) {
    this.style = style;
    this.arrows = arrows;
    this.chem = chem;
    this.rng = rng;
    this.pointsConfig = points;
    this.requireBalanced = requireBalanced;
    // Second chance and Skip need rules of their own here (§M8, §M10.3).
    this.powerupConfig = powerups && {
      ...powerups,
      KINDS: powerups.KINDS.filter((k) => k !== 'retry' && (k !== 'skip' || style === 'endless')),
    };
    this.inventory = this.powerupConfig ? new Inventory(this.powerupConfig) : null;
    this.lives = LIVES;
    this.points = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.bestCombo = 1;
    this.shieldActive = false;
    this.doubleLeft = 0;
    this.powerupsUsed = {};
    this.usedThisArrow = new Set();
    this.lifeBonus = 0;
    this.history = []; // { n, from, to, key, correct, tries, reaction, points }

    if (style === 'normal') {
      this.map = generateMap(arrows, { count: NORMAL_ARROWS, rng });
      if (!this.map) throw new Error('No map could be made at this difficulty');
      this.state = new Map(this.map.arrows.map((a) => [a.n, { ...a, done: false, tries: 0 }]));
      this.selected = null;
    } else {
      this.used = new Set();
      this.current = null;
      this.step = 0;
      this.advance();
    }
  }

  get over() {
    if (this.lives <= 0) return true;
    return this.style === 'normal' && [...this.state.values()].every((a) => a.done);
  }

  get solved() {
    return this.history.filter((h) => h.correct).length;
  }

  /** The arrow being answered: the selected one (Normal) or the current step (Endless). */
  get arrow() {
    return this.style === 'normal' ? (this.selected ? this.state.get(this.selected) : null) : this.current;
  }

  // ---------- Normal ----------

  select(n) {
    const a = this.state?.get(n);
    if (!a || a.done || this.over) return false;
    if (this.selected !== n) this.usedThisArrow = new Set();
    this.selected = n;
    return true;
  }

  // ---------- Endless ----------

  advance() {
    const from = this.current?.to ?? null;
    const next = nextEndless(this.arrows, from, this.used, this.rng, this.current?.from ?? null);
    if (!next) {
      this.current = null;
      return null;
    }
    this.used.add(next.arrow.key);
    this.step += 1;
    this.current = { ...next.arrow, n: this.step, done: false, tries: 0, newChain: next.newChain };
    this.usedThisArrow = new Set();
    return this.current;
  }

  // ---------- Answering ----------

  /** meta: { timeLeftMs, totalMs } (nulls when untimed). Returns the check result plus what happened. */
  submit(text, meta = {}) {
    const a = this.arrow;
    if (!a || a.done || this.over) throw new Error('No open arrow');
    a.tries += 1;
    const result = text === null
      ? { correct: false, timeout: true, warnings: [], hints: [], reaction: a.reactions[0] }
      : checkEquation(text, a, this.chem, { requireBalanced: this.requireBalanced });
    const outcome = { result, points: 0, combo: 1, lifeLost: false, shielded: false, reward: null };

    if (result.correct) {
      this.streak += 1;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      if (this.pointsConfig) {
        const doubled = this.doubleLeft > 0;
        if (doubled) this.doubleLeft -= 1;
        const p = pointsFor({ streak: this.streak, ...meta, double: doubled }, this.pointsConfig);
        outcome.points = p.points;
        outcome.combo = p.combo;
        outcome.doubled = doubled;
        this.points += p.points;
        this.bestCombo = Math.max(this.bestCombo, p.combo);
      }
      if (this.inventory && earnsReward(this.streak, this.powerupConfig)) {
        outcome.reward = grantReward(this.inventory, this.rng, this.powerupConfig.KINDS);
      }
      a.done = true;
    } else if (this.shieldActive) {
      this.shieldActive = false;
      outcome.shielded = true; // no life lost, streak kept
    } else {
      this.lives -= 1;
      this.streak = 0;
      outcome.lifeLost = true;
    }

    // Normal: a wrong arrow stays open for another try (§M10.3). Endless: the chain moves on either way (§M7).
    const closes = result.correct || this.style === 'endless';
    if (closes) {
      a.done = true;
      this.history.push({ n: a.n, from: a.from, to: a.to, key: a.key, correct: result.correct, tries: a.tries, reaction: result.reaction, points: outcome.points });
      if (this.style === 'normal') this.selected = null;
    }
    if (this.style === 'normal' && this.over && this.lives > 0 && this.pointsConfig) {
      this.lifeBonus = this.lives * LIFE_BONUS;
      this.points += this.lifeBonus;
    }
    outcome.closes = closes;
    return outcome;
  }

  // ---------- Power-ups (§M8) ----------

  availableKinds() {
    return this.powerupConfig?.KINDS ?? [];
  }

  canUse(kind) {
    if (!this.inventory?.has(kind) || !this.availableKinds().includes(kind) || this.usedThisArrow.has(kind) || this.over) return false;
    if (kind === 'shield') return !this.shieldActive;
    if (kind === 'double' || kind === 'shield') return true;
    return Boolean(this.arrow && !this.arrow.done); // scan, freeze, skip: about the open arrow
  }

  usePowerup(kind) {
    if (!this.canUse(kind)) throw new Error(`Cannot use ${kind} now`);
    this.inventory.use(kind);
    this.usedThisArrow.add(kind);
    this.powerupsUsed[kind] = (this.powerupsUsed[kind] ?? 0) + 1;
    switch (kind) {
      case 'freeze':
        return { kind, seconds: this.powerupConfig.FREEZE_SECONDS };
      case 'scan':
        return { kind, reaction: this.arrow.reactions[0] };
      case 'shield':
        this.shieldActive = true;
        return { kind };
      case 'double':
        this.doubleLeft = this.powerupConfig.DOUBLE_ANSWERS;
        return { kind };
      case 'skip': {
        // Endless: swap A → B for another unused arrow from A, or a fresh start if A has none (§M8).
        this.used.add(this.current.key);
        const from = this.current.from;
        const same = [...this.arrows.values()].filter((a) => a.from === from && !this.used.has(a.key));
        const arrow = same.length ? same[Math.floor(this.rng() * same.length)] : nextEndless(this.arrows, null, this.used, this.rng)?.arrow;
        if (!arrow) return { kind };
        this.used.add(arrow.key);
        this.current = { ...arrow, n: this.step, done: false, tries: 0, newChain: !same.length };
        return { kind, arrow: this.current };
      }
      default:
        return { kind };
    }
  }

  summary() {
    const done = this.style === 'normal' ? [...this.state.values()] : this.history;
    const correct = this.history.filter((h) => h.correct).length;
    return {
      style: this.style,
      score: correct,
      total: this.style === 'normal' ? NORMAL_ARROWS : this.history.length,
      chainLength: correct,
      points: this.points,
      lifeBonus: this.lifeBonus,
      livesLeft: Math.max(0, this.lives),
      bestStreak: this.bestStreak,
      bestCombo: this.bestCombo,
      powerupsUsed: this.powerupsUsed,
      accuracy: done.length ? Math.round((100 * correct) / Math.max(1, this.history.length)) : 0,
      unsolved: this.style === 'normal' ? [...this.state.values()].filter((a) => !a.done) : this.history.filter((h) => !h.correct),
    };
  }
}
