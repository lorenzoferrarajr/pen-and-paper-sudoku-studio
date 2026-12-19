# Sudoku Generator Notes

This repository is intentionally simple and release-friendly.

## Project Structure

- `index.html`: markup.
- `style.css`: styles. Keep it visually in line with pen-and-paper maze studio.
- `sudoku.js`: generation, uniqueness checking, and human-style grading. No DOM access.
- `script.js`: page-size-aware layout, canvas rendering, PNG export, print.

## Development Guidelines

- Keep the web app static so it can be deployed directly to GitHub Pages.
- Prefer plain HTML, CSS, and JavaScript unless there is a strong reason to add tooling.
- Preserve deterministic generation when a seed is provided.
- Every generated puzzle must have exactly one solution.
- Difficulty must reflect the techniques required to solve, not only the clue count.
- Keep print output clean and usable on standard paper sizes.

## Release Expectations

- No build step should be required for the browser app.
- When `style.css`, `sudoku.js`, or `script.js` change, bump the `?v=` number on their links in `index.html` so browsers fetch the new files instead of cached copies.
- Public documentation should avoid local machine paths, private tooling references, and internal workflow notes.
