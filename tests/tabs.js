/*
 * A small model of how browsers share localStorage between tabs in different processes: each tab reads its
 * own copy, the browser puts all writes in one order, and other tabs hear about them later. Seeded, no real data.
 */
'use strict';
function random(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function browser() {
  const disk = {}, queue = [], tabs = [];
  const get = (o, k) => Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null;
  function open(onEvent) {
    const cache = { ...disk }, pending = {}, inbox = [];
    const tab = { inbox, onEvent, closed: false };
    const write = (k, v) => { if (v === null) delete cache[k]; else cache[k] = v; pending[k] = (pending[k] || 0) + 1; queue.push({ tab, k, v }); };
    tab.storage = { getItem: (k) => get(cache, k), setItem: (k, v) => write(k, String(v)), removeItem: (k) => write(k, null),
      key: (i) => Object.keys(cache)[i] ?? null, get length() { return Object.keys(cache).length; } };
    tab.hear = () => {
      const m = inbox.shift();
      if (!m || tab.closed) return;
      if (m.ack) { pending[m.k]--; return; }
      if (!pending[m.k]) { if (m.v === null) delete cache[m.k]; else cache[m.k] = m.v; }
      if (tab.onEvent) tab.onEvent({ key: m.k, oldValue: m.old, newValue: m.v });
    };
    tabs.push(tab);
    return tab;
  }
  /* The browser takes the next write in line. */
  function commit() {
    const w = queue.shift();
    if (!w) return;
    const old = get(disk, w.k);
    if (w.v === null) delete disk[w.k]; else disk[w.k] = w.v;
    tabs.filter((t) => !t.closed).forEach((t) => t.inbox.push(t === w.tab ? { ack: true, k: w.k } : { k: w.k, v: w.v, old }));
  }
  function settle() { for (let i = 0; i < 10000 && (queue.length || tabs.some((t) => t.inbox.length)); i++) { commit(); tabs.forEach((t) => t.hear()); } }
  return { open, commit, settle, disk, tabs, busy: () => queue.length };
}
module.exports = { browser, random };
