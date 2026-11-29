// App controller: setup → play → results screens.
import { config } from '../config.js';
import { createI18n } from '../core/i18n.js';
import { createProgress } from '../core/progress.js';
import { MODES, getMode } from '../core/modes/index.js';
import { DIFFICULTIES } from '../core/pools.js';
import { Round, PHASES } from '../core/round.js';
import { h, clear } from './dom.js';
import { createTableView } from './tableView.js';
import { createTimer } from './timer.js';

const app = {
  elements: [],
  i18n: null,
  fallbackLocale: null,
  progress: null,
  settings: {
    mode: config.DEFAULT_MODE,
    difficulty: config.DEFAULT_DIFFICULTY,
    length: config.DEFAULT_ROUND_LENGTH,
    options: {}, // per mode: { locate: { byMass: true, byNumber: false } }
  },
  round: null,
  found: new Set(), // elements answered correctly this round (stay visible)
  play: null, // per-screen handles while playing
};

const main = () => document.getElementById('app');
const t = (key, params) => app.i18n.t(key, params);

/** The question-type switches for a mode: its defaults overridden by what the player chose. */
function modeOptions(mode) {
  const defaults = Object.fromEntries((mode.options ?? []).map((o) => [o.id, o.default]));
  return { ...defaults, ...app.settings.options[mode.id] };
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

function renderSetup() {
  app.round = null;
  renderHeader();
  const s = app.settings;
  const mode = getMode(s.mode);
  const poolSize = mode.maxQuestions({ elements: app.elements, difficulty: s.difficulty });
  if (s.length !== 'all' && s.length >= poolSize) s.length = 'all';
  const update = (patch) => {
    Object.assign(app.settings, patch);
    app.progress.settings = app.settings;
    renderSetup();
  };
  const opts = modeOptions(mode);
  const toggleOption = (id, on) => update({ options: { ...s.options, [mode.id]: { ...opts, [id]: on } } });

  const best = app.progress.getBest(s);
  const missed = app.progress.missedCount(s.mode);

  clear(main()).append(h('section', { class: 'card setup' },
    h('h2', {}, t('setup.title')),
    optionGroup(t('setup.mode'), MODES.map((m) => ({ value: m.id, title: t(`mode.${m.id}.name`), desc: t(`mode.${m.id}.desc`) })), s.mode, (mode) => update({ mode })),
    mode.options?.length && h('fieldset', { class: 'options' },
      h('legend', {}, t('setup.questionTypes')),
      h('div', { class: 'toggle-row' },
        mode.options.map((o) => h('label', { class: 'toggle' },
          h('input', {
            type: 'checkbox',
            checked: Boolean(o.locked || opts[o.id]),
            disabled: Boolean(o.locked),
            onchange: (e) => toggleOption(o.id, e.target.checked),
          }),
          h('span', {}, h('span', { class: 'option-title' }, t(`mode.${mode.id}.option.${o.id}`)),
            h('span', { class: 'option-desc' }, t(`mode.${mode.id}.option.${o.id}.desc`))))))),
    optionGroup(t('setup.difficulty'), DIFFICULTIES.map((d) => ({ value: d, title: t(`difficulty.${d}`), desc: t(`difficulty.${d}.desc`) })), s.difficulty, (difficulty) => update({ difficulty })),
    optionGroup(t('setup.length'), config.ROUND_LENGTHS
      .filter((l) => l === 'all' || l < poolSize)
      .map((l) => ({ value: l, title: l === 'all' ? t('setup.lengthAll', { count: poolSize }) : String(l) })), s.length, (length) => update({ length })),
    h('p', { class: 'muted' }, best ? t('setup.best', best) : t('setup.bestNone')),
    missed > 0 && h('p', { class: 'muted' }, t('setup.missedHint', { count: missed })),
    h('button', { type: 'button', class: 'primary big', onclick: startRound }, t('setup.start')),
  ));
}

// ---------- Play ----------

function startRound() {
  const mode = getMode(app.settings.mode);
  const questions = mode.generateRound({
    elements: app.elements,
    difficulty: app.settings.difficulty,
    length: app.settings.length,
    variantMix: config.LOCATE_VARIANT_MIX,
    options: modeOptions(mode),
    weightOf: (key) => app.progress.weightOf(key),
  });
  app.round = new Round({ mode, questions });
  app.found = new Set();
  renderPlay();
}

function renderPlay() {
  renderHeader();
  const round = app.round;
  const status = h('div', { class: 'status' });
  const promptText = h('p', { class: 'prompt', 'aria-live': 'polite' });
  const timerFill = h('div', { class: 'timer-fill' });
  const timerText = h('span', { class: 'timer-text' });
  const timerBox = h('div', { class: 'timer' }, h('div', { class: 'timer-track' }, timerFill), timerText);
  const feedback = h('div', { class: 'feedback', hidden: true });
  const table = createTableView({ elements: app.elements, i18n: app.i18n, found: app.found, onPick: (n) => answer({ clicked: n }) });
  const timer = createTimer({
    seconds: config.QUESTION_TIME_SECONDS,
    onTick: (ms, fraction) => {
      timerFill.style.width = `${fraction * 100}%`;
      timerBox.classList.toggle('is-low', ms <= 5000);
      timerText.textContent = t('play.secondsLeft', { seconds: Math.ceil(ms / 1000) });
    },
    onExpire: () => answer({ timeout: true }),
  });

  app.play = { status, promptText, timerBox, feedback, table, timer };

  clear(main()).append(h('section', { class: 'play' },
    h('div', { class: 'card question-card' }, status, promptText, timerBox, feedback),
    table.root,
  ));
  showQuestion();
}

function renderStatus() {
  const { round, play } = app;
  const makeover = round.phase === PHASES.MAKEOVER;
  clear(play.status).append(
    h('div', { class: 'status-left' },
      makeover && h('span', { class: 'badge' }, t('play.makeover')),
      h('span', {}, t('play.question', { n: round.index + 1, total: round.questions.length }))),
    h('div', { class: 'status-right' },
      !makeover && h('span', {}, t('play.score', { score: round.score })),
      !makeover && h('span', {}, t('play.streak', { streak: round.streak })),
      h('button', { type: 'button', class: 'link', onclick: quitRound }, t('play.quit'))),
  );
}

function showQuestion() {
  const { round, play } = app;
  play.table.clear();
  play.table.setEnabled(true);
  play.feedback.hidden = true;
  play.timerBox.hidden = false;
  play.promptText.textContent = round.mode.prompt(round.current(), app.i18n);
  renderStatus();
  play.timer.start();
}

function answer(response) {
  const { round, play } = app;
  if (!round?.inProgress || round.answered) return;
  play.timer.stop();
  play.table.setEnabled(false);
  const question = round.current();
  const result = round.submit(response);

  // Show the whole board so the player can study it, then highlight this answer (SPEC §2.2).
  play.table.revealAll();
  if (result.correct) {
    app.found.add(question.answer);
    play.table.mark(question.answer, 'correct');
  } else {
    play.table.mark(question.answer, 'answer');
    if (result.clicked !== null) play.table.mark(result.clicked, 'wrong');
  }

  const lines = round.mode.feedback(question, result, { i18n: app.i18n, elements: app.elements });
  const next = h('button', { type: 'button', class: 'primary', onclick: goNext }, t(round.isLastQuestion ? 'play.finish' : 'play.next'));
  play.timerBox.hidden = true;
  play.feedback.hidden = false;
  clear(play.feedback).append(
    h('div', { class: 'feedback-lines' }, lines.map((l, i) => h('p', { class: `fb fb-${l.kind}${i === 0 ? ' fb-head' : ''}` }, l.text))),
    next,
  );
  renderStatus();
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
  const isNewBest = app.progress.recordRound(app.settings, summary, round.mode);
  app.round = null;
  renderHeader();
  const practise = summary.stillWrong.map((q) => {
    const el = app.elements[q.answer - 1];
    return h('li', {}, h('span', { class: 'muted' }, round.mode.prompt(q, app.i18n)), ' → ',
      h('strong', {}, `${app.i18n.elementName(el.number)} (${el.symbol})`));
  });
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
  // Enter moves on after answering, unless a button already has focus (it handles Enter itself).
  if (e.key === 'Enter' && app.round?.inProgress && app.round.answered && !e.target.closest('button, select')) {
    e.preventDefault();
    goNext();
  }
});

// ---------- Start ----------

async function init() {
  try {
    const [elements, en] = await Promise.all([loadJson('data/elements.json'), loadJson('locales/en.json')]);
    app.elements = elements;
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
