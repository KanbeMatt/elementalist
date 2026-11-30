import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elements, en, memoryStorage } from './helpers.js';
import { config } from '../js/config.js';
import { pointsFor, comboFor, speedBonus } from '../js/core/scoring.js';
import { Inventory, earnsReward, grantReward } from '../js/core/powerups.js';
import { Round, PHASES } from '../js/core/round.js';
import { createProgress, bestKey } from '../js/core/progress.js';
import { locateMode } from '../js/core/modes/locate.js';
import { createI18n } from '../js/core/i18n.js';
import { createRng } from '../js/core/random.js';

const P = config.POINTS;
const PU = config.POWERUPS;
const i18n = createI18n(en);
const ctx = { i18n, elements };

const qs = (n, offset = 0) => Array.from({ length: n }, (_, i) => ({ id: `q${i + offset}`, mode: 'locate', variant: 'byName', answer: i + 1 + offset }));
const right = (round) => ({ clicked: round.current().answer });
const WRONG = { clicked: 118 };
const meta = (leftS, totalS) => ({ timeLeftMs: leftS * 1000, totalMs: totalS * 1000 });

function makeRound(opts = {}) {
  return new Round({ mode: locateMode, questions: qs(10), spares: qs(6, 50), ctx, points: P, powerups: PU, rng: createRng(1), ...opts });
}

/** Answers right `n` times with no time left (so speed bonus is 0). */
function streakOf(round, n) {
  for (let i = 0; i < n; i++) {
    round.submit(right(round), meta(0, 20));
    round.next();
  }
}

// ---------- Points (§D2, §D8) ----------

test('points examples from the spec', () => {
  assert.equal(speedBonus(15000, 20000, P), 38);
  assert.deepEqual(pointsFor({ streak: 1, timeLeftMs: 15000, totalMs: 20000 }, P), { points: 138, combo: 1 });
  assert.deepEqual(pointsFor({ streak: 5, timeLeftMs: 10000, totalMs: 30000 }, P), { points: 234, combo: 2 });
  assert.deepEqual(pointsFor({ streak: 10, timeLeftMs: 0, totalMs: 20000 }, P), { points: 300, combo: 3 });
  assert.equal(pointsFor({ streak: 3, timeLeftMs: 10000, totalMs: 20000, retry: true }, P).points, 94);
  assert.deepEqual([1, 2, 3, 4, 5, 9, 10, 20].map((s) => comboFor(s, P)), [1, 1, 1.5, 1.5, 2, 2, 3, 3]);
});

test('round adds up points and resets the streak on a wrong answer', () => {
  const round = makeRound();
  round.submit(right(round), meta(15, 20));
  assert.equal(round.points, 138);
  round.next();
  streakOf(round, 6); // streak 7
  assert.equal(round.streak, 7);
  const before = round.points;
  round.inventory.counts.retry = 0; // no Second chance on offer
  round.submit(WRONG, meta(10, 20));
  assert.equal(round.points, before);
  assert.equal(round.streak, 0);
  assert.equal(round.combo, 1);
});

test('makeover round gives no points and no power-ups', () => {
  const round = makeRound({ questions: qs(2), spares: [] });
  round.inventory.counts.retry = 0;
  round.submit(WRONG, meta(10, 20)); round.next();
  round.submit(right(round), meta(10, 20)); round.next();
  const pts = round.points;
  round.startMakeover();
  assert.equal(round.phase, PHASES.MAKEOVER);
  assert.equal(round.powerupsOn, false);
  assert.equal(round.canUse('freeze'), false);
  round.submit(right(round), meta(20, 20));
  assert.equal(round.points, pts);
});

// ---------- Inventory and rewards (§D3) ----------

test('starting kit and limits', () => {
  const inv = new Inventory(PU);
  assert.equal(inv.count('freeze'), 1);
  assert.equal(inv.count('scan'), 1);
  assert.equal(inv.count('shield'), 0);
  inv.add('shield'); inv.add('shield'); inv.add('shield');
  assert.equal(inv.add('shield'), false);
  assert.equal(inv.count('shield'), 3);
});

test('a full kind is never given as a reward', () => {
  const inv = new Inventory(PU);
  for (const k of PU.KINDS) inv.counts[k] = 3;
  inv.counts.double = 0;
  for (let i = 0; i < 20; i++) {
    inv.counts.double = 0;
    assert.equal(grantReward(inv, createRng(i)), 'double');
  }
  inv.counts.double = 3;
  assert.equal(grantReward(inv, createRng(1)), null);
});

test('streaks of 3, 6, 9 give a power-up', () => {
  assert.deepEqual([1, 2, 3, 4, 6, 9, 10].map((s) => earnsReward(s, PU)), [false, false, true, false, true, true, false]);
  const round = makeRound();
  const total = () => PU.KINDS.reduce((n, k) => n + round.inventory.count(k), 0);
  const start = total();
  streakOf(round, 9);
  assert.equal(total(), start + 3);
  assert.equal(round.results.main.filter((r) => r.reward).length, 3);
});

// ---------- Each power-up (§D4) ----------

