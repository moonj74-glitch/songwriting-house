// What the keyboard reaches is never left under the top bar (1.0.4). Made-up songs only; Chromium.
//   node tests/keyboard.e2e.js [folder of the game]
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = (() => { try { return require('playwright'); } catch (e) { return require('/opt/npm-tools/node_modules/playwright'); } })();
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..')), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
(async () => {
  await new Promise((k) => srv.listen(0, '127.0.0.1', k)); const b = await chromium.launch(); let fails = 0, checks = 0; const errs = [];
  for (const [w, h] of [[1000, 620], [375, 600]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
    for (const room of ['lyrics', 'melody', 'chords', 'structure', 'studio']) {
      await p.evaluate((r) => { const A = SWH.App; A.profile.tutorialDone = true; A.profile.welcomed = true; if (!A.song) A.newSong('free'); A.go(r); }, room); await p.waitForTimeout(600);
      // from the bottom of the page back to the top, one Shift+Tab at a time
      await p.evaluate(() => { scrollTo(0, document.documentElement.scrollHeight); const f = [...document.querySelectorAll('button,input,a,[tabindex="0"]')].filter((e) => e.offsetParent); f[f.length - 1].focus(); });
      const under = []; let stops = 0;
      for (let i = 0; i < 90; i++) {
        await p.keyboard.press('Shift+Tab');
        const o = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body || e.closest('#topbar')) return null; const r = e.getBoundingClientRect(), t = document.getElementById('topbar').getBoundingClientRect();
          return { name: (e.getAttribute('aria-label') || e.textContent || e.id).trim().slice(0, 30), under: r.top < t.bottom - 2 && r.height < innerHeight - t.bottom }; });
        if (!o) break; stops++; if (o.under) under.push(o.name);
      }
      const ok = stops > 5 && !under.length; checks++; if (!ok) fails++;
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${w} x ${h}, ${room}: nothing the keyboard reaches is under the top bar  (${stops} stops${under.length ? ', ' + under.length + ' under it: ' + under.slice(0, 3).join(' | ') : ''})`);
    }
  }
  checks++; if (errs.length) fails++; console.log(errs.length ? 'FAIL  page errors ' + errs.join(' | ') : 'PASS  no page errors');
  await b.close(); srv.close(); console.log(fails ? `${fails} of ${checks} FAILED` : `ALL ${checks} PASS`); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
