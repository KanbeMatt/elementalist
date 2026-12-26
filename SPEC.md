# Elementalist — Spec

> Status: **v1 approved.** v1 is the **Locate** game only. Other question types are planned for later versions (Part B) and the code must leave room for them (§11).

# Part A — v1: Locate game

## 1. Goal

A browser quiz game for learning the periodic table, in the style of map-quiz geography games:
the player answers questions by **clicking on a blank periodic table**.

**Audience:** high-school / early-university chemistry students, in **English and Vietnamese** (§10).
**Success for v1:** a student can play a 10–20 question round in under 5 minutes, see why they were wrong, retry their mistakes, and want to play again.

## 2. Locate mode

### 2.1 Questions
Prompt variants (question types), switched on/off in setup:
| Variant | Example prompt | Answer | Setup |
|---|---|---|---|
| By name | "Where is **Neon**?" | Ne | always on |
| By atomic mass | "Where is the element with **atomic mass ≈ 16**?" | O | on by default |
| By atomic number | "Where is the element with **atomic number 8**?" | O | **off** by default |

Within a round, each question picks one of the switched-on variants at random, weighted by `LOCATE_VARIANT_MIX` in `config.js` (by name counts double). If a mass question isn't allowed for an element (§4.3), another switched-on variant is used.

### 2.2 Answering
- The table shows **no symbols or names**, only colored empty cells and group/period labels (§3).
- The player clicks one cell. **One attempt per question.** Any element cell can be clicked, including ones outside the current difficulty's pool.
- After every answer (or timeout), **the whole board is revealed**: every cell shows its symbol and atomic number, so the player can study it.
- **Correct** → the cell is marked correct (green, ✓).
- **Wrong** → the clicked cell is marked wrong (red, ✗) and the correct cell is highlighted (dashed green, ✓).
- When the player moves on, the board goes blank again, **except elements answered correctly earlier in the round**: they stay visible (symbol and a green edge) until the round ends, including through the makeover round.

### 2.3 Timer
- Each question has **20 seconds** (`QUESTION_TIME_SECONDS` in `config.js`, easy to change).
- A visible countdown bar runs during the question. It stops while feedback is shown.
- Running out of time counts as **wrong** and reveals the answer, the same as a wrong answer.
- v1 has **no speed bonus**: time only decides whether an answer counts.

### 2.4 Makeover round
- When the main round ends, every question the player got wrong (including timeouts) can be asked **again** in a makeover round, in shuffled order, with the same rules (one attempt, 20 s).
- The **main score does not change**. The results screen shows the makeover separately: "Score 14/20 · Makeover: fixed 4 of 6".
- There is only one makeover pass. Questions that are still wrong afterwards go to the "missed items" list (§6).
- The player can skip the makeover round.

