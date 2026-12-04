/* Sudoku 100 — assembly. Owns the side effects: localStorage, the wall
 * clock, audio lifecycle, hash routing. Everything else is pushed down
 * into engine (rules) and ui (DOM).
 */
(function () {
  'use strict';

  var D = window.SUDOKU.Data;
  var E = window.SUDOKU.Engine;
  var UI = window.SUDOKU.UI;
  var A = window.SUDOKU.Audio;

  var SAVE_KEY = 'sudoku100.v1';
  var TIMER_MS = 1000;

  var save = null;          // { settings, progress, active }
  var state = null;         // current engine state (board screen)
  var sel = null;           // selected cell index
  var notesMode = false;
  var startedAt = 0;        // wall clock of current play segment
  var timerId = null;
  var restartArmed = false;

  /* ---------------- storage ---------------- */

  function freshSave() {
    return {
      v: 1,
      settings: { music: true, sfx: true },
      progress: {},   // level -> { won, bestMs }
      active: null,   // { level, state: serialized }
    };
  }

  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!raw || raw.v !== 1) return freshSave();
      raw.settings = Object.assign({ music: true, sfx: true }, raw.settings);
      raw.progress = raw.progress && typeof raw.progress === 'object' ? raw.progress : {};
      raw.active = raw.active && raw.active.state ? raw.active : null;
      return raw;
    } catch (e) {
      return freshSave();
    }
  }

  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (e) { /* storage full/blocked — play on, just no persistence */ }
  }

  /* ---------------- timer ---------------- */

  function flushElapsed() {
    if (!state || !startedAt) return;
    state.elapsedMs += Date.now() - startedAt;
    startedAt = Date.now();
  }

  function liveElapsed() {
    return state ? state.elapsedMs + (startedAt ? Date.now() - startedAt : 0) : 0;
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    flushElapsed();
  }

  function startTimer() {
    if (state.won || status() === 'won') return;
    startedAt = Date.now();
    if (timerId) clearInterval(timerId);
    timerId = setInterval(function () {
      UI.updateTimer(liveElapsed());
    }, TIMER_MS);
  }

  /* ---------------- routing ---------------- */

  function route() {
    var m = /^#\/play\/(\d+)/.exec(location.hash || '');
    if (m) {
      var level = Number(m[1]);
      if (level >= 1 && level <= D.LEVELS) {
        openBoard(level);
        return;
      }
    }
    openLevels();
  }

  function openLevels() {
    stopTimer();
    saveActive();
    state = null;
    UI.hideWin();
    UI.showScreen('levels');
    UI.renderLevels(save.progress, currentResumeLevel());
  }

  function currentResumeLevel() {
    // Highlight the in-progress level if there is one, else first undone.
    if (save.active) {
      var lv = save.active.level;
      var s = E.deserialize(save.active.state);
      if (s && s.level === lv && !s.won) return lv;
    }
    return null;
  }

  function openBoard(level) {
    UI.hideWin();
    stopTimer();

    var resumed = false;
    if (save.active && save.active.level === level) {
      var s = E.deserialize(save.active.state);
      if (s && !s.won) {
        state = s;
        resumed = true;
      }
    }
    if (!resumed) {
      state = E.createState(level, D.puzzleOf(level));
      save.active = { level: level, state: E.serialize(state) };
      persist();
    }

    sel = null;
    notesMode = false;
    restartArmed = false;
    UI.showScreen('board');
    renderAll();
    saveActive();
    startTimer();
    if (!resumed) A.cue('tap');
  }

  function saveActive() {
    if (!state) return;
    flushElapsed();
    save.active = { level: state.level, state: E.serialize(state) };
    persist();
  }

  function renderAll() {
    UI.renderHud(state.level, liveElapsed());
    UI.renderBoard(state, sel);
    UI.renderPad(state);
    UI.setNotesBtn(notesMode);
    UI.setConfirmRestart(restartArmed);
    UI.setMusicChip(A.musicOn());
    UI.setSfxChip(A.sfxOn());
  }

  /* ---------------- input ---------------- */

  function onCellTap(cell) {
    if (!state || status() === 'won') return;
    sel = cell;
    A.cue('select');
    UI.renderBoard(state, sel);
  }

  function onDigitTap(digit) {
    if (!state || status() === 'won') return;
    var res;
    if (sel == null) {
      // No cell selected: tapping a digit just selects the first empty cell
      // that still needs it — nothing destructive.
      return;
    }
    if (notesMode && !E.isGiven(state, sel) && !E.filledDigit(state, sel)) {
      res = E.toggleNote(state, sel, digit);
    } else {
      res = E.placeDigit(state, sel, digit);
    }
    if (!res.changed) return;
    A.cue(res.action);
    if (res.action === 'win') {
      onWin();
      return;
    }
    saveActive();
    UI.renderBoard(state, sel);
    UI.renderPad(state);
  }

  function onToolTap(tool) {
    if (!state) return;
    if (tool === 'undo') {
      var res = E.undo(state);
      if (res.changed) {
        A.cue(res.action);
        saveActive();
        UI.renderBoard(state, sel);
        UI.renderPad(state);
      }
    } else if (tool === 'erase') {
      if (sel != null) {
        var res2 = E.eraseCell(state, sel);
        if (res2.changed) {
          A.cue(res2.action);
          saveActive();
          UI.renderBoard(state, sel);
          UI.renderPad(state);
        }
      }
    } else if (tool === 'notes') {
      notesMode = !notesMode;
      A.cue('note');
      UI.setNotesBtn(notesMode);
    } else if (tool === 'restart') {
      if (!restartArmed) {
        restartArmed = true;
        UI.setConfirmRestart(true);
        setTimeout(function () {
          restartArmed = false;
          UI.setConfirmRestart(false);
        }, 2500);
      } else {
        restartArmed = false;
        UI.setConfirmRestart(false);
        state = E.reset(state);
        sel = null;
        saveActive();
        renderAll();
        A.cue('erase');
      }
    }
  }

  function onWin() {
    stopTimer();
    var wonMs = state.elapsedMs;
    var prev = save.progress[state.level];
    var newBest = !prev || !prev.won || wonMs < prev.bestMs;
    save.progress[state.level] = {
      won: true,
      bestMs: newBest ? wonMs : prev.bestMs,
    };
    save.active = null; // level done — nothing to resume
    persist();
    UI.renderBoard(state, sel);
    UI.renderPad(state);
    setTimeout(function () {
      UI.showWin({
        level: state.level,
        elapsedMs: wonMs,
        bestMs: save.progress[state.level].bestMs,
        newBest: newBest,
        hasNext: state.level < D.LEVELS,
      });
    }, 450);
  }

  function onWinAction(action) {
    if (action === 'next') {
      var next = state.level + 1;
      if (next <= D.LEVELS) {
        location.hash = '#/play/' + next;
      }
    } else if (action === 'levels') {
      location.hash = '#/';
    }
  }

  /* ---------------- settings ---------------- */

  function applyAudio() {
    if (save.settings.music) A.setMusic(true);
    else A.setMusic(false);
    A.setSfx(save.settings.sfx);
  }

  /* ---------------- boot ---------------- */

  function boot() {
    save = load();
    UI.init();

    UI.on('gesture', function () {
      if (A.ensure()) applyAudio();
    });
    UI.on('level', function (level) {
      location.hash = '#/play/' + level;
    });
    UI.on('cell', onCellTap);
    UI.on('digit', onDigitTap);
    UI.on('tool', onToolTap);
    UI.on('back', function () { location.hash = '#/'; });
    UI.on('music', function () {
      A.ensure();
      save.settings.music = !save.settings.music;
      A.setMusic(save.settings.music);
      UI.setMusicChip(save.settings.music);
      persist();
    });
    UI.on('sfx', function () {
      save.settings.sfx = !save.settings.sfx;
      A.setSfx(save.settings.sfx);
      UI.setSfxChip(save.settings.sfx);
      persist();
      if (save.settings.sfx) A.cue('tap');
    });
    UI.on('win', onWinAction);

    window.addEventListener('hashchange', route);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopTimer();
        saveActive();
        A.suspend();
      } else {
        if (state && status() !== 'won') startTimer();
        A.resume();
      }
    });
    window.addEventListener('beforeunload', function () {
      stopTimer();
      saveActive();
    });

    UI.setMusicChip(save.settings.music);
    UI.setSfxChip(save.settings.sfx);
    route();
  }

  function status() {
    return state ? E.status(state) : 'playing';
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
