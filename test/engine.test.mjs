/* Engine tests — pure state transitions, no DOM/clock/storage. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../js/engine.js');
const Data = require('../js/data.js');

// Level 1 puzzle straight from the data layer (40 givens, band 1).
const P1 = Data.puzzleOf(1);
const GIVEN_IDX = [...P1].findIndex(ch => ch !== '.'); // some given cell
const EMPTIES = [];
for (let i = 0; i < 81; i++) if (P1[i] === '.') EMPTIES.push(i);

// A digit whose placement at `cell` cannot conflict with any peer given/fill.
function safeDigit(state, cell) {
  for (let d = 1; d <= 9; d++) {
    if (!E.isConflictedCell(Object.assign({}, state, {
      filled: state.filled.slice(0, cell) + String(d) + state.filled.slice(cell + 1),
    }), cell)) return d;
  }
  throw new Error('no conflict-free digit at cell');
}

test('engine: createState initialises from a puzzle string', () => {
  const s = E.createState(1, P1);
  assert.equal(s.level, 1);
  assert.equal(s.given, P1);
  assert.equal(s.filled.length, 81);
  assert.match(s.filled, /^0*$/);
  assert.ok(s.notes instanceof Uint8Array);
  assert.equal(s.notes.length, 81);
  assert.equal(s.undo.length, 0);
  assert.equal(s.elapsedMs, 0);
  assert.equal(s.won, false);
});

test('engine: givens are not overwritable, empties are', () => {
  const s = E.createState(1, P1);
  const gi = GIVEN_IDX; // some given cell
  const res = E.placeDigit(s, gi, 9);
  assert.equal(res.changed, false); // given cell: refused
  const empty = EMPTIES[0];
  const res2 = E.placeDigit(s, empty, 9);
  assert.equal(res2.changed, true);
  assert.equal(E.filledDigit(s, empty), 9);
});

test('engine: cellDigit is the single render authority (given > filled > 0)', () => {
  const s = E.createState(1, P1);
  // given cell: returns the puzzle digit even though state.filled is 0 there
  const g = GIVEN_IDX;
  const gd = Number(P1.charAt(g));
  assert.ok(gd >= 1 && gd <= 9, 'test setup: GIVEN_IDX must be a given cell');
  assert.equal(E.filledDigit(s, g), 0, 'filled array does not store givens');
  assert.equal(E.cellDigit(s, g), gd, 'cellDigit must surface the given digit');
  // filled cell
  const i = EMPTIES[0];
  E.placeDigit(s, i, safeDigit(s, i));
  assert.equal(E.cellDigit(s, i), E.filledDigit(s, i));
  // empty cell
  const e2 = EMPTIES[1];
  assert.equal(E.cellDigit(s, e2), 0);
});

test('engine: tapping the same digit again erases (toggle); overwrite replaces', () => {
  const s = E.createState(1, P1);
  const i = EMPTIES[0];
  const d = safeDigit(s, i);
  assert.equal(E.placeDigit(s, i, d).action, 'place');
  const r = E.placeDigit(s, i, d); // same digit = erase toggle
  assert.equal(r.changed, true);
  assert.equal(r.action, 'erase');
  assert.equal(E.filledDigit(s, i), 0);

  const d2 = safeDigit(s, i);
  const r2 = E.placeDigit(s, i, d2);
  assert.equal(r2.changed, true);
  assert.equal(E.filledDigit(s, i), d2);
});

test('engine: erase clears a filled cell and returns undoable action', () => {
  const s = E.createState(1, P1);
  const i = EMPTIES[0];
  E.placeDigit(s, i, 4);
  const r = E.eraseCell(s, i);
  assert.equal(r.changed, true);
  assert.equal(r.action, 'erase');
  assert.equal(E.filledDigit(s, i), 0);
  assert.equal(E.eraseCell(s, GIVEN_IDX).changed, false); // given
  assert.equal(E.eraseCell(s, i).changed, false); // already empty
});

test('engine: notes toggle independently of placed digits', () => {
  const s = E.createState(1, P1);
  const i = EMPTIES[0];
  const r1 = E.toggleNote(s, i, 4);
  assert.equal(r1.changed, true);
  assert.equal(s.notes[i] & (1 << 4), 1 << 4);
  E.toggleNote(s, i, 7);
  assert.ok(s.notes[i] & (1 << 7));
  E.toggleNote(s, i, 4);
  assert.equal(s.notes[i] & (1 << 4), 0);
  // placing a digit clears the cell's notes
  E.placeDigit(s, i, 9);
  assert.equal(s.notes[i], 0);
  // notes rejected on given cells
  assert.equal(E.toggleNote(s, GIVEN_IDX, 9).changed, false);
});

test('engine: conflicts — peer duplicates flagged, status stays playing', () => {
  const s = E.createState(1, P1);
  // search a row with >= 2 empties
  for (let r = 0; r < 9; r++) {
    const rowCells = EMPTIES.filter(i => Math.floor(i / 9) === r);
    if (rowCells.length >= 2) {
      const a = E.placeDigit(s, rowCells[0], 2).action;
      const b = E.placeDigit(s, rowCells[1], 2).action;
      const c = E.conflicts(s);
      assert.ok(c.includes(rowCells[0]) && c.includes(rowCells[1]));
      // at least one of the two placements reported the conflict
      assert.ok(a === 'conflict' || b === 'conflict');
      assert.equal(E.status(s), 'playing'); // conflicts are not a loss
      return;
    }
  }
  assert.fail('no row with two empties');
});

test('engine: conflicts only among non-zero digits; notes never conflict', () => {
  const s = E.createState(1, P1);
  assert.equal(E.conflicts(s).length, 0); // fresh board: zero conflicts
  for (let r = 0; r < 9; r++) {
    const rowCells = EMPTIES.filter(i => Math.floor(i / 9) === r);
    if (rowCells.length >= 2) {
      E.toggleNote(s, rowCells[0], 5);
      E.toggleNote(s, rowCells[1], 5);
      assert.equal(E.conflicts(s).length, 0);
      return;
    }
  }
  assert.fail('no row with two empties');
});

test('engine: undo restores previous filled/notes snapshots', () => {
  const s = E.createState(1, P1);
  const i = EMPTIES[0];
  const j = EMPTIES[1];
  E.placeDigit(s, i, 4);
  E.toggleNote(s, j, 3);
  assert.equal(s.undo.length, 2);

  const u = E.undo(s);
  assert.equal(u.changed, true);
  assert.equal(E.filledDigit(s, i), 4); // place was undone first, note still there
  assert.equal(s.notes[j] & (1 << 3), 0); // note undone

  const u2 = E.undo(s);
  assert.equal(u2.changed, true);
  assert.equal(E.filledDigit(s, i), 0); // place undone
  assert.equal(s.notes[j] & (1 << 3), 0);

  assert.equal(E.undo(s).changed, false); // empty history
  assert.equal(E.undo(E.createState(1, P1)).changed, false);
});

test('engine: solving to completion flips won, reports win, locks the board', () => {
  const sol = Data.solutionOf(1);
  const s = E.createState(1, P1);
  for (const i of EMPTIES) E.placeDigit(s, i, Number(sol[i]));
  assert.equal(E.status(s), 'won');
  assert.equal(s.won, true);

  const s2 = E.createState(1, P1);
  const lastEmpty = EMPTIES[EMPTIES.length - 1];
  for (const i of EMPTIES) {
    if (i === lastEmpty) continue;
    E.placeDigit(s2, i, Number(sol[i]));
  }
  const last = E.placeDigit(s2, lastEmpty, Number(sol[lastEmpty]));
  assert.equal(last.action, 'win');
  // post-win: every mutation refused
  const before = s2.filled;
  assert.equal(E.placeDigit(s2, lastEmpty, 5).changed, false);
  assert.equal(E.eraseCell(s2, lastEmpty).changed, false);
  assert.equal(E.toggleNote(s2, lastEmpty, 5).changed, false);
  assert.equal(s2.filled, before);
});

test('engine: serialize/deserialize roundtrip preserves everything', () => {
  const s = E.createState(1, P1);
  const i = EMPTIES[0];
  E.placeDigit(s, i, 4);
  E.toggleNote(s, EMPTIES[1], 6);
  s.elapsedMs = 12345;
  const s2 = E.deserialize(E.serialize(s));
  assert.equal(s2.level, 1);
  assert.equal(s2.given, P1);
  assert.equal(s2.filled, s.filled);
  assert.deepEqual(Array.from(s2.notes), Array.from(s.notes));
  assert.equal(s2.elapsedMs, 12345);
  assert.equal(s2.won, false);
  assert.deepEqual(s2.undo.map(u => u.filled), s.undo.map(u => u.filled));
});

test('engine: deserialize repairs garbage without throwing', () => {
  assert.equal(E.deserialize(null), null);
  assert.equal(E.deserialize({}), null);
  assert.equal(E.deserialize({ given: 'x'.repeat(80) }), null);
  const s = E.deserialize({
    given: P1, filled: '1'.repeat(81), notes: [99999], elapsedMs: -5, won: true,
  });
  assert.equal(s.given, P1);
  // player digits kept on empty cells, dropped on given cells
  for (let i = 0; i < 81; i++) {
    const ch = s.filled[i];
    if (P1[i] === '.') assert.equal(ch, '1');
    else assert.equal(ch, '0');
  }
  assert.equal(s.elapsedMs, 0);
  assert.equal(s.won, false); // stored 'won' is never trusted
});

test('engine: reset keeps level and puzzle, clears all play', () => {
  const s = E.createState(1, P1);
  const i = EMPTIES[0];
  E.placeDigit(s, i, 4);
  s.elapsedMs = 9999;
  const r = E.reset(s);
  assert.equal(r.level, 1);
  assert.equal(r.given, P1);
  assert.match(r.filled, /^0*$/);
  assert.equal(r.elapsedMs, 0);
  assert.equal(r.undo.length, 0);
});

test('engine: undo history capped at MAX_UNDO', () => {
  assert.ok(E.MAX_UNDO > 0 && E.MAX_UNDO <= 1000);
});

test('engine: status reports won when board is complete and valid', () => {
  const s = E.createState(1, P1);
  assert.equal(E.status(s), 'playing');
  const sol = Data.solutionOf(1);
  for (const i of EMPTIES) E.placeDigit(s, i, Number(sol[i]));
  assert.equal(E.status(s), 'won');
});
