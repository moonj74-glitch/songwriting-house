/*
 * Draft protection in a real browser, with invented songs only. Run: node tests/drafts.e2e.js
 * Covers a song deleted or upgraded in another tab while it has unsaved edits, and full storage.
 */
'use strict';
const path = require('path');
const http = require('http');
const fs = require('fs');
const assert = require('assert/strict');
const { chromium } = require('playwright');
const { resolve } = require('../tools/serve.js');
const KEY = 'swh.songs.v1';
let n = 0;
const pass = (name) => { n++; console.log('PASS  ' + name); };
(async () => {
  const server = http.createServer((q, r) => { const f = resolve(q.url); if (!f || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(fs.readFileSync(f)); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch(process.env.SWH_BROWSER_EXECUTABLE ? { executablePath: process.env.SWH_BROWSER_EXECUTABLE } : {});
  const errors = [];
  // Two finished, invented songs; "Open One" is the current one.
  const start = async () => {
    const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    const ids = await page.evaluate((k) => {
      const S = SWH.Store || SWH.Songs || Object.values(SWH).find((m) => m && m.createSong);
      const a = S.createSong({ title: 'Open One', mode: 'free' }), b = S.createSong({ title: 'Shelf Two', mode: 'free' });
      localStorage.setItem(k, JSON.stringify({ [a.id]: a, [b.id]: b }));
      localStorage.setItem('swh.profile.v1', JSON.stringify({ tutorialDone: true, welcomed: true, currentSongId: a.id }));
      return [a.id, b.id];
    }, KEY);
    await page.reload(); await page.evaluate(() => { location.hash = '#shelf'; }); await page.waitForSelector('[data-song-id]');
    if (await page.evaluate(() => SWH.App.song.id) !== ids[0]) await page.evaluate((id) => SWH.App.openSong(id), ids[0]);
    return { ctx, page, a: ids[0], b: ids[1] };
  };
  const map = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const type = (page, text) => page.evaluate((t) => { SWH.App.song.lyrics.verse1[0] = t; SWH.App.song.updatedAt = Date.now(); SWH.App.dirty = true; }, text);
  const outside = (page, fn, arg) => page.evaluate(([k, src, x]) => { const m = JSON.parse(localStorage.getItem(k)); new Function('m', 'x', src)(m, x); localStorage.setItem(k, JSON.stringify(m)); }, [KEY, fn, arg]);
  const openTwo = (page, b) => page.click('[data-song-id="' + b + '"] [data-test="open-song"]');
  try {
    // 1. Deleted elsewhere, then the player opens another song.
    let { ctx, page, a, b } = await start();
    await type(page, 'words nobody else has'); await outside(page, 'delete m[x]', a);
    await openTwo(page, b); await page.waitForSelector('.modal--draft');
    assert.equal(await page.evaluate(() => SWH.App.song.lyrics.verse1[0]), 'words nobody else has');
    pass('a rejected draft stays open and asks before switching');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-test="draft-backup"]')]);
    const saved = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert.equal(saved.songs[0].lyrics.verse1[0], 'words nobody else has');
    assert.equal(await page.locator('.modal--draft').count(), 1);
    pass('the backup holds the draft and the question stays open');
    await page.click('[data-test="draft-stay"]');
    assert.equal(await page.evaluate(() => SWH.App.song.id), a); assert.equal(Object.keys(await map(page)).length, 1);
    pass('staying changes nothing');
    await openTwo(page, b); await page.click('[data-test="draft-copy"]');
    await page.waitForFunction((id) => SWH.App.song.id === id, b);
    const all = Object.values(await map(page));
    const copy = all.find((s) => s.lyrics.verse1[0] === 'words nobody else has');
    assert.ok(copy && copy.id !== a && /recovered/.test(copy.title)); assert.equal(all.length, 2);
    pass('saving as a new song keeps the words and then switches');
    await ctx.close();
    // 2. Discard is a deliberate choice, and only then is the draft dropped.
    ({ ctx, page, a, b } = await start());
    await type(page, 'throwaway'); await outside(page, 'delete m[x]', a);
    await openTwo(page, b); await page.click('[data-test="draft-discard"]'); await page.waitForFunction((id) => SWH.App.song.id === id, b);
    assert.deepEqual(Object.keys(await map(page)), [b]);
    pass('discard drops the draft without bringing the deleted song back');
    await ctx.close();
    // 3. Upgraded by a newer version elsewhere.
    ({ ctx, page, a, b } = await start());
    await type(page, 'older editor words'); await outside(page, 'm[x].schema = 99; m[x].newThing = { keep: 1 };', a);
    const before = JSON.stringify((await map(page))[a]);
    await page.click('[data-test="shelf-new"]'); await page.click('[data-test="new-free"]'); await page.waitForSelector('.modal--draft');
    assert.match(await page.locator('.modal--draft').innerText(), /newer version/);
    await page.click('[data-test="draft-copy"]'); await page.waitForFunction((id) => SWH.App.song.id !== id, a);
    const after = await map(page);
    assert.equal(JSON.stringify(after[a]), before);
    assert.ok(Object.values(after).some((s) => s.lyrics.verse1[0] === 'older editor words'));
    pass('a newer version\'s record is untouched and the draft is kept as its own song');
    await ctx.close();
    // 4. Closing the tab while a draft is rejected asks first; a clean song does not.
    ({ ctx, page, a, b } = await start());
    let asked = 0; page.on('dialog', async (d) => { asked++; await d.accept(); });
    await page.reload(); await page.waitForSelector('[data-song-id]'); assert.equal(asked, 0);
    await page.click('[data-song-id="' + a + '"]'); await page.evaluate((id) => SWH.App.openSong(id), a);
    await type(page, 'about to be lost'); await outside(page, 'delete m[x]', a); await page.reload(); assert.equal(asked, 1);
    pass('leaving the page asks only when work would be lost');
    await ctx.close();
    // 5. Full storage: switching away and back is honest, and the work is saved once there is room.
    ({ ctx, page, a, b } = await start());
    await page.evaluate(() => { const real = Storage.prototype.setItem; window.__full = true; Storage.prototype.setItem = function (k, v) { if (window.__full && /songs/.test(k)) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; });
    await type(page, 'written while full'); await openTwo(page, b); await page.waitForFunction((id) => SWH.App.song.id === id, b);
    await page.evaluate((id) => SWH.App.openSong(id), a);
    assert.equal(await page.evaluate(() => SWH.App.song.lyrics.verse1[0]), 'written while full');
    assert.equal(await page.evaluate(() => SWH.App.dirty), true);
    pass('full storage: the edit is still there and is not called saved');
    await page.evaluate(() => { window.__full = false; SWH.App.flushSave(); });
    assert.equal((await map(page))[a].lyrics.verse1[0], 'written while full');
    pass('full storage: saved once there is room');
    await ctx.close();
    assert.deepEqual(errors, []); pass('no page errors');
    console.log('ALL ' + n + ' PASS');
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
