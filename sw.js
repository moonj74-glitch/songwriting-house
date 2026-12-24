/* Songwriting House: offline play. After one visit the game opens without a connection.
   - The newest page is always asked for first. With no connection, no answer within 3 seconds, or a busy website, the copy kept
     from the last visit is used.
   - A new page only replaces the kept one after every file it needs has been kept too, so old and new files are never mixed.
   - Only the game's own files are kept. Saves live in the page's own storage and are never read or changed here.
   - Other games on the same website share this browser's list of copies, so only this game's own is ever touched.
   Nothing in this file has to change when the game does. */
const CACHE = 'songwriting-house-offline-1', HOME = new URL('./', self.location).href;
const ok = (res) => res && res.ok && !res.redirected;
/* every file a page or script names: src/href in a page; "import ... from './x.js'" (beside the script) and './assets/...' (beside the page) in scripts */
function named(text, base, isPage) {
  const out = new Set(), add = (name, from) => { const u = new URL(name, from); if (u.href.startsWith(HOME) && u.pathname !== self.location.pathname) out.add(u.href); };
  if (isPage) for (const m of text.matchAll(/(?:src|href)="([^":#]+\.(?:js|css|png|jpg|svg|webmanifest)(?:\?[^"]*)?)"/g)) add(m[1], HOME);
  else {
    for (const m of text.matchAll(/(?:\bfrom|\bimport|\bimport\()\s*["'](\.{1,2}\/[^"'\s]+\.js(?:\?[^"']*)?)["']/g)) add(m[1], base);
    for (const m of text.matchAll(/["'`](\.\/assets\/[^"'`\s]+\.(?:png|jpg|svg|mp3|json)(?:\?[^"'`]*)?)["'`]/g)) add(m[1], HOME);
  }
  return out;
}
/* keeps a page and all it needs; throws (and changes nothing that is in use) if any file cannot be had */
async function keep(page) {
  const cache = await caches.open(CACHE), html = await page.clone().text(), old = await cache.match(HOME), same = old && (await old.text()) === html;
  const seen = new Set(), todo = [...named(html, HOME, true)];
  while (todo.length) {
    const url = todo.pop(); if (seen.has(url)) continue; seen.add(url);
    let res = same || /\?/.test(url) ? await cache.match(url) : null;
    if (!res) { const got = await fetch(url, { cache: 'no-cache' }); if (!ok(got)) throw new Error('not kept: ' + url); await cache.put(url, got.clone()); res = got; }
    if (/\.js(\?|$)/.test(url) && !/\/vendor\//.test(url)) for (const u of named(await res.text(), url, false)) todo.push(u);
  }
  await cache.put(HOME, page);
  /* files of the page before this one stay until the next change: a window may still be opening it */
  if (same || !old) { for (const r of await cache.keys()) if (r.url !== HOME && !seen.has(r.url)) await cache.delete(r); }
}
self.addEventListener('install', (e) => {
  e.waitUntil(fetch(HOME, { cache: 'no-cache' }).then((page) => { if (!ok(page)) throw new Error('page not ready'); return keep(page); }).then(() => self.skipWaiting()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url); if (req.method !== 'GET' || !url.href.startsWith(HOME)) return;
  const cached = (key) => caches.open(CACHE).then((c) => c.match(key));
  if (req.mode !== 'navigate') {
    /* a file: a versioned one (?v=) comes from its kept copy, which is refreshed for next time; any other is asked for first */
    const net = fetch(req);
    if (!url.search) { e.respondWith(net.catch(() => cached(url.href).then((c) => c || Response.error()))); return; }
    e.waitUntil(net.then((res) => (ok(res) ? caches.open(CACHE).then((c) => { const copy = res.clone(); return c.match(url.href).then((had) => (had ? c.put(url.href, copy) : null)); }) : null)).catch(() => {}));
    e.respondWith(cached(url.href).then((c) => c || net)); return;
  }
  if (url.pathname !== new URL(HOME).pathname && url.pathname !== new URL(HOME).pathname + 'index.html') return;
  const net = fetch(req);
  e.waitUntil(net.then((res) => (ok(res) ? keep(res.clone()) : null)).catch(() => {}));
  e.respondWith(new Promise((resolve, reject) => {
    const slow = setTimeout(() => cached(HOME).then((c) => { if (c) resolve(c); }, () => {}), 3000);
    net.then((res) => { clearTimeout(slow); if (res.status >= 500) return cached(HOME).then((c) => resolve(c || res)); resolve(res); })
      .catch((err) => { clearTimeout(slow); cached(HOME).then((c) => (c ? resolve(c) : reject(err)), () => reject(err)); });
  }));
});
