// Chain Reactions screens (SPEC Part M): the play screen (map or endless strip) and the results.
import { config } from '../config.js';
import { h, clear } from './dom.js';
import { createAnswerBox } from './answerBox.js';
import { createTimer } from './timer.js';
import { createChainView } from './chainView.js';
import { renderFeedbackLines } from './feedbackView.js';
import { display } from '../core/chem/formula.js';
import { equationText } from '../core/chem/chem.js';
import { compoundNames } from '../core/chem/names.js';
import { buildArrows, safeHints } from '../core/chain.js';
import { ChainGame } from '../core/chainGame.js';
import { tickFor, soundsFor } from '../core/sfx.js';
import { chainMode } from '../core/modes/chain.js';
import { withoutTimer } from '../core/powerups.js';
import { reactionRuleText } from '../core/modes/compounds.js';

/**
 * @param env { app, t, sfx, ctx, renderHeader, renderSetup, bestSettings, main }
 */
export function startChain(env) {
  const { app, t, sfx, ctx } = env;
  const untimed = app.settings.timer === false;
  const opts = { ...Object.fromEntries(chainMode.options.map((o) => [o.id, o.default])), ...app.settings.options.chain };
  const style = app.settings.chainStyle ?? 'normal';
  const game = new ChainGame({
    style,
    arrows: buildArrows(app.chem, app.settings.difficulty),
    chem: app.chem,
    points: config.POINTS,
    powerups: !app.settings.powerups ? null : untimed ? withoutTimer(config.POWERUPS) : config.POWERUPS,
    requireBalanced: Boolean(opts.balanced),
  });
  game.untimed = untimed;
  app.round = game; // keeps the language switch locked mid-round
  const fmt = (n) => app.i18n.formatNumber(n);
  const c = ctx();
  const nameOf = (f) => {
    const s = app.chem.get(f);
    return s ? compoundNames(s, app.i18n.chem, c.elementName).display : f;
  };
  const arrowText = (a) => `${display(a.from)} → ${display(a.to)}`;

  // ---------- Layout ----------
  const status = h('div', { class: 'status' });
  const powerBar = h('div', { class: 'powerbar', role: 'toolbar', 'aria-label': t('setup.group.powerups') });
  const promptText = h('p', { class: 'prompt chain-prompt', 'aria-live': 'polite' });
  const hintBox = h('div', { class: 'hint-box', hidden: true });
  const timerFill = h('div', { class: 'timer-fill' });
  const timerText = h('span', { class: 'timer-text' });
  const timerBox = h('div', { class: 'timer', hidden: true }, h('div', { class: 'timer-track' }, timerFill), timerText);
  const feedback = h('div', { class: 'feedback', hidden: true });
  const answerBox = createAnswerBox({ i18n: app.i18n, onSubmit: ({ text }) => answer(text) });
  const strip = h('div', { class: 'chain-strip', 'aria-label': t('chain.strip') });
  const drafts = new Map(); // Normal: what was typed for each arrow
  let lastTick = null;

  const timer = createTimer({
    seconds: config.CHAIN_TIME_SECONDS,
    onTick: (ms, fraction, frozen) => {
      timerFill.style.width = `${fraction * 100}%`;
      timerBox.classList.toggle('is-low', ms <= 5000 && !frozen);
      timerBox.classList.toggle('is-frozen', frozen);
      timerText.textContent = frozen ? `❄ ${t('play.frozen')}` : t('play.secondsLeft', { seconds: Math.ceil(ms / 1000) });
      const tick = tickFor(ms, lastTick, { frozen });
      if (tick) {
        lastTick = tick.second;
        sfx('tick', { last: tick.last });
      }
    },
    onExpire: () => answer(null),
  });

  const view = style === 'normal'
    ? createChainView({
      map: game.map,
      nameOf,
      label: (a) => t('chain.arrowLabel', { n: a.n, from: display(a.from), to: display(a.to) }),
      onSelect: select,
    })
    : null;

  const card = h('div', { class: 'card question-card chain-card' }, status, powerBar, promptText, hintBox, timerBox, answerBox.root, feedback);
  env.renderHeader();
  clear(env.main()).append(h('section', { class: 'play play-chain' }, card, view?.root ?? strip));
  app.play = { timer };

  // ---------- Status and power-ups ----------
  function renderStatus({ celebrate = false } = {}) {
    const pop = celebrate ? ' pop' : '';
    const hearts = h('span', { class: 'hud-lives', 'aria-label': t('chain.lives', { lives: game.lives }) },
      Array.from({ length: 3 }, (_, i) => h('span', { class: i < game.lives ? 'heart' : 'heart is-lost' }, '♥')));
    const progress = style === 'normal'
      ? t('chain.progress', { done: game.solved, total: game.map.arrows.length })
      : t('chain.length', { length: game.solved });
    const chips = [];
    if (game.shieldActive) chips.push(h('span', { class: 'chip chip-shield' }, `${config.POWERUPS.ICONS.shield} ${t('powerup.shield')}`));
    if (game.doubleLeft > 0) chips.push(h('span', { class: 'chip chip-double' }, `${config.POWERUPS.ICONS.double} ${t('feedback.doubleActive', { count: game.doubleLeft })}`));
    clear(status).append(
      h('div', { class: 'status-left' }, hearts, h('span', {}, progress), chips),
      h('div', { class: 'status-right' },
        h('span', { class: `hud-points${pop}` }, t('play.points', { points: fmt(game.points) })),
        game.streak >= 3 && h('span', { class: `hud-combo${pop}` }, t('play.combo', { combo: fmt(config.POINTS.COMBO.find(([s]) => game.streak >= s)?.[1] ?? 1) })),
        h('span', { class: `hud-streak${game.streak ? '' : ' is-zero'}${pop}` }, t('play.streak', { streak: game.streak })),
        h('button', { type: 'button', class: 'link', onclick: quit }, t('play.quit'))),
    );
  }

  function renderPowerBar({ flash = null } = {}) {
    const kinds = game.availableKinds();
    powerBar.hidden = !kinds.length;
    const all = config.POWERUPS.KINDS;
    clear(powerBar).append(...kinds.map((kind) => {
      const count = game.inventory.count(kind);
      const desc = t(kind === 'shield' ? 'chain.powerup.shield' : kind === 'scan' ? 'chain.powerup.scan' : `powerup.${kind}.desc`,
        { seconds: config.POWERUPS.FREEZE_SECONDS, count: config.POWERUPS.DOUBLE_ANSWERS });
      return h('button', {
        type: 'button',
        class: `power power-${kind}${count ? '' : ' is-empty'}${flash === kind ? ' flash' : ''}`,
        disabled: !game.canUse(kind),
        title: `${desc} · ${t('powerup.key', { key: all.indexOf(kind) + 1 })}`,
        'aria-label': `${t(`powerup.${kind}`)} ×${count}. ${desc}`,
        onclick: () => usePowerup(kind),
      },
      h('span', { class: 'power-key', 'aria-hidden': 'true' }, all.indexOf(kind) + 1),
      h('span', { class: 'power-icon', 'aria-hidden': 'true' }, config.POWERUPS.ICONS[kind]),
      h('span', { class: 'power-name' }, t(`powerup.${kind}`)),
      h('span', { class: 'power-count' }, `×${count}`));
    }));
  }

  function usePowerup(kind) {
    if (!game.canUse(kind)) return;
    const effect = game.usePowerup(kind);
    sfx(`power.${kind}`);
    if (kind === 'freeze') timer.freeze(effect.seconds * 1000);
    if (kind === 'scan') {
      hintBox.hidden = false;
      clear(hintBox).append(h('strong', {}, `${config.POWERUPS.ICONS.scan} ${t('hint.title')}: `), scanHint(effect.reaction));
    }
    if (kind === 'skip') {
      showEndless();
      renderPowerBar({ flash: kind });
      return;
    }
    renderStatus();
    renderPowerBar({ flash: kind });
  }

  /** "+ an acid", "heat it (t°)", "+ O₂ (t°)"… (§M8): the other reactant's kind, not its formula. */
  function scanHint(r) {
    const others = r.reactants.filter((f) => f !== game.arrow.from);
    if (!others.length) return t('chain.hint.heat');
    const kind = (f) => {
      const s = app.chem.get(f);
      if (['H2', 'O2', 'Cl2', 'CO', 'H2O'].includes(f)) return display(f);
      return t(`chain.hint.kind.${s?.category ?? (s?.kind === 'element' ? 'metal' : 'other')}`);
    };
    return t('chain.hint.add', { what: others.map(kind).join(' + ') }) + (r.condition ? ` (${t(`cond.${r.condition}`)})` : '');
  }

  // ---------- Questions ----------
  function startTimer() {
    lastTick = null;
    if (game.untimed) {
      timerBox.hidden = false;
      timerBox.classList.add('is-untimed');
      timerText.textContent = `∞ ${t('play.noTimeLimit')}`;
    } else {
      timerBox.hidden = false;
      timer.start(config.CHAIN_TIME_SECONDS);
    }
  }

  function openAnswer() {
    answerBox.reset('equation');
    hintBox.hidden = true;
  }

  function select(n) {
    if (game.over) return;
    if (game.selected && game.selected !== n) drafts.set(game.selected, answerBox.value);
    if (!game.select(n)) return;
    sfx('click');
    paintMap();
    const a = game.arrow;
    promptText.textContent = t('chain.prompt', { n: a.n, arrow: arrowText(a) });
    feedback.hidden = true;
    openAnswer();
    const draft = drafts.get(n);
    if (draft) answerBox.setValue?.(draft);
    renderPowerBar();
    startTimer();
  }

  function paintMap() {
    if (!view) return;
    for (const [n, a] of game.state) {
      const state = a.done ? 'correct' : n === game.selected ? 'selected' : a.tries ? 'wrong' : 'open';
      view.setState(n, state, { tries: a.tries });
    }
  }

  function showEndless() {
    const a = game.current;
    if (!a) return finish();
    promptText.textContent = '';
    if (a.newChain) promptText.append(h('span', { class: 'badge' }, t('chain.newChain')));
    promptText.append(t('chain.promptEndless', { arrow: arrowText(a) }));
    feedback.hidden = true;
    renderStrip();
    openAnswer();
    renderPowerBar();
    startTimer();
  }

  function renderStrip() {
    const items = game.history.slice(-8).map((x) => h('span', { class: `strip-step ${x.correct ? 'is-correct' : 'is-wrong'}` },
      display(x.from), h('span', { class: 'strip-arrow' }, x.correct ? ' ✓→ ' : ' ✗→ '), display(x.to)));
    const cur = game.current && h('span', { class: 'strip-step is-current' }, display(game.current.from), ' → ', display(game.current.to), ' ?');
    clear(strip).append(h('h3', {}, t('chain.strip')), h('div', { class: 'strip-row' }, items, cur));
  }

  /** Lines that explain a reaction (§M5): the rule, the balanced equation and its condition. */
  function explain(r) {
    const rule = reactionRuleText(r, c);
    const eq = equationText(r) + (r.condition ? `  (${t(`cond.${r.condition}`)})` : '');
    return [rule && { kind: 'info', text: rule }, { kind: 'equation', text: eq }].filter(Boolean);
  }

  function answer(text) {
    const a = game.arrow;
    if (!a || a.done || game.over) return;
    const meta = game.untimed || text === null ? { timeLeftMs: null, totalMs: null } : { timeLeftMs: timer.timeLeft(), totalMs: timer.totalMs };
    timer.stop();
    answerBox.disable();
    const out = game.submit(text, meta);
    const { result } = out;
    const lines = [];
    for (const s of soundsFor({ result, combo: out.combo, reward: out.reward, shielded: out.shielded }, { streak: game.streak, pointsConfig: config.POINTS })) sfx(s.name, s.params);
    if (out.lifeLost) sfx('lifeLost');

    const head = { kind: result.correct ? 'correct' : 'wrong', text: t(result.correct ? 'feedback.correct' : result.timeout ? 'feedback.timeout' : 'feedback.wrong') };
    const extras = [];
    if (result.correct && out.points) {
      extras.push({ kind: 'points', text: out.combo > 1 ? t('feedback.pointsCombo', { points: fmt(out.points), combo: fmt(out.combo) }) : t('feedback.points', { points: fmt(out.points) }) });
    }
    if (out.lifeLost) extras.push({ kind: 'wrong', text: t('chain.lifeLost', { lives: Math.max(0, game.lives) }) });
    if (out.shielded) extras.push({ kind: 'warning', text: `${config.POWERUPS.ICONS.shield} ${t('chain.shielded')}` });
    if (out.reward) extras.push({ kind: 'reward', text: `${config.POWERUPS.ICONS[out.reward]} ${t('feedback.reward', { streak: game.streak, powerup: t(`powerup.${out.reward}`) })}` });
    lines.push({ kind: 'headRow', head, extras });
    // Normal + wrong: the arrow stays open, so nothing may give the answer away (§M10.3).
    const reveal = result.correct || style === 'endless' || game.over;
    for (const w of result.warnings ?? []) lines.push({ kind: 'warning', text: t(w.key, w.params) });
    if (!result.correct && !result.timeout) {
      for (const hnt of reveal ? result.hints ?? [] : safeHints(result.hints ?? [], a)) lines.push({ kind: 'hint', text: t(hnt.key, hnt.params) });
    }
    if (reveal) lines.push(...explain(result.reaction));
    else lines.push({ kind: 'info', text: t('chain.tryAgain') });

    renderStatus({ celebrate: result.correct });
    renderPowerBar({ flash: out.reward });
    paintMap();
    feedback.hidden = false;
    const next = game.over
      ? h('button', { type: 'button', class: 'primary', onclick: finish }, t('play.finish'))
      : style === 'endless'
        ? h('button', { type: 'button', class: 'primary', onclick: () => { sfx('click'); game.advance(); showEndless(); } }, t('play.next'))
        : !result.correct
          ? h('button', { type: 'button', class: 'primary', onclick: () => retry() }, t('chain.retry'))
          : null;
    if (result.correct && style === 'normal') {
      drafts.delete(a.n);
      promptText.textContent = t('chain.pick');
      timerBox.hidden = true;
    }
    clear(feedback).append(h('div', { class: 'feedback-lines' }, renderFeedbackLines(lines)), ...[next].filter(Boolean));
    next?.focus({ preventScroll: true });
    if (style === 'endless') renderStrip();
  }

  function retry() {
    feedback.hidden = true;
    answerBox.reopen();
    renderPowerBar();
    startTimer();
  }

  function quit() {
    timer.stop();
    app.round = null;
    env.renderSetup();
  }

  // ---------- Results ----------
  function finish() {
    timer.stop();
    const summary = game.summary();
    const settings = env.bestSettings();
    const isNew = app.progress.recordRound(settings, { ...summary, correct: [], stillWrong: [] }, { itemKey: (q) => `chain:${q.key}` });
    sfx(isNew.points || isNew.correct ? 'newBest' : 'roundEnd');
    app.round = null;
    env.renderHeader();
    const used = Object.entries(summary.powerupsUsed).map(([k, n]) => `${config.POWERUPS.ICONS[k]} ${t(`powerup.${k}`)} ×${n}`).join(' · ');
    const unsolved = summary.unsolved.map((x) => {
      const r = x.reaction ?? x.reactions?.[0];
      return h('li', {}, h('span', { class: 'muted' }, `${x.n ? `(${x.n}) ` : ''}${arrowText(x)}: `), h('strong', {}, equationText(r)));
    });
    clear(env.main()).append(h('section', { class: 'card results' },
      h('h2', {}, t(game.lives > 0 ? 'chain.results.cleared' : 'chain.results.out')),
      isNew.points && h('p', { class: 'badge good' }, t('results.newBest')),
      style === 'endless' && isNew.correct && h('p', { class: 'badge good' }, t('chain.results.newLongest')),
      h('div', { class: 'summary' },
        h('p', { class: 'big-score' }, t('results.points', { points: fmt(summary.points) })),
        h('p', { class: 'sub-score' }, style === 'normal'
          ? t('chain.results.solved', { done: summary.score, total: summary.total })
          : t('chain.results.chain', { length: summary.chainLength }),
        ' · ', t('chain.results.lives', { lives: summary.livesLeft }),
        game.untimed && ` · ∞ ${t('play.noTimeLimit')}`),
        summary.lifeBonus > 0 && h('p', { class: 'muted' }, t('chain.results.lifeBonus', { points: fmt(summary.lifeBonus) })),
        h('p', { class: 'muted' }, t('results.bestStreak', { streak: summary.bestStreak }), ' · ', t('results.bestCombo', { combo: fmt(summary.bestCombo) })),
        app.settings.powerups && h('p', { class: 'muted' }, used ? t('results.powerupsUsed', { list: used }) : t('results.noPowerups'))),
      unsolved.length > 0 && h('h3', {}, t(style === 'normal' ? 'chain.results.unsolved' : 'chain.results.missed')),
      unsolved.length > 0 && h('ul', { class: 'practise' }, unsolved),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary big', onclick: () => { sfx('click'); startChain(env); } }, t('results.playAgain')),
        h('button', { type: 'button', onclick: env.renderSetup }, t('results.changeSettings'))),
    ));
    env.main().querySelector('.primary').focus();
  }

  // ---------- Keyboard: 1–6 (Alt while typing) use power-ups, like the other modes ----------
  function onKey(e) {
    if (app.round !== game) {
      document.removeEventListener('keydown', onKey);
      return;
    }
    const inField = Boolean(e.target.closest('input'));
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= 6 && (!inField || e.altKey) && !e.ctrlKey && !e.metaKey) {
      const kind = config.POWERUPS.KINDS[n - 1];
      if (kind) {
        e.preventDefault();
        usePowerup(kind);
      }
    }
  }
  document.addEventListener('keydown', onKey);

  // ---------- Start ----------
  renderStatus();
  renderPowerBar();
  if (style === 'normal') {
    paintMap();
    promptText.textContent = t('chain.pick');
    answerBox.reset('equation');
    answerBox.disable();
  } else {
    showEndless();
  }
}
