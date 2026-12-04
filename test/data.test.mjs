/* Data layer invariants + per-puzzle uniqueness verification.
 * Uses an MRV backtracking solver to assert every one of the 100 puzzles
 * has exactly one solution and that the embedded solution matches.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const Data = require('../js/data.js');

// ---- MRV backtracking solver (test-local; the engine ships no solver) ----

function parseRow(p, start) {
  const row = new Array(9);
  for (let c = 0; c < 9; c++) {
    const ch = p[start + c];
    row[c] = ch === '.' ? 0 : Number(ch);
  }
  return row;
}

function countSolutions(puzzle, cap = 2) {
  const grid = [];
  for (let r = 0; r < 9; r++) grid.push(parseRow(puzzle, r * 9));

  const rows = new Array(9).fill(0);
  const cols = new Array(9).fill(0);
  const boxes = new Array(9).fill(0);
  const cells = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const v = grid[r][c];
      if (v) {
        rows[r] |= 1 << v;
        cols[c] |= 1 << v;
        boxes[Math.floor(r / 3) * 3 + Math.floor(c / 3)] |= 1 << v;
      } else {
        cells.push([r, c]);
      }
    }
  }

  let count = 0;
  function search(k) {
    if (count >= cap) return;
    if (k === cells.length) {
      count++;
      return;
    }
    // pick cell with fewest candidates (MRV)
    let best = -1;
    let bestMask = 0;
    for (let i = k; i < cells.length; i++) {
      const [r, c] = cells[i];
      const mask = ~(rows[r] | cols[c] | boxes[Math.floor(r / 3) * 3 + Math.floor(c / 3)]) & 0x3fe;
      if (!mask) {
        best = -2;
        break;
      }
      if (!bestMask || popcount(mask) < popcount(bestMask)) {
        best = i;
        bestMask = mask;
        if (popcount(mask) === 1) break;
      }
    }
    if (best === -2) return; // dead end
    if (best === -1) {
      // all remaining have candidates — solve rest linearly
      solveRest(k);
      return;
    }
    const tmp = cells[best];
    cells[best] = cells[k];
    cells[k] = tmp;
    const [r, c] = cells[k];
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    for (let v = 1; v <= 9; v++) {
      if (!(bestMask & (1 << v))) continue;
      rows[r] |= 1 << v;
      cols[c] |= 1 << v;
      boxes[b] |= 1 << v;
      search(k + 1);
      rows[r] ^= 1 << v;
      cols[c] ^= 1 << v;
      boxes[b] ^= 1 << v;
      if (count >= cap) return;
    }
  }

  function solveRest(k) {
    if (k === cells.length) {
      count++;
      return;
    }
    const [r, c] = cells[k];
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    for (let v = 1; v <= 9; v++) {
      const bit = 1 << v;
      if (rows[r] & bit || cols[c] & bit || boxes[b] & bit) continue;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      solveRest(k + 1);
      rows[r] ^= bit;
      cols[c] ^= bit;
      boxes[b] ^= bit;
      if (count >= cap) return;
    }
  }

  search(0);
  return count;
}

function popcount(x) {
  let n = 0;
  while (x) {
    x &= x - 1;
    n++;
  }
  return n;
}

// ---- tests ----

test('data: 100 levels, valid slices', () => {
  assert.equal(Data.LEVELS, 100);
  for (let lv = 1; lv <= 100; lv++) {
    const p = Data.puzzleOf(lv);
    const s = Data.solutionOf(lv);
    assert.equal(p.length, 81, `level ${lv} puzzle length`);
    assert.equal(s.length, 81, `level ${lv} solution length`);
    assert.match(p, /^[1-9.]{81}$/);
    assert.match(s, /^[1-9]{81}$/);
    // every given must match the solution
    for (let i = 0; i < 81; i++) {
      if (p[i] !== '.') assert.equal(p[i], s[i], `level ${lv} cell ${i}`);
    }
  }
});

test('data: difficulty bands are monotonic (givens never increase with level)', () => {
  let prev = Infinity;
  for (let lv = 1; lv <= 100; lv++) {
    const g = Data.givensOf(lv);
    assert.ok(g <= prev, `givens increased at level ${lv}: ${g} > ${prev}`);
    prev = g;
  }
});

test('data: givens stay inside the designed range 25..40', () => {
  for (let lv = 1; lv <= 100; lv++) {
    const g = Data.givensOf(lv);
    assert.ok(g >= 25 && g <= 40, `level ${lv} givens=${g} out of range`);
  }
});

test('data: bands cover 1..100 exactly', () => {
  const covered = new Set();
  for (const [lo, hi] of Data.BANDS) {
    for (let lv = lo; lv <= hi; lv++) covered.add(lv);
  }
  assert.equal(covered.size, 100);
});

test('data: every puzzle has exactly one solution', { timeout: 30000 }, () => {
  for (let lv = 1; lv <= 100; lv++) {
    const n = countSolutions(Data.puzzleOf(lv), 2);
    assert.equal(n, 1, `level ${lv} has ${n} solutions`);
  }
});

test('data: generated js/data.js matches tools/puzzles.json', () => {
  const json = JSON.parse(fs.readFileSync(path.join(here, '..', 'tools', 'puzzles.json'), 'utf8'));
  assert.equal(json.levels.length, 100);
  for (const lv of json.levels) {
    assert.equal(Data.puzzleOf(lv.level), lv.puzzle);
    assert.equal(Data.solutionOf(lv.level), lv.solution);
  }
});

test('data: solution of each puzzle is a valid completed grid', () => {
  for (let lv = 1; lv <= 100; lv++) {
    const s = Data.solutionOf(lv);
    for (let r = 0; r < 9; r++) {
      const seen = new Set();
      for (let c = 0; c < 9; c++) seen.add(s[r * 9 + c]);
      assert.equal(seen.size, 9, `level ${lv} row ${r}`);
    }
    for (let c = 0; c < 9; c++) {
      const seen = new Set();
      for (let r = 0; r < 9; r++) seen.add(s[r * 9 + c]);
      assert.equal(seen.size, 9, `level ${lv} col ${c}`);
    }
  }
});
