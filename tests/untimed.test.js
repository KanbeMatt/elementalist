// Untimed play (SPEC Part L).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elements, en, memoryStorage } from './helpers.js';
import { config } from '../js/config.js';
import { pointsFor } from '../js/core/scoring.js';
import { Inventory, withoutTimer, grantReward } from '../js/core/powerups.js';
import { Round } from '../js/core/round.js';
import { bestKey, createProgress } from '../js/core/progress.js';
import { locateMode } from '../js/core/modes/locate.js';
import { createI18n } from '../js/core/i18n.js';
import { createRng } from '../js/core/random.js';

const ctx = { i18n: createI18n(en), elements };
const qs = (n) => Array.from({ length: n }, (_, i) => ({ id: `q${i}`, mode: 'locate', variant: 'byName', answer: i + 1 }));
const UNTIMED = { timeLeftMs: null, totalMs: null };

test('no speed bonus without a timer (§L4)', () => {
  assert.deepEqual(pointsFor({ streak: 1, ...UNTIMED }, config.POINTS), { points: 100, combo: 1 });
  assert.equal(pointsFor({ streak: 5, ...UNTIMED }, config.POINTS).points, 200, 'combo still counts');
  const round = new Round({ mode: locateMode, questions: qs(3), ctx, points: config.POINTS, powerups: config.POWERUPS, rng: createRng(1) });
  round.submit({ clicked: 1 }, UNTIMED);
  assert.equal(round.points, 100);
});

test('Freeze is not offered when untimed (§L3)', () => {
  const pu = withoutTimer(config.POWERUPS);
  assert.ok(!pu.KINDS.includes('freeze'));
  const inv = new Inventory(pu);
  assert.equal(inv.count('freeze'), 0, 'not in the starting kit');
  assert.equal(inv.count('scan'), 1);
  for (let seed = 0; seed < 30; seed++) assert.notEqual(grantReward(new Inventory(pu), createRng(seed), pu.KINDS), 'freeze');
  const round = new Round({ mode: locateMode, questions: qs(3), ctx, points: config.POINTS, powerups: pu, rng: createRng(1) });
  assert.ok(!round.availableKinds().includes('freeze'));
  assert.equal(round.canUse('freeze'), false);
  assert.ok(config.POWERUPS.KINDS.includes('freeze'), 'the shared config is unchanged');
});

test('untimed rounds keep separate best scores (§L4)', () => {
  const timed = { mode: 'locate', difficulty: 'easy', length: 10 };
  const untimed = { ...timed, untimed: true };
  assert.notEqual(bestKey(timed), bestKey(untimed));
  assert.match(bestKey(untimed), /:untimed$/);
  const progress = createProgress(memoryStorage());
  const summary = { total: 10, score: 9, points: 1500, correct: [], stillWrong: [] };
  progress.recordRound(untimed, summary, locateMode);
  assert.equal(progress.getBest(timed), null, 'an untimed record never counts as a timed one');
  assert.equal(progress.getBest(untimed).points, 1500);
});
