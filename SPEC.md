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

Colors must stay readable in both light and dark themes, and correct/wrong states must also be shown by an icon (✓/✗) and border, not by color alone.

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

## 12. Out of scope for v1

Everything in Part B, Mixed mode, accounts, online leaderboards, speed bonuses, sound, full mobile layout, the Vietnamese translation itself (structure only, §10).

---

# Part B — Planned for later versions

Kept here so v1 is built with these in mind. Details will be confirmed before each version.

## B1. Identify mode — "What is this element?"
- One cell is highlighted on the blank table; the player types the **symbol or the name**.
- **Symbol:** a case-only difference (`NE` for Ne) is correct with a gentle warning that capital letters matter.
- **Name:** case-insensitive. British and American / IUPAC spellings are accepted: `aluminium`/`aluminum`, `sulphur`/`sulfur`, `caesium`/`cesium`.
- Vietnamese: both IUPAC names and traditional names are accepted (Natri/Sodium, Kali/Potassium, Sắt/Iron); typing without diacritics (`sat`) is accepted with a gentle warning.

## B2. Formulas mode — "Potassium + chlorine → ?"
| Template | Example prompt | Answer |
|---|---|---|
| Ionic compound from two ions | "Write the formula of the compound formed by potassium and chlorine." | `KCl` |
| Oxide of an element | "What is the formula of sodium oxide?" | `Na2O` |
| Named compound → formula | "Write the formula of calcium hydroxide." | `Ca(OH)2` |

**Ion pools:**
| Level | Cations | Anions |
|---|---|---|
| Easy | Li⁺, Na⁺, K⁺, Mg²⁺, Ca²⁺, Al³⁺ | F⁻, Cl⁻, O²⁻, S²⁻, N³⁻ |
| Medium | + Ba²⁺, Ag⁺, Zn²⁺, Cu⁺/Cu²⁺, Fe²⁺/Fe³⁺, Pb²⁺, Sn²⁺/Sn⁴⁺, Mn²⁺, Cr³⁺, Hg²⁺, Ni²⁺, NH₄⁺ | + Br⁻, I⁻, OH⁻, NO₃⁻, SO₄²⁻, CO₃²⁻ |
| Hard / Impossible | + Ti⁴⁺, Co²⁺, Cr²⁺ | + PO₄³⁻, HCO₃⁻, HSO₄⁻, SO₃²⁻, NO₂⁻, MnO₄⁻, CrO₄²⁻, Cr₂O₇²⁻ |

Metals with more than one possible charge are always named with a Roman numeral ("iron(III) oxide").

**Generator:** for cation `+a` and anion `−b`, `L = lcm(a, b)`; counts are `L/a` and `L/b`; cation first; count 1 omitted; polyatomic ions with a count > 1 are bracketed (`Ca(OH)2`, `(NH4)2SO4`), with a count of 1 they are not (`NaOH`).

**Checker:** compares a parsed structure, not strings.
- Whitespace ignored; Unicode subscripts accepted (`Na₂O`).
- Case-only difference → correct with warning ("Co is cobalt, CO is carbon monoxide").
- Reversed order (`ClK`) → wrong, hint "write the cation first".
- Missing brackets (`CaO2H2`) → wrong, hint "use brackets around polyatomic ions"; extra brackets around a single ion (`Na(OH)`) accepted.

**Explanation:** "**Al₂O₃** — Al is +3, O is −2. LCM is 6 → 2 Al (+6) and 3 O (−6)."

**Reference answers (future tests):** KCl, Na2O, MgO, Al2O3, CaCl2, AlCl3, Mg3N2, Li2S, BaF2, Fe2O3, FeCl2, CuO, AgCl, Ca(OH)2, Na2SO4, Al2(SO4)3, NH4Cl, (NH4)2SO4, Mg3(PO4)2, Ca(NO3)2, SnO2, Cr2O3, K2Cr2O7.

## B3. Other ideas
Mixed mode, naming compounds from formulas, balancing equations, electron configurations, sound, leaderboards.
