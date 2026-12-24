/*
 * End-to-end browser test for Songwriting House.
 * Walks the full v0.1 verification list in headless Chromium, then repeats
 * layout checks under iPhone emulation (simulated: Chromium, not real Safari).
 *
 * Run: node tests/e2e.js [--shots <dir>] [--only desktop|features|quick|safety|regressions|iphone]
 * Needs: the `playwright` package with Chromium available.
 */
'use strict';
const path = require('path');
const fs = require('fs');
const http = require('http');
const assert = require('assert/strict');
const { chromium, devices } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const shotsArg = process.argv.indexOf('--shots');
const SHOTS = shotsArg > -1 ? path.resolve(process.argv[shotsArg + 1]) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const onlyArg = process.argv.indexOf('--only');
const ONLY = onlyArg > -1 ? process.argv[onlyArg + 1] : null;
const results = [];
const browsers = [];
function pass(name, detail) { results.push({ ok: true, name, detail }); console.log('PASS  ' + name + (detail ? '  (' + detail + ')' : '')); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
      const file = path.join(ROOT, rel);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function shot(page, name, opts) {
  if (SHOTS) await page.screenshot(Object.assign({ path: path.join(SHOTS, name + '.png') }, opts || {}));
}
async function noOverflow(page, label) {
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  assert.ok(o.sw <= o.w + 1, label + ': page scrolls sideways (' + o.sw + ' > ' + o.w + ')');
}
/* Wait for a guide to say something matching re; on failure, show what every guide says. */
async function guideSays(page, who, re) {
  try { await page.waitForFunction(([w, src]) => { const e = document.querySelector('.guide--' + w + ' .guide-text'); return e && new RegExp(src).test(e.textContent); }, [who, re.source], { timeout: 5000 }); }
  catch (e) { throw new Error(who + ' never said ' + re + ' at ' + page.url() + '; guides: ' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.guide')].map((g) => g.className + ': ' + g.querySelector('.guide-text').textContent)))); }
}
async function closeModals(page) {
  while (await page.locator('.modal-overlay').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(80); }
}
const songState = (page) => page.evaluate(() => JSON.parse(JSON.stringify(SWH.App.song)));
const fingerprint = (page) => page.evaluate(async () => {
  const s = SWH.App.song;
  const buf = await SWH.Audio.renderOffline(SWH.Music.renderSong(s), { tempo: s.tempo, sampleRate: 16000 });
  const a = SWH.Audio.analyze(buf, 0.25);
  return { rms: a.rms, peak: a.peak, duration: a.duration, windows: a.windows };
});

async function desktopRun(base) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  browsers.push(browser);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  // 1. Enter the house
  await page.goto(base + '/index.html');
  await page.click('[data-test="step-inside"]');
  for (let i = 0; i < 3; i++) await page.click('[data-test="welcome-next"]');
  await page.fill('[data-test="welcome-title"]', 'Porch Light');
  await page.click('[data-test="welcome-next"]');
  await page.waitForSelector('.house-wrap');
  assert.equal(await page.locator('.room-door.is-next').getAttribute('data-room'), 'lyrics');
  assert.equal(await page.locator('.room-door--melody').evaluate((b) => b.classList.contains('is-locked')), true);
  await shot(page, 'desktop-1-house');
  pass('1. Enter the house', 'welcome, title "Porch Light", Lyric Workshop glowing, later rooms locked');

  // 2. Write lyrics
  await page.click('.room-door--lyrics');
  await page.click('[data-topic="home"]');
  await page.fill('#line-verse1-0', 'The porch light burns at night');
  await page.fill('#line-verse1-1', 'Moths are dancing in the blue');
  await page.fill('#line-verse1-2', 'I can hear the kitchen light');
  await page.click('.chip >> text=floorboards');
  const v3 = await page.inputValue('#line-verse1-2');
  assert.match(v3, /floorboards/, 'spark word inserted');
  await page.fill('#line-verse1-2', 'Floorboards creak beneath my feet');
  await page.locator('.line-row').nth(0).locator('button', { hasText: 'Rhythm' }).click();
  await page.click('[data-test="rhythm-play"]');
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() => SWH.Audio.stats.lastKinds.tick > 0), 'rhythm ticks scheduled');
  const syl = await page.locator('.line-row').nth(0).locator('.syl').textContent();
  assert.equal(syl.trim(), '≈6 syl');
  await page.click('[data-section="chorus"]');
  await page.fill('#line-chorus-0', 'Leave the light on');
  await page.fill('#line-chorus-1', 'Leave the light on for me');
  await page.fill('#line-chorus-2', 'When the road gets long and gray');
  await page.fill('#line-chorus-3', 'I will find my way');
  const tags = await page.locator('.rhyme-tag').allTextContents();
  assert.deepEqual(tags.map((t) => t.trim()), ['', '', 'C', 'C'], 'gray/way rhyme detected');
  await page.click('[data-section="verse2"]');
  await page.fill('#line-verse2-0', 'Now the porch is painted red');
  await shot(page, 'desktop-2-lyrics', { fullPage: true });
  pass('2. Write lyrics', 'topic, spark word, verse 1, chorus, verse 2; syllables + rhyme map + rhythm playback');

  // 3. Create a melody
  await page.click('[data-test="next-room"]');
  await page.waitForSelector('.roll');
  const place = (step, deg) => page.click(`[data-act="place"][data-step="${step}"][data-deg="${deg}"]`);
  await page.click('.brush[data-len="2"]');
  await place(0, 4); await place(2, 4); await place(4, 5);
  await page.click('.brush[data-len="1"]');
  await place(6, 4); await place(7, 2);
  // select the third note, raise it and lengthen the last one
  await page.click('.note[data-idx="2"]');
  await page.click('[data-test="note-up"]');
  let st = await songState(page);
  assert.equal(st.melody.verse[0][2].p, 6, 'pitch raised');
  await page.click('.note[data-idx="4"]');
  await page.click('[data-test="note-longer"]');
  st = await songState(page);
  assert.deepEqual(st.melody.verse[0][4], { s: 7, l: 1, p: 2 }, 'blocked at bar line, unchanged');
  await page.click('[data-test="note-delete"]');
  await page.click('.brush[data-len="2"]');
  await place(6, 2);
  await page.click('.bar-tab[data-bar="1"]');
  await page.click('.brush[data-len="8"]');
  await place(0, 7);
  await page.click('.bar-tab[data-bar="2"]');
  await page.click('.tool-row button >> text=Copy bar 2 here');
  await page.click('[data-test="play-melody"]');
  await page.waitForSelector('.cell.playing', { timeout: 3000 });
  assert.ok(await page.evaluate(() => SWH.Audio.stats.lastKinds.lead >= 5));
  await page.click('[data-test="stop"]');
  // Pip's example
  await page.click('[data-test="demo-open"]');
  await page.waitForSelector('.roll.is-demo');
  await page.waitForSelector('.note.sounding', { timeout: 3000 });
  await shot(page, 'desktop-3-melody-example', { fullPage: true });
  await page.click('[data-test="demo-close"]');
  await page.click('[data-test="sec-chorus"]');
  await page.click('.brush[data-len="4"]');
  await place(0, 7); await place(4, 9);
  st = await songState(page);
  assert.equal(SumNotes(st.melody.verse), 6); // the step-6 note replaced the one already there
  assert.equal(SumNotes(st.melody.chorus), 2);
  await shot(page, 'desktop-3-melody', { fullPage: true });
  pass('3. Create a melody', 'notes placed, pitch + length edited, bar copied, playback with playhead, Pip example played');

  // 4. Choose chords
  await page.click('[data-test="next-room"]');
  await page.waitForSelector('.jars');
  await page.click('[data-test="recipe-porch-verse"]');
  await page.click('[data-test="cmp-after"]');
  await page.waitForTimeout(300);
  await page.click('[data-test="cmp-keep-after"]');
  for (const [i, c] of [[0, 'F'], [1, 'G'], [2, 'C'], [3, 'Am']]) {
    await page.click(`.slot[data-pot="chorus"][data-slot="${i}"]`);
    await page.click(`.jar[data-chord="${c}"]`);
  }
  await page.click('.slot[data-pot="chorus"][data-slot="3"]');
  await page.click('.jar[data-chord="C"]');
  await page.click('[data-test="cmp-before"]');
  await page.waitForTimeout(250);
  await page.click('[data-test="cmp-after"]');
  await page.waitForSelector('.slot.playing', { timeout: 3000 });
  st = await songState(page);
  assert.deepEqual(st.chords.verse, ['C', 'G', 'Am', 'F']);
  assert.deepEqual(st.chords.chorus, ['F', 'G', 'C', 'C']);
  assert.equal(st.stats.compareUsed, true);
  await shot(page, 'desktop-4-chords', { fullPage: true });
  pass('4. Choose chords', 'recipe + jars, before/after taste test playback, slot highlight while playing');

  // 5. Arrange verse and chorus
  await page.click('[data-test="next-room"]');
  await page.waitForSelector('.blocks');
  await page.click('[data-test="move-right-0"]'); // chorus first
  st = await songState(page);
  assert.deepEqual(st.arrangement, ['chorus', 'verse1', 'verse2', 'chorus']);
  await page.click('[data-test="add-brk"]');
  st = await songState(page);
  assert.deepEqual(st.arrangement, ['chorus', 'verse1', 'brk', 'verse2', 'chorus'], 'break added after the selected block');
  // Drag the break to the front with the mouse
  const grip = page.locator('.block--brk .grip');
  const first = page.locator('.block').first();
  const gb = await grip.boundingBox(), fb = await first.boundingBox();
  await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
  await page.mouse.down();
  await page.mouse.move(fb.x + 30, fb.y + 40, { steps: 8 });
  await page.mouse.up();
  st = await songState(page);
  assert.equal(st.arrangement[0], 'brk', 'drag reorder');
  await page.click('[data-test="preset-classic"]');
  await page.click('[data-test="play-arrangement"]');
  await page.waitForSelector('.block.playing', { timeout: 3000 });
  st = await songState(page);
  assert.deepEqual(st.arrangement, ['verse1', 'chorus', 'verse2', 'chorus']);
  assert.ok(st.stats.arrangements.length >= 1);
  await shot(page, 'desktop-5-structure', { fullPage: true });
  pass('5. Arrange verse and chorus', 'move buttons, add break, drag-reorder, blueprint, playback highlights blocks');

  // 6. Hear the composition
  await page.click('[data-test="next-room"]');
  await page.waitForSelector('[data-test="studio-play"]');
  await page.evaluate(() => { const r = document.querySelector('#tempo'); r.value = '140'; r.dispatchEvent(new Event('change')); });
  await page.click('[data-test="studio-play"]');
  await page.waitForSelector('.sheet-line.now', { timeout: 4000 });
  const kinds = await page.evaluate(() => SWH.Audio.stats.lastKinds);
  assert.ok(kinds.lead > 0 && kinds.chord > 0 && kinds.bass > 0 && kinds.drum > 0, 'all parts scheduled: ' + JSON.stringify(kinds));
  const fpA = await fingerprint(page);
  assert.ok(fpA.rms > 0.01 && fpA.peak > 0.1, 'rendered audio is not silent: ' + fpA.rms);
  assert.ok(Math.abs(fpA.duration - (64 * 60 / 140 + 1.5)) < 0.1, 'duration matches arrangement');
  // let the song play to the very end once
  await page.waitForFunction(() => !SWH.Audio.isPlaying(), null, { timeout: 45000 });
  st = await songState(page);
  assert.equal(st.stats.fullPlays, 1, 'played to the end');
  const sched = await page.evaluate(() => [SWH.Audio.stats.scheduledAhead, SWH.Audio.stats.lastEventCount]);
  assert.equal(sched[0], sched[1], 'look-ahead scheduler reached every event (' + sched.join('/') + ')');
  await shot(page, 'desktop-6-studio', { fullPage: true });
  pass('6. Hear the composition', 'full song played to the end; lead/chords/bass/drums scheduled; offline render RMS ' + fpA.rms.toFixed(3) + ', ' + fpA.duration.toFixed(1) + 's');

  // 7. Save the song
  await page.click('[data-test="studio-save"]');
  await page.waitForSelector('.modal--celebrate', { timeout: 4000 });
  await shot(page, 'desktop-7-celebrate');
  await closeModals(page);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('swh.songs.v1')));
  const prof = await page.evaluate(() => JSON.parse(localStorage.getItem('swh.profile.v1')));
  const firstId = st.id;
  assert.ok(stored[firstId] && stored[firstId].flags.saved, 'song in localStorage');
  assert.equal(prof.tutorialDone, true, 'Free Write unlocked');
  // backup export
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-test="export-json"]')]);
  const backupPath = path.join(require('os').tmpdir(), 'swh-e2e-backup.json');
  await dl.saveAs(backupPath);
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  assert.equal(backup.format, 'swh-songs');
  assert.equal(backup.songs[0].title, 'Porch Light');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-test="export-txt"]')]);
  const txt = fs.readFileSync(await dl2.path(), 'utf8');
  assert.match(txt, /Leave the light on for me/);
  pass('7. Save the song', 'saved to localStorage, tutorial complete + Free Write unlocked, JSON backup "' + dl.suggestedFilename() + '" and text sheet downloaded');

  // 8. Reopen the saved song (after a full page reload)
  const before = await songState(page);
  await page.goto(base + '/index.html');
  await page.waitForSelector('[data-test="continue"]');
  await page.click('.title-actions .btn >> text=My Songs');
  await page.click(`.record[data-song-id="${firstId}"] [data-test="open-song"]`);
  await page.waitForSelector('[data-test="studio-play"]');
  const after = await songState(page);
  for (const k of ['title', 'lyrics', 'melody', 'chords', 'arrangement', 'tempo', 'sound']) assert.deepEqual(after[k], before[k], k + ' survived reload');
  pass('8. Reopen the saved song', 'reload -> Song Shelf -> Open; title, lyrics, melody, chords, arrangement, tempo, sounds identical');

  // 9. Change the song and hear the changes
  const fpBefore = await fingerprint(page);
  await page.click('[data-test="lead-musicbox"]');
  await page.click('[data-test="groove-backbeat"]');
  await page.goto(base + '/index.html#/room/melody');
  await page.waitForSelector('.roll');
  await page.click('.note[data-idx="0"]');
  await page.click('[data-test="note-up"]');
  await page.click('[data-test="note-up"]');
  const changed = await songState(page);
  assert.equal(changed.melody.verse[0][0].p, 6);
  await page.goto(base + '/index.html#/room/studio');
  await page.click('[data-test="studio-play"]');
  await page.waitForSelector('.sheet-line.now', { timeout: 4000 });
  assert.equal(await page.evaluate(() => SWH.Audio.stats.lastSound.lead), 'musicbox');
  await page.click('[data-test="studio-stop"]');
  const fpAfter = await fingerprint(page);
  const diff = fpBefore.windows.reduce((m, v, i) => Math.max(m, Math.abs(v - (fpAfter.windows[i] || 0))), 0);
  assert.ok(diff > 0.005, 'audio output changed (max window RMS diff ' + diff + ')');
  pass('9. Change the song and hear the changes', 'melody note + instrument + beat changed; new playback uses them; rendered audio differs (max RMS diff ' + diff.toFixed(3) + ')');

  // 10. Begin a second song without losing the first
  await page.goto(base + '/index.html#/shelf');
  await page.click('[data-test="shelf-new"]');
  await page.click('[data-test="new-free"]');
  await page.waitForSelector('.house-wrap');
  const second = await songState(page);
  assert.notEqual(second.id, firstId);
  assert.equal(second.mode, 'free');
  assert.equal(await page.locator('.room-door.is-locked').count(), 0, 'Free Write opens every room');
  await page.goto(base + '/index.html#/room/lyrics');
  await page.click('[data-topic="road"]');
  await page.fill('#line-verse1-0', 'Second song, first line');
  await page.waitForTimeout(700);
  const lib = await page.evaluate(() => JSON.parse(localStorage.getItem('swh.songs.v1')));
  assert.equal(Object.keys(lib).length, 2);
  assert.deepEqual(lib[firstId].melody, changed.melody, 'first song intact');
  assert.equal(lib[firstId].lyrics.chorus[1], 'Leave the light on for me');
  await page.goto(base + '/index.html#/shelf');
  assert.equal(await page.locator('.record').count(), 2);
  // import the earlier backup as a third copy
  await page.setInputFiles('[data-test="import-file"]', backupPath);
  await page.waitForFunction(() => document.querySelectorAll('.record').length === 3);
  await shot(page, 'desktop-10-shelf', { fullPage: true });
  pass('10. Begin a second song without losing the first', 'Free Write song created; shelf shows both; first song unchanged; backup re-imported as a third');

  // Extra checks
  await page.goto(base + '/index.html#/house');
  await page.waitForSelector('.house-wrap');
  const unnamed = await page.evaluate(() => Array.from(document.querySelectorAll('button')).filter((b) => !(b.getAttribute('aria-label') || b.textContent.trim())).length);
  assert.equal(unnamed, 0, 'every button has an accessible name');
  const stamps = await page.evaluate(() => Object.keys(SWH.App.profile.stamps).length);
  await shot(page, 'desktop-11-house-after');
  pass('Extra: accessibility + progress', 'all buttons named; ' + stamps + ' stamps earned during the run');
  assert.deepEqual(errors, [], 'no console errors');
  pass('Extra: no page or console errors during desktop run');
  await browser.close();
}

