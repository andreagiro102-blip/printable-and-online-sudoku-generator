<div align="center">

# Sudoku Press

**Nine by nine, solved on screen or paper.**  
A zero-dependency editorial Sudoku generator & interactive solver with verified unique solutions across four graded difficulties, plus an A4 Print Studio with compact answer keys.

[![Open Live App](https://img.shields.io/badge/PLAY_ONLINE_%26_PRINT_A4-Open_Live_App-c8603f?style=for-the-badge)](https://andreagiro102-blip.github.io/printable-and-online-sudoku-generator/)

### [**andreagiro102-blip.github.io/printable-and-online-sudoku-generator ↗**](https://andreagiro102-blip.github.io/printable-and-online-sudoku-generator/)

![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-2f4858?style=flat-square)
![MIT License](https://img.shields.io/badge/License-MIT-1d1b18?style=flat-square)

<br>

<a href="https://andreagiro102-blip.github.io/printable-and-online-sudoku-generator/">
  <img src="assets/play-online.png" alt="Sudoku Press interactive online solver with logical hint inspector and pencil notes" width="840">
</a>

</div>

---

## Highlights

| | |
|---|---|
| **Verified unique solutions** | Every puzzle is carved with a fast bitmask MRV backtracking solver that proves **strictly 1 solution** — never ambiguous, never unsolvable. |
| **Human-style difficulty grading** | Four tiers (**Easy**, **Medium**, **Hard**, **Expert**) calibrated by both clue count and required human deduction techniques (*Naked Singles*, *Hidden Singles*, *Locked Candidates*, *Naked/Hidden Pairs*, *Triples*, *X-Wing*, and *Advanced Chains*). |
| **Play online** | Tactile editorial grid with 3×3 pencil notes (auto-pruned across peers), full Undo/Redo history, live conflict check, Auto-Notes, pause veil, keyboard navigation, and a **Logical Inspector** that explains hints instead of blindly revealing cells. |
| **A4 Print Studio** | Compose custom printable A4 puzzle sheets (**1**, **2**, **4**, or **6 puzzles per page**), single difficulty or progressive **Mixed Pack (Easy → Expert)**, 1–4 pages, custom edition title, and an optional compact **Answer Key** page. |
| **Seeded & shareable** | Deterministic PRNG seeded by short codes (e.g. `#HARD-7K4M9P`), shareable via URL (`?d=hard&seed=7K4M9P`), plus a deterministic **Daily** puzzle seeded by date. |
| **Editorial aesthetic** | Warm paper `#fdfcfa`, deep charcoal ink `#1d1b18`, terracotta `#c8603f`, slate teal `#2f4858`, and self-hosted `Fraunces`, `Inter`, and `JetBrains Mono` fonts — inspired by [Claude Code Wrapped](https://github.com/andreagiro102-blip/claude-wrapped). |
| **Zero dependencies, 100% local** | Pure HTML, CSS, and ES Modules. No frameworks, no build step, no network calls, no telemetry. Local solving ledger persisted in `localStorage`. |

---

## Interface & Print Previews

### Interactive Solver & Local Solving Ledger

Play online with distinct typography for printed clues (*Fraunces* ink) vs. your entries (*Inter* slate teal), spatial 3×3 pencil marks, step-by-step logical hints, and a local session ledger tracking speed, streak, and clean-solve accuracy across every difficulty tier.

<details><summary><b>View full Play Online page with Solving Ledger</b></summary>
<br>
<img src="assets/play-full.png" alt="Sudoku Press full Play Online workspace and Solving Ledger" width="760">
</details>

### A4 Print Studio (1, 2, 4, or 6 Puzzles per Page)

Configure your layout, difficulty mix, page count, and edition title with a live WYSIWYG A4 preview. Click **Print / Save as PDF** (or `Ctrl+P` / `Cmd+P`) to export crisp, ink-friendly A4 pages with exact page breaks and zero UI chrome.

<img src="assets/print-studio.png" alt="Sudoku Press A4 Print Studio configurator and 4-up Mixed Pack preview" width="840">

### Compact A4 Answer Key

Enable **Include Answer Key page** to append neatly formatted mini-grids on the final A4 page, with original given clues subtly shaded for fast checking.

<img src="assets/print-answer-key.png" alt="Sudoku Press A4 Answer Key page with shaded given clues" width="840">

---

## Difficulty Tiers

| Tier | Typical Clues | Symmetry | Primary Deduction Techniques |
|---|---:|---|---|
| **I · Easy** | 38 – 43 | 180° rotational | Naked Singles, Hidden Singles |
| **II · Medium** | 32 – 36 | 180° rotational | Hidden Singles, Locked Candidates (Pointing / Claiming) |
| **III · Hard** | 27 – 31 | 180° rotational | Locked Candidates, Naked & Hidden Pairs, Triples, X-Wing |
| **IV · Expert** | 22 – 26 | Minimal sparse | Pairs, Triples, X-Wing, Advanced Elimination Chains |

---

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `↑` `↓` `←` `→` or `W` `A` `S` `D` | Move cell selection |
| `1` – `9` | Enter digit (or toggle pencil mark in Notes mode) |
| `Backspace` / `Delete` / `0` | Erase current cell |
| `N` | Toggle **Notes** (pencil marks) mode |
| `H` | Request a **Logical Hint** |
| `Z` / `Ctrl+Z` | Undo |
| `Y` / `Ctrl+Y` | Redo |
| `Space` | Pause / Resume clock |

---

## Use Online or Run Locally

**Use online directly in your browser (no install required):**  
**[https://andreagiro102-blip.github.io/printable-and-online-sudoku-generator/](https://andreagiro102-blip.github.io/printable-and-online-sudoku-generator/)**

To run locally, no build step or package installation is required — just serve the folder with any static HTTP server (needed for ES Modules):

```bash
git clone https://github.com/andreagiro102-blip/printable-and-online-sudoku-generator.git
cd printable-and-online-sudoku-generator

# Run with Node, Python, or any static server
npx serve .
# or: python3 -m http.server 4173
```

Open **`http://localhost:4173`** (or the port printed by `serve`).

### Run Unit Tests

The core Sudoku engine (`src/engine.js`) ships with zero-dependency unit tests using Node's built-in test runner (`node:test`) verifying uniqueness, deterministic seeding, monotonic difficulty calibration, conflict detection, and logical hint accuracy:

```bash
node --test tests/engine.test.js
```

---

## Project Structure

```text
printable-and-online-sudoku-generator/
├── index.html          # Semantic editorial shell (Play Online + Print Studio + A4 Print Root)
├── src/
│   ├── engine.js       # Deterministic PRNG, bitmask MRV solver, human logic grader & hint engine
│   ├── print.js        # A4 broadsheet layout builder (1/2/4/6-up) and Answer Key renderer
│   ├── app.js          # Interactive grid controller, undo/redo, keyboard shortcuts & local ledger
│   └── styles.css      # Editorial design tokens, responsive layout & @media print A4 pagination
├── tests/
│   └── engine.test.js  # Zero-dependency Node test suite for generator, solver, grader & hints
├── fonts/              # Self-hosted Fraunces, Inter & JetBrains Mono (SIL OFL 1.1)
└── assets/             # High-resolution screenshots for documentation
```

---

## License

MIT. See [`LICENSE`](LICENSE).  
Self-hosted fonts (`Fraunces`, `Inter`, `JetBrains Mono`) are licensed under the SIL Open Font License 1.1; see [`fonts/OFL.txt`](fonts/OFL.txt).
