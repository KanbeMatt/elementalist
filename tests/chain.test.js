// Chain Reactions (SPEC Part M) and the new reaction types (§M4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildChem, equationText, NEW_REACTION_TYPES } from '../js/core/chem/chem.js';
import { buildArrows, generateMap, checkEquation, nextEndless, keyElement, HELPERS, safeHints } from '../js/core/chain.js';
import { ChainGame, LIVES } from '../js/core/chainGame.js';
import { compoundsMode } from '../js/core/modes/compounds.js';
import { createRng } from '../js/core/random.js';
import { config } from '../js/config.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chem = buildChem({ ions: read('data/ions.json'), compounds: read('data/compounds.json'), reactions: read('data/reactions.json') });
const arrows = { easy: buildArrows(chem, 'easy'), medium: buildArrows(chem, 'medium'), hard: buildArrows(chem, 'hard') };
const eq = (id) => equationText(chem.reactions.find((r) => r.id === id));
const answerFor = (a) => `${a.reactions[0].reactants.join(' + ')} -> ${a.reactions[0].products.join(' + ')}`;

test('new reaction types (§M4)', () => {
  assert.equal(eq('oxideAcid:CuO+HCl'), 'CuO + 2HCl → CuCl₂ + H₂O');
  assert.equal(eq('oxideBase:CO2+NaOH'), 'CO₂ + 2NaOH → Na₂CO₃ + H₂O');
  assert.equal(eq('heating:Cu(OH)2'), 'Cu(OH)₂ → CuO + H₂O');
  assert.equal(eq('heating:CaCO3'), 'CaCO₃ → CaO + CO₂');
  assert.equal(eq('nonmetalOxygen:S+O2'), 'S + O₂ → SO₂');
  assert.equal(eq('nonmetalOxygen:SO2+O2'), '2SO₂ + O₂ → 2SO₃');
  assert.equal(eq('reduction:Fe2O3+CO'), 'Fe₂O₃ + 3CO → 2Fe + 3CO₂');
  assert.equal(eq('metalNonmetal:Fe+O2'), '3Fe + 2O₂ → Fe₃O₄');
  assert.equal(chem.reactions.find((r) => r.id === 'metalNonmetal:Fe+O2').level, 'hard');
  // Also Compounds categories, tagged NEW (§M10.5).
  for (const t of NEW_REACTION_TYPES) {
    const opt = compoundsMode.options.find((o) => o.id === `rx.${t}`);
    assert.ok(opt?.isNew, t);
  }
});

test('arrows: one thread on Easy, more on Medium and Hard (§M10.4)', () => {
  // Iron and copper compounds are Medium (Fe²⁺/Fe³⁺, Cu²⁺: §B5); Easy has e.g. the calcium and sulfur threads.
  assert.ok(arrows.medium.has('Fe>FeCl2'));
  assert.ok(arrows.medium.has('Cu(OH)2>CuO'));
  assert.ok(arrows.easy.has('CaCO3>CaO'));
  assert.ok(arrows.easy.has('S>SO2') && arrows.medium.has('SO2>SO3'));
  assert.ok(!arrows.easy.has('CaCl2>NaCl'), 'Easy stays on one thread');
  assert.ok(arrows.medium.has('FeCl2>NaCl'), 'Medium: shares Cl');
  assert.ok(arrows.easy.size < arrows.medium.size && arrows.medium.size < arrows.hard.size);
  for (const a of arrows.hard.values()) assert.ok(!HELPERS.has(a.from) && !HELPERS.has(a.to), a.key);
  assert.equal(keyElement('FeCl2', chem), 'Fe');
  assert.equal(keyElement('H2SO4', chem), 'S');
});

