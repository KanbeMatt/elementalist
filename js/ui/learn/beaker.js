// The beaker: shows what a reaction looks like (SPEC §O5). Drawn and animated in CSS; `effects` comes from effectsOf().
import { h } from '../dom.js';

const BUBBLES = 12;
const FLAKES = 18;
// Spread over the beaker without looking regular, and the same every time.
const spread = (i, step) => ((i * step) % 100) / 100;

/** @param colors appearance.colors: key → CSS colour */
export function createBeaker(effects, colors) {
  const { wet, heat, from, to, solids, gases } = effects;
  const water = 'rgba(150, 190, 255, .3)';
  const glass = h('div', { class: 'beaker-glass' });

  if (wet) {
    const liquid = h('div', { class: 'beaker-liquid' });
    liquid.style.setProperty('--from', from ? colors[from] : water);
    liquid.style.setProperty('--to', to ? colors[to] : water);
    glass.append(liquid);
  }

  const visible = gases.filter((g) => g.formula !== 'H2O');
  for (const gas of visible) {
    for (let i = 0; i < BUBBLES; i++) {
      const b = h('i', { class: `beaker-bubble${wet ? '' : ' is-dry'}` });
      b.style.left = `${8 + spread(i, 37) * 80}%`;
      b.style.animationDelay = `${-spread(i, 61) * 1.6}s`;
      b.style.setProperty('--size', `${5 + (i % 4) * 2}px`);
      if (gas.color) b.style.setProperty('--gas', colors[gas.color]);
      glass.append(b);
    }
  }

  solids.forEach((solid, n) => {
    const color = solid.color ? colors[solid.color] : '#aab2cc';
    const look = `is-${solid.kind}${solid.texture ? ` is-${solid.texture}` : ''}`;
    if (wet) {
      for (let i = 0; i < FLAKES; i++) {
        const f = h('i', { class: `beaker-flake ${look}` });
        f.style.left = `${6 + spread(i + n * 5, 29) * 84}%`;
        f.style.animationDelay = `${0.25 + spread(i, 53) * 1.1}s`;
        f.style.background = color;
        glass.append(f);
      }
    }
    const layer = h('div', { class: `beaker-layer ${look}` });
    layer.style.background = color;
    layer.style.bottom = `${n * 16}px`;
    glass.append(layer);
  });

  const fumes = [
    ...visible.filter((g) => g.color).map((g) => h('div', { class: 'beaker-fume', style: { background: colors[g.color] } })),
    heat && gases.some((g) => g.formula === 'H2O') && h('div', { class: 'beaker-fume is-steam' }),
  ];
  return h('div', { class: `beaker${heat ? ' is-heated' : ''}`, 'aria-hidden': 'true' },
    fumes, glass, heat && h('div', { class: 'beaker-flame' }, h('i'), h('i'), h('i')));
}
