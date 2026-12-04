#!/usr/bin/env python3
"""Generate 100 uniquely-solvable Sudoku puzzles with ramped difficulty.

Deterministic: same output every run (seed = sha256 of level number).
Removal is 180°-rotationally symmetric so puzzles look hand-made.

Difficulty is defined by the number of givens (casual-standard metric):

    levels 1-6     40 givens   very easy
    levels 7-14    38
    levels 15-24   36
    levels 25-34   34
    levels 35-46   32
    levels 47-58   30
    levels 59-70   28
    levels 71-82   27
    levels 83-92   26
    levels 93-100  25          expert

Every puzzle is verified to have EXACTLY ONE solution at generation time.

Output: tools/puzzles.json  →  embedded into js/data.js by hand (see
docs/ARCHITECTURE.md "重新生成关卡").  Pure stdlib, run with any python3.

Usage:
    python3 tools/gen_puzzles.py            # writes tools/puzzles.json
    python3 tools/gen_puzzles.py --check    # verify existing file, no rewrite
"""

import argparse
import hashlib
import json
import random
import time
from pathlib import Path

LEVELS = 100
BANDS = [
    (1, 6, 40), (7, 14, 38), (15, 24, 36), (25, 34, 34), (35, 46, 32),
    (47, 58, 30), (59, 70, 28), (71, 82, 27), (83, 92, 26), (93, 100, 25),
]
ALL = frozenset(range(1, 10))


def givens_for(level):
    for lo, hi, g in BANDS:
        if lo <= level <= hi:
            return g
    raise ValueError(level)


