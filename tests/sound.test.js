// Sound (SPEC Part I, acceptance examples §I6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../js/config.js';
import { soundsFor, tickFor } from '../js/core/sfx.js';
import { createSound } from '../js/ui/sound.js';
import { SOUNDS } from '../js/ui/sounds.js';
import { createProgress } from '../js/core/progress.js';
import { memoryStorage } from './helpers.js';

const P = config.POINTS;
const names = (list) => list.map((s) => s.name);

/** Records what would be played instead of making sound. */
function fakeContext() {
  const param = () => ({ value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect() {}, gain: param(), frequency: param(), start() { ctx.started++; }, stop() {} });
  const ctx = {
    started: 0,
    currentTime: 0,
    sampleRate: 8000,
    destination: {},
    state: 'running',
    createGain: () => { const n = node(); ctx.gains.push(n); return n; },
    createOscillator: node,
    createBufferSource: node,
    createBiquadFilter: node,
    createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    gains: [],
  };
  return ctx;
}

test('which sounds an answer makes (§I3)', () => {
  const correct = (streak, extra = {}) => soundsFor({ result: { correct: true }, ...extra }, { streak, pointsConfig: P });
  assert.deepEqual(correct(1, { combo: 1 }), [{ name: 'correct', params: { step: 1 } }]);
  assert.deepEqual(names(correct(3, { combo: 1.5, reward: 'shield' })), ['combo', 'reward']);
  assert.equal(correct(3, { combo: 1.5 })[0].params.level, 1);
  assert.equal(correct(5, { combo: 2 })[0].params.level, 2);
  assert.equal(correct(10, { combo: 3 })[0].params.level, 3);
  assert.deepEqual(correct(4, { combo: 1.5 }), [{ name: 'correct', params: { step: 4 } }]);
  assert.deepEqual(names(soundsFor({ result: { correct: false } })), ['wrong']);
  assert.deepEqual(names(soundsFor({ result: { correct: false, timeout: true } })), ['timeout']);
  assert.deepEqual(names(soundsFor({ result: { correct: false }, shielded: true })), ['wrong', 'shieldSave']);
  // Makeover: no streak, no combo.
  assert.deepEqual(soundsFor({ result: { correct: true } }, { streak: 0 }), [{ name: 'correct', params: { step: 1 } }]);
});

test('the correct sound rises with the streak', () => {
  const pitch = (step) => SOUNDS.correct({ step })[0].f;
  assert.ok(pitch(4) > pitch(1));
  assert.ok(pitch(10) > pitch(4));
  assert.equal(pitch(15), pitch(10), 'stops rising after streak 10');
});

test('countdown ticks: last 5 seconds, once per second, none while frozen', () => {
  assert.equal(tickFor(6000, null), null);
  assert.deepEqual(tickFor(5000, null), { second: 5, last: false });
  assert.equal(tickFor(4500, 5), null, 'same second only once');
  assert.deepEqual(tickFor(900, 2), { second: 1, last: true });
  assert.equal(tickFor(3000, null, { frozen: true }), null);
});

test('engine: nothing before unlock, muted plays nothing, volume sets the master gain', () => {
  const ctx = fakeContext();
  const sound = createSound({ createContext: () => ctx, ...config.SOUND });
  assert.equal(sound.play('wrong'), 0, 'browsers need a click first');
  sound.unlock();
  assert.equal(ctx.gains[0].gain.value, 0.6, 'on at 60% by default (§I8)');
  assert.equal(sound.play('wrong'), SOUNDS.wrong.length);
  assert.ok(ctx.started > 0);
  sound.setMuted(true);
  const before = ctx.started;
  assert.equal(sound.play('correct', { step: 2 }), 0);
  assert.equal(ctx.started, before);
  sound.setMuted(false);
  sound.setVolume(30);
  assert.equal(ctx.gains[0].gain.value, 0.3);
  sound.setTicks(false);
  assert.equal(sound.play('tick'), 0);
  assert.equal(sound.play('no-such-sound'), 0);
});

test('every sound can be scheduled', () => {
  const ctx = fakeContext();
  const sound = createSound({ createContext: () => ctx });
  sound.unlock();
  for (const name of Object.keys(SOUNDS)) assert.ok(sound.play(name, { step: 3, level: 2 }) > 0, name);
  for (const kind of config.POWERUPS.KINDS) assert.ok(SOUNDS[`power.${kind}`], `power.${kind}`);
});

test('sound preferences are saved', () => {
  const progress = createProgress(memoryStorage());
  assert.equal(progress.sound, null);
  progress.sound = { volume: 30, muted: true, ticks: false };
  assert.deepEqual(progress.sound, { volume: 30, muted: true, ticks: false });
});