test('shield keeps the streak; the answer still counts as wrong', () => {
  const round = makeRound();
  streakOf(round, 7);
  round.inventory.add('shield');
  round.inventory.counts.retry = 0;
  round.usePowerup('shield');
  round.submit(WRONG, meta(10, 20));
  assert.equal(round.streak, 7);
  assert.equal(round.entry.shielded, true);
  assert.equal(round.entry.result.correct, false);
  round.next();
  // used up: the next wrong answer breaks the streak
  round.submit(WRONG, meta(10, 20));
  assert.equal(round.streak, 0);
  assert.equal(round.wrongMain().length, 2);
});

test('second chance: correct retry counts as correct with half points', () => {
  const round = makeRound();
  streakOf(round, 2);
  round.inventory.add('retry');
  const first = round.submit(WRONG, meta(15, 20));
  assert.equal(first.correct, false);
  assert.equal(round.awaitingRetry, true);
  assert.equal(round.answered, false);
  const before = round.points;
  const second = round.retry(right(round), meta(10, 20));
  assert.equal(second.correct, true);
  assert.equal(round.points - before, 94);
  assert.equal(round.streak, 3);
  assert.equal(round.score, 3);
  assert.equal(round.powerupsUsed.retry, 1); // (count may be back up: streak 3 also earns a reward)
});

test('second chance can be declined, and is not offered on a timeout', () => {
  const round = makeRound();
  round.inventory.add('retry');
  round.submit(WRONG, meta(10, 20));
  round.declineRetry();
  assert.equal(round.answered, true);
  assert.equal(round.inventory.count('retry'), 1);
  round.next();
  round.submit({ timeout: true }, meta(0, 20));
  assert.equal(round.awaitingRetry, false);
});

test('double: next 3 correct answers score ×2', () => {
  const round = makeRound();
  round.inventory.add('double');
  round.usePowerup('double');
  const got = [];
  for (let i = 0; i < 4; i++) {
    const before = round.points;
    round.submit(right(round), meta(0, 20));
    got.push(round.points - before);
    round.next();
  }
  assert.deepEqual(got, [200, 200, 300, 150]); // streak 3 → ×1.5 combo, ×2 double; 4th back to normal
});

test('skip swaps the question, keeps the count and the streak', () => {
  const round = makeRound();
  streakOf(round, 3);
  round.inventory.add('skip');
  const old = round.current();
  const { question } = round.usePowerup('skip');
  assert.notEqual(question.id, old.id);
  assert.equal(round.current().id, question.id);
  assert.equal(round.mainQuestions.length, 10);
  assert.equal(round.streak, 3);
  assert.ok(!round.mainQuestions.includes(old));
});

test('skip is not available without spare questions ("All" length)', () => {
  const round = makeRound({ spares: [] });
  round.inventory.add('skip');
  assert.equal(round.availableKinds().includes('skip'), false);
  assert.equal(round.canUse('skip'), false);
});

test('each kind once per question, before answering', () => {
  const round = makeRound();
  round.inventory.add('freeze');
  assert.deepEqual(round.usePowerup('freeze'), { kind: 'freeze', seconds: PU.FREEZE_SECONDS });
  assert.equal(round.canUse('freeze'), false, 'once per question');
  round.submit(right(round), meta(5, 20));
  assert.equal(round.canUse('scan'), false, 'not after answering');
  round.next();
  assert.equal(round.canUse('freeze'), true, 'new question');
});

test('scan lights up the answer\'s period (§D5)', () => {
  const round = makeRound({ questions: [{ id: 'fe', mode: 'locate', variant: 'byName', answer: 26 }] });
  assert.deepEqual(round.usePowerup('scan').hint, { kind: 'row', period: 4, fRow: null });
  const ce = makeRound({ questions: [{ id: 'ce', mode: 'locate', variant: 'byName', answer: 58 }] });
  assert.deepEqual(ce.usePowerup('scan').hint, { kind: 'row', period: 6, fRow: 'lanthanide' });
});

// ---------- Switched off (§D6) and best scores (§D2) ----------

test('power-ups switched off: no inventory, no rewards, points still count', () => {
  const round = makeRound({ powerups: null });
  assert.equal(round.powerupsOn, false);
  assert.deepEqual(round.availableKinds(), []);
  streakOf(round, 3);
  assert.equal(round.results.main.some((r) => r.reward), false);
  assert.ok(round.points > 0);
  assert.notEqual(bestKey({ mode: 'locate', difficulty: 'easy', length: 10, powerupsOff: true }),
    bestKey({ mode: 'locate', difficulty: 'easy', length: 10 }));
});

test('best points first, best correct answers kept as a second record', () => {
  const progress = createProgress(memoryStorage());
  const settings = { mode: 'locate', difficulty: 'easy', length: 10 };
  const base = { total: 10, correct: [], stillWrong: [] };
  assert.deepEqual(progress.recordRound(settings, { ...base, score: 6, points: 900 }, locateMode), { points: true, correct: true });
  assert.deepEqual(progress.recordRound(settings, { ...base, score: 8, points: 850 }, locateMode), { points: false, correct: true });
  assert.deepEqual(progress.recordRound(settings, { ...base, score: 5, points: 1200 }, locateMode), { points: true, correct: false });
  assert.deepEqual(progress.getBest(settings), { points: 1200, score: 8, total: 10 });
});
