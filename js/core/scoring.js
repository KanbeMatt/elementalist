// Points, combo and speed bonus (SPEC §D2). Pure.

/** Combo multiplier for a streak (the streak includes the current answer). */
export function comboFor(streak, points) {
  for (const [minStreak, multiplier] of points.COMBO) {
    if (streak >= minStreak) return multiplier;
  }
  return 1;
}

export function speedBonus(timeLeftMs, totalMs, points) {
  if (!totalMs || timeLeftMs == null) return 0;
  const fraction = Math.min(1, Math.max(0, timeLeftMs / totalMs));
  return Math.round(points.SPEED_BONUS_MAX * fraction);
}

/**
 * Points for one correct answer.
 * @param {object} o
 * @param {number} o.streak       streak including this answer
 * @param {number} o.timeLeftMs
 * @param {number} o.totalMs
 * @param {boolean} [o.retry]     answered with Second chance
 * @param {boolean} [o.double]    Double active
 */
export function pointsFor({ streak, timeLeftMs, totalMs, retry = false, double = false }, points) {
  const combo = comboFor(streak, points);
  let p = (points.BASE + speedBonus(timeLeftMs, totalMs, points)) * combo;
  if (retry) p *= points.RETRY_FACTOR;
  if (double) p *= points.DOUBLE_FACTOR;
  return { points: Math.round(p), combo };
}
