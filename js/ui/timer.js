// Countdown for one question. Calls onTick(remainingMs, fraction) every frame.

export function createTimer({ seconds, onTick, onExpire }) {
  const totalMs = seconds * 1000;
  let start = 0;
  let frame = 0;
  let running = false;

  function loop(now) {
    if (!running) return;
    const remaining = Math.max(0, totalMs - (now - start));
    onTick(remaining, remaining / totalMs);
    if (remaining === 0) {
      running = false;
      onExpire();
      return;
    }
    frame = requestAnimationFrame(loop);
  }

  return {
    start() {
      this.stop();
      running = true;
      start = performance.now();
      onTick(totalMs, 1);
      frame = requestAnimationFrame(loop);
    },
    stop() {
      running = false;
      cancelAnimationFrame(frame);
    },
  };
}