/* Regressions for the five bugs found by the Nov 15 independent review. */
async function reviewRegressionsRun(base) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  browsers.push(browser);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await context.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base + '/index.html');
  await p.evaluate(() => { const A = SWH.App; A.profile.tutorialDone = true; A.profile.welcomed = true; A.newSong('free'); A.go('melody'); });
  await p.waitForSelector('.roll');

  // 1. Undo restores only the room's own part
  await p.click('[data-act="place"][data-step="0"][data-deg="4"]');
  await p.evaluate(() => SWH.App.commit((s) => { s.lyrics.verse1[0] = 'My precious first line'; s.key = 'G'; s.title = 'My Title'; }));
  await p.click('[data-test="undo"]');
  let st = await songState(p);
  assert.equal(SumNotes(st.melody.verse), 0, 'note undone');
  assert.equal(st.lyrics.verse1[0], 'My precious first line', 'lyric kept');
  assert.equal(st.key, 'G'); assert.equal(st.title, 'My Title');
  await p.click('[data-test="redo"]');
  assert.equal(SumNotes((await songState(p)).melody.verse), 1, 'redo brings the note back');
  pass('Regression: undo only rolls back its own room', 'lyric, key and title kept after undoing a note');

  // 3. Drawing during playback stays in the bar where it began
  await p.evaluate(() => SWH.App.commit((s) => { s.melody.verse = [[{ s: 0, l: 1, p: 1 }, { s: 1, l: 1, p: 2 }], [{ s: 0, l: 8, p: 9 }], [], []]; s.tempo = 60; }));   // slow enough that a busy test machine still presses inside bar 1
  await p.evaluate(() => SWH.App.refreshView());
  await p.waitForSelector('.roll');
  await p.click('[data-test="play-melody"]');
  await p.waitForSelector('.roll [data-col].playing', { state: 'attached', timeout: 15000 });
  await p.locator('.cell[data-step="4"][data-deg="6"]').evaluate((e) => e.scrollIntoView({ block: 'center' }));   // with other letters the page can stand so that the top bar is over it
  const c1 = await p.locator('.cell[data-step="4"][data-deg="6"]').boundingBox();
  const hit = await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className + ' step ' + e.getAttribute('data-step') + ' row ' + e.getAttribute('data-deg') : 'nothing'; }, [c1.x + 5, c1.y + 5]);
  assert.match(hit, /cell.* step 4 row 6$/, 'the square to press is free: ' + hit);
  await p.mouse.move(c1.x + 5, c1.y + 5);
  await p.mouse.down();
  const pressedIn = await p.evaluate(() => document.querySelector('.bar-tab.on').getAttribute('data-bar'));
  assert.equal(pressedIn, '0', 'the press landed while bar 1 was showing');
  await p.waitForFunction(() => !document.querySelector('.roll [data-col].playing'), null, { timeout: 15000 });   // the playhead has left bar 1
  const c2 = await p.locator('.cell[data-step="6"][data-deg="6"]').boundingBox();
  await p.mouse.move(c2.x + 5, c2.y + 5, { steps: 4 });
  await p.mouse.up();
  await p.click('[data-test="stop"]');
  st = await songState(p);
  assert.deepEqual(st.melody.verse[1], [{ s: 0, l: 8, p: 9 }], 'bar 2 untouched');
  assert.deepEqual(st.melody.verse[0][2], { s: 4, l: 3, p: 6 }, 'note drawn in bar 1');
  pass('Regression: drawing during playback stays in its bar');

  // 5. A tap that drifts inside its square keeps the chosen length
  await p.evaluate(() => SWH.App.commit((s) => { s.melody.verse[2] = []; }));
  await p.click('.bar-tab[data-bar="2"]');
  await p.click('.brush[data-len="4"]');
  const cell = await p.locator('.cell[data-step="2"][data-deg="5"]').boundingBox();
  await p.mouse.move(cell.x + 3, cell.y + cell.height / 2);
  await p.mouse.down();
  await p.mouse.move(cell.x + 14, cell.y + cell.height / 2, { steps: 3 });
  await p.mouse.up();
  await p.waitForTimeout(100);
  assert.deepEqual((await songState(p)).melody.verse[2], [{ s: 2, l: 4, p: 5 }]);
  pass('Regression: a slightly sloppy tap keeps the chosen note length');

  // 2. Another tab's edit reaches a tab sitting on the Song Shelf; New song does not overwrite it
  await p.goto(base + '/index.html#shelf');
  await p.waitForSelector('.shelf-list');
  const id = await p.evaluate(() => SWH.App.song.id);
  const tabB = await context.newPage();
  tabB.on('pageerror', (e) => errors.push(e.message));
  await tabB.goto(base + '/index.html#lyrics');
  await tabB.waitForSelector('#line-verse1-0');
  await tabB.fill('#line-verse1-0', 'Written in tab B');
  await tabB.waitForTimeout(800);
  await p.evaluate(() => { SWH.App.newSong('free'); });
  await p.waitForTimeout(600);
  const stored = await p.evaluate((sid) => JSON.parse(localStorage.getItem('swh.songs.v1'))[sid].lyrics.verse1[0], id);
  assert.equal(stored, 'Written in tab B');
  await tabB.close();
  pass('Regression: tab on the Song Shelf keeps the other tab\'s edit');

  // 4. The first-song celebration waits for the song to finish
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const q = await ctx2.newPage();
  q.on('pageerror', (e) => errors.push(e.message));
  await q.goto(base + '/index.html');
  await q.evaluate(() => {
    const A = SWH.App; A.profile.welcomed = true; A.newSong('guided');
    A.commit((s) => {
      s.lyrics.verse1[0] = 'a'; s.lyrics.chorus[0] = 'b';
      s.melody.verse[0] = [{ s: 0, l: 2, p: 3 }]; s.melody.chorus[0] = [{ s: 0, l: 2, p: 6 }];
      s.chords.verse = ['C', 'G', 'Am', 'F']; s.chords.chorus = ['F', 'G', 'C', 'C']; s.flags.structureOK = true; s.tempo = 140;
    });
    A.go('studio');
  });
  await q.waitForSelector('[data-test="studio-save"]');
  await q.click('[data-test="studio-save"]');
  await q.click('[data-test="studio-play"]');
  await q.waitForTimeout(1200);
  assert.equal(await q.locator('.modal--celebrate').count(), 0, 'no celebration while playing');
  await q.click('[data-test="studio-stop"]');
  await q.waitForSelector('.modal--celebrate', { timeout: 3000 });
  assert.deepEqual(errors, []);
  pass('Regression: the celebration waits until the song stops');

  // A browser without Web Audio (seen in WebKit builds; some locked-down browsers) says so once, and nothing breaks
  const quiet = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await quiet.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; delete window.OfflineAudioContext; delete window.webkitOfflineAudioContext; });
  const n = await quiet.newPage();
  n.on('pageerror', (e) => errors.push(e.message));
  await n.goto(base + '/index.html');
  await n.evaluate(() => { const A = SWH.App; A.profile.tutorialDone = true; A.profile.welcomed = true; A.newSong('free'); A.go('studio'); });
  await n.evaluate(() => { const t = SWH.UI.toast; window.__toasts = []; SWH.UI.toast = function (m) { window.__toasts.push(m); return t.apply(this, arguments); }; });
  await n.click('[data-test="studio-play"]');
  await n.waitForFunction(() => document.querySelector('#toast').textContent.includes('sound turned off'));
  await n.click('[data-test="studio-play"]');
  await n.evaluate(() => { SWH.Audio.previewNote(60); SWH.Audio.previewChord('C'); });
  assert.equal(await n.evaluate(() => window.__toasts.filter((m) => m.includes('sound turned off')).length), 2, 'each Play says so; note previews add no repeats');
  assert.equal(await n.evaluate(() => SWH.Audio.isPlaying()), false);
  await n.click('[data-test="studio-save"]');
  assert.equal(await n.evaluate(() => SWH.App.song.flags.saved), true, 'saving still works without sound');
  assert.deepEqual(errors, []);
  pass('Regression: a browser without sound says so on Play; saving still works');

  // Read it aloud speaks with a real system voice (only where the machine has one, e.g. Windows)
  const v = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await v.addInitScript(() => {
    window.__sp = [];
    const U = window.SpeechSynthesisUtterance;
    if (U) window.SpeechSynthesisUtterance = function (text) { const u = new U(text); window.__sp.push('made:' + text); ['start', 'end', 'error'].forEach((k) => u.addEventListener(k, (ev) => window.__sp.push(k + (ev.error ? ':' + ev.error : '')))); return u; };
  });
  const r = await v.newPage();
  r.on('pageerror', (e) => errors.push(e.message));
  await r.goto(base + '/index.html');
  await r.evaluate(() => { const A = SWH.App; A.profile.tutorialDone = true; A.profile.welcomed = true; A.newSong('free'); A.go('lyrics'); });
  await r.waitForSelector('#line-verse1-0');
  await r.fill('#line-verse1-0', 'Sun on the water');
  await r.fill('#line-verse1-1', 'Stay a while');
  const voices = await r.evaluate(() => new Promise((res) => { const n = () => speechSynthesis.getVoices().length; if (n()) res(n()); else { speechSynthesis.onvoiceschanged = () => res(n()); setTimeout(() => res(n()), 2000); } }));
  if (!voices) pass('Read it aloud (skipped: no speech voice on this machine)');
  else {
    await r.click('[data-test="speak"]');
    await r.waitForFunction(() => window.__sp.includes('end') || window.__sp.some((x) => x.startsWith('error')), null, { timeout: 15000 });
    const sp = await r.evaluate(() => window.__sp);
    // GitHub's Windows machines list a voice but have no sound system, so the voice itself fails there: that is not the game
    if (sp.includes('error:synthesis-failed') && process.env.GITHUB_ACTIONS) { assert.equal(sp[0], 'made:Sun on the water. Stay a while'); pass('Read it aloud (asked for the right words; this machine cannot speak)'); await browser.close(); return; }
    assert.deepEqual(sp, ['made:Sun on the water. Stay a while', 'start', 'end'], 'the verse is read aloud to the end');
    assert.equal(await r.evaluate(() => SWH.App.song.stats.spoken), true);
    assert.deepEqual(errors, []);
    pass('Read it aloud speaks the verse with a system voice', voices + ' voices');
  }
  await browser.close();
}

