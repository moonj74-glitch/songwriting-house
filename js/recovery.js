/* Pending work never participates in the shelf's merge or replaces a saved song. */
(function (SWH) {
  'use strict';
  var S = SWH.Store, UI = SWH.UI, h = UI.h;
  SWH.recovery = function (storage) {
    var prefix = 'swh.pending.v1.', owner = S.uid(), slots = Object.create(null), kept = Object.create(null);
    var db, queued = [], mirrorFailed = false;
    // Chromium can buffer localStorage beyond the life of its browser process.
    // Start a second transaction immediately, without blocking the editor on it.
    function mirror(add, remove) {
      if (mirrorFailed) return;
      if (!db) { queued.push([add, remove]); return; }
      try {
        var tx = db.transaction('pending', 'readwrite', { durability: 'strict' });
        var store = tx.objectStore('pending');
        if (add) store.put(add, add.key);
        if (remove) store.delete(remove);
        tx.onabort = failed;
        if (tx.commit) tx.commit();
      } catch (e) { failed(); }
    }
    function failed() { mirrorFailed = true; queued = []; }
    // While this tab is open it holds its own work, so no other tab needs to offer it. The browser frees the lock when the tab goes.
    var locks = storage && navigator.locks;
    if (locks) try { locks.request(prefix + owner, function () { return new Promise(function () {}); }).catch(function () {}); } catch (e) { locks = null; }
    // Any tab that saves or deletes a song makes every second copy of an earlier save of it out of date.
    function supersede(id) {
      if (mirrorFailed || !db) return;
      try {
        db.transaction('pending', 'readwrite', { durability: 'strict' }).objectStore('pending').openCursor().onsuccess = function (e) {
          var c = e.target.result;
          if (!c) return;
          if (c.value && c.value.saved && c.value.song && c.value.song.id === id) c.delete();
          c.continue();
        };
      } catch (e) {}
    }
    function scan(done, late) {
      var found = Object.create(null), sent = false;
      function send() {
        if (sent) return;
        sent = true;
        if (!locks) { give([]); return; }
        locks.query().then(function (q) { give(q.held.map(function (l) { return l.name; })); }, function () { give([]); });
      }
      function give(open) {
        // A tab that was closed a moment ago can still hold its lock: look once more, only for what it hid.
        var hidden = Object.values(found).map(function (r) { return r && r.owner; }).filter(function (o) { return o !== owner && open.includes(prefix + o); });
        if (hidden.length && !late) setTimeout(function () { scan(done, hidden); }, 3000);
        var valid = Object.values(found).filter(function (r) {
          var q = r && r.quick;
          if (q && (!Number.isInteger(q.step) || q.step < 0 || q.step > 5 ||
              !Array.isArray(q.recipes) || !Number.isFinite(q.seed) ||
              !['vcvc', 'cvc'].includes(q.shape) ||
              ![q.verse, q.chorus, q.title].every(function (v) { return typeof v === 'string'; }))) return false;
          return r && typeof r.key === 'string' && r.key.startsWith(prefix) &&
            r.owner !== owner && !open.includes(prefix + r.owner) && (!late || late.includes(r.owner)) && r.song && r.song.schema === S.SCHEMA &&
            typeof r.song.id === 'string' && r.song.lyrics;
        });
        // Only suppress a validated predecessor from this very writer and slot.
        var stale = new Set();
        valid.forEach(function (r) {
          var prev = found[r.previous];
          if (prev && prev !== r && valid.includes(prev) && prev.owner === r.owner &&
              prev.song.id === r.song.id && !!prev.quick === !!r.quick) stale.add(prev.key);
        });
        stale.forEach(drop);
        done(valid.filter(function (r) { return !stale.has(r.key); }));
      }
      function read() {
        var all = db.transaction('pending').objectStore('pending').getAll();
        all.onsuccess = function () {
          all.result.forEach(function (r) { if (r && !found[r.key]) found[r.key] = r; });
          send();
        };
        all.onerror = send;
      }
      if (!storage) { failed(); send(); return; }
      try {
        Object.keys(storage).filter(function (k) { return k.startsWith(prefix); }).forEach(function (k) {
          try { var r = JSON.parse(storage.getItem(k)); if (r && r.key === k) found[k] = r; } catch (e) {}
        });
      } catch (e) {}
      if (late && !db) { send(); return; }
      if (db) try { read(); return; } catch (e) { failed(); send(); return; }
      try {
        var req = indexedDB.open('swh.pending.v1', 1);
        req.onupgradeneeded = function () { req.result.createObjectStore('pending'); };
        req.onerror = req.onblocked = function () { failed(); send(); };
        req.onsuccess = function () {
          db = req.result;
          db.onversionchange = function () { db.close(); failed(); };
          read();
          queued.forEach(function (pair) { mirror(pair[0], pair[1]); }); queued = [];
        };
      } catch (e) { failed(); send(); }
    }
    function drop(key) {
      try { storage.removeItem(key); } catch (e) {}
      mirror(null, key);
    }
    function save(slot, song, quick) {
      if (!storage) return false;
      var prev = slots[slot], key = prefix + owner + '.' + S.uid();
      var text = JSON.stringify({ key: key, owner: owner, song: song, quick: quick, previous: prev && prev.key });
      var r = JSON.parse(text);
      // A page can close between any two calls. Checkpoint synchronously first.
      try {
        storage.setItem(key, text);
        if (storage.getItem(key) !== text) throw Error('refused');
      } catch (e) {
        slots[slot] = { key: key, old: prev && (prev.old || prev.key) };
        return false;
      } finally {
        mirror(r, (prev && prev.key) || kept[slot]);
        delete kept[slot];
      }
      if (prev) {
        try { storage.removeItem(prev.key); if (prev.old) storage.removeItem(prev.old); } catch (e) {}
      }
      slots[slot] = r;
      return true;
    }
    function clear(slot, song) {
      var r = slots[slot];
      if (slot.startsWith('song:')) supersede(slot.slice(5));
      if (song && r && r.song && song !== SWH.App.song &&
          JSON.stringify(S.cloneSong(song)) !== JSON.stringify(S.cloneSong(r.song))) return;
      if (r) { drop(r.key); if (r.old) drop(r.old); delete slots[slot]; }
      delete kept[slot];
      if (!song) return;
      // "Saved" comes seconds before the browser has localStorage on the disk: the second copy holds what was saved that long.
      var key = kept[slot] = prefix + owner + '.' + S.uid();
      mirror(JSON.parse(JSON.stringify({ key: key, owner: owner, song: song, saved: true })));
      setTimeout(function () { if (kept[slot] === key) { mirror(null, key); delete kept[slot]; } }, 30000);
    }
    // The copy in localStorage must never take the room the song itself needs. It steps aside (the one in IndexedDB stays);
    // the function handed back returns it when that did not help, and a Quick Start draft in any case, if there is room.
    function stepAside() {
      var texts = Object.keys(slots).map(function (s) { return slots[s].key; }).map(function (k) {
        var t = null; try { t = storage.getItem(k); if (t !== null) storage.removeItem(k); } catch (e) {}
        return [k, t];
      }).filter(function (x) { return x[1] !== null; });
      if (!texts.length) return null;
      return function (saved) { texts.forEach(function (x) { if (saved && !JSON.parse(x[1]).quick) return; try { storage.setItem(x[0], x[1]); } catch (e) {} }); };
    }
    return { scan: scan, save: save, drop: drop, clear: clear, stepAside: stepAside };
  };

  SWH.offerRecovery = function (app, records) {
    function next() {
      if (!records.length) return;
      if (document.querySelector('[aria-modal=true]')) { setTimeout(next, 300); return; }
      var r = records.shift(), s = S.cloneSong(r.song), old = app.lib.peek(s.id);
      if (!r.quick && old && JSON.stringify(old) === JSON.stringify(s)) {
        app.journal.drop(r.key); next(); return;
      }
      UI.modal({
        title: r.quick ? 'Resume Quick Start?' : 'Recover unfinished work?',
        body: h('p', null, s.title + ' · ' + UI.formatDate(s.updatedAt) +
          '. This may be open in another tab. The saved song will not be replaced.'),
        actions: [
          { label: 'Later' },
          { label: 'Backup', onClick: function () {
            var backup = S.duplicateSong(s);
            if (r.quick) {
              backup.lyrics.verse1[0] = r.quick.verse;
              backup.lyrics.chorus[0] = r.quick.chorus;
              if (r.quick.title) backup.title = r.quick.title;
            }
            UI.downloadText('pending.json', S.exportSongs([backup]));
            return true;
          } },
          r.quick ? { label: 'Resume', test: 'resume-quick', onClick: function (api) {
            api.close();
            app.leaveSong(function () {
              var fresh = app.newSong(s.mode);
              if (!fresh) return;
              // Keep the draft's musical starting point, never its old shelf identity.
              Object.assign(fresh, S.cloneSong(s), {
                id: fresh.id, mode: fresh.mode, createdAt: fresh.createdAt, updatedAt: Date.now()
              });
              fresh.flags.saved = false;
              app.go('house'); app.showQuickStart(r);
            });
          } } : { label: 'Save as new song', test: 'recover-copy', onClick: function () {
            var copy = S.duplicateSong(s);
            copy.title = s.title.slice(0, 68) + ' (recovered)';
            if (app.lib.importSong(copy) !== true) {
              UI.toast('Could not save a copy. Keep a backup.', 'warn'); return true;
            }
            app.journal.drop(r.key);
            if (!app.song) app.openSong(copy.id);
            app.refreshView();
            UI.toast('Recovered a separate song on the shelf.', 'good');
          } }
        ], onClose: function () { setTimeout(next, 0); }
      });
    }
    next();
  };

  SWH.downloadCollection = function (songs, damaged) {
    var parts = [], limit = 2 * 1024 * 1024;
    function split(list, raw) {
      var text = S.exportSongs(list, raw), mid = Math.floor(list.length / 2);
      if (new Blob([text]).size <= limit) { parts.push(text); return; }
      if (mid) { split(list.slice(0, mid), raw); split(list.slice(mid)); }
      else if (list.length && raw && Object.keys(raw).length) { split(list); split([], raw); }
      else parts.push(text);
    }
    split(songs, damaged);
    if (parts.length === 1 && new Blob(parts).size <= limit) {
      UI.downloadText('Songwriting House backup.json', parts[0]); return;
    }
    UI.modal({ title: 'Keep every part of this backup', body: [
      h('p', null, 'Download each part separately. Import the song parts one at a time.'),
      parts.map(function (t, i) {
        var label = 'Part ' + (i + 1) + ' of ' + parts.length;
        if (new Blob([t]).size > limit || !JSON.parse(t).songs.length) label += ' (archive only, not importable)';
        return h('button', { class: 'btn', 'data-test': 'backup-part', onclick: function () {
          UI.downloadText('Songwriting House ' + (i + 1) + ' of ' + parts.length + '.json', t);
        } }, label);
      })
    ] });
  };
})(window.SWH);
