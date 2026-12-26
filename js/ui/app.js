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
import { createSound } from './sound.js';
import { withoutTimer } from '../core/powerups.js';
import { soundsFor, tickFor } from '../core/sfx.js';
import { startChain } from './chainScreen.js';
import { startExam } from './examScreen.js';
import { renderSolubilityPage } from './learn/solubilityPage.js';
import { renderTablePage } from './learn/tablePage.js';
import { renderLabPage } from './learn/labPage.js';

const app = {
  elements: [],
  chem: null,
  appearance: null, // colours of solids (SPEC §O6)
  labData: null, // the lab's own substances and reactions (SPEC §O5)
  textbook: null, // which textbook pages show which reactions (SPEC §O9)
  exam8: null, // the mock test's own questions (SPEC Part P)
  school: null, // valences, oxides and hydroxides per element (SPEC §O3)
  i18n: null,
  locales: {}, // every language: the lab accepts names in all of them (SPEC §O4)
  fallbackLocale: null,
  progress: null,
  settings: {
    mode: config.DEFAULT_MODE,
    difficulty: config.DEFAULT_DIFFICULTY,
    length: config.DEFAULT_ROUND_LENGTH,
    powerups: true, // Power-ups switch (SPEC §D6)
    timer: true, // Timer switch: off = untimed play (SPEC Part L)
    chainStyle: 'normal', // Chain Reactions: normal | endless (SPEC §M2)
    options: {}, // per mode: { locate: { byMass: true, byNumber: false }, compounds: { 'cat.oxide': true, … } }
  },
  round: null,
  found: new Set(), // Locate: elements answered correctly this round (stay visible)
  play: null, // per-screen handles while playing
  page: null, // the open Learn page, or null on the Play side (SPEC Part O)
  ownSettings: null, // the player's setup, put back after a Practise round started from Learn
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
  const s = {
    mode: mode.id, difficulty: app.settings.difficulty, length: app.settings.length,
    powerupsOff: !app.settings.powerups, untimed: app.settings.timer === false,
  };
  if (mode.options?.some((o) => o.group)) {
    const opts = modeOptions(mode);
    s.optionsKey = Object.keys(opts).filter((k) => opts[k]).sort().join(',');
  }
  if (mode.styles) {
    // Chain Reactions: records per play style and the balanced-equations switch (SPEC §M8).
    s.length = 'chain';
    s.optionsKey = [app.settings.chainStyle ?? 'normal', modeOptions(mode).balanced && 'balanced'].filter(Boolean).join(',');
  }
  return s;
}

async function loadJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return res.json();
}

function setLanguage(lang) {
  app.i18n = createI18n(app.locales[lang], app.fallbackLocale);
  app.progress.language = lang;
  document.documentElement.lang = lang;
  renderHeader();
}

// ---------- Learn pages and addresses (SPEC §O2) ----------

const LEARN_PAGES = { table: renderTablePage, lab: renderLabPage, solubility: renderSolubilityPage };
// The page that helps with each mode.
const PAGE_FOR_MODE = { locate: 'table', identify: 'table', compounds: 'lab', chain: 'solubility', exam: 'solubility' };
// Categories the solubility chart helps with.
const NEEDS_SOLUBILITY = ['cl.solubility', 'cl.react', 'rx.acidSalt', 'rx.baseSalt'];

/** Names in every language, the current one first. */
function languages() {
  const numberBySymbol = new Map(app.elements.map((e) => [e.symbol, e.number]));
  return [app.i18n, ...config.LANGUAGES.filter((l) => l !== app.i18n.locale).map((l) => createI18n(app.locales[l], app.fallbackLocale))]
    .map((i18n) => ({ chem: i18n.chem, elementNames: (symbol) => i18n.elementNames(numberBySymbol.get(symbol)) }));
}