async function saveSafetyRun(base) {
  const browser = await chromium.launch();
  browsers.push(browser);
  const context = await browser.newContext({ viewport: { width: 1100, height: 850 } });
  const errors = [];
  const tabA = await context.newPage();
  tabA.on('pageerror', (e) => errors.push(e.message));
  await tabA.goto(base + '/index.html');
  await tabA.click('[data-test="step-inside"]');
  for (let i = 0; i < 4; i++) await tabA.click('[data-test="welcome-next"]');
  await tabA.evaluate(() => SWH.App.commit((s) => { s.title = 'Tab Song'; s.mode = 'free'; }));
  await tabA.waitForTimeout(600);
  const id = await tabA.evaluate(() => SWH.App.song.id);
  const tabB = await context.newPage();
  tabB.on('pageerror', (e) => errors.push(e.message));
  await tabB.goto(base + '/index.html#studio');
  await tabB.waitForSelector('[data-test="studio-title"]');
  // Tab B renames the song; tab A (idle) picks it up instead of overwriting it later.
  await tabB.fill('[data-test="studio-title"]', 'Renamed in tab B');
  await tabB.waitForTimeout(700);
  await tabA.waitForFunction(() => SWH.App.song.title === 'Renamed in tab B', null, { timeout: 4000 });
  // Both tabs edit the same song at once: the other tab's version is kept as a copy.
  await tabA.evaluate(() => { SWH.App.commit((s) => { s.lyrics.verse1[0] = 'tab A words'; }); SWH.App.flushSave(); });
  await tabB.evaluate(() => { SWH.App.commit((s) => { s.lyrics.verse1[0] = 'tab B words'; }); });
  await tabB.waitForTimeout(100);
  await tabA.evaluate(() => { SWH.App.commit((s) => { s.lyrics.verse1[1] = 'tab A again'; }); SWH.App.flushSave(); });
  await tabB.waitForTimeout(900);
  const stored = await tabA.evaluate(() => Object.values(JSON.parse(localStorage.getItem('swh.songs.v1'))).map((s) => [s.title, s.lyrics.verse1[0]]));
  const words = stored.map((x) => x[1]).sort();
  assert.ok(words.includes('tab A words') && words.includes('tab B words'), 'both versions kept: ' + JSON.stringify(stored));
  // and both tabs settle on the version storage holds, so a later edit in either tab cannot drop the other's
  const agrees = () => { const m = JSON.parse(localStorage.getItem('swh.songs.v1'))[SWH.App.song.id]; return !!m && m.lyrics.verse1[0] === SWH.App.song.lyrics.verse1[0]; };
  await tabA.waitForFunction(agrees, null, { timeout: 4000 });
  await tabB.waitForFunction(agrees, null, { timeout: 4000 });
  // Tab A starts a second song while tab B shows the shelf: both songs survive.
  await tabB.goto(base + '/index.html#shelf');
  await tabA.evaluate(() => { SWH.App.newSong('free'); SWH.App.flushSave(true); });
  await tabB.waitForFunction((n) => document.querySelectorAll('.record').length === n, stored.length + 1, { timeout: 4000 });
  pass('Save safety: two tabs', 'rename in one tab reached the other; simultaneous edits kept both versions (' + stored.length + ' songs); shelf updated live');

  // Damaged saved data: set aside, player told, copy available, new work saves.
  const ctx2 = await browser.newContext();
  await ctx2.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('swh.songs.v1', '{"damaged": tr'); sessionStorage.setItem('seeded', '1'); } });
  const p = await ctx2.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base + '/index.html');
  await p.waitForSelector('.modal-title');
  assert.match(await p.locator('.modal-title').textContent(), /could not be read/);
  await p.click('.modal-actions .btn-primary');
  await p.waitForSelector('[data-test="export-text"]');
  assert.equal(await p.inputValue('[data-test="export-text"]'), '{"damaged": tr');
  await closeModals(p);
  await p.click('[data-test="step-inside"]');
  for (let i = 0; i < 4; i++) await p.click('[data-test="welcome-next"]');
  await p.waitForTimeout(700);
  const keys = await p.evaluate(() => Object.keys(localStorage).sort());
  assert.ok(keys.some((k) => /swh\.songs\.v1\.unreadable\./.test(k)), 'damaged data kept under its own key');
  assert.ok(await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('swh.songs.v1'))).length === 1), 'new song saved');
  assert.deepEqual(errors, []);
  pass('Save safety: damaged data', 'set aside under its own key, player told, exact copy shown, new song saved');
  await browser.close();
}

