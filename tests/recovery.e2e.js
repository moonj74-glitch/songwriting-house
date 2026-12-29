'use strict';
// node tests/recovery.e2e.js   (Playwright, Linux Chromium; invented data only)
const { chromium } = require('playwright'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const srv = require('node:http').createServer((req, res) => {
  const f = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (!/^(index\.html|sw\.js|js\/[\w-]+\.js|css\/style\.css)$/.test(f)) return res.writeHead(404).end();
  res.setHeader('Content-Type', f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(fs.readFileSync(path.join(__dirname, '..', f)));
});
let url, browser, pass = 0, fail = 0;
const opts = { executablePath: process.env.SWH_BROWSER_EXECUTABLE || chromium.executablePath() };
async function seed(p) {
  await p.goto(url);
  await p.evaluate(() => {
    const a = SWH.Store.createSong({ mode: 'free', title: 'Quartz' });
    a.id = 'testA'; a.lyrics.verse1[0] = 'Old';
    const b = SWH.Store.createSong({ mode: 'free', title: 'Zinc' }); b.id = 'testB';
    localStorage['swh.songs.v1'] = JSON.stringify({ testA: a, testB: b });
    localStorage['swh.profile.v1'] = JSON.stringify({ welcomed: true, tutorialDone: true, currentSongId: a.id });
  });
}
async function check(name, fn, mode = 'lyrics') {
  let ctx;
  try {
    const errors = [];
    if (mode === 'kill') await fn();
    else {
      ctx = await browser.newContext();
      const p = await ctx.newPage(); p.setDefaultTimeout(3500);
      p.on('pageerror', e => errors.push(e.message));
      if (mode === 'temp') {
        await p.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw Error('blocked'); } }));
        await p.goto(url);
        await p.evaluate(() => { SWH.App.newSong('guided'); SWH.App.go('lyrics'); });
      } else { await seed(p); await p.goto(url + '?seeded#' + mode); }
      await fn(p);
    }
    assert.deepEqual(errors, []); console.log('PASS', name); pass++;
  } catch (e) { fail++; console.log('FAIL', name, e.message.slice(0, 260)); }
  finally { if (ctx) await ctx.close(); }
}
const line = '#line-verse1-0';
const shelf = p => p.evaluate(() => JSON.parse(localStorage['swh.songs.v1']));
async function recover(p, before, word = 'Tin kite hal') {
  assert.deepEqual(await shelf(p), before);
  await p.click('[data-test=recover-copy]', { timeout: 3000 });
  const after = await shelf(p);
  assert.equal(Object.keys(after).length, 3);
  for (const id of Object.keys(before)) assert.deepEqual(after[id], before[id]);
  assert.equal(Object.values(after).find(s => !before[s.id]).lyrics.verse1[0], word);
}
async function kill(wait = 0) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swh-kill-'));
  const launch = () => chromium.launchPersistentContext(dir, opts);
  let ctx = await launch();
  try {
    await seed(ctx.pages()[0]); await ctx.close(); // persist only the baseline
    ctx = await launch();
    const p = ctx.pages()[0]; await p.goto(url + '#lyrics');
    const before = await shelf(p);
    const cdp = await ctx.browser().newBrowserCDPSession();
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
    const pid = processInfo.find(x => x.type === 'browser').id;
    assert.ok(pid > 1); // our own browser: the id comes from its own debugging line
    if (process.platform === 'linux') assert.ok(fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').split('\0').includes('--user-data-dir=' + dir));
    await p.click(line); await p.keyboard.press('Control+a');
    const closed = ctx.waitForEvent('close', { timeout: 6000 });
    const start = performance.now();
    await p.keyboard.insertText('Tin kite hal');
    if (wait) await p.waitForTimeout(wait);
    process.kill(pid, 'SIGKILL');
    console.log('SIGKILL from input start (ms)', (performance.now() - start).toFixed(1));
    await closed;
    ctx = await launch();
    const q = ctx.pages()[0]; await q.goto(url);
    await q.waitForTimeout(500);
    // "Saved" on the screen comes seconds before the browser has it on the disk: either it got there, or it is offered back.
    if (wait && JSON.stringify(await shelf(q)) !== JSON.stringify(before)) assert.ok(JSON.stringify(await shelf(q)).includes('Tin kite hal'));
    else await recover(q, before);
  } finally { await ctx.close(); }
}
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  url = 'http://127.0.0.1:' + srv.address().port + '/';
  browser = await chromium.launch(opts); console.log(browser.version());
  await check('browser kill', () => kill(), 'kill');
  await check('browser kill two seconds after the save', () => kill(2000), 'kill');
  // What was saved a moment ago is still held as a second copy: opening again must not offer it back when nothing was lost.
  for (const [what, act] of [
    ['deleted', p => p.evaluate(() => { const a = SWH.App, id = a.song.id; a.song = null; return a.lib.remove(id, a.lib.peek(id)); })],
    ['put on the shelf', p => p.evaluate(() => { SWH.App.saveToShelf(); })],
    ['typed in again and saved', async p => { await p.keyboard.type('f'); await p.waitForTimeout(1200); }]
  ]) await check('no false offer after a song is ' + what, async p => {
    await p.click(line); await p.keyboard.press('Control+a'); await p.keyboard.type('Tin kite hal'); await p.waitForTimeout(1500);
    await act(p); await p.waitForTimeout(300); const before = await shelf(p);
    await p.goto('about:blank'); await p.goto(url + '?again'); await p.waitForTimeout(900);
    assert.equal(await p.locator('[data-test=recover-copy]').count(), 0); assert.deepEqual(await shelf(p), before);
  });
  // The same from a second tab: the first tab's copies are out of date once the song is changed or deleted there.
  const lib = f => p => p.evaluate(f);
  for (const [what, act] of [
    ['deleted', lib(() => { const l = SWH.App.lib; return l.remove('testA', l.peek('testA')); })],
    ['saved again', lib(() => { SWH.App.openSong('testA'); SWH.App.commit(s => { s.lyrics.verse1[0] = 'From tab two'; }); return SWH.App.flushSave(); })],
    ['only looked at', lib(() => true)]
  ]) await check('no false offer after a second tab has ' + what + ' the song', async p => {
    const p2 = await p.context().newPage(); await p2.goto(url); await p2.waitForTimeout(500);
    await p.bringToFront(); await p.click(line); await p.keyboard.press('Control+a'); await p.keyboard.type('Tin kite hal'); await p.waitForTimeout(900);
    await p2.waitForTimeout(200); assert.equal(await act(p2), true); await p2.waitForTimeout(300);
    const p3 = await p.context().newPage(); await p3.goto(url); await p3.waitForTimeout(700); // both tabs still open
    assert.equal(await p3.locator('[data-test=recover-copy]').count(), 0, 'both open');
    await p.close(); await p2.close(); await p3.goto(url + '?again'); await p3.waitForTimeout(900);
    assert.equal(await p3.locator('[data-test=recover-copy]').count(), 0, 'both closed');
    await p3.close();
  });
  await check('Quick Start words that could not be kept are not closed away', async p => {
    await p.evaluate(() => {
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k.startsWith('swh.pending')) throw new DOMException('full', 'QuotaExceededError'); real.call(this, k, v); };
      const a = SWH.App; a.newSong('free'); a.flushSave(); a.showQuickStart();
    });
    await p.locator('[data-test^=quick-topic-]').first().click(); await p.click('[data-test=quick-next]');
    await p.fill('[data-test=quick-verse]', 'Cloud oven'); await p.click('[data-test=quick-close]');
    assert.equal(await p.inputValue('[data-test=quick-verse]'), 'Cloud oven');
    await p.keyboard.press('Escape'); assert.equal(await p.inputValue('[data-test=quick-verse]'), 'Cloud oven');
    await p.getByRole('button', { name: 'Discard draft' }).click(); assert.equal(await p.locator('[data-test=quick-verse]').count(), 0);
  });
  // A tab that is closed and opened again at once: the old tab's lock can outlive it by a moment.
  for (const [what, ms, want] of [['let go a moment later', 1500, 1], ['still held', 60000, 0]]) await check('work hidden by a lock ' + what, async p => {
    const p2 = await p.context().newPage(); await p2.goto(url);
    await p2.evaluate(ms => new Promise(ok => { const s = SWH.Store.cloneSong(SWH.App.lib.peek('testA')); s.lyrics.verse1[0] = 'Not saved yet';
      const key = 'swh.pending.v1.gone.1'; localStorage[key] = JSON.stringify({ key, owner: 'gone', song: s });
      navigator.locks.request('swh.pending.v1.gone', () => { ok(); return new Promise(r => setTimeout(r, ms)); }); }), ms);
    const p3 = await p.context().newPage(); await p3.goto(url); await p3.waitForTimeout(700);
    assert.equal(await p3.locator('[data-test=recover-copy]').count(), 0, 'not while it is held');
    await p3.waitForTimeout(3600); assert.equal(await p3.locator('[data-test=recover-copy]').count(), want);
    if (want) { await p3.getByText('Later', { exact: true }).click(); await p3.waitForTimeout(3600); assert.equal(await p3.locator('[data-test=recover-copy]').count(), 0, 'asked once'); }
    await p2.close(); await p3.close();
  });
  await check('first input before zero timer', async p => {
    const before = await shelf(p);
    const state = await p.evaluate(() => {
      const a = SWH.App;
      a.newSong('free'); a.refreshView();
      const el = document.querySelector('#line-verse1-0');
      el.value = 'First ink'; el.dispatchEvent(new Event('input'));
      return [JSON.parse(localStorage['swh.songs.v1']), Object.values(localStorage)
        .some(t => { try { return JSON.parse(t).song?.lyrics?.verse1[0] === 'First ink'; } catch { return false; } })];
    });
    assert.deepEqual(state, [before, true]);
  });
  await check('failed shelf write and fresh recovery', async p => {
    const before = await shelf(p);
    await p.evaluate(() => {
      const old = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k,v) { if (k === 'swh.songs.v1') throw Error('full'); old.call(this,k,v); };
    });
    await p.fill(line, 'Still waiting');
    await p.waitForFunction(() => SWH.App.saveState === 'error');
    p.on('dialog', d => d.accept());
    await p.reload(); await recover(p, before, 'Still waiting');
  });
  await check('clean save retires checkpoint', async p => {
    await p.fill(line, 'Fresh ink');
    await p.waitForFunction(() => SWH.App.saveState === 'saved');
    await p.reload();
    assert.equal(await p.inputValue(line), 'Fresh ink');
    assert.equal(await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('swh.pending.'))), false);
    await p.waitForTimeout(350);
    assert.equal(await p.locator('[data-test=recover-copy]').count(), 0);
  });
  await check('same-task snapshot', async p => {
    const before = await shelf(p);
    const items = await p.locator(line).evaluate(el => {
      el.value = 'Tin kite hal'; el.dispatchEvent(new Event('input', { bubbles: true }));
      return Object.entries(localStorage).map(([name, value]) => ({ name, value }));
    });
    const c = await browser.newContext({ storageState: { cookies: [], origins: [{ origin: new URL(url).origin, localStorage: items }] } });
    try {
      const q = await c.newPage(); await q.goto(url); await recover(q, before);
      await q.reload(); assert.equal(await q.locator('[data-test=recover-copy]').count(), 0);
    } finally { await c.close(); }
  });
  await check('undo and redo', async p => {
    assert.deepEqual(await p.locator(line).evaluate(el => {
      const read = () => JSON.parse(localStorage[Object.keys(localStorage).find(k => k.startsWith('swh.pending.v1.'))] || 'null')?.song.lyrics.verse1[0];
      el.value = 'Lime'; el.dispatchEvent(new Event('input')); const a = read();
      SWH.App.undo(); const b = read(); SWH.App.redo(); return [a, b, read()];
    }), ['Lime', 'Old', 'Lime']);
  });
  await check('Quick Start resume', async p => {
    await p.evaluate(() => {
      const a = SWH.App; a.openSong('testB');
      a.commit(s => { s.arrangement = ['intro','chorus','verse1','outro']; });
      a.flushSave(); a.showQuickStart();
    });
    await p.locator('[data-test^=quick-topic-]').first().click();
    await p.click('[data-test=quick-next]');
    await p.fill('[data-test=quick-verse]', 'Cloud oven');
    await p.fill('[data-test=quick-chorus]', 'Quartz rain');
    await p.click('[data-test=quick-next]'); const before = await shelf(p);
    await p.reload(); await p.click('[data-test=resume-quick]');
    await p.click('[data-test=quick-back]');
    assert.equal(await p.inputValue('[data-test=quick-verse]'), 'Cloud oven');
    assert.equal(await p.inputValue('[data-test=quick-chorus]'), 'Quartz rain');
    await p.click('[data-test=quick-next]');
    await p.click('[data-test=quick-recipe-0]');
    await p.click('[data-test=quick-next]'); await p.click('[data-test=quick-next]');
    await p.waitForSelector('[data-test=quick-shape-kept]');
    assert.deepEqual(await shelf(p), before);
    await p.click('[data-test=quick-next]'); await p.click('[data-test=quick-finish]');
    const after = await shelf(p);
    assert.deepEqual(after.testB, before.testB);
    const fresh = Object.values(after).find(s => !before[s.id]);
    assert.equal(fresh.lyrics.chorus[0], 'Quartz rain');
    assert.deepEqual(fresh.arrangement, before.testB.arrangement);
    assert.equal(await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('swh.pending.') && JSON.parse(localStorage[k]).quick)), false);
  }, 'house');
  await check('rename after failed write and remote deletion', async p => {
    await p.evaluate(() => {
      const app = SWH.App, old = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k,v) { if (k === 'swh.songs.v1') throw Error('full'); old.call(this,k,v); };
      app.commit(s => { s.lyrics.verse1[0] = 'Retain me'; }); app.flushSave();
      app.openSong('testB'); app.go('shelf');
    });
    await p.click('[data-song-id=testA] [data-test=rename-song]');
    await p.evaluate(() => {
      const m = JSON.parse(localStorage['swh.songs.v1']); delete m.testA;
      localStorage['swh.songs.v1'] = JSON.stringify(m);
    });
    await p.getByText('Save title', { exact: true }).click();
    assert.equal(await p.evaluate(() => SWH.App.lib.get('testA')?.lyrics.verse1[0]), 'Retain me');
  });
  await check('temporary departure warning', async p => {
    await p.fill(line, 'Temporary');
    await p.click(line);
    await p.evaluate(() => SWH.App.flushSave());
    let warnings = 0;
    p.on('dialog', async d => { if (d.type() === 'beforeunload') warnings++; await d.accept(); });
    await p.reload(); assert.equal(warnings, 1);
  }, 'temp');
  await check('honest temporary messages', async p => {
    await p.evaluate(() => {
      const a = SWH.App; a.song.mode = 'free'; a.saveToShelf(); a.go('studio');
    });
    await p.waitForSelector('[data-test=studio-save]');
    assert.doesNotMatch(await p.innerText('#main'), /keeps saving as you work|autosaves on this device/);
    assert.doesNotMatch(await p.evaluate(() => SWH.Stamps.byId('shelf').msg), /on this device/i);
    assert.ok(await p.isVisible('[data-test=save-banner]'));
  }, 'temp');
  await check('the pending copy never takes the room the song needs', async p => {
    const r = await p.evaluate(() => {
      const real = window.__real = Storage.prototype.setItem;
      const size = (but) => Object.keys(localStorage).filter(k => k !== but).reduce((n, k) => n + k.length + localStorage[k].length, 0);
      const limit = size() + 600; // room for the longer line, not for a second copy of the song beside it
      Storage.prototype.setItem = function (k, v) { if (size(k) + k.length + v.length > limit) throw new DOMException('full', 'QuotaExceededError'); real.call(this, k, v); };
      SWH.App.commit(x => { x.lyrics.verse1[0] = 'A line that fits'; });
      const ok = SWH.App.flushSave();
      return { ok, line: JSON.parse(localStorage['swh.songs.v1']).testA.lyrics.verse1[0], state: SWH.App.saveState, left: Object.keys(localStorage).filter(k => k.startsWith('swh.pending')).length };
    });
    assert.deepEqual(r, { ok: true, line: 'A line that fits', state: 'saved', left: 0 });
    const s = await p.evaluate(() => { // a pending copy that fits at the moment of typing, and then nothing more does
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === 'swh.songs.v1' && Object.keys(localStorage).some(x => x.startsWith('swh.pending'))) throw new DOMException('full', 'QuotaExceededError'); real.call(this, k, v); };
      SWH.App.commit(x => { x.lyrics.verse1[0] = 'Second line'; }); const ok = SWH.App.flushSave(); return { ok, line: JSON.parse(localStorage['swh.songs.v1']).testA.lyrics.verse1[0] };
    });
    assert.deepEqual(s, { ok: true, line: 'Second line' });
    const q = await p.evaluate(() => { // an open Quick Start draft steps aside too, and comes back
      Storage.prototype.setItem = window.__real; const j = SWH.App.journal; j.save('quick:x', SWH.App.song, { words: 'draft' });
      const n = () => Object.keys(localStorage).filter(k => k.startsWith('swh.pending') && localStorage[k].includes('draft')).length;
      const before = n(), back = j.stepAside(), aside = n(); back(true); return [before, aside, n()];
    });
    assert.deepEqual(q, [1, 0, 1]);
  });
  await check('safe and saved are said only when they are true', async p => {
    const said = () => p.evaluate(() => {
      const A = SWH.App, box = document.createElement('div'); A.renderTitle(box);
      A.promptNewSong(); const ask = document.querySelector('[aria-modal=true]').innerText;
      document.querySelector('[aria-modal=true] .btn').click();
      return { kept: A.kept(), title: box.textContent, ask, tip: A.mapleTips()[1] };
    });
    let r = await said();
    assert.equal(r.kept, true); assert.match(r.ask, /stays safe on the Song Shelf/); assert.match(r.title, /saved in this browser/); assert.match(r.tip, /saves on this device/);
    await p.evaluate(() => {
      Storage.prototype.setItem = function () { throw Error('full'); };
      SWH.App.commit(x => { x.lyrics.verse1[0] = 'Not kept'; }); SWH.App.flushSave();
    });
    r = await said();
    assert.equal(r.kept, false); assert.doesNotMatch(r.ask, /safe/); assert.match(r.ask, /not saved yet/);
  });
  await check('tempo and mixer input', async p => {
    assert.deepEqual(await p.evaluate(() => {
      for (const [id, v] of [['tempo', 138], ['mix-lead', 0.15]]) {
        const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input'));
      }
      return [SWH.App.song.tempo, SWH.App.song.mix.lead];
    }), [138, 0.15]);
    await p.reload();
    const stored = (await shelf(p)).testA;
    assert.deepEqual([stored.tempo, stored.mix.lead], [138, 0.15]);
  }, 'studio');
  await check('profile retry', async p => {
    await p.evaluate(() => {
      const old = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k,v) { if (k === 'swh.profile.v1') throw Error('full'); old.call(this,k,v); };
      SWH.App.openSong('testB'); Storage.prototype.setItem = old;
    });
    await p.waitForFunction(() => JSON.parse(localStorage['swh.profile.v1']).currentSongId === 'testB');
  });
  await check('large backup split and parse', async p => {
    const sizes = await p.evaluate(() => {
      const a = SWH.App, s = SWH.Store.createSong(), parts = [];
      s.scraps = Array(30).fill('雪'.repeat(90));
      a.lib.allForExport = () => Array.from({ length: 300 }, (_,i) => ({ ...s, id: 'fake' + i }));
      SWH.UI.downloadText = (n,t) => parts.push(t);
      [...document.querySelectorAll('button')].find(b => b.textContent === 'Download all songs').click();
      document.querySelectorAll('[data-test=backup-part]').forEach(b => b.click());
      const ids = parts.flatMap(t => SWH.Store.importText(t).songs.map(x => x.id));
      return [new Set(ids).size, ids.length, Math.max(...parts.map(t => new Blob([t]).size))];
    });
    assert.deepEqual(sizes.slice(0,2), [300,300]); assert.ok(sizes[2] <= 2097152, String(sizes));
  }, 'shelf');
  await check('offline reload', async p => {
    await p.goto(url + '?offline-test#lyrics'); await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await p.reload(); await p.context().setOffline(true); await p.fill(line, 'Offline zinc'); await p.reload();
    assert.equal(await p.inputValue(line), 'Offline zinc');
  });
  console.log({ pass, fail }); process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => { if (browser) await browser.close(); srv.close(); });
