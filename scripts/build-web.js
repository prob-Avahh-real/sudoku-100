/* Copy the source page into www/ and (when present) the Android web assets. */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const index = path.join(root, 'index.html');
const css = path.join(root, 'css');
const js = path.join(root, 'js');

if (!fs.existsSync(index)) {
  console.error('missing index.html');
  process.exit(1);
}
if (!fs.existsSync(path.join(js, 'main.js'))) {
  console.error('missing js/main.js');
  process.exit(1);
}

const targets = [path.join(root, 'www')];
const androidPublic = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'public');
if (fs.existsSync(path.join(root, 'android'))) targets.push(androidPublic);

const required = ['index.html', 'css/main.css',
  'js/data.js', 'js/engine.js', 'js/audio.js', 'js/ui.js', 'js/main.js'];

for (const target of targets) {
  fs.mkdirSync(target, { recursive: true });
  fs.copyFileSync(index, path.join(target, 'index.html'));
  fs.rmSync(path.join(target, 'css'), { recursive: true, force: true });
  fs.rmSync(path.join(target, 'js'), { recursive: true, force: true });
  fs.cpSync(css, path.join(target, 'css'), { recursive: true });
  fs.cpSync(js, path.join(target, 'js'), { recursive: true });
  for (const rel of required) {
    if (!fs.existsSync(path.join(target, rel))) {
      console.error('copy failed: ' + path.join(target, rel));
      process.exit(1);
    }
  }
}

console.log('✅ web build synced → ' + targets.map(t => path.relative(root, t)).join(', '));
