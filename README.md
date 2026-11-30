# Elementalist

Learn the periodic table by playing: "Where is Neon?" — click the right cell on a blank table.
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
data/reactions.json       curated acid + salt reactions
locales/en.json           all UI text, element names, ion/compound names
js/config.js              timer length, round lengths, variant mix, languages
js/core/                  pure game logic, tested in Node
  elements.js             group labels, families, grid layout
  pools.js                difficulty → element pool
  modes/locate.js         Locate questions, checking, feedback
  modes/compounds.js      Compounds: names & formulas, reaction products
  chem/                   formulas, name checker, reactions, solubility, explanations
  modes/index.js          mode registry — add new question types here
  round.js                main round → makeover → done, points, power-ups
  scoring.js              points, combo, speed bonus
  powerups.js             power-up inventory and streak rewards
  progress.js             best scores, missed items, language (localStorage)
  i18n.js                 translations and number formatting
js/ui/                    browser UI (app screens, table view, timer)
scripts/serve.js          tiny static server for local dev
tests/                    node --test
```

## Adding Vietnamese

1. Copy `locales/en.json` to `locales/vi.json`, set `"locale": "vi"`, translate `messages`, and list the names for each element (first one is shown, all are accepted later), e.g. `"11": ["Natri", "Sodium"]`.
2. Add `'vi'` to `LANGUAGES` in `js/config.js`.
3. `npm test` checks that every key used in the code exists.

## Adding a question type

Create `js/core/modes/<name>.js` exporting `id`, `maxQuestions`, `generateRound`, `check`, `itemKey`, `prompt` and `feedback` (see `locate.js`), register it in `modes/index.js`, and add `mode.<name>.name` / `.desc` to the locale. The setup screen, round engine, makeover and progress pick it up.
