// Mock test screens (SPEC Part P): the test, then the marked paper.
import { h, clear } from './dom.js';
import { renderFeedbackLines } from './feedbackView.js';
import { display, displayIon } from '../core/chem/formula.js';
import { compoundNames } from '../core/chem/names.js';
import { breakdown } from '../core/chem/explain.js';
import { massTable } from '../core/chem/moles.js';
import { prettyEquation } from '../core/chem/equation.js';
import { EXAM, generateExam, markExam, weakLessons } from '../core/exam/grade8.js';

const EXAM_ID = 'k8-hk1';
const LETTERS = ['A', 'B', 'C', 'D'];
const HEATED = ['metalNonmetal', 'nonmetalOxygen'];

/**
 * @param env { app, t, sfx, ctx, renderHeader, renderSetup, main }
 */
export function startExam(env, { seed = Date.now() } = {}) {
  const { app, t, sfx } = env;
  const c = env.ctx();
  const lang = app.i18n.locale;
  const untimed = app.settings.timer === false;
  const exam = generateExam({ chem: app.chem, masses: massTable(app.elements), bank: app.exam8, seed, recent: app.progress.examSeen(EXAM_ID) });
  app.progress.addExamSeen(EXAM_ID, exam.keys); // even if the test is left early
  const answers = { choice: exam.choice.map(() => null), fill: exam.fill.map((q) => q.blanks.map(() => '')) };
  app.round = { exam }; // locks the language and the Learn tab while the test runs
  env.renderHeader();

  // ---------- Turning pieces into text ----------
  const nameOf = (f) => {
    const s = app.chem.get(f);
    return s ? compoundNames(s, app.i18n.chem, c.elementName).display : display(f);
  };
  const lowerFirst = (s) => s.charAt(0).toLocaleLowerCase(lang) + s.slice(1); // element names start with a capital
  const number = (n) => app.i18n.formatExact(n);
  const local = (text) => text[lang] ?? text.vi;

  /** An equation as text and inputs; the blank (if any) becomes `blankNode`, or its mark (? or x). */
  function equation(eq, blankNode = null) {
    const out = [];
    const side = (list, key, offset) => list.forEach((f, i) => {
      if (i > 0) out.push(' + ');
      const coef = eq.coefficients[offset + i];
      const here = eq.blank && eq.blank.side === key && eq.blank.index === i;
      const coefText = coef > 1 ? String(coef) : '';
      if (here && (eq.blank.what === 'coef' || eq.blank.mark === 'x')) out.push(blankNode ?? h('strong', { class: 'exam-gap' }, eq.blank.mark ?? '…'), display(f));
      else if (here) out.push(coefText, blankNode ?? h('strong', { class: 'exam-gap' }, eq.blank.mark ?? '…'));
      else out.push(coefText + display(f));
    });
    side(eq.reactants, 'reactants', 0);
    out.push(HEATED.includes(eq.type) || eq.condition === 'heat' ? ' —t°→ ' : ' → ');
    side(eq.products, 'products', eq.reactants.length);
    return out;
  }
  const equationText = (eq) => equation(eq).map((x) => (typeof x === 'string' ? x : x.textContent)).join('');

  /** A piece as plain text (for t() params). */
  function text(p) {
    if (p === null || p === undefined) return '';
    if (typeof p === 'number') return number(p);
    if (typeof p === 'string') return p;
    if (p.f) return display(p.f);
    if (p.name) return p.lower ? lowerFirst(nameOf(p.name)) : nameOf(p.name);
    if (p.list) return p.list.map(display).join(', ');
    if (p.ion) return displayIon(p.ion[0], p.ion[1]);
    if (p.text) return local(p.text);
    if (p.eq) return equationText(p.eq);
    if (p.key) return t(p.key, params(p.params));
    return '';
  }
  const params = (ps = {}) => Object.fromEntries(Object.entries(ps).map(([k, v]) => [k, text(v)]));

  /** A piece as nodes: an equation keeps its blank mark in bold. */
  const nodes = (p) => (p?.eq ? equation(p.eq) : p?.key && Object.values(p.params ?? {}).some((v) => v?.eq)
    ? withEquation(p) : [text(p)]);
  // "Complete: {equation}" with the equation drawn as nodes.
  function withEquation(p) {
    const [name, eqPiece] = Object.entries(p.params).find(([, v]) => v?.eq);
    const marker = '\u0000';
    const s = t(p.key, { ...params(p.params), [name]: marker });
    const [before, after = ''] = s.split(marker);
    return [before, h('span', { class: 'exam-eq' }, equation(eqPiece.eq)), after];
  }

  // ---------- The paper ----------
  const timerText = h('span', { class: 'exam-timer', 'aria-live': 'off' });
  const status = h('p', { class: 'exam-status', role: 'status' });
  const submitButton = h('button', { type: 'button', class: 'primary', onclick: () => trySubmit() }, t('exam.submit'));
  const confirmBox = h('div', { class: 'exam-confirm', hidden: true });

  const choiceList = exam.choice.map((q, i) => h('li', { class: 'exam-q' },
    h('p', { class: 'exam-prompt' }, h('strong', {}, t('exam.question', { n: i + 1 })), ' ', nodes(q.prompt)),
    h('div', { class: `exam-options${q.options.some((o) => (o?.name ? nameOf(o.name) : text(o)).length > 28) ? ' is-long' : ''}`, role: 'radiogroup' }, q.options.map((o, j) => h('label', { class: 'exam-option' },
      h('input', { type: 'radio', name: `q${i}`, value: j, onchange: () => { answers.choice[i] = j; updateStatus(); } }),
      h('span', { class: 'exam-letter' }, `${LETTERS[j]}.`), ' ', o?.name ? nameOf(o.name) : text(o))))));

  const blankInput = (i, j, wide = false) => h('input', {
    type: 'text', class: `exam-blank${wide ? ' is-wide' : ''}`, autocomplete: 'off', spellcheck: false,
    'aria-label': t('exam.blank', { n: j + 1 }),
    oninput: (e) => { answers.fill[i][j] = e.target.value; updateStatus(); },
  });

  /** Shows typed formulas with small numbers, so slips are easy to spot. */
  const previewed = (node, input, pretty) => {
    const preview = h('span', { class: 'exam-preview', 'aria-hidden': 'true' });
    input.forEach((el) => el.addEventListener('input', () => { preview.textContent = pretty(); }));
    return [node, preview];
  };
  const formulaBlank = (i, j) => {
    const input = blankInput(i, j);
    return previewed(input, [input], () => (/\d/.test(input.value) ? display(input.value) : ''));
  };
  /** Two boxes with an arrow between them; saved as one line of text. */
  function equationBlank(i, j) {
    const side = (key) => h('input', {
      type: 'text', class: 'exam-blank is-side', autocomplete: 'off', spellcheck: false, 'aria-label': t(key), placeholder: t(key),
      oninput: () => { answers.fill[i][j] = left.value.trim() || right.value.trim() ? `${left.value} → ${right.value}` : ''; updateStatus(); },
    });
    const left = side('exam.eq.left');
    const right = side('exam.eq.right');
    return h('div', { class: 'exam-write' }, previewed(h('span', { class: 'exam-write-row' }, left, ' → ', right), [left, right],
      () => (answers.fill[i][j] ? prettyEquation(answers.fill[i][j]) : '')));
  }

  function fillQuestion(q, i) {
    const items = q.blanks.map((b, j) => {
      const label = h('span', { class: 'exam-sub' }, `${String.fromCharCode(97 + j)}) `);
      if (b.answer.type === 'equation') return h('li', {}, label, text(b.shown), equationBlank(i, j));
      if (b.shown.eq) return h('li', {}, label, h('span', { class: 'exam-eq' }, equation(b.shown.eq, blankInput(i, j))));
      if (b.shown.text) {
        const [before, after = ''] = local(b.shown.text).split('___');
        return h('li', {}, label, before, blankInput(i, j), after);
      }
      if (b.answer.type === 'number') {
        const unit = { n: 'mol', m: 'g', V: 'L' }[b.answer.unit];
        return h('li', {}, label, text(b.shown), ' = ', blankInput(i, j), ` ${unit}`);
      }
      return h('li', {}, label, text(b.shown), ' ', b.answer.type === 'name' ? blankInput(i, j, true) : formulaBlank(i, j));
    });
    return h('li', { class: 'exam-q' },
      h('p', { class: 'exam-prompt' }, h('strong', {}, t('exam.fillQuestion', { n: i + 1, marks: number(q.blanks.length * EXAM.blankMark) })), ' ', nodes(q.prompt)),
      h('ol', { class: 'exam-blanks' }, items));
  }

  function updateStatus() {
    const left = missing();
    status.textContent = left ? t('exam.left', { n: left }) : t('exam.allDone');
  }
  const missing = () => answers.choice.filter((a) => a === null).length + answers.fill.flat().filter((a) => !a.trim()).length;

  function trySubmit() {
    sfx('click');
    const left = missing();
    if (!left) return submit();
    clear(confirmBox).append(
      h('p', { class: 'lab-warn' }, t('exam.confirm', { n: left })),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', onclick: () => submit() }, t('exam.submitAnyway')),
        h('button', { type: 'button', onclick: () => { confirmBox.hidden = true; } }, t('exam.keepGoing'))));
    confirmBox.hidden = false;
    confirmBox.scrollIntoView?.({ block: 'center' });
  }

  // ---------- Time ----------
  let interval = null;
  let ends = 0;
  function tick() {
    const left = Math.max(0, ends - Date.now());
    const m = Math.floor(left / 60000);
    const s = Math.floor((left % 60000) / 1000);
    timerText.textContent = t('exam.time', { time: `${m}:${String(s).padStart(2, '0')}` });
    timerText.classList.toggle('is-low', left < 5 * 60000);
    if (left === 0) submit({ timeUp: true });
  }
  if (!untimed) {
    ends = Date.now() + EXAM.seconds * 1000;
    interval = setInterval(tick, 500);
    tick();
  } else timerText.textContent = t('exam.untimed');

  clear(env.main()).append(h('section', { class: 'card exam' },
    h('header', { class: 'exam-head' },
      h('div', {}, h('h2', {}, t('exam.title')), h('p', { class: 'muted' }, t('exam.subtitle'))),
      timerText),
    h('p', { class: 'muted' }, t('exam.rules')),
    h('h3', {}, t('exam.part1', { marks: number(EXAM.choices * EXAM.choiceMark) })),
    h('ol', { class: 'exam-list' }, choiceList),
    h('h3', {}, t('exam.part2', { marks: number(exam.fill.reduce((s, q) => s + q.blanks.length, 0) * EXAM.blankMark) })),
    h('p', { class: 'muted' }, t('exam.part2.tip')),
    h('ol', { class: 'exam-list' }, exam.fill.map(fillQuestion)),
    h('div', { class: 'exam-foot' }, status, confirmBox, h('div', { class: 'actions' }, submitButton,
      h('button', { type: 'button', onclick: () => quit() }, t('exam.quit'))))));
  updateStatus();

  function stop() {
    clearInterval(interval);
    interval = null;
  }

  function quit() {
    stop();
    app.round = null;
    env.renderSetup();
  }

  // ---------- Marking ----------
  function submit({ timeUp = false } = {}) {
    if (!app.round || app.round.exam !== exam) return;
    stop();
    const result = markExam(exam, answers, { chem: app.chem, chemNames: app.i18n.chem, elementName: c.elementName, lang });
    const best = app.progress.recordExam(EXAM_ID, result.mark);
    app.round = null;
    env.renderHeader();
    sfx(result.mark >= 5 ? 'round.end' : 'wrong');
    showResults(result, { timeUp, best });
  }

  function lessonName(l) {
    const lesson = app.exam8.lessons[l];
    return lesson ? local(lesson) : t('exam.lesson', { n: l });
  }
  const pageNote = (page) => h('p', { class: 'exam-page muted' }, t('exam.page', { page }));

  function explanation(item) {
    const lines = item.why.map((w) => h('p', { class: 'exam-why' }, w.text ? local(w.text) : t(w.key, params(w.params))));
    const blocks = item.show.map((f) => app.chem.get(f)).filter(Boolean).map((s) => breakdown(s, { i18n: app.i18n, elementName: c.elementName })).filter(Boolean);
    return [...lines, ...renderFeedbackLines(blocks), pageNote(item.page)];
  }

  function rightAnswer(b) {
    const a = b.answer;
    if (a.type === 'equation') return equationText(a.reaction);
    if (a.type === 'formula') return display(a.formula);
    if (a.type === 'name') return nameOf(a.formula);
    if (a.type === 'coef') return String(a.value);
    if (a.type === 'number') return `${number(a.value)} ${{ n: 'mol', m: 'g', V: 'L' }[a.unit]}`;
    return (a.answers[lang] ?? a.answers.vi)[0];
  }

  function showResults(result, { timeUp, best }) {
    const record = app.progress.examRecord(EXAM_ID);
    const weak = weakLessons(result);
    const optionText = (o) => (o?.name ? nameOf(o.name) : text(o));
    const mark = (ok, credit = 0) => h('span', { class: `exam-tick ${ok ? 'is-right' : credit ? 'is-half' : 'is-wrong'}` }, ok ? '✓' : credit ? '½' : '✗');

    const choiceReview = exam.choice.map((q, i) => {
      const mine = answers.choice[i];
      const ok = result.choice[i];
      return h('li', { class: `exam-q ${ok ? 'is-right' : 'is-wrong'}` },
        h('p', { class: 'exam-prompt' }, mark(ok), ' ', h('strong', {}, t('exam.question', { n: i + 1 })), ' ', nodes(q.prompt)),
        h('p', {}, t('exam.yours'), ' ', mine === null ? h('em', {}, t('exam.none')) : `${LETTERS[mine]}. ${optionText(q.options[mine])}`),
        !ok && h('p', { class: 'exam-right' }, t('exam.right'), ' ', `${LETTERS[q.answer]}. ${optionText(q.options[q.answer])}`),
        h('div', { class: 'exam-explain' }, explanation(q)));
    });

    const fillReview = exam.fill.map((q, i) => h('li', { class: 'exam-q' },
      h('p', { class: 'exam-prompt' }, h('strong', {}, t('exam.fillQuestion', { n: i + 1, marks: number(q.blanks.length * EXAM.blankMark) })), ' ', nodes(q.prompt)),
      h('ol', { class: 'exam-blanks' }, q.blanks.map((b, j) => {
        const r = result.fill[i][j];
        const typed = answers.fill[i][j].trim();
        const shown = b.shown.eq ? h('span', { class: 'exam-eq' }, equation(b.shown.eq)) : b.shown.text ? local(b.shown.text).replace('___', '…') : text(b.shown);
        return h('li', { class: r.correct ? 'is-right' : r.credit ? 'is-half' : 'is-wrong' },
          mark(r.correct, r.credit), ' ', h('span', { class: 'exam-sub' }, `${String.fromCharCode(97 + j)}) `), shown,
          h('p', {}, t('exam.yours'), ' ', typed ? (b.answer.type === 'equation' ? prettyEquation(typed) : typed) : h('em', {}, t('exam.none'))),
          r.problem && h('p', { class: 'fb fb-warning' }, t(r.problem.key, r.problem.params)),
          r.warnings.map((w) => h('p', { class: 'fb fb-warning' }, t(w.key, w.params))),
          !r.correct && h('p', { class: 'exam-right' }, t('exam.right'), ' ', rightAnswer(b)),
          h('div', { class: 'exam-explain' }, explanation(b)));
      }))));

    const lessons = Object.entries(result.lessons).sort((a, b) => a[0] - b[0]);
    clear(env.main()).append(h('section', { class: 'card exam exam-results' },
      h('h2', {}, t('exam.results')),
      timeUp && h('p', { class: 'lab-warn' }, t('exam.timeUp')),
      h('p', { class: 'exam-mark' }, h('strong', {}, number(result.mark)), ' / 10'),
      best && record.last.length > 1 && h('p', { class: 'exam-best' }, t('exam.newBest')),
      h('p', {}, t('exam.parts', { choice: number(result.parts.choice), fill: number(result.parts.fill) })),
      record && h('p', { class: 'muted' }, t('exam.record', { best: number(record.best), last: record.last.map(number).join(' · ') })),
      h('table', { class: 'exam-lessons' },
        h('thead', {}, h('tr', {}, h('th', {}, t('exam.lessonCol')), h('th', {}, t('exam.marksCol')))),
        h('tbody', {}, lessons.map(([l, v]) => h('tr', { class: weak.includes(Number(l)) ? 'is-weak' : null },
          h('td', {}, lessonName(l)), h('td', {}, `${number(v.got)} / ${number(v.of)}`))))),
      weak.length ? h('p', { class: 'lab-warn' }, t('exam.revise', { lessons: weak.map(lessonName).join('; ') })) : h('p', {}, t('exam.wellDone')),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', onclick: () => startExam(env) }, t('exam.again')),
        h('button', { type: 'button', onclick: () => env.renderSetup() }, t('exam.home'))),
      h('h3', {}, t('exam.part1', { marks: number(EXAM.choices * EXAM.choiceMark) })),
      h('ol', { class: 'exam-list' }, choiceReview),
      h('h3', {}, t('exam.part2', { marks: number(exam.fill.reduce((s, q) => s + q.blanks.length, 0) * EXAM.blankMark) })),
      h('ol', { class: 'exam-list' }, fillReview),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', onclick: () => startExam(env) }, t('exam.again')),
        h('button', { type: 'button', onclick: () => env.renderSetup() }, t('exam.home')))));
    window.scrollTo?.(0, 0);
  }
}
