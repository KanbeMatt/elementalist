// Countdown for one question. Calls onTick(remainingMs, fraction, frozen) every frame.
// freeze(ms) stops the countdown for a while (Freeze power-up, SPEC §D4).

export function createTimer({ seconds, onTick, onExpire }) {
  let totalMs = seconds * 1000;
  let start = 0; // pushed forward while frozen, so frozen time doesn't count
  let last = 0;
  let frozenUntil = 0;
  let frame = 0;
  let running = false;

  function loop(now) {
    if (!running) return;
    const frozen = now < frozenUntil;
    if (frozen) start += now - last;
    last = now;
    const left = Math.max(0, totalMs - (now - start));
    onTick(left, left / totalMs, frozen);
    if (left === 0) {
      running = false;
      onExpire();
      return;
    }
    frame = requestAnimationFrame(loop);
  }

  return {
    get totalMs() {
      return totalMs;
    },
    /** Starts the countdown; `newSeconds` changes the length (questions can have different times). */
    start(newSeconds) {
      if (newSeconds) totalMs = newSeconds * 1000;
      this.stop();
      running = true;
      start = performance.now();
      last = start;
      frozenUntil = 0;
      onTick(totalMs, 1, false);
      frame = requestAnimationFrame(loop);
    },
    stop() {
      running = false;
      cancelAnimationFrame(frame);
    },
    freeze(ms) {
      frozenUntil = Math.max(frozenUntil, performance.now()) + ms;
    },
    /** Milliseconds left right now (for the speed bonus). */
    timeLeft() {
      return Math.max(0, totalMs - (performance.now() - start));
    },
    get running() {
      return running;
    },
  };
}