async function featuresRun(base) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  browsers.push(browser);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base + '/index.html');
  await page.click('[data-test="step-inside"]');
  for (let i = 0; i < 4; i++) await page.click('[data-test="welcome-next"]');
  await page.waitForSelector('.house-wrap');
  await page.evaluate(() => { SWH.App.commit((s) => { s.mode = 'free'; s.title = 'Feature Tour'; }); });

  // Lyrics: verse, chorus and the new bridge tab
  await page.goto(base + '/index.html#lyrics');
  await page.click('[data-topic="weather"]');
  await page.fill('#line-verse1-0', 'Thunder rolling over town');
  await page.fill('#line-verse1-1', 'I watch the rain come down');
  await page.click('[data-section="chorus"]');
  await page.fill('#line-chorus-0', 'Let it pour');
  await page.click('[data-section="bridge"]');
  await page.fill('#line-bridge-0', 'Maybe storms are how we grow');
  assert.equal(await page.locator('[data-section="verse3"]').count(), 1);
  pass('1.0: Bridge and Verse 3 lyric sections', 'bridge words saved; verse 3 tab present; ' + (await page.locator('[data-test="speak"]').count() ? 'read-aloud offered' : 'read-aloud hidden (no speech engine in headless Chromium)'));

  // Chords first, so the sketch can lean on them
  await page.goto(base + '/index.html#chords');
  await page.click('[data-test="recipe-porch-verse"]');
  await page.click('[data-test="recipe-campfire-chorus"]');
  await page.click('.slot[data-pot="bridge"][data-slot="0"]');
  await page.click('.jar[data-chord="Dm"]');
  assert.ok(await page.locator('.next-hint').count(), 'what-comes-next hint shown');
  const suggested = await page.locator('.jar.suggested').evaluateAll((els) => els.map((e) => e.getAttribute('data-chord')));
  assert.deepEqual(suggested.sort(), ['Am', 'F', 'G']);
  for (const [i, c] of [[1, 'G'], [2, 'Em'], [3, 'Fm']]) { await page.click(`.slot[data-pot="bridge"][data-slot="${i}"]`); await page.click(`.jar[data-chord="${c}"]`); }
  let st = await songState(page);
  assert.deepEqual(st.chords.bridge, ['Dm', 'G', 'Em', 'Fm']);
  assert.equal(await page.locator('.jar').count(), 10);
  pass('1.0: Chord Builder bridge pot, 10 jars, "often comes next" hints', 'after Dm the hint marks F, G, Am');

  // Melody: Pip's sketch, words on notes, undo/redo, bridge melody
  await page.goto(base + '/index.html#melody');
  await page.click('[data-test="sketch"]');
  st = await songState(page);
  assert.deepEqual(st.melody.verse.map((b) => b.length), [7, 6, 4, 4], 'one note per syllable (empty lines get 4)');
  const firstLabel = (await page.locator('.note .note-name').first().textContent()).trim();
  assert.equal(firstLabel, 'Thun', 'syllables shown on notes');
  await page.click('[data-test="stop"]');
  await page.click('[data-test="undo"]');
  assert.equal(SumNotes((await songState(page)).melody.verse), 0);
  await page.click('[data-test="redo"]');
  assert.equal(SumNotes((await songState(page)).melody.verse), 21);
  // Keyboard: the grid is a single tab stop; arrows move, Enter adds, + lengthens, Escape returns
  await page.click('.bar-tab[data-bar="2"]');
  await page.evaluate(() => SWH.App.commit((s) => { s.melody.verse[2] = []; }));
  await page.click('.bar-tab[data-bar="3"]');
  await page.click('.bar-tab[data-bar="2"]');
  assert.equal(await page.locator('.roll [tabindex="0"]').count(), 1, 'one tab stop in the grid');
  await page.locator('.roll [tabindex="0"]').focus();
  const startCell = await page.evaluate(() => [document.activeElement.dataset.step, document.activeElement.dataset.deg].map(Number));
  for (const k of ['ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight']) await page.keyboard.press(k);
  await page.keyboard.press('Enter');
  await page.keyboard.press('+');
  let kb = (await songState(page)).melody.verse[2];
  assert.deepEqual(kb, [{ s: startCell[0] + 3, l: 3, p: startCell[1] + 2 }], 'keyboard placed and lengthened a note: ' + JSON.stringify(kb));
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.act), 'place', 'Escape returns focus to the grid');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Delete');
  kb = (await songState(page)).melody.verse[2];
  assert.equal(kb.length, 1, 'Delete removed the second note');
  await page.click('[data-test="undo"]');
  await page.click('[data-test="undo"]');
  await page.click('[data-test="undo"]');
  await page.click('[data-test="undo"]');

  // Drag sideways from an empty square to draw a long note (mouse)
  await page.click('.bar-tab[data-bar="3"]');
  await page.click('[data-test="stop"]').catch(() => {});
  const a0 = await page.locator('[data-act="place"][data-step="0"][data-deg="10"]').boundingBox();
  const a5 = await page.locator('[data-act="place"][data-step="5"][data-deg="10"]').boundingBox();
  await page.evaluate(() => SWH.App.commit((s) => { s.melody.verse[3] = []; }));
  await page.mouse.move(a0.x + a0.width / 2, a0.y + a0.height / 2);
  await page.mouse.down();
  await page.mouse.move(a5.x + a5.width / 2, a5.y + a5.height / 2, { steps: 6 });
  await page.mouse.up();
  const drawn = (await songState(page)).melody.verse[3];
  assert.deepEqual(drawn, [{ s: 0, l: 6, p: 10 }], 'dragged note spans 6 half-beats');
  await page.click('[data-test="undo"]');
  assert.deepEqual((await songState(page)).melody.verse[3], [], 'one undo removes the drawn note');
  await page.click('[data-test="redo"]');
  await page.click('.bar-tab[data-bar="0"]');
  await page.click('[data-test="shift-up"]');
  const shifted = await songState(page);
  assert.equal(shifted.melody.verse[0][0].p, st.melody.verse[0][0].p + 1);
  st = shifted;
  await page.click('[data-test="sec-chorus"]');
  await page.click('[data-test="sketch"]');
  await page.click('[data-test="stop"]');
  await page.click('[data-test="sec-bridge"]');
  await page.click('[data-test="sketch"]');
  await page.waitForSelector('.cell.playing', { timeout: 3000 });
  await page.click('[data-test="stop"]');
  st = await songState(page);
  assert.equal(st.melody.bridge[0].length, 7);
  assert.equal(st.stats.sketched, true);
  await shot(page, 'v1-melody-sketch', { fullPage: true });
  pass("1.0: Pip's sketch, words on notes, undo/redo, drag-to-draw, whole-melody shift", 'verse 7/6/4/4 notes from syllables; first note shows "Thun"; bridge sketched and played');

  // Melody keys: play by ear, then "Write as I play" fills the next free spot (and the next bar with room)
  const verseBefore = st.melody.verse;
  await page.evaluate(() => SWH.App.commit((s) => { s.melody.verse = [[{ s: 0, l: 8, p: 4 }], [], [], [{ s: 0, l: 8, p: 2 }]]; }));
  await page.click('[data-test="sec-verse"]');
  await page.click('.bar-tab[data-bar="0"]');
  await page.click('.brush[data-len="2"]');
  await page.click('[data-test="mkey-4"]');
  assert.equal(await page.evaluate(() => SWH.Audio.stats.lastPreview.midi), await page.evaluate(() => SWH.Music.degreeToMidi(4, SWH.App.song.key)), 'key plays its note');
  assert.deepEqual((await songState(page)).melody.verse[1], [], 'playing a key writes nothing');
  await page.check('[data-test="write-keys"]');
  await page.click('[data-test="mkey-7"]');
  await page.click('[data-test="mkey-9"]');
  let kv = (await songState(page)).melody.verse;
  assert.deepEqual(kv[0], [{ s: 0, l: 8, p: 4 }], 'full bar untouched');
  assert.deepEqual(kv[1], [{ s: 0, l: 2, p: 7 }, { s: 2, l: 2, p: 9 }], 'notes written one after another in the next bar');
  assert.equal(await page.locator('.bar-tab.on').getAttribute('data-bar'), '1');
  await page.click('[data-test="undo"]');
  assert.equal((await songState(page)).melody.verse[1].length, 1, 'undo takes one written note back');
  await page.click('.bar-tab[data-bar="3"]');
  await page.click('[data-test="mkey-0"]');
  assert.deepEqual((await songState(page)).melody.verse[3], [{ s: 0, l: 8, p: 2 }], 'nothing written past the last full bar');
  assert.match(await page.locator('.guide-text').textContent(), /full/);
  await page.uncheck('[data-test="write-keys"]');
  await page.evaluate((v) => SWH.App.commit((s) => { s.melody.verse = v; }), verseBefore);
  await page.click('[data-test="sec-chorus"]');
  await page.click('[data-test="sec-verse"]');
  pass('Melody keys: play by ear, write as you play', 'key plays without writing; written notes follow each other and move on to the next bar with room; undo; full melody stops politely');

  // Structure: full-song blueprint with intro, bridge, outro
  await page.goto(base + '/index.html#structure');
  await page.click('[data-test="preset-full"]');
  st = await songState(page);
  assert.deepEqual(st.arrangement, ['intro', 'verse1', 'chorus', 'verse2', 'chorus', 'bridge', 'chorus', 'outro']);
  await page.click('[data-test="add-verse3"]');
  assert.equal((await songState(page)).arrangement.length, 9);
  await page.click('[data-test="undo"]');
  assert.equal((await songState(page)).arrangement.length, 8);
  pass('1.0: Structure with intro, bridge, outro, verse 3 and undo', '"Full song" blueprint = 8 sections');

  // Tappable room objects: a chord jar in the kitchen scene plays its chord in the song's key
  await page.evaluate(() => SWH.App.commit((s) => { s.key = 'D'; }));
  await page.goto(base + '/index.html#chords');
  await page.click('.room-props [data-prop="chord"][data-chord="C"]');
  const prev = await page.evaluate(() => SWH.Audio.stats.lastPreview);
  assert.deepEqual(prev.midis, [54, 57, 62], 'C jar in the key of D sounds D major (F#3 A3 D4)');
  await page.goto(base + '/index.html#melody');
  await page.click('.roll-label[data-deg="0"]');
  assert.equal(await page.evaluate(() => SWH.Audio.stats.lastPreview.midi), 62, 'grid audition follows the key');
  await page.goto(base + '/index.html#lyrics');
  await page.click('.room-props [data-prop="line"]');
  assert.match(await page.locator('.guide-text').textContent(), /Pinned on the wall.*I tapped its rhythm: \d+ syllables?\./);
  assert.ok(await page.evaluate(() => SWH.Audio.isPlaying()), 'a pinned line taps out its rhythm');
  await page.evaluate(() => SWH.App.commit((s) => { s.key = 'C'; }));
  await page.goto(base + '/index.html#structure');
  await page.click('.room-props [data-prop="block"][data-idx="1"]');
  assert.match(await page.locator('.guide-text').textContent(), /leading into it/);
  assert.ok(await page.evaluate(() => SWH.Audio.isPlaying()), 'a block plays the join into it');
  await page.goto(base + '/index.html#studio');
  await page.click('.room-props [data-prop="onair"]');
  assert.match(await page.locator('.guide-text').textContent(), /one bar of each section/);
  assert.ok(await page.evaluate(() => SWH.Audio.isPlaying()), 'the ON AIR sign previews the arrangement');
  await page.evaluate(() => SWH.Audio.stop());
  pass('Room objects are tappable; auditions follow the key', 'C jar in D plays D major; lowest grid row in D plays D4; pinned lyric taps its rhythm; a block plays the join into it; ON AIR previews the arrangement');

  // Studio: key change, count-in, sing-along, timeline jump, mixer, WAV (the WAV wait is long: a busy PC renders offline audio slowly)
  await page.goto(base + '/index.html#studio');
  const chordBefore = (await page.locator('.sheet-section[data-seg="1"] .sheet-chord').first().textContent()).trim();
  await page.click('[data-test="key-D"]');
  const chordAfter = (await page.locator('.sheet-section[data-seg="1"] .sheet-chord').first().textContent()).trim();
  assert.equal(chordBefore, 'C'); assert.equal(chordAfter, 'D');
  await page.click('[data-test="countin"]');
  await page.click('[data-test="tl-seg-1"]');
  assert.ok(await page.evaluate(() => SWH.Audio.stats.lastFrom > 0), 'timeline jump starts mid-song');
  await page.waitForSelector('.karaoke .syl-chunk.on', { timeout: 6000 });
  const lit = (await page.locator('.karaoke .syl-chunk.on').textContent()).trim();
  const firstLead = await page.evaluate(() => SWH.Audio.stats.lastKinds.lead);
  assert.ok(firstLead > 0);
  await page.click('[data-test="studio-stop"]');
  await page.click('[data-test="studio-play"]');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => SWH.Audio.stats.lastKinds.click), 4, 'count-in clicks');
  await page.click('[data-test="studio-stop"]');
  await page.evaluate(() => { const r = document.querySelector('#mix-drums'); r.value = '0'; r.dispatchEvent(new Event('change')); });
  st = await songState(page);
  assert.equal(st.mix.drums, 0);
  assert.equal(st.key, 'D');
  const wavT0 = Date.now();
  const [wav] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }).catch(async (e) => { throw new Error(e.message + ' | on screen: ' + JSON.stringify(await page.locator('.toast').allTextContents()) + ' | button: ' + JSON.stringify(await page.locator('[data-test="export-wav"]').allTextContents())); }), page.click('[data-test="export-wav"]')]);
  const wavMs = Date.now() - wavT0;
  const wavBytes = fs.readFileSync(await wav.path());
  assert.equal(wavBytes.slice(0, 4).toString(), 'RIFF');
  assert.equal(wavBytes.slice(8, 12).toString(), 'WAVE');
  const secs = (wavBytes.length - 44) / 2 / 44100;
  const expected = (M_beats(st) * 60 / st.tempo) + 1.5;
  assert.ok(Math.abs(secs - expected) < 0.2, 'WAV length ' + secs + ' vs ' + expected);
  await shot(page, 'v1-studio', { fullPage: true });
  // Sing-along stage: big lyrics follow the song, Escape closes it
  await page.click('[data-test="sing-open"]');
  await page.click('[data-test="sing-play"]');
  // this song opens with a count-in and a two-bar intro, so the first word comes about 8 s in
  await page.waitForSelector('.sing-current .syl-chunk.on', { timeout: 20000 });
  const stageChord = (await page.locator('.sing-chord').textContent()).trim();
  assert.ok(/^[A-G]/.test(stageChord), 'stage shows the chord: ' + stageChord);
  // House band: drums were muted above, so Echo rests; Pip bounces on melody notes
  assert.equal(await page.locator('[data-test="band-drums"]').evaluate((e) => e.classList.contains('resting')), true, 'muted drummer rests');
  assert.match(await page.locator('[data-test="band-drums"] .band-label').textContent(), /resting/);
  assert.equal(await page.locator('[data-test="band-lead"]').evaluate((e) => e.classList.contains('resting')), false);
  await page.waitForSelector('[data-test="band-lead"].hit', { timeout: 6000 });
  const restingHits = await page.evaluate(() => new Promise((res) => { let n = 0; const t = setInterval(() => { if (document.querySelector('[data-test="band-drums"]').classList.contains('hit')) n++; }, 25); setTimeout(() => { clearInterval(t); res(n); }, 2500); }));
  assert.equal(restingHits, 0, 'the resting drummer never bounces');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.sing-stage').count(), 0);
  await page.click('[data-test="studio-stop"]');
  pass('1.0: Studio key change, count-in, sing-along (and full-screen stage), timeline jump, mixer, WAV export',
    'C→D relabels chords; syllable "' + lit + '" lit on its note; drums muted; ' + wav.suggestedFilename() + ' ' + Math.round(wavBytes.length / 1024) + ' KB, ' + secs.toFixed(1) + 's, rendered in ' + (wavMs / 1000).toFixed(1) + 's');

  // Options: note names, text size; glossary
  await page.click('[data-test="tb-options"]');
  await page.click('[data-test="opt-solfege"]');
  await closeModals(page);
  await page.goto(base + '/index.html#melody');
  assert.equal((await page.locator('.roll-label').last().textContent()).trim(), 'do');
  await page.click('[data-test="tb-options"]');
  await page.click('[data-test="opt-large"]');
  assert.equal(await page.evaluate(() => document.body.classList.contains('text-large')), true);
  await page.click('[data-test="open-glossary"]');
  assert.ok(await page.locator('.glossary dt').count() >= 15);
  await closeModals(page);
  pass('1.0: Options (do-re-mi names, large text) and glossary');

  // Song Spark + shelf search
  await page.goto(base + '/index.html#house');
  await page.click('[data-test="spark-open"]');
  await page.click('[data-test="seed-chords"]');
  await page.click('[data-test="spark-start"]');
  await page.waitForSelector('.house-wrap');
  assert.ok(await page.evaluate(() => !!document.activeElement.matches('#main h1, #main h2')), 'after Start, focus is on the house heading, not lost');
  const chordSeeded = await songState(page);
  const recipeOf = (c) => page.evaluate((x) => (SWH.Music.RECIPES.find((r) => r.chords.join() === x.join()) || {}).id, c);
  const [vRecipe, cRecipe] = [await recipeOf(chordSeeded.chords.verse), await recipeOf(chordSeeded.chords.chorus)];
  assert.ok(vRecipe && cRecipe && vRecipe !== cRecipe, 'chords head start: two different recipes (' + vRecipe + ', ' + cRecipe + ')');
  assert.equal(M_count(chordSeeded.melody.verse), 0, 'chords head start leaves the melody blank');
  assert.equal(chordSeeded.stats.sparkChords, chordSeeded.chords.verse.join() + '|' + chordSeeded.chords.chorus.join(), 'the spark remembers its chords so they earn no free stamps');
  await page.click('[data-test="spark-open"]');
  await page.click('[data-test="seed-hook"]');
  assert.equal(await page.locator('[data-test="seed-hook"]').getAttribute('aria-checked'), 'true');
  await page.click('[data-test="spark-start"]');
  await page.waitForSelector('.house-wrap');
  const sparked = await songState(page);
  assert.ok(await page.evaluate((b) => SWH.Music.STARTER_HOOKS.some((hk) => JSON.stringify(hk.bar) === JSON.stringify(b)), sparked.melody.verse[0]), 'hook opens the verse');
  assert.equal(M_count(sparked.melody.verse), sparked.melody.verse[0].length, 'only the first bar is filled');
  assert.deepEqual(sparked.chords.verse, [null, null, null, null], 'hook head start leaves the chords blank');
  assert.ok(sparked.spark, 'spark rule stored');
  assert.ok(sparked.topic, 'topic preset');
  assert.equal(sparked.mode, 'guided', 'Free Write stays locked until the first song is finished');
  await page.goto(base + '/index.html#lyrics');
  assert.ok(await page.locator('.spark-rule').count());
  await page.evaluate(() => { const S = SWH.Store, lib = SWH.App.lib; ['Alpha Tune', 'Beta Tune'].forEach((t) => { const x = S.createSong({ title: t }); lib.save(x); }); });
  await page.goto(base + '/index.html#shelf');
  await page.fill('[data-test="shelf-search"]', 'alpha');
  assert.equal(await page.locator('.record:not([hidden])').count(), 1);
  assert.equal(await page.locator('.record:not([hidden]) [data-test="concert-song"]').count(), 0, 'a song with the Studio still locked has no Concert');
  await page.fill('[data-test="shelf-search"]', '');
  const concertRec = page.locator('.record', { has: page.locator('[data-test="concert-song"]') }).first();
  const concertTitle = (await concertRec.locator('.record-title').textContent()).trim();
  await concertRec.locator('[data-test="concert-song"]').click();
  await page.waitForSelector('.sing-stage');
  assert.equal(await page.evaluate(() => SWH.App.song.title), concertTitle, 'Concert opens that song');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-test')), 'sing-play', 'Play has focus on the concert stage');
  assert.equal(await page.locator('.band-member').count(), 4);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('.sing-stage')), 'Tab stays on the stage');
  await page.keyboard.press('Escape');
  assert.ok(await page.evaluate(() => !!document.activeElement.matches('#main h1, #main h2')), 'closing the concert stage puts focus on the Studio heading');
  // Remix: a copy to change, compared with an untouched original
  const origId = await page.evaluate(() => SWH.App.song.id);
  const origBefore = await page.evaluate((id) => JSON.stringify(SWH.App.lib.get(id)), origId);
  await page.goto(base + '/index.html#shelf');
  await page.locator('.record[data-song-id="' + origId + '"] [data-test="remix-song"]').click();
  await page.waitForSelector('.remix-compare');
  assert.equal(await page.evaluate(() => SWH.App.song.title), concertTitle + ' (remix)');
  await page.evaluate(() => SWH.App.commit((s) => { s.tempo = 133; }));
  await page.click('[data-test="remix-play-original"]');
  assert.ok(await page.evaluate(() => SWH.Audio.isPlaying()), 'the original plays');
  await page.click('[data-test="remix-play-remix"]');
  await page.click('[data-test="remix-stop"]');
  assert.equal(await page.evaluate((id) => JSON.stringify(SWH.App.lib.get(id)), origId), origBefore, 'remixing leaves the original untouched');

  // Guides notice changes made in the room before theirs (this visit only) and offer to play the result
  // wait for each view to mount: back-to-back hash changes can otherwise skip a room
  const goView = async (v) => { await page.goto(base + '/index.html#' + v); await page.waitForFunction((x) => (SWH.App.room || SWH.App.view) === x, v); };
  for (const r of ['studio', 'structure', 'chords', 'melody']) await goView(r);
  await goView('studio');
  assert.equal(await page.locator('[data-test^="talk-"]').count(), 0, 'no talk when nothing changed');
  await page.evaluate(() => SWH.App.commit((s) => { s.arrangement = s.arrangement.slice().reverse(); }));
  await goView('house');
  await goView('studio');
  await guideSays(page, 'echo', /Timber moved your sections/);
  await page.click('[data-test="talk-old"]');
  assert.ok(await page.evaluate(() => SWH.Audio.isPlaying()), 'old order plays');
  await page.click('[data-test="talk-stop"]');
  assert.equal(await page.evaluate(() => SWH.Audio.isPlaying()), false);
  await page.evaluate(() => SWH.App.commit((s) => { s.chords.verse[0] = s.chords.verse[0] === 'F' ? 'G' : 'F'; }));
  await goView('structure');
  await guideSays(page, 'timber', /Bramble swapped some chords/);
  await page.evaluate(() => SWH.App.commit((s) => { s.melody.chorus[0] = [{ s: 0, l: 2, p: 4 }]; }));
  await goView('chords');
  await guideSays(page, 'bramble', /changed the chorus melody/);
  await page.click('[data-test="talk-hear"]');
  assert.ok(await page.evaluate(() => SWH.Audio.stats.lastKinds.lead > 0), 'the changed melody plays over the chords');
  await page.click('[data-test="talk-stop"]');
  await page.evaluate(() => SWH.App.commit((s) => { s.lyrics.verse1[0] = 'A brand new first line here'; }));
  await goView('melody');
  await guideSays(page, 'pip', /Quill passed me a note/);
  await goView('house');
  await goView('melody');
  assert.equal(await page.locator('[data-test^="talk-"]').count(), 0, 'said once per change');
  assert.deepEqual(errors, [], 'no console errors');
  pass('Guides react to changes from the room before theirs', 'Echo: old vs new order; Timber: new chords; Bramble: changed chorus melody over its chords; Pip: new words; quiet when nothing changed');
  // Adventure Board (after the guided tour): 12 dares recognised from the song as it is now
  await page.evaluate(() => { SWH.App.profile.tutorialDone = true; });
  await goView('house');
  await page.click('[data-test="adventures-open"]');
  assert.equal(await page.locator('.adventure').count(), 12);
  const shown = await page.locator('.adventure.got').evaluateAll((els) => els.map((e) => e.getAttribute('data-adventure')).sort());
  assert.deepEqual(shown, await page.evaluate(() => SWH.Adventures.explored(SWH.App.song).sort()), 'board marks exactly what the song shows');
  assert.ok(!shown.includes('nightowl'));
  await page.click('[data-test="adv-go-nightowl"]');
  await page.waitForFunction(() => SWH.App.room === 'studio');
  await page.evaluate(() => SWH.App.commit((s) => { s.tempo = 70; }));
  await goView('house');
  await page.click('[data-test="adventures-open"]');
  assert.equal(await page.locator('.adventure[data-adventure="nightowl"]').getAttribute('class'), 'adventure got', 'Night Owl Tempo explored at 70 BPM');
  await closeModals(page);
  pass('Adventure Board: 12 dares, marked from the song, Go opens the room', shown.length + ' explored at first; Night Owl Tempo after setting 70 BPM');
  pass('1.0: Song Spark starts a seeded song; shelf search filters; Concert opens the stage; Remix compares with the original', 'spark: "' + sparked.spark + '" in key of ' + sparked.key);
  await browser.close();
}

