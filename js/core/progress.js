// Saved progress: best scores, missed items, language (SPEC §6).
// `storage` is anything with getItem/setItem (localStorage in the browser, a Map-backed stub in tests).

const STORAGE_KEY = 'elementalist.progress.v1';

const empty = () => ({ best: {}, missed: {}, language: null, settings: null });

export function bestKey({ mode, difficulty, length, optionsKey }) {
  return `${mode}:${difficulty}:${length}${optionsKey ? `:${optionsKey}` : ''}`;
}

export function createProgress(storage, { missedWeight = 3 } = {}) {
  let data = load();

  function load() {
    try {
      const raw = storage?.getItem(STORAGE_KEY);
      return raw ? { ...empty(), ...JSON.parse(raw) } : empty();
    } catch {
      return empty();
    }
  }

  function save() {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Storage full or blocked (private mode): progress just isn't kept.
    }
  }

  return {
    getBest(settings) {
      return data.best[bestKey(settings)] ?? null;
    },

    weightOf(itemKey) {
      return data.missed[itemKey] ? missedWeight : 1;
    },

    missedCount(mode) {
      return Object.keys(data.missed).filter((k) => k.startsWith(`${mode}:`)).length;
    },

    /** Records a finished round. Returns true if it is a new best score. */
    recordRound(settings, summary, modeImpl) {
      for (const q of summary.correct) delete data.missed[modeImpl.itemKey(q)];
      for (const q of summary.stillWrong) data.missed[modeImpl.itemKey(q)] = true;

      const key = bestKey(settings);
      const prev = data.best[key];
      const improved = !prev || summary.score > prev.score;
      if (improved) data.best[key] = { score: summary.score, total: summary.total };
      save();
      return improved && summary.score > 0; // a first 0/10 isn't worth celebrating
    },

    get language() {
      return data.language;
    },

    set language(lang) {
      data.language = lang;
      save();
    },

    /** Last used setup (mode, difficulty, length, question-type options). */
    get settings() {
      return data.settings;
    },

    set settings(value) {
      data.settings = value;
      save();
    },
  };
}
