/* Sudoku 100 — view layer. Renders DOM from engine state, emits intent
 * callbacks upward. No game rules, no storage, no audio here.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SUDOKU = root.SUDOKU || {};
    root.SUDOKU.UI = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // The factory is created in the scope OUTSIDE the IIFE, so the IIFE's
  // `root` param is NOT in scope here. Resolve the namespace at call time:
  // browser -> globalThis.SUDOKU (populated by the script load order),
  // Node (tests) -> require fallback. Never reference `root` in the factory.
  function SUDOKU_NS() {
    if (typeof globalThis !== 'undefined' && globalThis.SUDOKU) return globalThis.SUDOKU;
    if (typeof module === 'object' && module.exports && typeof require === 'function') {
      return { Engine: require('./engine.js'), Data: require('./data.js') };
    }
    return {};
  }

  var BAND_NAMES = ['入门', '入门', '简单', '简单', '普通', '普通', '中等', '中等', '困难', '专家'];

  var els = {};
  var cb = {};

  function on(event, fn) { cb[event] = fn; }

  function init() {
    els.back = document.getElementById('btn-back');
    els.title = document.getElementById('title');
    els.subtitle = document.getElementById('subtitle');
    els.btnMusic = document.getElementById('btn-music');
    els.btnSfx = document.getElementById('btn-sfx');
    els.screenLevels = document.getElementById('screen-levels');
    els.screenBoard = document.getElementById('screen-board');
    els.levelGrid = document.getElementById('level-grid');
    els.hudLevel = document.getElementById('hud-level');
    els.hudBand = document.getElementById('hud-band');
    els.hudTimer = document.getElementById('hud-timer');
    els.board = document.getElementById('board');
    els.padDigits = document.getElementById('pad-digits');
    els.padTools = document.getElementById('pad-tools');
    els.winOverlay = document.getElementById('win-overlay');
    els.win = document.getElementById('win');

    els.back.addEventListener('click', function () { fire('back'); });
    els.btnMusic.addEventListener('click', function () { fire('music'); });
    els.btnSfx.addEventListener('click', function () { fire('sfx'); });

    // One listener per surface; tap targets identified by data attributes.
    document.addEventListener('pointerdown', function (e) {
      fire('gesture');
      var t = e.target;
      while (t && t !== document.body && !t.dataset) t = t.parentElement;
      if (!t || !t.dataset) return;
      if (t.dataset.level) fire('level', Number(t.dataset.level));
      else if (t.dataset.cell !== undefined) fire('cell', Number(t.dataset.cell));
      else if (t.dataset.digit) fire('digit', Number(t.dataset.digit));
      else if (t.dataset.tool) fire('tool', t.dataset.tool);
      else if (t.dataset.win) fire('win', t.dataset.win);
    }, { passive: true });
  }

  function fire(ev, arg) {
    if (cb[ev]) cb[ev](arg);
  }

  function showScreen(name) {
    var board = name === 'board';
    els.screenBoard.hidden = !board;
    els.screenLevels.hidden = board;
    els.back.hidden = !board;
    els.title.textContent = board ? '' : '数独100';
    els.subtitle.textContent = board ? '' : '共 100 关 · 难度渐增';
  }

  /* ---------------- level select ---------------- */

  function renderLevels(progress, resumeLevel) {
    var html = '';
    var firstUndone = null;
    for (var lv = 1; lv <= 100; lv++) {
      var p = progress[lv];
      var cls = 'lv-cell';
      if (p && p.won) cls += ' done';
      if (p && !p.won) cls += ' saved';
      if (!firstUndone && !(p && p.won)) firstUndone = lv;
      html += '<button class="' + cls + '" data-level="' + lv + '">' + lv + '</button>';
    }
    els.levelGrid.innerHTML = html;
    if (!firstUndone) firstUndone = 100;
    var cur = els.levelGrid.querySelector('[data-level="' + (resumeLevel || firstUndone) + '"]');
    if (cur) cur.classList.add('current');
  }

  /* ---------------- board ---------------- */

  function renderBoard(state, sel) {
    var E = SUDOKU_NS().Engine;
    var conflicts = E.conflicts(state);
    var conflictSet = {};
    for (var i = 0; i < conflicts.length; i++) conflictSet[conflicts[i]] = 1;

    var selRow = -1, selCol = -1, selBox = -1, selDigit = 0;
    if (sel != null) {
      selRow = E.PEERS.rows[sel];
      selCol = E.PEERS.cols[sel];
      selBox = E.PEERS.boxes[sel];
      selDigit = E.cellDigit(state, sel);
    }

    var html = '';
    for (var c = 0; c < E.CELLS; c++) {
      var r = (c / 9) | 0, col = c % 9;
      var digit = E.cellDigit(state, c);
      var isGiven = E.isGiven(state, c);
      var notes = state.notes[c];

      var cls = 'cell';
      if (isGiven) cls += ' given';
      if (r % 3 === 0) cls += ' b-t';
      if (col % 3 === 0) cls += ' b-l';
      if (c === sel) cls += ' selected';
      else if (E.PEERS.rows[c] === selRow || E.PEERS.cols[c] === selCol || E.PEERS.boxes[c] === selBox) {
        cls += ' peer';
      }
      if (selDigit && digit === selDigit) cls += ' same';
      if (conflictSet[c]) cls += ' conflict';

      var inner;
      if (digit) {
        inner = String(digit);
      } else if (notes) {
        var parts = [];
        for (var d = 1; d <= 9; d++) {
          parts.push((notes >> d) & 1 ? '<span class="n">' + d + '</span>'
                                     : '<span class="n"></span>');
        }
        cls += ' notes';
        inner = parts.join('');
      } else {
        inner = '';
      }
      html += '<div class="' + cls + '" data-cell="' + c + '">' + inner + '</div>';
    }
    els.board.innerHTML = html;
  }

  function renderHud(level, elapsedMs) {
    els.hudLevel.textContent = '第 ' + level + ' 关';
    els.hudBand.textContent = BAND_NAMES[bandOf(level)];
    els.hudTimer.textContent = '⏱ ' + fmt(elapsedMs);
  }

  function bandOf(level) {
    var D = SUDOKU_NS().Data;
    return D ? D.bandOf(level) : 0;
  }

  function fmt(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var m = (s / 60) | 0;
    s = s % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function updateTimer(elapsedMs) {
    els.hudTimer.textContent = '⏱ ' + fmt(elapsedMs);
  }

  /* ---------------- pad ---------------- */

  function renderPad(state) {
    var html = '';
    for (var d = 1; d <= 9; d++) {
      var left = countLeft(state, d);
      var cls = 'pad-digit' + (left === 0 ? ' empty' : '');
      html += '<button class="' + cls + '" data-digit="' + d + '">' + d + '</button>';
    }
    els.padDigits.innerHTML = html;
  }

  function countLeft(state, digit) {
    var E = SUDOKU_NS().Engine;
    var n = 9;
    for (var i = 0; i < E.CELLS; i++) {
      if (E.cellDigit(state, i) === digit) n--;
    }
    return n;
  }

  function setNotesBtn(on) {
    var btn = els.padTools.querySelector('[data-tool="notes"]');
    if (btn) btn.classList.toggle('on', on);
  }

  function setConfirmRestart(on) {
    var btn = els.padTools.querySelector('[data-tool="restart"]');
    if (!btn) return;
    btn.classList.toggle('confirming', on);
    btn.textContent = on ? '确认重开?' : '重开';
  }

  /* ---------------- win overlay ---------------- */

  function showWin(info) {
    els.win.innerHTML =
      '<div class="win-card">' +
        '<div class="emoji">🎉</div>' +
        '<h2>完成!</h2>' +
        '<div class="lv-line">第 ' + info.level + ' 关</div>' +
        (info.newBest ? '<span class="best-badge">新纪录</span>' : '') +
        '<div class="win-stats">' +
          '<div class="stat"><b>' + fmt(info.elapsedMs) + '</b><span>本局用时</span></div>' +
          '<div class="stat"><b>' + (info.bestMs != null ? fmt(info.bestMs) : '—') + '</b><span>最佳成绩</span></div>' +
        '</div>' +
        (info.hasNext
          ? '<button class="btn-primary" data-win="next">下一关</button>'
          : '') +
        '<button class="btn-secondary" data-win="levels">返回关卡列表</button>' +
      '</div>';
    els.winOverlay.hidden = false;
  }

  function hideWin() {
    els.winOverlay.hidden = true;
  }

  /* ---------------- settings chips ---------------- */

  function setMusicChip(on) {
    els.btnMusic.textContent = '♪ 音乐';
    els.btnMusic.classList.toggle('on', on);
  }

  function setSfxChip(on) {
    els.btnSfx.textContent = '♪ 音效';
    els.btnSfx.classList.toggle('on', on);
  }

  return {
    init: init,
    on: on,
    showScreen: showScreen,
    renderLevels: renderLevels,
    renderBoard: renderBoard,
    renderHud: renderHud,
    updateTimer: updateTimer,
    renderPad: renderPad,
    setNotesBtn: setNotesBtn,
    setConfirmRestart: setConfirmRestart,
    showWin: showWin,
    hideWin: hideWin,
    setMusicChip: setMusicChip,
    setSfxChip: setSfxChip,
    fmt: fmt,
  };
});
