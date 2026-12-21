// Learn: the lab, where ions join into compounds and compounds react (SPEC §O4, §O5).
import { h, clear } from '../dom.js';
import { display, displayIon } from '../../core/chem/formula.js';
import { compoundNames } from '../../core/chem/names.js';
import { LEVELS } from '../../core/chem/chem.js';
import { chartCell } from '../../core/learn/solubilityChart.js';
import { BENCH_LIMIT, chargeSum, combine, findSubstance, formulaParts, ionById, labIons, partsOf, suggest, suggestionIndex } from '../../core/learn/lab.js';
import { ELECTRO, STRENGTHS, buildMixes, effectsOf, equationParts, labChem, mix, optionLabel, settle, solidLook } from '../../core/learn/mix.js';
import { reactionRuleText } from '../../core/modes/compounds.js';
import { beyondSeries, textbookRefs } from '../../core/learn/textbook.js';
import { blockSvg, ionSvg } from './pieces.js';
import { createBeaker } from './beaker.js';

// Kept between visits, e.g. after changing the language.
// An item is { id, ion: ionId, x, y } or { id, formula, x, y }; x and y are its centre, 0–1 across the bench.
const view = { level: 'medium', items: [], undo: [], selected: null, nextId: 1 };
let lab = null; // { chem, mixes }: built on the first visit

const DRAG_FROM = 6; // px: a shorter move is a click
const FLY_MS = 480;
const STAGGER_MS = 130;
const ADMIRE_MS = 2200; // how long the finished block stays before it becomes a card
const REACT_MS = 2900; // how long the beaker stays before the products come out
// Where the products appear around the beaker, in pixels.
const SPREAD = [[], [[0, 0]], [[-105, 0], [105, 0]], [[-105, -42], [105, -42], [0, 42]], [[-105, -42], [105, -42], [-105, 42], [105, 42]]];
// Good first reactions: a precipitate, a gas, a metal, a very reactive metal, and heating.
const EXAMPLES = [['CuSO4', 'NaOH'], ['CaCO3', 'HCl'], ['Fe', 'CuSO4'], ['Na', 'H2O'], ['Cu(OH)2'], ['FeCl3', 'KSCN'], ['KMnO4', 'HCl']];

const ionOfItem = (chem, item) => (item.ion ? ionById(chem, item.ion) : null);

function buildLab(gameChem, extra) {
  const chem = labChem(gameChem, extra);
  return { chem, mixes: buildMixes(chem, extra) };
}

