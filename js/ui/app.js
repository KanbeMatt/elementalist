// App controller: setup → play → results screens.
import { config } from '../config.js';
import { createI18n } from '../core/i18n.js';
import { createProgress } from '../core/progress.js';
import { MODES, getMode } from '../core/modes/index.js';
import { DIFFICULTIES } from '../core/pools.js';
import { Round, PHASES } from '../core/round.js';
import { buildChem } from '../core/chem/chem.js';
import { h, clear } from './dom.js';
import { createTableView } from './tableView.js';
import { createAnswerBox } from './answerBox.js';
import { renderFeedbackLines } from './feedbackView.js';
import { createTimer } from './timer.js';

const app = {
  elements: [],
  chem: null,
  i18n: null,
  fallbackLocale: null,
  progress: null,
  settings: {
    mode: config.DEFAULT_MODE,
    difficulty: config.DEFAULT_DIFFICULTY,
    length: config.DEFAULT_ROUND_LENGTH,
    options: {}, // per mode: { locate: { byMass: true, byNumber: false }, compounds: { 'cat.oxide': true, … } }
  },
  round: null,
  found: new Set(), // Locate: elements answered correctly this round (stay visible)
  play: null, // per-screen handles while playing
};

const main = () => document.getElementById('app');
const t = (key, params) => app.i18n.t(key, params);

/** Everything modes need besides the question itself. */
function ctx() {
  const numberBySymbol = new Map(app.elements.map((e) => [e.symbol, e.number]));
  return {
    i18n: app.i18n,
    elements: app.elements,
    chem: app.chem,
    elementName: (symbol) => app.i18n.elementName(numberBySymbol.get(symbol)),
  };
}

/** The setup switches for a mode: its defaults overridden by what the player chose. */
function modeOptions(mode) {
  const defaults = Object.fromEntries((mode.options ?? []).map((o) => [o.id, o.default]));
  return { ...defaults, ...app.settings.options[mode.id] };
}

/** Best scores are kept per mode + difficulty + length (+ category choice for grouped modes). */
function bestSettings(mode) {
  const s = { mode: mode.id, difficulty: app.settings.difficulty, length: app.settings.length };
  if (mode.options?.some((o) => o.group)) {
    const opts = modeOptions(mode);
    s.optionsKey = Object.keys(opts).filter((k) => opts[k]).sort().join(',');
  }
  return s;
}

async function loadJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return res.json();
}

async function setLanguage(lang) {
  const locale = lang === 'en' ? app.fallbackLocale : await loadJson(`locales/${lang}.json`);
  app.i18n = createI18n(locale, app.fallbackLocale);
  app.progress.language = lang;
  document.documentElement.lang = lang;
  renderHeader();
}

// ---------- Header ----------

function renderHeader() {
  document.title = t('app.title');
  const header = clear(document.getElementById('header'));
  const select = h('select', {
    id: 'language',
    disabled: Boolean(app.round), // language can't change mid-round
    onchange: async (e) => {
      await setLanguage(e.target.value);
      renderSetup();
    },
  }, config.LANGUAGES.map((l) => h('option', { value: l, selected: l === app.i18n.locale }, t(`lang.${l}`))));
  header.append(
    h('div', { class: 'brand' }, h('h1', {}, t('app.title')), h('p', { class: 'tagline' }, t('app.tagline'))),
    h('label', { class: 'lang' }, h('span', {}, t('header.language')), select),
  );
}

// ---------- Setup ----------

function optionGroup(label, options, current, onPick) {
  return h('fieldset', { class: 'options' },
    h('legend', {}, label),
    h('div', { class: 'option-row' }, options.map((o) =>
      h('button', {
        type: 'button',
        class: 'option',
        'aria-pressed': String(o.value === current),
        onclick: () => onPick(o.value),
      }, h('span', { class: 'option-title' }, o.title), o.desc && h('span', { class: 'option-desc' }, o.desc)))));
}