const M_count = (bars) => bars.reduce((n, b) => n + b.length, 0);

function M_beats(song) {
  const bars = { intro: 2, outro: 3 };
  return song.arrangement.reduce((s, t) => s + (bars[t] || 4) * 4, 0);
}

function SumNotes(bars) { return bars.reduce((s, b) => s + b.length, 0); }

/* Quick first song (SWH PLANv2 #2): six choices, nothing written until the end, stage at the finish. */
async function quickRun(base) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  browsers.push(browser);
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base + '/index.html');
  await page.click('[data-test="step-inside"]');
  for (let i = 0; i < 4; i++) await page.click('[data-test="welcome-next"]');
  await page.waitForSelector('.house-wrap');
  const blank = await songState(page);
  // leaving early changes nothing
  await page.click('[data-test="quick-open"]');
  await page.locator('[data-test^="quick-topic-"]').first().click();
  await page.click('[data-test="quick-next"]');
  await page.fill('[data-test="quick-verse"]', 'Rain taps on the window glass');
  await page.click('[data-test="quick-close"]');
  assert.deepEqual(await songState(page), blank, 'Not now leaves the song exactly as it was');
  // the whole route
  await page.click('[data-test="quick-open"]');
  await page.click('[data-test="quick-next"]');
  assert.match(await page.locator('.quick-need').textContent(), /Pick one/, 'a step asks for its choice');
  await page.locator('[data-test^="quick-topic-"]').first().click();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-checked')), 'true', 'focus stays on the chosen option');
  await page.dblclick('[data-test="quick-next"]');
  assert.equal((await page.locator('.quick-title').textContent()).trim(), 'Give it words', 'a double-click moves on one step, not two');
  await page.locator('.quick-title').focus(); // (the double-click's second click may land in the new text box)
  await page.keyboard.press('Shift+Tab');
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('[aria-modal="true"]')), 'Shift+Tab from the heading stays inside the dialog');
  await page.fill('[data-test="quick-verse"]', 'Rain taps on the window glass');
  await page.click('[data-test="quick-next"]');
  assert.match(await page.locator('.quick-need').textContent(), /one line for the verse and one for the chorus/);
  await page.fill('[data-test="quick-chorus"]', 'Stay a little longer');
  await page.click('[data-test="quick-next"]');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'quick-title', 'each step starts on its heading');
  await page.click('[data-test="quick-hear-recipe-0"]');
  assert.ok(await page.evaluate(() => SWH.Audio.isPlaying()), 'a recipe can be heard');
  await page.click('[data-test="quick-recipe-1"]');
  await page.click('[data-test="quick-next"]');
  await page.click('[data-test="quick-hear-tune"]');
  assert.ok(await page.evaluate(() => SWH.Audio.stats.lastKinds.lead > 0), 'the tune plays');
  await page.click('[data-test="quick-new-tune"]');
  await page.click('[data-test="quick-next"]');
  await page.click('[data-test="quick-shape-cvc"]');
  await page.click('[data-test="quick-next"]');
  await page.fill('[data-test="quick-title"]', 'Window Rain');
  assert.deepEqual(await songState(page), blank, 'nothing is written before the last step');
  await page.evaluate(() => { const t = SWH.UI.toast; window.__toasts = []; SWH.UI.toast = function (m) { window.__toasts.push(m); return t.apply(this, arguments); }; });
  await page.click('[data-test="quick-finish"]');
  await page.waitForSelector('.sing-stage');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-test')), 'sing-play', 'the stage opens with Play ready');
  const st = await songState(page);
  assert.equal(st.title, 'Window Rain');
  assert.equal(st.lyrics.verse1[0], 'Rain taps on the window glass');
  assert.equal(st.lyrics.chorus[0], 'Stay a little longer');
  assert.deepEqual(st.arrangement, ['chorus', 'verse1', 'chorus']);
  assert.ok(st.chords.verse.every(Boolean) && st.chords.chorus.every(Boolean) && st.chords.verse.join() !== st.chords.chorus.join(), 'two different recipes fill both chord pots');
  assert.ok(st.melody.verse.every((b) => b.length) && st.melody.chorus.every((b) => b.length), 'Pip filled all eight bars');
  assert.equal(await page.evaluate(() => SWH.Store.roomUnlocked(SWH.App.song, 'studio')), true, 'the guided tour reaches the Studio');
  await page.waitForTimeout(3000);
  const stampToasts = await page.evaluate(() => window.__toasts.filter((m) => /^Stamp earned|stamps earned at once/.test(m)));
  assert.ok(stampToasts.length <= 2, 'stamps from one quick song arrive as one message, not a stream: ' + JSON.stringify(stampToasts));
  await page.keyboard.press('Escape');
  await page.goto(base + '/index.html#house');
  assert.equal(await page.locator('[data-test="quick-open"]').count(), 0, 'no quick start once the song has words');
  // a shape built in the Structure room survives the quick start
  await page.evaluate(() => { SWH.App.newSong('guided'); SWH.App.commit((x) => { x.arrangement = ['intro', 'verse1', 'chorus', 'outro']; }); });
  await page.goto(base + '/index.html#shelf');
  await page.goto(base + '/index.html#house');
  await page.click('[data-test="quick-open"]');
  await page.locator('[data-test^="quick-topic-"]').first().click();
  await page.click('[data-test="quick-next"]');
  await page.fill('[data-test="quick-verse"]', 'Chalk on the pavement');
  await page.fill('[data-test="quick-chorus"]', 'Draw me home');
  await page.click('[data-test="quick-next"]');
  await page.click('[data-test="quick-recipe-0"]');
  await page.click('[data-test="quick-next"]');
  await page.click('[data-test="quick-next"]');
  assert.match(await page.locator('[data-test="quick-shape-kept"]').textContent(), /Intro, Verse 1, Chorus, Outro/);
  await page.click('[data-test="quick-next"]');
  await page.click('[data-test="quick-finish"]');
  await page.waitForSelector('.sing-stage');
  assert.deepEqual((await songState(page)).arrangement, ['intro', 'verse1', 'chorus', 'outro'], 'the built arrangement is kept');
  await page.keyboard.press('Escape');
  // after the tour, a new guided song's Adventure Board only offers rooms that song has opened
  await page.evaluate(() => { SWH.App.profile.tutorialDone = true; SWH.App.saveProfile(); SWH.App.newSong('guided'); });
  await page.goto(base + '/index.html#shelf');
  await page.goto(base + '/index.html#house');
  await page.click('[data-test="adventures-open"]');
  assert.equal(await page.locator('[data-test="adv-go-twice"]').count(), 1, 'the Lyric Workshop is open');
  assert.equal(await page.locator('[data-test="adv-later-nightowl"]').count(), 1, 'the Studio dare says it opens later');
  assert.equal(await page.locator('[data-test="adv-go-nightowl"]').count(), 0);
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
  pass('Quick first song: six choices, nothing written until the end, stage at the finish',
    'Not now kept the song blank; double-click moves one step; focus stays in the dialog; title, both lines, two recipes, 8 sketched bars and Chorus-Verse-Chorus applied; guided tour reaches the Studio; stamps in one message; a built shape is kept; locked rooms say "later" on the Adventure Board');
  await browser.close();
}

