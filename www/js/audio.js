/* Sudoku 100 — audio layer. All synthesis, zero asset files.
 *
 * Restraint is the design goal (背景音乐和音效不抢戏):
 *   - Music: a very slow, very quiet ambient pad (4-note chords, lowpass,
 *     peak ≈ 0.05). It sits under everything, never announces itself.
 *   - SFX: short (<100ms) soft blips; a gentle thud on conflict, a calm
 *     ascending arpeggio on win. Nothing is louder than a whisper.
 *   - Everything is Web Audio; the context is created lazily on the first
 *     user gesture (mobile autoplay policy) via ensure().
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SUDOKU = root.SUDOKU || {};
    root.SUDOKU.Audio = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ctx = null;
  var master = null;
  var musicBus = null;
  var sfxBus = null;

  var musicOn = false;
  var sfxOn = true;
  var chordTimer = null;
  var chordIndex = 0;

  // Four gentle chords, roots low enough to be felt, not heard.
  var CHORDS = [
    [130.81, 164.81, 196.00, 246.94], // Cmaj7
    [110.00, 130.81, 164.81, 196.00], // Am7
    [87.31, 110.00, 130.81, 164.81],  // Fmaj7
    [98.00, 123.47, 146.83, 164.81],  // G6
  ];
  var CHORD_SEC = 7;
  var CROSSFADE = 0.5;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      musicBus = ctx.createGain();
      musicBus.gain.value = 0;
      musicBus.connect(master);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.9;
      sfxBus.connect(master);
    } catch (e) {
      ctx = null;
      return false;
    }
    return true;
  }

  function playChord(freqs, when, dur) {
    if (!ctx || !musicOn) return;
    var t = when || ctx.currentTime + 0.05;
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 750;
    lp.Q.value = 0.4;
    lp.connect(musicBus);
    for (var i = 0; i < freqs.length; i++) {
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freqs[i];
      // Slight detune so the pad breathes instead of beating.
      o.detune.value = (i % 2 ? 1 : -1) * 2.5;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.022, t + 2.4);
      g.gain.setValueAtTime(0.022, t + dur - 2.4);
      g.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(g);
      g.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
  }

  function scheduleChord() {
    if (!ctx || !musicOn) return;
    playChord(CHORDS[chordIndex % CHORDS.length], ctx.currentTime + 0.05, CHORD_SEC);
    chordIndex++;
    chordTimer = setTimeout(scheduleChord, (CHORD_SEC - CROSSFADE) * 1000);
  }

  function stopChordTimer() {
    if (chordTimer) {
      clearTimeout(chordTimer);
      chordTimer = null;
    }
  }

  function setMusic(on) {
    musicOn = !!on;
    if (!ctx) return;
    stopChordTimer();
    var t = ctx.currentTime;
    if (musicOn) {
      musicBus.gain.cancelScheduledValues(t);
      musicBus.gain.setValueAtTime(musicBus.gain.value, t);
      musicBus.gain.linearRampToValueAtTime(1.0, t + 0.6);
      chordIndex = 0;
      scheduleChord();
    } else {
      musicBus.gain.cancelScheduledValues(t);
      musicBus.gain.setValueAtTime(musicBus.gain.value, t);
      musicBus.gain.linearRampToValueAtTime(0, t + 0.4);
    }
  }

  function setSfx(on) {
    sfxOn = !!on;
  }

  function suspend() {
    if (ctx && ctx.state === 'running') ctx.suspend();
  }

  function resume() {
    if (ctx && ctx.state === 'suspended' && musicOn) ctx.resume();
  }

  /* One soft blip. Everything routed through sfxBus at low per-sound gain. */
  function blip(freq, dur, type, gain, when) {
    if (!ctx || !sfxOn) return;
    try {
      var t = (when || ctx.currentTime) + 0.001;
      var o = ctx.createOscillator();
      o.type = type || 'sine';
      o.frequency.value = freq;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain || 0.05, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(g);
      g.connect(sfxBus);
      o.start(t);
      o.stop(t + dur + 0.05);
    } catch (e) { /* audio must never break the game */ }
  }

  var SFX = {
    select: function () { blip(1250, 0.045, 'sine', 0.045); },
    place: function () { blip(660, 0.08, 'triangle', 0.06); },
    erase: function () { blip(330, 0.07, 'triangle', 0.05); },
    note: function () { blip(1560, 0.05, 'sine', 0.035); },
    conflict: function () { blip(140, 0.1, 'triangle', 0.055); },
    tap: function () { blip(880, 0.03, 'sine', 0.04); },
    win: function () {
      if (!ctx || !sfxOn) return;
      var notes = [523.25, 659.25, 783.99, 1046.50];
      for (var i = 0; i < notes.length; i++) {
        blip(notes[i], 0.35, 'sine', 0.06, ctx.currentTime + i * 0.13);
      }
    },
  };

  /* Map an engine move action to its cue. */
  function cue(action) {
    if (SFX[action]) SFX[action]();
  }

  return {
    ensure: ensure,
    setMusic: setMusic,
    setSfx: setSfx,
    musicOn: function () { return musicOn; },
    sfxOn: function () { return sfxOn; },
    suspend: suspend,
    resume: resume,
    cue: cue,
    SFX: SFX,
  };
});
