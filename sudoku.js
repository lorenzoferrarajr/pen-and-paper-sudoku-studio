/*
 * Sudoku generation core. No DOM access, so it runs in the browser and in Node.
 *
 * - Deterministic: the same seed always yields the same puzzles.
 * - Every puzzle has exactly one solution.
 * - Clues are removed in rotationally symmetric pairs, like classic printed puzzles.
 * - Difficulty is graded by a human-style solver, not just by clue count.
 */
(function (root) {
  "use strict";

  const DIGITS = 9;
  const SIZE = 81;
  const ALL = 0x1ff;

  const rowOf = (i) => Math.floor(i / 9);
  const colOf = (i) => i % 9;
  const boxOf = (i) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

  // 27 units: 9 rows, 9 columns, 9 boxes.
  const units = [];
  for (let r = 0; r < 9; r += 1) units.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
  for (let c = 0; c < 9; c += 1) units.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
  for (let b = 0; b < 9; b += 1) {
    const r0 = Math.floor(b / 3) * 3;
    const c0 = (b % 3) * 3;
    const cells = [];
    for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) cells.push((r0 + r) * 9 + c0 + c);
    units.push(cells);
  }

  const peers = Array.from({ length: SIZE }, (_, i) => {
    const set = new Set();
    for (let j = 0; j < SIZE; j += 1) {
      if (j !== i && (rowOf(j) === rowOf(i) || colOf(j) === colOf(i) || boxOf(j) === boxOf(i))) set.add(j);
    }
    return [...set];
  });

  const bit = (d) => 1 << (d - 1);
  const popcount = (m) => {
    let n = 0;
    while (m) { m &= m - 1; n += 1; }
    return n;
  };
  const lowestDigit = (m) => 31 - Math.clz32(m & -m) + 1;
  const digitsOf = (m) => {
    const out = [];
    for (let d = 1; d <= DIGITS; d += 1) if (m & bit(d)) out.push(d);
    return out;
  };

  // --- Seeded randomness -------------------------------------------------

  function hashSeed(seed) {
    let hash = 2166136261;
    const text = String(seed);
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function createRandom(seed) {
    let state = hashSeed(seed);
    return () => {
      state += 0x6d2b79f5;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, random) {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // --- Brute force: fill and count -------------------------------------------

  function candidatesAt(grid, i) {
    let used = 0;
    for (const p of peers[i]) if (grid[p]) used |= bit(grid[p]);
    return ALL & ~used;
  }

  function fillGrid(random) {
    const grid = new Array(SIZE).fill(0);
    const order = Array.from({ length: DIGITS }, (_, k) => k + 1);

    function step(i) {
      if (i === SIZE) return true;
      const options = shuffle(digitsOf(candidatesAt(grid, i)), random);
      for (const d of options) {
        grid[i] = d;
        if (step(i + 1)) return true;
      }
      grid[i] = 0;
      return false;
    }

    shuffle(order, random);
    step(0);
    return grid;
  }

  // Counts solutions, stopping once limit is reached.
  function countSolutions(input, limit = 2) {
    const grid = input.slice();
    let count = 0;

    function search() {
      let best = -1;
      let bestMask = 0;
      let bestCount = 10;
      for (let i = 0; i < SIZE; i += 1) {
        if (grid[i]) continue;
        const mask = candidatesAt(grid, i);
        const n = popcount(mask);
        if (n === 0) return;
        if (n < bestCount) {
          best = i; bestMask = mask; bestCount = n;
          if (n === 1) break;
        }
      }
      if (best === -1) { count += 1; return; }
      let mask = bestMask;
      while (mask) {
        const d = lowestDigit(mask);
        mask &= mask - 1;
        grid[best] = d;
        search();
        if (count >= limit) break;
      }
      grid[best] = 0;
    }

    search();
    return count;
  }

  // --- Human-style solver -------------------------------------------------
  // Tier 0: naked singles only.
  // Tier 1: + hidden singles.
  // Tier 2: + locked candidates, naked/hidden pairs, naked triples, X-wing.

  function logicSolve(input, tier) {
    const grid = input.slice();
    const cand = new Array(SIZE).fill(ALL);
    const usage = {
      nakedSingle: 0, hiddenSingle: 0, lockedCandidates: 0,
      nakedPair: 0, hiddenPair: 0, nakedTriple: 0, xWing: 0,
    };

    function place(i, d) {
      grid[i] = d;
      cand[i] = 0;
      for (const p of peers[i]) cand[p] &= ~bit(d);
    }

    for (let i = 0; i < SIZE; i += 1) {
      if (grid[i]) { const d = grid[i]; grid[i] = 0; place(i, d); }
    }

    function eliminate(cells, mask) {
      let changed = false;
      for (const c of cells) {
        if (!grid[c] && (cand[c] & mask)) { cand[c] &= ~mask; changed = true; }
      }
      return changed;
    }

    function nakedSingle() {
      for (let i = 0; i < SIZE; i += 1) {
        if (!grid[i] && popcount(cand[i]) === 1) { place(i, lowestDigit(cand[i])); return true; }
      }
      return false;
    }

    function hiddenSingle() {
      for (const unit of units) {
        for (let d = 1; d <= DIGITS; d += 1) {
          let spot = -1;
          let n = 0;
          for (const c of unit) {
            if (!grid[c] && (cand[c] & bit(d))) { spot = c; n += 1; }
          }
          if (n === 1) { place(spot, d); return true; }
        }
      }
      return false;
    }

    function lockedCandidates() {
      for (let u = 0; u < 27; u += 1) {
        const unit = units[u];
        for (let d = 1; d <= DIGITS; d += 1) {
          const spots = unit.filter((c) => !grid[c] && (cand[c] & bit(d)));
          if (spots.length < 2) continue;
          if (u >= 18) {
            // Pointing: box candidates confined to one row or column.
            if (spots.every((c) => rowOf(c) === rowOf(spots[0]))) {
              const others = units[rowOf(spots[0])].filter((c) => !unit.includes(c));
              if (eliminate(others, bit(d))) return true;
            }
            if (spots.every((c) => colOf(c) === colOf(spots[0]))) {
              const others = units[9 + colOf(spots[0])].filter((c) => !unit.includes(c));
              if (eliminate(others, bit(d))) return true;
            }
          } else if (spots.every((c) => boxOf(c) === boxOf(spots[0]))) {
            // Claiming: line candidates confined to one box.
            const others = units[18 + boxOf(spots[0])].filter((c) => !unit.includes(c));
            if (eliminate(others, bit(d))) return true;
          }
        }
      }
      return false;
    }

    function nakedSubset(size) {
      for (const unit of units) {
        const open = unit.filter((c) => !grid[c] && popcount(cand[c]) <= size);
        const combos = size === 2 ? pairs(open) : triples(open);
        for (const combo of combos) {
          let mask = 0;
          for (const c of combo) mask |= cand[c];
          if (popcount(mask) !== size) continue;
          const others = unit.filter((c) => !combo.includes(c));
          if (eliminate(others, mask)) return true;
        }
      }
      return false;
    }

    function hiddenPair() {
      for (const unit of units) {
        const where = [];
        for (let d = 1; d <= DIGITS; d += 1) {
          where[d] = unit.filter((c) => !grid[c] && (cand[c] & bit(d)));
        }
        for (let a = 1; a <= DIGITS; a += 1) {
          if (where[a].length !== 2) continue;
          for (let b = a + 1; b <= DIGITS; b += 1) {
            if (where[b].length !== 2) continue;
            if (where[a][0] !== where[b][0] || where[a][1] !== where[b][1]) continue;
            const keep = bit(a) | bit(b);
            let changed = false;
            for (const c of where[a]) {
              if (cand[c] & ~keep) { cand[c] &= keep; changed = true; }
            }
            if (changed) return true;
          }
        }
      }
      return false;
    }

    function xWing() {
      for (const byRow of [true, false]) {
        for (let d = 1; d <= DIGITS; d += 1) {
          const lines = [];
          for (let l = 0; l < 9; l += 1) {
            const unit = units[byRow ? l : 9 + l];
            const spots = unit.filter((c) => !grid[c] && (cand[c] & bit(d)));
            if (spots.length === 2) {
              lines.push({ l, cross: spots.map((c) => (byRow ? colOf(c) : rowOf(c))) });
            }
          }
          for (let a = 0; a < lines.length; a += 1) {
            for (let b = a + 1; b < lines.length; b += 1) {
              const A = lines[a];
              const B = lines[b];
              if (A.cross[0] !== B.cross[0] || A.cross[1] !== B.cross[1]) continue;
              let changed = false;
              for (const x of A.cross) {
                const crossUnit = units[byRow ? 9 + x : x];
                const others = crossUnit.filter((c) => {
                  const line = byRow ? rowOf(c) : colOf(c);
                  return line !== A.l && line !== B.l;
                });
                if (eliminate(others, bit(d))) changed = true;
              }
              if (changed) return true;
            }
          }
        }
      }
      return false;
    }

    const techniques = [["nakedSingle", nakedSingle]];
    if (tier >= 1) techniques.push(["hiddenSingle", hiddenSingle]);
    if (tier >= 2) {
      techniques.push(
        ["lockedCandidates", lockedCandidates],
        ["nakedPair", () => nakedSubset(2)],
        ["hiddenPair", hiddenPair],
        ["nakedTriple", () => nakedSubset(3)],
        ["xWing", xWing],
      );
    }

    let progress = true;
    while (progress) {
      progress = false;
      for (const [name, technique] of techniques) {
        if (technique()) { usage[name] += 1; progress = true; break; }
      }
    }

    const solved = grid.every(Boolean);
    return { solved, grid, usage };
  }

  function pairs(list) {
    const out = [];
    for (let a = 0; a < list.length; a += 1)
      for (let b = a + 1; b < list.length; b += 1) out.push([list[a], list[b]]);
    return out;
  }

  function triples(list) {
    const out = [];
    for (let a = 0; a < list.length; a += 1)
      for (let b = a + 1; b < list.length; b += 1)
        for (let c = b + 1; c < list.length; c += 1) out.push([list[a], list[b], list[c]]);
    return out;
  }

  // --- Difficulty profiles -------------------------------------------------

  const difficultyProfiles = {
    veryEasy: {
      label: "Very Easy",
      techniques: "Naked singles",
      solverTier: 0,
      minClues: 44,
      targetClues: 45,
      attempts: 4,
      // Carved with naked singles only, so every step is a cell with one possible digit.
      qualifies: (p) => p.nakedOnly,
      score: (p) => -Math.abs(p.clues - 45),
    },
    easy: {
      label: "Easy",
      techniques: "Singles",
      solverTier: 1,
      minClues: 36,
      targetClues: 38,
      attempts: 4,
      // Prefer puzzles that fall to naked singles alone, the most visible move.
      qualifies: () => true,
      score: (p) => -Math.abs(p.clues - 38) + (p.nakedOnly ? 6 : 0),
    },
    medium: {
      label: "Medium",
      techniques: "Hidden singles",
      solverTier: 1,
      minClues: 27,
      targetClues: 30,
      attempts: 10,
      // Must need scanning for hidden singles, not just naked singles.
      qualifies: (p) => !p.nakedOnly,
      score: (p) => -Math.abs(p.clues - 30) + p.usage.hiddenSingle * 0.1,
    },
    hard: {
      label: "Hard",
      techniques: "Pairs, pointing, X-wing",
      solverTier: 2,
      minClues: 22,
      targetClues: 25,
      attempts: 60,
      // Must be impossible with singles alone, yet solvable without guessing.
      qualifies: (p) => !p.singlesOnly,
      score: (p) => -p.clues * 1.5 + advancedCount(p.usage) * 2,
      enough: 4,
    },
  };

  function advancedCount(usage) {
    return usage.lockedCandidates + usage.nakedPair + usage.hiddenPair + usage.nakedTriple * 2 + usage.xWing * 3;
  }

  function carvePuzzle(solution, random, profile) {
    const puzzle = solution.slice();
    let clues = SIZE;
    const order = shuffle(Array.from({ length: 41 }, (_, i) => i), random);

    for (const i of order) {
      const mirror = SIZE - 1 - i;
      const removed = i === mirror ? 1 : 2;
      if (clues - removed < profile.minClues) continue;
      const keepA = puzzle[i];
      const keepB = puzzle[mirror];
      puzzle[i] = 0;
      puzzle[mirror] = 0;
      if (countSolutions(puzzle, 2) === 1 && logicSolve(puzzle, profile.solverTier).solved) {
        clues -= removed;
      } else {
        puzzle[i] = keepA;
        puzzle[mirror] = keepB;
      }
    }

    const graded = logicSolve(puzzle, profile.solverTier);
    return {
      puzzle,
      solution,
      clues,
      usage: graded.usage,
      nakedOnly: logicSolve(puzzle, 0).solved,
      singlesOnly: logicSolve(puzzle, 1).solved,
    };
  }

  function generatePuzzle(seed, difficulty) {
    const profile = difficultyProfiles[difficulty] || difficultyProfiles.medium;
    const random = createRandom(seed + "::" + difficulty);
    let best = null;
    let fallback = null;
    let qualifying = 0;

    for (let attempt = 0; attempt < profile.attempts; attempt += 1) {
      const candidate = carvePuzzle(fillGrid(random), random, profile);
      candidate.score = profile.score(candidate);
      if (!fallback || candidate.score > fallback.score) fallback = candidate;
      if (!profile.qualifies(candidate)) continue;
      qualifying += 1;
      if (!best || candidate.score > best.score) best = candidate;
      if (profile.enough && qualifying >= profile.enough) break;
    }

    const chosen = best || fallback;
    return {
      puzzle: chosen.puzzle,
      solution: chosen.solution,
      clues: chosen.clues,
      difficulty,
      usage: chosen.usage,
    };
  }

  const api = {
    difficultyProfiles,
    createRandom,
    hashSeed,
    fillGrid,
    countSolutions,
    logicSolve,
    generatePuzzle,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Sudoku = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
