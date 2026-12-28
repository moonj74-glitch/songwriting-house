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
    function scan(done) {
      var found = Object.create(null), sent = false;
      // A real owner disappears when its document closes, even on a crash.
      var locks, channel, present = new Set();
      try {
        locks = navigator.locks;
        if (locks) locks.request(prefix + owner, function () {
          return new Promise(function () {});
        }).catch(function () {});
      } catch (e) { locks = null; }
      if (!locks) try {
        channel = new BroadcastChannel(prefix);
        channel.onmessage = function (e) {
          if (e.data === '?') channel.postMessage(prefix + owner);
          else present.add(e.data);
        };
      } catch (e) { channel = null; }
      var offer = done;
      done = function (records) {
        function finish() { offer(records.filter(function (r) { return !present.has(prefix + r.owner); })); }
        if (!records.length) return finish();
        if (channel) { channel.postMessage('?'); setTimeout(finish, 120); return; }
        if (!locks) return finish();
        locks.query().then(function (state) {
          state.held.forEach(function (lock) { present.add(lock.name); });
          finish();
        }, finish);
      };
      function send() {
        if (sent) return;
        sent = true;
        var valid = Object.values(found).filter(function (r) {
          var q = r && r.quick;
          if (q && (!Number.isInteger(q.step) || q.step < 0 || q.step > 5 ||
              !Array.isArray(q.recipes) || !Number.isFinite(q.seed) ||
              !['vcvc', 'cvc'].includes(q.shape) ||
              ![q.verse, q.chorus, q.title].every(function (v) { return typeof v === 'string'; }))) return false;
          return r && typeof r.key === 'string' && r.key.startsWith(prefix) &&
            r.owner !== owner && r.song && r.song.schema === S.SCHEMA &&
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
      if (!storage) { failed(); send(); return; }
      try {
        Object.keys(storage).filter(function (k) { return k.startsWith(prefix); }).forEach(function (k) {
          try { var r = JSON.parse(storage.getItem(k)); if (r && r.key === k) found[k] = r; } catch (e) {}
        });
      } catch (e) {}
      try {
        var req = indexedDB.open('swh.pending.v1', 1);
        req.onupgradeneeded = function () { req.result.createObjectStore('pending'); };
        req.onerror = req.onblocked = function () { failed(); send(); };
        req.onsuccess = function () {
          db = req.result;
          db.onversionchange = function () { db.close(); failed(); };
          var read = db.transaction('pending').objectStore('pending').getAll();
          read.onsuccess = function () {
            read.result.forEach(function (r) { if (r && !found[r.key]) found[r.key] = r; });
            // Only sweep abandoned receipts after a successful database read.
            try {
              Object.keys(storage).forEach(function (k) {
                if (k.startsWith(receipt(prefix)) && !found[k.slice(receipt('').length)] &&
                    Number(storage.getItem(k)) < Date.now() - 60000) storage.removeItem(k);
              });
            } catch (e) {}
            send();
          };
          read.onerror = send;
          queued.forEach(function (pair) { mirror(pair[0], pair[1]); }); queued = [];
        };
      } catch (e) { failed(); send(); }
    }
    function receipt(key) { return 'swh.flushed.' + key; }
    function drop(key) {
      try { storage.removeItem(key); } catch (e) {}
      mirror(null, key);
      try { if (storage.getItem(receipt(key))) storage.removeItem(receipt(key)); } catch (e) {}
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
      if (song && r && r.song && song !== SWH.App.song &&
          JSON.stringify(S.cloneSong(song)) !== JSON.stringify(S.cloneSong(r.song))) return;
      var prior = r ? r.key : kept[slot];
      if (r) { if (r.old) drop(r.old); delete slots[slot]; }
      if (!song) { if (prior) drop(prior); delete kept[slot]; return; }
      // "Saved" comes seconds before the browser has localStorage on the disk: the second copy holds what was saved that long.
      var key = kept[slot] = prefix + owner + '.' + S.uid();
      var until = Date.now() + 30000;
      // Replace the draft in one transaction, never delete it before the put.
      mirror({ key: key, owner: owner, song: S.cloneSong(song), until: until }, prior);
      if (r) try { storage.removeItem(r.key); } catch (e) {}
      // Ordered after the shelf in localStorage. If it survives a restart, this
      // save arrived too, even when another tab subsequently changed or removed it.
      if (!mirrorFailed) try { storage.setItem(receipt(key), String(until)); } catch (e) {}
      setTimeout(function () {
        if (kept[slot] === key) { drop(key); delete kept[slot]; }
        else try { storage.removeItem(receipt(key)); } catch (e) {}
      }, 30000);
    }
    // The copy in localStorage must never take the room the song itself needs. It steps aside (the one in IndexedDB stays);
    // when that did not help, the function handed back puts it in its place again.
    function stepAside(slot) {
      var r = slots[slot];
      if (!r) return null;
      var texts = (r.old ? [r.key, r.old] : [r.key]).map(function (k) {
        var t = null; try { t = storage.getItem(k); if (t !== null) storage.removeItem(k); } catch (e) {}
        return [k, t];
      }).filter(function (x) { return x[1] !== null; });
      if (!texts.length) return null;
      return function () { texts.forEach(function (x) { try { storage.setItem(x[0], x[1]); } catch (e) {} }); };
    }
    return { scan: scan, save: save, drop: drop, clear: clear, stepAside: stepAside };
  };

  SWH.offerRecovery = function (app, records) {
    function next() {
      if (!records.length) return;
      if (document.querySelector('[aria-modal=true]')) { setTimeout(next, 300); return; }
      var r = records.shift(), s = S.cloneSong(r.song), old = app.lib.peek(s.id);
      var arrived = false;
      try { arrived = r.until && localStorage.getItem('swh.flushed.' + r.key) === String(r.until); } catch (e) {}
      if (!r.quick && (arrived || (old && JSON.stringify(old) === JSON.stringify(s)))) {
        // Another tab opening must not shorten the original 30-second grace.
        if (r.until > Date.now()) setTimeout(function () { app.journal.drop(r.key); }, r.until - Date.now());
        else app.journal.drop(r.key);
        next(); return;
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
