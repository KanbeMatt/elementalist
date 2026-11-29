import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { en, elements } from './helpers.js';
import { createI18n } from '../js/core/i18n.js';
import { FAMILIES } from '../js/core/elements.js';
import { DIFFICULTIES } from '../js/core/pools.js';
import { MODES } from '../js/core/modes/index.js';
import { config } from '../js/config.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? jsFiles(path.join(dir, d.name)) : d.name.endsWith('.js') ? [path.join(dir, d.name)] : []);
}

test('template parameters are filled in', () => {
  const i18n = createI18n(en);
  assert.equal(i18n.t('play.question', { n: 3, total: 10 }), 'Question 3 of 10');
  assert.equal(i18n.t('missing.key'), 'missing.key');
});

test('every element has an English name', () => {
  for (const el of elements) assert.ok(en.elements[el.number]?.[0], `no name for ${el.symbol}`);
});

test('every static t("…") key used in the code exists in en.json', () => {
  const missing = [];
  for (const file of jsFiles(path.join(root, 'js'))) {
    const src = fs.readFileSync(file, 'utf8');
    for (const [, key] of src.matchAll(/\bt\(\s*'([\w.-]+)'/g)) {
      if (!(key in en.messages)) missing.push(`${path.basename(file)}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('dynamic keys exist (families, difficulties, modes, languages)', () => {
  const keys = [
    ...FAMILIES.map((f) => `family.${f}`),
    ...DIFFICULTIES.flatMap((d) => [`difficulty.${d}`, `difficulty.${d}.desc`]),
    ...MODES.flatMap((m) => [`mode.${m.id}.name`, `mode.${m.id}.desc`]),
    ...MODES.flatMap((m) => (m.options ?? []).flatMap((o) => [`mode.${m.id}.option.${o.id}`, `mode.${m.id}.option.${o.id}.desc`])),
    ...config.LANGUAGES.map((l) => `lang.${l}`),
  ];
  assert.deepEqual(keys.filter((k) => !(k in en.messages)), []);
});

test('every configured language has a locale file', () => {
  for (const lang of config.LANGUAGES) {
    assert.ok(fs.existsSync(path.join(root, 'locales', `${lang}.json`)), `locales/${lang}.json`);
  }
});

test('numbers use the locale format', () => {
  assert.equal(createI18n(en).formatNumber(35.5), '35.5');
  assert.equal(createI18n({ ...en, locale: 'vi' }).formatNumber(35.5), '35,5');
});
