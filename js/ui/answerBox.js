// Answer box for typed answers (SPEC §B3): formula with live subscript preview, names, products,
// and a row of coefficient boxes for Balancing (SPEC §F3).
// onSubmit receives { text } or { coefficients: string[] }.
import { h, clear } from './dom.js';
import { display } from '../core/chem/formula.js';

export function createAnswerBox({ i18n, onSubmit }) {
  let kind = 'formula';
  let boxes = []; // coefficient inputs, one per formula
  const input = h('input', {
    type: 'text',
    class: 'answer-input',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    'aria-label': i18n.t('compounds.input.formula'),
  });
  const previewText = h('span', { class: 'preview-text' });
  const preview = h('p', { class: 'preview' }, h('span', { class: 'muted' }, i18n.t('compounds.input.preview')), ' ', previewText);
  const button = h('button', { type: 'button', class: 'primary', onclick: submit }, i18n.t('compounds.input.check'));
  const equation = h('div', { class: 'coef-equation' });
  const coefNote = h('p', { class: 'coef-note muted' });
  const row = h('div', { class: 'answer-row' }, input, equation, button);

  const isCoef = () => kind === 'coefficients';

  function submit() {
    if (button.disabled) return;
    if (isCoef()) {
      if (boxes.some((b) => b.value === '0')) {
        const zero = boxes.find((b) => b.value === '0');
        zero.classList.remove('shake');
        void zero.offsetWidth; // restart the animation
        zero.classList.add('shake');
        coefNote.textContent = i18n.t('check.coefMin');
        zero.focus();
        return;
      }
      onSubmit({ coefficients: boxes.map((b) => b.value) });
      return;
    }
    if (!input.value.trim()) return;
    onSubmit({ text: input.value });
  }

  function updatePreview() {
    const showPreview = !isCoef() && kind !== 'name' && input.value.trim() !== '';
    preview.hidden = !showPreview;
    previewText.textContent = showPreview ? display(input.value) : '';
  }

  input.addEventListener('input', updatePreview);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  });

  function coefKeydown(e, i) {
    const box = boxes[i];
    const move = (to) => {
      e.preventDefault();
      const target = boxes[Math.max(0, Math.min(boxes.length - 1, to))];
      target.focus();
      target.select();
    };
    if (e.key === 'Enter') { e.preventDefault(); submit(); return; }
    if (e.key === ' ') return move(i + 1);
    if (e.key === 'ArrowRight' && box.selectionStart === box.value.length) return move(i + 1);
    if (e.key === 'ArrowLeft' && box.selectionStart === 0) return move(i - 1);
    if (e.key === 'Backspace' && box.value === '' && i > 0) return move(i - 1);
  }

  /** One small box before each formula: [ ] Al + [ ] O₂ → [ ] Al₂O₃ */
  function buildEquation({ formulas, reactants }) {
    boxes = formulas.map((f, i) => {
      const box = h('input', {
        type: 'text',
        class: 'coef-box',
        inputmode: 'numeric',
        maxlength: '2',
        autocomplete: 'off',
        placeholder: '1',
        'aria-label': i18n.t('compounds.input.coefLabel', { formula: display(f) }),
      });
      box.addEventListener('input', () => {
        box.value = box.value.replace(/\D/g, '');
        box.classList.remove('shake');
        coefNote.textContent = '';
      });
      box.addEventListener('keydown', (e) => coefKeydown(e, i));
      return box;
    });
    clear(equation).append(...formulas.flatMap((f, i) => [
      i > 0 && h('span', { class: 'coef-op' }, i === reactants ? '→' : '+'),
      h('span', { class: 'coef-term' }, boxes[i], h('span', { class: 'coef-formula' }, display(f))),
    ].filter(Boolean)));
  }

  const root = h('div', { class: 'answer-box' }, row, preview, coefNote);

  return {
    root,
    /** kind: 'formula' | 'name' | 'products' | 'coefficients'; data: { formulas, reactants } for coefficients. */
    reset(newKind, data = null) {
      kind = newKind;
      root.classList.toggle('is-coef', isCoef());
      input.hidden = isCoef();
      equation.hidden = !isCoef();
      coefNote.textContent = '';
      button.disabled = false;
      if (isCoef()) {
        buildEquation(data);
        coefNote.textContent = i18n.t('compounds.input.coefficients');
        updatePreview();
        boxes[0]?.focus({ preventScroll: true });
        return;
      }
      input.value = '';
      input.disabled = false;
      input.placeholder = i18n.t(`compounds.input.${kind}`);
      input.setAttribute('aria-label', input.placeholder);
      updatePreview();
      input.focus({ preventScroll: true });
    },
    /** Second chance: unlock again, keeping what was typed. */
    reopen() {
      button.disabled = false;
      if (isCoef()) {
        boxes.forEach((b) => { b.disabled = b.classList.contains('is-locked'); });
        const first = boxes.find((b) => !b.disabled);
        first?.focus({ preventScroll: true });
        first?.select();
        return;
      }
      input.disabled = false;
      input.select();
      input.focus({ preventScroll: true });
    },
    disable() {
      input.disabled = true;
      button.disabled = true;
      boxes.forEach((b) => { b.disabled = true; });
    },
    /** Scan in Balancing: fill in one coefficient and lock it (SPEC §F6). */
    lockCoefficient(index, value) {
      const box = boxes[index];
      if (!box) return;
      box.value = String(value);
      box.disabled = true;
      box.classList.add('is-locked');
      const next = boxes.find((b) => !b.disabled);
      next?.focus({ preventScroll: true });
    },
    get value() {
      return isCoef() ? boxes.map((b) => b.value) : input.value;
    },
  };
}