async function iphoneRun(base) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  browsers.push(browser);
  const context = await browser.newContext(Object.assign({}, devices['iPhone 13']));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '/index.html');
  await noOverflow(page, 'title');
  await shot(page, 'iphone-0-title', { fullPage: true });
  await page.tap('[data-test="step-inside"]');
  for (let i = 0; i < 3; i++) await page.tap('[data-test="welcome-next"]');
  await page.tap('[data-test="welcome-next"]');
  await page.waitForSelector('.house-wrap');
  await noOverflow(page, 'house');
  await shot(page, 'iphone-1-house');
  await page.tap('.room-door--lyrics');
  await page.tap('[data-topic="perfect"]');
  await page.locator('#line-verse1-0').tap();
  await page.keyboard.type('Sun on the water');
  await page.tap('[data-section="chorus"]');
  await page.locator('#line-chorus-0').tap();
  await page.keyboard.type('Stay a while');
  await noOverflow(page, 'lyrics');
  await shot(page, 'iphone-2-lyrics', { fullPage: true });
  await page.tap('[data-test="next-room"]');
  await page.waitForSelector('.roll');
  await page.tap('[data-act="place"][data-step="0"][data-deg="4"]');
  await page.tap('[data-act="place"][data-step="2"][data-deg="5"]');
  await page.tap('[data-test="sec-chorus"]');
  await page.tap('[data-act="place"][data-step="0"][data-deg="7"]');
  // Touch drag (CDP touch events) draws a long note; a vertical swipe would scroll instead.
  const cdp = await context.newCDPSession(page);
  await page.tap('[data-test="sec-verse"]');
  await page.tap('.bar-tab[data-bar="1"]');
  await page.locator('[data-act="place"][data-step="1"][data-deg="6"]').scrollIntoViewIfNeeded();
  const t0 = await page.locator('[data-act="place"][data-step="1"][data-deg="6"]').boundingBox();
  const t6 = await page.locator('[data-act="place"][data-step="6"][data-deg="6"]').boundingBox();
  const pt = (b) => [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(t0) });
  for (let k = 1; k <= 6; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: t0.x + t0.width / 2 + (t6.x - t0.x) * k / 6, y: t0.y + t0.height / 2 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  // Chromium treats the first tap after a synthetic swipe as "stop the fling"
  // (it happens on a plain page with no game code too), so let the gesture settle.
  await page.waitForTimeout(300);
  await page.waitForFunction(() => new Promise((res) => { const y = window.scrollY; setTimeout(() => res(window.scrollY === y), 400); }), null, { timeout: 15000, polling: 500 });
  // The first tap after a synthetic swipe only stops Chromium's leftover fling (same on a plain
  // page with no game code), so spend it on a harmless spot, like a player stopping a scroll.
  await page.tap('.room-place');
  await page.waitForTimeout(200);
  const touched = await page.evaluate(() => SWH.App.song.melody.verse[1]);
  assert.deepEqual(touched, [{ s: 1, l: 6, p: 6 }], 'touch drag draws a 6-step note: ' + JSON.stringify(touched));
  const cell = await page.locator('.cell').first().boundingBox();
  const roll = await page.evaluate(() => { const r = document.querySelector('.roll-scroll'); return { sw: r.scrollWidth, cw: r.clientWidth }; });
  await noOverflow(page, 'melody');
  const mkey = await page.locator('.mkey').first().boundingBox();
  assert.ok(mkey.width >= 24 && mkey.height >= 44, 'melody keys are tappable on a phone: ' + Math.round(mkey.width) + 'x' + Math.round(mkey.height));
  await shot(page, 'iphone-3-melody', { fullPage: true });
  await page.tap('[data-test="next-room"]');
  await page.tap('[data-test="recipe-campfire-verse"]');
  await page.tap('[data-test="recipe-midnight-chorus"]');
  await noOverflow(page, 'chords');
  await shot(page, 'iphone-4-chords', { fullPage: true });
  await page.tap('[data-test="next-room"]');
  await page.waitForSelector('.blocks');
  await noOverflow(page, 'structure');
  await shot(page, 'iphone-5-structure', { fullPage: true });
  await page.tap('[data-test="next-room"]');
  await page.tap('[data-test="studio-play"]');
  await page.waitForSelector('.sheet-line.now', { timeout: 4000 });
  await page.tap('[data-test="studio-stop"]');
  await page.tap('[data-test="sing-open"]');
  await page.tap('[data-test="sing-play"]');
  await page.waitForSelector('.sing-current .syl-chunk.on', { timeout: 8000 });
  await noOverflow(page, 'sing-along stage');
  await shot(page, 'iphone-7-sing-stage');
  await page.tap('[data-test="sing-close"]');
  await page.tap('[data-test="studio-stop"]').catch(() => {});
  await noOverflow(page, 'studio');
  await shot(page, 'iphone-6-studio', { fullPage: true });
  await page.tap('[data-test="studio-save"]');
  await page.waitForSelector('.modal--celebrate', { timeout: 4000 });
  await closeModals(page);
  await page.goto(base + '/index.html#/shelf');
  await noOverflow(page, 'shelf');
  assert.deepEqual(errors, []);
  pass('iPhone 13 emulation (Chromium, simulated)', 'tour completed with taps; touch-drag drew a long note; no sideways scrolling on any screen; grid cell ' +
    Math.round(cell.width) + 'x' + Math.round(cell.height) + 'px; note grid ' + (roll.sw > roll.cw ? 'scrolls inside its panel' : 'fits without scrolling'));
  await browser.close();
}

(async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const runs = { desktop: desktopRun, features: featuresRun, quick: quickRun, safety: saveSafetyRun, regressions: reviewRegressionsRun, iphone: iphoneRun };
    for (const k of Object.keys(runs)) if (!ONLY || ONLY === k) await runs[k](base);
    console.log('\n' + results.length + ' checks passed.');
  } catch (e) {
    console.error('\nFAIL  ' + (e && e.message));
    console.error(e && e.stack);
    process.exitCode = 1;
  } finally {
    for (const b of browsers) { try { await b.close(); } catch (e) { /* closed */ } }
    server.close();
  }
})();
