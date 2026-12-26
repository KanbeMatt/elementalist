// Saved progress: best scores, missed items, language (SPEC §6).
// `storage` is anything with getItem/setItem (localStorage in the browser, a Map-backed stub in tests).

const STORAGE_KEY = 'elementalist.progress.v1';

const empty = () => ({ best: {}, missed: {}, language: null, settings: null, sound: null, notebook: [], motion: null, exams: {} });

/** Best scores are kept per mode + difficulty + length (+ categories, + power-ups off). */
export function bestKey({ mode, difficulty, length, optionsKey, powerupsOff, untimed }) {
  return `${mode}:${difficulty}:${length}${optionsKey ? `:${optionsKey}` : ''}${powerupsOff ? ':nopw' : ''}${untimed ? ':untimed' : ''}`;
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

    /**
     * Records a finished round (SPEC §D2): best points first, best correct answers as a second record.
     * Returns { points, correct }: whether each is a new best worth celebrating.
     */
    recordRound(settings, summary, modeImpl) {
      for (const q of summary.correct) delete data.missed[modeImpl.itemKey(q)];
      for (const q of summary.stillWrong) data.missed[modeImpl.itemKey(q)] = true;

      const key = bestKey(settings);
      const prev = data.best[key] ?? { points: 0, score: 0, total: summary.total };
      const points = summary.points ?? 0;
      const newPoints = points > (prev.points ?? 0);
      const newCorrect = summary.score > (prev.score ?? 0);
      data.best[key] = {
        points: Math.max(points, prev.points ?? 0),
        score: Math.max(summary.score, prev.score ?? 0),
        total: summary.total,
      };
      save();
      return { points: newPoints, correct: newCorrect }; // a first 0 isn't worth celebrating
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

    /** Sound preferences { volume, muted, ticks } (SPEC §I4), or null before the first change. */
    get sound() {
      return data.sound ?? null;
    },

    set sound(value) {
      data.sound = value;
      save();
    },

    /** Motion effects in the lab: true, false, or null to follow the computer's own setting. */
    get motion() {
      return data.motion;
    },

    set motion(value) {
      data.motion = value;
      save();
    },

    /** Mock test marks (SPEC §P5): { best, last: newest first, at most 5 }, or null before the first test. */
    examRecord(id) {
      const record = data.exams?.[id];
      return record?.last.length ? { best: record.best, last: record.last } : null;
    },

    /** The question keys of the last tests, newest first, so a new test can avoid them (SPEC §P9). */
    examSeen(id) {
      return data.exams?.[id]?.seen ?? [];
    },
    addExamSeen(id, keys, keep = 8) {
      const prev = data.exams?.[id] ?? { best: null, last: [] };
      data.exams = { ...data.exams, [id]: { ...prev, seen: [keys, ...(prev.seen ?? [])].slice(0, keep) } };
      save();
    },

    /** Saves a mark out of 10; returns whether it is a new best. */
    recordExam(id, mark) {
      const prev = data.exams?.[id] ?? { best: null, last: [] };
      const newBest = prev.best === null || mark > prev.best;
      data.exams = { ...data.exams, [id]: { ...prev, best: newBest ? mark : prev.best, last: [mark, ...prev.last].slice(0, 5) } };
      save();
      return newBest;
    },

    /** Ids of the reactions found in the lab, oldest first (SPEC §O5). */
    get notebook() {
      return data.notebook;
    },

    /** Adds a reaction; returns whether it is new. */
    addToNotebook(id) {
      if (data.notebook.includes(id)) return false;
      data.notebook = [...data.notebook, id];
      save();
      return true;
    },
  };
}
