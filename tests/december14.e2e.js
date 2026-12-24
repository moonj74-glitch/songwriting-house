/*
 * The December 14 repairs of the public copy together with the later save repairs, in a real browser, with invented
 * songs only. Run: node tests/december14.e2e.js
 */
'use strict';
const path = require('path');
const http = require('http');
const fs = require('fs');
const { pathToFileURL } = require('url');
const assert = require('assert/strict');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const { resolve } = require('../tools/serve.js');
const KEY = 'swh.songs.v1';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let bad = 0, n = 0;
(async () => {
  const server = http.createServer((q, r) => { const f = resolve(q.url); if (!f || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch(process.env.SWH_BROWSER_EXECUTABLE ? { executablePath: process.env.SWH_BROWSER_EXECUTABLE } : {});
  const errors = [];
  const start = async () => {
    const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    const ids = await page.evaluate((k) => {
      const S = Object.values(SWH).find((m) => m && m.createSong);
      const a = S.createSong({ title: 'Open One', mode: 'free' }), b = S.createSong({ title: 'Shelf Two', mode: 'free' });
      localStorage.setItem(k, JSON.stringify({ [a.id]: a, [b.id]: b }));
      localStorage.setItem('swh.profile.v1', JSON.stringify({ tutorialDone: true, welcomed: true, currentSongId: a.id }));
      return [a.id, b.id];
    }, KEY);
    await page.reload(); await page.evaluate(() => { location.hash = '#shelf'; }); await page.waitForSelector('[data-song-id]');
    if (await page.evaluate(() => SWH.App.song.id) !== ids[0]) await page.evaluate((id) => SWH.App.openSong(id), ids[0]);
    return { ctx, page, a: ids[0], b: ids[1] };
  };
  const songs = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const check = async (name, fn) => {
    const at = await start();
    try { await fn(at); n++; console.log('PASS  ' + name); } catch (e) { bad++; console.log('FAIL  ' + name + ': ' + String(e.message).split('\n')[0]); }
    await at.ctx.close();
  };
  try {
    await check('Lyric Workshop: Undo and Redo work, and what they leave is what is saved', async ({ page, a }) => {
      await page.evaluate(() => { location.hash = '#room/lyrics'; });
      const line = page.locator('input[type="text"], textarea').first(); await line.waitFor(); await line.fill('one made-up line'); await line.blur();
      const words = () => page.evaluate(() => JSON.stringify(SWH.App.song.lyrics));
      assert.match(await words(), /one made-up line/);
      await page.click('[data-test="undo"]'); assert.doesNotMatch(await words(), /one made-up line/);
      await page.click('[data-test="redo"]'); assert.match(await words(), /one made-up line/);
      await page.click('[data-test="undo"]'); await page.evaluate(() => SWH.App.flushSave());
      assert.doesNotMatch(JSON.stringify((await songs(page))[a].lyrics), /one made-up line/);
    });
    await check('full storage: a banner stays and offers a backup, then goes once a save works', async ({ page, a }) => {
      await page.evaluate(() => { const real = Storage.prototype.setItem; window.__full = true; Storage.prototype.setItem = function (k, v) { if (window.__full && /songs/.test(k)) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; });
      await page.evaluate(() => { SWH.App.commit((x) => { x.lyrics.verse1[0] = 'written while full'; }); SWH.App.flushSave(); });
      await page.waitForSelector('[data-test="save-banner"]:not([hidden])');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-test="banner-backup"]')]);
      assert.equal(JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).songs[0].lyrics.verse1[0], 'written while full');
      await page.evaluate(() => { window.__full = false; SWH.App.commit((x) => { x.lyrics.verse1[1] = 'and after'; }); SWH.App.flushSave(); });
      await page.waitForSelector('[data-test="save-banner"]', { state: 'hidden' });
      const kept = (await songs(page))[a].lyrics.verse1; assert.deepEqual([kept[0], kept[1]], ['written while full', 'and after']);
    });
    await check('importing the same backup twice adds nothing; a changed song is kept beside the first', async ({ page, a }) => {
      const text = await page.evaluate(() => { const S = Object.values(SWH).find((m) => m && m.exportSongs); return S.exportSongs(SWH.App.lib.list()); });
      await page.evaluate((t) => SWH.App.importBackup(t), text); assert.equal(Object.keys(await songs(page)).length, 2);
      await page.evaluate((id) => { const s = SWH.App.lib.get(id); s.lyrics.verse1[0] = 'newer words'; SWH.App.lib.save(s); }, a);
      await page.evaluate((t) => SWH.App.importBackup(t), text);
      const all = Object.values(await songs(page)); assert.equal(all.length, 3); assert.equal(all.filter((s) => s.lyrics.verse1[0] === 'newer words').length, 1);
    });
    await check('an edit that is still waiting to be stored is never mistaken for the backup of it', async ({ page, a }) => {
      const text = await page.evaluate(() => { const S = Object.values(SWH).find((m) => m && m.exportSongs); return S.exportSongs([SWH.App.lib.get(SWH.App.song.id)]); });
      await page.evaluate(() => { const real = Storage.prototype.setItem; window.__full = true; Storage.prototype.setItem = function (k, v) { if (window.__full && /songs/.test(k)) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; SWH.App.commit((x) => { x.lyrics.verse1[0] = 'only in this tab'; }); SWH.App.flushSave(); });
      await page.evaluate((t) => { window.__full = false; SWH.App.importBackup(t); }, text); await page.evaluate(() => { SWH.App.lib.retryUnsaved(); SWH.App.flushSave(); });
      const all = Object.values(await songs(page)); assert.ok(all.some((s) => s.lyrics.verse1[0] === 'only in this tab')); assert.ok(all.some((s) => /imported/.test(s.title)));
    });
    await check('messages: a press is answered at once, an unread warning comes back, a stamp waits its turn', async ({ page }) => {
      const shown = () => page.evaluate(() => { const t = document.querySelector('.toast.show .toast-msg'); return t ? t.textContent : ''; });
      const say = (msg, kind, press) => page.evaluate(([m, k, p]) => { if (p) document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })); (window.SWH.UI).toast(m, k); }, [msg, kind, press]);
      await page.waitForTimeout(1600); await page.evaluate(() => { document.querySelectorAll('.toast-close').forEach((b) => b.click()); }); await page.waitForTimeout(1600);
      await say('an older warning', 'warn'); await page.waitForTimeout(300);
      await say('a stamp', 'stamp', true); assert.equal(await shown(), 'an older warning');
      await say('Deleted', '', true); assert.equal(await shown(), 'Deleted');
      await page.waitForFunction(() => /an older warning/.test((document.querySelector('.toast.show') || {}).textContent || ''), null, { timeout: 6000 });
      await page.waitForTimeout(1600); await say('another warning', 'warn'); assert.equal(await shown(), 'an older warning', 'with no press, messages take turns');
    });
    await check('a message never takes the taps meant for what is behind it; its close button works', async ({ page }) => {
      await page.waitForTimeout(1600); await page.evaluate(() => { document.querySelectorAll('.toast-close').forEach((b) => b.click()); });
      await page.evaluate(() => window.SWH.UI.toast('Stamp earned: a made-up stamp with a long enough message', 'stamp')); await page.waitForTimeout(400);
      const r = await page.evaluate(() => { const at = (e) => { const b = e.getBoundingClientRect(); return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); }; const m = document.querySelector('.toast .toast-msg'), x = document.querySelector('.toast-close'); return { through: !document.querySelector('.toast').contains(at(m)), close: at(x) === x }; });
      assert.deepEqual(r, { through: true, close: true });
      await page.click('.toast-close'); await page.waitForSelector('.toast.show', { state: 'detached', timeout: 3000 }).catch(() => {}); assert.equal(await page.evaluate(() => !!document.querySelector('.toast.show')), false);
    });
    await check('Tab stays in the top dialog, one Escape closes it, and focus goes back to the button', async ({ page }) => {
      await page.focus('[data-test="tb-options"]'); await page.keyboard.press('Enter'); await page.waitForSelector('[aria-modal="true"]');
      for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); assert.ok(await page.evaluate(() => document.querySelector('[aria-modal="true"]').contains(document.activeElement)), 'focus left the dialog'); }
      await page.keyboard.press('Escape'); await page.waitForSelector('[aria-modal="true"]', { state: 'detached' });
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-test')), 'tb-options');
    });
    await check('the one-file build opens by itself', async ({ ctx }) => {
      const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
      await p.goto(pathToFileURL(path.join(ROOT, 'dist', 'songwriting-house.html')).href); await p.waitForSelector('[data-test="test-sound"]');
    });
    assert.deepEqual(errors, []); console.log('PASS  no page errors');
  } catch (e) { bad++; console.log('FAIL  ' + e.message.split('\n')[0]); } finally { await browser.close(); server.close(); }
  console.log(bad ? 'FAILED ' + bad : 'ALL ' + (n + 1) + ' PASS'); process.exit(bad ? 1 : 0);
})();