### 2.5 Round setup
- Mode: **Locate** (the only mode in v1; the menu is built so new modes appear automatically, §11).
- Question types: by name (always), atomic mass, atomic number (§2.1).
- Difficulty: **Easy / Medium / Hard / Impossible** (§4.2).
- Round length: 10, 20, or "all" (every element in the difficulty's pool).
- The last-used setup is remembered.

## 3. Periodic table layout

- CSS grid, **18 columns**, rows 1–7 for periods. **Period numbers 1–7** are shown on the left.
- Lanthanides (57–71) and actinides (89–103) are in two separate rows below the main table, with an empty spacer row between.
- Group 3, periods 6 and 7 show a placeholder cell ("57–71", "89–103") that is **not** a valid click target.
- Each element's position comes from its `group` and `period` in the data file, not hard-coded per cell.
- Must fit on a 1280px-wide screen without scrolling; on mobile, the table scrolls horizontally (polishing mobile is out of scope for v1).

### 3.1 Column labels
Each column has a header with the **A/B group name** as the main label and the modern group number in small text under it:

| Col | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Label | IA | IIA | IIIB | IVB | VB | VIB | VIIB | VIIIB | VIIIB | VIIIB | IB | IIB | IIIA | IVA | VA | VIA | VIIA | VIIIA |

### 3.2 Colors by group
Empty cells are colored so students learn the families. A legend under the table names each color.

| Color group | Cells |
|---|---|
| Hydrogen | H (own color: it sits in IA but is not an alkali metal) |
| Alkali metals | IA, except H |
| Alkaline earth metals | IIA |
| Transition metals (B groups) | IIIB–IIB, one shared color |
| Boron group | IIIA |
| Carbon group | IVA |
| Nitrogen group | VA |
| Chalcogens | VIA |
| Halogens | VIIA |
| Noble gases | VIIIA |
| Lanthanides | f-block row 1 |
| Actinides | f-block row 2 |

Each family has a bright edge and a dark tint of the same hue (theme in §12a). Correct/wrong states must also be shown by an icon (✓/✗) and border, not by color alone.

## 4. Data

### 4.1 `data/elements.json` — all 118 elements
```json
{ "number": 8, "symbol": "O", "group": 16, "period": 2, "block": "p",
  "family": "chalcogen", "mass": 15.999, "massSchool": 16 }
```
- f-block elements have `group: null` and `fRow: "lanthanide" | "actinide"` plus `fCol` (1–15) for placement.
- `mass` is the standard atomic weight. It is `null` for elements that have none (Tc, Pm, Po, At, Rn, Fr, Ra, Ac, and everything after U).
- `massSchool` is the value used in school textbooks: the mass rounded to a whole number, except **Cl = 35.5** (so Cu = 64, Zn = 65, Fe = 56). It is `null` when `mass` is `null`.
- Element **names are not in this file**. They are in the locale files (§10), so the same data works for every language.

### 4.2 Difficulty levels (element pools)
| Level | Elements |
|---|---|
| **Easy** | 1–20 (H to Ca) |
| **Medium** | Easy + Ti, Cr, Mn, Fe, Co, Ni, Cu, Zn, Br, Ag, Sn, I, Ba, Pt, Au, Hg, Pb |
| **Hard** | All elements 1–92 (H to U), including Tc and Pm |
| **Impossible** | All 118 elements |

### 4.3 Atomic-mass questions
- Use `massSchool`, shown with "≈" and formatted for the current language (35.5 in English, 35,5 in Vietnamese).
- Only ask about elements whose `massSchool` is not `null`.
- Only ask about a mass whose value belongs to **one element** in the current pool. For example, Ar (39.95) and Ca (40.08) both give 40, so in Easy neither is asked by mass; Co and Ni both give 59, so in Medium neither is asked by mass.

## 5. Feedback

After each answer, a feedback panel shows:
- The result: **Correct!**, **Not quite**, or **Time's up!**
- The answer and its position: "Neon (Ne) is in **group VIIIA (18), period 2** · Noble gases."
  For the f-block: "Cerium (Ce) is a **lanthanide**, period 6."
  For number/mass prompts, the element is named: "Atomic number 8 is **Oxygen (O)**, group VIA (16), period 2 · Chalcogens."
- When wrong, what the player clicked: "You clicked **Fluorine (F)**, group VIIA (17), period 2."

The player moves on with a **Next** button or the Enter key.

## 6. Scoring and progress

- +1 per correct answer in the main round.
- The current streak is shown during the round; the best streak is shown at the end.
- The results screen shows the main score, accuracy %, the makeover result (§2.4), and the list of questions still wrong.
- **Missed-item weighting:** items still wrong after the makeover are 3× more likely to appear in the player's next rounds. An item stops being "missed" once it is answered correctly.
- Progress (best score per mode + difficulty + length, missed items, chosen language, last setup) is saved in `localStorage`. No accounts.

## 7. Acceptance examples (v1)

These become automated tests.

**Positions**
| Question | Expected cell |
|---|---|
| Neon | group 18 (VIIIA), period 2 |
| Iron | group 8 (VIIIB), period 4 |
| Hafnium | group 4 (IVB), period 6 |
| Cerium | lanthanide row, column 2 |
| Lawrencium | actinide row, column 15 |
| Oganesson | group 18, period 7 |

**Data**
| Check | Expected |
|---|---|
| Number of elements | 118, numbers 1–118, no duplicate symbols |
| Every main-table cell | at most one element per (group, period) |
| `massSchool` | O = 16, Cl = 35.5, Cu = 64, Fe = 56, Zn = 65; Tc = null, U = 238 |

**Pools**
| Level | Size |
|---|---|
| Easy | 20 |
| Medium | 37 |
| Hard | 92 |
| Impossible | 118 |

**Questions**
| Case | Expected |
|---|---|
| Atomic number 8 | O |
| Atomic mass ≈ 16 | O |
| Atomic mass ≈ 35.5 | Cl |
| Easy pool | never asks ≈ 40 (Ar and Ca) |
| Medium pool | never asks ≈ 59 (Co and Ni) |
| Any pool | never asks mass for Tc or elements after U |
| Round of 20 in Easy | 20 different elements |

**Round flow**
| Case | Expected |
|---|---|
| 10 questions, 7 right | score 7/10, makeover offers the 3 wrong ones |
| Timeout | counts as wrong, goes to makeover |
| Makeover: 2 of 3 fixed | main score still 7/10, makeover "2 of 3", 1 still wrong |
| All right | no makeover offered |

## 8. Tech

- Plain **HTML + CSS + JavaScript (ES modules)**. No framework, no build step, no dependencies.
- Run locally with `npm start` (a tiny built-in Node static server, `scripts/serve.js`) and open http://localhost:5173.
- Game logic in `js/core/` is pure (no DOM, no `fetch`, no `localStorage` directly) so it can be tested in Node.
- Tests: Node's built-in test runner, `npm test`.
- Hosting: any static host (GitHub Pages / Netlify).

## 9. Configuration

`js/config.js` holds values meant to be tuned without touching game logic:
`QUESTION_TIME_SECONDS = 20`, round lengths, locate variant mix, missed-item weight (3×), available languages, default language.

## 10. Languages (English + Vietnamese)

- **v1 ships and is tested in English.** Vietnamese is added later, and must need **only a new locale file** (`locales/vi.json`) plus adding `"vi"` to the language list in `config.js`.
- All UI text, prompt templates, feedback, family names and element names live in `locales/en.json`. No user-facing text is written directly in HTML or JS.
- Prompts are templates with placeholders, because word order differs between languages:
  `"locate.byName": "Where is {element}?"` → `"locate.byName": "Nguyên tố {element} nằm ở đâu?"`
- Element names are lists, so a language can accept several answers later (first one is shown):
  `"11": ["Sodium"]` (en), `"11": ["Natri", "Sodium"]` (vi).
- Numbers are formatted with the language's rules (`Intl.NumberFormat`).
- A language switch is shown in the header, and the choice is saved.
- The font must support Vietnamese diacritics.

## 11. Room for expansion

- **Question types are plug-ins.** Each type (`js/core/modes/locate.js` today) exports the same shape: `id`, `options` (setup switches), `generateRound(options)`, `check(question, response)`, and `itemKey(question)`. The setup menu, round engine, makeover round, scoring and progress work with any type registered in `js/core/modes/index.js`.
- **The round engine** (`js/core/round.js`) only knows about questions and results, not about chemistry, so typed-answer modes reuse it unchanged.
- **The table view** (`js/ui/tableView.js`) is reusable for modes that highlight a cell (Identify).

## 12a. Visual style — "Sci-fi lab arcade"

Chosen so the game can grow into power-ups and other game mechanics.
- **Dark only:** deep navy background with a faint lab grid; cards one step lighter.
- **Signal colours:** cyan = primary action and correct · magenta = wrong / time running out · gold = streaks, rewards, warnings, category badges.
- **Element cells:** bright family-coloured edge on a dark tint of the same hue; hover lights the edge up. Correct/wrong cells glow cyan/magenta.
- **HUD:** question counter, score and streak in the display font; score and streak pop after a correct answer.
- **Fonts:** Space Grotesk for headings, HUD, formulas and the answer box; Be Vietnam Pro for body text. Both cover all Vietnamese diacritics (checked with stacked accents such as ỹ ặ ẫ ữ ợ). Loaded from Google Fonts with system-font fallbacks.
- **Motion:** short pops and pulses only, turned off for `prefers-reduced-motion`.
- All theme values are CSS variables at the top of `css/style.css`.

## 12. Out of scope for v1

Everything in Part B, Mixed mode, accounts, online leaderboards, speed bonuses, sound, full mobile layout, the Vietnamese translation itself (structure only, §10).

---

# Part B — v2: Compounds mode (draft 2)

> Status: **Approved.** Built in two steps: **v2.0** = Names & formulas + Reactions (being built), **v2.1** = Classification + Balancing.

## B1. Overview

A second mode, **Compounds**, plugs into the same setup → round → makeover → results flow as Locate (§11).
The player builds a round by ticking **categories**, grouped like this:

| Group | Categories | The player… |
|---|---|---|
| **Names & formulas** | Oxides · Acids · Bases · Salts | types a formula from a name, or a name from a formula |
| **Classification** | Compound type · Oxide type · Solubility · Will it react? | picks one of a few labelled buttons |
| **Reactions** | Oxide + water · Metal + nonmetal · Acid + base · Acid + salt · Base + salt · Metal + water | types the products |
| **Balancing** | Balance an equation (reactions from any reaction category) | fills in the coefficients |

## B2. Setup

- **Categories:** each group is a box of checkboxes with a **"select all"** box for the group. Any combination can be ticked; at least one category must be on. A round mixes questions from every ticked category. The last selection is remembered.
- **Directions** (only shown when a Names & formulas category is ticked):
  - **Name → formula:** on by default.
  - **Formula → name:** on by default.
- **Difficulty:** Easy / Medium / Hard (§B5).
- **Round length:** 10 or 20.
- **Timer:** **30 s per question** for every category (`COMPOUND_TIME_SECONDS` in `config.js`, can be set per category later).

## B3. Answer types

### B3.1 Typing a formula (Name → formula)
- A text box with a **live preview** that shows subscripts as you type: `Al2(SO4)3` shows Al₂(SO₄)₃.
- Checking compares a parsed structure, not raw text:
  - Whitespace ignored; Unicode subscripts accepted (`Na₂O`).
  - **Capitalization:** a case-only difference (`na2o`) is correct with a gentle warning ("Co is cobalt, CO is carbon monoxide").
  - **Order:** cation first (H first for acids). `ClK` is wrong, hint "write the metal/cation first".
  - **Brackets:** `CaO2H2` for `Ca(OH)2` is wrong, hint "use brackets around polyatomic ions". Extra brackets around a single ion (`Na(OH)`) are accepted.
- Submit with Enter or a **Check** button. One attempt, like Locate.

### B3.2 Typing a name (Formula → name) — lenient checker
Names are typed, not chosen. The checker forgives form but not chemistry:

| Accepted silently | Example |
|---|---|
| Upper/lower case, extra spaces, hyphens | `Iron(III)  Oxide` |
| British / American spellings | sulphate = sulfate, aluminum = aluminium, caesium = cesium |
| Roman numeral written in other ways | iron(III) = iron (III) = iron III = iron(iii) |
| Vowel dropping in prefixes | pentoxide = pentaoxide, monoxide = monooxide |
| Listed alternative names | nitric oxide = nitrogen monoxide, hydrogen sulfide = hydrosulfuric acid |

| Accepted **with a warning** (counts as correct) | Warning |
|---|---|
| Small spelling slip: one letter wrong, missing or extra, in a word of 5+ letters (`sulfat`, `chloirde`) | "Check the spelling: **sulfate**" |
| Arabic number instead of a Roman numeral (`iron(3) oxide`) | "Write charges as Roman numerals: **iron(III)**" |
| Old names (`ferric oxide`, `cupric sulfate`) | "The modern name is **iron(III) oxide**" |
| Missing "acid" in an acid name (`sulfuric`) | "Add **acid**: sulfuric acid" |
| Vietnamese without diacritics (later, §10) | "Check the accents" |

| Always **wrong** | Why |
|---|---|
| Wrong ion ending: `sulfite` for sulfate, `nitrite` for nitrate, `chloride` for chlorate | Different compounds. A word that exactly matches another real name is never "corrected" as a typo. |
| Wrong Roman numeral: `iron(II) oxide` for Fe₂O₃ | Different compound |
| Missing Roman numeral for a metal with two charges: `iron oxide` | Ambiguous — hint "which charge? iron(II) or iron(III)" |
| Wrong prefix: `sulfur dioxide` for SO₃ | Different compound |

How the slip rule works: the answer is split into words; a word that is a known chemistry word is kept as typed; an unknown word is corrected only if exactly **one** known word is one edit away. This is what keeps `sulfite` from being "corrected" to `sulfate`.

### B3.3 Classification buttons
Short questions answered by clicking one labelled button (these are categories, not distractors):
- **Compound type:** "What kind of compound is Ca(OH)₂?" → Oxide / Acid / Base / Salt.
- **Oxide type:** "What kind of oxide is SO₂?" → Acidic / Basic / Amphoteric / Neutral.
- **Solubility:** "Is BaSO₄ soluble in water?" → Soluble / Insoluble. (Salts and bases; slightly soluble counts as insoluble, e.g. Ca(OH)₂ — to confirm, §B10.)
- **Will it react?** "Does BaCl₂ + Na₂SO₄ react?" → Yes / No. Covers acid + salt and base + salt; the explanation says why ("BaSO₄ is insoluble and precipitates").

### B3.4 Typing reaction products (Reactions)
- The reactants are shown: "Na₂O + H₂O → ?"
- The player types the **products only**, separated by `+` or commas, in any order: `NaCl + H2O` = `H2O, NaCl`.
- Coefficients are **not needed** and are ignored if typed (`2NaOH` = `NaOH`). ↑ and ↓ are ignored.
- Each product is checked with the formula rules in §B3.1 (same capitalization warning, order and bracket hints).
- Unstable acids: writing `H2CO3` instead of `H2O + CO2` (or `H2SO3` instead of `H2O + SO2`) is correct with the warning "H₂CO₃ breaks down into H₂O + CO₂".
- Missing or extra products are wrong, and the feedback shows which ones.

### B3.5 Filling in coefficients (Balancing)
- The full equation is shown with an empty box before each formula: `[ ] Al + [ ] O₂ → [ ] Al₂O₃`.
- The player types a number in each box (empty = 1).
- Correct if the atoms balance **and** the coefficients are the smallest whole numbers. `8Al + 6O₂ → 4Al₂O₃` balances but isn't lowest: wrong with the hint "divide everything by 2".

## B4. Content data

All compounds and reactions come from data; there are no hand-written questions except the curated lists noted below.

### B4.1 Ions
| Level | Cations | Anions |
|---|---|---|
| **Easy** | Li⁺, Na⁺, K⁺, Mg²⁺, Ca²⁺, Al³⁺ | Cl⁻, O²⁻, S²⁻, OH⁻, NO₃⁻, SO₄²⁻, CO₃²⁻ |
| **Medium** | + Ba²⁺, Ag⁺, Zn²⁺, Cu²⁺, Fe²⁺, Fe³⁺, Pb²⁺, NH₄⁺ | + F⁻, Br⁻, I⁻, PO₄³⁻ |
| **Hard** | + Cu⁺, Sn²⁺, Sn⁴⁺, Mn²⁺, Cr³⁺, Hg²⁺, Ni²⁺ | + SO₃²⁻, NO₂⁻, HCO₃⁻, HSO₄⁻, H₂PO₄⁻, HPO₄²⁻ |

Metals with more than one charge are always named with a Roman numeral: iron(II), iron(III), copper(I), copper(II), tin(II), tin(IV).

### B4.2 Oxides
- **Metal oxides** (generated): each cation in the pool + O²⁻ → Na₂O, MgO, Al₂O₃, FeO, Fe₂O₃, CuO, Cu₂O… (NH₄⁺ skipped).
- **Nonmetal oxides** (curated, prefix names):
  | Level | Oxides |
  |---|---|
  | Easy | CO₂ carbon dioxide, SO₂ sulfur dioxide |
  | Medium | + CO carbon monoxide, SO₃ sulfur trioxide, P₂O₅ diphosphorus pentoxide, NO₂ nitrogen dioxide |
  | Hard | + NO nitrogen monoxide, N₂O₅ dinitrogen pentoxide, SiO₂ silicon dioxide |
- **Oxide type** data: basic (most metal oxides), acidic (CO₂, SO₂, SO₃, P₂O₅, N₂O₅, SiO₂, NO₂), amphoteric (Al₂O₃, ZnO, Cr₂O₃, PbO, SnO, SnO₂), neutral (CO, NO).

### B4.3 Acids (curated)
| Level | Acids |
|---|---|
| Easy | HCl hydrochloric, H₂SO₄ sulfuric, HNO₃ nitric |
| Medium | + H₂CO₃ carbonic, H₃PO₄ phosphoric, H₂S hydrosulfuric, HBr hydrobromic, HF hydrofluoric |
| Hard | + HI hydroiodic, H₂SO₃ sulfurous, HNO₂ nitrous |

### B4.4 Bases (generated)
Each cation in the pool + OH⁻: NaOH, Ca(OH)₂, Al(OH)₃, Fe(OH)₃…
Skipped (not stable compounds): AgOH, CuOH, Hg(OH)₂, NH₄OH.

### B4.5 Salts (generated)
Each cation in the pool + each anion in the pool **except O²⁻ and OH⁻**.
An exclusion list removes salts that don't exist or aren't taught, e.g. Al₂(CO₃)₃, Fe₂(CO₃)₃, CuCO₃, CuI₂, FeI₃, copper(I) salts other than the halides, and acid salts (HCO₃⁻, HSO₄⁻, H₂PO₄⁻, HPO₄²⁻) of metals other than Li, Na, K, NH₄, Mg, Ca, Ba.

### B4.6 Solubility table
Standard school solubility table for bases and salts (soluble / insoluble, with "slightly soluble" mapped per §B10). Used by Solubility, Will it react?, and Base + salt.

### B4.7 Formula rule
For cation `+a` and anion `−b`: `L = lcm(a, b)`; counts are `L/a` and `L/b`; cation first; a count of 1 is omitted; a polyatomic ion with a count > 1 is bracketed (`Ca(OH)2`, `(NH4)2SO4`), with a count of 1 it is not (`NaOH`, `NH4Cl`).

### B4.8 Names
Names of ions, acids and nonmetal oxides live in the locale files, each with a list of accepted alternatives (first one is shown), like element names. Compound names are built from templates (`{cation} {anion}`, `{metal} hydroxide`, `{metal} oxide`) so Vietnamese only needs translated templates and ion names.

## B5. Difficulty

Difficulty decides **which ions and compounds can appear**, using the pools in §B4. It means the same thing in every category, so mixing categories stays fair.

| Level | What the player meets | Examples |
|---|---|---|
| **Easy** | Common ions with one charge, the three main acids, two nonmetal oxides | NaCl, CaCO₃, MgO, H₂SO₄, NaOH + HCl → NaCl + H₂O |
| **Medium** | Metals with two charges (Roman numerals), more acids, phosphate, ammonium | FeCl₃, Cu(OH)₂, (NH₄)₂SO₄, P₂O₅ + H₂O → H₃PO₄ |
| **Hard** | Less common metals, -ite ions, acid salts | SnO₂, Cr₂(SO₄)₃, NaHCO₃, KNO₂, Ca(H₂PO₄)₂ |

- Each reaction is only asked if **all** its reactants and products are in the pool (Easy acid + base uses only Easy acids and bases).
- **Impossible** is hidden for this mode for now. It can later mean "Hard, with no warnings: capitalization and spelling must be exact".
- If a category has too few questions at a level (e.g. Metal + water on Easy), the round takes more questions from the other ticked categories.

## B6. Reactions

| Category | Rule | Examples | Source |
|---|---|---|---|
| **Oxide + water** | basic oxide + H₂O → base; acidic oxide + H₂O → acid | Na₂O + H₂O → NaOH · SO₃ + H₂O → H₂SO₄ · P₂O₅ + H₂O → H₃PO₄ | generated from Li, Na, K, Ca, Ba oxides and CO₂, SO₂, SO₃, P₂O₅, N₂O₅ |
| **Metal + nonmetal** | metal + O₂ / Cl₂ / S → oxide / chloride / sulfide | Al + O₂ → Al₂O₃ · Fe + Cl₂ → FeCl₃ · Fe + S → FeS | generated; fixed products for metals with two charges (Fe + Cl₂ → Fe(III), Fe + S → Fe(II), Cu → Cu(II)) |
| **Acid + base** | → salt + water | NaOH + H₂SO₄ → Na₂SO₄ + H₂O | generated from the acid and base pools |
| **Acid + salt** | → new salt + new acid, only when a gas or precipitate forms | Na₂CO₃ + HCl → NaCl + H₂O + CO₂ · BaCl₂ + H₂SO₄ → BaSO₄ + HCl · AgNO₃ + HCl → AgCl + HNO₃ | **curated list** (~15 reactions) |
| **Base + salt** | → new base + new salt, only when a precipitate forms | NaOH + CuSO₄ → Cu(OH)₂ + Na₂SO₄ · KOH + FeCl₃ → Fe(OH)₃ + KCl | generated: soluble base (LiOH, NaOH, KOH, Ba(OH)₂) + soluble salt whose metal hydroxide is insoluble (solubility table) |
| **Metal + water** | alkali / alkaline earth metal + H₂O → hydroxide + H₂ | Na + H₂O → NaOH + H₂ · Ca + H₂O → Ca(OH)₂ + H₂ | generated from Li, Na, K, Ca, Ba |

The **Balancing** category takes its equations from all six reaction types above (whichever are allowed at the chosen difficulty), whether or not those reaction categories are ticked.

**Explanation after answering** names the rule, shows the balanced equation, and breaks down the main product (§B6a): "SO₃ is an acidic oxide. Acidic oxide + water → acid: SO₃ + H₂O → H₂SO₄."

## B6a. Explanations — every answer is explained

After **every** question, right or wrong, the feedback explains the answer. It never just says right/wrong.

**Ion breakdown** (all ionic compounds, acids and bases): the formula is shown with each ion **underlined in its own colour**, with a key underneath and the charge sum:

> <u>Na</u><u>Cl</u> → **Na⁺** = sodium · **Cl⁻** = chloride · (+1) + (−1) = 0
>
> <u>Fe₂</u><u>O₃</u> → **Fe³⁺** = iron(III) ×2 · **O²⁻** = oxide ×3 · 2 × (+3) + 3 × (−2) = 0
> "Iron can be +2 or +3. Here it is +3, so the name is iron(III)."
>
> <u>Al₂</u><u>(SO₄)₃</u> → **Al³⁺** = aluminium ×2 · **SO₄²⁻** = sulfate ×3 · 2 × (+3) + 3 × (−2) = 0
> "Brackets keep the SO₄ group together: (SO₄)₃ means 3 sulfate ions."

**Acids:** the same breakdown with H⁺, plus the naming rule from the anion: -ide → hydro…ic acid (chloride → hydrochloric acid), -ate → -ic acid (sulfate → sulfuric acid), -ite → -ous acid (sulfite → sulfurous acid).

**Nonmetal oxides:** each element with its count and prefix: <u>S</u><u>O₃</u> → **S** ×1 = sulfur · **O** ×3 = trioxide. "Nonmetal oxides count atoms with prefixes: mono 1, di 2, tri 3, tetra 4, penta 5. The first element drops mono."

**Reactions:** the rule (why it happens: gas, precipitate, neutralisation…), the balanced equation, and the ion breakdown of each ionic product.

**Warnings** (capitalization, spelling, old names) and **hints** (order, brackets, which charge, missing products) appear above the explanation.

## B7. Not in v2
Metal + acid (Zn + HCl), metal + salt displacement (needs the reactivity series), redox and combustion, organic chemistry, ionic equations. Good candidates for v3.

## B8. Data files (planned)
- `data/ions.json` — cations and anions: formula, charge, polyatomic, level.
- `data/compounds.json` — nonmetal oxides, acids, oxide types, salt exclusion list, solubility table.
- `data/reactions.json` — the curated acid + salt list.
- `locales/en.json` — ion, acid and oxide names with accepted alternatives; name templates; old names for warnings.

## B9. Acceptance examples (planned tests)

**Formulas:** KCl, Na₂O, MgO, Al₂O₃, CaCl₂, AlCl₃, Li₂S, BaF₂, Fe₂O₃, FeCl₂, CuO, AgCl, Ca(OH)₂, Na₂SO₄, Al₂(SO₄)₃, NH₄Cl, (NH₄)₂SO₄, Mg₃(PO₄)₂, Ca(NO₃)₂, SnO₂, Cr₂O₃, NaHCO₃.

**Formula checker:** `Na₂O` correct · `na2o` correct + warning · `ClK` wrong (order hint) · `CaO2H2` wrong (brackets hint) · `Na(OH)` correct.

**Name checker** (answer for → typed → result):
| Formula | Typed | Result |
|---|---|---|
| Fe₂O₃ | `iron (III) oxide` | correct |
| Fe₂O₃ | `Iron III Oxide` | correct |
| Fe₂O₃ | `iron(3) oxide` | correct + Roman numeral warning |
| Fe₂O₃ | `ferric oxide` | correct + modern name warning |
| Fe₂O₃ | `iron(II) oxide` | wrong |
| Fe₂O₃ | `iron oxide` | wrong + "which charge?" hint |
| CuSO₄ | `copper(II) sulphate` | correct |
| CuSO₄ | `copper(II) sulfat` | correct + spelling warning |
| CuSO₄ | `copper(II) sulfite` | wrong |
| KNO₃ | `potassium nitrite` | wrong |
| SO₃ | `sulfur trioxide` | correct |
| SO₃ | `sulfur dioxide` | wrong |
| N₂O₅ | `dinitrogen pentaoxide` | correct |
| H₂SO₄ | `sulfuric` | correct + "add acid" warning |
| NO | `nitric oxide` | correct |

**Reaction products:**
| Reactants | Typed | Result |
|---|---|---|
| Na₂O + H₂O | `NaOH` | correct |
| Na₂O + H₂O | `2NaOH` | correct |
| NaOH + HCl | `H2O + NaCl` | correct |
| NaOH + HCl | `NaCl` | wrong — missing H₂O |
| Na₂CO₃ + HCl | `NaCl, H2O, CO2` | correct |
| Na₂CO₃ + HCl | `NaCl + H2CO3` | correct + "breaks down" warning |
| Fe + Cl₂ | `FeCl2` | wrong |
| NaOH + CuSO₄ | `Cu(OH)2 + Na2SO4` | correct |
| K + H₂O | `KOH + H2` | correct |

**Balancing:** Al + O₂ → Al₂O₃: `4, 3, 2` correct · `8, 6, 4` wrong (not lowest) · `2, 3, 1` wrong (doesn't balance). P₂O₅ + H₂O → H₃PO₄: `1, 3, 2`. Ca(OH)₂ + H₃PO₄ → Ca₃(PO₄)₂ + H₂O: `3, 2, 1, 6`.

**Classification:** SO₂ → acidic · Al₂O₃ → amphoteric · CO → neutral · Na₂O → basic · BaSO₄ → insoluble · NaNO₃ → soluble · BaCl₂ + Na₂SO₄ → reacts · NaCl + KNO₃ → doesn't react · Ca(OH)₂ → base.

**Never generated:** Al₂(CO₃)₃ · AgOH · NaOH + KCl (no precipitate) · Fe + Cl₂ → FeCl₂.

## B10. Decisions

1. **Difficulty:** Easy / Medium / Hard as in §B5; Impossible hidden for Compounds.
2. **Ion levels:** as in §B4.1.
3. **Slightly soluble** compounds (Ca(OH)₂, CaSO₄, Ag₂SO₄, PbCl₂) count as **insoluble**.
4. **Build order:** **v2.0** Names & formulas + Reactions; **v2.1** Classification + Balancing.

---

# Part D — v3: Points and power-ups

> Status: **Approved** (decisions in §D9). Point values are a first try and live in `config.js` for tuning after play-testing.

## D1. Goals

- Make rounds feel like a game: points, combos, and a few power-ups to use at the right moment.
- **Never get in the way of learning:** accuracy stays honest, every answer is still explained (§B6a), and the makeover round stays practice.
- Work in **both modes** (Locate and Compounds) and in Vietnamese.

## D2. Points

Today the score counts correct answers. v3 adds **points** on top. The correct-answer count and accuracy % stay exactly as they are.

| Part | Rule |
|---|---|
| Base | **100** per correct answer |
| Speed bonus | up to **+50**: `50 × time left ÷ question time`, rounded (answer at 15 s of 20 s → +38) |
| Combo multiplier | from the streak *including* this answer: 1–2 → ×1 · 3–4 → ×1.5 · 5–9 → ×2 · 10+ → ×3 |
| Wrong / timeout | 0 points, streak resets to 0 (unless a Shield is used, §D4) |
| Total for one answer | `round((100 + speed bonus) × combo)` |

Examples: 1st correct at 15 s left of 20 s → 100 + 38 = **138**. 5th in a row, 10 s left of 30 s → (100 + 17) × 2 = **234**.

- The HUD shows **points** (big), the **combo** (gold "×2"), and the streak. When the combo goes up, the multiplier pops.
- **Makeover round:** no points, no power-ups. It stays practice.
- **Best score** is best **points** for the same settings, with **best correct answers** kept and shown as a secondary record. The results screen still shows correct answers and accuracy.

## D3. Getting power-ups

Power-ups belong to **one round** — nothing carries over, there's nothing to grind or buy.

1. **Starting kit:** every round starts with **1 Freeze** and **1 Scan**.
2. **Streak rewards:** every **3 correct in a row** (streak 3, 6, 9, …) gives **one random power-up**, announced with a gold toast: "Streak 6! +1 Shield".
3. **Limits:** at most **3 of each** kind; a reward that would go over the limit gives a different one.

## D4. The power-ups

| Power-up | Effect | Locate | Compounds |
|---|---|---|---|
| ❄ **Freeze** | Stops the timer for **10 s** (the bar turns icy blue). | ✓ | ✓ |
| ◎ **Scan** (hint) | Narrows the answer down — see §D5. | ✓ | ✓ |
| ⛨ **Shield** | If this question is answered wrong, the **streak and combo are kept**. The answer still counts as wrong (accuracy, makeover). Use it *before* answering. | ✓ | ✓ |
| ↺ **Second chance** | After a wrong answer, try **once more** (timer keeps running). A correct retry counts as correct with **half points** and keeps the streak; the explanation shows after the retry. | ✓ | ✓ |
| ✦ **Double** | The **next 3 correct answers** score ×2 points (on top of the combo). | ✓ | ✓ |
| ⏭ **Skip** | Swaps this question for a new one from the same settings. No points, no penalty, streak unchanged; the skipped question doesn't count. Not available when the round already uses every question ("All" length). | ✓ | ✓ |

Rules:
- Each kind can be used **once per question**; different kinds can be combined.
- Second chance is the only one used *after* answering: the feedback shows "Not quite — use Second chance?" with the button, before the explanation and the full board are revealed. Otherwise the explanation shows as usual.
- Power-ups never change what counts as correct, and never skip the explanation.

## D5. Scan — what the hint shows

| Question | Scan shows |
|---|---|
| Locate (any variant) | Lights up the answer's **period row** (or the lanthanide/actinide row) and dims the rest of the table. Clicking a dimmed cell is still allowed. |
| Name → formula | The two ions with their charges: "Fe³⁺ and SO₄²⁻". |
| Formula → name | The ion breakdown without names: "Fe³⁺ + SO₄²⁻" (for nonmetal oxides: "S ×1, O ×3 — use prefixes"). |
| Reaction products | The reaction rule and how many products: "Acid + base → salt + water · 2 products". |

## D6. Interface

- **Power-up bar** under the HUD: one button per kind with its icon, name, and count (e.g. "❄ Freeze ×1"). Empty kinds are dimmed. Gold edges (§12a "reward" colour).
- **Icons** are plain text symbols (❄ ◎ ⛨ ↺ ✦ ⏭), not emoji, so they look the same on every device and font.
- **Keyboard:** keys **1–6** use the power-ups in the order of the bar (while typing in the answer box, use Alt+1–6).
- **Setup switch:** a **Power-ups on/off** toggle on the setup screen, for every mode and difficulty (on by default). With it off there is no power-up bar and no streak rewards, but points and combos still count. Best scores are kept separately for on and off.
- **Feedback:** using a power-up shows a short animation on its button and a line in the feedback ("Shield used — streak kept").
- **Results:** points, correct answers, accuracy, best combo, and power-ups used.
- All text in the locale files (§10); icons are characters that also render in Vietnamese fonts.

## D7. Architecture (room to grow)

- `js/core/scoring.js` — points, combo, and speed bonus; pure and tested.
- `js/core/powerups.js` — inventory, earning rules, limits, and per-question use; pure and tested. Power-up kinds are data in `config.js`, so values (10 s freeze, ×2 for 3 answers, streak every 3) can be tuned without code changes.
- The round engine records points, combo, shield/second-chance use per question.
- Modes provide `hint(question, ctx)` for Scan, returning data the UI draws (row to light up, or text lines). A mode without `hint` simply doesn't offer Scan.

## D8. Acceptance examples (planned tests)

| Case | Expected |
|---|---|
| 1st correct, 15 s left of 20 s | 138 points, combo ×1 |
| 5th correct in a row, 10 s left of 30 s | 234 points, combo ×2 |
| 10th correct in a row, 0 s left | 300 points |
| Wrong answer at streak 7 | 0 points, streak 0, combo ×1 |
| Wrong answer at streak 7 with Shield | 0 points, streak stays 7, answer counted wrong, goes to makeover |
| Wrong, then Second chance correct, 10 s left of 20 s, streak 2 | counts correct, (100 + 25) × 1.5 ÷ 2 = 94 points, streak 3 |
| Double active, next 3 correct | each ×2; 4th correct back to normal |
| Streak reaches 3, 6, 9 | +1 random power-up each time |
| 3 Shields held, reward rolls Shield | gives a different kind |
| Freeze at 8 s left | timer shows 8 s for 10 s, then continues |
| Scan on "Where is Iron?" | period 4 lit, everything else dimmed |
| Makeover round | no points, power-up bar hidden |
| Skip on question 4 of 10 | question 4 replaced by a new one; still 10 questions, streak unchanged |
| Skip with length "All" | Skip not available |
| Power-ups switched off | no bar, no rewards; points still counted; best score stored separately |

## D9. Decisions

1. **Earning:** starting kit + streak rewards, per round.
2. **Second chance:** a correct retry counts as **correct** (half points).
3. **Power-ups:** Freeze, Scan, Shield, Second chance, Double, and **Skip**.
4. **Points:** base 100, speed bonus up to 50, combo ×1.5 / ×2 / ×3 at streak 3 / 5 / 10 — try first, tune later.
5. **Best score:** best points, with best correct answers as a secondary record.
6. **Power-ups toggle:** a separate on/off switch in setup (all modes and difficulties).

---

# Part E — v4: Vietnamese (approved)

## E1. Goal

Play every mode (Locate, Compounds, power-ups, explanations) fully in Vietnamese, the way Vietnamese students learn chemistry at school. §10 already set up the structure, so most of the work is the locale file `locales/vi.json`. Chemistry naming needs a few small code changes (§E7).

## E2. Which names? Two naming systems

Vietnamese schools use two naming systems:

| | 2018 curriculum (IUPAC-based) | Older textbooks (Vietnamized) |
|---|---|---|
| NaCl | sodium chloride | natri clorua |
| H₂SO₄ | sulfuric acid | axit sunfuric |
| NaOH | sodium hydroxide | natri hiđroxit |
| Fe₂O₃ | iron(III) oxide | sắt(III) oxit |
| CuSO₄ | copper(II) sulfate | đồng(II) sunfat |
| CO₂ | carbon dioxide | cacbon đioxit, khí cacbonic |

**Proposed default:**
- **Show the 2018 names.**
- **Accept the older names with a note**, using the existing "old name" warning from §B3.2. For example: "Tên theo chương trình mới: **sodium chloride**". The answer still counts as correct.
- **Element names** follow the 2018 textbooks. For a few common elements a Vietnamese name may still be used (for example sắt, đồng, vàng, bạc). The exact list will be taken from the textbook's periodic table, and you check it (§E10).

Each name list puts the shown name first and every accepted alternative after it:
- `"26": ["sắt", "iron"]`
- `"11": ["sodium", "natri"]`

## E3. Typing names in Vietnamese — the lenient checker (§B3.2, extended)

| Accepted silently | Example |
|---|---|
| English names (the 2018 names are mostly the same as the English ones) | `sodium chloride` |
| Spelling variants | hiđro = hidro, hiđroxit = hidroxit, sunfat = sulfat, photphat = phosphat, cacbon = carbon |
| Mixing old and new parts | `natri chloride` (gets the old-name note) |
| The same Roman numeral forms as in English | `sắt(III)` = `sắt (III)` = `sắt III` |

| Accepted **with a warning** | Warning |
|---|---|
| No accents or wrong accents: `sat(III) oxit`, `đông(II) sunfat` | "Kiểm tra dấu: **sắt(III) oxide**" |
| Old name (§E2) | "Tên theo chương trình mới: **…**" |
| `axit` missing from an older acid name: `sunfuric` | "Thêm **axit**: axit sunfuric" |

| Always **wrong** | |
|---|---|
| The same rules as in English | wrong ion ending (`sunfit` for `sunfat`), wrong Roman numeral, wrong prefix |

How accents are checked:
- Both the answer and the accepted names are compared twice: once as typed, and once **without accents** (diacritics removed, đ → d).
- A match only without accents counts as correct, with the accent warning.
- The typo rule is applied to the accent-free words, so the rule that keeps `sulfite` from being "corrected" to `sulfate` still holds.

## E4. Text and tone

- Address the player as **"bạn"**, in a friendly and short tone, as in a game.
- Example prompts and feedback:

| Key | English | Vietnamese |
|---|---|---|
| `locate.byName` | Where is {element}? | Nguyên tố {element} nằm ở đâu? |
| `locate.byMass` | Where is the element with atomic mass ≈ {mass}? | Nguyên tố nào có nguyên tử khối ≈ {mass}? |
| `compounds.prompt.toFormula` | Write the formula of {name}. | Viết công thức của {name}. |
| `compounds.prompt.toName` | Name {formula}. | Gọi tên {formula}. |
| `feedback.correct` / `.wrong` / `.timeout` | Correct! / Not quite. / Time's up! | Chính xác! / Chưa đúng. / Hết giờ! |
| `feedback.position` | … is in group {groupLabel} ({group}), period {period} | … thuộc nhóm {groupLabel} ({group}), chu kỳ {period} |

- **Chemistry terms** use the textbook words:
  - chu kỳ (period), nhóm (group), nguyên tử khối (atomic mass), số hiệu nguyên tử (atomic number);
  - oxide (older: oxit), acid (older: axit), base (older: bazơ), muối (salt);
  - kim loại kiềm (alkali metal), khí hiếm (noble gas), and so on.
- **Power-ups:** ❄ Đóng băng · ◎ Gợi ý · ⛨ Khiên · ↺ Cơ hội thứ hai · ✦ Nhân đôi · ⏭ Bỏ qua.
- **Explanations** (§B6a) use the same layout. For example:
  - **Na⁺** = ion sodium, **Cl⁻** = ion chloride;
  - Tổng điện tích: (+1) + (−1) = 0.

## E5. Numbers and formulas

- **Decimals** use a comma, for example nguyên tử khối ≈ 35,5. This already works through `Intl.NumberFormat` (§4.3).
- **Points** use a dot as the thousands separator, for example 1.250 điểm.
- **Formulas, symbols, equations and Roman numerals** are the same in both languages.

## E6. Choosing the language

- **Switching:** use the language switch in the header, which already exists, can't be changed mid-round, and is saved.
- **First visit:** Vietnamese if the browser language starts with `vi`, otherwise English.
- **Progress:** best scores and missed items are **shared between languages**, because the questions are the same.

## E7. Code changes needed

1. **Accent folding** in `normalizeName`, the extra accent-free comparison and the accent warning (§E3).
2. **Old names for acids, oxides and simple substances.** Today old names only exist for ions (`chem.old`); add `chem.oldCompounds`, keyed by formula. Element names are plain lists (all accepted, first shown).
3. **The `axit` word goes before the name.** Replace `chem.acidWord` with `chem.acidTemplates` (`["{name} acid"]` in English, `["{name} acid", "axit {name}"]` in Vietnamese) so the missing-"acid" warning works in both word orders.
4. **Remaining English text.** Remove any user-facing English still written in JS, such as the units in timer labels; the i18n test already catches most of this.
5. **`config.LANGUAGES`** becomes `['en', 'vi']`.

## E8. Layout

- **Space:** Vietnamese text is often 20–30 % longer.
- **Check at 1280×720** that nothing overflows or wraps badly in:
  - the question card and power-up buttons;
  - the setup switches;
  - the results screen;
  - the explanation legend.
- **Long labels:** if a label is too long, use a shorter Vietnamese wording rather than a smaller font.

## E9. Acceptance examples (planned tests)

| Input | Expected |
|---|---|
| Locale check | every key in `en.json` exists in `vi.json`, with the same `{placeholders}` |
| vi, Name `NaCl`, typed `sodium chloride` | correct |
| vi, Name `NaCl`, typed `natri clorua` | correct + "Tên theo chương trình mới: sodium chloride" |
| vi, Name `Fe2O3`, typed `sat(III) oxit` | correct + accent warning + old-name note |
| vi, Name `Na2SO3`, typed `natri sunfat` | **wrong** (sunfat ≠ sunfit) |
| vi, Name `H2SO4`, typed `sunfuric` | correct + "Thêm axit" |
| vi, Locate byMass Cl | prompt shows `35,5` |
| vi, element 26 | shows `sắt` (if §E10 keeps it), accepts `iron` |
| Language switch | disabled during a round; choice survives reload |

## E10. Decisions

1. **Naming:** show the 2018 names; accept the older Vietnamized names as correct with a note.
2. **Element names:** IUPAC names (as in the 2018 textbooks), except ten familiar elements that show their Vietnamese name first because players know them better: Nhôm, Lưu huỳnh, Sắt, Đồng, Kẽm, Bạc, Thiếc, Vàng, Thủy ngân, Chì. Older Vietnamized names (Natri, Heli, Cacbon …) are accepted too.
3. **Missing or wrong accents:** correct, with a warning.
4. **Translation review:** a side-by-side English / Vietnamese review sheet before committing.
5. **Tone and words:** "bạn"; the Scan power-up is called **Gợi ý** in Vietnamese; **chu kỳ** (not chu kì).
6. **Review wording:** power-ups are **Trợ giúp**; the makeover round is **Vòng gỡ gạc**; a metal's charge in names and Roman numerals is **hóa trị** ("Hóa trị mấy? Kim loại này có nhiều hơn một hóa trị, hãy thêm số La Mã: …"). "Điện tích" stays only for charge sums ("cân bằng điện tích").

---

# Part F — v2.1: Balancing (approved)

## F1. Goal

A new Compounds category, **Balancing**: the whole equation is shown, and the player fills in the coefficients. It builds on §B3.5 and §B6, which are already approved. The other v2.1 piece, Classification, is specced separately later.

## F2. Setup

- **Balancing** is a new checkbox in the **Reactions** group (Vietnamese: **Cân bằng phương trình**). It is off by default, like the other reaction categories. "Select all" includes it.
- **Questions come from all six reaction types**, whether or not those types are ticked (§B6), using whatever the chosen difficulty allows (§B5).
- **The round spreads questions evenly across the reaction types.** Otherwise Base + salt (180 of the 338 equations) would fill most of the round.
- **Trivial equations are left out.** Equations where every coefficient is 1 (`NaOH + HCl → NaCl + H₂O`, 70 of 338) have nothing to balance. That leaves about 270 equations.
- **Timer:** **45 s** for Balancing questions (`BALANCE_TIME_SECONDS`) and 30 s for everything else. In a mixed round, each question uses its own category's time.

## F3. The question

```
Cân bằng phương trình:            Balance the equation:
[ ] Al + [ ] O₂ → [ ] Al₂O₃
```

- **Boxes:** one small box before each formula, which accepts digits only (1–99).
  - An empty box counts as **1**.
  - A 0 is not allowed. The box shakes, and a note says "Coefficients start at 1".
- **Keyboard:**
  - Tab, →, ← or Space move between boxes;
  - Enter checks the answer;
  - typing in the last box doesn't submit on its own.
- **Power-up keys:** while a box has focus, Alt+1–6 uses a power-up (same as the answer box, §D6).
- **Live preview:** the formulas stay as they are; a box with a number shows it in front of its formula (`4Al`).

## F4. Checking

| Answer | Result |
|---|---|
| Atoms balance **and** the coefficients are the smallest whole numbers | **Correct** |
| Balances, but every coefficient can be divided by the same number (`8, 6, 4`) | **Wrong**, with the hint "Correct ratio, but divide everything by **2**" |
| Doesn't balance | **Wrong**. The feedback lists each unbalanced element: "O: 2 on the left, 3 on the right" |
| Every box empty (all 1s) and that doesn't balance | Wrong, same as above |

- **Any correct answer counts.** Since the coefficients must be the smallest whole numbers, there is only one right answer, so the checker compares atoms rather than a stored answer.

## F5. Explanation after answering (§B6a)

1. **Rule line:** the reaction rule, the same as for Reactions (for example "Kim loại + phi kim → hợp chất ion").
2. **Balanced equation**, with the coefficients highlighted: **4**Al + **3**O₂ → **2**Al₂O₃.
3. **Atom check table**, using the correct coefficients:

| | Left | Right |
|---|---|---|
| Al | 4 | 2 × 2 = 4 ✓ |
| O | 3 × 2 = 6 | 2 × 3 = 6 ✓ |

4. **Tip line** from a fixed balancing order:
   - **metals first**, then nonmetals, then H, then O;
   - polyatomic ions that appear on both sides (SO₄, PO₄, NO₃ …) are balanced as one unit.

   The tip names the first element that needed a coefficient above 1, for example "Start with O: 2 on the left, 3 on the right → make it 6 on both sides."

## F6. Power-ups

| Power-up | In Balancing |
|---|---|
| **Gợi ý / Scan** | Fills in and locks **one coefficient**: the largest one, which is usually the hardest |
| **Cơ hội thứ hai / Second chance** | Keeps the numbers you typed and shows which elements are unbalanced, then lets you fix them |
| Freeze, Shield, Double, Skip | Work as they do everywhere else |

## F7. Points, makeover, progress

- **Points:** the same as every other question (§D2). There's no extra for longer equations, for now.
- **Makeover round:** missed equations come back with empty boxes.
- **Missed list:** the results list shows the equation with the right coefficients.

## F8. Code changes

- **`compounds.js`:**
  - a `balance` question type;
  - generation spread across the reaction types;
  - removal of equations where every coefficient is 1;
  - `check`, `feedback` and `hint` for this type.
- **`chem/balance.js`** (new): `checkCoefficients(reaction, typed)`, which returns one of `{correct}`, `{notLowest, divisor}` or `{unbalanced: [{el, left, right}]}`. It also builds the atom table.
- **`ui/coefBoxes.js`** (new): the row of boxes, with keyboard handling and a `reset` / `reopen` / `disable` interface like `answerBox`.
- **Per-question timer:** the time comes from the question's category (`config.BALANCE_TIME_SECONDS`).
- **Locale:** English and Vietnamese strings for all of the above.

## F9. Acceptance examples (planned tests)

| Equation | Typed | Result |
|---|---|---|
| Al + O₂ → Al₂O₃ | 4, 3, 2 | correct |
| Al + O₂ → Al₂O₃ | 8, 6, 4 | wrong, "divide by 2" |
| Al + O₂ → Al₂O₃ | 2, 3, 1 | wrong; Al: 2 left, 2 right ✓ · O: 6 left, 3 right ✗ |
| Al + O₂ → Al₂O₃ | (all empty) | wrong; Al and O unbalanced |
| P₂O₅ + H₂O → H₃PO₄ | empty, 3, 2 | correct (empty = 1) |
| Ca(OH)₂ + H₃PO₄ → Ca₃(PO₄)₂ + H₂O | 3, 2, 1, 6 | correct |
| Na₂CO₃ + HCl → NaCl + H₂O + CO₂ | 1, 2, 2, 1, 1 | correct |
| Generation | 20 questions, Medium | no equation where every coefficient is 1; at least 4 reaction types appear |
| Al + O₂ → Al₂O₃ | Scan used | the largest coefficient (4, in front of Al) is filled in and locked |

## F10. Decisions

1. **Timer:** Balancing gets longer, **45 s** (`BALANCE_TIME_SECONDS`).
2. **Spread:** Balancing questions are spread evenly across reaction types. (Reaction-product questions already are: each ticked reaction type is its own bucket.)
3. **Scan / Gợi ý:** fills in and locks the largest coefficient.
4. **Points:** the same as every other question, for now.
5. **Atom table:** always shown in the explanation.

---

# Part G — v2.1: Classification (approved)

## G1. Goal

The last v2.1 piece is a **Classification** group of Compounds categories. The player answers by clicking one labelled button. The buttons are the real categories, not made-up distractors (§B3.3). Classification is quick to play, and it trains the ideas behind Names and Reactions: what kind of compound something is, how an oxide behaves, what dissolves, and what reacts.

## G2. Setup

- **New option group:** **Classification** (Vietnamese: **Phân loại**), shown between Names & formulas and Reactions. It has a "Select all" box, and all of its categories are off by default.

| Category | Vietnamese | Question | Buttons |
|---|---|---|---|
| **Compound type** | Loại hợp chất | What kind of compound is Ca(OH)₂? | Oxide · Acid · Base · Salt |
| **Oxide type** | Loại oxide | What kind of oxide is SO₂? | Acidic · Basic · Amphoteric · Neutral |
| **Solubility** | Tính tan | Is BaSO₄ soluble in water? | Soluble · Insoluble |
| **Will it react?** | Có phản ứng không? | Does BaCl₂ + Na₂SO₄ react? | No · Yes (**No always on the left, Yes on the right**) |

- **Mixing:** these categories can be mixed with any other Compounds category.
- **Difficulty:** the compounds and reactions come from the pools for the chosen difficulty (§B5), the same as everywhere else.
- **Timer:** **20 s** (`CLASSIFY_TIME_SECONDS`), because one click is quicker than typing.

## G3. Answering

- **Buttons:** one large button per answer, always in the same order. All four Oxide type buttons show even on Easy, where Neutral never comes up, because they are categories.
- **Keyboard:** the keys **A S D F** pick the 1st to 4th button. Each button shows its key, like the power-up keys. Keys 1–6 stay with power-ups (§D6).
- **After answering:**
  - the right button lights up cyan;
  - a wrong pick lights up magenta;
  - the explanation appears below (§G5).

## G4. Content and spread

- **Compound type:** every oxide, acid, base and salt in the pool.
  - **Spread evenly across the four answers.** Otherwise salts (241 of about 300 on Hard) would make "Salt" the right answer almost every time.
  - Hard includes acid salts such as NaHCO₃ and KHSO₄. They start with a metal, not H, so they are salts.
- **Oxide type:** every oxide in the pool, spread evenly across the types it allows.
  - **Basic:** most metal oxides.
  - **Acidic:** CO₂, SO₂, SO₃, P₂O₅, N₂O₅, NO₂, SiO₂.
  - **Amphoteric:** Al₂O₃, ZnO, Cr₂O₃, PbO, SnO, SnO₂.
  - **Neutral:** CO, NO.
- **Solubility:** every base and salt in the pool, **half soluble and half insoluble**. Compounds that break down in water (Al₂S₃, Fe₂S₃, Cr₂S₃, marked "—" in school tables) are never asked. Slightly soluble compounds count as insoluble (§B10), and the explanation says "slightly soluble".
- **Will it react?** Half Yes, half No. Pairs are taken from:

| Pair | "Yes" (reacts) | "No" (doesn't react) |
|---|---|---|
| Acid + salt | the curated Acid + salt reactions (§B6) | **curated** pairs where nothing forms a gas or precipitate, e.g. HNO₃ + NaCl, HCl + KNO₃. Concentrated-acid cases such as H₂SO₄ + NaCl are left out |
| Base + salt | the generated Base + salt reactions | generated: soluble base + salt where every product is soluble, e.g. NaOH + KCl |
| Salt + salt (new) | generated: two soluble salts whose swapped products include a precipitate, e.g. BaCl₂ + Na₂SO₄, AgNO₃ + NaCl | generated: two soluble salts with only soluble products, e.g. NaCl + KNO₃ |

## G5. Explanations (§B6a — always shown)

| Category | Explanation |
|---|---|
| Compound type | The rule, then the ion breakdown (§B6a). Rules: "H first (not water) → acid", "metal + OH → base", "two elements, one of them O → oxide", "metal (or NH₄) + anion → salt" |
| Oxide type | Why: acidic, "with water it forms an acid: SO₂ + H₂O → H₂SO₃"; basic, "reacts with acids to form salt + water (and with water to form a base, if that base is soluble: Na₂O → NaOH)"; amphoteric, "reacts with both acids and bases"; neutral, "doesn't react with water, acids or bases" |
| Solubility | The solubility rule for the anion, e.g. "Sulfates are soluble except Ba, Pb, Ca*, Ag* (*slightly)", "All nitrates are soluble", "Na, K, NH₄ compounds are always soluble" |
| Will it react? | Yes: the balanced equation and the reason ("BaSO₄ is insoluble and precipitates"). No: the products it would make, and "all soluble, no gas → no reaction" |

## G6. Power-ups

| Power-up | In Classification |
|---|---|
| **Scan / Gợi ý** | 4 buttons: **removes two wrong buttons**. 2 buttons: shows the rule to apply without giving the answer, e.g. "Look up the sulfate rule", "Would either product be a gas or a precipitate?" |
| **Second chance** | 4 buttons only. On a 2-button question a second try would be a free answer, so Second chance isn't offered there |
| Freeze, Shield, Double, Skip | Work as they do everywhere else |

## G7. Points, makeover, progress

- **Points:** the same as for every other question (§D2).
- **Makeover round:** works the same as for other questions.
- **Missed list:** shows the question and the right button, e.g. "Is BaSO₄ soluble in water? → Insoluble".

## G8. Code changes

- **`compounds.js`:**
  - a `classify` question type with `kind`: compoundType, oxideType, solubility or react;
  - generation spread evenly across answers;
  - `check`, `feedback`, `hint` and `answerText`.
  - The answer box gets a third look: a row of buttons (`inputKind` = 'choice', with `inputData` = the choices).
- **Oxide type data:** add `oxideType` to metal oxides. They are basic unless listed as amphoteric; the list goes in `data/compounds.json`.
- **`chem/react.js`** (new):
  - builds the Yes/No pairs for "Will it react?" from the solubility table;
  - adds a curated list of "No" pairs for acid + salt in `data/reactions.json`;
  - generates salt + salt pairs.
- **Solubility rule text** in the locales: one line per anion.
- **Locale:** English and Vietnamese text for all of the above.

## G9. Acceptance examples (planned tests)

From §B9: SO₂ → acidic · Al₂O₃ → amphoteric · CO → neutral · Na₂O → basic · BaSO₄ → insoluble · NaNO₃ → soluble · BaCl₂ + Na₂SO₄ → reacts · NaCl + KNO₃ → doesn't react · Ca(OH)₂ → base. Also:

| Case | Expected |
|---|---|
| NaHCO₃, Compound type | Salt |
| Ca(OH)₂, Solubility | Insoluble, with "slightly soluble" in the explanation |
| AgNO₃ + NaCl | reacts; AgCl precipitates |
| NaOH + KCl | doesn't react |
| HNO₃ + NaCl | doesn't react |
| Generation, 20 Compound type questions (Hard) | each answer appears 3–7 times |
| Generation, 20 Solubility questions | 8–12 soluble |
| Scan on a 4-button question | 2 buttons left, one of them right |
| Second chance on a 2-button question | not offered |
| Keys A S D F | pick buttons 1–4; 1–6 still use power-ups |

## G10. Decisions

1. **Keys:** A S D F pick buttons 1–4, and every button shows its key so it's clear which key is which.
2. **Timer:** 20 s.
3. **Two-button questions:** no Second chance; same points as everything else.
4. **Salt + salt:** included in "Will it react?".
5. **Spread:** answers are spread evenly. For Yes/No, **No is always the left button (A) and Yes the right (S)**.

---

# Part H — Identify mode (approved)

## H1. Goal

Identify is a third mode and the reverse of Locate. One cell on the blank periodic table **lights up**, and the player **types its symbol or name**. Locate teaches *where* an element is; Identify teaches *which* element sits in a place. It plugs into the same setup → round → makeover → results flow, with points, power-ups, both languages and explanations (§11, Part D, Part E).

## H2. Setup

- **Mode:** **Identify** (Vietnamese: **Nhận diện**) appears as a third mode card.
- **Question types**, switched like Locate's (§2.1). Each question picks one of the types that are switched on:

| Type | Prompt | Player types | Default |
|---|---|---|---|
| **Symbol** | "What is the symbol of the highlighted element?" | `Na` | on |
| **Name** | "What is the name of the highlighted element?" | `Sodium` (en) / `Sodium`, `Natri` (vi) | on |

- **Difficulty:** Easy / Medium / Hard / Impossible, the same element pools as Locate (§4.2). Missed elements come up more often (§6).
- **Round length:** 10, 20 or all.
- **Timer:** **20 s** (`IDENTIFY_TIME_SECONDS`).

## H3. The board and answering

- **Board:** the blank table from Locate (§3), with group and period labels and family colours. The target cell is **highlighted**, with a pulsing cyan outline and a "?" in the cell.
  - Elements answered correctly earlier in the round stay visible, as in Locate (§2.2).
- **Answer box:** sits on the same row as the question, with Enter to check, so the board keeps its space. Cells shrink a little to fit at 1280×720. The identity, other accepted names and symbol origin share one feedback line.
- **After answering:**
  - the whole board is revealed (§2.2);
  - the target cell is marked correct (✓) or shown as the answer;
  - if the player typed **another real element**, that element's cell is marked wrong (✗), so they can see where it really is.

## H4. Checking

**Symbol answers**

| Typed | Result |
|---|---|
| `Na` | correct |
| `na`, `NA` | **correct with a warning**: "Symbols start with a capital letter, then a small one: **Na**" (§B10, not too strict on capitals) |
| ` Na ` (spaces) | correct |
| `N` (another real element) | wrong. The feedback says "N is nitrogen" and marks it on the board |
| `Nx` (not an element) | wrong |

**Name answers:** the same lenient checker as compound names (§B3.2, §E3).

| Typed | Result |
|---|---|
| Any accepted name, any capitals, extra spaces | correct (`sodium`, `SODIUM`; vi also `Natri`, `Sắt`, `Iron`) |
| Spelling variant listed in the locale | correct (`aluminum`, `sulphur`, `cesium`) |
| One letter off in a 5+ letter name, when only one element name is that close | **correct with a warning**: "Check the spelling: **Chlorine**" |
| Missing or wrong accents (vi) | **correct with a warning**: "Kiểm tra dấu: **Sắt**" (§E3) |
| The **symbol** typed in a Name question (`Na`) | wrong, with the hint "That's the symbol. Type the name" |
| Another real element's name (`Sulfur` for Se) | **wrong**: it is never "corrected" as a typo (§B3.2) |

## H5. Explanation (always shown)

- **Identity:** "**Na** is **Sodium**, atomic number 11, atomic mass ≈ 23." (vi: "**Na** là **Sodium** (Natri), …", listing the other accepted names).
- **Position:** "Group IA (1), period 3 · Alkali metals", the same line as in Locate (§5).
- **Symbol origin:** when the symbol doesn't match the name, a short note says where it comes from:

| Symbol | Origin |
|---|---|
| Na | natrium |
| K | kalium |
| Fe | ferrum |
| Cu | cuprum |
| Ag | argentum |
| Sn | stannum |
| Sb | stibium |
| Au | aurum |
| Hg | hydrargyrum |
| Pb | plumbum |
| W | wolfram |

  The note reads "Na comes from the Latin *natrium*". The data goes in `data/elements.json` as `symbolFrom`; the wording goes in the locale.
- **Wrong element typed:** "You typed N: that's Nitrogen, group VA (15), period 2", with its cell marked on the board.

## H6. Power-ups

| Power-up | In Identify |
|---|---|
| **Scan / Gợi ý** | Shows the **first letter** of the answer and the **family**: "Starts with C · Halogens". In a Symbol question it is the symbol's first letter; in a Name question it is the shown name's first letter |
| Second chance, Freeze, Shield, Double, Skip | Work as they do everywhere else. Second chance keeps the typed text |

## H7. Points, makeover, progress

- **Points:** the same as for every other question (§D2).
- **Makeover round:** works the same as for other questions.
- **Best scores and missed items:** kept per mode, so Identify and Locate have separate records. The missed list shows "Element 11 (group IA, period 3) → Na · Sodium".

## H8. Code changes

- **`js/core/modes/identify.js`:** a new mode (`ui: 'table'` with an answer box).
  - It reuses the pools from `pools.js` and the name checker from `chem/names.js`, generalised so it can check against the element name lists.
- **`tableView`:** add `highlightTarget(number)` (pulsing cell with "?").
- **`app.js`:** a table mode can also have an answer box (today that's either-or).
- **Data and locale:**
  - `symbolFrom` in `data/elements.json`;
  - `mode.identify.*`, prompts, warnings and origin words in en and vi;
  - element-name spelling variants (aluminum, sulphur, cesium) move into `chem.spelling` so they work for both modes.

## H9. Acceptance examples (planned tests)

| Question | Typed | Result |
|---|---|---|
| Symbol, Na | `Na` | correct |
| Symbol, Na | `na` | correct + capitals warning |
| Symbol, Na | `N` | wrong; N marked on the board |
| Name, Na (en) | `sodium` | correct |
| Name, Al (en) | `aluminum` | correct |
| Name, Cl (en) | `chlorne` | correct + spelling warning |
| Name, Se (en) | `sulfur` | wrong (another element) |
| Name, Na | `Na` | wrong + "that's the symbol" |
| Name, Fe (vi) | `sat`, `Sắt`, `iron` | correct + accents warning / correct / correct |
| Name, Na (vi) | `natri` | correct |
| Scan, Cl, Name | — | "Starts with C · Halogens" |
| Explanation, Fe | — | includes "ferrum" |
| Generation, Easy, 20 | — | only elements 1–20, no repeats |

## H10. Decisions

1. **Question types:** Symbol and Name are two switches, both on by default; each question asks for one.
2. **Capitals in symbols:** `na` counts as correct, with a warning.
3. **Timer:** 20 s.
4. **Scan / Gợi ý:** first letter + family.
5. **Symbol origins:** included in the explanation.

---

# Part I — Sound (approved)

## I1. Goal

Short arcade sound effects that make answers and rewards feel good, in the "sci-fi lab arcade" style (§12a), without getting in the way of studying.

- **Sound never carries information on its own.** Everything it signals is already shown on screen.
- **Easy to turn off,** and remembered.

## I2. How the sounds are made

The sounds are **synthesized in the browser** with the Web Audio API: short oscillator blips, chords and noise bursts.

- **No audio files:** nothing to download, no licences, and nothing that breaks offline.
- **Matches the theme:** a clean, chiptune-like sound fits the arcade look.
- **Easy to tune:** each sound is a few lines of data (notes, wave shape, length, volume) in `js/ui/sounds.js`.

## I3. Which events make a sound

| Event | Sound | Notes |
|---|---|---|
| Correct answer | bright two-note blip, rising | **pitch rises with the streak**, one step per correct answer, up to streak 10 |
| Wrong answer | short low buzz, falling | soft, not harsh |
| Time's up | a lower buzz with a short "tick-tock" ending | |
| Last 5 seconds | quiet tick every second | stops while Freeze is on |
| Combo level reached (×1.5, ×2, ×3) | short three-note arpeggio | plays in place of the correct blip |
| Power-up earned (streak 3, 6, 9…) | sparkly gold chime | |
| Power-up used | one sound per power-up: Freeze "shhh" with a high shimmer, Scan sweep, Shield thud, Second chance rewind blip, Double "ding-ding", Skip whoosh | |
| Answer button pressed / cell clicked / Check | a very soft click | only for the player's own actions |
| Round complete | short fanfare: 3 notes; 5 notes if it's a new best | |
| Makeover round starts | the same "rewind" blip as Second chance | |

- **No sounds on the setup screen,** except the click when a round starts.
- **Browsers block sound until the first click or key press.** The first one (usually "Start") switches sound on.

## I4. Controls

- **Header:** a **sound button** next to the language menu, with a minimal line icon (a speaker with sound waves when on, crossed out when off or at 0 %). It is an inline SVG in the text colour, so it looks the same everywhere.
- **Volume:** clicking the button opens a small popover with a **volume slider** (0–100) and a **"Countdown ticks"** switch.
- **Keyboard:** **M** mutes or unmutes, except while typing in an answer box.
- **Saved:** on/off, volume and ticks are saved with the other settings (`progress.settings`).
- **Text:** all labels are in both locales (Âm thanh, Âm lượng, Tiếng đếm ngược).

## I5. Architecture

- **`js/ui/sound.js`** `createSound()`:
  - `play(name, { streak })`, `setVolume`, `setMuted`, `muted`;
  - one shared `AudioContext`, made on the first click or key press;
  - a master gain node for the volume.
- **`js/ui/sounds.js`:** the sound definitions as data.
- **`js/core/sfx.js`** (pure, tested): `soundsFor(entry, round)` decides which sounds an answer should make, from what the round reports (correct, timeout, new combo level, reward). `app.js` just plays them.
- **Tests:** `soundsFor` gets unit tests. `createSound` gets a test with a fake `AudioContext` (muted → nothing scheduled; volume → gain value).

## I6. Acceptance examples (planned tests)

| Situation | Sounds |
|---|---|
| Correct, streak 1 | `correct` (step 1) |
| Correct, streak 3, combo becomes ×1.5, reward earned | `combo`, `reward` |
| Correct, streak 4 | `correct` (step 4: higher than step 1) |
| Wrong | `wrong` |
| Timeout | `timeout` |
| Wrong with Shield | `wrong`, `shield` |
| Muted | nothing is scheduled |
| Volume 30 | master gain 0.3 |
| M key while typing in an answer box | no change |
| Freeze active, 3 s left | no ticks |

## I7. Out of scope (for now)

- **Background music.**
- **Voice:** for example, reading element names aloud, which might be nice for Vietnamese pronunciation later.
- **Haptics on phones.**

## I8. Decisions

1. **Source:** synthesized in the browser (Web Audio), no files.
2. **Default:** sound **on** at 60 % volume.
3. **Music:** none for now; the player will choose tracks later.
4. **Countdown ticks:** on by default (with their own switch). Not answered, so the proposal stands.
5. **Rising pitch with streak:** kept. Not answered, so the proposal stands.

---

# Part J — Metal + acid and displacement reactions (approved)

## J1. Goal

Two new reaction categories that depend on the **reactivity series** (dãy hoạt động hóa học), which §B7 left for later:

| Category | Vietnamese | Rule | Examples |
|---|---|---|---|
| **Metal + acid** | Kim loại + acid | a metal **above H** + dilute acid → salt + H₂↑ | Zn + HCl → ZnCl₂ + H₂ · Mg + H₂SO₄ → MgSO₄ + H₂ · 2Al + 6HCl → 2AlCl₃ + 3H₂ |
| **Metal + salt** | Kim loại + muối | a more reactive metal pushes a less reactive one out of its salt solution | Fe + CuSO₄ → FeSO₄ + Cu · Zn + CuCl₂ → ZnCl₂ + Cu · Cu + 2AgNO₃ → Cu(NO₃)₂ + 2Ag |

They work like the other reaction categories, with the same answer type (type the products, §B3.4), explanations, difficulty, power-ups and points.

They are also added automatically to:
- **Balancing** (Part F), which gets good new equations such as 2Al + 6HCl → 2AlCl₃ + 3H₂;
- **"Will it react?"** (Part G), as two new pair types, with "No" examples such as Cu + HCl and Cu + FeSO₄.

## J2. The reactivity series

The school series, kept as data in `data/reactions.json`:

**K · Ba · Ca · Na · Mg · Al · Zn · Fe · Ni · Sn · Pb · (H) · Cu · Hg · Ag · Pt · Au**

- **Li** is not in the school series. It is treated like Na, so it is left out like the other very reactive metals (§J3).
- **Mn and Cr** sit between Al and Zn in fuller series. Proposed: leave them out of these two categories, because the school series doesn't show them.

## J3. Which reactions are generated

**Metal + acid**
- **Acids:** **dilute HCl and H₂SO₄ only**. HNO₃ and concentrated H₂SO₄ are oxidising and don't give H₂, so they are not used.
- **Metals:** those between **Mg and Pb**: Mg, Al, Zn, Fe, Ni, Sn.
  - **Pb is left out:** PbCl₂ and PbSO₄ are insoluble and coat the metal, so the reaction stops.
  - **K, Ba, Ca, Na and Li are left out:** they react violently, and with the water first.
- **Iron and tin** form **Fe²⁺** and **Sn²⁺** with dilute acids (FeCl₂, FeSO₄, SnCl₂).
- **"No" side (for "Will it react?" only):** metals below H (Cu, Hg, Ag) with dilute HCl or H₂SO₄.

**Metal + salt (displacement)**
- **Metal:** Mg, Al, Zn, Fe, Ni, Sn, Pb or Cu. The very reactive metals are left out, for the same reason.
- **Salt:** must be **soluble** (solubility table, §B4.6), with a metal **below** the reacting metal in the series: Cu²⁺, Ag⁺, Hg²⁺, Pb²⁺, Sn²⁺, Ni²⁺, Fe²⁺, Zn²⁺.
- **Products:** the new salt (same anion) and the freed metal. Fe forms **Fe²⁺**.
- **Left out:**
  - Fe³⁺ salts (Fe + 2FeCl₃ → 3FeCl₂ and Cu + 2FeCl₃ don't follow the simple rule);
  - pairs where the new salt would be insoluble (it would coat the metal).
- **"No" side (for "Will it react?" only):** a metal with a salt of a metal **above** it, e.g. Cu + FeSO₄, Ag + Cu(NO₃)₂.
- **New species:** the freed metals (Cu, Ag, Hg, Pb, Sn, Ni, Fe, Zn) are added as elements, like the metals in Metal + nonmetal.

**Difficulty** comes from the pools (§B5): a reaction appears only if every species is in the pool.
- **Easy:** Mg and Al with HCl and H₂SO₄.
- **Medium:** + Zn, Fe, and the displacement reactions with Cu²⁺ and Ag⁺ salts.
- **Hard:** + Ni, Sn, Hg, Pb.
- **Too few on Easy:** Metal + salt has nothing at Easy, so the round takes questions from the other ticked categories (§B5).

## J4. Answering and checking

- **Products:** typed as in Reactions (§B3.4), e.g. `ZnCl2 + H2`. The order of the products doesn't matter, and coefficients are optional.
- **Common mistakes get hints:**

| Typed | Hint |
|---|---|
| `ZnCl2 + H` for Zn + HCl | "Hydrogen gas is H₂" |
| `FeCl3 + H2` for Fe + HCl | "With dilute acids iron forms Fe²⁺: FeCl₂" (wrong) |
| `CuSO4 + Fe` for Fe + CuSO₄ (swapped) | "The more reactive metal ends up in the salt" (wrong) |
| `ZnCl2` only | "Missing: H₂" (existing products checker) |

## J5. Explanation (always shown)

- **Reactivity series strip:** the series as a row of symbols, with the two metals (or the metal and H) highlighted and an arrow showing which one is higher:
  `K Ba Ca Na Mg Al [Zn] Fe Ni Sn Pb [(H)] Cu Hg Ag Pt Au`
- **Rule line:**
  - Metal + acid: "Zn is above H, so it pushes hydrogen out of the acid: metal + acid → salt + H₂↑."
  - Metal + salt: "Fe is more reactive than Cu, so Fe takes Cu's place in the salt and Cu comes out as a metal."
- **Balanced equation**, then the **ion breakdown** of the salt product (§B6a).
- **Iron note** when Fe is involved: "Iron forms Fe²⁺ here (iron(II))."
- **Vietnamese only:** the common mnemonic for the series, *"Khi Bà Con Nào May Áo Giáp Sắt Nhìn Sang Phố Hỏi Cửa Hàng Á Phi Âu"*, under the strip. You choose the exact wording (§J9).

## J6. Power-ups

| Power-up | Here |
|---|---|
| **Gợi ý / Scan** | The rule line plus the product count, e.g. "Metal + acid → salt + hydrogen gas. 2 products." For Metal + salt: "The more reactive metal goes into the salt. 2 products." |
| Others | Work as everywhere else |

## J7. Code changes

- **`data/reactions.json`:** `reactivity` (the series).
- **`chem.js`:**
  - generates `metalAcid` and `metalSalt` reactions with the rules in §J3;
  - adds the new element species;
  - adds the new types to `REACTION_TYPES`, which brings them into Reactions, Balancing and the setup checkboxes.
- **`chem/react.js`:** adds `metalAcid` and `metalSalt` pair types (Yes and No) to "Will it react?".
- **`products.js`:** adds the hints in §J4.
- **`compounds.js`:** reaction rule lines and the series strip block (a new `series` feedback block in `feedbackView`).
- **Locale:** text for all of the above in English and Vietnamese.

## J8. Acceptance examples (planned tests)

| Case | Expected |
|---|---|
| Zn + HCl | products ZnCl₂ + H₂; balanced Zn + 2HCl → ZnCl₂ + H₂ |
| Al + HCl | 2Al + 6HCl → 2AlCl₃ + 3H₂ |
| Fe + H₂SO₄ | FeSO₄ + H₂ (not Fe₂(SO₄)₃) |
| Cu + HCl | not generated as a reaction; "Will it react?" → No |
| Pb + HCl | not generated |
| Fe + CuSO₄ | FeSO₄ + Cu |
| Cu + AgNO₃ | Cu + 2AgNO₃ → Cu(NO₃)₂ + 2Ag |
| Cu + FeSO₄ | not generated; "Will it react?" → No |
| Na + CuSO₄ | not generated (very reactive metal) |
| Fe + FeCl₃ | not generated |
| Typed `FeCl3 + H2` for Fe + HCl | wrong, with the Fe²⁺ hint |
| Easy pool | Metal + acid has Mg/Al only; Metal + salt is empty and the round still fills |
| Balancing pool | includes 2Al + 6HCl → 2AlCl₃ + 3H₂ |

## J9. Decisions

These answers override §J2–§J4 where they differ.

1. **Oxidising acids, Hard only.**
   - Concentrated H₂SO₄ and HNO₃ (both concentrations) appear only on Hard, from a curated list. The concentration is shown next to the acid, e.g. "Cu + HNO₃ (đặc)".
   - Products are a salt, a gas from the acid (SO₂, NO or NO₂) and water. Metals go to their highest charge (Fe → Fe³⁺), and metals after H (Cu, Ag) react too.
   - Dilute HCl and H₂SO₄ are labelled "(loãng)" (dilute).
2. **Very reactive metals are included.**
   - With dilute acids: Li, Na, K, Ca and Ba make salt + H₂, with a note that they react with the water first.
   - With salt solutions: Na, K and Ba react with the water first, then the base precipitates the hydroxide. For example, 2Na + 2H₂O + CuSO₄ → Na₂SO₄ + Cu(OH)₂↓ + H₂↑. The question shows "Na + CuSO₄ (dd)"; the water appears in the balanced equation.
3. **"No reaction" typing questions on Hard only.** The answer "no reaction" / "không phản ứng" is accepted (e.g. Cu + HCl, Cu + FeSO₄). On Hard the input hint mentions it.
4. **Mnemonic** (Vietnamese, under the series strip): *"Khi nào cần may áo giáp sắt nhớ sang phố hỏi cửa hàng áo phi âu"*. So the series is **K Na Ca Mg Al Zn Fe Ni Sn Pb (H) Cu Hg Ag Pt Au**. Li and Ba aren't in it; they count as very reactive, alongside K, Na and Ca.
5. **Mn and Cr:** left out.

---

# Part K — Anions: acid radicals, OH⁻ and O²⁻ (approved)

## K1. Goal

Practise the **acid radicals** (gốc acid) on their own: Cl⁻, SO₄²⁻, NO₃⁻, CO₃²⁻ and the rest. Students need them before they can name or write any salt or acid, and right now they only meet them inside whole compounds.

## K2. Where it lives

A new category, **Acid radicals** (Vietnamese: **Gốc acid**), in the Compounds mode's **Names & formulas** group, next to Oxides, Acids, Bases and Salts (§B2).

It reuses the setup switches, difficulty, timer, power-ups, points, makeover round, explanations and both languages. It can be mixed with any other category.

## K3. The radicals

These come from `data/ions.json`, at their existing levels. O²⁻ is left out because it is not an acid radical, and so is OH⁻, which is a hydroxide group (§K8).

| Level | Radicals |
|---|---|
| Easy | Cl⁻ chloride · S²⁻ sulfide · NO₃⁻ nitrate · SO₄²⁻ sulfate · CO₃²⁻ carbonate |
| Medium | + F⁻ fluoride · Br⁻ bromide · I⁻ iodide · PO₄³⁻ phosphate |
| Hard | + SO₃²⁻ sulfite · NO₂⁻ nitrite · HCO₃⁻ hydrogen carbonate · HSO₄⁻ hydrogen sulfate · H₂PO₄⁻ dihydrogen phosphate · HPO₄²⁻ hydrogen phosphate |

## K4. Question types

| Type | Prompt | Answer | Default |
|---|---|---|---|
| **Formula → name** | "Name the acid radical SO₄²⁻." | `sulfate` (vi also `sunfat`, with the old-name note, §E2) | on |
| **Name → formula** | "Write the acid radical sulfate, with its charge." | `SO4 2-` | on |
| **Hóa trị (valence)** | "What is the valence of the radical SO₄?" | buttons **I · II · III**, keys A S D (§G3) | on |
| **Which acid?** | "Which acid does Cl⁻ come from?" | `HCl` (typed formula) | off |

These follow the existing **Directions** switches (§B2). Valence and Which acid? are two extra switches in that group, shown only when Acid radicals is ticked.

## K5. Typing a radical with its charge

A live preview shows the formula with a subscript and the charge as a superscript: `SO4 2-` → **SO₄²⁻**.

| Typed | Result |
|---|---|
| `SO4 2-`, `SO4^2-`, `SO4(2-)`, `SO₄²⁻` | correct |
| `SO42-` (no separator) | correct. The last digit before the sign is read as the charge, when that gives the expected radical |
| `SO4 -2` (sign before the number) | correct, with a warning: "Write the number first, then the sign: 2−" |
| `SO4` (no charge) | **correct with a warning**: "Add the charge: SO₄²⁻" (§K8) |
| `SO4 -` (wrong charge) | wrong, with the hint "Sulfate has charge 2−" |
| `so4 2-` (lower case) | correct, with the capitals warning (§B3.1) |
| `SO3 2-` for sulfate | wrong: that's sulfite |
| `Cl` for chloride | correct, with the "add the charge" warning |

## K6. Explanation (always shown)

- **Identity line:** "**SO₄²⁻** is **sulfate** · charge **2−** · valence **II**."
- **Where it comes from:** "It comes from **H₂SO₄**: take away 2 H⁺ → charge 2−, so valence II."
  - For acid salts: "**HSO₄⁻** comes from **H₂SO₄** losing only one H⁺ → charge 1−, valence I."
- **Name ending:** "-ate ↔ -ic acid (sulfate ↔ sulfuric acid)". This uses the existing -ide/-ate/-ite rules (§B6a). It is shown in English names, which match the 2018 names (§E2). In Vietnamese, the older name is added in brackets: sulfate (sunfat).
- **Example salt:** "e.g. Na₂SO₄, sodium sulfate", the first salt in the pool with that radical, so the radical is seen in use.

## K7. Power-ups and the rest

| Power-up | In Acid radicals |
|---|---|
| **Gợi ý / Scan** | Formula → name: the acid it comes from ("comes from H₂SO₄"). Name → formula: the charge ("charge 2−"). Valence: removes one wrong button. Which acid?: the number of H ("2 H"). |
| **Second chance** | Valence has 3 buttons, so it's allowed there (§G6). |
| Others | Work as everywhere else. |

- **Points:** the same as for every other question.
- **Missed items:** kept per radical and question type.
- **Planned tests:**
  - every example in §K5;
  - the names in both languages (`sulfate`, `sunfat` with the note, `sulfat` with no accents);
  - valence I/II/III for all 15 radicals;
  - "Which acid?" for each radical, including HSO₄⁻ → H₂SO₄ and H₂PO₄⁻ → H₃PO₄;
  - Easy pool = 5 radicals;
  - the category mixes with Salts in one round.

## K8. Decisions

1. **Place:** a category in Compounds' Names & formulas group. It is **off by default**, so saved setups don't change; the player ticks it.
2. **Question types:** Formula → name, Name → formula and Valence on by default; Which acid? off.
3. **Missing charge:** correct, with a warning.
4. **Acid-salt radicals:** Hard only.
5. **OH⁻ and O²⁻ are included.** The player needs their names to name bases and oxides. Since they aren't acid radicals, the category is called **Anions** (Vietnamese: **Anion**, with the description "gốc acid, OH⁻, O²⁻"). OH⁻ and O²⁻ are Easy, and they are skipped in "Which acid?". Their explanation says what they form instead: hydroxide → bases (NaOH), oxide → oxides (Na₂O).

---

# Part L — Untimed play (approved)

## L1. Goal

A way to play **without a timer**, for learning at your own pace. This suits a first pass through new material, such as anions or long equations, or a student who freezes under time pressure.

## L2. Setup

- **Timer switch:** a new **Timer** switch (Vietnamese: **Hẹn giờ**) in setup, next to the Power-ups switch.
  - It works in every mode.
  - It is **on by default** and remembered with the other settings.
- **Description shown under the switch:** "Turn off to answer at your own pace" ("Tắt để trả lời thong thả, không giới hạn thời gian").

## L3. Playing without a timer

- **No countdown:**
  - no timer bar;
  - no "Time's up";
  - no countdown ticks (§I3).
- **Instead of the bar:** a small "∞ No time limit" ("∞ Không giới hạn thời gian") label sits where the bar was, so the screen doesn't jump.
- **Makeover round:** untimed too, if the main round was.
- **Freeze:** pointless without a timer, so it is **not offered**. It is not in the starting kit and never given as a streak reward (§L5).
- **Everything else is unchanged:** power-ups, explanations, streaks and sound.

## L4. Points and best scores

- **No speed bonus:** every correct answer gets the base 100 points, times the combo (§D2).
- **Separate best scores:** untimed rounds keep their own records (`:untimed` in the best-score key, like `:nopw` for power-ups off, §D6). A relaxed round never beats a timed record, and the other way round.
- **Results screen:** shows "∞ No time limit" next to the score.

## L5. Decisions

1. **Points:** untimed rounds still score points, without the speed bonus.
2. **Best scores:** untimed rounds keep separate records.
3. **Freeze:** left out when untimed. It isn't replaced by another power-up.

---

# Part M — Chain Reactions mode (approved)

## M1. Goal

**Chain Reactions** (Vietnamese: **Chuỗi phản ứng**) is a fourth mode, and the classic Vietnamese "chuỗi phản ứng" exercise turned into a game. Substances are linked by arrows, and for each arrow **A → B** the player writes a reaction that turns A into B.

The mode has two ways to play, chosen in setup:

| | Normal (Bình thường) | Endless (Vô tận) |
|---|---|---|
| Board | a random map of substances with **10 arrows** | one arrow at a time |
| Order | the player picks any arrow | B becomes the next start: A → B → C → … |
| Lives | 3 | 3 |
| Round ends | all 10 arrows done, or 0 lives | 0 lives |
| Score | arrows done, plus points | chain length, plus points |

It reuses everything that already exists:
- the reactions from Compounds (§B6, Part J), plus the new ones in §M4;
- the equation checker, balancing (Part F) and explanations;
- difficulty, both languages, sound and power-ups (§M7).

## M2. Setup

- **Mode:** **Chain Reactions** on the mode menu.
- **Play style:** **Normal** / **Endless**, chosen with two option buttons.
- **Difficulty:** Easy / Medium / Hard. A reaction is used only if all its substances are in the pool (§B5).
- **Timer:** the Timer switch (Part L) works here. When it's on, each arrow gets **60 s** once it's selected (`CHAIN_TIME_SECONDS`). Running out costs a life.
- **Power-ups:** the switch works as in every mode (§M7).
- **No round length or makeover round:** Normal always has 10 arrows. Endless runs until the lives run out.

## M3. Which arrows exist

An arrow **A → B** exists when a reaction in the pool has A among its reactants and B among its products. Three rules keep the chains sensible.

1. **Stay on one thread.** B must contain A's **key element**:
   - the metal, for metals and their compounds;
   - otherwise the central nonmetal: S, C, N, P or Cl.

   So Fe → FeCl₂ → Fe(OH)₂ and S → SO₂ → SO₃ → H₂SO₄ are arrows. FeCl₂ → NaCl and CuSO₄ → BaSO₄ are not: they're real reactions, but the thread jumps to another element.
   - One exception: H₂SO₄ → Na₂SO₄ is allowed, because the thread is S.
2. **No helper substances as nodes.** H₂O, H₂, O₂, CO₂ (except in carbon chains), SO₂ (except in sulfur chains), NO and NO₂ only ever appear as the "other" reactant or a side product.
3. **One arrow per pair.** When several reactions turn A into B (for example Fe → FeCl₃ with Cl₂), any of them counts as a correct answer (§M5).

## M4. New reactions needed

The usual school chains need some steps the game doesn't have yet. These are added as reaction types in `chem.js`, so they also appear in Reactions, Balancing and "Will it react?":

| Type | Rule | Examples |
|---|---|---|
| **Oxide + acid** | basic oxide + acid → salt + H₂O | CuO + 2HCl → CuCl₂ + H₂O · Fe₂O₃ + 6HCl → 2FeCl₃ + 3H₂O |
| **Oxide + base** | acidic oxide + base → salt + H₂O | CO₂ + 2NaOH → Na₂CO₃ + H₂O · SO₂ + Ca(OH)₂ → CaSO₃ + H₂O |
| **Heating (nhiệt phân)** | insoluble base → oxide + H₂O; CaCO₃ → CaO + CO₂ (CaCO₃, MgCO₃, BaCO₃) | Cu(OH)₂ → CuO + H₂O · 2Fe(OH)₃ → Fe₂O₃ + 3H₂O |
| **Nonmetal + O₂** | S, C, P → oxide; SO₂ → SO₃ (catalyst V₂O₅) | S + O₂ → SO₂ · 4P + 5O₂ → 2P₂O₅ · 2SO₂ + O₂ → 2SO₃ |
| **Metal + O₂ / Cl₂ (more)** | adds Fe → Fe₃O₄ (sắt từ oxide) on Hard only | 3Fe + 2O₂ → Fe₃O₄ |
| **H₂ / CO + metal oxide** | reduction: CuO, Fe₂O₃, PbO → metal | CuO + H₂ → Cu + H₂O · Fe₂O₃ + 3CO → 2Fe + 3CO₂ |

Conditions appear next to the arrow, as in Part J: "(t°)", "(xt V₂O₅)".

**New species:** C, P, CO (already there as an oxide), Fe₃O₄ (Hard), and V₂O₅ (shown as the catalyst only).

## M5. Answering

- **Picking an arrow (Normal):** click an arrow, or its label, on the map. It lights up, and the answer box opens under the map with the prompt "Fe → FeCl₂".
- **What to type: the full equation.**
  - For example: `Fe + 2HCl -> FeCl2 + H2`.
  - `->`, `→` and `=` all work as the arrow.
  - Coefficients are optional.
  - The live preview shows subscripts, as in Reactions.
- **Checking:**
  - A must be among the reactants and B among the products.
  - The set of substances on both sides must match **any** reaction in the database that turns A into B, so Fe + CuSO₄ → FeSO₄ + Cu counts for Fe → FeSO₄ as well as Fe + H₂SO₄.
  - The order of substances doesn't matter.
  - Missing side products (e.g. leaving out H₂O) → wrong, with the hint "Missing: H₂O".
  - Typos in formulas → the same hints as in Reactions (§B3.4, §J4).
- **Coefficients (§M10):** if typed, they must balance. If left out, the answer is still correct, and the explanation shows the balanced version.
- **Correct:** the arrow turns **green** (cyan in the theme) and is locked.
- **Wrong:** the player loses a ♥. The arrow is marked wrong, and the explanation shows one correct equation. In Normal the arrow then counts as **done (red)**, so the player can't keep guessing on it (§M10).

## M6. The map (Normal)

- **Shape:** ~8–11 substances and exactly **10 arrows**, all connected, drawn as an SVG. Usually 2–3 short chains that meet or branch, like a textbook exercise.
- **Generation:**
  1. Start from a random substance.
  2. Grow along arrows from §M3, preferring unused substances, until there are 10 arrows.
  3. If it gets stuck, retry with another start.
- **Layout:** left-to-right layers (each arrow goes right or down), with the arrows numbered (1)–(10) like in textbooks.
- **Labels:** formulas with subscripts. On hover or focus, the substance's name is shown.
- **States:** an arrow is grey (to do), gold (selected), cyan with ✓ (correct) or magenta with ✗ (wrong).
- **Other arrows stay clickable** while one is selected. Choosing another one keeps what was typed for each arrow.
- **Layout and keyboard:**
  - **Small screens:** on screens below 1000 px the map scrolls sideways.
  - **Keyboard:** Tab moves between arrows, and Enter selects one.

## M7. Endless

- **Start:** a random substance from the pool that has at least one outgoing arrow.
- **Each step:** one arrow A → B, chosen at random from A's arrows, preferring arrows **not used yet** this run (no repeats, as you asked).
- **After answering:**
  - **Correct:** B becomes the new start.
  - **Wrong:** the player loses a ♥, sees the answer, and **still moves on to B**, so the chain continues.
- **Dead ends:** if A has no unused arrow left, the chain jumps to a fresh random start and says "New chain" ("Chuỗi mới").
- **Display:** the chain so far is shown as a growing strip of formulas, A → B → C → …, with ✓ / ✗ on each arrow and the last few in view.
- **End:** when the ♥ run out. The results show the chain length, points and the best chain record.

## M8. Lives, points and power-ups

- **Lives:** shown as ♥♥♥ in the HUD. Losing one plays the wrong sound plus a short "crack". At 0, the round ends.
- **Points:** the same as for every other question (§D2): base 100, combo, speed bonus when timed.
  - **Normal:** finishing all 10 arrows adds **+50 per ♥ left**.
  - **Best scores:** kept per play style, difficulty, power-ups and timer.
- **Power-ups:**

| Power-up | In Chain Reactions |
|---|---|
| **Gợi ý / Scan** | Shows the type of the other reactant, e.g. "+ an acid", "+ O₂ (t°)", "heat it (t°)" |
| **Khiên / Shield** | The next wrong answer **doesn't cost a life** |
| **Cơ hội thứ hai / Second chance** | One more try on a wrong answer before the life is lost |
| **Bỏ qua / Skip** | Endless only: swap A → B for another arrow from A (or a new start). It isn't offered in Normal |
| Freeze, Double | Work as usual (Freeze only when timed) |

- **Earning power-ups:** the starting kit and streak rewards work as in Part D.

## M9. Code changes (planned)

- **`chem.js` + data:** the new reaction types in §M4, which also flow into Compounds.
- **`js/core/chain.js`** (pure, tested):
  - builds the arrow graph with the §M3 rules;
  - generates a Normal map (10 arrows, connected);
  - picks the next Endless arrow without repeats;
  - checks a typed equation against all reactions for A → B.
- **`js/core/modes/chain.js`:** the mode itself. It doesn't use the Round engine's fixed question list; it runs its own small state machine (map, selected arrow, lives).
- **`js/ui/chainView.js`:** the SVG map with layering and arrow states, plus the Endless strip.
- **Locale:** text in English and Vietnamese.
- **Tests:**
  - the arrow rules (no thread jumps);
  - maps with exactly 10 arrows, connected;
  - Endless with no repeats;
  - the equation checker (order, arrows, optional coefficients, alternative reactions);
  - lives and the end of a round.

## M10. Decisions

These override §M3, §M5 and §M8 where they differ.

1. **What to type:** the full equation.
2. **Coefficients:** optional by default. A setup switch, **Require balanced equations** (Bắt buộc cân bằng), makes them required: with it on, an unbalanced answer (or one without coefficients where they're needed) is wrong.
3. **Wrong answer in Normal:** the arrow **stays open**, and the player can try again. Each wrong try costs a ♥. The answer is not shown until the arrow is solved or the round ends. Hints that would give it away ("Missing: H₂SO₄", "Not in this reaction: HCl") are not shown either. A wrong try only gets hints about the form of the answer (no arrow, A not on the left, B not on the right, unbalanced), or "That isn't a reaction that turns A into B". Endless, and the end of a Normal round, still show the full hints and the answer. Second chance isn't offered in this mode, because retrying is always allowed.
4. **Many reactions, more on harder levels.** §M3 rule 1 becomes:
   - **Easy:** B must contain A's key element (one thread).
   - **Medium:** B must share any element other than H and O with A (FeCl₂ → NaCl is allowed, through Cl).
   - **Hard:** any product of a reaction with A (except helper substances).
5. **New reactions:** all six types in §M4 are added. They are also new **Compounds reaction categories**, marked with a **NEW** tag in setup: Oxide + acid, Oxide + base, Heating, Nonmetal + O₂, Reduction. Fe₃O₄ joins Metal + nonmetal (Hard).

---

# Part N — Mole calculations (approved)

## N1. Goal

Practise converting between **moles (n)**, **mass (m, grams)** and **gas volume (V, litres)**, in both directions:

- n = m / M, so m = n × M
- n = V / 24.79, so V = n × 24.79 (gases only, at **25 °C and 1 bar**, "đkc" in the 2018 curriculum)

## N2. Where it lives

A new option group in Compounds, **Moles** (Vietnamese: **Tính số mol**), tagged NEW, after Classification. All four categories are off by default and can be mixed with any others.

| Category | Question | Answer |
|---|---|---|
| **Mass → moles** (m → n) | How many moles are in 11.7 g of NaCl? | 0.2 mol |
| **Moles → mass** (n → m) | What is the mass of 0.2 mol of NaCl? | 11.7 g |
| **Volume → moles** (V → n) | How many moles are in 4.958 L of CO₂ (25 °C, 1 bar)? | 0.2 mol |
| **Moles → volume** (n → V) | What volume does 0.2 mol of CO₂ take up (25 °C, 1 bar)? | 4.958 L |

Vietnamese prompts use the textbook wording: "Tính số mol của 11,7 g NaCl.", "Tính thể tích (đkc) của 0,2 mol CO₂."

## N3. Substances

- **Mass questions:** the oxides, acids, bases and salts of the chosen difficulty (§B5), spread evenly across the four types so salts don't dominate. Simple substances (metals, H₂, O₂, Cl₂, S, C, P) are included too.
- **Volume questions:** only substances that are gases at 25 °C and 1 bar, from a list in `data/compounds.json`:

| Level | Gases |
|---|---|
| Easy | H₂, O₂, Cl₂, CO₂, SO₂, **N₂** |
| Medium | + CO, NO₂, H₂S, **NH₃**, **CH₄** |
| Hard | + NO, HCl (as a gas) |

- N₂, NH₃ and CH₄ aren't in the game yet. They're added for these questions only.
- SO₃, H₂O, P₂O₅ and the other acids are not gases at 25 °C, so they never get a volume question.

## N4. Numbers

- **Built from the moles.** The game picks n first and works out m or V, so every answer comes out clean:

| Level | n is picked from |
|---|---|
| Easy | 0.1 · 0.2 · 0.3 · 0.5 · 1 · 2 |
| Medium | + 0.05 · 0.15 · 0.25 · 0.4 · 0.75 · 1.5 |
| Hard | + 0.01 · 0.02 · 0.025 · 0.035 · 0.125 |

- **Atomic masses** are the school values already in the game (Cl = 35.5, Cu = 64, Fe = 56).
- **The atomic masses needed are shown** under the question, as in a Vietnamese exam paper: "Cho: Na = 23, Cl = 35,5". The player still has to work out M.
- **Given values are exact, never rounded** (0.025 mol → 0.61975 L). The number formatter only shows 2 decimals today, so these questions need more.

## N5. Typing and checking

- **Answer box:** a number, with the expected unit shown beside it (mol, g or L).
- **Decimals:** both `0.2` and `0,2` work in either language. Thousands separators aren't used: a dot or comma always means a decimal.
- **Unit:** optional. `0.2`, `0.2 mol` and `0,2mol` are all correct. A different unit (`0.2 g`) is wrong.
- **Rounding:** an answer within **1 %** of the exact value is correct. If it isn't exact, a note shows the exact value.
- **Common mistakes** get their own hint:

| What the player did | Hint |
|---|---|
| used 22.4 instead of 24.79 | "22.4 L/mol is for 0 °C and 1 atm, not for 25 °C and 1 bar." |
| multiplied instead of divided, or the reverse | "Check the formula: should you multiply or divide?" |
| ignored a subscript, e.g. took M(H₂O) = 17 | "Check the molar mass: count every atom." |
| used the atom's mass for a diatomic gas (O = 16 for O₂) | "O₂ has 2 atoms." |

Since Second chance allows a retry, hints shown before the question closes never give M or the answer.

## N6. Explanation (always shown)

Worked in steps, for 11.7 g of NaCl:

1. **Molar mass**, split by atom in the usual highlight colours: M = **23** (Na) + **35.5** (Cl) = 58.5 g/mol. For Al₂(SO₄)₃: 2 × 27 + 3 × (32 + 4 × 16) = 342.
2. **Formula:** n = m / M
3. **Numbers:** n = 11.7 / 58.5 = **0.2 mol**

Volume questions skip step 1, with a note: "One mole of any gas takes up 24.79 L at 25 °C and 1 bar, so M isn't needed."

## N7. Timer, power-ups and points

- **Timer:** **60 s** (`MOLE_TIME_SECONDS`), because there is arithmetic to do. The Timer switch works as usual (Part L).
- **Gợi ý / Scan:** shows the formula to use. For mass questions it also gives M.
- **Other power-ups, points, streaks, makeover and best scores:** unchanged.

## N8. Code changes (planned)

- **`js/core/chem/moles.js`** (new, pure): molar mass and its steps, question numbers, answer parsing, checking and mistake detection.
- **`compounds.js`:** the `moles` question type and the four options.
- **Answer box:** a number input with a unit label.
- **`data/compounds.json`:** the gas list, plus N₂, NH₃ and CH₄, kept out of every other category.
- **`i18n.js`:** a number format with more decimals.
- **Locale:** English and Vietnamese text.

## N9. Acceptance examples (planned tests)

| Question | Typed | Result |
|---|---|---|
| 11.7 g NaCl → mol | `0.2`, `0,2`, `0.2 mol` | correct |
| 11.7 g NaCl → mol | `0.2 g` | wrong (unit) |
| 0.1 mol Al₂(SO₄)₃ → g | `34.2` | correct |
| 4.958 L CO₂ → mol | `0.2` | correct |
| 0.2 mol CO₂ → L | `4.96` | correct, exact value noted |
| 0.2 mol CO₂ → L | `4.48` | wrong + the 22.4 hint |
| 0.5 mol O₂ → g | `8` | wrong + the "2 atoms" hint |
| 0.2 mol NaCl → g | `292.5` | wrong + the multiply/divide hint |
| Volume questions | any level | only substances from the gas list |
| N₂, NH₃, CH₄ | other categories | never asked |

## N10. Decisions

1. **Atomic masses:** the ones needed are always shown under the question.
2. **Two-step questions:** a fifth category, **Mass ↔ volume** (gases only), asked on Hard only.
3. **Rounding:** answers within 1 % are correct, with the exact value noted.
4. **Calculator:** none in the game.
5. **Timer:** 60 s.

---

# Part O — Learn: table, lab and solubility chart (approved)

## O1. Goal

The quizzes test knowledge, but nothing teaches it first. **Learn** (Vietnamese: **Học**) adds three pages to explore with no score, lives or timer:

| Page | Vietnamese | Teaches |
|---|---|---|
| **Periodic table** | Bảng tuần hoàn | what each element is and what it forms |
| **Lab** | Phòng thí nghiệm | how charges build formulas, and what reacts |
| **Solubility chart** | Bảng tính tan | what dissolves, and how to remember it |

All three use the same data as the quizzes, so they can never disagree with a quiz answer.

## O2. Getting there

- **Header:** two tabs, **Play** (Chơi) and **Learn** (Học). Learn opens a small menu of the three pages.
- **During a round** the Learn tab is locked, like the language menu, so it can't be used to look up answers.
- **From a quiz:** each mode in setup gets a "Learn this first" link to the page that fits it. The results screen links "To practise" items to the right page (a missed element opens that element).
- **Addresses:** each page has its own link (`#learn/table/Fe`, `#learn/lab`, `#learn/solubility`), so Back works and a page can be shared.

## O3. Periodic table

- **Layout:** the full table from Locate (§3) with every symbol, number and name filled in, and a **sidebar** on the right.
- **Hover** previews an element in the sidebar. **Click** or tap pins it, so the mouse can move away. Arrow keys move between cells.
- **Search box:** finds an element by name, symbol or number, with the lenient checker (§H4).

**Sidebar, in this order:**

| Field | Example: Fe |
|---|---|
| Symbol, name, number | Fe · Sắt (Iron) · 26 |
| Group and period | VIIIB (8), period 4 · Transition metals |
| Atomic mass | 56 (exact: 55.845) |
| Type | Metal (or nonmetal, metalloid, noble gas) |
| Common valences | II, III |
| Oxidation states | +2, +3 |
| Pure substance (đơn chất) | Fe (O₂ and O₃ for oxygen, graphite and diamond for carbon) |
| Oxides, with their type | FeO (basic), Fe₂O₃ (basic), Fe₃O₄ |
| Hydroxides | Fe(OH)₂, Fe(OH)₃, with colour and solubility |
| Ions | Fe²⁺, Fe³⁺ |
| Ores and sources, with formulas | hematite Fe₂O₃, magnetite Fe₃O₄, limonite, siderite, pyrite (air for N₂ and O₂, seawater for Br₂) |

- **Nonmetals** show the **acids** of their oxides in the hydroxide row (S: H₂SO₃, H₂SO₄), as Vietnamese textbooks do.
- **Formulas are links:** clicking one opens it in the lab.
- **Colouring switch:** by family (as now), by metal / nonmetal, or by state at 25 °C.
- **Coverage:** every element gets the first four fields. Valences, oxides and hydroxides are filled in for the elements taught at school (about 45). The rest say "not covered at school" instead of guessing.

## O4. Lab: building compounds

**Puzzle pieces**
- A **cation** has one **hole** per positive charge, and an **anion** has one **tab** per negative charge. Ba²⁺ has 2 holes and PO₄³⁻ has 3 tabs.
- Pieces sit in a tray on the left, cations above anions, with a filter by level.
- **Drag** a piece onto the bench, then bring a cation and an anion together: they click into place.
- **Balancing:** if charges don't match, the missing pieces **fly in by themselves** until every hole is filled. Ba²⁺ + PO₄³⁻ pulls in 2 more Ba²⁺ and 1 more PO₄³⁻: 6 holes, 6 tabs.
- The finished block shows its formula, its name and the sum "3 × (+2) + 2 × (−3) = 0", then shrinks to a compound card.
- **Pairs that don't exist** (Al³⁺ + CO₃²⁻) bounce apart, with the reason from the exclusion list (§B4.5).
- **H⁺** is in the tray too, so acids are built the same way: 2 H⁺ + SO₄²⁻ → H₂SO₄.

**Typing instead**
- A box above the bench takes a **name or formula** in either language (`Ba3(PO4)2`, `barium phosphate`, `bari photphat`), using the quiz checkers.
- It also adds things that aren't built from ions: metals, H₂O, CO₂, SO₂, Cl₂ and so on.
- Suggestions appear while typing.

## O5. Lab: reactions

- **Drag** one substance onto another to mix them. A **Heat (t°)** button warms a single substance or a mixture.
- **Results come from the game's own reaction data** (about 1,400 reactions). There are three outcomes:

| Outcome | What happens |
|---|---|
| **It reacts** | the two cards merge in a beaker, the effect plays, and the products come out as new cards. The balanced equation and the rule appear below |
| **No reaction** | the cards slide apart, with the reason ("both products are soluble", "Cu is below H") |
| **Not in the lab** | "The lab doesn't know this one." It never claims "no reaction" when it simply has no data |

- **Wrong conditions:** if a reaction needs heat, the lab says so instead of "no reaction".
- **More than one possible reaction** (dilute or concentrated acid): the lab asks which to use.

**Effects**

| Product | Effect | Examples |
|---|---|---|
| Precipitate | solid falls and settles, in its real colour and texture | AgCl white and curdy · Cu(OH)₂ blue · Fe(OH)₃ red-brown · Fe(OH)₂ pale green · PbI₂ yellow · BaSO₄ white powder |
| Gas | bubbles rise, coloured if the gas is | H₂ and CO₂ colourless · NO₂ brown · SO₂, H₂S with a smell note |
| Metal | a coating in its colour | Cu red · Ag grey |
| Solution | the liquid changes colour | Cu²⁺ blue · Fe³⁺ yellow-brown · Fe²⁺ pale green |

- **Sounds:** fizz, plop and click, using the sound settings (Part I).
- **Notebook:** lists every reaction found, with its equation. Each one can be replayed. It is saved in the browser.
- **Bench tools:** Undo, Clear, and a limit of 12 cards so it stays readable.
- **Without dragging:** click one card, then another, to combine them. This covers keyboards, touch screens and anyone who finds dragging hard.

## O6. Solubility chart

- **Grid:** 21 cations + H⁺ down, 17 anions across, in the quiz's own colours:

| Mark | Meaning |
|---|---|
| **T** (S in English) | soluble |
| **K** (I) | insoluble |
| **I** (SS) | slightly soluble |
| **—** | doesn't exist or breaks down in water |

- **Simple view first:** the acid-salt anions (HCO₃⁻, HSO₄⁻ …) and rarer metals are hidden behind a "Show all" switch.
- **Hover** lights up the row and column. The panel shows the formula, name, the rule that decides it, and the colour of the solid.
- **Rules to remember**, beside the chart. Clicking a rule lights up every cell it explains and dims the rest:
  1. **Always soluble metals:** Li⁺, Na⁺, K⁺, NH₄⁺. Everything with them dissolves.
  2. **Always soluble anions:** NO₃⁻ (and HCO₃⁻, HSO₄⁻, H₂PO₄⁻).
  3. **Cl⁻, Br⁻, I⁻:** soluble, except with Ag⁺, Pb²⁺ (and Cu⁺; also Hg²⁺ for I⁻).
  4. **SO₄²⁻:** soluble, except with Ba²⁺, Pb²⁺ (Ca²⁺ and Ag⁺ slightly).
  5. **OH⁻:** insoluble, except with rule 1 metals and Ba²⁺ (Ca²⁺ slightly).
  6. **S²⁻:** insoluble, except with rule 1 metals, Mg²⁺, Ca²⁺ and Ba²⁺.
  7. **CO₃²⁻, SO₃²⁻, PO₄³⁻:** insoluble, except with rule 1 metals.
- **Hide and check:** a switch blanks the chart, and clicking a cell reveals it. This is for self-testing and isn't scored.
- **Practise** button: starts a Solubility quiz (§G2).

## O7. Shared

- **Languages:** everything in English and Vietnamese. Colours and textures are text too, so colour is never the only clue.
- **Screen size:** designed for a computer. On a phone, the table and chart scroll, and the sidebar moves to the bottom. The lab uses tapping instead of dragging.
- **Reduced motion:** effects become a still picture with a caption.

## O8. Build order and code (planned)

| Step | What | Why this order |
|---|---|---|
| **O-1** | Learn tab, addresses, **solubility chart** | smallest: its data already exists |
| **O-2** | **Periodic table** and sidebar | needs new element data (valences, metalloids, states) |
| **O-3** | **Lab: building** compounds and typing | puzzle pieces, dragging |
| **O-4** | **Lab: reactions** and effects | needs a colour and texture list for about 50 solids |

Each step is played and committed before the next one starts.

- **New data:** `elements.json` (type, valences, oxidation states, state at 25 °C); `data/appearance.json` (colours and textures of solids, gases and solutions).
- **New core, pure and tested:** `core/lab.js` (combine ions, mix, heat, the three outcomes); `core/learn/elementInfo.js`; solubility rules as data.
- **New UI:** `ui/learn/` with `tablePage.js`, `labPage.js` and `solubilityPage.js`.
- **Planned tests:**
  - Ba²⁺ + PO₄³⁻ → 3 and 2; Al³⁺ + CO₃²⁻ refused;
  - every reaction in the data can be reproduced in the lab;
  - an unknown pair gives "not in the lab", never "no reaction";
  - every precipitate has a colour in both languages;
  - every chart cell matches `isSoluble`, and the seven rules together explain every cell;
  - Learn can't be opened during a round.

## O9. Decisions

1. **Missing pieces in the lab:** fly in by themselves.
2. **Learn during a round:** locked.
3. **Build order:** chart → table → building compounds → reactions.
4. **Solubility rhyme:** none for now; the rules stand alone.
5. **Valences and oxidation states:** both are shown.

**Settled while building the chart (O-1):**
- O²⁻ is not on the chart, because school charts leave oxides out.
- More rules were needed to explain every cell: **H⁺ (acids): all soluble**, and, with "Show all", F⁻, NO₂⁻ and the acid-salt anions.
- A solid's colour is shown only when it's a well-known one (`data/appearance.json`). The others show none rather than a guess.

**Settled while building the table (O-2):**
- Cells show the symbol and number, plus the name when the window is big enough to read it. Learn pages use the whole window (up to 1840 px), unlike the quizzes.
- 36 elements have valences and compounds (`data/school.json`). Noble gases say they hardly react; the rest say "not covered at school".
- Chromium and manganese show both hydroxides and acids, since their high oxidation states form acids.
- Formulas become links once the lab exists (O-3).
- The whole table is always visible: cells shrink to fit and it never scrolls sideways, even on a phone. This replaces §O7's "the table scrolls". When cells get very small, the numbers show only in the sidebar.

**Settled while building the lab, part 1 (O-3):**
- Holes and tabs sit on one edge, so a finished block is always two flush columns: cations left, anions right.
- **Clicking works like dragging:** click one ion, then an opposite one. Dragging a piece off the bench removes it.
- The finished block rests about 2 seconds, then becomes a card. A small picture of it stays in the side panel, and "Build it again" replays it.
- **H⁺ + OH⁻** (or O²⁻) makes water. H⁺ with an acid-salt anion (HCO₃⁻ …) is refused, with a tip to use the anion without H.
- **Typed mistakes are explained:** a pair that doesn't exist gives its reason (AgOH), and wrong numbers or a missing (II) offer the real compounds (FeCl → FeCl₂, FeCl₃).
- An ion with its charge can be typed too (`SO4 2-`).
- The typing box knows only the substances the quizzes use. Formulas in the table's sidebar are links only when the lab has them.
- Compounds' "Learn first" button now opens the lab.

**Settled while building the lab, part 2 (O-4):**
- **More than the quizzes' data.** The quizzes only sample some families, so the lab (and only the lab) fills them in from the same school rules: acid + any carbonate, sulfite or sulfide; acid + soluble salt; ammonium salt + base → NH₃; heating hydrogen carbonates. About 1,600 reactions in all.
- **More known "no reactions":** substances that share an ion, things that only dissolve in water, metals and oxides that water doesn't affect, neutral oxides, and Na/K carbonates and hydroxides when heated.
- **Metal + nonmetal needs heat** in the lab, except very reactive metals with O₂.
- **Strength of the acid:** the lab asks only when both strengths are known (Cu + H₂SO₄); otherwise the equation shows which one is meant.
- Amounts are ignored: both cards are used up, and every product comes out as a card, water included.
- Clicking mixes only after the first card was clicked too; a card that was just typed in doesn't count.
- The notebook replays a reaction in the side panel, without touching the bench.
- **Motion effects** has its own switch on the bench. It follows the computer's setting until the player changes it (Windows can turn all animation off).
- Beaker colours: `data/appearance.json` also lists dry solids, metals, solutions and gases. As before, an unlisted colour isn't guessed.

**More reactions in the lab (after the first try-out):**
- `data/labReactions.json`: about 770 more equations and 143 more substances (KMnO₄, MnO₂, H₂O₂, CaC₂, acetic acid…), in 48 families, **for the lab only**. The quizzes don't use them. Some go beyond the textbook, so all of them carry the note "Extension".
- With Ca(OH)₂, sulfites, sulfides, fluorides, HBr, HI and H₃PO₄ added to the generated families, the lab knows about 3,200 reactions.
- Every family has its own explanation. For redox it names the oxidising and the reducing agent.
- Hot and cold can give different products (Cl₂ + KOH). Cold concentrated HNO₃ and H₂SO₄ is a choice of its own (Al, Fe and Cr become passive).
- Water, and O₂ from the air, join in by themselves, so no mixture needs more than two cards. Catalysts are written above the arrow.
- "Surprise me" plays a reaction that isn't in the notebook yet.
- **Fixed in the quizzes too:** FeO and Fe(OH)₂ with HNO₃ no longer give Fe(NO₃)₂; HNO₃ oxidises Fe²⁺ to Fe³⁺. The quizzes leave these two pairs out.
- **Table:** N also shows valences I and V, with a note on why some books write IV for N₂O₅. In Vietnamese, ores also show the traditional transcription: magnetite (manhetit).

**Checked against the textbooks (Kết nối tri thức, KHTN 6–9 and Hóa học 10–12):**
- `data/textbook.json` lists 172 reactions the books show, by book and page (the book's own page numbers). Each was read off the scanned page. Entries match on what goes in; when the same mix can go several ways, the entry also names the acid's strength, heating, or a product.
- **In the lab, a reaction from the books shows "📖 In your textbooks: KHTN 8, p. 50 · Chemistry 12, p. 133"** (up to three pages). The note "Extension" now means it is not in these books.
- **Metals with HNO₃** (NO, NO₂ …) are not in the series. Chemistry 11 only shows NH₃, CaCO₃ and gold in aqua regia with it, so the lab says so ("older textbooks did"). The quizzes keep these reactions.
- **Fixed to match the books:** Cl valences I, III, V, VII (KHTN 7); Ca/Ba nitrates decompose to the oxide + NO₂ + O₂ (Chemistry 12); NaBr and NaI with concentrated H₂SO₄ give NaHSO₄ (Chemistry 10); complexes use square brackets: [Ag(NH₃)₂]Cl, [Cu(NH₃)₄](OH)₂, K₂[HgI₄] (Chemistry 12).
- **Added from the books:** glucose fermentation and ethanol → acetic acid with yeast (KHTN 9); NH₃ + O₂ → NO over Pt (Chemistry 10, 11); acid rain, NO₂ / SO₂ + O₂ + H₂O (Chemistry 10, 11); CuSO₄ + concentrated HCl → yellow [CuCl₄]²⁻ (Chemistry 12); the Solvay process as NaCl + NH₄HCO₃ (Chemistry 12, where NH₃, CO₂ and water go in separately).
- **One substance, several ways:** glucose can ferment or char, and NH₃ can burn or go over Pt, so the lab asks which, as it does for the acid's strength.
- **Not yet:** the lead–acid battery (Pb + PbO₂ + H₂SO₄) needs three cards; electrolysis, aqua regia and the KMnO₄ titration are left for later.

**The old books and the special topics:**
- Also read: the old programme's Hóa học 8–12 and Hóa học 10–12 nâng cao, and KNTT's Chuyên đề học tập Hóa học 10–12. 114 more page entries, for reactions the KNTT books leave out (286 in all).
- A reaction found only there shows "📖 Not in the Kết nối tri thức books, but in: old Chemistry 11, p. 40 · …". The KNTT books always come first, and up to three pages are shown.
- Found by matching scans, then checked by hand for the important ones: metals with HNO₃ (old Hóa học 11 p. 40, 11 nâng cao p. 50, Hóa học 12 nâng cao p. 172, 197, 199, 214) and Al with NaOH → NaAlO₂ (old Hóa học 12 p. 123, 126, 127). The scans lose many equations, so some reactions in these books may still say "Extension".
- Al and Zn with dilute HNO₃ give N₂O or NH₄NO₃ in the old book, not the lab's NO, so those are not labelled. Zincates are in none of the books.
- **Light as a condition:** alkanes with Cl₂ or Br₂ react only in light (Chemistry 11 p. 86). The lab says the mix needs light and offers "Shine light", which works like heating but without a flame, and writes "ánh sáng" over the arrow. Added: CH₄ → CH₃Cl → CH₂Cl₂ → CHCl₃ → CCl₄ with Cl₂, CH₄ + Br₂, and C₂H₆ with Cl₂ and Br₂.
- **The full check of the books (exercises included):** every "A + B" line in all 17 books was pulled out and compared with the lab. What was missing is now in, each with its pages:
  - **A third substance:** some mixtures react only with H₂SO₄, HCl, NaOH or NH₃ added (KMnO₄ or K₂Cr₂O₇ in acid, the lead–acid battery, aqua regia, Tollens' and Cu(OH)₂ tests, iodoform). The two cards alone say "this mixture also needs H₂SO₄" with an "Add H₂SO₄" button, and the equation shows all three. When a pair also reacts without it (glucose + Cu(OH)₂), the player chooses "As it is" or "Add NaOH". When it doesn't react at all without it (Au + HNO₃), "no reaction" stays, with a tip and the button.
  - **Electrolysis:** a card's own "Electrolyse" button, enabled only when there is something to electrolyse; molten (đpnc) or in solution (đpdd), with a choice when both exist (NaCl). NaCl, MgCl₂, Al₂O₃ (cryolite), and solutions of NaCl (with a membrane), CuCl₂, CuSO₄, ZnSO₄ and water. Heating alone never electrolyses.
  - **More ways one mix can go:** ethanol with H₂SO₄ at 140 °C or 170 °C; C₂H₄ or C₄H₁₀ with O₂, burnt or with a catalyst; CO₂ + H₂O, dissolving or photosynthesis (with light).
  - **Organic chemistry of Chemistry 11–12 and KHTN 9:** benzene and toluene, alkenes and alkynes (HBr, KMnO₄, AgNO₃/NH₃), phenol, aldehydes and ketones, carboxylic acids and esters, fats and soap, glucose, sucrose, glycerol, amines, aniline and glycine, and industrial routes (CH₃OH + CO, CH₄ at 1500 °C, urea).
  - **Inorganic leftovers from the advanced books:** Zn + CrCl₃, CrO₃ + NH₃, NH₄Cl + NaNO₂, F₂ + NaOH, K₂MnO₄ in water, SO₂ + HNO₃.
  - Still left out: reactions that need three or more substances of the player's choosing (black powder), Al/Zn/Mg giving N₂O, NH₄NO₃ or H₂S, and zincates.

---

# Part P — Mock test: Grade 8, semester I final (approved)

## P1. Goal
A practice exam like the real end-of-semester-I test (kiểm tra cuối học kì I) for KHTN 8 (KNTT), chemistry part. It focuses on **Bài 8 Acid, Bài 9 Base and the pH scale, Bài 10 Oxide**. The player sits it like a real test, then gets a mark out of 10 and every answer explained.

## P2. What it covers
Only what KHTN 8 teaches, with the book's own words, names and conditions.
- **Focus, about 70% of the marks:**
  - Bài 8 (pp. 35–38): acids make H⁺; formula = H + acid radical; litmus turns red; acid + metal → salt + H₂ (Mg, Zn, Fe; not Cu); uses of H₂SO₄, HCl and CH₃COOH; safety when diluting H₂SO₄.
  - Bài 9 (pp. 39–43): bases make OH⁻; naming (metal (valency) + hydroxide); alkalis vs insoluble bases from the solubility table; litmus turns blue, phenolphthalein turns pink; neutralisation; uses of NaOH; lime on acidic soil and on insect stings; pH < 7, = 7, > 7, and comparing acids by pH.
  - Bài 10 (pp. 44–47): what an oxide is; metal and non-metal oxides from O₂; naming, with prefixes; the four types (acidic, basic, amphoteric: Al₂O₃ and ZnO, neutral: CO and NO); acidic oxide + alkali, basic oxide + acid; CO₂ + Ca(OH)₂ (cloudy limewater); rust removal with HCl; greenhouse gas and acid rain.
- **The rest of semester I, about 30%:**
  - Bài 2: physical vs chemical change.
  - Bài 3: moles; gas volume at 25 °C, 1 bar (24.79 L/mol); gas density ratio.
  - Bài 4: solubility, C% and C_M.
  - Bài 5: conservation of mass and balancing.
  - Bài 6: calculations from an equation, and yield.
  - Bài 7: reaction rate and catalysts.
  - Bài 11: salts.
  - Bài 12: fertilisers.

## P3. The test
| Part | What | Marks |
|---|---|---|
| I. Trắc nghiệm | 16 multiple-choice questions, A–D, one right answer | 4 (0.25 each) |
| II. Điền khuyết | 4 questions, 12 blanks in all | 6 (0.5 per blank) |

- **Part I** mixes question kinds:
  - Concept: "Which is a base?", or which ion an acid makes in water.
  - Indicator colours and pH.
  - Classifying, e.g. what kind of oxide SO₂ is, or alkali vs insoluble base.
  - Naming: formula → name and name → formula.
  - "Which substance reacts with…?"
  - Uses and safety.
  - Short sums: the mass of 0.5 mol of CaO.
- **Part II** is fill in the blanks, typed. Each question has 3 blanks:
  1. **Complete the equations** (focus lessons): a missing formula or coefficient, e.g. `Fe₂O₃ + 6HCl → 2____ + 3H₂O` or `CO₂ + ____ → CaCO₃↓ + H₂O`.
  2. **Complete the sentences** with a word or number, e.g. "Bases turn phenolphthalein ____" or "A solution with pH = 3 is ____".
  3. **Name ↔ formula**, e.g. sulfur trioxide → ____, and Fe(OH)₃ → ____.
  4. **A short calculation** in steps, e.g. 6.5 g Zn + HCl: n(Zn) = ____ mol; n(H₂) = ____ mol; V(H₂) at 25 °C, 1 bar = ____ L.
- **Checking blanks:** the app's own checkers are reused:
  - Formulas use §B3.1, with the same warnings.
  - Names use §B3.2: lenient on spelling and accents, never on chemistry.
  - Numbers accept a comma or a point as the decimal mark and allow ±1% for rounding.
  - Word answers accept listed synonyms: "đỏ" and "màu đỏ" are both right.
- **A new test each time:** questions are drawn from templates over the game's data and from a short hand-written bank (`data/exam8.json`) for facts the data can't make: uses, safety, pH in the body, fertilisers. Each question carries its book and page. A test never asks the same thing twice.

## P4. Taking the test
- Started from the Play menu as **"Đề kiểm tra"** (Mock test), "KHTN 8 – Cuối học kì I".
- **45 minutes**, with a visible countdown. When time runs out the test is submitted as it stands. There's an untimed option, as in Part L.
- Questions are on one scrolling page, grouped by part. Answers can be changed until the test is submitted.
- **Nothing is marked before submitting:** no right/wrong, no hints, no power-ups. This is a test, not a game round.
- An unanswered question shows a warning when submitting ("3 questions are unanswered"), but can still be submitted.

## P5. After submitting
- **Mark out of 10**, rounded to 0.25 as on Vietnamese tests, plus marks for each part and each lesson. Weak lessons are named: "Ôn lại Bài 10 Oxide".
- Every question shows the player's answer, the right one, and the explanation. Compounds are broken into highlighted ions (Na⁺ sodium, Cl⁻ chloride), with "📖 KHTN 8, tr. 46".
- Buttons: "Làm đề mới" (new test) and "Xem lại" (review).
- The best mark and the last five marks are saved, like other progress.

## P6. Acceptance examples (planned tests)
- A generated test has 16 MC questions and 12 blanks, totalling 10 marks, with at least 70% of the marks from Bài 8–10.
- Every MC question has exactly one correct option and four different options.
- `fe2o3` in a formula blank counts as correct with the capitalisation warning. `FeO` for Fe₂O₃ is wrong.
- `2,48` and `2.48` are both right for 2.479 (within 1%). `24,79` for 2.479 is wrong.
- Every question has a book page from KHTN 8, and every page exists in the book.
- Same seed, same test.

## P7. Decisions (all defaults accepted)
1. **Lessons:** chemistry Bài 2–12. Physics (Chương III, IV) and biology are left out.
2. **Marks split:** 4 marks multiple choice + 6 marks fill-in.
3. **Time:** 45 minutes, or untimed when the timer is off.
4. **Fill-in style:** typed answers.
5. **Language:** follows the app's language (Vietnamese or English).
6. **Print or PDF:** not now.

## P8. Built
- Questions are made by `js/core/exam/grade8.js` from the game's substances and reactions, plus the hand-written bank `data/exam8.json`. The two take turns, and an idea (for example pH) is asked only once per test.
- A lesson counts as weak only when it is worth at least 0,5 marks and under half of it was got.
- P₂O₅ is left out of the fill-in equations: its phosphates go beyond the book's examples.
- Marks are saved as `k8-hk1` (best and the last 5).

## P9. Upgrade: fewer repeats, harder last question
Asked for after 4 replays showed many repeats. Measured before: by the 5th test, 51% of the multiple-choice questions were exact repeats and 78% were a kind already seen.

- **More questions:** 115 hand-written multiple-choice questions (was 36), 34 sentences (was 16), and about 45 more generated kinds: lists ("Dãy nào gồm toàn acid?"), counting, name → formula, choosing an equation, litmus, comparing pH, masses, moles, solubility, yield and more. Bài 6 now has multiple-choice questions too.
- **Memory:** the question keys of the last 8 tests are saved when a test starts, even if it is left early. A new test takes the questions not seen for longest. A generated kind may return after two tests with new content.
- **Last question:** the test no longer shows the equation. Part a) is to write and balance it (0,5): substances in any order, any arrow; right formulas but not balanced gets 0,25. Parts b) and c) are the moles of the given substance and the final amount. The products are never named by formula, so the equation isn't given away.
- **10 kinds of problem:** metal + acid (gas, salt, or backwards from the gas), neutralising a solution, insoluble base + acid, oxide + acid, CO₂/SO₂ + limewater, burning in oxygen (gas used, oxide made), carbonate + acid.
- Reactions of concentrated acids never appear.

**Acceptance:** over five tests in a row no multiple-choice question comes back and under 15% repeat a kind; `2HCl+Mg->H2+MgCl2` is right; `Mg + HCl → MgCl2 + H2` gets half marks; `2Mg + 4HCl → 2MgCl2 + 2H2` is right with a note.

# Part C — Later ideas

- **Identify mode:** specced in Part H.
- **Sound:** specced in Part I.
- **Metal + acid and displacement:** specced in Part J.
- **Anions (acid radicals, OH⁻, O²⁻):** specced in Part K.
- **Untimed play:** specced in Part L.
- **Chain Reactions mode:** specced in Part M.
- **Mole calculations:** specced in Part N.
- **Learn (table, lab, solubility chart):** specced in Part O.
- **Mock test (Grade 8, semester I):** built, see Part P.
- Mixed mode (Locate + Compounds), ionic equations, electron configurations, leaderboards.
