/*
 * What a newcomer met (VCC-GAME-09): the shelf counts a new song at once, the front page offers a new song, and a locked room says why.
 * Made-up words only. Phone size, real taps and typing. Run: node tests/newcomer.e2e.js
 */
'use strict';
const http = require('http');
const fs = require('fs');
const assert = require('assert/strict');
const { chromium } = require('playwright');
const { resolve } = require('../tools/serve.js');
(async () => {
  const type = (f) => f.endsWith('.css') ? 'text/css' : f.endsWith('.js') ? 'text/javascript' : 'text/html';
  const server = http.createServer((q, r) => { const f = resolve(q.url); if (!f || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': type(f) }); r.end(fs.readFileSync(f)); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch(process.env.SWH_BROWSER_EXECUTABLE ? { executablePath: process.env.SWH_BROWSER_EXECUTABLE } : {});
  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  const ok = (name) => console.log('PASS  ' + name);
  await p.goto(url);
  assert.equal(await p.locator('[data-test=title-new-song]').count(), 0); ok('no song yet: the front page has one way in');
  await p.evaluate(() => localStorage.setItem('swh.profile.v1', JSON.stringify({ welcomed: true }))); await p.reload();
  await p.tap('[data-test=step-inside]');
  const shelf = () => p.locator('.room-door--hall .door-status').textContent();
  assert.equal(await shelf(), '0 songs');
  await p.tap('[data-room=chords]');
  assert.match(await p.locator('.toast').last().textContent(), /Chord Builder opens later on the tour\. First, visit the Lyric Workshop/); ok('a tap on a locked room says why and what to do first');
  // renaming saves the song while the house stays on the screen
  await p.click('text=Rename song'); await p.fill('[data-test=rename-input]', 'Copper Kite'); await p.tap('[data-test=rename-save]');
  await p.waitForFunction(() => document.querySelector('.room-door--hall .door-status').textContent === '1 song', null, { timeout: 5000 });
  assert.equal(await p.getAttribute('.room-door--hall', 'aria-label'), 'Song Shelf: 1 song'); ok('the shelf counts the song as soon as it is saved');
  await p.goto('about:blank'); await p.goto(url); // the address again, as from a bookmark: the front page
  assert.match(await p.textContent('[data-test=continue]'), /Copper Kite/);
  await p.tap('[data-test=title-new-song]'); await p.click('[data-test=confirm-new-song]');
  await p.waitForFunction(() => SWH.App.song.title !== 'Copper Kite');
  assert.ok(await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('swh.songs.v1'))).some((s) => s.title === 'Copper Kite'))); ok('New song on the front page asks first, and the earlier song stays on the shelf');
  assert.deepEqual(errors, []);
  await browser.close(); server.close();
  console.log('ALL PASSED');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
