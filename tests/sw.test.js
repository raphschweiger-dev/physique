import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const read = f => fs.readFileSync(new URL(f, root), 'utf8');

test('the offline list holds every file the app loads, and only files that exist', () => {
  const assets = read('sw.js').match(/const ASSETS = \[([\s\S]*?)\];/)[1].match(/'[^']+'/g).map(s => s.slice(1, -1));
  for (const a of assets) if (a !== './') assert.ok(fs.existsSync(new URL(a, root)), `${a} does not exist`);
  const seen = new Set();
  const walk = f => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const [, path] of read(f).matchAll(/(?:from|import)\s+'(\.[^']+)'/g)) walk(new URL(path, new URL(f, root)).href.slice(root.href.length));
  };
  walk('js/app.js');
  assert.ok(seen.size > 20);
  assert.deepEqual([...seen].filter(f => !assets.includes(f)), [], 'loaded but not stored for offline use');
});

test('the invite key placeholder is never replaced by a real key', () => {
  assert.match(read('firestore.rules'), /YOURINVITEKEY/);
});
