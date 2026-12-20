// Answer box for typed answers (SPEC §B3): formula with live subscript preview, names, products,
// a row of coefficient boxes for Balancing (SPEC §F3), and answer buttons for Classification (SPEC §G3).
// onSubmit receives { text }, { coefficients: string[] } or { choice }.
import { h, clear } from './dom.js';
import { display } from '../core/chem/formula.js';
import { previewIon } from '../core/chem/ion.js';

/** Keys for answer buttons 1–4 (keys 1–6 belong to power-ups, SPEC §G10). */
export const CHOICE_KEYS = ['a', 's', 'd', 'f'];

export function createAnswerBox({ i18n, onSubmit }) {
  let kind = 'formula';
  let ionFormulas = []; // known ion formulas, to read "SO42-" as SO₄²⁻ in the preview
  let boxes = []; // coefficient inputs, one per formula
  let choiceButtons = []; // { id, button }
  let choicesOpen = false;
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
  const choiceRow = h('div', { class: 'choice-row' });
  const unitLabel = h('span', { class: 'answer-unit', hidden: true }); // mole calculations: mol, g or L (SPEC §N5)
  const row = h('div', { class: 'answer-row' }, input, unitLabel, equation, button);

  const isCoef = () => kind === 'coefficients';
  const isChoice = () => kind === 'choice';

  function pick(id) {
    if (!choicesOpen) return;
    const c = choiceButtons.find((x) => x.id === id);
    if (!c || c.button.disabled) return;
    choicesOpen = false;
    choiceButtons.forEach((x) => { x.button.disabled = true; });
    c.button.classList.add('is-picked');
    onSubmit({ choice: id });
  }

  function buildChoices(choices) {
    choiceButtons = choices.map((c, i) => {
      const key = CHOICE_KEYS[i];
      const button = h('button', {
        type: 'button',
        class: 'choice',
        'aria-keyshortcuts': key.toUpperCase(),
        onclick: () => pick(c.id),
      }, h('span', { class: 'choice-key', 'aria-hidden': 'true' }, key.toUpperCase()), h('span', { class: 'choice-label' }, c.label));
      return { id: c.id, button };
    });
    clear(choiceRow).append(...choiceButtons.map((c) => c.button));
    choiceRow.style.setProperty('--n', choices.length);
  }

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
    const showPreview = ['formula', 'products', 'productsOrNone', 'ion', 'equation'].includes(kind) && input.value.trim() !== '';
    preview.hidden = !showPreview;
    previewText.textContent = !showPreview ? '' : kind === 'ion' ? previewIon(input.value, ionFormulas) : display(input.value);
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

  const root = h('div', { class: 'answer-box' }, row, choiceRow, preview, coefNote);

  return {
    root,
    /** kind: 'formula' | 'name' | 'products' | 'coefficients'; data: { formulas, reactants } for coefficients. */
    reset(newKind, data = null) {
      kind = newKind;
      ionFormulas = data?.ions ?? [];
      unitLabel.hidden = kind !== 'number';
      unitLabel.textContent = data?.unit ?? '';
      input.inputMode = kind === 'number' ? 'decimal' : 'text';
      root.classList.toggle('is-coef', isCoef());
      root.classList.toggle('is-choice', isChoice());
      row.hidden = isChoice();
      choiceRow.hidden = !isChoice();
      if (isChoice()) {
        buildChoices(data.choices);
        choicesOpen = true;
        coefNote.textContent = '';
        preview.hidden = true;
        return;
      }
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
      if (isChoice()) {
        choicesOpen = true;
        choiceButtons.forEach((c) => {
          c.button.disabled = c.button.classList.contains('is-removed') || c.button.classList.contains('is-picked');
          if (c.button.classList.contains('is-picked')) c.button.classList.replace('is-picked', 'is-wrong');
        });
        return;
      }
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
      choicesOpen = false;
      choiceButtons.forEach((c) => { c.button.disabled = true; });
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
    /** Scan on 4 buttons: take two wrong ones away (SPEC §G6). */
    removeChoices(ids) {
      for (const c of choiceButtons.filter((x) => ids.includes(x.id))) {
        c.button.disabled = true;
        c.button.classList.add('is-removed');
      }
    },
    /** After answering: the right button cyan, a wrong pick magenta. */
    markChoices(answer, picked) {
      for (const c of choiceButtons) {
        c.button.classList.remove('is-picked');
        if (c.id === answer) c.button.classList.add('is-right');
        else if (c.id === picked) c.button.classList.add('is-wrong');
      }
    },
    /** A S D F → buttons 1–4. Returns true if the key was used. */
    pressKey(key) {
      if (!isChoice() || !choicesOpen) return false;
      const i = CHOICE_KEYS.indexOf(key.toLowerCase());
      if (i < 0 || !choiceButtons[i]) return false;
      pick(choiceButtons[i].id);
      return true;
    },
    /** Puts text back in the box (Chain Reactions keeps what was typed for each arrow). */
    setValue(text) {
      input.value = text;
      updatePreview();
    },
    get value() {
      return isCoef() ? boxes.map((b) => b.value) : input.value;
    },
  };
}