def full_grid(rng):
    """Randomized backtracking: a complete valid solution grid."""
    grid = [[0] * 9 for _ in range(9)]
    rmask = [0] * 9
    cmask = [0] * 9
    bmask = [0] * 9
    cells = [(r, c) for r in range(9) for c in range(9)]

    def place(i):
        if i == 81:
            return True
        r, c = cells[i]
        b = (r // 3) * 3 + c // 3
        used = rmask[r] | cmask[c] | bmask[b]
        cands = [d for d in range(1, 10) if not (used >> d) & 1]
        rng.shuffle(cands)
        for d in cands:
            bit = 1 << d
            rmask[r] |= bit; cmask[c] |= bit; bmask[b] |= bit
            if place(i + 1):
                grid[r][c] = d
                return True
            rmask[r] ^= bit; cmask[c] ^= bit; bmask[b] ^= bit
            grid[r][c] = 0
        return False

    assert place(0)
    return grid


def count_solutions(puzzle, limit=2):
    """How many completions (up to limit) does a puzzle have?  MRV search."""
    rows = [0] * 9
    cols = [0] * 9
    boxes = [0] * 9
    for r in range(9):
        for c in range(9):
            d = puzzle[r][c]
            if d:
                bit = 1 << d
                if (rows[r] | cols[c] | boxes[(r // 3) * 3 + c // 3]) & bit:
                    return 0  # contradictory givens
                rows[r] |= bit; cols[c] |= bit; boxes[(r // 3) * 3 + c // 3] |= bit
    empties = [(r, c) for r in range(9) for c in range(9) if not puzzle[r][c]]

    def search(i):
        if i == len(empties):
            return 1
        # MRV: pick the empty cell with fewest candidates among the rest
        best_j, best_cands = i, None
        for j in range(i, len(empties)):
            r, c = empties[j]
            b = (r // 3) * 3 + c // 3
            cands = [d for d in range(1, 10)
                     if not ((rows[r] | cols[c] | boxes[b]) >> d) & 1]
            if not cands:
                return 0
            if best_cands is None or len(cands) < len(best_cands):
                best_j, best_cands = j, cands
                if len(cands) == 1:
                    break
        empties[i], empties[best_j] = empties[best_j], empties[i]
        r, c = empties[i]
        b = (r // 3) * 3 + c // 3
        total = 0
        for d in best_cands:
            bit = 1 << d
            rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit
            total += search(i + 1)
            rows[r] ^= bit; cols[c] ^= bit; boxes[b] ^= bit
            if total >= limit:
                return total
        empties[i], empties[best_j] = empties[best_j], empties[i]
        return total

    return search(0)


def carve(sol, rng, target):
    """Remove cells from a full grid down to `target` givens, keeping the
    solution unique. Symmetric pairs first, then single cells. Returns the
    puzzle grid (or the closest reachable above target)."""
    puzzle = [row[:] for row in sol]

    # 180°-symmetric pairs: (i, 80-i) for i < 40, plus the center cell alone.
    pairs = [(i, 80 - i) for i in range(40)] + [(40, 40)]
    rng.shuffle(pairs)

    def cells_count():
        return sum(1 for r in range(9) for c in range(9) if puzzle[r][c])

    for a, b in pairs:
        # Only remove a pair if it will not undershoot the target; the
        # single-cell pass below then lands exactly on the target.
        if cells_count() - (1 if b == a else 2) < target:
            break
        backup = (puzzle[a // 9][a % 9], puzzle[b // 9][b % 9])
        if not backup[0] or not backup[1]:
            continue  # already removed
        puzzle[a // 9][a % 9] = 0
        if b != a:
            puzzle[b // 9][b % 9] = 0
        if count_solutions(puzzle) > 1:
            puzzle[a // 9][a % 9] = backup[0]
            if b != a:
                puzzle[b // 9][b % 9] = backup[1]

    # Symmetric pass stalls when one half of a pair is locked; finish with a
    # single-cell pass so the top band still reaches its target givens.
    if cells_count() > target:
        singles = [r * 9 + c for r in range(9) for c in range(9) if puzzle[r][c]]
        rng.shuffle(singles)
        for cell in singles:
            if cells_count() <= target:
                break
            r, c = divmod(cell, 9)
            backup = puzzle[r][c]
            puzzle[r][c] = 0
            if count_solutions(puzzle) > 1:
                puzzle[r][c] = backup
    return puzzle, cells_count()


def make_puzzle(level, attempts=6):
    """Deterministically try up to `attempts` full grids; return the first
    that carves to the exact target givens, else the closest reached."""
    target = givens_for(level)
    best = None  # (got, puzzle_str, sol_str)
    for attempt in range(attempts):
        seed = hashlib.sha256(
            f"sudoku-100|level={level}|try={attempt}".encode()
        ).hexdigest()[:16]
        rng = random.Random(int(seed, 16))
        sol = full_grid(rng)
        puzzle, got = carve(sol, rng, target)
        assert count_solutions(puzzle) == 1, f"level {level} lost uniqueness"
        if got == target:
            return flat(puzzle), flat(sol), got
        if best is None or got < best[0]:
            best = (got, flat(puzzle), flat(sol))
    if best is None:  # attempts=0 — cannot happen with defaults
        raise RuntimeError("no attempts configured")
    if best[0] != target:
        print(f"  level {level}: target {target} givens, settled at {best[0]}")
    return best[1], best[2], best[0]


def flat(g):
    return "".join(str(d) if d else "." for row in g for d in row)


def embed_data_js(payload, path):
    """Render js/data.js embedding the same payload the game ships."""
    P = "".join(lv["puzzle"] for lv in payload["levels"])
    S = "".join(lv["solution"] for lv in payload["levels"])
    assert len(P) == LEVELS * 81 and len(S) == LEVELS * 81
    js = """/* Sudoku 100 — level data. GENERATED by tools/gen_puzzles.py; do not edit.
 * One 81-char string per level, concatenated: level N = slice (N-1)*81 .. N*81.
 * '.' = blank. Every puzzle is verified unique-solution (see the generator).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SUDOKU = root.SUDOKU || {}; root.SUDOKU.Data = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var PUZZLES = "%s";
  var SOLUTIONS = "%s";
  var LEVELS = %d;
  // Inclusive 1-based level ranges, hardest last.
  var BANDS = [[1, 6], [7, 14], [15, 24], [25, 34], [35, 46],
               [47, 58], [59, 70], [71, 82], [83, 92], [93, 100]];

  function puzzleOf(level) {
    var n = (Number(level) | 0) - 1;
    if (n < 0 || n >= LEVELS) throw new Error('level out of range: ' + level);
    return PUZZLES.slice(n * 81, n * 81 + 81);
  }
  function solutionOf(level) {
    var n = (Number(level) | 0) - 1;
    if (n < 0 || n >= LEVELS) throw new Error('level out of range: ' + level);
    return SOLUTIONS.slice(n * 81, n * 81 + 81);
  }
  function bandOf(level) {
    for (var b = 0; b < BANDS.length; b++) {
      if (level >= BANDS[b][0] && level <= BANDS[b][1]) return b;
    }
    return BANDS.length - 1;
  }
  function givensOf(level) {
    var p = puzzleOf(level);
    var n = 0;
    for (var i = 0; i < 81; i++) if (p.charAt(i) !== '.') n++;
    return n;
  }
  return {
    LEVELS: LEVELS,
    BANDS: BANDS,
    puzzleOf: puzzleOf,
    solutionOf: solutionOf,
    bandOf: bandOf,
    givensOf: givensOf,
  };
});
""" % (P, S, LEVELS)
    Path(path).write_text(js)
    print(f"wrote {path}")


def generate():
    levels = []
    t0 = time.time()
    for level in range(1, LEVELS + 1):
        puzzle, solution, got = make_puzzle(level)
        levels.append({
            "level": level,
            "givens": got,
            "puzzle": puzzle,
            "solution": solution,
        })
        print(f"[{level:3d}] givens={got:2d}  {time.time() - t0:5.1f}s elapsed")
    payload = {
        "count": LEVELS,
        "generatedBy": "tools/gen_puzzles.py",
        "algorithm": "seeded full grid + symmetric removal + uniqueness check",
        "levels": levels,
    }
    here = Path(__file__).resolve().parent
    out = here / "puzzles.json"
    out.write_text(json.dumps(payload, separators=(",", ":")) + "\n")
    print(f"wrote {out} ({out.stat().st_size} bytes)")
    embed_data_js(payload, here.parent / "js" / "data.js")


def verify_band_solution(g):
    for r in range(9):
        assert set(g[r]) == ALL, f"row {r} invalid"
    for c in range(9):
        assert {g[r][c] for r in range(9)} == ALL, f"col {c} invalid"
    for br in range(3):
        for bc in range(3):
            box = [g[br * 3 + i][bc * 3 + j] for i in range(3) for j in range(3)]
            assert set(box) == ALL, f"box {br},{bc} invalid"


def check(path):
    payload = json.loads(Path(path).read_text())
    assert payload["count"] == LEVELS
    t0 = time.time()
    for lv in payload["levels"]:
        puzzle = [[int(ch) if ch != "." else 0 for ch in lv["puzzle"][r * 9:(r + 1) * 9]]
                  for r in range(9)]
        sol = [[int(ch) for ch in lv["solution"][r * 9:(r + 1) * 9]]
               for r in range(9)]
        verify_band_solution(sol)
        for r in range(9):
            for c in range(9):
                assert puzzle[r][c] == 0 or puzzle[r][c] == sol[r][c], \
                    f"level {lv['level']}: given contradicts solution"
        n = count_solutions(puzzle)
        assert n == 1, f"level {lv['level']}: {n} solutions"
        assert lv["givens"] == sum(1 for row in puzzle for d in row if d), \
            f"level {lv['level']}: givens field mismatch"
    print(f"check OK: {LEVELS} puzzles, all unique-solution, "
          f"{time.time() - t0:.1f}s")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    if args.check:
        check(Path(__file__).resolve().parent / "puzzles.json")
    else:
        generate()
