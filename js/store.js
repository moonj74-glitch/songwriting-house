/*
 * Songwriting House — song model, local library, profile, export/import.
 * Storage is injected so the logic can be tested in Node.
 */
(function (root, factory) {
  var mod = factory(root && root.SWH && root.SWH.Music ? root.SWH.Music : (typeof require === 'function' ? require('./music.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = mod;
  if (root) { root.SWH = root.SWH || {}; root.SWH.Store = mod; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Music) {
  'use strict';

  /* SCHEMA is the backup file's formatVersion (and the schema field of a brand-new song).
     There is no separate migration step: normalizeSong reads every older song shape field by
     field and fills in anything missing, so old saves and old backups keep loading. Raise this
     only when the file format really changes, and add the matching step to normalizeSong then. */
  var SCHEMA = 2;
  var KEY_SONGS = 'swh.songs.v1';
  var KEY_PROFILE = 'swh.profile.v1';
  var NOTE_PREFIX = 'swh.songs.note.'; // short-lived safety notes, one per tab and song
  var NOTE_MS = 3000; // how long a note is kept after its change
  var SECTION_KEYS = ['verse1', 'chorus', 'verse2', 'verse3', 'bridge'];
  var MELODY_KEYS = ['verse', 'chorus', 'bridge'];
  var LEAD_SOUNDS = ['flute', 'musicbox', 'reed', 'synth', 'voice', 'piano', 'guitar'];
  var CHORD_SOUNDS = ['piano', 'strum', 'pad', 'arp', 'organ'];
  var GROOVES = Object.keys(Music.GROOVES);
  var BLOCK_TYPES = Music.BLOCK_TYPES;
  var KEY_IDS = Music.KEYS.map(function (k) { return k.id; });
  var MIX_PARTS = ['lead', 'chords', 'bass', 'drums'];

  function uid() { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function str(v, max) { return typeof v === 'string' ? v.slice(0, max || 200) : ''; }
  function bool(v) { return v === true; }
  function oneOf(v, list, dflt) { return list.indexOf(v) !== -1 ? v : dflt; }
  function emptyBars() { return [[], [], [], []]; }

  function createSong(opts) {
    opts = opts || {};
    var now = Date.now();
    return {
      schema: SCHEMA,
      id: uid(),
      title: str(opts.title, 80) || 'Untitled Song',
      writer: '',
      mode: opts.mode === 'free' ? 'free' : 'guided',
      createdAt: now,
      updatedAt: now,
      topic: opts.topic || null,
      topicText: '',
      spark: str(opts.spark, 160),
      key: KEY_IDS.indexOf(opts.key) !== -1 ? opts.key : 'C',
      tempo: opts.tempo || 92,
      sound: Object.assign({ lead: 'flute', chords: 'piano', groove: 'heartbeat', bass: true }, opts.sound || {}),
      mix: Object.assign({}, Music.DEFAULT_MIX),
      lyrics: { verse1: ['', '', '', ''], chorus: ['', '', '', ''], verse2: ['', '', '', ''], verse3: ['', '', '', ''], bridge: ['', '', '', ''] },
      melody: { verse: emptyBars(), chorus: emptyBars(), bridge: emptyBars() },
      chords: { verse: [null, null, null, null], chorus: [null, null, null, null], bridge: [null, null, null, null] },
      arrangement: ['verse1', 'chorus', 'verse2', 'chorus'],
      scraps: [],
      flags: { reached: 0, structureOK: false, studioPlayed: false, saved: false },
      stats: { compareUsed: false, arrangements: [], tempos: [], soundsChanged: false, fullPlays: 0, plays: 0, keys: [], mixed: false, sketched: false, spoken: false, sparkChords: '',
        startKey: KEY_IDS.indexOf(opts.key) !== -1 ? opts.key : 'C' }
    };
  }

  function futureSong(raw) {
    return !!(raw && typeof raw === 'object' && newerVersion(raw.schema));
  }
  /* What a stored record says, regardless of the order its fields were written in. */
  function revisionOf(value) {
    return JSON.stringify(value, function (key, record) {
      if (!record || typeof record !== 'object' || Array.isArray(record)) return record;
      var sorted = Object.create(null);
      Object.keys(record).sort().forEach(function (k) { sorted[k] = record[k]; });
      return sorted;
    });
  }
  // A numeric string ("3") from another writer still counts, so its data is kept rather than downgraded.
  function newerVersion(v) { return (typeof v === 'number' || typeof v === 'string') && Number(v) > SCHEMA; }
  /* Copy a parsed object into a null-prototype map so reserved keys ("__proto__",
     "constructor", ...) are stored as ordinary own keys and never touch a prototype. */
  function safeMap(obj) {
    var m = Object.create(null);
    Object.keys(obj || {}).forEach(function (k) { m[k] = obj[k]; });
    return m;
  }
  /* storedKey: the key this record lives under in storage. It is the song's identity, whatever its id field says. */
  function normalizeSong(raw, storedKey) {
    if (!raw || typeof raw !== 'object' || futureSong(raw)) return null;
    var s = createSong();
    s.id = storedKey ? storedKey : typeof raw.id === 'string' && /^[A-Za-z0-9_-]{4,40}$/.test(raw.id) ? raw.id : uid();
    s.title = str(raw.title, 80).trim() || 'Untitled Song';
    s.writer = str(raw.writer, 80);
    s.mode = raw.mode === 'free' ? 'free' : 'guided';
    s.createdAt = raw.createdAt !== null && isFinite(raw.createdAt) ? Number(raw.createdAt) : Date.now();
    s.updatedAt = raw.updatedAt !== null && isFinite(raw.updatedAt) ? Number(raw.updatedAt) : s.createdAt;
    s.topic = typeof raw.topic === 'string' ? raw.topic.slice(0, 20) : null;
    s.topicText = str(raw.topicText, 120);
    s.spark = str(raw.spark, 160);
    s.key = KEY_IDS.indexOf(raw.key) !== -1 ? raw.key : 'C';
    var mx = raw.mix || {};
    s.mix = {};
    MIX_PARTS.forEach(function (p) { var v = Number(mx[p]); s.mix[p] = isFinite(v) && mx[p] !== null && mx[p] !== '' ? Math.max(0, Math.min(1, v)) : Music.DEFAULT_MIX[p]; });
    var t = Math.round(Number(raw.tempo));
    s.tempo = isFinite(t) && raw.tempo !== null ? Math.max(60, Math.min(140, t)) : 92;
    var snd = raw.sound || {};
    s.sound = {
      lead: oneOf(snd.lead, LEAD_SOUNDS, 'flute'),
      chords: oneOf(snd.chords, CHORD_SOUNDS, 'piano'),
      groove: oneOf(snd.groove, GROOVES, 'heartbeat'),
      bass: snd.bass !== false
    };
    var ly = raw.lyrics || {};
    SECTION_KEYS.forEach(function (k) {
      var lines = Array.isArray(ly[k]) ? ly[k] : [];
      s.lyrics[k] = [0, 1, 2, 3].map(function (i) { return str(lines[i], 90); });
    });
    var me = raw.melody || {};
    MELODY_KEYS.forEach(function (k) {
      var bars = Array.isArray(me[k]) ? me[k] : [];
      s.melody[k] = [0, 1, 2, 3].map(function (i) { return Music.normalizeBar(bars[i]); });
    });
    var ch = raw.chords || {};
    MELODY_KEYS.forEach(function (k) {
      var list = Array.isArray(ch[k]) ? ch[k] : [];
      s.chords[k] = [0, 1, 2, 3].map(function (i) { return Music.hasChord(list[i]) ? list[i] : null; });
    });
    if (Array.isArray(raw.arrangement)) {
      var arr = raw.arrangement.map(function (b) { return b === 'break' ? 'brk' : b; })
        .filter(function (b) { return BLOCK_TYPES.indexOf(b) !== -1; }).slice(0, Music.MAX_BLOCKS);
      if (arr.length) s.arrangement = arr;
    }
    s.scraps = Array.isArray(raw.scraps) ? raw.scraps.map(function (x) { return str(x, 90); }).filter(Boolean).slice(0, 30) : [];
    var fl = raw.flags || {};
    var reached = Math.round(Number(fl.reached));
    s.flags = {
      reached: isFinite(reached) ? Math.max(0, Math.min(4, reached)) : 0,
      structureOK: bool(fl.structureOK), studioPlayed: bool(fl.studioPlayed), saved: bool(fl.saved)
    };
    var st = raw.stats || {};
    s.stats = {
      compareUsed: bool(st.compareUsed),
      arrangements: Array.isArray(st.arrangements) ? st.arrangements.filter(function (x) { return typeof x === 'string'; }).slice(0, 50) : [],
      tempos: Array.isArray(st.tempos) ? st.tempos.filter(function (x) { return isFinite(x); }).slice(0, 50) : [],
      soundsChanged: bool(st.soundsChanged),
      fullPlays: Math.max(0, Math.round(Number(st.fullPlays)) || 0),
      plays: Math.max(0, Math.round(Number(st.plays)) || 0),
      keys: Array.isArray(st.keys) ? st.keys.filter(function (x) { return KEY_IDS.indexOf(x) !== -1; }).slice(0, 20) : [],
      mixed: bool(st.mixed), sketched: bool(st.sketched), spoken: bool(st.spoken),
      sparkChords: str(st.sparkChords, 200) // the Song Spark's chords, so they earn no stamps until changed
    };
    // Added later: the key a song started in. Older saves have none, and simply go without it.
    if (KEY_IDS.indexOf(st.startKey) !== -1) s.stats.startKey = st.startKey;
    return carryUnknown(s, raw);
  }

  /* A long title is shortened, never its ending: the ending is what tells two versions apart. */
  function withSuffix(title, suffix) { return (title || 'Untitled Song').slice(0, 80 - suffix.length) + suffix; }
  function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  /* Saved by a version that knows this schema but stored something this one does not: carry it along
     untouched - absent top-level keys, and absent keys inside the plain-object sections (lyrics,
     flags, stats, ...). Known fields this version intentionally edits are never overwritten, arrays
     are never touched or interpreted, and __proto__ is never written. */
  function carryUnknown(copy, raw) {
    Object.keys(raw || {}).forEach(function (k) {
      if (k === '__proto__') return;
      if (!Object.prototype.hasOwnProperty.call(copy, k)) { copy[k] = raw[k]; return; }
      var c = copy[k], r = raw[k];
      if (isPlainObject(c) && isPlainObject(r)) {
        Object.keys(r).forEach(function (nk) {
          if (nk !== '__proto__' && !Object.prototype.hasOwnProperty.call(c, nk)) c[nk] = r[nk];
        });
      }
    });
    return copy;
  }
  /* A short fingerprint of a stored record. */
  function fingerprint(raw) {
    var text = revisionOf(raw), a = 0xdeadbeef, b = 0x41c6ce57;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (b >>> 0).toString(36) + '-' + (a >>> 0).toString(36);
  }
  /* Neither a song nor a newer song: a damaged record. Kept exactly as stored. */
  function damagedRecord(raw) { return !raw || typeof raw !== 'object' || Array.isArray(raw); }
  function cloneSong(song) { return normalizeSong(JSON.parse(JSON.stringify(song)), song.id); }

  function duplicateSong(song) {
    var c = cloneSong(song);
    if (!c) return null; // saved by a newer version: not ours to interpret
    c.id = uid();
    c.title = withSuffix(song.title, ' (copy)');
    c.createdAt = c.updatedAt = Date.now();
    c.flags.saved = false;
    return c;
  }

  /* ---------------- Readiness (shared by game + tests) ---------------- */
  var ROOM_ORDER = ['lyrics', 'melody', 'chords', 'structure', 'studio'];
  function hasText(lines) { return (lines || []).some(function (l) { return String(l).trim().length > 0; }); }
  function roomReady(song, room) {
    switch (room) {
      case 'lyrics': return hasText(song.lyrics.verse1) && hasText(song.lyrics.chorus);
      case 'melody': return Music.countNotes(song.melody.verse) > 0 && Music.countNotes(song.melody.chorus) > 0;
      case 'chords': return song.chords.verse.every(Boolean) && song.chords.chorus.every(Boolean);
      case 'structure':
        return song.flags.structureOK && song.arrangement.indexOf('chorus') !== -1 &&
          (song.arrangement.indexOf('verse1') !== -1 || song.arrangement.indexOf('verse2') !== -1);
      case 'studio': return song.flags.studioPlayed && song.flags.saved;
    }
    return false;
  }
  function advanceReached(song) {
    while (song.flags.reached < ROOM_ORDER.length - 1 && roomReady(song, ROOM_ORDER[song.flags.reached])) song.flags.reached++;
    return song.flags.reached;
  }
  function roomUnlocked(song, room) {
    if (song.mode === 'free') return true;
    return ROOM_ORDER.indexOf(room) <= song.flags.reached;
  }
  function progress(song) {
    return ROOM_ORDER.filter(function (r) { return roomReady(song, r); }).length;
  }

  /* ---------------- Storage ---------------- */
  /*
   * The song library. Safety rules (see tests):
   *  - Every write re-reads storage and changes only the songs it means to
   *    change, so two open tabs never erase each other's other songs, and
   *    songs this version does not fully understand are kept as stored.
   *  - Every song object handed out remembers the stored record it came from.
   *    Saving or deleting compares that with storage, so an old copy never
   *    replaces or deletes a newer one, whatever else this tab wrote meanwhile.
   *  - An edit that storage refuses stays on this tab's shelf with its reason
   *    until the player saves it as a new song or discards it. A song deleted
   *    elsewhere is never put back on its own.
   *  - Saved data that cannot be read is copied to a separate key, and the copy
   *    checked, before anything is written. If that copy cannot be made, song
   *    writes wait instead of overwriting the unreadable data.
   *  - All songs share one key, and browsers offer no lock that also works
   *    while a page is closing. So two tabs can write in the same instant, and
   *    the later write can lack the earlier one. Each change is therefore first
   *    written as a short-lived note under a key of its own, which no other
   *    tab's write can erase. fold() works out what the notes and the shelf
   *    say together; any tab, or the next visit, puts right what was lost.
   *    See "Two tabs at once" in the README.
   */
  function makeLibrary(storage) {
    var temporary = !storage;
    if (temporary) storage = memoryStorage();
    var available = true;
    try {
      var probe = '__swh_probe__';
      storage.setItem(probe, '1');
      storage.removeItem(probe);
    } catch (e) { available = false; } // full or refused for now: each later write tries again
    var health = { quarantined: [], blocked: Object.create(null) };

    function readText(key) { try { return storage.getItem(key); } catch (e) { return null; } }
    function parseObject(text) {
      if (!text) return Object.create(null);
      try {
        var v = JSON.parse(text);
        if (v && typeof v === 'object' && !Array.isArray(v)) return safeMap(v); // reserved ids stay own keys
      } catch (e) { /* fall through */ }
      return null;
    }
    /* {ok, value, text}: ok=false means something is stored but unreadable. */
    function readObject(key) {
      var text;
      try { text = storage.getItem(key); } catch (e) { return { ok: false, inaccessible: true }; }
      var value = parseObject(text);
      return value ? { ok: true, value: value, text: text } : { ok: false, value: null, text: text };
    }
    function quarantine(key, text) {
      var stem = key + '.unreadable.', stamp = Date.now();
      try {
        while (storage.getItem(stem + stamp) !== null) stamp++;
        storage.setItem(stem + stamp, text);
        // Remove the original only when the copy is really there and the original has not changed.
        if (storage.getItem(stem + stamp) !== text || storage.getItem(key) !== text) return false;
        storage.removeItem(key);
        health.quarantined.push(stem + stamp);
        return true;
      } catch (e) { return false; }
    }
    /* Read a stored object; set aside unreadable data. Returns null when writes must wait. */
    function readSafely(key) {
      var r = readObject(key);
      if (r.inaccessible) return null;
      if (r.ok || quarantine(key, r.text)) {
        delete health.blocked[key];
        return r.value || Object.create(null);
      }
      health.blocked[key] = true;
      return null;
    }
    /* True only when storage holds what was written. */
    function writeJSON(key, value) {
      var text = JSON.stringify(value);
      try {
        storage.setItem(key, text);
        if (storage.getItem(key) !== text) return false;
        return (available = true);
      } catch (e) { return false; }
    }

    var songs = Object.create(null), seenAt = Object.create(null), seenRevision = Object.create(null);
    var future = Object.create(null), damaged = Object.create(null);
    // Which stored record each song object in this tab was made from. undefined: never stored.
    var basis = new WeakMap();
    // Edits that exist only in this tab: {song, existed, problem: 'full' | 'deleted' | 'future', exportId}
    var unsaved = Object.create(null);
    var wroteHere = Object.create(null); // the last record save() stored for each song (never one put back for another tab)
    var profileSeen = null; // settings and open song as this tab last loaded or stored them

    function basisOf(song) { return basis.has(song) ? basis.get(song) : seenRevision[song.id]; }
    function took(map, preserveId) {
      var priorAt = seenAt, priorRevisions = seenRevision;
      songs = Object.create(null);
      seenAt = Object.create(null);
      seenRevision = Object.create(null);
      future = Object.create(null);
      damaged = Object.create(null);
      Object.keys(map || {}).forEach(function (id) {
        var raw = map[id];
        if (futureSong(raw)) { future[id] = raw; return; }
        if (damagedRecord(raw)) { damaged[id] = raw; return; }
        var s = normalizeSong(raw, id);
        songs[id] = s;
        seenAt[id] = s.updatedAt;
        seenRevision[id] = revisionOf(raw);
        basis.set(s, seenRevision[id]);
      });
      if (preserveId && priorRevisions[preserveId] !== undefined && songs[preserveId]) {
        seenAt[preserveId] = priorAt[preserveId];
        seenRevision[preserveId] = priorRevisions[preserveId];
      }
      Object.keys(unsaved).forEach(function (id) {
        var entry = unsaved[id];
        songs[id] = entry.song;
        seenAt[id] = entry.at;
        seenRevision[id] = basis.get(entry.song);
      });
    }

    function own(map, id) { return Object.prototype.hasOwnProperty.call(map, id); }

    /* ---- Safety notes: {id, at, by, raw (null: deleted), replaces: [fingerprints this change came after]} ---- */
    var me = uid(), canNote = typeof storage.key === 'function', told = Object.create(null);
    function readNotes() {
      var notes = [], keys = [];
      if (!canNote) return notes;
      try { for (var i = 0; i < storage.length; i++) keys.push(storage.key(i)); } catch (e) { return notes; }
      keys.forEach(function (key) {
        if (typeof key !== 'string' || key.indexOf(NOTE_PREFIX) !== 0) return;
        var n = parseObject(readText(key));
        if (!n || typeof n.id !== 'string' || !isFinite(n.at) || !Array.isArray(n.replaces) || n.raw === undefined) return;
        n.key = key;
        n.print = n.raw === null ? 'deleted-' + key + '-' + n.at : fingerprint(n.raw);
        notes.push(n);
      });
      return notes;
    }
    function byId(notes) {
      var groups = Object.create(null);
      notes.forEach(function (n) { (groups[n.id] = groups[n.id] || []).push(n); });
      return groups;
    }
    /*
     * What the shelf should hold, given what is stored and the notes. Every tab works out the same answer.
     * Two different edits of one song are both kept; an edit wins over a deletion that had not seen it.
     * A crossing always leaves notes from two tabs. With notes from one tab only, anything different on the
     * shelf was put there later on purpose (for example by an older version of the game), so the shelf is right.
     */
    function fold(map, notes) {
      var out = safeMap(map), done = { map: out, changed: false, kept: [], revived: [] }, groups = byId(notes);
      if (!notes.some(function (n) { return n.by !== notes[0].by; })) return done;
      Object.keys(groups).forEach(function (id) {
        var all = groups[id], stored = own(map, id) ? fingerprint(map[id]) : undefined, prints = Object.create(null);
        var latest = all.filter(function (n) { return !all.some(function (o) { return o.print !== n.print && o.replaces.indexOf(n.print) !== -1; }); });
        if (!latest.length) latest = all.slice().sort(function (a, b) { return b.at - a.at; }).slice(0, 1);
        latest = latest.filter(function (n) { if (prints[n.print]) return false; return (prints[n.print] = true); })
          .sort(function (a, b) { return b.at - a.at || (a.print < b.print ? -1 : 1); });
        var edits = latest.filter(function (n) { return n.raw !== null; });
        var older = stored === undefined || all.some(function (n) { return n.replaces.indexOf(stored) !== -1; });
        if (!edits.length) {
          if (stored !== undefined && older) { delete out[id]; done.changed = true; }
          return;
        }
        latest.forEach(function (n) {
          if (n.raw !== null || n.by !== me || told[n.print]) return;
          told[n.print] = true;
          done.revived.push(str(edits[0].raw && edits[0].raw.title, 80) || 'Untitled Song');
        });
        // During a crossing, independent readers can see different shelf winners.
        // Choose by the common note order, never by that transient winner.
        var first = edits.filter(function (n) { return futureSong(n.raw); })[0] ||
          (older || edits.some(function (n) { return n.print === stored; }) ? edits[0] : null);
        var beside = edits.filter(function (n) { return n !== first; }).map(function (n) { return n.raw; });
        if (first && first.print !== stored) {
          if (!older && !edits.some(function (n) { return n.print === stored; })) beside.push(map[id]);
          out[id] = first.raw;
          done.changed = true;
        }
        beside.forEach(function (raw) {
          var copyId = 'sx' + fingerprint(raw).replace('-', ''); // the same in every tab
          if (own(out, copyId) || groups[copyId]) return;
          out[copyId] = damagedRecord(raw) ? raw : Object.assign({}, raw, { id: copyId, title: withSuffix(str(raw.title, 80), ' (other tab)') });
          done.changed = true;
          if (!damagedRecord(raw)) done.kept.push(out[copyId]);
        });
      });
      return done;
    }
    /* The shelf as it should be right now, notes included; null when it cannot be read. */
    function readSongs() {
      var map = readSafely(KEY_SONGS);
      return map && fold(map, readNotes()).map;
    }
    took(readSongs());

    /* Write a note for every record that differs. Returns a function that takes them back. */
    function writeNotes(map, next, notes) {
      var groups = byId(notes), undo = [], now = Date.now();
      function takeBack() { undo.forEach(function (u) { try { if (u.text === null) storage.removeItem(u.key); else storage.setItem(u.key, u.text); } catch (e) { /* best effort */ } }); undo = []; }
      if (!canNote) return takeBack;
      Object.keys(Object.assign(safeMap(map), next)).forEach(function (id) {
        if (map[id] === next[id] || (own(map, id) && own(next, id) && revisionOf(map[id]) === revisionOf(next[id]))) return;
        var raw = own(next, id) ? next[id] : null, print = raw === null ? null : fingerprint(raw), replaces = Object.create(null);
        // This change was made knowing the stored record and every note so far.
        (groups[id] || []).forEach(function (n) { n.replaces.forEach(function (r) { replaces[r] = true; }); replaces[n.print] = true; });
        if (own(map, id)) replaces[fingerprint(map[id])] = true;
        if (print) delete replaces[print];
        var key = NOTE_PREFIX + me + '.' + id;
        undo.push({ key: key, text: readText(key) });
        try { storage.setItem(key, JSON.stringify({ id: id, at: now, by: me, raw: raw, replaces: Object.keys(replaces).slice(-200) })); } catch (e) { /* no room for a note */ }
      });
      return takeBack;
    }
    /* Read-modify-write against what is in storage right now. */
    function update(change) {
      var map = readSafely(KEY_SONGS);
      if (!map) return false;
      var notes = readNotes(), next = fold(map, notes).map;
      if (change(next) === false) return false;
      var takeBack = writeNotes(map, next, notes);
      if (!writeJSON(KEY_SONGS, next)) {
        takeBack(); // the notes may have used the last of the room
        if (!canNote || !writeJSON(KEY_SONGS, next)) return false;
      }
      took(next);
      if (lib.onNotes && canNote) lib.onNotes();
      return true;
    }
    function freshId(map) { var id; do { id = uid(); } while (own(map, id) || unsaved[id]); return id; }
    /* Keep a record this save would otherwise replace, as its own song. */
    function keepBeside(map, raw, suffix) {
      // Two stale writers preserving the same displaced revision must agree
      // on both identity and contents, just as fold() does.
      var id = 'sx' + fingerprint(raw).replace('-', '');
      if (own(map, id) || unsaved[id]) id = freshId(map);
      if (damagedRecord(raw)) { map[id] = raw; return null; }
      map[id] = Object.assign({}, raw, { id: id, title: withSuffix(str(raw.title, 80), suffix) });
      return normalizeSong(map[id], id);
    }

    var lib = {
      available: function () { return available; },
      temporary: function () { return temporary; },
      health: function () { return { quarantined: health.quarantined.slice(), blocked: Object.keys(health.blocked).length > 0 }; },
      readQuarantined: function (key) { return readText(key); },
      list: function () {
        return Object.keys(songs).map(function (id) { return songs[id]; })
          .sort(function (a, b) { return b.updatedAt - a.updatedAt; });
      },
      get: function (id) {
        if (!songs[id]) return null;
        var copy = cloneSong(songs[id]);
        basis.set(copy, basis.get(songs[id]));
        return copy;
      },
      has: function (id) { return !!songs[id]; },
      isFuture: function (id) { return own(future, id); },
      futureList: function () {
        return Object.keys(future).map(function (id) {
          var raw = future[id];
          return { id: id, title: str(raw.title, 80).trim() || 'Song from a newer version', raw: JSON.parse(JSON.stringify(raw)) };
        });
      },
      /* Records that are not songs at all, exactly as stored: {id: raw}. */
      damaged: function () { return safeMap(damaged); },
      /* Everything on the shelf, unsaved edits included. An edit of a song that a newer version now owns gets its own id. */
      allForExport: function () {
        var out = this.list().map(function (song) {
          if (!own(future, song.id)) return song;
          return Object.assign({}, song, { id: unsaved[song.id].exportId });
        }).concat(this.futureList().map(function (entry) { return entry.raw; }));
        /* A refused edit exists only in this tab, but the committed record for the same id may
           still be on disk with different content. Both branches are recoverable: export the stored
           record too, under a stable id of its own, so reimport never overwrites either version.
           Deleted/future/damaged stored records are not resurrected here (damaged/future are
           already exported as-is). */
        var storedMap = readSafely(KEY_SONGS), used = {};
        out.forEach(function (s) { used[s.id] = true; });
        this.exportExcluded = 0;
        Object.keys(unsaved).forEach(function (id) {
          if (!storedMap) { this.exportExcluded++; return; }
          if (!own(storedMap, id)) return;
          var raw = storedMap[id];
          if (futureSong(raw) || damagedRecord(raw)) return;
          if (revisionOf(raw) === revisionOf(unsaved[id].song)) return; // same content, no second branch
          var copy = cloneSong(normalizeSong(raw, id));
          if (!copy) return;
          copy.id = 'sx' + fingerprint(raw).replace('-', ''); // the same in every tab
          while (used[copy.id]) copy.id += 'x';
          used[copy.id] = true;
          copy.title = withSuffix(str(raw.title, 80).trim(), ' (saved on this device)');
          out.push(carryUnknown(copy, raw));
        }, this);
        return out;
      },
      /*
       * Returns true only when the song is stored. Otherwise the edit stays on the shelf as unsaved
       * (see problem()), and lastSaveError is 'deleted', 'future' or null (storage refused the write).
       */
      save: function (song, expectedExisting) {
        var self = this;
        this.lastKept = null;
        this.lastSaveError = null;
        if (futureSong(song)) { this.lastSaveError = 'future'; return false; }
        var copy = cloneSong(song);
        if (!copy) return false;
        var base = basisOf(song), existed = !!expectedExisting || base !== undefined, at = seenAt[copy.id];
        var waiting = unsaved[copy.id], stored;
        delete unsaved[copy.id];
        var ok = update(function (map) {
          var raw = map[copy.id];
          if (existed && !own(map, copy.id)) { self.lastSaveError = 'deleted'; return false; }
          if (futureSong(raw)) { self.lastSaveError = 'future'; return false; }
          stored = JSON.parse(JSON.stringify(copy));
          // Timestamps can be identical. Compare the stored record, not its clock.
          if (own(map, copy.id) && (damagedRecord(raw) || (revisionOf(raw) !== base && revisionOf(raw) !== wroteHere[copy.id]))) self.lastKept = keepBeside(map, raw, ' (other tab)');
          if (!damagedRecord(raw)) carryUnknown(stored, raw);
          map[copy.id] = stored;
        });
        if (ok) {
          wroteHere[copy.id] = revisionOf(stored);
          basis.set(song, wroteHere[copy.id]);
          if (!temporary && this.onStored) this.onStored(copy.id, song);
          return true;
        }
        this.lastKept = null;
        if (!songs[copy.id] || !songs[copy.id].flags.saved) copy.flags.saved = false;
        basis.set(copy, base);
        unsaved[copy.id] = { song: copy, existed: existed, at: at, problem: this.lastSaveError || 'full', exportId: waiting ? waiting.exportId : uid() };
        if (this.lastSaveError) this.reload();
        else { songs[copy.id] = copy; }
        return false;
      },
      /* Returns true when written, false when it could not be saved, and 'same' when the shelf
         already holds exactly this song (same id, nothing in it different), so nothing was written. */
      importSong: function (song) {
        var copy = cloneSong(song), same = false;
        if (!copy) return false;
        var ok = update(function (map) {
          // Another tab may have added this ID since the shelf was rendered.
          if (own(map, copy.id) || unsaved[copy.id]) {
            // Only a true duplicate is skipped. Any difference at all, or an edit still waiting to be stored, keeps both songs.
            var there = own(map, copy.id) && !unsaved[copy.id] && !damagedRecord(map[copy.id]) ? normalizeSong(map[copy.id]) : null;
            if (there && JSON.stringify(there) === JSON.stringify(copy)) { same = true; return false; }
            copy.id = freshId(map);
            copy.title = withSuffix(copy.title, ' (imported)');
          }
          map[copy.id] = copy;
        });
        return same ? 'same' : ok;
      },
      /* Edits that storage refused and that exist only in this tab. */
      isUnsaved: function (id) { return !!unsaved[id]; },
      hasUnsaved: function () { return Object.keys(unsaved).length > 0; },
      /* Why this song's latest edit is not stored: null, 'full', 'deleted' (elsewhere) or 'future' (saved by a newer version). */
      problem: function (id) { return unsaved[id] ? unsaved[id].problem : null; },
      /*
       * Storage may have room again: try each waiting song once. Returns how many are still waiting.
       * A song that was deleted or upgraded elsewhere waits for the player's choice instead.
       */
      retryUnsaved: function () {
        var self = this, error = this.lastSaveError, kept = this.lastKept;
        this.retryKept = [];
        Object.keys(unsaved).forEach(function (id) {
          var entry = unsaved[id];
          if (entry.problem !== 'full') return;
          if (self.save(entry.song, entry.existed) && self.lastKept) self.retryKept.push(self.lastKept);
        });
        this.lastSaveError = error;
        this.lastKept = kept;
        return Object.keys(unsaved).length;
      },
      /* The player chose to keep a refused edit: store it as a song of its own. Returns that song, or null if storage refused. */
      keepAsNew: function (id) {
        if (!unsaved[id]) return null;
        var copy = duplicateSong(unsaved[id].song);
        copy.title = withSuffix(unsaved[id].song.title, ' (recovered)');
        if (this.save(copy)) { this.discardUnsaved(id); return copy; }
        this.discardUnsaved(copy.id);
        return null;
      },
      /* The player chose to drop a refused edit. What is stored is not touched. */
      discardUnsaved: function (id) {
        if (this.onStored) this.onStored(id);
        delete unsaved[id];
        delete songs[id];
        this.reload();
      },
      /*
       * Delete a song. Pass the song the player was looking at: if another tab has changed it since,
       * nothing is deleted and lastRemoveError is 'changed'.
       */
      remove: function (id, looked) {
        var self = this, waiting = unsaved[id], base = looked ? basisOf(looked) : seenRevision[id];
        this.lastRemoveError = null;
        var ok = update(function (map) {
          if (futureSong(map[id])) { self.lastRemoveError = 'future'; return false; }
          if (!own(map, id)) { delete unsaved[id]; return; }
          var now = revisionOf(map[id]);
          if (now !== base && now !== wroteHere[id]) { self.lastRemoveError = 'changed'; return false; }
          delete unsaved[id];
          delete map[id];
        });
        if (!ok && waiting) unsaved[id] = waiting;
        if (ok) delete wroteHere[id];
        if (ok && this.onStored) this.onStored(id);
        if (this.lastRemoveError) this.reload();
        return ok;
      },
      /*
       * Call when another tab changed the shelf. Puts back anything two crossing writes lost, and reloads.
       * Returns {kept, revived}: versions kept beside another tab's, and titles this tab deleted that are
       * back because another tab was editing them at that moment.
       */
      sync: function () {
        var map = readSafely(KEY_SONGS);
        if (!map) return { kept: [], revived: [] };
        var notes = readNotes(), folded = fold(map, notes);
        if (folded.changed) {
          // A copy set aside here needs a note of its own: a later save may replace the note it came from.
          var copies = safeMap(map);
          folded.kept.forEach(function (copy) { copies[copy.id] = copy; });
          var takeBack = writeNotes(map, copies, notes);
          if (!writeJSON(KEY_SONGS, folded.map)) { takeBack(); folded.kept = []; }
          else if (lib.onNotes) lib.onNotes();
        }
        took(folded.map);
        return { kept: folded.kept, revived: folded.revived };
      },
      /* Clear notes that have done their job. Returns how many are left, so the caller can look again later. */
      tidy: function () {
        var map = readSafely(KEY_SONGS), notes = readNotes(), now = Date.now(), left = 0;
        if (!map || !notes.length) return 0;
        if (fold(map, notes).changed) { this.sync(); return notes.length; }
        notes.forEach(function (n) {
          if (now - n.at < NOTE_MS && n.at <= now) { left++; return; }
          try { storage.removeItem(n.key); } catch (e) { /* next time */ }
        });
        return left;
      },
      /* What storage holds for one song right now (another tab may have changed it). */
      peek: function (id) {
        var raw = (readSongs() || Object.create(null))[id];
        if (damagedRecord(raw) || futureSong(raw)) return null;
        var s = normalizeSong(raw, id);
        basis.set(s, revisionOf(raw));
        return s;
      },
      reload: function (preserveId) { var m = readSongs(); if (m) took(m, preserveId); },
      /* The updatedAt storage held for this song when this tab last read or wrote it. */
      seen: function (id) { return seenAt[id]; },
      revision: function (id) { return seenRevision[id]; },
      /* The stored record this very song object came from. */
      basis: function (song) { return basisOf(song); },
      peekRevision: function (id) {
        var raw = (readSongs() || Object.create(null))[id];
        return damagedRecord(raw) || futureSong(raw) ? undefined : revisionOf(raw);
      },
      count: function () { return Object.keys(songs).length; },
      loadProfile: function () {
        var p = readSafely(KEY_PROFILE) || {};
        var profile = {
          tutorialDone: p.tutorialDone === true,
          welcomed: p.welcomed === true,
          currentSongId: typeof p.currentSongId === 'string' ? p.currentSongId : null,
          stamps: p.stamps && typeof p.stamps === 'object' ? p.stamps : {},
          songsStarted: Math.max(0, Number(p.songsStarted) || 0),
          settings: normalizeSettings(p.settings)
        };
        profileSeen = { currentSongId: profile.currentSongId, settings: Object.assign({}, profile.settings) };
        return profile;
      },
      /*
       * Merge with what another tab may have stored: stamps and progress only ever grow, and a setting
       * or the open song is written only when it was changed here.
       */
      saveProfile: function (profile) {
        var stored = readSafely(KEY_PROFILE);
        if (stored === null) return false;
        var merged = Object.assign({}, stored, JSON.parse(JSON.stringify(profile)));
        merged.stamps = merged.stamps || {};
        if (stored.stamps && typeof stored.stamps === 'object') {
          Object.keys(stored.stamps).forEach(function (k) { if (!merged.stamps[k]) merged.stamps[k] = stored.stamps[k]; });
          profile.stamps = merged.stamps;
        }
        if (stored.tutorialDone === true) merged.tutorialDone = profile.tutorialDone = true;
        if (stored.welcomed === true) merged.welcomed = profile.welcomed = true;
        merged.songsStarted = profile.songsStarted = Math.max(Number(stored.songsStarted) || 0, Number(profile.songsStarted) || 0);
        var before = profileSeen, theirs = stored.settings;
        if (before && own(stored, 'currentSongId') && profile.currentSongId === before.currentSongId) merged.currentSongId = stored.currentSongId;
        if (theirs && typeof theirs === 'object') {
          merged.settings = Object.assign({}, theirs, merged.settings);
          if (before && profile.settings) Object.keys(theirs).forEach(function (k) {
            if (profile.settings[k] === before.settings[k]) merged.settings[k] = theirs[k];
          });
        }
        if (!writeJSON(KEY_PROFILE, merged)) return false;
        profileSeen = { currentSongId: profile.currentSongId, settings: Object.assign({}, profile.settings) };
        return true;
      }
    };
    lib.sync(); // finish anything a closed tab left half done
    return lib;
  }

  function normalizeSettings(x) {
    x = x || {};
    var vol = Number(x.volume);
    return {
      textSize: x.textSize === 'large' ? 'large' : 'standard',
      names: Music.NAME_STYLES.indexOf(x.names) !== -1 ? x.names : 'letters',
      motion: x.motion === 'reduced' ? 'reduced' : 'full',
      volume: isFinite(vol) && x.volume !== null && x.volume !== '' ? Math.max(0, Math.min(1, vol)) : 0.9,
      countIn: x.countIn === true
    };
  }

  function memoryStorage() {
    var data = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); },
      removeItem: function (k) { delete data[k]; },
      key: function (i) { var keys = Object.keys(data); return i < keys.length ? keys[i] : null; },
      get length() { return Object.keys(data).length; },
      _data: data
    };
  }

  /* ---------------- Export / import ---------------- */
  /* damaged: records the library could not read ({id: raw}). They travel beside the songs, exactly as stored. */
  function exportSongs(songs, damaged) {
    var out = {
      app: 'Songwriting House', format: 'swh-songs', formatVersion: SCHEMA,
      exportedAt: new Date().toISOString(),
      songs: songs.map(function (s) { return JSON.parse(JSON.stringify(s)); })
    };
    if (damaged && Object.keys(damaged).length) out.unreadable = damaged;
    return JSON.stringify(out, null, 2);
  }
  /* Words a song can't hold in this version (lines over 90 letters, a fifth line, ...). */
  function losesWords(raw, s) {
    var ly = raw.lyrics || {};
    if (typeof raw.title === 'string' && raw.title.length > 80) return true;
    if (Array.isArray(raw.scraps) && raw.scraps.filter(Boolean).join() !== s.scraps.join()) return true;
    return SECTION_KEYS.some(function (k) {
      return Array.isArray(ly[k]) && ly[k].some(function (line, i) { return typeof line === 'string' && line.trim() && line !== s.lyrics[k][i]; });
    });
  }

  /* Returns {songs: [...normalized], errors: [...], shortened: [titles whose words did not all fit]} */
  function importText(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { return { songs: [], errors: ['That file is not valid JSON.'] }; }
    if (data && newerVersion(data.formatVersion)) {
      return { songs: [], errors: ['This backup comes from a newer version of Songwriting House. Update the game before importing it.'] };
    }
    var list = [];
    if (data && Array.isArray(data.songs)) list = data.songs;
    else if (data && data.song) list = [data.song];
    else if (data && data.lyrics && data.melody) list = [data];
    else return { songs: [], errors: ['That file does not look like a Songwriting House backup.'] };
    var songs = [], errors = [], shortened = [];
    list.forEach(function (raw, i) {
      if (futureSong(raw)) { errors.push('Song ' + (i + 1) + ' needs a newer version of Songwriting House. Keep this backup file until you have it.'); return; }
      var s = normalizeSong(raw);
      if (Array.isArray(raw)) s = null;
      if (s && losesWords(raw, s)) shortened.push(s.title);
      if (s) songs.push(s); else errors.push('Song ' + (i + 1) + ' could not be read.');
    });
    var unreadable = data.unreadable && typeof data.unreadable === 'object' ? Object.keys(data.unreadable).length : 0;
    for (var u = 0; u < unreadable; u++) errors.push('This backup also holds a damaged record. Keep the file.');
    return { songs: songs, errors: errors, shortened: shortened };
  }

  /* Plain-text lyric & chord sheet. */
  function songToText(song) {
    var T = Music.SECTION_TYPES;
    var key = song.key || 'C';
    var lines = [];
    lines.push(song.title || 'Untitled Song');
    if (song.writer) lines.push('Written by ' + song.writer);
    lines.push('Made in Songwriting House · Key of ' + Music.keyLabel(key) + ' · ' + song.tempo + ' BPM');
    lines.push('Arrangement: ' + song.arrangement.map(function (b) { return T[b].label; }).join(' → '));
    lines.push('');
    var seen = {};
    song.arrangement.forEach(function (b) {
      var info = T[b];
      lines.push('[' + info.label + ']' + (seen[b] ? ' (repeat)' : ''));
      var chords = song.chords[info.chords];
      var lyr = info.lyrics ? song.lyrics[info.lyrics] : null;
      var range = info.bars || [0, 4];
      for (var i = range[0]; i < range[1]; i++) {
        var c = chords[i] ? Music.chordDisplay(chords[i], key) : '-';
        var words = lyr ? (lyr[i] || '') : '(instrumental)';
        lines.push('  ' + (c + '      ').slice(0, 6) + words);
      }
      if (info.ending) lines.push('  ' + (Music.chordDisplay('C', key) + '      ').slice(0, 6) + '(final chord)');
      lines.push('');
      seen[b] = true;
    });
    MELODY_KEYS.forEach(function (k) {
      if (!Music.countNotes(song.melody[k])) return;
      lines.push('Melody (' + k + '), note:beats');
      song.melody[k].forEach(function (bar, i) {
        var txt = bar.map(function (n) { return Music.degreeName(n.p, key, 'letters') + ':' + (n.l * Music.STEP_BEATS); }).join(' ');
        lines.push('  Bar ' + (i + 1) + ': ' + (txt || '(rest)'));
      });
      lines.push('');
    });
    return lines.join('\n');
  }

  function safeFileStem(title) {
    var stem = String(title || 'Untitled Song').replace(/[^A-Za-z0-9 \-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
    return stem || 'Untitled Song';
  }

  return {
    SCHEMA: SCHEMA, KEY_SONGS: KEY_SONGS, NOTE_PREFIX: NOTE_PREFIX, NOTE_MS: NOTE_MS, SECTION_KEYS: SECTION_KEYS, MELODY_KEYS: MELODY_KEYS, KEY_IDS: KEY_IDS, MIX_PARTS: MIX_PARTS, KEY_PROFILE: KEY_PROFILE, ROOM_ORDER: ROOM_ORDER,
    LEAD_SOUNDS: LEAD_SOUNDS, CHORD_SOUNDS: CHORD_SOUNDS, GROOVES: GROOVES, BLOCK_TYPES: BLOCK_TYPES,
    uid: uid, createSong: createSong, normalizeSong: normalizeSong, cloneSong: cloneSong, duplicateSong: duplicateSong,
    roomReady: roomReady, roomUnlocked: roomUnlocked, advanceReached: advanceReached, progress: progress, hasText: hasText,
    makeLibrary: makeLibrary, memoryStorage: memoryStorage, normalizeSettings: normalizeSettings, exportSongs: exportSongs, importText: importText,
    songToText: songToText, safeFileStem: safeFileStem
  };
});