/** @param env { app, t, sfx, main, ctx, practise, nav, languages, arg } arg: a formula from the address (#learn/lab/NaCl) */
export function renderLabPage(env) {
  const { app, t } = env;
  lab ??= buildLab(app.chem, app.labData);
  const { chem, mixes } = lab;
  const { elementName } = env.ctx();
  const languages = env.languages();
  const index = suggestionIndex(chem, languages);
  const nodes = new Map(); // item id → its element on the bench
  const building = new Set(); // ids still showing the puzzle
  const arriving = new Set(); // products waiting for the beaker to finish
  const calm = () => !(app.progress.motion ?? !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let armed = null; // the card the player clicked: the next card clicked is mixed with it
  const ionName = (ion) => app.i18n.chem.ions[ion.id]?.[0] ?? ion.formula;
  const ionText = (ion) => displayIon(ion.formula, ion.charge);
  const nameOf = (species) => compoundNames(species, app.i18n.chem, elementName).display;
  const itemById = (id) => view.items.find((i) => i.id === id);

  // ---------- Details ----------
  const details = h('div', { class: 'lab-details', 'aria-live': 'polite' });
  const say = (...lines) => clear(details).append(...lines.flat().filter(Boolean));
  const line = (text, cls) => h('p', { class: cls }, text);

  function formulaTitle(species, parts) {
    const pieces = parts && formulaParts(parts);
    return h('h3', {},
      pieces ? pieces.map((p, i) => h('span', { class: `seg tone-${i + 1}` }, p)) : display(species.formula),
      h('span', { class: 'sol-name' }, nameOf(species)));
  }

  /** How the charges decide the formula. */
  function buildLines({ cation, anion, counts, units }) {
    return [
      h('p', { class: 'sol-ions' },
        h('span', { class: 'seg tone-1' }, ionText(cation)), ` ${ionName(cation)} + `,
        h('span', { class: 'seg tone-2' }, ionText(anion)), ` ${ionName(anion)}`),
      line(t('lab.build', {
        cation: ionText(cation), anion: ionText(anion), holes: cation.charge, tabs: -anion.charge, units, m: counts[0], n: counts[1],
      })),
      line(chargeSum({ cation, anion, counts }), 'lab-sum'),
      h('div', { class: 'lab-mini' }, blockSvg({ cation, anion, counts, units }).svg),
      [cation, anion].map((ion, i) => ion.polyatomic && counts[i] > 1
        && line(t('explain.brackets', { group: display(ion.formula), count: counts[i], name: ionName(ion) }))),
    ].flat();
  }

  function kindLine(species, parts) {
    if (species.formula === 'H2O') return t('lab.kind.water');
    if (species.kind === 'element') return t('lab.kind.metal');
    if (species.extra) return t('lab.kind.extra');
    if (species.kind === 'molecular') return t('lab.kind.molecular');
    if (!parts) return t('lab.kind.simple');
    return parts.anion.acidSalt
      ? t('explain.type.acidSalt', { formula: display(species.formula), anion: ionText(parts.anion) })
      : t(`explain.type.${species.category}`);
  }

  const colorLine = (color, key) => h('p', { class: 'sol-color' },
    h('span', { class: 'swatch-solid', style: { background: app.appearance.colors[color] } }), t(key, { color: t(`color.${color}`) }));

  function propertyLines(species, parts) {
    const lines = [];
    if (species.oxideType) lines.push(line(t(`explain.oxide.${species.oxideType}`, { formula: display(species.formula) })));
    if (species.unstable) {
      return [...lines, line(t('lab.unstable', { formula: display(species.formula), products: species.unstable.map(display).join(' + ') }), 'lab-warn')];
    }
    if (species.extra) {
      const look = species.tint ?? solidLook(app.appearance, species.formula);
      return look ? [...lines, colorLine(look, species.tint ? 'lab.tint' : 'learn.sol.color')] : lines;
    }
    if (!parts || species.formula === 'H2O') return lines;
    // Schools leave oxides out of the solubility table, so nothing is claimed about them.
    const { status } = parts.anion.id === 'O^2-' ? { status: null } : chartCell(chem, parts.cation.id, parts.anion.id);
    if (status === 'none') lines.push(line(t('lab.breaksInWater', { formula: display(species.formula) }), 'lab-warn'));
    else if (status) lines.push(h('p', { class: `sol-status st-${status}` }, t(`learn.sol.${status}`)));
    const color = status === 'soluble' ? null : solidLook(app.appearance, species.formula);
    if (color) lines.push(colorLine(color, 'learn.sol.color'));
    return lines;
  }

  /** @param made the ions just joined: needed for water, which isn't taken apart otherwise */
  function showSpecies(species, made = partsOf(chem, species)) {
    say(formulaTitle(species, made), made && buildLines(made), line(kindLine(species, made), 'muted'), propertyLines(species, made));
  }

  function showIon(ion) {
    const cation = ion.charge > 0;
    say(
      h('h3', {}, h('span', { class: `seg tone-${cation ? 1 : 2}` }, ionText(ion)), h('span', { class: 'sol-name' }, ionName(ion))),
      line(t(cation ? 'lab.cation' : 'lab.anion', { ion: ionText(ion), n: Math.abs(ion.charge) })),
      line(t(cation ? 'lab.nextAnion' : 'lab.nextCation'), 'muted'));
  }

  function showRefusal({ reason, cation, anion }) {
    say(
      cation && h('h3', {}, h('span', { class: 'seg tone-1' }, ionText(cation)), ' + ', h('span', { class: 'seg tone-2' }, ionText(anion))),
      line(t(cation ? 'lab.noPair' : 'lab.repel'), 'lab-warn'),
      line(t(`lab.why.${reason}`)));
  }

  function showSelected() {
    const item = itemById(view.selected);
    if (!item) {
      say(line(t('lab.start')), line(t('lab.startTyping'), 'muted'), line(t('lab.startMixing')),
        h('div', { class: 'lab-near is-row' }, EXAMPLES.map((formulas) => h('button', { type: 'button', onclick: () => tryExample(formulas) },
          formulas.map(display).join(' + ') + (formulas.length === 1 ? ` (${t('cond.heat')})` : ''))),
          h('button', { type: 'button', class: 'lab-random', onclick: tryNew }, t('lab.random'))));
    }
    else if (item.ion) showIon(ionOfItem(chem, item));
    else {
      showSpecies(chem.get(item.formula), item.made ? combine(chem, ...item.made) : undefined);
      if (armed === item.id) details.append(line(t('lab.mixNext'), 'lab-next'));
    }
  }

  // ---------- Reactions: what the panel says ----------
  const formulasText = (formulas) => h('h3', {}, formulas.map(display).join(' + '));
  const condition = (key) => t(`cond.${key}`);

  function equation(reaction) {
    const catalyst = (c) => (/^[a-z]/.test(c) ? t(`lab.cat.${c}`) : display(c)); // "yeast": words, not a formula
    return equationParts(reaction, effectsOf(chem, app.appearance, reaction), condition).map((p) => (p.text
      ?? h('span', { class: 'rx-arrow' }, (p.arrow || p.catalyst)
        && h('small', {}, [p.arrow && condition(p.arrow), p.catalyst && catalyst(p.catalyst)].filter(Boolean).join(', ')), ' → ')));
  }

  function ruleText(r) {
    const show = (f) => (f ? display(f) : '');
    if (app.i18n.has(`lab.rx.${r.type}`)) { // the rest is explained as in the quizzes
      return t(`lab.rx.${r.type}`, { species: show(r.reason?.species), ox: show(r.oxidiser), red: show(r.reducer) });
    }
    return reactionRuleText(r, { i18n: app.i18n, chem, elementName });
  }

  /** "You see": each thing in words too, so colour is never the only clue (SPEC §O7). */
  function seen({ wet, from, to, solids, gases, liquids, dissolved }) {
    const lines = [
      ...dissolved.map((f) => t('lab.see.dissolves', { formula: display(f) })),
      ...solids.map((s) => {
        const look = [s.color && t(`color.${s.color}`), s.texture && t(`lab.texture.${s.texture}`)].filter(Boolean).join(', ');
        return `${t(`lab.see.${s.kind}`, { formula: display(s.formula) })}${look ? `: ${look}` : ''}`;
      }),
      ...gases.map((g) => t(`lab.gas.${g.formula}`)),
      ...liquids.map((f) => t('lab.see.liquid', { formula: display(f) })),
    ];
    if (wet && from !== to) lines.push(to ? t('lab.see.turns', { color: t(`color.${to}`) }) : t('lab.see.fades'));
    return lines.length ? lines : [t('lab.see.nothing')];
  }

  function showReaction(reaction, isNew = false) {
    const effects = effectsOf(chem, app.appearance, reaction);
    say(
      isNew && h('p', { class: 'badge good' }, t('lab.newFound')),
      h('h3', { class: 'rx-equation' }, equation(reaction)),
      h('div', { class: 'rx-look' }, createBeaker(effects, app.appearance.colors),
        h('div', {}, h('strong', {}, t('lab.see')), h('ul', {}, seen(effects).map((x) => h('li', {}, x))))),
      line(ruleText(reaction)),
      source(reaction));
  }

  /** Where it is in the textbooks, or that it goes beyond them (SPEC §O9). */
  function source(reaction) {
    const refs = textbookRefs(app.textbook, reaction);
    const pages = (list) => list.slice(0, 3).map(({ book, page }) => t('lab.book.page', { book: t(`lab.book.${book}`), page })).join(' · ');
    const current = refs.filter((r) => r.series === 'KNTT');
    if (current.length) return line(`📖 ${t('lab.book.in', { pages: pages(current) })}`, 'muted lab-book');
    if (refs.length) return line(`📖 ${t('lab.book.elsewhere', { pages: pages(refs) })}`, 'muted lab-book');
    if (beyondSeries(app.textbook, chem, reaction)) return line(t('lab.book.beyond'), 'muted lab-extra');
    return reaction.extra && line(t('lab.extra'), 'muted lab-extra');
  }

  /** @param more a third substance that would make it react: { formula, button } */
  function showNone(formulas, none, more = null) {
    const params = { metal: none.metal, other: none.other, products: none.products?.map(display).join(' + '), oxide: none.oxide && display(none.oxide) };
    const rule = { metalAcid: 'explain.rx.noReaction.acid', metalSalt: 'explain.rx.noReaction.salt', neutralOxide: 'explain.oxide.neutral' }[none.why];
    say(formulasText(formulas), line(t(none.why === 'dissolves' ? 'lab.onlyDissolves' : 'lab.noReaction'), 'lab-warn'),
      line(t(rule ?? `lab.none.${none.why}`, { ...params, formula: params.oxide ?? display(formulas.find((f) => f !== 'H2O')) })),
      more && line(t('lab.mediumTip', { formula: display(more.formula) }), 'muted'), more?.button);
  }

  // ---------- Electrolysis ----------
  /** Electrolysis of a substance: molten on its own, or its solution in water. */
  const electrolysesOf = (formula) => [...(mixes.electro.get(formula) ?? []), ...(mixes.electro.get([formula, 'H2O'].sort().join('+')) ?? [])];

  function electrolyse(id) {
    const item = itemById(id);
    if (!item) return;
    const options = electrolysesOf(item.formula);
    if (options.length === 1) perform([item], options[0]);
    else if (options.length) {
      say(formulasText([item.formula]), line(t('lab.chooseElectro')), h('div', { class: 'lab-near is-row' }, options.map((o) =>
        h('button', { type: 'button', onclick: () => { if (itemById(id)) perform([item], o); } }, condition(o.condition)))));
    }
  }

  // ---------- Notebook ----------
  const notebook = h('div', { class: 'card lab-notebook' });
  function drawNotebook() {
    const found = app.progress.notebook.map((id) => mixes.byId.get(id)).filter(Boolean).reverse();
    clear(notebook).append(
      h('h3', {}, t('lab.notebook', { n: found.length })),
      found.length
        ? h('ul', {}, found.map((r) => h('li', {}, h('button', { type: 'button', title: t('lab.replay'), onclick: () => {
          env.sfx('click');
          select(null);
          showReaction(r);
        } }, equation(r)))))
        : line(t('lab.notebookEmpty'), 'muted'));
  }

  // ---------- Bench ----------
  const bench = h('div', { class: 'lab-bench', role: 'group', 'aria-label': t('lab.bench') });
  const empty = h('p', { class: 'lab-empty muted' }, t('lab.empty'));
  const undoButton = h('button', { type: 'button', onclick: undo }, t('lab.undo'));
  const clearButton = h('button', { type: 'button', onclick: () => {
    arriving.clear();
    bench.querySelectorAll('.beaker').forEach((b) => b.remove());
    change([]);
    select(null);
  } }, t('lab.clear'));
  const removeButton = h('button', { type: 'button', onclick: () => remove(view.selected) }, t('lab.remove'));
  const heatButton = h('button', { type: 'button', class: 'lab-heat', onclick: () => react([view.selected], { heated: true }) }, t('lab.heat'));
  const againButton = h('button', { type: 'button', onclick: () => rebuild(view.selected) }, t('lab.again'));
  const electroButton = h('button', { type: 'button', class: 'lab-heat', onclick: () => electrolyse(view.selected) }, t('lab.electro'));

  /** Every change to the bench goes through here, so it can be undone. */
  function change(items) {
    view.undo = [...view.undo.slice(-49), view.items];
    view.items = items;
    sync();
  }

  function undo() {
    if (!view.undo.length) return;
    env.sfx('click');
    view.items = view.undo.pop();
    building.clear();
    arriving.clear();
    bench.querySelectorAll('.beaker').forEach((b) => b.remove());
    for (const el of nodes.values()) el.remove();
    nodes.clear();
    sync();
    select(itemById(view.selected) ? view.selected : null);
  }

  function remove(id) {
    if (!itemById(id)) return;
    env.sfx('click');
    change(view.items.filter((i) => i.id !== id));
    select(null);
  }

  function select(id, { arm = false } = {}) {
    view.selected = id;
    armed = arm ? id : null;
    for (const [key, el] of nodes) {
      el.classList.toggle('is-selected', key === id);
      el.setAttribute('aria-pressed', String(key === id));
    }
    updateTools();
    showSelected();
  }

  function updateTools() {
    const item = itemById(view.selected);
    undoButton.disabled = !view.undo.length;
    clearButton.disabled = !view.items.length;
    removeButton.disabled = !item;
    heatButton.disabled = !item?.formula;
    electroButton.disabled = !item?.formula || !electrolysesOf(item.formula).length;
    againButton.disabled = !item || Boolean(item.ion) || !madeOf(item);
  }

  /** The two ions a card was, or can be, built from. */
  const madeOf = (item) => (item.made ? combine(chem, ...item.made) : partsOf(chem, chem.get(item.formula)));

  const cardOf = (species) => h('span', { class: `lab-card cat-${species.category ?? 'simple'}` },
    h('strong', {}, display(species.formula)), h('span', {}, nameOf(species)));

  /** Draws what's missing, removes what's gone, and puts everything in its place. */
  function sync() {
    for (const [id, el] of nodes) {
      if (itemById(id)) continue;
      el.remove();
      nodes.delete(id);
      building.delete(id);
    }
    for (const item of view.items) {
      if (!nodes.has(item.id)) {
        const ion = ionOfItem(chem, item);
        const el = h('button', {
          type: 'button', class: 'lab-item',
          'aria-label': ion ? `${ionText(ion)}, ${ionName(ion)}` : `${display(item.formula)}, ${nameOf(chem.get(item.formula))}`,
          onkeydown: (e) => {
            if (e.key === 'Delete' || e.key === 'Backspace') remove(item.id);
          },
          onclick: (e) => { if (e.detail === 0) pick(item.id); }, // keyboard; the mouse goes through drag()
        }, ion ? ionSvg(ion) : cardOf(chem.get(item.formula)));
        el.addEventListener('pointerdown', (e) => drag(e, item.id));
        el.classList.toggle('is-arriving', arriving.has(item.id));
        nodes.set(item.id, el);
        bench.append(el);
      }
      place(item);
    }
    empty.hidden = view.items.length > 0;
    updateTools();
  }

  /** Keeps an item fully on the bench, whatever the bench's size. */
  function place({ id, x, y }) {
    const el = nodes.get(id);
    const inside = (at, size, room) => Math.min(Math.max(at * room, size / 2 + 4), Math.max(room - size / 2 - 4, size / 2 + 4));
    el.style.left = `${inside(x, el.offsetWidth, bench.clientWidth)}px`;
    el.style.top = `${inside(y, el.offsetHeight, bench.clientHeight)}px`;
  }

  /** A spot away from everything else, starting in the middle. */
  function freeSpot() {
    const spots = [0.5, 0.25, 0.75].flatMap((y) => [0.5, 0.3, 0.7, 0.12, 0.88].map((x) => ({ x, y })));
    const gap = (s) => Math.min(...view.items.map((i) => Math.hypot((i.x - s.x) * bench.clientWidth, (i.y - s.y) * bench.clientHeight)), 170);
    return spots.reduce((best, s) => (gap(s) > gap(best) ? s : best));
  }

  function add(item, at = freeSpot()) {
    if (view.items.length >= BENCH_LIMIT) {
      say(line(t('lab.full', { n: BENCH_LIMIT }), 'lab-warn'));
      return null;
    }
    const added = { id: view.nextId++, ...item, ...at };
    change([...view.items, added]);
    select(added.id);
    return added;
  }

  // ---------- Joining ----------

  /** Two ions meet: they click together, or bounce apart with the reason. */
  function join(idA, idB) {
    const [a, b] = [itemById(idA), itemById(idB)];
    const result = combine(chem, a.ion, b.ion);
    if (!result.ok) {
      bounce(a, b);
      showRefusal(result);
      return;
    }
    const card = {
      id: view.nextId++, formula: result.species.formula, made: [result.cation.id, result.anion.id],
      x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
    };
    building.add(card.id);
    change([...view.items.filter((i) => i !== a && i !== b), card]);
    select(card.id);
    build(card, result);
  }

  function bounce(a, b) {
    env.sfx('lab.bounce');
    if (a.formula && !touching(nodes.get(a.id), nodes.get(b.id))) return; // mixed by clicking: already apart
    const left = a.x <= b.x ? a : b;
    const widths = nodes.get(a.id).offsetWidth + nodes.get(b.id).offsetWidth;
    const push = Math.max(110, widths / 4 + 14) / bench.clientWidth;
    const middle = Math.min(Math.max((a.x + b.x) / 2, push), 1 - push);
    const moved = view.items.map((i) => (i === a || i === b ? { ...i, x: middle + (i === left ? -push : push) } : i));
    view.items = moved; // not an undo step: nothing was made
    for (const i of [a, b]) {
      nodes.get(i.id).classList.add('is-sliding');
      setTimeout(() => nodes.get(i.id)?.classList.remove('is-sliding'), 350);
    }
    sync();
  }

  function rebuild(id) {
    const item = itemById(id);
    const parts = item && madeOf(item);
    if (!parts || building.has(id)) return;
    building.add(id);
    build(item, parts);
  }

  /** The missing pieces fly in, the block rests a moment, then it shrinks to a card. */
  async function build(item, parts) {
    const el = nodes.get(item.id);
    const { svg, pieces } = blockSvg(parts);
    clear(el).append(svg);
    el.classList.add('is-building');
    place(item);
    const alive = () => el.isConnected && building.has(item.id);
    const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

    env.sfx('lab.snap');
    if (!calm()) {
      const missing = pieces.filter((p) => !p.first);
      missing.forEach((p, i) => p.el.animate([
        { transform: `translate(${p.cation ? -260 : 260}px, ${i % 2 ? 90 : -90}px) rotate(${p.cation ? -25 : 25}deg)`, opacity: 0 },
        { opacity: 1, offset: 0.5 },
        { transform: 'none', opacity: 1 },
      ], { duration: FLY_MS, delay: 250 + i * STAGGER_MS, easing: 'cubic-bezier(.3,.8,.4,1)', fill: 'backwards' }));
      for (let i = 0; i < missing.length; i++) {
        await wait(i ? STAGGER_MS : 250 + FLY_MS);
        if (!alive()) return;
        env.sfx('lab.snap');
      }
    }
    el.classList.add('is-done');
    await wait(ADMIRE_MS);
    if (!alive()) return;
    if (!calm()) {
      await svg.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.35)', opacity: 0 }], { duration: 260, easing: 'ease-in' }).finished;
      if (!alive()) return;
    }
    building.delete(item.id);
    el.classList.remove('is-building', 'is-done');
    clear(el).append(cardOf(chem.get(item.formula)));
    place(itemById(item.id));
  }

  // ---------- Reacting ----------

  /** Two things meet on the bench. */
  function meet(idA, idB) {
    if (itemById(idA).ion) join(idA, idB);
    else react([idA, idB]);
  }

  /**
   * Mixes two substances, or heats one.
   * @param option the player's pick when the acid's strength decides
   */
  function react(ids, { heated = false, option = null, medium = false } = {}) {
    const items = ids.map(itemById);
    if (items.some((i) => !i)) return; // taken away while the panel was asking
    const formulas = items.map((i) => i.formula);
    const result = option ? settle(option, heated) : mix(mixes, formulas, { heated, medium });
    // "Add H₂SO₄": the third substance some mixtures need.
    const addButton = (r) => h('button', { type: 'button', class: 'lab-heat', onclick: () => react(ids, { heated, medium: true }) },
      t('lab.addMedium', { formula: display(r.medium) }));
    if (result.outcome === 'reacts') {
      perform(items, result.reaction);
      return;
    }
    select(null);
    if (items.length === 2) bounce(...items);
    else env.sfx('lab.fire');
    if (result.outcome === 'none') showNone(formulas, result.none, result.medium && { formula: result.medium.medium, button: addButton(result.medium) });
    else if (result.outcome === 'needsHeat') {
      const light = result.reaction.condition === 'light'; // the same step, with a lamp instead of a flame
      say(formulasText(formulas), line(t(light ? 'lab.needsLight' : 'lab.needsHeat'), 'lab-warn'),
        h('button', { type: 'button', class: 'lab-heat', onclick: () => react(ids, { heated: true, option: option ?? result.reaction }) }, t(light ? 'lab.light' : 'lab.heat')));
    } else if (result.outcome === 'needsMedium') {
      say(formulasText(formulas), line(t('lab.needsMedium', { formula: display(result.reaction.medium) }), 'lab-warn'), addButton(result.reaction));
    } else if (result.outcome === 'choose') {
      const prompt = result.withMedium ? 'lab.chooseMedium' : STRENGTHS.includes(optionLabel(result.options[0])) ? 'lab.choose' : 'lab.chooseWay';
      const label = (o) => (o.medium ? t('lab.addMedium', { formula: display(o.medium) }) : result.withMedium ? t('lab.asItIs') : condition(optionLabel(o)));
      say(formulasText(formulas), line(t(prompt)), h('div', { class: 'lab-near is-row' }, result.options.map((o) =>
        h('button', { type: 'button', onclick: () => react(ids, { heated, option: o }) }, label(o)))));
    } else if (result.outcome === 'same') say(formulasText(formulas), line(t('lab.same')));
    else {
      say(formulasText(formulas), line(t(items.length === 1 ? 'lab.unknownHeat' : 'lab.unknownMix'), 'lab-warn'),
        line(t('lab.unknownMixTip'), 'muted'));
    }
  }

  /** The beaker plays, then the products come out as cards. */
  function perform(items, reaction) {
    const { products } = reaction;
    if (view.items.length - items.length + products.length > BENCH_LIMIT) {
      say(line(t('lab.full', { n: BENCH_LIMIT }), 'lab-warn'));
      return;
    }
    const middle = (pick, margin, room) => {
      const at = (items.reduce((sum, i) => sum + i[pick], 0) / items.length) * room;
      return Math.min(Math.max(at, margin), Math.max(room - margin, margin));
    };
    const x = middle('x', 190, bench.clientWidth);
    const y = middle('y', 105, bench.clientHeight);
    const cards = products.map((formula, i) => {
      const [dx, dy] = SPREAD[products.length][i];
      return { id: view.nextId++, formula, x: (x + dx) / bench.clientWidth, y: (y + dy) / bench.clientHeight };
    });
    cards.forEach((c) => arriving.add(c.id));
    change([...view.items.filter((i) => !items.includes(i)), ...cards]);
    select(null);

    const effects = effectsOf(chem, app.appearance, reaction);
    const beaker = createBeaker(effects, app.appearance.colors);
    Object.assign(beaker.style, { left: `${x}px`, top: `${y}px` });
    bench.append(beaker);
    env.sfx(effects.heat ? 'lab.fire' : 'lab.pour');
    if (effects.gases.some((g) => g.formula !== 'H2O')) setTimeout(() => env.sfx('lab.fizz'), 350);
    if (effects.wet && effects.solids.length) setTimeout(() => env.sfx('lab.plop'), 900);
    setTimeout(() => {
      beaker.remove();
      for (const { id } of cards) {
        if (!arriving.delete(id)) continue; // undone meanwhile
        nodes.get(id)?.classList.remove('is-arriving');
      }
    }, calm() ? 1400 : REACT_MS);

    const isNew = app.progress.addToNotebook(reaction.id);
    if (isNew) drawNotebook();
    showReaction(reaction, isNew);
  }

  /** A reaction that isn't in the notebook yet, from the lab's own list first. */
  function tryNew() {
    const missing = [...mixes.byId.values()].filter((r) => !app.progress.notebook.includes(r.id));
    const extra = missing.filter((r) => r.extra);
    const pool = extra.length ? extra : missing.length ? missing : [...mixes.byId.values()];
    const r = pool[Math.floor(Math.random() * pool.length)];
    if (ELECTRO.includes(r.condition)) tryExample([r.inputs.find((f) => f !== 'H2O') ?? r.inputs[0]], false, { electro: true });
    else tryExample(r.inputs, Boolean(r.condition), { medium: Boolean(r.medium) });
  }

  function tryExample(formulas, heated = formulas.length === 1, { medium = false, electro = false } = {}) {
    const ids = [];
    for (const [i, formula] of formulas.entries()) {
      const added = add({ formula }, formulas.length === 2 ? { x: i ? 0.65 : 0.35, y: 0.5 } : { x: 0.5, y: 0.5 });
      if (!added) return;
      ids.push(added.id);
    }
    if (electro) electrolyse(ids[0]);
    else react(ids, { heated, medium });
  }

  // ---------- Clicking and dragging ----------

  /** Click one ion or card, then another: the same as dragging them together. */
  function pick(id) {
    const before = itemById(view.selected);
    const item = itemById(id);
    if (before?.ion && item.ion && before !== item) {
      join(before.id, id);
      return;
    }
    // Cards mix only after a real click: a card just typed in is selected too, but not armed.
    if (before?.formula && item.formula && before !== item && armed === before.id) {
      react([before.id, id]);
      return;
    }
    env.sfx('click');
    if (before === item && (item.ion || armed)) select(null);
    else select(id, { arm: true });
  }

  /** A click on a tray piece puts it on the bench; if an opposite ion is selected there, they join. */
  function fromTray(ion) {
    const partner = itemById(view.selected);
    const meets = partner?.ion && (ionOfItem(chem, partner).charge > 0) !== (ion.charge > 0);
    const side = ion.charge > 0 ? -0.12 : 0.12;
    const added = add({ ion: ion.id }, meets ? { x: Math.min(Math.max(partner.x + side, 0.05), 0.95), y: partner.y } : undefined);
    if (!added) return;
    if (meets) join(partner.id, added.id);
    else env.sfx('click');
  }

  function touching(a, b, near = 14) {
    const [p, q] = [a, b].map((el) => el.getBoundingClientRect());
    return p.left < q.right + near && q.left < p.right + near && p.top < q.bottom + near && q.top < p.bottom + near;
  }

  /** What a dragged ion or card would meet: the same kind of thing. Cards have to overlap, so they can sit side by side. */
  function target(id) {
    const el = nodes.get(id);
    const item = itemById(id);
    if (!item || arriving.has(id)) return null;
    return view.items.find((i) => i.id !== id && Boolean(i.ion) === Boolean(item.ion) && !arriving.has(i.id)
      && touching(el, nodes.get(i.id), item.ion ? 14 : -8)) ?? null;
  }

  function drag(e, id, { fresh = false } = {}) {
    if (e.button !== 0) return;
    const el = nodes.get(id);
    const from = [e.clientX, e.clientY];
    const start = itemById(id);
    let moved = fresh;
    if (!fresh) el.setPointerCapture?.(e.pointerId);

    const isOutside = (ev) => {
      const r = bench.getBoundingClientRect();
      return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    };
    const onMove = (ev) => {
      if (ev.pointerId !== e.pointerId || !el.isConnected) return;
      if (!moved && Math.hypot(ev.clientX - from[0], ev.clientY - from[1]) < DRAG_FROM) return;
      moved = true;
      el.classList.add('is-dragging');
      const r = bench.getBoundingClientRect();
      el.style.left = fresh ? `${ev.clientX - r.left}px` : `${start.x * r.width + ev.clientX - from[0]}px`;
      el.style.top = fresh ? `${ev.clientY - r.top}px` : `${start.y * r.height + ev.clientY - from[1]}px`;
      const hit = target(id);
      for (const [key, node] of nodes) node.classList.toggle('is-target', key === hit?.id);
    };
    const onUp = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      for (const [type, fn] of listeners) window.removeEventListener(type, fn);
      if (!el.isConnected) return;
      for (const node of nodes.values()) node.classList.remove('is-target', 'is-dragging');
      if (ev.type === 'pointercancel') {
        place(itemById(id));
        return;
      }
      if (!moved) {
        pick(id);
        return;
      }
      if (isOutside(ev)) { // dropped off the bench: taken away
        if (fresh) {
          undo();
          select(null);
        } else remove(id);
        return;
      }
      const hit = target(id);
      const r = bench.getBoundingClientRect();
      const at = { x: parseFloat(el.style.left) / r.width, y: parseFloat(el.style.top) / r.height };
      view.items = view.items.map((i) => (i.id === id ? { ...i, ...at } : i));
      place(itemById(id));
      if (hit) meet(id, hit.id);
      else select(id);
    };
    const listeners = [['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp]];
    for (const [type, fn] of listeners) window.addEventListener(type, fn);
    if (fresh) onMove(e);
  }

  /** Dragging out of the tray makes a new piece; on touch screens the tray scrolls instead, and a tap adds. */
  function trayPointer(e, ion) {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    const from = [e.clientX, e.clientY];
    const stop = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    const onMove = (ev) => {
      if (Math.hypot(ev.clientX - from[0], ev.clientY - from[1]) < DRAG_FROM) return;
      stop();
      const added = add({ ion: ion.id }, { x: 0.5, y: 0.5 });
      if (added) drag({ button: 0, pointerId: ev.pointerId, clientX: ev.clientX, clientY: ev.clientY }, added.id, { fresh: true });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }

  // ---------- Tray ----------
  const tray = h('div', { class: 'lab-tray' });

  function drawTray() {
    const { cations, anions } = labIons(chem, view.level);
    const byCharge = (a, b) => Math.abs(a.charge) - Math.abs(b.charge); // 1, then 2, then 3
    const group = (label, ions) => h('div', {},
      h('h3', {}, t(label)),
      h('div', { class: 'lab-pieces' }, ions.sort(byCharge).map((ion) => {
        const b = h('button', { type: 'button', class: 'lab-piece', title: ionName(ion), 'aria-label': `${ionText(ion)}, ${ionName(ion)}`, onclick: () => fromTray(ion) }, ionSvg(ion));
        b.addEventListener('pointerdown', (e) => trayPointer(e, ion));
        return b;
      })));
    clear(tray).append(
      h('div', { class: 'seg-switch', role: 'group', 'aria-label': t('lab.level') }, LEVELS.map((level) => h('button', {
        type: 'button', 'aria-pressed': String(level === view.level), onclick: () => { view.level = level; drawTray(); },
      }, t(`difficulty.${level}`)))),
      group('lab.cations', cations), group('lab.anions', anions));
  }

  // ---------- Typing ----------
  const options = h('ul', { class: 'lab-options', id: 'lab-options', role: 'listbox', hidden: true });
  const input = h('input', {
    type: 'text', class: 'el-search', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'lab-options', 'aria-autocomplete': 'list',
    placeholder: t('lab.type'), 'aria-label': t('lab.type'), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    oninput: () => openOptions(suggest(input.value, index)),
    onblur: () => openOptions([]),
    onkeydown: (e) => {
      const rows = [...options.children];
      const at = rows.findIndex((r) => r.getAttribute('aria-selected') === 'true');
      if (['ArrowDown', 'ArrowUp'].includes(e.key) && rows.length) {
        e.preventDefault();
        const next = e.key === 'ArrowDown' ? (at + 1) % rows.length : (at <= 0 ? rows.length : at) - 1;
        rows.forEach((r, i) => r.setAttribute('aria-selected', String(i === next)));
        input.setAttribute('aria-activedescendant', rows[next].id);
      } else if (e.key === 'Escape') openOptions([]);
      else if (e.key === 'Enter') {
        e.preventDefault();
        if (at >= 0) rows[at].dispatchEvent(new MouseEvent('mousedown'));
        else submit(input.value);
      }
    },
  });

  function openOptions(list) {
    clear(options).append(...list.map(({ species, label }, i) => h('li', {
      role: 'option', id: `lab-option-${i}`, 'aria-selected': 'false',
      onmousedown: (e) => { e.preventDefault(); done(); addSpecies(species); }, // before the box loses focus
    }, h('strong', {}, display(species.formula)), h('span', {}, label))));
    options.hidden = !list.length;
    input.setAttribute('aria-expanded', String(list.length > 0));
    input.removeAttribute('aria-activedescendant');
  }

  function done() {
    input.value = '';
    openOptions([]);
  }

  /** A typed compound of ions builds itself; anything else arrives as a card. */
  function addSpecies(species) {
    const added = add({ formula: species.formula });
    if (!added) return;
    if (partsOf(chem, species)) rebuild(added.id);
    else env.sfx('click');
  }

  function submit(text) {
    if (!text.trim()) return;
    const found = findSubstance(text, chem, languages);
    openOptions([]);
    if (found?.type === 'species') {
      done();
      addSpecies(found.species);
    } else if (found?.type === 'ion') {
      done();
      fromTray(found.ion);
    } else if (found?.type === 'impossible') {
      env.sfx('lab.bounce');
      showRefusal({ ...combine(chem, found.cation.id, found.anion.id) });
    } else if (found?.type === 'near') {
      say(line(t('lab.near')), h('div', { class: 'lab-near' }, found.species.map((s) =>
        h('button', { type: 'button', onclick: () => { done(); addSpecies(s); } }, display(s.formula), h('span', { class: 'sol-name' }, nameOf(s))))));
    } else say(line(t('lab.unknown', { text: text.trim() }), 'lab-warn'), line(t('lab.unknownTip'), 'muted'));
  }

  // ---------- Page ----------
  const motionSwitch = h('label', { class: 'sol-toggle lab-motion' }, h('input', {
    type: 'checkbox', checked: !calm(),
    onchange: (e) => {
      app.progress.motion = e.target.checked;
      page.classList.toggle('is-calm', calm());
    },
  }), t('lab.motion'));
  const page = h('section', { class: `learn learn-lab${calm() ? ' is-calm' : ''}` },
    env.nav(),
    h('div', { class: 'lab-layout' },
      h('div', { class: 'card lab-traybox' }, tray),
      h('div', { class: 'lab-main' },
        h('div', { class: 'learn-head' },
          h('form', { class: 'lab-type', onsubmit: (e) => { e.preventDefault(); submit(input.value); } },
            input, options, h('button', { type: 'submit' }, t('lab.add'))),
          h('div', { class: 'learn-tools' }, undoButton, clearButton,
            h('button', { type: 'button', class: 'primary', onclick: () => env.practise('compounds') }, t('learn.practise')))),
        bench),
      h('aside', { class: 'lab-aside' },
        h('div', { class: 'card lab-side' }, details, h('div', { class: 'lab-tools' }, heatButton, electroButton, againButton, removeButton)),
        notebook)));
  clear(env.main()).append(page);
  bench.append(empty, motionSwitch);
  drawTray();
  drawNotebook();
  sync();
  select(itemById(view.selected) ? view.selected : null);
  new ResizeObserver(() => view.items.forEach((i) => nodes.has(i.id) && place(i))).observe(bench);

  // Opened from a formula elsewhere: build it, then drop it from the address so a reload doesn't add another.
  if (env.arg) {
    history.replaceState(null, '', '#learn/lab');
    submit(env.arg);
  }
}
