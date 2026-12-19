/*
 * Performance check under 4x CPU throttling with an iPhone 13 viewport.
 * This is a SIMULATED slow phone in Chromium, not real hardware.
 * Run: node tools/perf.js   (needs the playwright package with Chromium)
 * Reference on Nov 15 2026: Play on a 12-section song ~37 ms, frames ~16.5 ms, grid edit ~14 ms.
 */
const path = require('path');
const { chromium, devices } = require('playwright');
const PAGE = require('url').pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href; // works on Windows, macOS and Linux
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext(devices['iPhone 13']);
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await p.goto(PAGE);
  await p.tap('[data-test="step-inside"]');
  for (let i = 0; i < 4; i++) await p.tap('[data-test="welcome-next"]');
  await p.evaluate(() => {
    SWH.App.commit((s) => {
      s.mode = 'free'; s.tempo = 70;
      s.arrangement = ['intro','verse1','chorus','verse2','chorus','bridge','chorus','verse3','chorus','brk','chorus','outro'];
      ['verse','chorus','bridge'].forEach((k) => { s.melody[k] = SWH.Music.sketchMelody([8,8,8,8], ['C','G','Am','F'], { seed: 3 }); s.chords[k] = ['C','G','Am','F']; });
      s.sound.groove = 'backbeat'; s.sound.chords = 'strum';
      ['verse1','chorus','verse2','verse3','bridge'].forEach((k) => s.lyrics[k] = ['one two three four five six seven eight','a b c d','e f g h','i j k l']);
    });
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const out = {};
  await p.goto(PAGE + '#studio');
  await p.waitForSelector('[data-test="studio-play"]');
  out.playClickToScheduled = await p.evaluate(async () => {
    const t0 = performance.now();
    document.querySelector('[data-test="studio-play"]').click();
    const t1 = performance.now();
    return { ms: Math.round(t1 - t0), events: SWH.Audio.stats.lastEventCount };
  });
  // frame timing during playback
  out.frames = await p.evaluate(() => new Promise((res) => {
    const ts = []; let last = performance.now();
    function f(t) { ts.push(t - last); last = t; if (ts.length < 120) requestAnimationFrame(f); else res({ avg: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(1), worst: Math.round(Math.max(...ts)), over50: ts.filter((x) => x > 50).length }); }
    requestAnimationFrame(f);
  }));
  await p.evaluate(() => SWH.Audio.stop());
  await p.goto(PAGE + '#melody');
  await p.waitForSelector('.roll');
  out.gridEdit = await p.evaluate(() => {
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) document.querySelector(`[data-act="place"][data-step="${i}"][data-deg="3"]`).click();
    return Math.round((performance.now() - t0) / 5);
  });
  out.lyricKeystroke = await (async () => {
    await p.goto(PAGE + '#lyrics');
    await p.waitForSelector('#line-verse1-1');
    return p.evaluate(() => { const i = document.querySelector('#line-verse1-1'); const t0 = performance.now(); for (let k = 0; k < 10; k++) { i.value += 'x'; i.dispatchEvent(new Event('input', { bubbles: true })); } return Math.round((performance.now() - t0) / 10); });
  })();
  console.log(JSON.stringify(out));
  await b.close();
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