/** Checkbox groups for a mode's switches, with "select all" for bigger groups (SPEC §B2). */
function switchGroups(mode, opts, setOptions) {
  const groups = new Map();
  for (const o of mode.options ?? []) {
    const g = o.group ?? 'questionTypes';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(o);
  }
  const visible = mode.visibleGroups?.(opts) ?? [...groups.keys()];
  return visible.filter((g) => groups.has(g)).map((g) => {
    const list = groups.get(g);
    const free = list.filter((o) => !o.locked);
    const allOn = free.every((o) => opts[o.id]);
    return h('fieldset', { class: 'options' },
      h('legend', {}, t(`setup.group.${g}`),
        free.length > 2 && h('label', { class: 'select-all' },
          h('input', {
            type: 'checkbox',
            checked: allOn,
            onchange: (e) => setOptions(Object.fromEntries(free.map((o) => [o.id, e.target.checked]))),
          }), t('setup.selectAll'))),
      h('div', { class: 'toggle-row' },
        list.map((o) => h('label', { class: 'toggle' },
          h('input', {
            type: 'checkbox',
            checked: Boolean(o.locked || opts[o.id]),
            disabled: Boolean(o.locked),
            onchange: (e) => setOptions({ [o.id]: e.target.checked }),
          }),
          h('span', {}, h('span', { class: 'option-title' }, t(`mode.${mode.id}.option.${o.id}`)),
            h('span', { class: 'option-desc' }, t(`mode.${mode.id}.option.${o.id}.desc`)))))));
  });
}

function renderSetup() {
  app.round = null;
  renderHeader();
  const s = app.settings;
  const mode = getMode(s.mode);
  const difficulties = mode.difficulties ?? DIFFICULTIES;
  if (!difficulties.includes(s.difficulty)) s.difficulty = difficulties[difficulties.length - 1];
  const opts = modeOptions(mode);
  const error = mode.validateOptions?.(opts) ?? null;
  const poolSize = error ? 0 : mode.maxQuestions({ elements: app.elements, chem: app.chem, difficulty: s.difficulty, options: opts });

  const lengths = (mode.roundLengths ?? config.ROUND_LENGTHS).filter((l) => l === 'all' || l < poolSize);
  if (!lengths.length && poolSize > 0) lengths.push('all');
  if (lengths.length && !lengths.includes(s.length)) s.length = lengths[0];

  const update = (patch) => {
    Object.assign(app.settings, patch);
    app.progress.settings = app.settings;
    renderSetup();
  };
  const setOptions = (patch) => update({ options: { ...s.options, [mode.id]: { ...opts, ...patch } } });
  const descKey = (d) => (app.i18n.has(`difficulty.${d}.desc.${mode.id}`) ? `difficulty.${d}.desc.${mode.id}` : `difficulty.${d}.desc`);

  const best = app.progress.getBest(bestSettings(mode));
  const missed = app.progress.missedCount(s.mode);
  const problem = error ?? (poolSize === 0 ? 'setup.error.noQuestions' : null);

  clear(main()).append(h('section', { class: 'card setup' },
    h('h2', {}, t('setup.title')),
    optionGroup(t('setup.mode'), MODES.map((m) => ({ value: m.id, title: t(`mode.${m.id}.name`), desc: t(`mode.${m.id}.desc`) })), s.mode, (mode) => update({ mode })),
    switchGroups(mode, opts, setOptions),
    optionGroup(t('setup.difficulty'), difficulties.map((d) => ({ value: d, title: t(`difficulty.${d}`), desc: t(descKey(d)) })), s.difficulty, (difficulty) => update({ difficulty })),
    !problem && optionGroup(t('setup.length'), lengths.map((l) => ({ value: l, title: l === 'all' ? t('setup.lengthAll', { count: poolSize }) : String(l) })), s.length, (length) => update({ length })),
    !problem && h('p', { class: 'muted' }, best ? t('setup.best', best) : t('setup.bestNone')),
    !problem && missed > 0 && h('p', { class: 'muted' }, t('setup.missedHint', { count: missed })),
    problem && h('p', { class: 'error', role: 'alert' }, t(problem)),
    h('button', { type: 'button', class: 'primary big', disabled: Boolean(problem), onclick: startRound }, t('setup.start')),
  ));
}

// ---------- Play ----------

function startRound() {
  const mode = getMode(app.settings.mode);
  const questions = mode.generateRound({
    elements: app.elements,
    chem: app.chem,
    difficulty: app.settings.difficulty,
    length: app.settings.length,
    variantMix: config.LOCATE_VARIANT_MIX,
    options: modeOptions(mode),
    weightOf: (key) => app.progress.weightOf(key),
  });
  if (!questions.length) return;
  app.round = new Round({ mode, questions, ctx: ctx() });
  app.found = new Set();
  renderPlay();
}

