/* Static guards — Harness sensors against scope-shape regressions.
 *
 * All js/*.js files follow the UMD-ish IIFE pattern:
 *   (function (root, factory) { ... })(globalThisExpr, function () { ... });
 * The factory is an ARGUMENT EXPRESSION, so it is created in the scope
 * OUTSIDE the IIFE: the IIFE's `root` param is NOT in scope inside the
 * factory. Any `root.` reference inside a factory body throws
 * ReferenceError at runtime in the browser (seen: ui.js renderBoard).
 * Node-only tests don't catch it because they never exercise those
 * functions. Guard: after the factory opener, no `root.` may appear.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');

const files = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'));

test('no root.* references inside any UMD factory body', () => {
  let checked = 0;
  for (const f of files) {
    const src = fs.readFileSync(path.join(jsDir, f), 'utf8');
    const at = src.indexOf(', function () {');
    if (at === -1) continue; // not a UMD file — guard doesn't apply
    checked++;
    const body = src.slice(at);
    const bad = body.split('\n').filter((l) => /root\./.test(l));
    assert.deepEqual(
      bad,
      [],
      `${f}: factory body must not reference the IIFE 'root' param (out of scope). ` +
        `Offending lines:\n${bad.join('\n')}`
    );
  }
  assert.ok(checked >= 4, `expected >=4 UMD files guarded, found ${checked}`);
});

test('ui.js factory resolves its namespace via SUDOKU_NS, not root', () => {
  const src = fs.readFileSync(path.join(jsDir, 'ui.js'), 'utf8');
  assert.ok(src.includes('SUDOKU_NS'), 'ui.js should define SUDOKU_NS resolver');
  assert.equal(
    (src.match(/root\./g) || []).length,
    3,
    'ui.js may use root only in the IIFE body (root.SUDOKU assignments)'
  );
});
