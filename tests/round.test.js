import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Round, PHASES } from '../js/core/round.js';
import { createProgress } from '../js/core/progress.js';
import { locateMode } from '../js/core/modes/locate.js';
import { createRng } from '../js/core/random.js';
import { memoryStorage } from './helpers.js';

const questions = (n) => Array.from({ length: n }, (_, i) => ({ id: `q${i}`, mode: 'locate', variant: 'byName', answer: i + 1 }));

function play(round, answerFn) {
  while (round.inProgress) {
    const q = round.current();
    round.submit(answerFn(q));
    round.next();
  }
}

test('10 questions, 7 right → 7/10 and makeover offers the 3 wrong ones', () => {
  const round = new Round({ mode: locateMode, questions: questions(10), rng: createRng(1) });
  play(round, (q) => (q.answer <= 7 ? { clicked: q.answer } : { clicked: 99 }));
  assert.equal(round.phase, PHASES.MAIN_RESULTS);
  assert.equal(round.score, 7);
  assert.deepEqual(round.wrongMain().map((q) => q.answer), [8, 9, 10]);
});

test('timeout counts as wrong and goes to makeover', () => {
  const round = new Round({ mode: locateMode, questions: questions(2) });
  round.submit({ timeout: true });
  round.next();
  round.submit({ clicked: 2 });
  round.next();
  assert.equal(round.phase, PHASES.MAIN_RESULTS);
  assert.deepEqual(round.wrongMain().map((q) => q.answer), [1]);
});

test('makeover: fixing 2 of 3 keeps the main score', () => {
  const round = new Round({ mode: locateMode, questions: questions(10), rng: createRng(3) });
  play(round, (q) => (q.answer <= 7 ? { clicked: q.answer } : { clicked: 99 }));
  round.startMakeover();
  assert.equal(round.phase, PHASES.MAKEOVER);
  assert.equal(round.questions.length, 3);
  play(round, (q) => (q.answer === 10 ? { clicked: 99 } : { clicked: q.answer }));
  assert.equal(round.phase, PHASES.DONE);
  const s = round.summary();
  assert.equal(s.score, 7);
  assert.equal(s.total, 10);
  assert.equal(s.accuracy, 70);
  assert.deepEqual(s.makeover, { fixed: 2, total: 3 });
  assert.deepEqual(s.stillWrong.map((q) => q.answer), [10]);
  assert.equal(s.correct.length, 9);
});

test('all right → no makeover', () => {
  const round = new Round({ mode: locateMode, questions: questions(5) });
  play(round, (q) => ({ clicked: q.answer }));
  assert.equal(round.phase, PHASES.DONE);
  assert.equal(round.summary().makeover, null);
  assert.equal(round.bestStreak, 5);
});

test('skipping makeover keeps all wrong ones as still wrong', () => {
  const round = new Round({ mode: locateMode, questions: questions(4) });
  play(round, (q) => ({ clicked: q.answer % 2 ? q.answer : 99 }));
  round.skipMakeover();
  assert.equal(round.phase, PHASES.DONE);
  assert.deepEqual(round.summary().stillWrong.map((q) => q.answer), [2, 4]);
});

test('streak resets on a wrong answer; makeover does not change streaks', () => {
  const round = new Round({ mode: locateMode, questions: questions(6) });
  play(round, (q) => ({ clicked: q.answer === 3 ? 99 : q.answer }));
  assert.equal(round.bestStreak, 3);
  assert.equal(round.streak, 3);
});

test('cannot answer twice or skip ahead', () => {
  const round = new Round({ mode: locateMode, questions: questions(2) });
  assert.throws(() => round.next());
  round.submit({ clicked: 1 });
  assert.throws(() => round.submit({ clicked: 1 }));
});

test('progress: best score, missed items and language are saved', () => {
  const storage = memoryStorage();
  const settings = { mode: 'locate', difficulty: 'easy', length: 10 };
  const progress = createProgress(storage, { missedWeight: 3 });
  const round = new Round({ mode: locateMode, questions: questions(10) });
  play(round, (q) => ({ clicked: q.answer <= 8 ? q.answer : 99 }));
  round.skipMakeover();

  assert.deepEqual(progress.recordRound(settings, round.summary(), locateMode), { points: false, correct: true });
  assert.equal(progress.weightOf('locate:9'), 3);
  assert.equal(progress.weightOf('locate:1'), 1);
  assert.equal(progress.missedCount('locate'), 2);
  progress.language = 'en';
  progress.settings = { ...settings, options: { locate: { byNumber: true } } };

  const reloaded = createProgress(storage, { missedWeight: 3 });
  assert.deepEqual(reloaded.getBest(settings), { points: 0, score: 8, total: 10 });
  assert.equal(reloaded.language, 'en');
  assert.deepEqual(reloaded.settings.options, { locate: { byNumber: true } });

  // A later round that gets 9 right clears it from the missed list; a lower score is not a new best.
  const r2 = new Round({ mode: locateMode, questions: questions(10) });
  play(r2, (q) => ({ clicked: q.answer <= 5 || q.answer === 9 ? q.answer : 99 }));
  r2.skipMakeover();
  assert.deepEqual(reloaded.recordRound(settings, r2.summary(), locateMode), { points: false, correct: false });
  assert.equal(reloaded.weightOf('locate:9'), 1);
  assert.equal(reloaded.weightOf('locate:6'), 3);
});

test('progress survives broken storage', () => {
  const broken = { getItem: () => '{not json', setItem: () => { throw new Error('full'); } };
  const progress = createProgress(broken);
  assert.equal(progress.getBest({ mode: 'locate', difficulty: 'easy', length: 10 }), null);
  progress.language = 'en';
});
