# Elementalist

Learn chemistry by playing: find elements on a blank periodic table (Locate), name a highlighted one (Identify), and work with compounds and reactions (Compounds).
See [SPEC.md](SPEC.md) for the full design.

## Run

Needs Node.js 20+ (no other dependencies).

```
npm start     # http://localhost:5173
npm test      # game-logic tests
```

## Layout

```
index.html, css/style.css
data/elements.json        118 elements: position, family, masses (no names)
data/ions.json            cations/anions with charges and difficulty levels
data/compounds.json       nonmetal oxides, acids, exclusion rules
data/appearance.json      colours of solids
data/school.json          per element: type, state, valences, oxides, hydroxides, acids
data/reactions.json       reactivity series, curated acid + salt and oxidising-acid reactions
locales/en.json, vi.json  all UI text, element names, ion/compound names
js/config.js              timer length, round lengths, variant mix, languages
js/core/                  pure game logic, tested in Node
  elements.js             group labels, families, grid layout
  pools.js                difficulty → element pool
  modes/locate.js         Locate questions, checking, feedback
  modes/identify.js       Identify: name the highlighted cell (symbol or name)
  modes/chain.js          Chain Reactions (setup); chain.js / chainGame.js: arrows, maps, endless, lives
  modes/compounds.js      Compounds: names & formulas, classification, reaction products, balancing
  chem/                   formulas, name checker, ions, reactions (metals, extra: heating, reduction…), balancing, moles, solubility, explanations
  modes/index.js          mode registry — add new question types here
  round.js                main round → makeover → done, points, power-ups
  scoring.js              points, combo, speed bonus
  powerups.js             power-up inventory and streak rewards
  sfx.js                  which sounds an answer makes
  progress.js             best scores, missed items, language, sound settings (localStorage)
  i18n.js                 translations and number formatting
js/core/learn/            Learn pages' logic (solubility chart and rules, element info, lab: building and reactions)
js/ui/                    browser UI (app screens, table view, timer, sound)
  sound.js, sounds.js     synthesized sound effects (Web Audio, no files)
scripts/serve.js          tiny static server for local dev
tests/                    node --test
```

## Languages

English (`locales/en.json`) and Vietnamese (`locales/vi.json`, SPEC Part E). To add another:

1. Copy `locales/en.json` to `locales/<code>.json`, set `"locale"`, translate `messages`, and list the names for each element (first one is shown, all are accepted).
2. In `chem`, give the shown names in `ions` / `acids` / `oxides`, older names in `old` (ions) and `oldCompounds` (by formula), and the acid word order in `acidTemplates`.
3. Add the code to `LANGUAGES` in `js/config.js` and a `lang.<code>` label to every locale.
4. `npm test` checks that every key exists with the same `{placeholders}`.

## Adding a question type

Create `js/core/modes/<name>.js` exporting `id`, `maxQuestions`, `generateRound`, `check`, `itemKey`, `prompt` and `feedback` (see `locate.js`), register it in `modes/index.js`, and add `mode.<name>.name` / `.desc` to the locale. The setup screen, round engine, makeover and progress pick it up.
