// Text answer box for typed answers (SPEC §B3): formula with live subscript preview, names, products.
import { h } from './dom.js';
import { display } from '../core/chem/formula.js';

export function createAnswerBox({ i18n, onSubmit }) {
  let kind = 'formula';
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

  function submit() {
    if (input.disabled || !input.value.trim()) return;
    onSubmit(input.value);
  }

  function updatePreview() {
    const showPreview = kind !== 'name' && input.value.trim() !== '';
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

  const root = h('div', { class: 'answer-box' }, h('div', { class: 'answer-row' }, input, button), preview);

  return {
    root,
    /** kind: 'formula' | 'name' | 'products' */
    reset(newKind) {
      kind = newKind;
      input.value = '';
      input.disabled = false;
      button.disabled = false;
      input.placeholder = i18n.t(`compounds.input.${kind}`);
      input.setAttribute('aria-label', input.placeholder);
      updatePreview();
      input.focus({ preventScroll: true });
    },
    /** Second chance: unlock the box again, keeping what was typed. */
    reopen() {
      input.disabled = false;
      button.disabled = false;
      input.select();
      input.focus({ preventScroll: true });
    },
    disable() {
      input.disabled = true;
      button.disabled = true;
    },
    get value() {
      return input.value;
    },
  };
}
