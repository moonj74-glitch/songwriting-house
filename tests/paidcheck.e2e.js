/*
 * The code check of December 26, 2026, made to happen through the page. Invented songs only; nothing is listened to.
 * Run: node tests/paidcheck.e2e.js [folder of the game]      Claude, Opus 5.6 (claude-opus-5-6), 1.0.7
 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const { chromium } = require('playwright');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
let n = 0, bad = 0;
(async () => {
  const type = (f) => f.endsWith('.css') ? 'text/css' : f.endsWith('.js') ? 'text/javascript' : 'text/html';
  const server = http.createServer((q, r) => { const f = path.join(ROOT, q.url.split('?')[0].replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': type(f) }); r.end(fs.readFileSync(f)); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + server.address().port + '/', browser = await chromium.launch(process.env.SWH_BROWSER_EXECUTABLE ? { executablePath: process.env.SWH_BROWSER_EXECUTABLE } : {});
  // a free song with whatever the check needs, opened in a room
  const room = async (where, make) => {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } }), p = await ctx.newPage(); p.setDefaultTimeout(6000); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
    await p.goto(url); await p.evaluate((src) => { const s = SWH.Store.createSong({ title: 'Made Up', mode: 'free' }); new Function('s', src)(s); localStorage.setItem('swh.songs.v1', JSON.stringify({ [s.id]: s })); localStorage.setItem('swh.profile.v1', JSON.stringify({ tutorialDone: true, welcomed: true, currentSongId: s.id })); }, make);
    await p.reload(); await p.waitForSelector('[data-test="continue"]'); await p.evaluate((w) => SWH.App.go('room/' + w), where); await p.waitForTimeout(400);
    for (let i = 0; i < 4 && await p.locator('.modal-overlay').count(); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(80); } return p;
  };
  const check = async (name, where, make, run) => { let p; try { p = await room(where, make); await run(p); assert.deepEqual(p.errs, []); n++; console.log('PASS  ' + name); } catch (e) { bad++; console.log('FAIL  ' + name + '\n      ' + String(e.message).split('\n').slice(0, 3).join(' ').slice(0, 260)); } if (p) await p.context().close(); };
  // playback held by the test: the page's own play() is given beats instead of a clock
  const hold = (p) => p.evaluate(() => { const A = SWH.Audio; A.play = (r, o) => { window.__o = o; }; A.stop = () => { const o = window.__o; window.__o = null; if (o && o.onEnd) o.onEnd({ stopped: true }); }; });
  const beat = (p, b) => p.evaluate((b) => window.__o.onProgress(b), b);

  await check('the 31st scrap: nothing is pushed out, the line stays, and the player is told', 'lyrics', "s.lyrics.verse1 = ['a new line', '', '', '']; s.scraps = Array.from({ length: 30 }, (_, i) => i === 29 ? 'oldest' : 'scrap ' + i);", async (p) => {
    await p.click('[aria-label="Move line 1 to scrap paper"]'); await p.waitForTimeout(150); const s = await p.evaluate(() => ({ sc: SWH.App.song.scraps, l: SWH.App.song.lyrics.verse1[0], t: document.body.innerText }));
    assert.ok(s.sc.includes('oldest'), 'the oldest scrap is still there'); assert.equal(s.l, 'a new line'); assert.match(s.t, /scrap paper is full/i); });
  await check('a line ending in "constructor" opens the Lyric Workshop as usual', 'lyrics', "s.lyrics.verse1 = ['I am the constructor', '', '', ''];", async (p) => { assert.equal(await p.locator('.line-input').first().inputValue(), 'I am the constructor'); assert.doesNotMatch(await p.textContent('.syl'), /function/); });
  await check('a word that does not fit never cuts the player’s own line', 'lyrics', "s.lyrics.verse1 = ['a'.repeat(40) + ' ' + 'b'.repeat(43) + ' XYZ', '', '', '']; s.topic = 'home';", async (p) => {
    const i = p.locator('.line-input').first(); await i.focus(); await i.evaluate((e) => { e.setSelectionRange(0, 0); e.dispatchEvent(new Event('select')); }); const chips = p.locator('button', { hasText: /^photographs$|^floorboards$|^porch light$/ }); assert.ok(await chips.count(), 'a spark word to tap'); await chips.first().click(); await p.waitForTimeout(100); assert.match(await i.inputValue(), /XYZ$/); });
  await check('an import file that cannot be read says so', 'lyrics', '', async (p) => {
    await p.evaluate(() => { window.FileReader = function () { this.readAsText = () => setTimeout(() => this.onerror && this.onerror(), 0); }; SWH.App.go('shelf'); }); await p.locator('[data-test="import-file"]').setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from('{}') }); await p.waitForTimeout(200);
    assert.match(await p.textContent('body'), /could not be read/); assert.equal(await p.locator('[data-test="import-file"]').inputValue(), ''); });
  const four = "s.melody.verse = SWH.Music.sketchMelody([4, 4, 4, 4], s.chords.verse, { seed: 3, center: 4, defaultNotes: 4 });";
  await check('“Copy bar” names and changes the bar on screen while the melody plays, and keeps the keyboard', 'melody', four, async (p) => {
    await hold(p); const was = await p.evaluate(() => JSON.stringify(SWH.App.song.melody.verse)); await p.click('[data-test="play-melody"]'); await p.focus('[data-test="stop"]'); await beat(p, 13);
    assert.equal(await p.evaluate(() => document.activeElement.getAttribute('data-test')), 'stop'); assert.match(await p.textContent('[data-test="play-bar"]'), /bar 4/); await p.getByRole('button', { name: 'Copy bar 3 here' }).click();
    const m = await p.evaluate(() => SWH.App.song.melody.verse), o = JSON.parse(was); assert.deepEqual(m.slice(0, 3), o.slice(0, 3)); assert.equal(m[3].length, m[2].length); });
  await check('the panel says where the next section goes', 'structure', '', async (p) => { assert.match(await p.textContent('body'), /New sections go at the end/); await p.click('[data-test="block-0"]'); assert.match(await p.textContent('body'), /New sections go after block 1\./); await p.click('[data-test="block-0"]'); assert.match(await p.textContent('body'), /New sections go at the end/); });
  await check('a drag let go outside the list, or interrupted, moves nothing', 'structure', '', async (p) => {
    const order = () => p.evaluate(() => SWH.App.song.arrangement.join()), was = await order(); const drag = async (end) => { const g = await p.locator('.grip').nth(0).boundingBox(), t = await p.locator('.block').nth(1).boundingBox(); await p.mouse.move(g.x + 5, g.y + 5); await p.mouse.down(); await p.mouse.move(t.x + 30, t.y + 12, { steps: 4 }); await end(); };
    await drag(async () => { await p.mouse.move(3, 3); await p.mouse.up(); }); assert.equal(await order(), was, 'let go outside'); await drag(async () => { await p.evaluate(() => document.dispatchEvent(new PointerEvent('pointercancel'))); await p.mouse.up(); }); assert.equal(await order(), was, 'interrupted');
    await drag(() => p.mouse.up()); assert.notEqual(await order(), was, 'a drop on another block still moves it'); });
  await check('an edit while the arrangement plays never leaves the mark on the wrong section', 'structure', '', async (p) => { await hold(p); await p.click('[data-test="play-arrangement"]'); await beat(p, 17); assert.equal(await p.locator('.block.playing').count(), 1); await p.locator('.block-tools button', { hasText: '✕' }).first().click(); assert.equal(await p.locator('.block.playing').count(), 0); assert.equal(await p.evaluate(() => window.__o), null); });
  await check('“Playing the remix.” goes away when the remix stops', 'lyrics', '', async (p) => { await p.evaluate(() => { const A = SWH.App; A.flushSave(); A.remixOf = { [A.song.id]: A.song.id }; }); await hold(p); await p.evaluate(() => SWH.App.go('room/studio')); await p.click('[data-test="remix-play-remix"]'); assert.equal(await p.textContent('[data-test="remix-status"]'), 'Playing the remix.'); await p.evaluate(() => SWH.Audio.stop()); assert.equal(await p.textContent('[data-test="remix-status"]'), ''); });
  await check('text dragged past the edge of a dialog does not close it; a tap outside still does', 'lyrics', '', async (p) => {
    await p.evaluate(() => SWH.UI.modal({ title: 'Words', body: SWH.UI.h('p', { id: 'w' }, 'some words to select') })); const b = await p.locator('#w').boundingBox(); await p.mouse.move(b.x + 5, b.y + 8); await p.mouse.down(); await p.mouse.move(5, 5, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(80); assert.equal(await p.locator('.modal-overlay').count(), 1); await p.mouse.click(5, 5); await p.waitForTimeout(80); assert.equal(await p.locator('.modal-overlay').count(), 0); });
  await browser.close(); server.close(); console.log(n + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();
