/* Sudoku 100 — pure game engine. No DOM, no storage, no clock, no RNG.
 * Every function is a pure transform on a state object; main.js owns the
 * side effects (localStorage, timers, audio) and injects them back in.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SUDOKU = root.SUDOKU || {};
    root.SUDOKU.Engine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var CELLS = 81;
  var EMPTY = '0';
  var MAX_UNDO = 500;

  /* ------------------------------------------------------------------ *
   * State shape
   *
   *   {
   *     level: 1..100,
   *     given: "8..4....1..." (81 chars, '.' = blank),
   *     filled: "000..."       (81 chars, '0' = blank, '1'..'9' = player),
   *     notes:  Uint8Array(81)  (bitmask 1..512, bit d = digit d noted),
   *     undo:   [{filled, notes}, ...]  snapshots before each mutation,
   *     elapsedMs: 0,
   *     won: false
   *   }
   *
   * A cell index i = r*9+c.  Box b = (r//3)*3 + (c//3).
   * ------------------------------------------------------------------ */

  function createState(level, given) {
    if (typeof given !== 'string' || given.length !== CELLS) {
      throw new Error('engine: given must be a 81-char string');
    }
    return {
      level: level,
      given: given,
      filled: given.replace(/[1-9.]/g, '0'),
      notes: new Uint8Array(CELLS),
      undo: [],
      elapsedMs: 0,
      won: false,
    };
  }

  function isGiven(state, cell) {
    return state.given.charCodeAt(cell) >= 49;
  }

  function filledDigit(state, cell) {
    var ch = state.filled.charAt(cell);
    return ch === EMPTY ? 0 : ch.charCodeAt(0) - 48;
  }

  /* The digit VISIBLE at a cell: the given digit if any, else the
   * user-filled digit. This is the single authority for rendering —
   * callers must never compose given/filled themselves. */
  function cellDigit(state, cell) {
    var g = state.given.charCodeAt(cell);
    return g >= 49 ? g - 48 : filledDigit(state, cell);
  }

  function snapshot(state) {
    return { filled: state.filled, notes: state.notes.slice() };
  }

  function pushUndo(state) {
    state.undo.push(snapshot(state));
    if (state.undo.length > MAX_UNDO) state.undo.shift();
  }

  /* Row / col / box peer indices, precomputed. */
  var PEERS = (function () {
    var rows = [], cols = [], boxes = [];
    for (var r = 0; r < 9; r++) {
      for (var c = 0; c < 9; c++) {
        rows[r * 9 + c] = r;
        cols[r * 9 + c] = c;
        boxes[r * 9 + c] = Math.floor(r / 3) * 3 + Math.floor(c / 3);
      }
    }
    return { rows: rows, cols: cols, boxes: boxes };
  })();

  /* ------------------------------------------------------------------ *
   * Moves. Every mutation returns { changed, action } where action is a
   * sound cue ('place' | 'erase' | 'note' | 'conflict' | 'win') so the
   * audio layer stays driven by the engine, not by the DOM.
   * ------------------------------------------------------------------ */

  function placeDigit(state, cell, digit) {
    if (state.won) return { changed: false }; // board is locked once solved
    if (isGiven(state, cell)) return { changed: false };
    var prev = filledDigit(state, cell);
    if (prev === digit) {
      // Tap the same digit again = erase (toggle).
      return eraseCell(state, cell);
    }
    pushUndo(state);
    var arr = state.filled.split('');
    arr[cell] = String(digit);
    state.filled = arr.join('');
    state.notes[cell] = 0;
    if (isSolved(state)) {
      state.won = true;
      return { changed: true, action: 'win' };
    }
    return { changed: true, action: isConflictedCell(state, cell) ? 'conflict' : 'place' };
  }

  function eraseCell(state, cell) {
    if (state.won) return { changed: false };
    if (isGiven(state, cell)) return { changed: false };
    if (!filledDigit(state, cell) && !state.notes[cell]) return { changed: false };
    pushUndo(state);
    var arr = state.filled.split('');
    arr[cell] = EMPTY;
    state.filled = arr.join('');
    state.notes[cell] = 0;
    return { changed: true, action: 'erase' };
  }

  function toggleNote(state, cell, digit) {
    if (state.won) return { changed: false };
    if (isGiven(state, cell) || filledDigit(state, cell)) return { changed: false };
    pushUndo(state);
    state.notes[cell] ^= 1 << digit;
    return { changed: true, action: 'note' };
  }

  function undo(state) {
    if (!state.undo.length) return { changed: false };
    var s = state.undo.pop();
    state.filled = s.filled;
    state.notes = s.notes;
    state.won = false;
    return { changed: true, action: 'erase' };
  }

  function reset(state) {
    var fresh = createState(state.level, state.given);
    fresh.elapsedMs = 0; // a restart is a fresh attempt, timer included
    return fresh;
  }

  /* ------------------------------------------------------------------ *
   * Queries (pure)
   * ------------------------------------------------------------------ */

  /* Cells whose FILLED digit clashes with a given or another filled digit
   * in its row, column or box. Given digits never clash with each other. */
  function conflicts(state) {
    var out = [];
    for (var i = 0; i < CELLS; i++) {
      var d = filledDigit(state, i);
      if (d && isConflictedCell(state, i)) out.push(i);
    }
    return out;
  }

  function isConflictedCell(state, cell) {
    var d = filledDigit(state, cell);
    if (!d) return false;
    var r0 = PEERS.rows[cell], c0 = PEERS.cols[cell], b0 = PEERS.boxes[cell];
    for (var j = 0; j < CELLS; j++) {
      if (j === cell) continue;
      if (PEERS.rows[j] !== r0 && PEERS.cols[j] !== c0 && PEERS.boxes[j] !== b0) continue;
      if (state.given.charAt(j) === String(d)) return true;
      if (filledDigit(state, j) === d) return true;
    }
    return false;
  }

  function isComplete(state) {
    // Given cells are '0' in the player layer by design, so completeness is
    // "every non-given cell has a filled digit".
    for (var i = 0; i < CELLS; i++) {
      if (!isGiven(state, i) && !filledDigit(state, i)) return false;
    }
    return true;
  }

  function isSolved(state) {
    if (!isComplete(state)) return false;
    return conflicts(state).length === 0;
  }

  function status(state) {
    if (state.won || isSolved(state)) return 'won';
    return 'playing';
  }

  function progressCount(state) {
    var n = 0;
    for (var i = 0; i < CELLS; i++) if (filledDigit(state, i)) n++;
    return n;
  }

  /* ------------------------------------------------------------------ *
   * Persistence: serialize / deserialize with repair-on-load (migrate).
   * Loading an unknown save shape must never throw.
   * ------------------------------------------------------------------ */

  function serialize(state) {
    return {
      v: 1,
      level: state.level,
      given: state.given,
      filled: state.filled,
      notes: Array.from(state.notes),
      undo: state.undo.slice(0, MAX_UNDO).map(function (s) {
        return { filled: s.filled, notes: Array.from(s.notes) };
      }),
      elapsedMs: state.elapsedMs,
      won: state.won,
    };
  }

  function deserialize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var given = typeof raw.given === 'string' && raw.given.length === CELLS
      ? raw.given.replace(/[^1-9.]/g, '.')
      : null;
    if (!given || given.indexOf('.') === -1) return null; // need a real puzzle

    var state = createState(Number(raw.level) || 1, given);

    var filled = typeof raw.filled === 'string' ? raw.filled : '';
    var arr = state.filled.split('');
    for (var i = 0; i < CELLS; i++) {
      var ch = filled.charAt(i);
      if (ch >= '1' && ch <= '9' && state.given.charAt(i) === '.') {
        arr[i] = ch;
      }
    }
    state.filled = arr.join('');

    if (Array.isArray(raw.notes)) {
      for (var n = 0; n < CELLS && n < raw.notes.length; n++) {
        state.notes[n] = (raw.notes[n] | 0) & 0x3FE; // bits 1..9 only
      }
    }
    if (Array.isArray(raw.undo)) {
      for (var u = 0; u < raw.undo.length && u < MAX_UNDO; u++) {
        var s = raw.undo[u];
        if (!s || typeof s.filled !== 'string' || s.filled.length !== CELLS) continue;
        var notes = new Uint8Array(CELLS);
        if (Array.isArray(s.notes)) {
          for (var m = 0; m < CELLS && m < s.notes.length; m++) {
            notes[m] = (s.notes[m] | 0) & 0x3FE;
          }
        }
        state.undo.push({ filled: s.filled, notes: notes });
      }
    }
    state.elapsedMs = Math.max(0, Number(raw.elapsedMs) | 0);
    state.won = isSolved(state); // never trust a stored 'won' flag
    return state;
  }

  return {
    CELLS: CELLS,
    MAX_UNDO: MAX_UNDO,
    PEERS: PEERS,
    createState: createState,
    isGiven: isGiven,
    filledDigit: filledDigit,
    cellDigit: cellDigit,
    placeDigit: placeDigit,
    eraseCell: eraseCell,
    toggleNote: toggleNote,
    undo: undo,
    reset: reset,
    conflicts: conflicts,
    isConflictedCell: isConflictedCell,
    isComplete: isComplete,
    isSolved: isSolved,
    status: status,
    progressCount: progressCount,
    serialize: serialize,
    deserialize: deserialize,
  };
});
