/*
 * A new, still empty song stays the open song after a reload; renaming from the top bar. Invented songs only.
 * Run: node tests/newsong.e2e.js
 */
'use strict';
const http = require('http');
const fs = require('fs');
const assert = require('assert/strict');
const { chromium } = require('playwright');
const { resolve } = require('../tools/serve.js');
let n = 0;
const pass = (name) => { n++; console.log('PASS  ' + name); };
(async () => {
  const type = (f) => f.endsWith('.css') ? 'text/css' : f.endsWith('.js') ? 'text/javascript' : 'text/html';
  const server = http.createServer((q, r) => { const f = resolve(q.url); if (!f || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': type(f) }); r.end(fs.readFileSync(f)); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch(process.env.SWH_BROWSER_EXECUTABLE ? { executablePath: process.env.SWH_BROWSER_EXECUTABLE } : {});
  const errors = [];
  const songs = (p) => p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('swh.songs.v1') || '{}')).map((s) => ({ id: s.id, title: s.title, mode: s.mode, v1: s.lyrics.verse1.join('|') })));
  const open = (p) => p.evaluate(() => ({ id: SWH.App.song.id, title: SWH.App.song.title, mode: SWH.App.song.mode, dirty: SWH.App.dirty }));
  const start = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(url);
    const a = await p.evaluate(() => {
      const s = SWH.Store.createSong({ title: 'Older Song', mode: 'guided' }); s.lyrics.verse1 = ['one', 'two', 'three', 'four'];
      localStorage.setItem('swh.songs.v1', JSON.stringify({ [s.id]: s }));
      localStorage.setItem('swh.profile.v1', JSON.stringify({ tutorialDone: true, welcomed: true, currentSongId: s.id }));
      return s.id;
    });
    await p.reload(); await p.waitForSelector('[data-test="continue"]');
    return { ctx, p, a };
  };
  const newFree = async (p) => { await p.evaluate(() => { SWH.App.go('house'); SWH.App.promptNewSong(); }); await p.click('[data-test="new-free"]'); await p.waitForFunction(() => SWH.App.song.title === 'Untitled Song'); };
  const writeSecondLine = async (p, text) => { await p.evaluate(() => SWH.App.go('room/lyrics')); await p.locator('#main input:visible, #main textarea:visible').nth(1).fill(text); await p.waitForTimeout(700); };
  try {
    let { ctx, p, a } = await start();
    await newFree(p); const fresh = await open(p);
    assert.equal(await p.textContent('.tb-save'), 'New song'); pass('an empty new song is not called saved');
    await p.reload(); await p.waitForTimeout(300);
    assert.deepEqual(await open(p), fresh); assert.equal(await p.textContent('.tb-save'), 'New song'); pass('after a reload the new empty song is still open, in Free Write');
    assert.deepEqual((await songs(p)).map((s) => s.id), [a]); pass('it is still not on the shelf while it is empty');
    await writeSecondLine(p, 'a brand new line');
    let all = await songs(p);
    assert.equal(all.find((s) => s.id === a).v1, 'one|two|three|four');
    assert.equal(all.find((s) => s.id === fresh.id).v1, '|a brand new line||'); pass('the new words go into the new song; the older song is whole');
    assert.equal(await p.evaluate(() => sessionStorage.getItem('swh.blank')), null);
    await p.reload(); await p.waitForTimeout(300); assert.equal((await open(p)).id, fresh.id);
    assert.equal(await p.evaluate(() => SWH.App.song.lyrics.verse1[1]), 'a brand new line'); pass('once it has words it opens again like any song');
    await ctx.close();

    ({ ctx, p, a } = await start());
    await newFree(p); await p.evaluate((id) => SWH.App.openSong(id), a); await p.reload(); await p.waitForTimeout(300);
    assert.equal((await open(p)).id, a); pass('opening an older song from the shelf on purpose still opens it after a reload');
    await newFree(p); const q = await ctx.newPage(); await q.goto(url); await q.waitForSelector('[data-test="continue"]');
    assert.equal((await open(q)).id, a); pass('another tab is not affected');
    await p.evaluate(() => sessionStorage.setItem('swh.blank', '{broken')); await p.reload(); await p.waitForTimeout(400);
    assert.equal((await open(p)).id, a); pass('a damaged note is ignored');
    await p.evaluate((id) => sessionStorage.setItem('swh.blank', JSON.stringify({ id, mode: 'free' })), a); await p.reload(); await p.waitForTimeout(400);
    assert.equal(await p.evaluate(() => SWH.App.song.lyrics.verse1.join('|')), 'one|two|three|four'); pass('a note never replaces a song that is on the shelf');
    await ctx.close();

    ({ ctx, p, a } = await start());
    await newFree(p); await p.evaluate(() => SWH.App.go('room/lyrics')); const first = p.locator('#main input:visible, #main textarea:visible').nth(1);
    const soon = await first.evaluate((el) => new Promise((done) => {
      el.value = 'first words'; el.dispatchEvent(new Event('input', { bubbles: true }));
      setTimeout(() => done(localStorage.getItem('swh.songs.v1').includes('first words')), 60);
    }));
    assert.equal(soon, true); assert.equal(await p.textContent('.tb-save'), 'Saved');
    assert.equal((await songs(p)).find((s) => s.id === a).v1, 'one|two|three|four'); pass('the first words of a new song are on the device at once');
    await ctx.close();

    ({ ctx, p, a } = await start());
    await p.evaluate(() => SWH.App.go('shelf')); await p.waitForSelector('.shelf-view');
    const file = await p.evaluate(() => SWH.Store.exportSongs([SWH.Store.createSong({ title: 'Imported' })]));
    await p.setInputFiles('[data-test="import-file"]', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(file) });
    await p.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('swh.songs.v1'))).length === 2); await p.waitForTimeout(600);
    assert.match(await p.textContent('#toast'), /Imported 1 song\./);
    await p.waitForFunction(() => /stamps? earned/i.test(document.getElementById('toast').textContent), null, { timeout: 9000 }); pass('the answer to an import can be read, and the stamp message follows it');
    await ctx.close();

    ({ ctx, p, a } = await start());
    for (const room of ['house', 'room/lyrics', 'room/melody', 'room/chords']) {
      await p.evaluate((r) => SWH.App.go(r), room); await p.waitForTimeout(250);
      if (!(await p.evaluate((r) => ('room/' + SWH.App.room) === r || SWH.App.view === r, room))) continue; // a guided room that is not open yet
      await p.click('[data-test="tb-rename"]'); await p.fill('[data-test="rename-input"]', 'Named in ' + room.replace('room/', '')); await p.click('[data-test="rename-save"]'); await p.waitForTimeout(700);
      assert.equal((await songs(p))[0].title, 'Named in ' + room.replace('room/', ''));
      assert.equal(await p.textContent('[data-test="tb-rename"]'), 'Named in ' + room.replace('room/', ''));
    }
    pass('the name in the top bar renames the song from the house and the rooms');
    await p.evaluate(() => { SWH.App.commit((s) => { s.title = 'A very long made-up title that goes on and on and on for the whole bar'; }); SWH.App.refreshView(); });
    const box = await p.evaluate(() => { const r = document.querySelector('.tb-title').getBoundingClientRect(); return { h: r.height, over: document.documentElement.scrollWidth > innerWidth }; });
    assert.ok(box.h >= 24 && !box.over, JSON.stringify(box)); pass('a long name stays inside the bar and is big enough to touch');
    await ctx.close();
    for (const [w, hgt] of [[320, 568], [390, 844], [844, 390], [1280, 800]]) {
      ({ ctx, p, a } = await start()); await p.setViewportSize({ width: w, height: hgt });
      await p.evaluate(() => SWH.App.go('room/lyrics')); await p.waitForSelector('[data-test="next-room"]');
      const look = () => p.evaluate(() => { const t = document.getElementById('toast').getBoundingClientRect(), n = document.querySelector('[data-test="next-room"]').getBoundingClientRect(), b = document.getElementById('topbar').getBoundingClientRect();
        return { over: t.right > n.left && t.left < n.right && t.bottom > n.top && t.top < n.bottom, seen: t.bottom <= innerHeight && t.top >= b.bottom, next: n.top < innerHeight && n.bottom > 0 }; });
      await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(150);
      await p.evaluate(() => SWH.UI.toast('Stamp earned: A made-up stamp. A made-up message that is long enough to take two or three lines on a phone.', 'stamp')); await p.waitForTimeout(450);
      let o = await look(); assert.ok(o.next && o.seen && !o.over, w + ' ' + JSON.stringify(o));
      await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400); await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(450);
      o = await look(); assert.ok(o.next && o.seen && !o.over, w + ' after scrolling ' + JSON.stringify(o)); await ctx.close();
    }
    pass('a stamp message never lies on Next, on a phone, sideways or on a computer');
    assert.deepEqual(errors, []); pass('no page errors');
    console.log('ALL ' + n + ' PASS');
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