/** Shows whatever the address says: #learn/table/Fe, #learn/lab/NaCl, #learn/solubility, or the setup screen. Ignored during a round. */
function route() {
  if (app.round) {
    history.replaceState(null, '', location.pathname);
    return;
  }
  const [, page = '', arg = null] = location.hash.match(/^#learn\/(\w+)(?:\/([\w()]+))?/) ?? [];
  if (!Object.hasOwn(LEARN_PAGES, page)) {
    renderSetup();
    return;
  }
  app.page = page;
  renderHeader();
  LEARN_PAGES[page]({ app, t, sfx, main, ctx, practise, languages, go, arg, nav: learnNav });
}

/** Links between the Learn pages, at the top of each one. */
function learnNav() {
  return h('nav', { class: 'learn-nav', 'aria-label': t('header.learn') }, Object.keys(LEARN_PAGES).map((id) =>
    h('button', { type: 'button', 'aria-current': id === app.page ? 'page' : null, onclick: () => go(id) }, t(`learn.${id}.name`))));
}

function go(page = null) {
  if (app.round) return;
  history.pushState(null, '', page ? `#learn/${page}` : location.pathname);
  route();
  window.scrollTo(0, 0);
}
window.addEventListener('popstate', route); // Back, Forward, and an address typed by hand

/** A round of one mode (optionally just one of its categories), without changing the player's own setup. */
function practise(modeId, option = null) {
  app.ownSettings ??= structuredClone(app.settings);
  const mode = getMode(modeId);
  const difficulties = mode.difficulties ?? DIFFICULTIES;
  Object.assign(app.settings, {
    mode: modeId,
    length: 10,
    difficulty: difficulties.includes(app.settings.difficulty) ? app.settings.difficulty : 'hard',
  });
  if (option) app.settings.options = { ...app.settings.options, [modeId]: Object.fromEntries(mode.options.map((o) => [o.id, o.id === option])) };
  app.page = null;
  history.pushState(null, '', location.pathname);
  startRound();
}

// ---------- Header ----------

function renderHeader() {
  document.title = t('app.title');
  document.body.classList.toggle('is-learn', Boolean(app.page)); // Learn pages use the whole window
  const header = clear(document.getElementById('header'));
  const select = h('select', {
    id: 'language',
    disabled: Boolean(app.round), // language can't change mid-round
    onchange: (e) => {
      setLanguage(e.target.value);
      route();
    },
  }, config.LANGUAGES.map((l) => h('option', { value: l, selected: l === app.i18n.locale }, t(`lang.${l}`))));
  header.append(
    h('div', { class: 'brand' }, h('h1', {}, t('app.title')), h('p', { class: 'tagline' }, t('app.tagline'))),
    h('nav', { class: 'tabs', 'aria-label': t('header.nav') },
      [['play', null], ['learn', 'table']].map(([id, page]) => h('button', {
        type: 'button',
        class: 'tab',
        'aria-current': (id === 'learn') === Boolean(app.page) ? 'page' : null,
        disabled: Boolean(app.round), // no looking things up mid-round (SPEC §O2)
        title: app.round ? t('header.locked') : null,
        onclick: () => go(page),
      }, t(`header.${id}`)))),
    h('div', { class: 'header-tools' }, soundControl(), h('label', { class: 'lang' }, h('span', {}, t('header.language')), select)),
  );
}

// ---------- Sound (SPEC Part I) ----------

function sfx(name, params) {
  app.sound?.play(name, params);
}

function saveSound() {
  app.progress.sound = app.sound.prefs;
}

function toggleMute() {
  app.sound.setMuted(!app.sound.muted);
  saveSound();
  app.soundUI?.refresh(); // update in place: rebuilding the header would close the panel
}

// Minimal line icons (speaker, with sound waves or a cross); they take the text colour.
const SPEAKER = '<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" stroke="none"/>';
const SOUND_ICONS = {
  on: `${SPEAKER}<path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>`,
  off: `${SPEAKER}<path d="M16 9.5l5 5M21 9.5l-5 5"/>`,
};
const soundIcon = (state) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SOUND_ICONS[state]}</svg>`;

/** Silent when muted or at volume 0: the button shows the crossed-out speaker either way. */
const isSilent = () => app.sound.muted || app.sound.volume === 0;

/** Speaker button; clicking it opens volume and countdown-tick settings (SPEC §I4). */
function soundControl() {
  const s = app.sound;
  const range = h('input', {
    type: 'range', min: '0', max: '100', step: '5', value: String(s.volume),
    'aria-label': t('sound.volume'),
    oninput: () => {
      s.setVolume(range.value);
      if (s.muted && s.volume > 0) s.setMuted(false); // moving the slider up turns sound back on
      refresh();
    },
    onchange: () => {
      saveSound();
      sfx('correct', { step: 1 }); // a sample at the new volume
    },
  });
  const ticks = h('input', { type: 'checkbox', checked: s.ticks, onchange: () => { s.setTicks(ticks.checked); saveSound(); } });
  const muteLink = h('button', { type: 'button', class: 'link', onclick: toggleMute });
  const panel = h('div', { class: 'sound-panel', hidden: true },
    h('label', { class: 'sound-row' }, h('span', {}, t('sound.volume')), range, h('span', { class: 'sound-value' })),
    h('label', { class: 'sound-row' }, ticks, h('span', {}, t('sound.ticks'))),
    muteLink,
    h('p', { class: 'muted sound-key' }, t('sound.key')));
  const button = h('button', {
    type: 'button',
    class: 'sound-btn',
    'aria-expanded': 'false',
    'aria-haspopup': 'true',
    onclick: (e) => {
      e.stopPropagation();
      setOpen(panel.hidden);
    },
  });
  const valueText = panel.querySelector('.sound-value');

  function setOpen(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }

  function refresh() {
    const silent = isSilent();
    const label = t(silent ? 'sound.off' : 'sound.on');
    button.innerHTML = soundIcon(silent ? 'off' : 'on');
    button.classList.toggle('is-muted', silent);
    button.title = `${label} (M)`;
    button.setAttribute('aria-label', label);
    range.value = String(s.volume);
    valueText.textContent = `${s.volume}%`;
    muteLink.textContent = t(s.muted ? 'sound.unmute' : 'sound.mute');
  }

  panel.addEventListener('click', (e) => e.stopPropagation());
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
      button.focus();
    }
  });
  refresh();
  app.soundUI = { refresh, close: () => setOpen(false) };
  return h('div', { class: 'sound-control' }, button, panel);
}

document.addEventListener('click', () => app.soundUI?.close());
// Browsers only allow sound after the player's first click or key press (SPEC §I3).
for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => app.sound?.unlock(), { capture: true });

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
          h('span', {}, h('span', { class: 'option-title' }, t(`mode.${mode.id}.option.${o.id}`),
            o.isNew && h('span', { class: 'tag-new' }, t('setup.new'))),
            h('span', { class: 'option-desc' }, t(`mode.${mode.id}.option.${o.id}.desc`)))))));
  });
}

function renderSetup() {
  app.round = null;
  app.page = null;
  if (location.hash) history.replaceState(null, '', location.pathname);
  if (app.ownSettings) {
    Object.assign(app.settings, app.ownSettings);
    app.ownSettings = null;
  }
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
    mode.styles && optionGroup(t('setup.style'), mode.styles.map((st) => ({ value: st, title: t(`mode.${mode.id}.style.${st}`), desc: t(`mode.${mode.id}.style.${st}.desc`) })), s.chainStyle ?? 'normal', (chainStyle) => update({ chainStyle })),
    switchGroups(mode, opts, setOptions),
    !mode.noDifficulty && optionGroup(t('setup.difficulty'), difficulties.map((d) => ({ value: d, title: t(`difficulty.${d}`), desc: t(descKey(d)) })), s.difficulty, (difficulty) => update({ difficulty })),
    !problem && !mode.noLength && optionGroup(t('setup.length'), lengths.map((l) => ({ value: l, title: l === 'all' ? t('setup.lengthAll', { count: poolSize }) : String(l) })), s.length, (length) => update({ length })),
    h('fieldset', { class: 'options' },
      h('legend', {}, t('setup.group.timer')),
      h('div', { class: 'toggle-row' }, h('label', { class: 'toggle' },
        h('input', { type: 'checkbox', checked: s.timer !== false, onchange: (e) => update({ timer: e.target.checked }) }),
        h('span', {}, h('span', { class: 'option-title' }, t('setup.timer')), h('span', { class: 'option-desc' }, t('setup.timer.desc')))))),
    !mode.noPowerups && h('fieldset', { class: 'options' },
      h('legend', {}, t('setup.group.powerups')),
      h('div', { class: 'toggle-row' }, h('label', { class: 'toggle' },
        h('input', { type: 'checkbox', checked: s.powerups !== false, onchange: (e) => update({ powerups: e.target.checked }) }),
        h('span', {}, h('span', { class: 'option-title' }, t('setup.powerups')), h('span', { class: 'option-desc' }, t('setup.powerups.desc')))))),
    !problem && mode.ui === 'exam' && h('p', { class: 'muted' }, examRecordText()),
    !problem && mode.ui !== 'exam' && h('p', { class: 'muted' }, !best ? t('setup.bestNone')
      : mode.styles && s.chainStyle === 'endless'
        ? t('chain.best.endless', { points: app.i18n.formatNumber(best.points ?? 0), length: best.score })
        : t('setup.best', { points: app.i18n.formatNumber(best.points ?? 0), score: best.score, total: best.total })),
    !problem && missed > 0 && h('p', { class: 'muted' }, t('setup.missedHint', { count: missed })),
    problem && h('p', { class: 'error', role: 'alert' }, t(problem)),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'primary big', disabled: Boolean(problem), onclick: startRound }, t('setup.start')),
      h('button', { type: 'button', onclick: () => go(PAGE_FOR_MODE[mode.id]) }, t('learn.first', { page: t(`learn.${PAGE_FOR_MODE[mode.id]}.name`) }))),
  ));
}

/** Mock test: best and latest marks out of 10 (SPEC §P5). */
function examRecordText() {
  const record = app.progress.examRecord('k8-hk1');
  if (!record) return t('exam.recordNone');
  const n = (x) => app.i18n.formatNumber(x);
  return t('exam.record', { best: n(record.best), last: record.last.map(n).join(' · ') });
}

// ---------- Play ----------

function startRound() {
  sfx('click');
  const mode = getMode(app.settings.mode);
  if (mode.ui === 'chain') {
    startChain({ app, t, sfx, ctx, renderHeader, renderSetup, main, bestSettings: () => bestSettings(mode) });
    return;
  }
  if (mode.ui === 'exam') {
    startExam({ app, t, sfx, ctx, renderHeader, renderSetup, main });
    return;
  }
  const length = app.settings.length;
  const spareCount = app.settings.powerups && length !== 'all' ? config.POWERUPS.SPARE_QUESTIONS : 0;
  const untimed = app.settings.timer === false;
  const all = mode.generateRound({
    elements: app.elements,
    chem: app.chem,
    difficulty: app.settings.difficulty,
    length: length === 'all' ? 'all' : length + spareCount,
    variantMix: config.LOCATE_VARIANT_MIX,
    options: modeOptions(mode),
    weightOf: (key) => app.progress.weightOf(key),
  });
  const mainCount = length === 'all' ? all.length : Math.min(length, all.length);
  if (!mainCount) return;
  app.round = new Round({
    mode,
    questions: all.slice(0, mainCount),
    spares: all.slice(mainCount),
    ctx: ctx(),
    points: config.POINTS,
    powerups: !app.settings.powerups ? null : untimed ? withoutTimer(config.POWERUPS) : config.POWERUPS,
  });
  app.round.untimed = untimed;
  app.found = new Set();
  renderPlay();
}

function renderPlay() {
  renderHeader();
  const mode = app.round.mode;
  const status = h('div', { class: 'status' });
  const powerBar = h('div', { class: 'powerbar', role: 'toolbar', 'aria-label': t('setup.group.powerups') });
  const category = h('p', { class: 'category', hidden: true });
  const promptText = h('p', { class: 'prompt', 'aria-live': 'polite' });
  const promptNote = h('p', { class: 'prompt-note', hidden: true }); // e.g. atomic masses (SPEC §N4)
  const hintBox = h('div', { class: 'hint-box', hidden: true });
  const timerFill = h('div', { class: 'timer-fill' });
  const timerText = h('span', { class: 'timer-text' });
  const timerBox = h('div', { class: 'timer' }, h('div', { class: 'timer-track' }, timerFill), timerText);
  const feedback = h('div', { class: 'feedback', hidden: true });
  const timer = createTimer({
    seconds: config[mode.timeSetting] ?? config.QUESTION_TIME_SECONDS,
    onTick: (ms, fraction, frozen) => {
      const tick = app.round?.inProgress && !app.round.answered ? tickFor(ms, app.play?.lastTick, { frozen }) : null;
      if (tick) {
        app.play.lastTick = tick.second;
        sfx('tick', { last: tick.last });
      }
      timerFill.style.width = `${fraction * 100}%`;
      timerBox.classList.toggle('is-low', ms <= 5000 && !frozen);
      timerBox.classList.toggle('is-frozen', frozen);
      timerText.textContent = frozen ? `❄ ${t('play.frozen')}` : t('play.secondsLeft', { seconds: Math.ceil(ms / 1000) });
    },
    onExpire: () => answer({ timeout: true }),
  });

  const isTable = mode.ui !== 'text';
  const table = isTable
    ? createTableView({ elements: app.elements, i18n: app.i18n, found: app.found, onPick: (n) => answer({ clicked: n }) })
    : null;
  // Text modes type their answers; a table mode can also have an answer box (Identify, SPEC §H3).
  const hasInput = !isTable || Boolean(mode.input);
  const answerBox = hasInput ? createAnswerBox({ i18n: app.i18n, onSubmit: (response) => answer(response) }) : null;

  app.play = { status, powerBar, category, promptText, promptNote, hintBox, timerBox, feedback, table, answerBox, timer, retrying: false };

  // Identify: question and answer box share one row, so the table keeps its room (SPEC §H3).
  const promptArea = isTable && answerBox
    ? [h('div', { class: 'prompt-row' }, promptText, answerBox.root), hintBox, timerBox]
    : [promptText, promptNote, hintBox, timerBox, answerBox?.root];
  const card = h('div', { class: `card question-card${isTable ? '' : ' is-text'}` },
    status, powerBar, category, ...promptArea, feedback);
  clear(main()).append(h('section', { class: `play${isTable ? '' : ' play-text'}${isTable && hasInput ? ' has-input' : ''}` }, card, table?.root));
  showQuestion();
}

/** HUD line. `celebrate` makes points and streak pop after a correct answer. */
function renderStatus({ celebrate = false } = {}) {
  const { round, play } = app;
  const makeover = round.phase === PHASES.MAKEOVER;
  const pop = celebrate ? ' pop' : '';
  const chips = [];
  if (!makeover && round.shieldActive) chips.push(h('span', { class: 'chip chip-shield' }, `${config.POWERUPS.ICONS.shield} ${t('powerup.shield')}`));
  if (!makeover && round.doubleLeft > 0) chips.push(h('span', { class: 'chip chip-double' }, `${config.POWERUPS.ICONS.double} ${t('feedback.doubleActive', { count: round.doubleLeft })}`));
  clear(play.status).append(
    h('div', { class: 'status-left' },
      makeover && h('span', { class: 'badge' }, t('play.makeover')),
      h('span', {}, t('play.question', { n: round.index + 1, total: round.questions.length })),
      chips),
    h('div', { class: 'status-right' },
      !makeover && h('span', { class: `hud-points${pop}` }, t('play.points', { points: app.i18n.formatNumber(round.points) })),
      !makeover && round.combo > 1 && h('span', { class: `hud-combo${pop}` }, t('play.combo', { combo: app.i18n.formatNumber(round.combo) })),
      !makeover && h('span', { class: `hud-streak${round.streak ? '' : ' is-zero'}${pop}` }, t('play.streak', { streak: round.streak })),
      h('button', { type: 'button', class: 'link', onclick: quitRound }, t('play.quit'))),
  );
}

/** Power-up bar (SPEC §D6): one button per kind with its count; keys 1–6. */
function renderPowerBar({ flash = null } = {}) {
  const { round, play } = app;
  const kinds = round.powerupsOn ? round.availableKinds() : [];
  play.powerBar.hidden = !kinds.length;
  const all = config.POWERUPS.KINDS;
  clear(play.powerBar).append(...kinds.map((kind) => {
    const count = round.inventory.count(kind);
    const usable = kind === 'retry' ? round.awaitingRetry && round.canUse('retry') : round.canUse(kind);
    const desc = t(`powerup.${kind}.desc`, { seconds: config.POWERUPS.FREEZE_SECONDS, count: config.POWERUPS.DOUBLE_ANSWERS });
    return h('button', {
      type: 'button',
      class: `power power-${kind}${count ? '' : ' is-empty'}${flash === kind ? ' flash' : ''}`,
      disabled: !usable,
      title: `${desc} · ${t('powerup.key', { key: all.indexOf(kind) + 1 })}`,
      'aria-label': `${t(`powerup.${kind}`)} ×${count}. ${desc}`,
      onclick: () => (kind === 'retry' ? startRetry() : usePowerup(kind)),
    },
    h('span', { class: 'power-key', 'aria-hidden': 'true' }, all.indexOf(kind) + 1),
    h('span', { class: 'power-icon', 'aria-hidden': 'true' }, config.POWERUPS.ICONS[kind]),
    h('span', { class: 'power-name' }, t(`powerup.${kind}`)),
    h('span', { class: 'power-count' }, `×${count}`));
  }));
}

function usePowerup(kind) {
  const { round, play } = app;
  if (!round?.canUse(kind)) return;
  const effect = round.usePowerup(kind);
  sfx(`power.${kind}`);
  if (kind === 'freeze') play.timer.freeze(effect.seconds * 1000);
  if (kind === 'scan') showHint(effect.hint);
  if (kind === 'skip') {
    showQuestion();
    renderPowerBar({ flash: kind });
    return;
  }
  renderStatus();
  renderPowerBar({ flash: kind });
}

function showHint(hint) {
  const { play } = app;
  if (!hint) return;
  if (hint.kind === 'row') {
    play.table?.highlightRow(hint);
    play.hintBox.hidden = false;
    clear(play.hintBox).append(h('strong', {}, `${config.POWERUPS.ICONS.scan} ${t('hint.title')}: `), t('hint.row'));
  } else {
    if (hint.kind === 'coef') play.answerBox?.lockCoefficient(hint.index, hint.value);
    if (hint.kind === 'eliminate') play.answerBox?.removeChoices(hint.remove);
    play.hintBox.hidden = false;
    clear(play.hintBox).append(h('strong', {}, `${config.POWERUPS.ICONS.scan} ${t('hint.title')}: `), hint.lines.join(' '));
  }
}

function showQuestion() {
  const { round, play } = app;
  const q = round.current();
  play.retrying = false;
  play.lastTick = null;
  play.table?.clear();
  play.table?.setEnabled(!round.mode.input); // cells are clicked only when there's no answer box
  const target = round.mode.target?.(q);
  if (target) play.table?.highlightTarget(target);
  play.feedback.hidden = true;
  play.hintBox.hidden = true;
  play.timerBox.hidden = false;
  const label = round.mode.categoryLabel?.(q, app.i18n);
  play.category.hidden = !label;
  play.category.textContent = label ?? '';
  play.promptText.textContent = round.mode.prompt(q, app.i18n, ctx());
  const note = round.mode.promptNote?.(q, ctx());
  play.promptNote.hidden = !note;
  play.promptNote.textContent = note ?? '';
  play.answerBox?.reset(round.mode.inputKind(q), round.mode.inputData?.(q, ctx()));
  renderStatus();
  renderPowerBar();
  const timeKey = round.mode.timeSettingFor?.(q) ?? round.mode.timeSetting;
  if (round.untimed) {
    // Untimed play (SPEC §L3): no countdown; a label keeps the bar's place so the screen doesn't jump.
    play.timer.stop();
    play.timerBox.classList.add('is-untimed');
    play.timerBox.querySelector('.timer-text').textContent = `∞ ${t('play.noTimeLimit')}`;
  } else {
    play.timer.start(config[timeKey] ?? config.QUESTION_TIME_SECONDS);
  }
}

function answer(response) {
  const { round, play } = app;
  if (!round?.inProgress || round.answered) return;
  // No speed bonus when untimed (SPEC §L4).
  const meta = round.untimed ? { timeLeftMs: null, totalMs: null } : { timeLeftMs: play.timer.timeLeft(), totalMs: play.timer.totalMs };

  if (round.awaitingRetry) {
    if (play.retrying) {
      play.retrying = false;
      play.timer.stop();
      showFinal(round.retry(response, meta));
    } else if (response.timeout) {
      round.declineRetry(); // time ran out while deciding
      showFinal(round.entry.result);
    }
    return;
  }

  play.table?.setEnabled(false);
  play.answerBox?.disable();
  const result = round.submit(response, meta);
  if (round.awaitingRetry) {
    sfx('wrong');
    showRetryOffer(result);
    return;
  }
  play.timer.stop();
  showFinal(result);
}

/** Wrong first try with Second chance in stock: offer it before revealing anything (SPEC §D4). */
function showRetryOffer(result) {
  const { play } = app;
  if (result.clicked != null) play.table?.mark(result.clicked, 'wrong');
  play.feedback.hidden = false;
  const retryBtn = h('button', { type: 'button', class: 'primary', onclick: startRetry },
    `${config.POWERUPS.ICONS.retry} ${t('play.secondChance')}`);
  // Balancing keeps the numbers and says which elements are off (SPEC §F6).
  // Mole calculations name the likely slip, never the answer (SPEC §N5).
  const offerHints = result.coefficients || result.hintsOnRetry ? (result.hints ?? []).map((x) => h('p', { class: 'fb fb-hint' }, t(x.key, x.params))) : [];
  clear(play.feedback).append(
    h('div', { class: 'feedback-lines' }, h('p', { class: 'fb fb-wrong fb-head' }, t('play.retryOffer')), offerHints),
    h('div', { class: 'retry-actions' }, retryBtn,
      h('button', { type: 'button', onclick: giveUpRetry }, t('play.showAnswer'))),
  );
  renderPowerBar();
  retryBtn.focus({ preventScroll: true });
}

function startRetry() {
  const { round, play } = app;
  if (!round?.awaitingRetry || play.retrying) return;
  play.retrying = true;
  play.feedback.hidden = true;
  play.table?.setEnabled(!round.mode.input);
  play.answerBox?.reopen();
  renderPowerBar({ flash: 'retry' });
  sfx('power.retry');
}

function giveUpRetry() {
  const { round, play } = app;
  if (!round?.awaitingRetry) return;
  play.timer.stop();
  round.declineRetry();
  showFinal(round.entry.result);
}

/** Points, rewards and power-up lines shown above the explanation. */
function gameLines(entry) {
  const lines = [];
  const fmt = (n) => app.i18n.formatNumber(n);
  if (entry.result.correct && entry.points) {
    lines.push({ kind: 'points', text: entry.combo > 1
      ? t('feedback.pointsCombo', { points: fmt(entry.points), combo: fmt(entry.combo) })
      : t('feedback.points', { points: fmt(entry.points) }) });
    if (entry.doubled) lines.push({ kind: 'points', text: `${config.POWERUPS.ICONS.double} ${t('feedback.doubled')}` });
    if (entry.result.retried) lines.push({ kind: 'warning', text: t('feedback.halfPoints') });
  }
  if (entry.shielded) lines.push({ kind: 'warning', text: `${config.POWERUPS.ICONS.shield} ${t('feedback.shielded', { streak: app.round.streak })}` });
  if (entry.reward) {
    lines.push({ kind: 'reward', text: `${config.POWERUPS.ICONS[entry.reward]} ${t('feedback.reward', { streak: app.round.streak, powerup: t(`powerup.${entry.reward}`) })}` });
  }
  return lines;
}

function showFinal(result) {
  const { round, play } = app;
  const question = round.current();
  const entry = round.entry;
  const inMain = round.phase === PHASES.MAIN;
  for (const s of soundsFor(entry, { streak: inMain ? round.streak : 0, pointsConfig: inMain ? config.POINTS : null })) sfx(s.name, s.params);
  play.table?.setEnabled(false);
  play.answerBox?.disable();
  if (result.choice !== undefined || question.type === 'classify') play.answerBox?.markChoices(question.answer, result.choice);
  if (play.table) play.hintBox.hidden = true; // the lit row stays visible on the board

  if (play.table) {
    // Show the whole board so the player can study it, then highlight this answer (SPEC §2.2).
    play.table.revealAll();
    if (result.correct) {
      app.found.add(question.answer);
      play.table.mark(question.answer, 'correct');
    } else {
      play.table.mark(question.answer, 'answer');
      if (result.clicked != null) play.table.mark(result.clicked, 'wrong');
      if (result.firstTry?.clicked != null) play.table.mark(result.firstTry.clicked, 'wrong');
    }
  }

  const modeLines = round.mode.feedback(question, result, ctx());
  // Result, points and rewards share one line so the explanation keeps its room.
  const lines = [{ kind: 'headRow', head: modeLines[0], extras: gameLines(entry) }, ...modeLines.slice(1)];
  const next = h('button', { type: 'button', class: 'primary', onclick: goNext }, t(round.isLastQuestion ? 'play.finish' : 'play.next'));
  play.timerBox.hidden = true;
  play.feedback.hidden = false;
  clear(play.feedback).append(
    h('div', { class: 'feedback-lines' },
      // (on the table screen the answer box still shows what was typed)
      result.typed && !result.correct && !play.table && h('p', { class: 'fb fb-typed' }, t('compounds.input.yourAnswer', { typed: result.typed })),
      renderFeedbackLines(lines)),
    next,
  );
  renderStatus({ celebrate: result.correct });
  renderPowerBar({ flash: entry.reward });
  next.focus({ preventScroll: true });
}

function goNext() {
  const round = app.round;
  if (!round?.answered) return;
  sfx('click');
  round.next();
  if (round.inProgress) {
    if (round.phase === PHASES.MAKEOVER && round.index === 0) renderPlay();
    else showQuestion();
  } else {
    renderResults();
  }
}

function quitRound() {
  app.play?.timer.stop();
  app.round = null;
  renderSetup();
}

// ---------- Results ----------

function summaryBlock(summary, untimed = false) {
  const fmt = (n) => app.i18n.formatNumber(n);
  const used = Object.entries(summary.powerupsUsed ?? {})
    .map(([k, n]) => `${config.POWERUPS.ICONS[k]} ${t(`powerup.${k}`)} ×${n}`).join(' · ');
  return h('div', { class: 'summary' },
    h('p', { class: 'big-score' }, t('results.points', { points: fmt(summary.points ?? 0) })),
    h('p', { class: 'sub-score' }, t('results.score', summary), ' · ', t('results.accuracy', { percent: summary.accuracy }),
      untimed && ` · ∞ ${t('play.noTimeLimit')}`),
    h('p', { class: 'muted' }, t('results.bestStreak', { streak: summary.bestStreak }), ' · ', t('results.bestCombo', { combo: fmt(summary.bestCombo ?? 1) })),
    app.settings.powerups && h('p', { class: 'muted' }, used ? t('results.powerupsUsed', { list: used }) : t('results.noPowerups')),
    summary.makeover && h('p', {}, t('results.makeover', summary.makeover)),
  );
}

function renderResults() {
  app.play?.timer.stop();
  const round = app.round;
  const summary = round.summary();

  if (round.phase === PHASES.MAIN_RESULTS) {
    sfx('roundEnd');
    round.endSounded = true;
    renderHeader();
    clear(main()).append(h('section', { class: 'card results' },
      h('h2', {}, t('results.title')),
      summaryBlock(summary, round.untimed),
      h('p', {}, t('results.makeoverIntro', { count: summary.wrong.length })),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary big', onclick: () => { round.startMakeover(); sfx('makeover'); renderPlay(); } }, t('results.startMakeover')),
        h('button', { type: 'button', onclick: () => { round.skipMakeover(); renderResults(); } }, t('results.skipMakeover'))),
    ));
    main().querySelector('.primary').focus();
    return;
  }

  // Phase DONE: save once, then show the final results.
  const isNew = app.progress.recordRound(bestSettings(round.mode), summary, round.mode);
  if (isNew.points || isNew.correct) sfx('newBest');
  else if (!round.endSounded) sfx('roundEnd');
  app.round = null;
  renderHeader();
  const c = ctx();
  const toPractise = summary.stillWrong.map((q) =>
    h('li', {}, h('span', { class: 'muted' }, round.mode.prompt(q, app.i18n, c)), ' → ',
      round.mode.ui === 'table' // Locate and Identify: the answer opens that element in the table (SPEC §O2)
        ? h('button', { type: 'button', class: 'link to-element', onclick: () => go(`table/${app.elements[q.answer - 1].symbol}`) }, round.mode.answerText(q, c))
        : h('strong', {}, round.mode.answerText(q, c))));
  clear(main()).append(h('section', { class: 'card results' },
    h('h2', {}, t('results.finalTitle')),
    isNew.points && h('p', { class: 'badge good' }, t('results.newBest')),
    isNew.correct && h('p', { class: 'badge good' }, t('results.newBestCorrect')),
    summaryBlock(summary, round.untimed),
    h('h3', {}, t('results.toPractise')),
    toPractise.length ? h('ul', { class: 'practise' }, toPractise) : h('p', {}, t('results.allCorrect')),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'primary big', onclick: startRound }, t('results.playAgain')),
      summary.stillWrong.some((q) => NEEDS_SOLUBILITY.includes(q.category))
        && h('button', { type: 'button', onclick: () => go('solubility') }, t('learn.open', { page: t('learn.solubility.name') })),
      h('button', { type: 'button', onclick: renderSetup }, t('results.changeSettings'))),
  ));
  main().querySelector('.primary').focus();
}

// ---------- Keyboard ----------

document.addEventListener('keydown', (e) => {
  // M mutes or unmutes, except while typing (SPEC §I4).
  if (e.key.toLowerCase() === 'm' && !e.target.closest('input, textarea, select') && !e.altKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    toggleMute();
    return;
  }
  const round = app.round;
  if (!round?.inProgress) return;
  const inField = Boolean(e.target.closest('input'));

  // Keys 1–6 (Alt+1–6 while typing) use power-ups (SPEC §D6).
  const n = Number(e.key);
  if (Number.isInteger(n) && n >= 1 && n <= 9 && (!inField || e.altKey) && !e.ctrlKey && !e.metaKey) {
    const kind = config.POWERUPS.KINDS[n - 1];
    if (kind) {
      e.preventDefault();
      if (kind === 'retry') startRetry();
      else usePowerup(kind);
    }
    return;
  }

  // A S D F pick answer buttons (SPEC §G3).
  if (!inField && !e.altKey && !e.ctrlKey && !e.metaKey && !round.answered && app.play?.answerBox?.pressKey(e.key)) {
    e.preventDefault();
    return;
  }

  // Enter moves on after answering, unless a button or field already has focus (it handles Enter itself).
  if (e.key === 'Enter' && round.answered && !e.target.closest('button, select, input')) {
    e.preventDefault();
    goNext();
  }
});

// ---------- Start ----------

async function init() {
  try {
    const [elements, ions, compounds, reactions, appearance, school, labData, textbook, exam8, ...locales] = await Promise.all([
      loadJson('data/elements.json'), loadJson('data/ions.json'), loadJson('data/compounds.json'), loadJson('data/reactions.json'),
      loadJson('data/appearance.json'), loadJson('data/school.json'), loadJson('data/labReactions.json'), loadJson('data/textbook.json'),
      loadJson('data/exam8.json'),
      ...config.LANGUAGES.map((l) => loadJson(`locales/${l}.json`)),
    ]);
    app.elements = elements;
    app.appearance = appearance;
    app.school = school;
    app.labData = labData;
    app.textbook = textbook;
    app.exam8 = exam8;
    app.chem = buildChem({ ions, compounds, reactions });
    app.locales = Object.fromEntries(config.LANGUAGES.map((l, i) => [l, locales[i]]));
    app.fallbackLocale = app.locales.en;
    app.progress = createProgress(window.localStorage, { missedWeight: config.MISSED_ITEM_WEIGHT });
    app.sound = createSound({ ...config.SOUND, ...(app.progress.sound ?? {}) });
    const savedSettings = app.progress.settings;
    if (savedSettings && MODES.some((m) => m.id === savedSettings.mode) && DIFFICULTIES.includes(savedSettings.difficulty)) {
      Object.assign(app.settings, savedSettings, {
        options: savedSettings.options ?? {}, powerups: savedSettings.powerups ?? true, timer: savedSettings.timer ?? true,
        chainStyle: savedSettings.chainStyle ?? 'normal',
      });
    }
    const saved = app.progress.language;
    // First visit: follow the browser language if we have it (SPEC §E6).
    const browser = (navigator.language ?? '').slice(0, 2).toLowerCase();
    const first = config.LANGUAGES.includes(browser) ? browser : config.DEFAULT_LANGUAGE;
    setLanguage(config.LANGUAGES.includes(saved) ? saved : first);
    route();
  } catch (err) {
    console.error(err);
    main().textContent = `Could not start the game: ${err.message}. Run "npm start" and open http://localhost:5173.`;
  }
}

init();
