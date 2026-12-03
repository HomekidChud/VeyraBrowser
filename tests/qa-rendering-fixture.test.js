import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = path.join(repo, 'web/qa-rendering');
const read = relative => fs.readFileSync(path.join(fixture, relative), 'utf8');

test('rendering fixture has the main route, nested route and redirect route', () => {
  for (const relative of ['index.html', 'child/index.html', 'redirect.html', 'styles.css', 'qa.js', 'child.js']) {
    assert.ok(fs.existsSync(path.join(fixture, relative)), `${relative} exists`);
  }
  const main = read('index.html');
  assert.match(main, /<base href="\.\/">/);
  assert.match(main, /href="\.\/redirect\.html"/);
  assert.match(main, /href="\.\/child\//);
  assert.match(main, /href="\/VeyraBrowser\/web\/qa-rendering\/child\//);
  assert.match(read('redirect.html'), /http-equiv="refresh"/i);
});

test('every displayed automatic or manual check has a runner result path', () => {
  const html = read('index.html');
  const script = read('qa.js');
  const ids = [...html.matchAll(/data-check="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'check IDs are unique');
  for (const id of ids) assert.ok(script.includes(`'${id}'`) || script.includes(`"${id}"`), `${id} is handled by qa.js`);
  assert.ok(ids.length >= 18, `expected broad coverage, got ${ids.length} checks`);
  assert.match(script, /setResult\('iframe', frameOk \? 'pass' : 'note'/);
  assert.match(script, /getAttribute\('src'\) === 'about:blank'/);
  assert.match(script, /eventOutcome\(video, \['playing'\], \['error'\], 8000/);
  assert.match(script, /No playing state arrived within 8 seconds/);
});

test('fixture covers its declared assets and intentionally isolates missing or malformed content', () => {
  const html = read('index.html');
  for (const relative of ['assets/qa-small.svg', 'assets/qa-large.svg', 'assets/pattern.svg', 'assets/video-poster.svg', 'assets/malformed.svg', 'assets/fixture-download.txt']) {
    assert.ok(fs.existsSync(path.join(fixture, relative)), `${relative} exists`);
  }
  assert.match(html, /intentional-404\.png/);
  assert.match(html, /malformed\.svg/);
  assert.match(html, /download/);
  assert.match(html, /srcset=/);
  assert.match(html, /<canvas\b/);
  assert.match(html, /<video\b/);
  assert.match(html, /<iframe\b/);
});

test('QA reporting is local-only and the child route uses its own lightweight script', () => {
  const script = read('qa.js');
  const html = read('index.html');
  const child = read('child/index.html');
  assert.doesNotMatch(script, /\bfetch\s*\(|sendBeacon|XMLHttpRequest/);
  assert.match(script, /localStorage\.removeItem\(key\)/);
  assert.match(html, /action="\.\/child\/" method="get"/);
  assert.doesNotMatch(child, /src="\.\.\/qa\.js"/);
  assert.match(child, /src="\.\.\/child\.js"/);
});
