/*
 * Two real browser tabs, full storage, damaged and newer records, through the real screens. Invented songs only.
 * Run: node tests/tabs.e2e.js   (SWH_DIST=<folder> tests another build)
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const { chromium } = require('playwright');
const DIST = path.resolve(process.env.SWH_DIST || path.join(__dirname, '..', 'dist'), 'songwriting-house.html');
const K = 'swh.songs.v1';
let n = 0; const failed = [];
const check = async (name, fn) => { try { const d = await fn(); n++; console.log('PASS  ' + name + (d ? '  (' + d + ')' : '')); } catch (e) { failed.push(name); console.log('FAIL  ' + name + ': ' + String(e.message).split('\n').slice(0, 6).join(' ')); } };
(async () => {
  const server = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(fs.readFileSync(DIST)); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch(process.env.SWH_BROWSER_EXECUTABLE ? { executablePath: process.env.SWH_BROWSER_EXECUTABLE } : {});
  const errors = [];
  /* before: runs in every page before the game starts. extra: added to the stored shelf. */
  async function shelf({ tabs = 1, before, extra, width = 390 } = {}) {
    const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width, height: 844 } });
    const seed = await ctx.newPage(); await seed.goto(url);
    const ids = await seed.evaluate(([k, more]) => {
      const S = SWH.Store, a = S.createSong({ title: 'Song A', mode: 'free' }), b = S.createSong({ title: 'Song B', mode: 'free' });
      a.updatedAt = 2; b.updatedAt = 1;
      localStorage.setItem(k, JSON.stringify(Object.assign({ [a.id]: a, [b.id]: b }, more || {})));
      localStorage.setItem('swh.profile.v1', JSON.stringify({ tutorialDone: true, welcomed: true, currentSongId: a.id }));
      return { a: a.id, b: b.id };
    }, [K, extra]);
    if (before) await ctx.addInitScript(before);
    const pages = [];
    for (let i = 0; i < tabs; i++) {
      const p = i ? await ctx.newPage() : seed; p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
      await p.goto(url + '#shelf'); await p.reload(); await p.waitForSelector('.shelf-view'); pages.push(p);
    }
    return { ctx, pages, ids };
  }
  const songs = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), K);
  const lines = async (p) => Object.values(await songs(p)).map((s) => s && s.lyrics && s.lyrics.verse1[0]);
  /* The player types a line in the Lyric Workshop, with the keyboard. */
  const write = async (p, text) => { await p.evaluate(() => { location.hash = '#lyrics'; }); const box = p.locator('.line-input').first(); await box.waitFor(); await box.click(); await box.fill(''); await box.pressSequentially(text); };
  const toShelf = async (p) => { await p.evaluate(() => { location.hash = '#shelf'; }); await p.waitForSelector('.shelf-view'); };
  const status = (p) => p.locator('.tb-save').textContent();
  // The answer to a press shows at once, even while an older warning is up (1.0.3).
  const toast = (p, re) => p.waitForFunction((src) => [...document.querySelectorAll('.toast')].some((t) => new RegExp(src).test(t.textContent)), re.source, { timeout: 5000 });
  const row = (p, id) => p.locator('[data-song-id="' + id + '"]');
  const saved = (p) => p.waitForFunction(() => /^Saved$/.test(document.querySelector('.tb-save').textContent), null, { timeout: 5000 });
  try {
    await check('two tabs saving as fast as they can: every song is kept', async () => {
      let total = 0, kept = 0;
      for (let round = 0; round < 5; round++) {
        const { ctx, pages } = await shelf({ tabs: 2 });
        await Promise.all(pages.map((p, t) => p.evaluate(async (tab) => {
          const go = Date.now() + 300; while (Date.now() < go) await new Promise((r) => setTimeout(r, 1));
          for (let i = 0; i < 40; i++) { const s = SWH.Store.createSong({ title: 't' + tab + '-' + i }); if (!SWH.App.lib.save(s)) throw new Error('refused'); await new Promise((r) => setTimeout(r, i % 3)); }
        }, t)));
        // Two tabs that save at the same instant settle it between them a moment later; on a busy computer that takes seconds.
        const read = async () => new Set(Object.values(await songs(pages[0])).map((s) => s.title).filter((t) => /^t\d-/.test(t)));
        let titles = await read(); for (let i = 0; i < 40 && titles.size < 80; i++) { await pages[0].waitForTimeout(250); titles = await read(); }
        total += 80; kept += titles.size; await ctx.close();
      }
      assert.equal(kept, total); return kept + ' of ' + total;
    });
    await check('both tabs save and close at once: the next visit has both songs', async () => {
      for (let round = 0; round < 6; round++) {
        const { ctx, pages: [p, q] } = await shelf({ tabs: 2 });
        const at = Date.now() + 250;
        await Promise.all([p, q].map((x, i) => x.evaluate(([t, name]) => { while (Date.now() < t); SWH.App.lib.save(SWH.Store.createSong({ title: name })); }, [at, 'last-' + i])));
        const next = await ctx.newPage(); await Promise.all([p.close(), q.close()]); await next.goto(url + '#shelf'); await next.waitForSelector('.shelf-view');
        const titles = Object.values(await songs(next)).map((s) => s.title); assert.ok(titles.includes('last-0') && titles.includes('last-1'), titles.join()); await ctx.close();
      }
    });
    await check('typing in a tab that was behind, after importing a song: the other tab\'s words are kept beside it', async () => {
      // The first tab never hears the news, like a tab the phone has put to sleep.
      const { ctx, pages: [p, q], ids } = await shelf({ tabs: 2, before: () => { window.addEventListener('storage', (e) => { if (window.__asleep) e.stopImmediatePropagation(); }); } });
      await p.evaluate(() => { window.__asleep = true; });
      await write(q, 'words from the other tab'); await saved(q);
      const file = await p.evaluate(() => SWH.Store.exportSongs([SWH.Store.createSong({ title: 'Imported' })]));
      await p.setInputFiles('[data-test="import-file"]', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(file) }); await toast(p, /Imported 1 song\./);
      await write(p, 'words from this tab'); await saved(p); 
      const all = await lines(p); assert.ok(all.includes('words from the other tab') && all.includes('words from this tab'), all.join('|'));
      assert.equal((await songs(p))[ids.a].lyrics.verse1[0], 'words from this tab'); await ctx.close();
    });
    await check('delete asked about an old version: refused, the newer one is shown, then it can be deleted', async () => {
      const { ctx, pages: [p, q], ids } = await shelf({ tabs: 2 });
      await row(p, ids.b).getByRole('button', { name: 'Delete' }).click(); await p.waitForSelector('[data-test="confirm-ok"]');
      await row(q, ids.b).locator('[data-test="open-song"]').click(); await write(q, 'fresh verse'); await saved(q);
      await p.click('[data-test="confirm-ok"]'); await toast(p, /was changed in another tab, so it was not deleted/);
      assert.ok((await lines(p)).includes('fresh verse'));
      await row(p, ids.b).getByRole('button', { name: 'Delete' }).click(); await p.click('[data-test="confirm-ok"]'); await toast(p, /^Deleted/);
      assert.equal(ids.b in (await songs(p)), false); await q.waitForFunction(() => /Deleted in another tab/.test(document.querySelector('.tb-save').textContent));
      await ctx.close();
    });
    await check('a song deleted elsewhere while being edited: shown as not saved, never put back, and kept only when asked', async () => {
      const { ctx, pages: [p, q], ids } = await shelf({ tabs: 2 });
      await write(p, 'half a line'); await saved(p); await q.waitForTimeout(200);
      await row(q, ids.a).getByRole('button', { name: 'Delete' }).click(); await q.click('[data-test="confirm-ok"]'); await toast(q, /^Deleted/);
      await write(p, 'only in this tab'); await p.waitForTimeout(700); assert.equal(await status(p), 'Deleted in another tab');
      await toShelf(p); assert.match(await row(p, ids.a).locator('[data-test="record-unsaved"]').textContent(), /deleted in another tab.*only in this tab/i);
      const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download all songs' }).click()]);
      assert.match(fs.readFileSync(await dl.path(), 'utf8'), /only in this tab/);
      assert.equal(ids.a in (await songs(p)), false);
      if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT, fullPage: true });
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(wide <= 1, 'page scrolls sideways');
      const button = row(p, ids.a).locator('[data-test="refused-copy"]'); await button.focus(); await p.keyboard.press('Enter'); await toast(p, /Saved your changes as "Song A \(recovered\)"/);
      const now = await songs(p); assert.equal(ids.a in now, false); assert.ok(Object.values(now).some((s) => s.title === 'Song A (recovered)' && s.lyrics.verse1[0] === 'only in this tab'));
      assert.equal(await status(p), 'Saved'); await ctx.close();
    });
    await check('discarding refused changes asks first and leaves storage alone', async () => {
      const { ctx, pages: [p, q], ids } = await shelf({ tabs: 2 });
      await row(q, ids.a).getByRole('button', { name: 'Delete' }).click(); await q.click('[data-test="confirm-ok"]'); await toast(q, /^Deleted/);
      await write(p, 'not wanted'); await p.waitForTimeout(700); await toShelf(p);
      const before = await songs(p); await row(p, ids.a).locator('[data-test="refused-discard"]').click(); await p.click('[data-test="confirm-ok"]');
      await p.waitForFunction((id) => !document.querySelector('[data-song-id="' + id + '"]'), ids.a);
      assert.deepEqual(await songs(p), before); assert.equal(await p.evaluate(() => SWH.App.song.title), 'Song B'); await ctx.close();
    });
    await check('storage full when the game opens: "Not saved", then "Saved" once there is room, without reloading', async () => {
      const { ctx, pages: [p], ids } = await shelf({ before: () => { const real = Storage.prototype.setItem; window.__full = true; Storage.prototype.setItem = function (k, v) { if (window.__full) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; } });
      assert.equal(await status(p), 'Not saved'); await write(p, 'while full'); await p.waitForTimeout(700); assert.equal(await status(p), 'Not saved');
      await toShelf(p); assert.match(await row(p, ids.a).locator('[data-test="record-unsaved"]').textContent(), /would not store/);
      await p.evaluate(() => { window.__full = false; }); await write(p, 'room again'); await saved(p);
      assert.equal((await songs(p))[ids.a].lyrics.verse1[0], 'room again'); await toShelf(p); assert.equal(await p.locator('[data-test="record-unsaved"]').count(), 0); await ctx.close();
    });
    await check('another tab makes room: the waiting words are saved by themselves', async () => {
      const { ctx, pages: [p, q], ids } = await shelf({ tabs: 2 });
      await p.evaluate(() => { const real = Storage.prototype.setItem; window.__full = true; Storage.prototype.setItem = function (k, v) { if (window.__full) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; });
      await write(p, 'waiting words'); await p.waitForTimeout(700); assert.equal(await status(p), 'Not saved'); await p.evaluate(() => { window.__full = false; });
      await row(q, ids.b).getByRole('button', { name: 'Delete' }).click(); await q.click('[data-test="confirm-ok"]'); await saved(p);
      const now = await songs(p); assert.equal(now[ids.a].lyrics.verse1[0], 'waiting words'); assert.equal(ids.b in now, false); await ctx.close();
    });
    await check('a damaged record and a newer version\'s song: shown, backed up, untouched', async () => {
      const future = { schema: 9, id: 'sfuture01', title: 'From the future', later: { x: [1] } };
      const { ctx, pages: [p] } = await shelf({ extra: { sfuture01: future, sbroken1: 'half a song' } });
      assert.equal(await p.locator('[data-test="damaged-note"]').count(), 1); assert.equal(await p.locator('[data-future-song="sfuture01"]').count(), 1);
      await write(p, 'an edit'); await saved(p); const now = await songs(p); assert.deepEqual(now.sfuture01, future); assert.equal(now.sbroken1, 'half a song');
      await toShelf(p); const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download all songs' }).click()]);
      const text = fs.readFileSync(await dl.path(), 'utf8'), file = JSON.parse(text);
      assert.deepEqual(file.songs.find((s) => s.id === 'sfuture01'), future); assert.equal(file.unreadable.sbroken1, 'half a song'); assert.equal(file.formatVersion, 2);
      const fresh = await shelf(); const f = fresh.pages[0];
      await f.setInputFiles('[data-test="import-file"]', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await toast(f, /Imported 2 songs\. 2 could not be read/);
      await fresh.ctx.close(); await ctx.close();
    });
    await check('a first-version save opens and edits in place; an import that loses words says so', async () => {
      const old = { id: 'sold0001', title: 'Old one', lyrics: { verse1: ['old words'] }, melody: {}, chords: { verse: ['C', 'G', 'Am', 'F'] }, tempo: 100, updatedAt: 9 };
      const { ctx, pages: [p] } = await shelf({ extra: { sold0001: old } });
      await row(p, 'sold0001').locator('[data-test="open-song"]').click(); await write(p, 'old words, edited'); await saved(p);
      const now = (await songs(p)).sold0001; assert.equal(now.lyrics.verse1[0], 'old words, edited'); assert.equal(now.tempo, 100); assert.deepEqual(now.chords.verse, ['C', 'G', 'Am', 'F']);
      await toShelf(p); const long = await p.evaluate(() => { const s = SWH.Store.createSong({ title: 'Long lines' }); s.lyrics.verse1[0] = 'x'.repeat(200); return SWH.Store.exportSongs([s]); });
      await p.setInputFiles('[data-test="import-file"]', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(long) }); await toast(p, /"Long lines" did not fit/); await ctx.close();
    });
    await check('large text chosen in one tab is not undone by the other tab saving a song', async () => {
      const { ctx, pages: [p, q] } = await shelf({ tabs: 2 });
      await q.evaluate(() => { SWH.App.profile.settings.textSize = 'large'; SWH.App.saveProfile(); });
      await write(p, 'just typing'); await saved(p);
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('swh.profile.v1')).settings.textSize), 'large'); await ctx.close();
    });
    await check('safety notes are gone a few seconds after the last save', async () => {
      const { ctx, pages: [p] } = await shelf(); await write(p, 'tidy'); await saved(p);
      const count = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('swh.songs.note.')).length);
      assert.equal(await count(), 1); await p.waitForTimeout(4200); assert.equal(await count(), 0); await ctx.close();
    });
    await check('no page errors', async () => assert.deepEqual(errors, []));
    console.log(failed.length ? 'FAILED ' + failed.length + ': ' + failed.join(' | ') : 'ALL ' + n + ' PASS');
  } finally { await browser.close(); server.close(); }
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('CRASH', e.message); process.exit(1); });
