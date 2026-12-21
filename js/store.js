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

  var SCHEMA = 2;
  var KEY_SONGS = 'swh.songs.v1';
  var KEY_PROFILE = 'swh.profile.v1';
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
      stats: { compareUsed: false, arrangements: [], tempos: [], soundsChanged: false, fullPlays: 0, plays: 0, keys: [], mixed: false, sketched: false, spoken: false, sparkChords: '' }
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
    s.createdAt = isFinite(raw.createdAt) ? Number(raw.createdAt) : Date.now();
    s.updatedAt = isFinite(raw.updatedAt) ? Number(raw.updatedAt) : s.createdAt;
    s.topic = typeof raw.topic === 'string' ? raw.topic.slice(0, 20) : null;
    s.topicText = str(raw.topicText, 120);
    s.spark = str(raw.spark, 160);
    s.key = KEY_IDS.indexOf(raw.key) !== -1 ? raw.key : 'C';
    var mx = raw.mix || {};
    s.mix = {};
    MIX_PARTS.forEach(function (p) { var v = Number(mx[p]); s.mix[p] = isFinite(v) && mx[p] !== null && mx[p] !== '' ? Math.max(0, Math.min(1, v)) : Music.DEFAULT_MIX[p]; });
    var t = Math.round(Number(raw.tempo));
    s.tempo = isFinite(t) ? Math.max(60, Math.min(140, t)) : 92;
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
    return s;
  }

  function cloneSong(song) { return normalizeSong(JSON.parse(JSON.stringify(song)), song.id); }

  function duplicateSong(song) {
    var c = cloneSong(song);
    c.id = uid();
    c.title = (song.title || 'Untitled Song') + ' (copy)';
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
   *  - Saved data that cannot be read is copied to a separate key before
   *    anything is written. If that copy cannot be made, song writes are
   *    paused instead of overwriting the unreadable data.
   */
  function makeLibrary(storage) {
    var temporary = !storage;
    if (temporary) storage = memoryStorage();
    var available = true;
    try {
      var probe = '__swh_probe__';
      storage.setItem(probe, '1');
      storage.removeItem(probe);
    } catch (e) { available = false; }
    var health = { quarantined: [], blocked: false };

    function readText(key) { try { return storage.getItem(key); } catch (e) { return null; } }
    /* {ok, value, text}: ok=false means something is stored but unreadable. */
    function readObject(key) {
      var text;
      try { text = storage.getItem(key); } catch (e) { return { ok: false, inaccessible: true }; }
      if (!text) return { ok: true, value: null };
      try {
        var v = JSON.parse(text);
        if (v && typeof v === 'object' && !Array.isArray(v)) return { ok: true, value: v };
      } catch (e) { /* fall through */ }
      return { ok: false, value: null, text: text };
    }
    function quarantine(key, text) {
      var safeKey = key + '.unreadable.' + Date.now();
      try {
        storage.setItem(safeKey, text);
        storage.removeItem(key);
        health.quarantined.push(safeKey);
        return true;
      } catch (e) { return false; }
    }
    /* Read a stored object; set aside unreadable data. Returns null when writes must pause. */
    function readSafely(key) {
      var r = readObject(key);
      if (r.ok) return r.value || {};
      if (r.inaccessible) return null;
      if (available && quarantine(key, r.text)) return {};
      health.blocked = true;
      return null;
    }
    function writeJSON(key, value) {
      if (!available) return false;
      try { storage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    }

    var songs = {}, seenAt = {}, seenRevision = {}, future = {};
    // Songs whose newest edits storage refused (for example, it is full). Another tab's change must not drop them.
    var unsaved = Object.create(null);
    function took(map, preserveId) {
      var priorAt = seenAt, priorRevisions = seenRevision;
      songs = Object.create(null);
      seenAt = Object.create(null);
      seenRevision = Object.create(null);
      future = Object.create(null);
      Object.keys(map || {}).forEach(function (id) {
        var raw = map[id];
        if (futureSong(raw)) { future[id] = raw; return; }
        var s = normalizeSong(raw, id);
        if (s) {
          songs[s.id] = s;
          seenAt[s.id] = s.updatedAt;
          seenRevision[s.id] = revisionOf(raw);
        }
      });
      // A dirty editor must retain its own baseline even as the shelf refreshes. So must every unsaved song.
      function keepBaseline(id) {
        if (id && priorRevisions[id] !== undefined && songs[id]) {
          seenAt[id] = priorAt[id];
          seenRevision[id] = priorRevisions[id];
        }
      }
      keepBaseline(preserveId);
      Object.keys(unsaved).forEach(function (id) {
        if (future[id]) return;
        keepBaseline(id);
        songs[id] = unsaved[id];
      });
    }
    took(readSafely(KEY_SONGS) || {});

    /* Read-modify-write against what is in storage right now. */
    function update(change) {
      if (!available || health.blocked) return false;
      var map = readSafely(KEY_SONGS);
      if (!map) return false;
      map = safeMap(map); // reserved ids stay own keys through the write
      if (change(map) === false) return false;
      if (!writeJSON(KEY_SONGS, map)) return false;
      took(map);
      return true;
    }

    return {
      available: function () { return available; },
      temporary: function () { return temporary; },
      health: function () { return { quarantined: health.quarantined.slice(), blocked: health.blocked }; },
      readQuarantined: function (key) { return readText(key); },
      list: function () {
        return Object.keys(songs).map(function (id) { return songs[id]; })
          .sort(function (a, b) { return b.updatedAt - a.updatedAt; });
      },
      get: function (id) { return songs[id] ? cloneSong(songs[id]) : null; },
      has: function (id) { return !!songs[id]; },
      isFuture: function (id) { return Object.prototype.hasOwnProperty.call(future, id); },
      futureList: function () {
        return Object.keys(future).map(function (id) {
          var raw = future[id];
          return { id: id, title: str(raw.title, 80).trim() || 'Song from a newer version', raw: JSON.parse(JSON.stringify(raw)) };
        });
      },
      allForExport: function () {
        return this.list().concat(this.futureList().map(function (entry) { return entry.raw; }));
      },
      save: function (song, expectedExisting) {
        var self = this;
        this.lastKept = null;
        this.lastSaveError = null;
        if (futureSong(song)) { this.lastSaveError = 'future'; return false; }
        var copy = cloneSong(song);
        if (!copy) return false;
        delete unsaved[copy.id];
        var known = seenAt[copy.id], revision = seenRevision[copy.id];
        var ok = update(function (map) {
          if ((expectedExisting || known !== undefined) && !Object.prototype.hasOwnProperty.call(map, copy.id)) {
            self.lastSaveError = 'deleted';
            return false;
          }
          if (futureSong(map[copy.id])) { self.lastSaveError = 'future'; return false; }
          var there = map[copy.id] && normalizeSong(map[copy.id], copy.id);
          // Timestamps can be identical. Compare the stored record, not its clock.
          if (there && revision !== undefined && revisionOf(map[copy.id]) !== revision) {
            var kept = duplicateSong(there);
            kept.title = (there.title + ' (other tab)').slice(0, 80);
            map[kept.id] = kept;
            self.lastKept = kept;
          }
          map[copy.id] = copy;
        });
        if (!ok) {
          this.lastKept = null;
          if (this.lastSaveError === 'deleted') delete songs[copy.id];
          else if (this.lastSaveError === 'future') this.reload();
          else {
            var previous = songs[copy.id];
            if (!previous || !previous.flags.saved) copy.flags.saved = false;
            songs[copy.id] = unsaved[copy.id] = copy;
          }
        }
        return ok;
      },
      importSong: function (song) {
        var copy = cloneSong(song);
        if (!copy) return false;
        return update(function (map) {
          // Another tab may have added this ID since the shelf was rendered.
          if (Object.prototype.hasOwnProperty.call(map, copy.id)) {
            do { copy.id = uid(); } while (Object.prototype.hasOwnProperty.call(map, copy.id));
            var suffix = ' (imported)';
            copy.title = copy.title.slice(0, 80 - suffix.length) + suffix;
          }
          map[copy.id] = copy;
        });
      },
      /* Edits that storage refused and that exist only in this tab. */
      isUnsaved: function (id) { return !!unsaved[id]; },
      hasUnsaved: function () { return Object.keys(unsaved).length > 0; },
      /* Storage may have room again: try each waiting song once. Returns how many are still waiting. */
      retryUnsaved: function () {
        var self = this;
        Object.keys(unsaved).forEach(function (id) {
          var copy = unsaved[id], known = seenAt[id] !== undefined;
          if (!self.save(copy, known) && self.lastSaveError) songs[id] = unsaved[id] = copy; // deleted or newer elsewhere: still the only copy
        });
        this.lastSaveError = this.lastKept = null;
        return Object.keys(unsaved).length;
      },
      remove: function (id) {
        var waiting = unsaved[id];
        delete unsaved[id];
        var ok = update(function (map) {
          if (futureSong(map[id])) return false;
          delete map[id];
        });
        if (!ok && waiting) unsaved[id] = waiting;
        return ok;
      },
      /* What storage holds for one song right now (another tab may have changed it). */
      peek: function (id) {
        var r = readObject(KEY_SONGS);
        return r.ok && r.value && Object.prototype.hasOwnProperty.call(r.value, id) && r.value[id]
          ? normalizeSong(r.value[id], id) : null;
      },
      reload: function (preserveId) { var m = readSafely(KEY_SONGS); if (m) took(m, preserveId); },
      /* The updatedAt storage held for this song when this tab last read or wrote it. */
      seen: function (id) { return seenAt[id]; },
      revision: function (id) { return seenRevision[id]; },
      peekRevision: function (id) {
        var r = readObject(KEY_SONGS);
        return r.ok && r.value && Object.prototype.hasOwnProperty.call(r.value, id) && r.value[id] && !futureSong(r.value[id])
          ? revisionOf(r.value[id]) : undefined;
      },
      count: function () { return Object.keys(songs).length; },
      loadProfile: function () {
        var p = readSafely(KEY_PROFILE) || {};
        return {
          tutorialDone: p.tutorialDone === true,
          welcomed: p.welcomed === true,
          currentSongId: typeof p.currentSongId === 'string' ? p.currentSongId : null,
          stamps: p.stamps && typeof p.stamps === 'object' ? p.stamps : {},
          songsStarted: Math.max(0, Number(p.songsStarted) || 0),
          settings: normalizeSettings(p.settings)
        };
      },
      /* Merge with what another tab may have stored: stamps and progress only ever grow. */
      saveProfile: function (profile) {
        if (!available) return false;
        var stored = readSafely(KEY_PROFILE);
        if (stored === null) return false;
        var merged = JSON.parse(JSON.stringify(profile));
        if (stored.stamps && typeof stored.stamps === 'object') {
          Object.keys(stored.stamps).forEach(function (k) { if (!merged.stamps[k]) merged.stamps[k] = stored.stamps[k]; });
          profile.stamps = merged.stamps;
        }
        if (stored.tutorialDone === true) merged.tutorialDone = profile.tutorialDone = true;
        if (stored.welcomed === true) merged.welcomed = profile.welcomed = true;
        merged.songsStarted = profile.songsStarted = Math.max(Number(stored.songsStarted) || 0, Number(profile.songsStarted) || 0);
        return writeJSON(KEY_PROFILE, merged);
      }
    };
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
      _data: data
    };
  }

  /* ---------------- Export / import ---------------- */
  function exportSongs(songs) {
    return JSON.stringify({
      app: 'Songwriting House', format: 'swh-songs', formatVersion: SCHEMA,
      exportedAt: new Date().toISOString(),
      songs: songs.map(function (s) { return JSON.parse(JSON.stringify(s)); })
    }, null, 2);
  }

  /* Returns {songs: [...normalized], errors: [...]} */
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
    var songs = [], errors = [];
    list.forEach(function (raw, i) {
      if (futureSong(raw)) { errors.push('Song ' + (i + 1) + ' needs a newer version of Songwriting House. Keep this backup file until you have it.'); return; }
      var s = normalizeSong(raw);
      if (s) songs.push(s); else errors.push('Song ' + (i + 1) + ' could not be read.');
    });
    return { songs: songs, errors: errors };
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
    SCHEMA: SCHEMA, KEY_SONGS: KEY_SONGS, SECTION_KEYS: SECTION_KEYS, MELODY_KEYS: MELODY_KEYS, KEY_IDS: KEY_IDS, MIX_PARTS: MIX_PARTS, KEY_PROFILE: KEY_PROFILE, ROOM_ORDER: ROOM_ORDER,
    LEAD_SOUNDS: LEAD_SOUNDS, CHORD_SOUNDS: CHORD_SOUNDS, GROOVES: GROOVES, BLOCK_TYPES: BLOCK_TYPES,
    uid: uid, createSong: createSong, normalizeSong: normalizeSong, cloneSong: cloneSong, duplicateSong: duplicateSong,
    roomReady: roomReady, roomUnlocked: roomUnlocked, advanceReached: advanceReached, progress: progress, hasText: hasText,
    makeLibrary: makeLibrary, memoryStorage: memoryStorage, normalizeSettings: normalizeSettings, exportSongs: exportSongs, importText: importText,
    songToText: songToText, safeFileStem: safeFileStem
  };
});
