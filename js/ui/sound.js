// Sound effects, synthesized with the Web Audio API (SPEC Part I). No audio files.
// Browsers only allow sound after the first click or key press, so the audio context is made then (unlock()).
import { SOUNDS } from './sounds.js';

const ATTACK = 0.005;

/**
 * @param o.createContext  () => AudioContext; injectable for tests
 * @param o.volume 0–100, o.muted, o.ticks  saved preferences
 */
export function createSound({ createContext = defaultContext, volume = 60, muted = false, ticks = true, sounds = SOUNDS } = {}) {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  const state = { volume, muted, ticks };

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume?.();
      return;
    }
    ctx = createContext();
    if (!ctx) return;
    master = ctx.createGain();
    master.gain.value = state.volume / 100;
    master.connect(ctx.destination);
  }

  function noise() {
    if (!noiseBuffer) {
      noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return noiseBuffer;
  }

  /** One tone or noise burst with a short attack and an exponential fade. */
  function schedule(tone, now) {
    const start = now + tone.t;
    const end = start + tone.d;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(tone.v, start + ATTACK);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.connect(master);

    let source;
    if (tone.noise) {
      source = ctx.createBufferSource();
      source.buffer = noise();
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(tone.filter, start);
      if (tone.filterTo) filter.frequency.exponentialRampToValueAtTime(tone.filterTo, end);
      source.connect(filter);
      filter.connect(gain);
    } else {
      source = ctx.createOscillator();
      source.type = tone.wave ?? 'sine';
      source.frequency.setValueAtTime(tone.f, start);
      if (tone.to) source.frequency.exponentialRampToValueAtTime(tone.to, end);
      source.connect(gain);
    }
    source.start(start);
    source.stop(end + 0.02);
  }

  return {
    unlock,

    /** Plays a sound by name; params go to sounds that depend on them (streak step, combo level). Returns tones scheduled. */
    play(name, params = {}) {
      if (state.muted || !ctx || !master) return 0;
      if (name === 'tick' && !state.ticks) return 0;
      const def = sounds[name];
      if (!def) return 0;
      const tones = typeof def === 'function' ? def(params) : def;
      const now = ctx.currentTime + 0.01;
      tones.forEach((tone) => schedule(tone, now));
      return tones.length;
    },

    get muted() {
      return state.muted;
    },
    setMuted(value) {
      state.muted = Boolean(value);
    },

    get volume() {
      return state.volume;
    },
    /** 0–100 */
    setVolume(value) {
      state.volume = Math.max(0, Math.min(100, Number(value)));
      if (master) master.gain.value = state.volume / 100;
    },

    get ticks() {
      return state.ticks;
    },
    setTicks(value) {
      state.ticks = Boolean(value);
    },

    /** For saving: { volume, muted, ticks }. */
    get prefs() {
      return { ...state };
    },
  };
}

function defaultContext() {
  const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  return Ctx ? new Ctx() : null;
}