test('Normal maps: exactly 10 arrows, connected, at most 4 boxes per column (§M6)', () => {
  for (const d of ['easy', 'medium', 'hard']) {
    for (let seed = 1; seed <= 15; seed++) {
      const map = generateMap(arrows[d], { rng: createRng(seed) });
      assert.equal(map.arrows.length, 10, `${d} ${seed}`);
      const boxes = new Set(map.nodes.map((n) => n.formula));
      assert.ok(map.arrows.every((a) => boxes.has(a.from) && boxes.has(a.to)));
      assert.deepEqual(map.arrows.map((a) => a.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      assert.ok(Math.max(...map.nodes.map((n) => n.rows)) <= 4);
      const col = (f) => map.nodes.find((n) => n.formula === f).col;
      assert.ok(map.arrows.every((a) => col(a.to) === col(a.from) + 1), 'each arrow goes to the next column');
    }
  }
});

test('Endless: no repeated arrows (§M7)', () => {
  const used = new Set();
  let current = null;
  for (let i = 0; i < 60; i++) {
    const next = nextEndless(arrows.medium, current, used, createRng(i));
    assert.ok(!used.has(next.arrow.key), `repeat at step ${i}`);
    used.add(next.arrow.key);
    current = next.arrow.to;
  }
});

test('checking a typed equation (§M5, §M10)', () => {
  const fe = arrows.medium.get('Fe>FeCl2');
  const ok = (text, o) => checkEquation(text, fe, chem, o).correct;
  assert.ok(ok('Fe + 2HCl -> FeCl2 + H2'));
  assert.ok(ok('Fe + HCl → FeCl2 + H2'), 'coefficients optional');
  assert.ok(ok('HCl + Fe = H2 + FeCl2'), 'any order, = as arrow');
  assert.ok(!ok('Fe + 3HCl -> FeCl2 + H2'), 'typed coefficients must balance');
  assert.ok(!ok('Fe + HCl -> FeCl2 + H2', { requireBalanced: true }), 'switch on: must be balanced');
  assert.ok(ok('Fe + 2HCl -> FeCl2 + H2', { requireBalanced: true }));
  assert.deepEqual(checkEquation('Fe + HCl -> FeCl2', fe, chem).hints, [{ key: 'check.missing', params: { formulas: 'H₂' } }]);
  assert.equal(checkEquation('Fe + HCl FeCl2', fe, chem).hints[0].key, 'chain.check.noArrow');
  assert.equal(checkEquation('Zn + HCl -> FeCl2 + H2', fe, chem).hints[0].key, 'chain.check.needStart');
  // Any reaction that turns A into B counts: Fe + CuCl2 → FeCl2 + Cu as well as Fe + HCl.
  if (fe.reactions.some((r) => r.reactants.includes('CuCl2'))) assert.ok(ok('Fe + CuCl2 -> FeCl2 + Cu'));
});

test('Normal game: lives, retry on the same arrow, finishing (§M10.3, §M8)', () => {
  const g = new ChainGame({ style: 'normal', arrows: arrows.easy, chem, rng: createRng(4), points: config.POINTS, powerups: config.POWERUPS });
  assert.equal(g.lives, LIVES);
  assert.ok(!g.availableKinds().includes('retry'), 'no Second chance: retrying is always allowed');
  assert.ok(!g.availableKinds().includes('skip'), 'no Skip in Normal');
  g.select(1);
  const wrong = g.submit('x -> y', {});
  assert.equal(wrong.lifeLost, true);
  assert.equal(g.lives, 2);
  assert.equal(g.arrow.n, 1, 'the arrow stays open');
  g.inventory.add('shield');
  g.usePowerup('shield');
  assert.equal(g.submit('x -> y', {}).shielded, true);
  assert.equal(g.lives, 2);
  for (const a of g.map.arrows) {
    g.select(a.n);
    assert.equal(g.submit(answerFor(a), { timeLeftMs: null, totalMs: null }).result.correct, true, a.key);
  }
  assert.equal(g.over, true);
  assert.equal(g.summary().score, 10);
  assert.equal(g.summary().lifeBonus, 2 * 50);
});

test('Normal game ends at 0 lives', () => {
  const g = new ChainGame({ style: 'normal', arrows: arrows.easy, chem, rng: createRng(9) });
  g.select(2);
  for (let i = 0; i < 3; i++) g.submit('nope -> nothing');
  assert.equal(g.over, true);
  assert.equal(g.summary().unsolved.length, 10);
});

test('Endless game: moves on after a wrong answer, skip swaps the arrow', () => {
  const g = new ChainGame({ style: 'endless', arrows: arrows.medium, chem, rng: createRng(2), points: config.POINTS, powerups: config.POWERUPS });
  const first = g.current;
  g.submit('x -> y');
  assert.equal(g.lives, 2);
  g.advance();
  assert.notEqual(g.current.key, first.key);
  g.inventory.add('skip');
  const before = g.current.key;
  g.usePowerup('skip');
  assert.notEqual(g.current.key, before);
  const a = g.current;
  assert.equal(g.submit(answerFor(a), {}).result.correct, true);
  assert.equal(g.summary().chainLength, 1);
});

test('hints for an open Normal arrow never give the answer away (§M10.3)', () => {
  const mg = arrows.easy.get('Mg>MgSO4');
  const reveals = (hints) => hints.some((x) => JSON.stringify(x.params ?? {}).match(/H₂SO₄|HCl|H₂\b/));
  const wrongAcid = checkEquation('Mg + HCl -> MgSO4 + H2', mg, chem);
  assert.ok(reveals(wrongAcid.hints), 'the full hints do name substances (shown in Endless)');
  assert.deepEqual(safeHints(wrongAcid.hints, mg), [{ key: 'chain.check.wrongReaction', params: { from: 'Mg', to: 'MgSO₄' } }]);
  assert.ok(!reveals(safeHints(checkEquation('Mg + H2SO4 -> MgSO4', mg, chem).hints, mg)), 'not even a missing side product');
  // Hints about the form of the answer are kept.
  assert.equal(safeHints(checkEquation('Mg + H2SO4 MgSO4', mg, chem).hints, mg)[0].key, 'chain.check.noArrow');
  assert.equal(safeHints(checkEquation('Zn + H2SO4 -> MgSO4 + H2', mg, chem).hints, mg)[0].key, 'chain.check.needStart');
  assert.equal(safeHints(checkEquation('Mg + 3H2SO4 -> MgSO4 + H2', mg, chem).hints, mg)[0].key, 'chain.check.unbalanced');
});