function renderPlay() {
  renderHeader();
  const mode = app.round.mode;
  const status = h('div', { class: 'status' });
  const category = h('p', { class: 'category', hidden: true });
  const promptText = h('p', { class: 'prompt', 'aria-live': 'polite' });
  const timerFill = h('div', { class: 'timer-fill' });
  const timerText = h('span', { class: 'timer-text' });
  const timerBox = h('div', { class: 'timer' }, h('div', { class: 'timer-track' }, timerFill), timerText);
  const feedback = h('div', { class: 'feedback', hidden: true });
  const timer = createTimer({
    seconds: config[mode.timeSetting] ?? config.QUESTION_TIME_SECONDS,
    onTick: (ms, fraction) => {
      timerFill.style.width = `${fraction * 100}%`;
      timerBox.classList.toggle('is-low', ms <= 5000);
      timerText.textContent = t('play.secondsLeft', { seconds: Math.ceil(ms / 1000) });
    },
    onExpire: () => answer({ timeout: true }),
  });

  const isTable = mode.ui !== 'text';
  const table = isTable
    ? createTableView({ elements: app.elements, i18n: app.i18n, found: app.found, onPick: (n) => answer({ clicked: n }) })
    : null;
  const answerBox = isTable ? null : createAnswerBox({ i18n: app.i18n, onSubmit: (text) => answer({ text }) });

  app.play = { status, category, promptText, timerBox, feedback, table, answerBox, timer };

  const card = h('div', { class: `card question-card${isTable ? '' : ' is-text'}` },
    status, category, promptText, timerBox, answerBox?.root, feedback);
  clear(main()).append(h('section', { class: `play${isTable ? '' : ' play-text'}` }, card, table?.root));
  showQuestion();
}

/** HUD line. `celebrate` makes the score and streak pop after a correct answer. */
function renderStatus({ celebrate = false } = {}) {
  const { round, play } = app;
  const makeover = round.phase === PHASES.MAKEOVER;
  const pop = celebrate ? ' pop' : '';
  clear(play.status).append(
    h('div', { class: 'status-left' },
      makeover && h('span', { class: 'badge' }, t('play.makeover')),
      h('span', {}, t('play.question', { n: round.index + 1, total: round.questions.length }))),
    h('div', { class: 'status-right' },
      !makeover && h('span', { class: `hud-score${pop}` }, t('play.score', { score: round.score })),
      !makeover && h('span', { class: `hud-streak${round.streak ? '' : ' is-zero'}${pop}` }, t('play.streak', { streak: round.streak })),
      h('button', { type: 'button', class: 'link', onclick: quitRound }, t('play.quit'))),
  );
}

function showQuestion() {
  const { round, play } = app;
  const q = round.current();
  play.table?.clear();
  play.table?.setEnabled(true);
  play.feedback.hidden = true;
  play.timerBox.hidden = false;
  const label = round.mode.categoryLabel?.(q, app.i18n);
  play.category.hidden = !label;
  play.category.textContent = label ?? '';
  play.promptText.textContent = round.mode.prompt(q, app.i18n, ctx());
  play.answerBox?.reset(round.mode.inputKind(q));
  renderStatus();
  play.timer.start();
}

function answer(response) {
  const { round, play } = app;
  if (!round?.inProgress || round.answered) return;
  play.timer.stop();
  play.table?.setEnabled(false);
  play.answerBox?.disable();
  const question = round.current();
  const result = round.submit(response);

  if (play.table) {
    // Show the whole board so the player can study it, then highlight this answer (SPEC §2.2).
    play.table.revealAll();
    if (result.correct) {
      app.found.add(question.answer);
      play.table.mark(question.answer, 'correct');
    } else {
      play.table.mark(question.answer, 'answer');
      if (result.clicked !== null) play.table.mark(result.clicked, 'wrong');
    }
  }

  const lines = round.mode.feedback(question, result, ctx());
  const next = h('button', { type: 'button', class: 'primary', onclick: goNext }, t(round.isLastQuestion ? 'play.finish' : 'play.next'));
  play.timerBox.hidden = true;
  play.feedback.hidden = false;
  clear(play.feedback).append(
    h('div', { class: 'feedback-lines' },
      result.typed && !result.correct && h('p', { class: 'fb fb-typed' }, t('compounds.input.yourAnswer', { typed: result.typed })),
      renderFeedbackLines(lines)),
    next,
  );
  renderStatus({ celebrate: result.correct });
  next.focus({ preventScroll: true });
}

