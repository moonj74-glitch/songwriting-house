/*
 * The title page on a phone held sideways, a phone upright and a computer: the name and the first button are in view.
 * Run: node tests/sideways.e2e.js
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
  for (const [name, width, height, all] of [['phone sideways', 844, 390, true], ['small phone sideways', 667, 375, true], ['computer', 1280, 800, true], ['phone upright', 390, 844, false]]) {
    const p = await (await browser.newContext({ viewport: { width, height }, hasTouch: true })).newPage();
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(url);
    const box = (s) => p.locator(s).first().evaluate((e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; });
    const button = await box('[data-test=step-inside]'), logo = await box('.logo');
    if (all) assert.ok(logo.top >= 0 && button.bottom <= height, `${name}: the name starts at ${logo.top}, the button ends at ${button.bottom} of ${height}`);
    else assert.ok(button.top < height, `${name}: the button starts at ${button.top} of ${height}`);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': nothing off the side');
    await p.click('[data-test=step-inside]');
    await p.waitForFunction(() => !document.querySelector('[data-test=step-inside]'));
    assert.deepEqual(errors, []);
    console.log('PASS  ' + name);
    await p.context().close();
  }
  await browser.close(); server.close();
  console.log('ALL PASSED');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
