// Power-up inventory and earning rules (SPEC §D3). Pure.

export class Inventory {
  constructor(settings) {
    this.settings = settings;
    this.counts = Object.fromEntries(settings.KINDS.map((k) => [k, settings.START_KIT[k] ?? 0]));
  }

  count(kind) {
    return this.counts[kind] ?? 0;
  }

  has(kind) {
    return this.count(kind) > 0;
  }

  use(kind) {
    if (!this.has(kind)) throw new Error(`No ${kind} left`);
    this.counts[kind]--;
  }

  /** Adds one, unless that kind is full. Returns whether it was added. */
  add(kind) {
    if (this.count(kind) >= this.settings.MAX_PER_KIND) return false;
    this.counts[kind]++;
    return true;
  }

  /** Kinds that still have room. */
  notFull(kinds = this.settings.KINDS) {
    return kinds.filter((k) => this.count(k) < this.settings.MAX_PER_KIND);
  }
}

/** True when a streak earns a reward (every N in a row). */
export function earnsReward(streak, settings) {
  return streak > 0 && streak % settings.REWARD_EVERY_STREAK === 0;
}

/**
 * Picks a random kind that isn't full and adds it. Returns the kind, or null when everything is full.
 * `available` limits the choice (e.g. no Skip when there are no spare questions).
 */
export function grantReward(inventory, rng = Math.random, available = inventory.settings.KINDS) {
  const choices = inventory.notFull(available);
  if (!choices.length) return null;
  const kind = choices[Math.floor(rng() * choices.length)];
  inventory.add(kind);
  return kind;
}

/** Untimed play (SPEC §L3): Freeze does nothing without a timer, so it is neither in the kit nor given as a reward. */
export function withoutTimer(settings) {
  const { freeze, ...kit } = settings.START_KIT;
  return { ...settings, KINDS: settings.KINDS.filter((k) => k !== 'freeze'), START_KIT: kit };
}