function goNext() {
  const round = app.round;
  if (!round?.answered) return;
  round.next();
  if (round.inProgress) showQuestion();
  else renderResults();
}

function quitRound() {
  app.play?.timer.stop();
  app.round = null;
  renderSetup();
}

// ---------- Results ----------

function summaryBlock(summary) {
  return h('div', { class: 'summary' },
    h('p', { class: 'big-score' }, t('results.score', summary)),
    h('p', {}, t('results.accuracy', { percent: summary.accuracy }), ' · ', t('results.bestStreak', { streak: summary.bestStreak })),
    summary.makeover && h('p', {}, t('results.makeover', summary.makeover)),
  );
}

function renderResults() {
  app.play?.timer.stop();
  const round = app.round;
  const summary = round.summary();

  if (round.phase === PHASES.MAIN_RESULTS) {
    renderHeader();
    clear(main()).append(h('section', { class: 'card results' },
      h('h2', {}, t('results.title')),
      summaryBlock(summary),
      h('p', {}, t('results.makeoverIntro', { count: summary.wrong.length })),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary big', onclick: () => { round.startMakeover(); renderPlay(); } }, t('results.startMakeover')),
        h('button', { type: 'button', onclick: () => { round.skipMakeover(); renderResults(); } }, t('results.skipMakeover'))),
    ));
    main().querySelector('.primary').focus();
    return;
  }

  // Phase DONE: save once, then show the final results.
  const isNewBest = app.progress.recordRound(bestSettings(round.mode), summary, round.mode);
  app.round = null;
  renderHeader();
  const c = ctx();
  const practise = summary.stillWrong.map((q) =>
    h('li', {}, h('span', { class: 'muted' }, round.mode.prompt(q, app.i18n, c)), ' → ', h('strong', {}, round.mode.answerText(q, c))));
  clear(main()).append(h('section', { class: 'card results' },
    h('h2', {}, t('results.finalTitle')),
    isNewBest && h('p', { class: 'badge good' }, t('results.newBest')),
    summaryBlock(summary),
    h('h3', {}, t('results.toPractise')),
    practise.length ? h('ul', { class: 'practise' }, practise) : h('p', {}, t('results.allCorrect')),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'primary big', onclick: startRound }, t('results.playAgain')),
      h('button', { type: 'button', onclick: renderSetup }, t('results.changeSettings'))),
  ));
  main().querySelector('.primary').focus();
}

// ---------- Keyboard ----------

document.addEventListener('keydown', (e) => {
  // Enter moves on after answering, unless a button or field already has focus (it handles Enter itself).
  if (e.key === 'Enter' && app.round?.inProgress && app.round.answered && !e.target.closest('button, select, input')) {
    e.preventDefault();
    goNext();
  }
});

// ---------- Start ----------

async function init() {
  try {
    const [elements, en, ions, compounds, reactions] = await Promise.all([
      loadJson('data/elements.json'), loadJson('locales/en.json'),
      loadJson('data/ions.json'), loadJson('data/compounds.json'), loadJson('data/reactions.json'),
    ]);
    app.elements = elements;
    app.chem = buildChem({ ions, compounds, reactions });
    app.fallbackLocale = en;
    app.progress = createProgress(window.localStorage, { missedWeight: config.MISSED_ITEM_WEIGHT });
    const savedSettings = app.progress.settings;
    if (savedSettings && MODES.some((m) => m.id === savedSettings.mode) && DIFFICULTIES.includes(savedSettings.difficulty)) {
      Object.assign(app.settings, savedSettings, { options: savedSettings.options ?? {} });
    }
    const saved = app.progress.language;
    await setLanguage(config.LANGUAGES.includes(saved) ? saved : config.DEFAULT_LANGUAGE);
    renderSetup();
  } catch (err) {
    console.error(err);
    main().textContent = `Could not start the game: ${err.message}. Run "npm start" and open http://localhost:5173.`;
  }
}

init();
