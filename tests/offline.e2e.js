// Offline play, on a test website on this computer (made-up saves only; Chromium, not Safari or a real iPhone).
//   node tests/offline.e2e.js [folder of the game]
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http');
const { chromium, devices } = (() => { try { return require('playwright'); } catch (e) { return require('/opt/npm-tools/node_modules/playwright'); } })();
const SRC = path.resolve(process.argv[2] || path.join(__dirname, '..')), TITLE = /Songwriting House/, READY = 'body:not([data-view="loading"])';
const site = fs.mkdtempSync(path.join(os.tmpdir(), 'offline-')), game = path.join(site, 'play');
const COPY = ['index.html', 'css', 'js', 'sw.js']; fs.mkdirSync(game); for (const n of COPY || fs.readdirSync(SRC)) if (fs.existsSync(path.join(SRC, n))) fs.cpSync(path.join(SRC, n), path.join(game, n), { recursive: true });
let mode = 'ok', pass = 0, fail = 0; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (n, good, x) => { console.log((good ? '  ok   ' : '  FAIL ') + n + (good || x === undefined ? '' : '  ' + JSON.stringify(x).slice(0, 400))); good ? pass++ : fail++; };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png' };
const srv = http.createServer(async (q, r) => {
  if (mode === 'busy') { r.writeHead(503, { 'content-type': 'text/html' }); return r.end('<h1>busy</h1>'); }
  let f = path.join(game, decodeURIComponent(q.url.replace(/^\/play/, '').split('?')[0])); if (f.endsWith(path.sep) || f === game) f = path.join(f, 'index.html');
  if (mode === 'slow' && /index\.html$/.test(f)) await sleep(8000);
  if (!q.url.startsWith('/play') || !f.startsWith(game) || !fs.existsSync(f) || (mode === 'broken' && /\.js$/.test(f) && !f.endsWith('sw.js'))) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(fs.readFileSync(f)); });
(async () => {
  await new Promise((k) => srv.listen(0, '127.0.0.1', k)); const URL = `http://127.0.0.1:${srv.address().port}/play/`, Q = '?offline-test';
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), c = await b.newContext({ ...devices['iPhone 13'] }), p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const up = async () => { try { await p.waitForSelector(READY, { state: 'attached', timeout: 25000 }); return TITLE.test(await p.title()); } catch (e) { return false; } };
  const isNew = () => p.evaluate(() => !!document.querySelector('[src*=newer1],[href*=newer1]')).catch(() => false);   // some games set their own title
  const names = () => p.evaluate(async () => { const o = {}; for (const k of await caches.keys()) o[k] = (await (await caches.open(k)).keys()).map((r) => r.url.replace(/^.*\/play\//, '')); return o; });
  await p.goto(URL); await up(); await sleep(800);
  check('on this computer\'s own address nothing is kept unless a test asks for it', !(await p.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))));
  await p.goto(URL + Q); await up(); await p.evaluate(() => { localStorage.setItem('other-game', 'mine'); return caches.open('other-game-1').then((c) => c.put('./x', new Response('x'))); });
  const kept = await p.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), 20000))])); await sleep(500);
  const n1 = await names(), own = Object.keys(n1).find((k) => /-offline-1$/.test(k)); check('after one visit the game and every file it needs are kept', kept && own && n1[own].length > 5, n1);
  await c.setOffline(true); await p.goto(URL + Q).catch(() => {}); check('with the connection off, the game opens and starts', await up());
  const other = await p.goto(URL + 'nothing-here.html').then(() => false, () => true); check('another address is not answered with the game', other);
  await c.setOffline(false); mode = 'busy'; await p.goto(URL + Q).catch(() => {}); check('while the website answers "busy", the kept copy opens', await up());
  mode = 'slow'; const t = Date.now(); await p.goto(URL + Q, { waitUntil: 'commit' }); const s = (Date.now() - t) / 1000; check(`on a very slow connection the kept copy opens after 3 seconds (${s.toFixed(1)} s)`, s < 6 && await up()); await sleep(6000); mode = 'ok';
  // half a new version: the page is new but its files are not there yet. The old, whole copy must stay the one that opens offline
  const page = fs.readFileSync(path.join(game, 'index.html'), 'utf8'), v = page.match(/\?v=([^"]+)"/g).pop(); const newer = page.replace('<title>', '<title>NEWER ').split(v).join('?v=newer1"');
  fs.writeFileSync(path.join(game, 'index.html'), newer); mode = 'broken'; await p.goto(URL + Q).catch(() => {}); await sleep(2500); await c.setOffline(true); await p.goto(URL + Q).catch(() => {});
  check('a half-published new version does not spoil the kept copy: the old one still opens whole', await up() && !(await isNew()), await p.title());
  await c.setOffline(false); mode = 'ok'; await p.goto(URL + Q); check('a new version is shown at once, not the old copy', await up() && await isNew(), await p.title()); await sleep(4000);
  await c.setOffline(true); await p.goto(URL + Q).catch(() => {}); check('and then opens without a connection', await up() && await isNew(), await p.title());
  const n2 = await names(); check('a newer copy replaced the old one; another game\'s copy and saves are left alone', n2[own].some((u) => /newer1/.test(u)) && n2['other-game-1'].length === 1 && (await p.evaluate(() => localStorage.getItem('other-game'))) === 'mine', n2);
  check('no page errors', !errs.filter((e) => !/Loading|import|fetch/i.test(e)).length, errs);
  await b.close(); srv.close(); fs.rmSync(site, { recursive: true, force: true }); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
