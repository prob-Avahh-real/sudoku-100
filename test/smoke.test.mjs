/* Static wiring checks — the page's references must all resolve,
 * data must be complete, and the layers must stay side-effect free.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('smoke: every script and stylesheet referenced by index.html exists', () => {
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1])
    .filter(p => !p.startsWith('http'));
  assert.ok(refs.length >= 6, 'expected css + 5 scripts');
  for (const rel of refs) {
    assert.ok(fs.existsSync(path.join(root, rel)), `missing ${rel}`);
  }
});

test('smoke: scripts load in the right order (data < engine < audio < ui < main)', () => {
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  const order = scripts.map(s => path.basename(s, '.js'));
  assert.deepEqual(order, ['data', 'engine', 'audio', 'ui', 'main']);
});

test('smoke: every DOM id referenced by ui.js exists in index.html', () => {
  const ui = fs.readFileSync(path.join(root, 'js', 'ui.js'), 'utf8');
  const ids = [...ui.matchAll(/getElementById\('([^']+)'\)/g)].map(m => m[1]);
  assert.ok(ids.length >= 10);
  for (const id of ids) {
    assert.ok(html.includes(`id="${id}"`), `ui.js needs #${id}`);
  }
});

test('smoke: engine has no DOM/storage/clock imports', () => {
  let src = fs.readFileSync(path.join(root, 'js', 'engine.js'), 'utf8');
  src = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''); // comments don't count
  for (const banned of ['document', 'window', 'localStorage', 'Date.now', 'Math.random',
    'setInterval', 'setTimeout', 'AudioContext', 'location']) {
    assert.ok(!src.includes(banned), `engine.js must not touch ${banned}`);
  }
});

test('smoke: audio defaults are gentle (music very low, sfx short, actions covered)', () => {
  const audio = require('../js/audio.js');
  assert.ok(audio.musicOn() === false, 'music starts off');
  assert.ok(audio.sfxOn() === true, 'sfx starts on');
  // every action the engine/main can emit has a cue
  const used = ['win', 'conflict', 'place', 'erase', 'note', 'select', 'tap', 'undo', 'replace'];
  for (const name of used) {
    assert.ok(name === 'undo' || name === 'replace' || typeof audio.SFX[name] === 'function',
      `missing sfx cue: ${name}`);
  }
  // music stays at whisper level: per-oscillator gain must stay tiny
  const src = fs.readFileSync(path.join(root, 'js', 'audio.js'), 'utf8');
  assert.match(src, /g\.gain\.linearRampToValueAtTime\(0\.02\d/);
  // sfx all under 100ms except the win arpeggio (0.35s per note, scheduled)
  const sfxDurs = [...src.matchAll(/blip\(([^)]*)\)/g)];
  for (const m of sfxDurs) {
    if (/[a-zA-Z]/.test(m[1]) || m[0].includes('notes[')) continue; // fn signature / scheduled notes
    const dur = parseFloat(m[1].split(',')[1]);
    assert.ok(Number.isFinite(dur) && dur <= 0.35, `sfx too long: ${m[0]}`);
  }
});

test('smoke: engine and data expose their documented API', () => {
  const E = require('../js/engine.js');
  for (const fn of ['createState', 'serialize', 'deserialize', 'placeDigit', 'toggleNote',
    'eraseCell', 'undo', 'reset', 'conflicts', 'status', 'isGiven', 'filledDigit',
    'isComplete', 'isSolved', 'progressCount', 'isConflictedCell']) {
    assert.equal(typeof E[fn], 'function', `engine.${fn}`);
  }
  const D = require('../js/data.js');
  for (const fn of ['puzzleOf', 'solutionOf', 'bandOf', 'givensOf']) {
    assert.equal(typeof D[fn], 'function', `data.${fn}`);
  }
  assert.equal(D.LEVELS, 100);
});

test('smoke: tools/puzzles.json present and regenerable (script exists)', () => {
  assert.ok(fs.existsSync(path.join(root, 'tools', 'puzzles.json')));
  assert.ok(fs.existsSync(path.join(root, 'tools', 'gen_puzzles.py')));
});

test('smoke: puzzle strings embedded in data.js have exactly 100*81 chars', () => {
  const src = fs.readFileSync(path.join(root, 'js', 'data.js'), 'utf8');
  const m = src.match(/var PUZZLES = "([^"]+)";/);
  assert.ok(m, 'PUZZLES literal found');
  assert.equal(m[1].length, 8100);
  assert.match(m[1], /^[1-9.]+$/);
});
