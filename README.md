# Sudoku Generator

A self-contained static app that generates pen-and-paper style sudoku puzzles
and renders them as printable PNG images.

**Live app:** https://lorenzoferrarajr.github.io/pen-and-paper-sudoku-studio/

## Features

- Every puzzle has exactly one solution
- Clues are placed with rotational symmetry, like classic printed puzzles
- Difficulty is graded by a human-style solver, not just by clue count
- Page mode for A5, A4, or Letter, with grids sized to fill the printable area
- 1, 2, 4, or 6 puzzles per page, on portrait or landscape pages
- Optional seed for reproducible puzzles; the URL keeps your settings
- Show the solution, download the result as PNG, or print directly from the browser
- Plain HTML, CSS, and JavaScript, ready for GitHub Pages

## Run locally

Open `index.html` directly in a browser, or serve it with any static host:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## GitHub Pages

Push the repo to GitHub and enable Pages with GitHub Actions as the source. The
included workflow publishes the site. No build step is required.

## Usage

Open the page, pick a paper size, difficulty, and number of puzzles, then:

- select `Generate sudoku` to create new puzzles
- select `Show solution` to fill in the answers in red
- select `Download PNG` to save a bitmap copy (with or without the solution)
- select `Print puzzle` to print directly from the browser

## Difficulty

Each puzzle is checked by a solver that only uses techniques a person would use
with pen and paper:

- `Very Easy`: about 44–45 clues. Every step is a cell with only one possible digit (naked singles), with plenty of givens to start from.
- `Easy`: about 36 clues. Can be solved by finding cells with only one possible digit (naked singles).
- `Medium`: about 28–30 clues. Requires scanning a row, column, or box for the one place a digit fits (hidden singles).
- `Hard`: about 25–28 clues. Cannot be solved with singles alone. Requires pencil-mark techniques such as pointing pairs, naked or hidden pairs, naked triples, or X-wing, but never guessing.

When a seed is provided, the same seed, difficulty, and page settings always produce the same puzzles.

## Files

- `index.html`: page markup
- `style.css`: styles
- `sudoku.js`: puzzle generator and solver (no DOM, also runs in Node)
- `script.js`: page layout, canvas rendering, export, and print
