// Which sounds an answer makes (SPEC §I3). Pure, so it can be tested; the UI just plays the list.
import { comboFor } from './scoring.js';

const COMBO_LEVELS_FROM = 1; // combo 1 = no combo

/**
 * @param entry   the finished answer from the round ({ result, combo, reward, shielded })
 * @param o.streak       the streak after this answer (main round), or 0 in the makeover
 * @param o.pointsConfig config.POINTS, or null when points are off
 * @returns Array<{ name, params? }>
 */
export function soundsFor(entry, { streak = 0, pointsConfig = null } = {}) {
  const { result } = entry;
  const out = [];
  if (result.correct) {
    const combo = entry.combo ?? 1;
    const before = pointsConfig && streak > 0 ? comboFor(streak - 1, pointsConfig) : 1;
    if (pointsConfig && combo > before && combo > COMBO_LEVELS_FROM) {
      // ×1.5 → level 1, ×2 → level 2, ×3 → level 3
      const level = [...pointsConfig.COMBO].reverse().findIndex(([, x]) => x === combo) + 1;
      out.push({ name: 'combo', params: { level } });
    } else {
      out.push({ name: 'correct', params: { step: Math.max(1, Math.min(streak, 10)) } });
    }
    if (entry.reward) out.push({ name: 'reward' });
    return out;
  }
  out.push({ name: result.timeout ? 'timeout' : 'wrong' });
  if (entry.shielded) out.push({ name: 'shieldSave' });
  return out;
}

/** Countdown ticks (SPEC §I3): one per whole second in the last 5, none while frozen. Returns the tick to play, or null. */
export function tickFor(msLeft, lastTicked, { frozen = false, from = 5 } = {}) {
  if (frozen || msLeft <= 0) return null;
  const second = Math.ceil(msLeft / 1000);
  if (second > from || second === lastTicked) return null;
  return { second, last: second === 1 };
}
