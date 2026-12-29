/* Songwriting House — app controller: routing, saving, tutorial, shelf. */
(function () {
  'use strict';
  var SWH = window.SWH, M = SWH.Music, S = SWH.Store, A = SWH.Audio, UI = SWH.UI, h = UI.h;
  var VERSION = '1.0.15';
  var KEY_BLANK = 'swh.blank'; // sessionStorage: the new, still empty song open in this tab
  var UNDO_PART = { lyrics: 'lyrics', melody: 'melody', chords: 'chords', structure: 'arrangement' };
  // Song fields each undo part restores. Lyric undo also restores scrap paper, so a line moved to scraps comes back once.
  var UNDO_FIELDS = { lyrics: ['lyrics', 'scraps'] };
  function undoFields(part) { return UNDO_FIELDS[part] || [part]; }

  var ROOMS = [
    { id: 'lyrics', name: 'Lyric Workshop', place: "Quill's Library", char: 'quill', where: 'upstairs on the left',
      blurb: 'Find something to say and write your verses and chorus.',
      need: 'Write at least one line in Verse 1 and one line in the Chorus.' },
    { id: 'melody', name: 'Melody Maker', place: "Pip's Music Room", char: 'pip', where: 'upstairs on the right',
      blurb: 'Turn your words into a tune on the note grid.',
      need: 'Add at least one note to the verse melody and one to the chorus melody.' },
    { id: 'chords', name: 'Chord Builder', place: "Bramble's Kitchen", char: 'bramble', where: 'downstairs on the left',
      blurb: 'Mix chords to set the mood under your melody.',
      need: 'Fill all four chord slots for the verse and for the chorus.' },
    { id: 'structure', name: 'Song Structure Room', place: "Timber's Workshop", char: 'timber', where: 'downstairs on the right',
      blurb: 'Arrange verses and choruses and hear how the order changes the ride.',
      need: 'Keep at least one verse and one chorus in the arrangement.' },
    { id: 'studio', name: 'Song Studio', place: "Echo's Attic Studio", char: 'echo', where: 'up in the attic',
      blurb: 'Put it all together, play it, and save it.',
      need: 'Play your song and save it to your Song Shelf.' }
  ];

  var App = SWH.App = {
    VERSION: VERSION,
    ROOMS: ROOMS,
    lib: null, profile: null, song: null, songWasStored: false,
    view: null, roomModule: null, history: {}, dirty: false, saveTimer: null, currentGuide: null, seen: {},

    init: function () {
      var storage = null;
      try { storage = window.localStorage; } catch (e) { storage = null; }
      this.lib = S.makeLibrary(storage);
      this.journal = SWH.recovery(storage);
      this.lib.onStored = function (id, song) { App.journal.clear('song:' + id, song); };
      this.profile = this.lib.loadProfile();
      this.tidyLater();
      this.lib.onNotes = function () { App.tidyLater(); };
      var id = this.profile.currentSongId;
      this.song = (id && this.lib.get(id)) || null;
      // A new song that has nothing in it yet is not on the shelf. After a reload it is still the open song,
      // so the next words never go into an older one.
      var blank = this.blankSong();
      if (blank) { this.song = blank; this.profile.currentSongId = blank.id; }
      if (!this.song && this.lib.count()) this.song = this.lib.get(this.lib.list()[0].id);
      this.songWasStored = !!this.song && !blank;
      this.applySettings();

      var unlock = function () { A.unlock(); };
      ['touchend', 'click', 'keydown'].forEach(function (ev) { document.addEventListener(ev, unlock, true); });

      var self = this;
      window.addEventListener('hashchange', function () { self.route(); });
      document.addEventListener('keydown', function (e) { self.spaceKey(e); });
      document.addEventListener('visibilitychange', function () { if (document.hidden) { self.flushSave(); A.stop(); } });
      window.addEventListener('pagehide', function () { self.flushSave(); });
      // Closing or reloading would lose work that exists only in this tab: let the browser ask first.
      window.addEventListener('beforeunload', function (e) {
        self.flushSave();
        if (self.profilePending) self.saveProfile();
        if (self.draftRejected() || self.lib.hasUnsaved() || self.quickUnsafe ||
            (self.lib.temporary() && self.lib.count())) { e.preventDefault(); e.returnValue = ''; }
      });
      this.buildTopbar();
      if (blank) this.setSaveStatus('empty');
      this.route();
      if (!this.lib.available() || this.lib.temporary()) {
        this.setSaveStatus(this.lib.temporary() ? 'temporary' : 'error');
        UI.toast('Saving is not available in this browser mode. Use "Download backup" in the Studio to keep your song.', 'warn');
      }
      window.addEventListener('storage', function (e) { if (e.key === S.KEY_SONGS || e.key === null) self.onOtherTab(); });
      var health = this.lib.health();
      this.journal.scan(function (records) { SWH.offerRecovery(self, records); });
      if (health.quarantined.length) setTimeout(function () { self.showSetAside(health.quarantined); }, 250);
      if (health.blocked) { this.setSaveStatus('error'); UI.toast('Saved data on this device could not be read, so saving is paused to protect it. Use "Download backup" to keep new work.', 'warn'); }
    },

    /* Remember, in this tab only, that a new and still empty song is open. */
    keepBlank: function (song) {
      try {
        if (song) window.sessionStorage.setItem(KEY_BLANK, JSON.stringify({ id: song.id, mode: song.mode }));
        else window.sessionStorage.removeItem(KEY_BLANK);
      } catch (e) { /* without it, a reload opens the newest song, as before */ }
    },
    blankSong: function () {
      var note = null;
      try { note = JSON.parse(window.sessionStorage.getItem(KEY_BLANK)); } catch (e) { note = null; }
      if (!note || typeof note.id !== 'string' || !note.id || this.lib.has(note.id) || this.lib.isFuture(note.id)) return null;
      var song = S.createSong({ mode: note.mode === 'free' ? 'free' : 'guided' });
      song.id = note.id;
      return song;
    },

    /* Another tab changed the saved songs. Never silently lose either version. */
    onOtherTab: function () {
      var before = this.song ? this.lib.basis(this.song) : undefined;
      this.reportCrossing(this.lib.sync());
      var other = this.song ? this.lib.peek(this.song.id) : null;
      // A future-version song is kept as raw data, never interpreted or overwritten.
      if (this.song && this.lib.isFuture(this.song.id)) {
        this.setSaveStatus('error');
        UI.toast('This song was saved by a newer version. Download your current work as a backup before updating.', 'warn');
      } else if (this.song && !other && this.songWasStored && before !== undefined && !(this.song.id in this.lib.damaged())) {
        var told = this.saveState === 'deleted';
        this.setSaveStatus('deleted');
        if (!told) UI.toast('This song was deleted in another tab. Download a backup to keep the work in this tab.', 'warn');
      }
      if (other && this.lib.basis(other) !== before) {
        if (!this.dirty) {
          A.stop();
          this.song = other;
          this.songWasStored = true;
          this.resetHistory();
          if (this.view !== 'shelf') this.refreshView();
          UI.toast('Updated with changes made in another tab.');
        } else {
          // Commit both versions in one library write. A failed write retains the old baseline for retry.
          this.flushSave();
        }
      }
      // The other tab may have made room.
      if (this.dirty && this.song && this.lib.problem(this.song.id) === 'full') this.flushSave();
      else if (this.lib.hasUnsaved()) this.retryUnsaved();
      if (this.view === 'shelf') this.mount('shelf');
    },
    /* Clear the library's short-lived safety notes once they have done their job. */
    tidyLater: function () {
      var self = this;
      clearTimeout(this.tidyTimer);
      this.tidyTimer = setTimeout(function () { if (self.lib.tidy()) self.tidyLater(); }, S.NOTE_MS + 500);
    },
    reportCrossing: function (crossed) {
      crossed.kept.forEach(function (kept) { UI.toast('Two tabs saved this song at the same moment. Both versions are on your Song Shelf: look for "' + kept.title + '".', 'warn'); });
      crossed.revived.forEach(function (title) { UI.toast('"' + title + '" is back on your Song Shelf, because another tab saved at the moment you deleted it. Delete it again if you still want it gone.', 'warn'); });
    },
    /* Songs that storage refused earlier: try them again, and say so if another tab's version was kept beside one. */
    retryUnsaved: function () {
      this.lib.retryUnsaved();
      this.lib.retryKept.forEach(function (kept) { UI.toast('A waiting song is saved now. Another tab had changed it too, so that version is on your Song Shelf as "' + kept.title + '".', 'warn'); });
    },
    showSetAside: function (keys) {
      var self = this;
      UI.modal({
        title: 'Some saved data could not be read', character: 'maple', className: 'modal--wide',
        body: [
          h('p', null, 'Part of the saved data on this device was damaged and could not be opened. Nothing was deleted: the game kept an exact copy and started a fresh shelf, so new songs can still be saved.'),
          h('p', { class: 'small muted' }, 'If you have a backup file, use Import backup on the Song Shelf. You can also copy the kept data to save it or to ask for help recovering it.')
        ],
        actions: [{ label: 'Close' }, { label: 'Show the kept copy', primary: true, onClick: function () {
          var text = keys.map(function (k) { return self.lib.readQuarantined(k) || ''; }).join('\n\n');
          UI.showTextBox('Songwriting House kept data.json', text, 'This is the exact data that could not be read. Copy it and keep it somewhere safe, for example in a note.');
        } }]
      });
    },

    /* Space in a room plays the room's main Play button, or stops what is playing. It only acts when focus
       is not on something that uses Space itself (a field, button, link, grid or other control) and no
       dialog is open. */
    spaceKey: function (e) {
      if (e.key !== ' ' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || this.view !== 'room') return;
      var t = e.target;
      if (t && t.closest && t.closest('input, textarea, select, button, a, label, summary, [contenteditable], [role="button"], [role="tab"], [role="radio"], [role="checkbox"], [role="slider"], [role="grid"], [role="gridcell"], [role="listbox"], [role="option"], [role="menuitem"], [role="switch"], .roll')) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (A.isPlaying()) { e.preventDefault(); A.stop(); return; }
      var main = document.getElementById('main');
      var btn = main && ['studio-play', 'play-arrangement', 'play-both', 'play-melody'].map(function (id) {
        return main.querySelector('[data-test="' + id + '"]');
      }).filter(function (b) { return b && !b.disabled; })[0];
      if (btn) { e.preventDefault(); btn.click(); }
    },

    /* ---------------- Routing ---------------- */
    /* Addresses are plain names (#house, #shelf, #lyrics ...) so they work
       everywhere, including hosts that only pass simple #names. The older
       #/room/lyrics form is still understood. */
    go: function (path) {
      var name = String(path).replace(/^room\//, '');
      var target = '#' + name;
      if (location.hash === target) this.route(); else location.hash = target;
    },
    route: function () {
      var hash = (location.hash || '').replace(/^#\/?/, '');
      var parts = hash.split('/');
      var view = parts[0] || 'title';
      if (this.roomInfo(view)) { parts = ['room', view]; view = 'room'; }
      if (view !== 'title' && view !== 'shelf' && !this.song) { this.mount('title'); return; }
      if (view === 'room') {
        var room = parts[1];
        if (!this.roomInfo(room)) { this.go('house'); return; }
        if (!S.roomUnlocked(this.song, room)) { this.mount('house'); this.lockedMessage(room); return; }
        this.mount('room', room);
        return;
      }
      if (view === 'house' || view === 'shelf') { this.mount(view); return; }
      this.mount('title');
    },
    mount: function (view, room) {
      A.stop();
      if (this.roomModule && this.roomModule.unmount) { try { this.roomModule.unmount(); } catch (e) { console.error(e); } }
      this.roomModule = null;
      this.currentGuide = null;
      this.syncDisplay();
      var main = document.getElementById('main');
      UI.clear(main);
      this.view = view;
      this.room = room || null;
      if (this.room !== 'studio') this.pendingStage = false; // a stage request is for the Studio visit that follows it
      document.body.setAttribute('data-view', view + (room ? '-' + room : ''));
      if (view === 'title') this.renderTitle(main);
      else if (view === 'house') SWH.House.render(main, this);
      else if (view === 'shelf') this.renderShelf(main);
      else if (view === 'room') {
        var mod = SWH.Rooms[room];
        this.roomModule = mod;
        try {
          var talk = this.crossTalk(room);
          mod.mount(main, this);
          if (talk && this.currentGuide) this.currentGuide.say(talk.msg, talk.actions);
        } catch (err) {
          console.error(err);
          this.roomSnag(main, mod, room);
        }
      }
      this.updateTopbar();
      window.scrollTo(0, 0);
      var heading = main.querySelector('h1, h2');
      // leave focus alone when the mount opened a dialog (a Concert opens the sing-along stage)
      if (heading && view !== 'title' && !document.querySelector('[aria-modal="true"]')) { heading.setAttribute('tabindex', '-1'); try { heading.focus({ preventScroll: true }); } catch (e) { heading.focus(); } }
      document.title = (view === 'room' ? this.roomInfo(room).name + ' · ' : view === 'shelf' ? 'Song Shelf · ' : '') + 'Songwriting House';
    },
    /* A room failed to open: never leave a half-built screen. The song is saved first. */
    roomSnag: function (main, mod, room) {
      var self = this, info = this.roomInfo(room);
      if (mod && mod.unmount) { try { mod.unmount(); } catch (e) { /* ignore */ } }
      this.roomModule = null;
      this.currentGuide = null;
      this.flushSave();
      UI.clear(main);
      main.appendChild(h('section', { class: 'panel room-snag', 'data-test': 'room-snag' },
        h('h1', null, 'This room hit a snag'),
        h('p', null, 'Something went wrong while opening the ' + (info ? info.name : 'room') + '. ' + (this.kept() ? 'Your song is safe.' : 'Your song is not saved yet: download a backup.')),
        h('div', { class: 'stack' },
          h('button', { type: 'button', class: 'btn btn-primary', 'data-test': 'snag-house', onclick: function () { self.go('house'); } }, 'Back to the house'))));
    },
    refreshView: function () {
      if (this.view === 'room') this.mount('room', this.room);
      else this.mount(this.view || 'house');
    },

    /* True when what the player has made is really on this device. The friendly "safe" and "saved" lines show only then. */
    kept: function () { return !this.lib.temporary() && !this.lib.hasUnsaved() && ['error', 'deleted', 'temporary'].indexOf(this.saveState) === -1; },
    roomInfo: function (id) { return ROOMS.filter(function (r) { return r.id === id; })[0] || null; },
    nextRoom: function () {
      if (!this.song) return null;
      for (var i = 0; i < ROOMS.length; i++) if (!S.roomReady(this.song, ROOMS[i].id)) return S.roomUnlocked(this.song, ROOMS[i].id) ? ROOMS[i].id : null;
      return null;
    },

    /* ---------------- State changes ---------------- */
    commit: function (mutator, opts) {
      opts = opts || {};
      if (!this.song) return;
      if (opts.undo) this.pushUndo(opts.undo, opts.part);
      var before = this.song.flags.reached;
      mutator(this.song);
      this.song.updatedAt = Date.now();
      this.scheduleSave();
      this.syncDisplay();
      S.advanceReached(this.song);
      if (this.song.mode === 'guided' && this.song.flags.reached > before) {
        var opened = ROOMS[this.song.flags.reached];
        UI.toast('The ' + opened.name + ' is now open.', 'good');
      }
      this.checkStamps();
      this.updateTopbar();
      if (this.roomModule && this.roomModule.onCommit) this.roomModule.onCommit(opts);
      this.checkTutorial();
    },
    /*
     * Undo is per room and restores only that room's part of the song
     * (lyric lines with scrap paper, melody, chords or arrangement). Title, key,
     * topic, sounds and other rooms' work are never rolled back by an undo.
     * History lives in memory only; it is never saved.
     */
    undoPart: function () { return UNDO_PART[this.room] || null; },
    hist: function (part) { return this.history[part] || (this.history[part] = { undo: [], redo: [] }); },
    resetHistory: function () { this.history = {}; },
    pushUndo: function (label, part) {
      part = part || this.undoPart();
      if (!part || !this.song) return;
      var hs = this.hist(part);
      hs.undo.push({ label: label, part: part, json: this.snapPart(part) });
      if (hs.undo.length > 40) hs.undo.shift();
      hs.redo = [];
    },
    canUndo: function () { var p = this.undoPart(); return !!p && this.hist(p).undo.length > 0; },
    canRedo: function () { var p = this.undoPart(); return !!p && this.hist(p).redo.length > 0; },
    undoLabel: function () { var p = this.undoPart(), u = p ? this.hist(p).undo : []; return u.length ? u[u.length - 1].label : ''; },
    snapPart: function (part) { var s = this.song; return JSON.stringify(undoFields(part).map(function (f) { return s[f]; })); },
    applyPart: function (entry) {
      var temp = JSON.parse(JSON.stringify(this.song)), vals = JSON.parse(entry.json), self = this;
      var fields = undoFields(entry.part);
      fields.forEach(function (f, i) { temp[f] = vals[i]; });
      var fixed = S.normalizeSong(temp);
      fields.forEach(function (f) { self.song[f] = fixed[f]; });
      this.song.updatedAt = Date.now();
      S.advanceReached(this.song);
      this.scheduleSave();
      this.refreshView();
    },
    undo: function () {
      var p = this.undoPart();
      if (!p) return;
      var hs = this.hist(p), entry = hs.undo.pop();
      if (!entry) return;
      hs.redo.push({ label: entry.label, part: p, json: this.snapPart(p) });
      this.applyPart(entry);
      UI.toast('Undid: ' + entry.label);
    },
    redo: function () {
      var p = this.undoPart();
      if (!p) return;
      var hs = this.hist(p), entry = hs.redo.pop();
      if (!entry) return;
      hs.undo.push({ label: entry.label, part: p, json: this.snapPart(p) });
      this.applyPart(entry);
      UI.toast('Redid: ' + entry.label);
    },
    /* Undo + redo buttons used by every editing room. */
    historyButtons: function () {
      var self = this;
      return [
        h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'undo', disabled: !this.canUndo(), onclick: function () { self.undo(); } }, UI.icon('undo'), ' Undo'),
        h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'redo', disabled: !this.canRedo(), onclick: function () { self.redo(); } }, UI.icon('redo'), ' Redo')
      ];
    },
    syncDisplay: function () {
      M.setDisplay({ key: this.song ? this.song.key : 'C', names: this.profile ? this.profile.settings.names : 'letters' });
    },
    applySettings: function () {
      var st = this.profile.settings;
      document.body.classList.toggle('text-large', st.textSize === 'large');
      document.body.classList.toggle('motion-reduced', st.motion === 'reduced');
      A.setVolume(st.volume);
      this.syncDisplay();
    },

    scheduleSave: function () {
      var self = this;
      this.dirty = true;
      if (!this.journal.save('song:' + this.song.id, this.song) && !this.lib.temporary() && !this.warnedDraft) {
        this.warnedDraft = true;
        UI.toast('Emergency storage unavailable. Wait for Saved or download a backup.', 'warn');
      }
      this.setSaveStatus('saving');
      clearTimeout(this.saveTimer);
      // The first words of a new song are saved at once: until then nothing of it is on this device.
      this.saveTimer = setTimeout(function () { self.flushSave(); }, this.songWasStored ? 450 : 0);
    },
    flushSave: function (force) {
      if (!this.song || (!this.dirty && !force)) return true;
      clearTimeout(this.saveTimer);
      var ok = this.lib.save(this.song, this.songWasStored);
      if (!ok && !this.lib.lastSaveError) { // no room: the pending copy gives up its own
        var putBack = this.journal.stepAside();
        if (putBack) { ok = this.lib.save(this.song, this.songWasStored); putBack(ok); }
      }
      if (this.lib.lastKept) UI.toast('"' + this.song.title + '" was also changed in another tab. That version is saved on your Song Shelf as "' + this.lib.lastKept.title + '".', 'warn');
      if (ok) {
        this.songWasStored = true;
        this.keepBlank(null);
        this.profile.currentSongId = this.song.id;
        this.saveProfile();
      }
      this.dirty = !ok;
      var deleted = this.lib.lastSaveError === 'deleted';
      this.setSaveStatus(deleted ? 'deleted' : ok ? (this.lib.temporary() ? 'temporary' : 'saved') : 'error');
      if (!ok && !this.warnedSaveFail && this.lib.available()) {
        this.warnedSaveFail = true;
        UI.toast(deleted ? 'This song was deleted in another tab. Download a backup to keep the work in this tab.' :
          this.lib.lastSaveError === 'future' ? 'This song was saved by a newer version. Your edits could not replace it. Download a backup to keep your work.' :
          'Your latest changes could not be saved on this device. Use "Download backup" in the Studio to keep your song.', 'warn');
      }
      if (ok) {
        this.warnedSaveFail = false;
        if (this.lib.hasUnsaved()) this.retryUnsaved(); // storage is accepting writes again
      }
      return ok;
    },
    saveProfile: function () {
      var self = this;
      clearTimeout(this.profileTimer);
      if (this.lib.saveProfile(this.profile)) { this.profilePending = false; return; }
      if (!this.profilePending) UI.toast('Could not remember progress or the open song. Check My Songs when you return.', 'warn');
      this.profilePending = true;
      this.profileTimer = setTimeout(function () {
        self.profilePending = !self.lib.saveProfile(self.profile);
      }, 600);
    },
    /* In a tab where the browser keeps nothing (private browsing, storage blocked), the song goes on
       this tab's shelf: it still counts as saved so the tour can finish, and the toast says where it is. */
    saveToShelf: function () {
      var before = this.song.flags.saved, temporary = this.lib.temporary();
      this.song.flags.saved = true;
      this.song.updatedAt = Date.now();
      var ok = this.flushSave(true);
      if (!ok) this.song.flags.saved = before;
      if (ok) {
        S.advanceReached(this.song);
        this.checkStamps();
        this.updateTopbar();
        this.checkTutorial();
        if (temporary) UI.toast('This song is in this tab only. Download a backup to keep a copy.', 'warn');
        else UI.toast('Saved "' + this.song.title + '" to your Song Shelf on this device.', 'good');
      } else if (this.lib.lastSaveError !== 'deleted') UI.toast('This browser would not save. Use "Download backup" to keep a copy.', 'warn');
      return ok;
    },

    checkStamps: function () {
      var earned = SWH.Stamps.check(this.song, this.profile, { songCount: this.lib.count() + (this.lib.has(this.song.id) ? 0 : 1) });
      if (!earned.length) return;
      this.saveProfile();
      var self = this;
      if (earned.length >= 3) {
        var names = earned.map(function (st) { return st.name; });
        UI.toast(earned.length + ' stamps earned at once: ' + names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] + '. Read about them in your Stamp book on the house.', 'stamp');
        if (this.roomModule && this.roomModule.onStamps) this.roomModule.onStamps();
        return;
      }
      earned.forEach(function (st, i) {
        setTimeout(function () {
          UI.toast('Stamp earned: ' + st.name + '. ' + st.msg, 'stamp');
          // the toast announces the stamp; don't talk over a guide that is offering something to play
          if (self.currentGuide && i === earned.length - 1 && !(self.currentGuide.hasActions && self.currentGuide.hasActions())) self.currentGuide.say(st.msg);
        }, i * 1400);
      });
      if (this.roomModule && this.roomModule.onStamps) this.roomModule.onStamps();
    },

    checkTutorial: function () {
      if (this.profile.tutorialDone || this.song.mode !== 'guided' || !S.roomReady(this.song, 'studio')) return;
      this.profile.tutorialDone = true;
      this.saveProfile();
      this.flushSave(true);
      var self = this;
      // Check after this moment, so a song that is just starting is seen as playing.
      // If the device's audio clock stops moving (some web views, a stalled tab), don't wait forever:
      // after 5 seconds with no progress, or with sound paused, show the celebration anyway.
      // It also waits while a dialog is open (the sing-along stage, a question), so it never opens on top of one.
      var lastBeat = null, stuckSince = 0, title = this.song.title;
      setTimeout(function waitForQuiet() {
        if (document.querySelector('[aria-modal="true"]')) { stuckSince = 0; setTimeout(waitForQuiet, 400); return; }
        if (A.isPlaying()) {
          var beat = A.currentBeat(), now = Date.now();
          if (A.state() !== 'running' || beat === lastBeat) { if (!stuckSince) stuckSince = now; }
          else stuckSince = 0;
          lastBeat = beat;
          if (!stuckSince || now - stuckSince < 5000) { setTimeout(waitForQuiet, 400); return; }
        }
        self.celebrate(title);
      }, 300);
      if (this.currentGuide) this.currentGuide.say(this.kept() ? 'Your first song is saved and complete. Listen all the way through, then something new opens up.' : 'Your first song is complete. It is not saved yet: download a backup.');
    },

    celebrate: function (title) {
      var self = this;
      UI.confetti();
      UI.modal({
        title: 'You wrote a song!', character: 'echo', className: 'modal--celebrate',
        body: [
          h('p', null, '"' + (title || this.song.title) + (this.kept() ? '" is on your Song Shelf, with your words, your melody, your chords and your arrangement.' : '" is complete, with your words, your melody, your chords and your arrangement. It is not saved yet: download a backup.')),
          h('p', null, h('strong', null, 'Free Write is unlocked. '), 'From now on you can start songs that open every room at once, in any order. The guided tour is always there too.')
        ],
        actions: [
          { label: 'Keep working on this song' },
          { label: 'Back to the house', onClick: function () { self.go('house'); } },
          { label: 'Start a Free Write song', primary: true, test: 'celebrate-freewrite', onClick: function () { self.leaveSong(function () { self.newSong('free'); self.go('house'); }); } }
        ]
      });
    },

    /* ---------------- Songs ---------------- */
    /* Edits storage refused (song deleted elsewhere, or saved by a newer version) exist only in this editor. */
    draftRejected: function () {
      var problem = this.song && this.dirty ? this.lib.problem(this.song.id) : null;
      return problem === 'deleted' || problem === 'future';
    },
    /* Run an action that replaces the open song, unless that would drop rejected edits: then ask first. */
    leaveSong: function (action) {
      if (!this.song || this.flushSave() || !this.draftRejected()) { action(); return; }
      var self = this, song = this.song;
      UI.modal({
        title: 'Your latest changes are not saved', character: 'maple', className: 'modal--draft',
        body: [h('p', null, '"' + song.title + '" ' + (this.lib.problem(song.id) === 'future' ? 'was saved by a newer version of Songwriting House' : 'was deleted in another tab') +
          ', so your latest changes could not be saved on this device. They are still here in this song.'),
          h('p', null, 'Save them as a new song, or download a backup that you can import later from the Song Shelf.')],
        actions: [
          { label: 'Save as a new song', primary: true, test: 'draft-copy', onClick: function () {
            var copy = self.lib.keepAsNew(song.id);
            if (!copy) { UI.toast('The new song could not be saved on this device. Download a backup instead.', 'warn'); return true; }
            UI.toast('Saved your changes as "' + copy.title + '".', 'good');
            if (self.song === song) self.dirty = false;
            action();
          } },
          { label: 'Download backup', test: 'draft-backup', onClick: function () {
            UI.downloadText(S.safeFileStem(song.title) + ' backup.json', S.exportSongs([song]));
            return true;
          } },
          { label: 'Stay with this song', test: 'draft-stay' },
          { label: 'Discard my changes', danger: true, test: 'draft-discard', onClick: function () {
            self.lib.discardUnsaved(song.id);
            if (self.song === song) self.dirty = false;
            action();
          } }
        ]
      });
    },
    newSong: function (mode, extra) {
      A.stop();
      if (this.song) this.flushSave();
      if (this.draftRejected()) return null; // callers go through leaveSong; never drop the edits silently
      var s = S.createSong(Object.assign({}, extra || {}, { mode: mode === 'free' && this.profile.tutorialDone ? 'free' : 'guided' }));
      this.song = s;
      this.songWasStored = false;
      this.resetHistory();
      this.profile.songsStarted++;
      this.profile.currentSongId = s.id;
      // A plain blank song waits in memory until its first change, so pressing New song and leaving
      // does not leave empty "Untitled Song" records on the shelf. Its first change saves it as usual.
      // Songs with a starting idea (a spark) and any storage trouble keep the old save-at-once path.
      var lib = this.lib, wait = !extra && lib.available() && !lib.temporary() && !lib.health().blocked;
      this.dirty = !wait;
      this.keepBlank(wait ? s : null);
      if (wait) { clearTimeout(this.saveTimer); this.setSaveStatus('empty'); }
      else this.flushSave(true);
      this.checkStamps();
      UI.toast((s.mode === 'free' ? 'New Free Write song started.' : 'New song started.') + (this.lib.hasUnsaved() || this.lib.temporary() ? '' : ' Your other songs are safe on the shelf.'));
      return s;
    },
    openSong: function (id) {
      A.stop();
      this.flushSave();
      if (this.draftRejected()) return false;
      var s = this.lib.get(id);
      if (!s) { UI.toast('That song could not be opened.', 'warn'); return false; }
      this.song = s;
      this.keepBlank(null);
      this.songWasStored = this.lib.seen(id) !== undefined;
      this.dirty = !this.songWasStored || this.lib.isUnsaved(id);
      this.setSaveStatus(this.lib.temporary() ? 'temporary' : this.songWasStored ? 'saved' : 'error');
      this.resetHistory();
      this.profile.currentSongId = id;
      this.saveProfile();
      if (this.dirty) this.flushSave(); // its last edits never reached storage: try again and show the real result
      return true;
    },
    /* The open song is gone from this tab: open the newest one left, if any. */
    openAnother: function () {
      var rest = this.lib.list();
      this.song = rest.length ? this.lib.get(rest[0].id) : null;
      this.keepBlank(null);
      this.songWasStored = !!this.song && this.lib.basis(this.song) !== undefined;
      this.dirty = !!this.song && this.lib.isUnsaved(this.song.id);
      this.profile.currentSongId = this.song ? this.song.id : null;
      this.saveProfile();
      this.resetHistory();
      if (this.song) this.setSaveStatus(this.dirty ? 'error' : this.lib.temporary() ? 'temporary' : 'saved');
    },
    promptNewSong: function () {
      var self = this;
      if (!this.profile.tutorialDone) {
        UI.modal({
          title: 'Start a new song?', character: 'maple',
          body: [h('p', null, (this.kept() ? 'Your current song stays safe on the Song Shelf. ' : 'Your current song is not saved yet: download a backup first. ') + 'The new song starts the guided tour from the Lyric Workshop.'),
            h('p', { class: 'muted' }, 'Free Write unlocks after you finish your first song.')],
          actions: [{ label: 'Cancel' }, { label: 'Start new song', primary: true, test: 'confirm-new-song', onClick: function () { self.leaveSong(function () { self.newSong('guided'); self.go('house'); }); } }]
        });
        return;
      }
      UI.modal({
        title: 'Start a new song', character: 'maple',
        body: h('p', null, (this.kept() ? 'Your current song stays safe on the Song Shelf. ' : 'Your current song is not saved yet: download a backup first. ') + 'How would you like to write this one?'),
        actions: [
          { label: 'Cancel' },
          { label: 'Guided tour', test: 'new-guided', onClick: function () { self.leaveSong(function () { self.newSong('guided'); self.go('house'); }); } },
          { label: 'Free Write', primary: true, test: 'new-free', onClick: function () { self.leaveSong(function () { self.newSong('free'); self.go('house'); }); } }
        ]
      });
    },
    renameSong: function () {
      var self = this;
      var input = h('input', { type: 'text', class: 'text-input', maxlength: '80', value: this.song.title, 'aria-label': 'Song title', 'data-test': 'rename-input' });
      UI.modal({
        title: 'Name your song', body: [h('label', { class: 'field-label' }, 'Song title'), input],
        actions: [{ label: 'Cancel' }, { label: 'Save title', primary: true, test: 'rename-save', onClick: function () {
          var v = input.value.trim() || 'Untitled Song';
          self.commit(function (s) { s.title = v.slice(0, 80); });
          self.refreshView();
        } }]
      });
    },
    lockedMessage: function (roomId) {
      var info = this.roomInfo(roomId), next = this.roomInfo(this.nextRoom());
      var msg = 'The ' + info.name + ' opens later on the tour.' + (next ? ' First, visit the ' + next.name + ': ' + next.need : '');
      if (this.currentGuide) this.currentGuide.say(msg);
      UI.toast(msg);
    },

    mapleMessage: function () {
      var s = this.song;
      if (!this.profile.welcomed) return "Welcome! I'm Maple. Every room in this house holds one part of a song.";
      var next = this.nextRoom();
      if (!next) {
        if (S.progress(s) === 5) return '"' + s.title + (this.kept() ? '" is complete and saved.' : '" is complete, but not saved yet.') + ' Revisit any room to change it, or start a new song.';
        return 'Wander anywhere you like.';
      }
      var info = this.roomInfo(next);
      if (s.mode === 'free') return 'Free Write: every room is open. The ' + info.name + ' still has room for your ideas.';
      return 'Next stop: the ' + info.name + ', ' + info.where + '. The glowing door is waiting.';
    },
    mapleTips: function () {
      return [
        'Tap any open room to go inside. Finished rooms light up.',
        this.lib.temporary() ? 'This browser keeps songs only while this tab is open. Download a backup before leaving.' : 'Every song saves on this device as you work. The Song Shelf in the hall keeps them all.',
        'Creative challenges earn stamps, and each stamp plants a flower out front.',
        'There is no wrong way to write a song here. Try things, listen, and keep what you like.',
        'You can always come back and change any part of your song.'
      ];
    },

    /* ---------------- Room scaffolding shared by every room ---------------- */
    /* Guides notice what changed in the room before theirs since their last look (this visit only, never
       saved) and offer to play the result. They describe the change; they never judge it. */
    crossTalk: function (room) {
      var part = { melody: 'lyrics', chords: 'melody', structure: 'chords', studio: 'arrangement' }[room];
      if (!part) return null;
      var s = this.song, now = JSON.stringify(s[part]);
      var box = this.seen[s.id] = this.seen[s.id] || {};
      var was = box[room];
      box[room] = now;
      if (was === undefined || was === now) return null;
      var hear = function (plan) { return function () { A.play(M.render(s, plan), { tempo: s.tempo }); }; };
      var stop = { label: 'Stop', test: 'talk-stop', run: function () { A.stop(); } };
      if (room === 'melody') return { msg: 'Quill passed me a note: your words changed since I last looked. The words on the notes follow the new syllables now. Hear the verse?',
        actions: [{ label: 'Hear the verse', test: 'talk-hear', run: hear([{ type: 'verse1' }]) }, stop] };
      if (room === 'chords') {
        var old = JSON.parse(was), sec = ['verse', 'chorus', 'bridge'].filter(function (k) { return JSON.stringify(old[k]) !== JSON.stringify(s.melody[k]); })[0] || 'verse';
        return { msg: 'Pip changed the ' + sec + ' melody since I last saw it. Hear the new tune over your ' + sec + ' chords?',
          actions: [{ label: 'Hear the ' + sec, test: 'talk-hear', run: hear([{ type: sec === 'verse' ? 'verse1' : sec }]) }, stop] };
      }
      if (room === 'structure') return { msg: 'Bramble swapped some chords since I last looked. Hear how the whole song builds with them?',
        actions: [{ label: 'Hear the whole song', test: 'talk-hear', run: hear(M.arrangementPlan(s)) }, stop] };
      var before = JSON.parse(was).map(function (t, i) { return { type: t, block: i }; });
      return { msg: 'Timber moved your sections around since I last looked. Hear the old order, then the new one, and notice how the song builds differently.',
        actions: [{ label: 'Old order', test: 'talk-old', run: hear(before) }, { label: 'New order', test: 'talk-new', run: hear(M.arrangementPlan(s)) }, stop] };
    },
    roomShell: function (roomId, guide) {
      var info = this.roomInfo(roomId);
      var self = this;
      var props = h('div', { class: 'room-props', role: 'group', 'aria-label': 'Things in this room (tap to hear)' });
      props.innerHTML = SWH.House.roomProps(roomId, this.song);
      props.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-prop]') : null;
        if (b) self.propAction(b, guide);
      });
      var el = h('section', { class: 'room room--' + roomId, 'aria-labelledby': 'room-title' },
        h('div', { class: 'room-scene' }, props,
          h('div', { class: 'room-titles' },
            h('p', { class: 'room-place' }, info.place),
            h('h1', { id: 'room-title', class: 'room-title' }, info.name),
            h('p', { class: 'room-blurb' }, info.blurb)),
          guide.el));
      var body = h('div', { class: 'room-body' });
      var nav = h('nav', { class: 'room-nav', 'aria-label': 'Room navigation' });
      el.appendChild(body);
      el.appendChild(nav);
      this.currentGuide = guide;
      return { el: el, body: body, nav: nav, props: props };
    },
    propAction: function (el, guide) {
      var s = this.song, kind = el.getAttribute('data-prop');
      el.classList.remove('tapped'); void el.offsetWidth; el.classList.add('tapped');
      if (kind === 'line') {
        var key = el.getAttribute('data-key'), i = Number(el.getAttribute('data-i'));
        var label = { verse1: 'Verse 1', chorus: 'Chorus', verse2: 'Verse 2', verse3: 'Verse 3', bridge: 'Bridge' }[key];
        // Quill taps out the line's rhythm: one soft note per syllable, eight to a bar
        var n = Math.min(16, SWH.Lyrics.countLineSyllables(s.lyrics[key][i]));
        var taps = function (count) { var b = []; for (var k = 0; k < count; k++) b.push({ s: Math.floor(k * 8 / count), l: Math.max(1, Math.floor(8 / count)), p: 4 }); return b; };
        if (n) A.play(M.render(s, [{ type: key, bars: [0, n > 8 ? 2 : 1], melody: [taps(Math.min(n, 8)), taps(n - 8), [], []], chordsOn: false }]), { tempo: s.tempo });
        guide.say('Pinned on the wall, ' + label + ' line ' + (i + 1) + ': \u201c' + s.lyrics[key][i] + '\u201d' +
          (n ? ' I tapped its rhythm: ' + n + ' syllable' + (n === 1 ? '' : 's') + '.' : ''));
      } else if (kind === 'note') {
        A.previewNote(M.degreeToMidi(Number(el.getAttribute('data-p')), s.key), s.sound.lead, 0.5);
      } else if (kind === 'chord') {
        var ch = el.getAttribute('data-chord');
        A.previewChord(ch, s.sound.chords, s.key);
        guide.say(M.chordLabel(ch) + ': ' + M.CHORDS[ch].feel);
      } else if (kind === 'block') {
        var idx = Number(el.getAttribute('data-idx')), t = s.arrangement[idx], prev = s.arrangement[idx - 1];
        if (!t) return;
        var info = M.SECTION_TYPES[t];
        var from = info.bars ? info.bars[0] : 0, plan = [{ type: t, bars: [from, from + 1] }];
        // Timber plays the join: the last bar of the block before, then the first bar of this one
        if (prev) { var pb = M.SECTION_TYPES[prev].bars || [0, 4]; plan.unshift({ type: prev, bars: [pb[1] - 1, pb[1]] }); }
        A.play(M.render(s, plan), { tempo: s.tempo });
        guide.say(info.label + ': ' + info.about + (prev ? ' That was the end of ' + M.SECTION_TYPES[prev].label + ' leading into it.' : ''));
      } else if (kind === 'onair') {
        // Echo previews the arrangement: the first bar of every section, in the song's order
        var sketch = s.arrangement.map(function (t) { var b = M.SECTION_TYPES[t].bars; return { type: t, bars: [b ? b[0] : 0, (b ? b[0] : 0) + 1] }; });
        A.play(M.render(s, sketch.length ? sketch : [{ type: 'chorus', bars: [0, 2] }]), { tempo: s.tempo });
        guide.say((s.flags.studioPlayed ? 'We are live! ' : '') + 'That was one bar of each section, in your song\u2019s order.' +
          (s.flags.studioPlayed ? '' : ' The ON AIR sign lights up once you play your whole song here.'));
      }
    },
    refreshProps: function (shell, roomId) { if (shell && shell.props) shell.props.innerHTML = SWH.House.roomProps(roomId, this.song); },

    structureValid: function () {
      var a = this.song.arrangement;
      return a.indexOf('chorus') !== -1 && (a.indexOf('verse1') !== -1 || a.indexOf('verse2') !== -1);
    },
    renderRoomNav: function (roomId, nav) {
      var self = this;
      UI.clear(nav);
      var idx = ROOMS.findIndex(function (r) { return r.id === roomId; });
      var info = ROOMS[idx], next = ROOMS[idx + 1], prev = ROOMS[idx - 1];
      var ready = roomId === 'structure' ? this.structureValid() : S.roomReady(this.song, roomId);
      nav.appendChild(h('button', { type: 'button', class: 'btn', onclick: function () { self.go('house'); } }, UI.icon('home'), ' House'));
      if (prev) nav.appendChild(h('button', { type: 'button', class: 'btn btn-ghost', onclick: function () { self.go('room/' + prev.id); } }, '← ' + prev.name));
      var spacer = h('div', { class: 'nav-spacer' });
      nav.appendChild(spacer);
      if (next) {
        var guided = this.song.mode === 'guided';
        var allowed = !guided || ready || S.roomUnlocked(this.song, next.id);
        if (guided && !ready && !S.roomUnlocked(this.song, next.id)) nav.appendChild(h('p', { class: 'nav-need' }, info.need));
        nav.appendChild(h('button', {
          type: 'button', class: 'btn btn-primary', disabled: !allowed, 'data-test': 'next-room',
          onclick: function () {
            if (roomId === 'structure') self.commit(function (s) { s.flags.structureOK = true; });
            self.go('room/' + next.id);
          }
        }, 'Next: ' + next.name + ' →'));
      } else if (S.roomReady(this.song, 'studio')) {
        nav.appendChild(h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { self.go('house'); } }, 'Back to the house'));
      } else if (this.song.mode === 'guided') {
        nav.appendChild(h('p', { class: 'nav-need' }, info.need));
      }
    },

    challengeList: function (roomId) {
      var self = this;
      var list = h('ul', { class: 'challenge-list' });
      SWH.Stamps.forRoom(roomId).forEach(function (st) {
        var got = !!self.profile.stamps[st.id];
        list.appendChild(h('li', { class: got ? 'got' : '' },
          h('span', { class: 'ch-mark', 'aria-hidden': 'true' }, got ? '★' : '☆'),
          h('span', null, h('strong', null, st.name), ' · ', st.hint, got ? h('span', { class: 'sr-only' }, ' (earned)') : null)));
      });
      return h('div', { class: 'panel challenges' }, h('h2', { class: 'panel-title' }, 'Creative challenges'),
        h('p', { class: 'muted small' }, 'Optional. Each one earns a stamp.'), list);
    },

    /* ---------------- Top bar ---------------- */
    buildTopbar: function () {
      var self = this;
      var bar = document.getElementById('topbar');
      UI.clear(bar);
      this.tb = {
        home: h('button', { type: 'button', class: 'tb-btn tb-home', onclick: function () { self.go('house'); }, 'aria-label': 'Go to the house map' }, UI.icon('home'), h('span', { class: 'tb-label' }, 'House')),
        title: h('button', { type: 'button', class: 'tb-title', 'data-test': 'tb-rename', title: 'Rename this song', onclick: function () { self.renameSong(); } }),
        dots: h('span', { class: 'tb-dots' }),
        // Not a live region: it changes on every keystroke. Save problems are announced by toasts instead.
        save: h('span', { class: 'tb-save' }),
        shelf: h('button', { type: 'button', class: 'tb-btn tb-shelf', onclick: function () { self.go('shelf'); }, 'data-test': 'tb-shelf' }, UI.icon('shelf'), h('span', { class: 'tb-label' }, 'My Songs')),
        opts: h('button', { type: 'button', class: 'tb-btn tb-opts', onclick: function () { self.showOptions(); }, 'aria-label': 'Options and help', 'data-test': 'tb-options' }, UI.icon('gear'), h('span', { class: 'tb-label' }, 'Options'))
      };
      bar.appendChild(this.tb.home);
      bar.appendChild(h('div', { class: 'tb-song' }, h('span', { class: 'tb-brand' }, 'Songwriting House'), this.tb.title, this.tb.dots));
      bar.appendChild(this.tb.save);
      bar.appendChild(this.tb.shelf);
      bar.appendChild(this.tb.opts);
      // Stays in view while saving fails, until a save works again or a backup is downloaded.
      // Not a live region: the warning toast already announces the problem once.
      this.tb.banner = h('div', { class: 'save-banner', 'data-test': 'save-banner', hidden: true });
      bar.appendChild(this.tb.banner);
    },
    updateSaveBanner: function (state) {
      var el = this.tb && this.tb.banner, self = this;
      if (!el || state === 'saving') return; // keep it steady while typing; the next result decides
      // The reminder stays until the save actually goes through (state saved) or the player says
      // they have the backup (Got it). Requesting a download alone never hides it.
      var dismissed = !!this.song && !!this.bannerDismissedAt && this.song.updatedAt <= this.bannerDismissedAt;
      var show = !!this.song && (state === 'temporary' || ((state === 'error' || state === 'deleted') && !dismissed));
      if (state !== 'error' && state !== 'deleted') this.bannerDismissedAt = 0;
      if (!show) { el.hidden = true; UI.clear(el); el.removeAttribute('data-state'); return; }
      if (!el.hidden && el.getAttribute('data-state') === state) return;
      UI.clear(el);
      el.setAttribute('data-state', state);
      el.appendChild(h('p', null, h('strong', null, state === 'deleted' ? 'This song was deleted in another tab. ' : 'Your latest changes could not be saved on this device. '),
        'Download a backup to keep them.'));
      el.appendChild(h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'banner-backup', onclick: function () {
        if (!self.song) return;
        UI.downloadText(S.safeFileStem(self.song.title) + ' backup.json', S.exportSongs([self.song]));
        UI.toast(SWH.NO_DOWNLOADS ? 'Backup text is shown — copy it into a file to keep it.' : 'Backup download requested. Once your browser has saved the file, you can import it from the Song Shelf.');
      } }, SWH.NO_DOWNLOADS ? 'Copy backup' : 'Download backup'));
      if (state !== 'temporary') el.appendChild(h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'data-test': 'banner-dismiss', onclick: function () {
        if (self.song) self.bannerDismissedAt = self.song.updatedAt;
        self.updateSaveBanner(state);
      } }, 'Got it'));
      el.hidden = false;
    },
    updateTopbar: function () {
      var bar = document.getElementById('topbar');
      if (!this.tb) return;
      bar.hidden = this.view === 'title' || !this.song;
      if (!this.song) return;
      this.tb.title.textContent = this.song.title;
      this.tb.title.setAttribute('aria-label', this.song.title + ', rename this song');
      UI.clear(this.tb.dots);
      var self = this, n = 0;
      ROOMS.forEach(function (r) {
        var d = S.roomReady(self.song, r.id), here = self.room === r.id, open = S.roomUnlocked(self.song, r.id);
        if (d) n++;
        self.tb.dots.appendChild(h('button', {
          type: 'button', class: 'dot-btn', disabled: !open, 'data-test': 'tb-dot-' + r.id, 'aria-current': here ? 'page' : null,
          'aria-label': r.name + (d ? ', done' : '') + (here ? ', you are here' : '') + (open ? '' : ', opens later'), title: r.name,
          onclick: function () { if (!here) self.go('room/' + r.id); }
        }, h('span', { class: 'dot' + (d ? ' on' : '') + (here ? ' here' : '') })));
      });
      this.tb.dots.setAttribute('role', 'group');
      this.tb.dots.setAttribute('aria-label', 'Rooms: ' + n + ' of 5 complete');
    },
    setSaveStatus: function (state) {
      this.saveState = state;
      if (!this.tb) return;
      this.tb.save.className = 'tb-save tb-save--' + state;
      this.tb.save.textContent = state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' :
        state === 'empty' ? 'New song' : state === 'temporary' ? 'In this tab only' : state === 'deleted' ? 'Deleted in another tab' : 'Not saved';
      this.updateSaveBanner(state);
      // the shelf on the house map counts a song as soon as its first save has worked, not after the next visit
      var shelf = document.querySelector('.room-door--hall'), songs = SWH.House.shelfStatus(this);
      if (shelf && state === 'saved') { shelf.querySelector('.door-status').textContent = songs; shelf.setAttribute('aria-label', 'Song Shelf: ' + songs); }
    },

    /* ---------------- Title screen & welcome ---------------- */
    renderTitle: function (main) {
      var self = this;
      var hasSong = !!this.song;
      var card = h('div', { class: 'title-card' },
        h('p', { class: 'eyebrow' }, 'An interactive songwriting adventure'),
        h('h1', { class: 'logo' }, 'Songwriting', h('br'), 'House'),
        h('p', { class: 'title-lede' }, 'Write, play and save a song of your own, one room at a time. No experience needed, and no wrong answers.'),
        h('div', { class: 'title-actions' },
          hasSong ? h('button', { type: 'button', class: 'btn btn-primary btn-big', 'data-test': 'continue', onclick: function () { self.enter(); } }, 'Continue "' + this.song.title + '"') :
            h('button', { type: 'button', class: 'btn btn-primary btn-big', 'data-test': 'step-inside', onclick: function () { self.enter(); } }, 'Step inside'),
          (hasSong || this.lib.futureList().length) ? h('button', { type: 'button', class: 'btn', onclick: function () { self.go('shelf'); } }, 'My Songs (' + (this.lib.count() + this.lib.futureList().length) + ')') : null,
          hasSong ? h('button', { type: 'button', class: 'btn', 'data-test': 'title-new-song', onclick: function () { self.enter(); if (self.profile.welcomed) self.promptNewSong(); } }, 'New song') : null),
        h('p', { class: 'title-hint' }, 'Turn your sound on. On iPhone, also check the silent switch and volume. ',
          h('button', { type: 'button', class: 'btn btn-small btn-play', 'data-test': 'test-sound', onclick: function () { A.previewChord('C', 'piano', 'C'); } }, UI.icon('play'), ' Test sound')),
        h('p', { class: 'title-version' }, 'Version ' + VERSION + (this.lib.temporary() ? ' · Songs stay only in this tab. Download a backup before leaving.' : ' · Songs are saved in this browser, on this device.')));
      var art = h('div', { class: 'title-art' });
      art.innerHTML = SWH.House.svg(this.song, this.profile, this.lib.count());
      main.appendChild(h('section', { class: 'title-screen' }, art, card));
    },
    enter: function () {
      if (!this.song) this.newSong('guided');
      this.go('house');
      var self = this;
      if (!this.profile.welcomed) setTimeout(function () { self.welcome(); }, 80);
    },
    welcome: function () {
      var self = this;
      var steps = [
        'Hi, I’m Maple, and this is Songwriting House.',
        'Each room holds one part of a song: words upstairs in the library, melody in the music room, chords in the kitchen, structure in the workshop, and the studio up in the attic.',
        'Visit them in order and you’ll walk out with a short song that is completely yours. Every room has a friend to help, and you can hear every choice you make.'
      ];
      var i = 0;
      var text = h('p', { class: 'welcome-text' }, steps[0]);
      var input = h('input', { type: 'text', class: 'text-input', maxlength: '80', placeholder: 'Untitled Song', 'aria-label': 'Working title', 'data-test': 'welcome-title' });
      var titleField = h('div', { class: 'welcome-title', hidden: true }, h('label', { class: 'field-label' }, 'Give your song a working title (you can change it anytime):'), input);
      var m = UI.modal({
        title: 'Welcome to Songwriting House', character: 'maple', className: 'modal--welcome', dismissible: false,
        body: [text, titleField],
        actions: [{ label: 'Next', primary: true, test: 'welcome-next', onClick: function (api) {
          i++;
          if (i < steps.length) { text.textContent = steps[i]; return true; }
          if (i === steps.length) {
            text.textContent = 'One last thing before you head upstairs.';
            titleField.hidden = false;
            api.box.querySelector('[data-test="welcome-next"]').textContent = 'Let’s go';
            setTimeout(function () { input.focus(); }, 20);
            return true;
          }
          var t = input.value.trim();
          self.profile.welcomed = true;
          self.saveProfile();
          self.commit(function (s) { if (t) s.title = t.slice(0, 80); });
          self.refreshView();
          return false;
        } }]
      });
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') m.box.querySelector('[data-test="welcome-next"]').click(); });
    },

    showOptions: function () {
      var self = this, st = this.profile.settings;
      var set = function (k, v) {
        self.profile.settings[k] = v;
        self.saveProfile();
        self.applySettings();
        m.close();
        self.refreshView();
        self.showOptions();
      };
      var vol = h('input', { type: 'range', id: 'opt-volume', min: '0', max: '1', step: '0.05', value: String(st.volume), 'aria-label': 'Sound volume' });
      vol.addEventListener('change', function () { self.profile.settings.volume = Number(vol.value); self.saveProfile(); A.setVolume(Number(vol.value)); A.previewNote(67, self.song ? self.song.sound.lead : 'flute'); });
      var m = UI.modal({
        title: 'Options', className: 'modal--wide',
        body: [
          h('h3', { class: 'sub-title' }, 'Text size'),
          UI.choiceGroup('Text size', [{ value: 'standard', label: 'Standard' }, { value: 'large', label: 'Large', test: 'opt-large' }], st.textSize, function (v) { set('textSize', v); }, 'choices-2'),
          h('h3', { class: 'sub-title' }, 'Note names on the melody grid'),
          UI.choiceGroup('Note names', [
            { value: 'letters', label: 'Letters', sub: 'C D E (follows the key)' },
            { value: 'solfege', label: 'Do re mi', sub: 'do re mi fa sol', test: 'opt-solfege' },
            { value: 'numbers', label: 'Numbers', sub: '1 2 3 4 5' }], st.names, function (v) { set('names', v); }, 'choices-3'),
          h('h3', { class: 'sub-title' }, 'Animation'),
          UI.choiceGroup('Animation', [{ value: 'full', label: 'Full' }, { value: 'reduced', label: 'Reduced', sub: 'calmer screen' }], st.motion, function (v) { set('motion', v); }, 'choices-2'),
          h('h3', { class: 'sub-title' }, 'Sound volume'),
          h('div', { class: 'tempo' }, vol),
          h('div', { class: 'row' },
            h('button', { type: 'button', class: 'btn', 'data-test': 'open-glossary', onclick: function () { m.close(); self.showGlossary(); } }, 'Songwriting words'),
            h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); self.showAbout(); } }, 'About & help'))
        ]
      });
    },
    showGlossary: function () {
      var dl = h('dl', { class: 'glossary' });
      SWH.Lyrics.GLOSSARY.forEach(function (g) { dl.appendChild(h('dt', null, g[0])); dl.appendChild(h('dd', null, g[1])); });
      UI.modal({ title: 'Songwriting words', character: 'quill', className: 'modal--wide', body: dl });
    },
    showAbout: function () {
      UI.modal({
        title: 'About Songwriting House', character: 'maple', className: 'modal--wide',
        body: [
          h('p', null, 'Version ' + VERSION + '. Write lyrics, build a melody, choose chords, arrange the sections and play your song back. Everything runs in this browser.'),
          h('ul', { class: 'help-list' },
            h('li', null, (this.lib.temporary() ? 'Songs stay only in this tab.' : 'Songs save automatically on this device.') + ' Use Download backup in the Studio to keep a copy somewhere else.'),
            h('li', null, 'No sound? Turn the volume up, check the silent switch on iPhone, and tap a play button once.'),
            h('li', null, 'Talk to any character (tap their picture) for tips.'),
            h('li', null, 'Keyboard: in a room, Space plays or stops the song when you are not typing or on a button.'),
            h('li', null, 'Keyboard: the melody grid is one stop. Arrow keys move around it and Enter adds a note. On a selected note, arrows move it, plus and minus change its length, Delete removes it and Escape goes back to the grid.'))
        ]
      });
    },
    makeSpark: function () {
      var L = SWH.Lyrics;
      var pick = function (list) { return list[Math.floor(Math.random() * list.length)]; };
      var topics = L.TOPICS.filter(function (t) { return t.id !== 'own'; });
      var grooves = ['heartbeat', 'backbeat', 'halftime', 'shuffle', 'fourfloor', 'none'];
      var verse = pick(M.RECIPES);
      return {
        topic: pick(topics), key: pick(M.KEYS).id, tempo: 70 + 2 * Math.floor(Math.random() * 30),
        groove: pick(grooves), rule: pick(L.SPARK_RULES),
        // a head start: nothing, chords for verse and chorus (two different recipes), or a one-bar verse hook
        seed: pick(['none', 'chords', 'hook']), verse: verse, chorus: pick(M.RECIPES.filter(function (r) { return r !== verse; })), hook: pick(M.STARTER_HOOKS)
      };
    },
    /* Play a spark's head start in its key, tempo and beat: the two chord recipes, the hook twice over
       the home chord, or two bars of the beat alone. */
    hearSpark: function (sp) {
      var tmp = S.createSong({ key: sp.key, tempo: sp.tempo, sound: { groove: sp.groove } });
      var hook = { type: 'verse1', bars: [0, 1], melody: [sp.hook.bar], chords: ['C'] };
      var plan = sp.seed === 'chords' ? [{ type: 'verse1', chords: sp.verse.chords }, { type: 'chorus', chords: sp.chorus.chords }] :
        sp.seed === 'hook' ? [hook, hook] : [{ type: 'verse1', bars: [0, 2], melody: [[], []] }];
      A.play(M.render(tmp, plan), { tempo: sp.tempo });
    },
    showSpark: function () {
      var self = this;
      var sp = this.makeSpark();
      var seedBox = UI.choiceGroup('Head start', [
          { value: 'none', label: 'Blank page', sub: 'Write everything yourself', test: 'seed-none' },
          { value: 'chords', label: 'Chords', sub: 'Verse: ' + sp.verse.name + ' · Chorus: ' + sp.chorus.name, test: 'seed-chords' },
          { value: 'hook', label: 'Melody hook', sub: 'Pip’s “' + sp.hook.name + '” opens the verse', test: 'seed-hook' }
        ], sp.seed, function (v) {
          sp.seed = v;
          seedBox.querySelectorAll('.choice').forEach(function (b) {
            var on = b.getAttribute('data-value') === v;
            b.classList.toggle('on', on);
            b.setAttribute('aria-checked', on ? 'true' : 'false');
          });
        }, 'choices-3');
      var GROOVE_NAMES = { none: 'no beat', heartbeat: 'a heartbeat beat', backbeat: 'a backbeat', halftime: 'a half-time beat', shuffle: 'a shuffle', fourfloor: 'a four-on-the-floor beat' };
      var body = h('div', { class: 'spark-card' },
        h('p', { class: 'spark-big' }, sp.topic.icon + ' ' + sp.topic.name),
        h('p', null, 'Key of ' + M.keyLabel(sp.key) + ' · ' + sp.tempo + ' BPM · ' + GROOVE_NAMES[sp.groove]),
        h('p', { class: 'spark-rule' }, h('strong', null, 'Challenge: '), sp.rule),
        h('p', { class: 'spark-seed-label' }, 'Head start'), seedBox,
        h('button', { type: 'button', class: 'btn btn-small btn-play spark-hear', 'data-test': 'spark-hear', onclick: function () { self.hearSpark(sp); } }, UI.icon('play'), ' Hear it'),
        h('p', { class: 'small muted' }, 'A spark is just a nudge. Change anything once you start.'));
      UI.modal({
        title: 'Song Spark', character: 'maple', body: body, onClose: function () { A.stop(); },
        actions: [
          { label: 'Close' },
          { label: 'Spin again', test: 'spark-again', onClick: function (api) { api.close(); self.showSpark(); return true; } },
          { label: 'Start a song with this spark', primary: true, test: 'spark-start', onClick: function () { self.leaveSong(function () {
            if (!self.newSong('free', { topic: sp.topic.id, key: sp.key, tempo: sp.tempo, sound: { groove: sp.groove }, spark: sp.rule, title: sp.topic.name + ' Song' })) return;
            if (sp.seed !== 'none') self.commit(function (s) {
              if (sp.seed === 'chords') { s.chords.verse = sp.verse.chords.slice(); s.chords.chorus = sp.chorus.chords.slice(); s.stats.sparkChords = SWH.Stamps.sparkKey(s); }
              else s.melody.verse[0] = M.cloneBar(sp.hook.bar);
            });
            self.go('house');
          }); } }
        ]
      });
    },

    /* A blank song: no words, notes or chords yet (the quick start only ever fills one of these). */
    songIsBlank: function (s) {
      s = s || this.song;
      return !!s && !['verse1', 'chorus', 'verse2', 'verse3', 'bridge'].some(function (k) { return S.hasText(s.lyrics[k]); }) &&
        !['verse', 'chorus', 'bridge'].some(function (k) { return M.countNotes(s.melody[k]) > 0 || s.chords[k].some(Boolean); });
    },
    /* Quick first song (SWH PLANv2 #2): six short choices, each guide pre-filling one part. Nothing is
       written until the last step, so leaving early changes nothing; every part stays editable later. */
    showQuickStart: function (resume) {
      var self = this, L = SWH.Lyrics, base = this.song;
      if (!this.songIsBlank(base)) return;
      var rand = function (n) { return Math.floor(Math.random() * n); };
      var mine = L.TOPICS.filter(function (t) { return t.id === base.topic && t.id !== 'own'; })[0];
      var topics = (mine ? [mine] : []).concat(L.TOPICS.filter(function (t) { return t.id !== 'own' && t !== mine; }).sort(function () { return Math.random() - 0.5; })).slice(0, 3);
      var r1 = M.RECIPES[rand(M.RECIPES.length)], rest = M.RECIPES.filter(function (r) { return r !== r1; });
      var d = { step: 0, topic: mine || null, verse: '', chorus: '', recipes: [r1, rest[rand(rest.length)]], chorusRecipe: null, seed: 1 + rand(9000), shape: 'vcvc', title: '' };
      var slot = 'quick:' + S.uid();
      if (resume) {
        var q = resume.quick;
        d.topic = L.TOPICS.find(function (t) { return t.id === q.topic; }) || null;
        if (d.topic) topics = [d.topic].concat(topics.filter(function (t) { return t !== d.topic; })).slice(0, 3);
        var recipes = M.RECIPES.filter(function (r) { return q.recipes.indexOf(r.id) >= 0; });
        if (recipes.length === 2) d.recipes = recipes.sort(function (a,b) { return q.recipes.indexOf(a.id) - q.recipes.indexOf(b.id); });
        d.chorusRecipe = d.recipes.find(function (r) { return r.id === q.recipe; }) || null;
        d.verse = q.verse; d.chorus = q.chorus; d.title = q.title; d.autoTitle = q.autoTitle;
        d.seed = q.seed; d.shape = q.shape;
        d.step = !d.topic ? 0 : !d.chorusRecipe ? Math.min(2, q.step) : q.step;
      }
      function remember() {
        var ok = self.journal.save(slot, base, {
          step: d.step, topic: d.topic && d.topic.id, recipes: d.recipes.map(function (r) { return r.id; }),
          recipe: d.chorusRecipe && d.chorusRecipe.id, seed: d.seed, shape: d.shape,
          verse: d.verse, chorus: d.chorus, title: d.title, autoTitle: d.autoTitle
        });
        if (ok && resume) { self.journal.drop(resume.key); resume = null; }
        if (!ok && !self.quickUnsafe) UI.toast('Quick Start is only in this tab. Finish or copy your words before leaving.', 'warn');
        self.quickUnsafe = !ok;
      }
      var SHAPES = { vcvc: ['verse1', 'chorus', 'verse2', 'chorus'], cvc: ['chorus', 'verse1', 'chorus'] };
      // an arrangement other than the new-song one was built in the Structure room: keep it
      var builtShape = function (x) { return x.arrangement.join() !== SHAPES.vcvc.join(); };
      var other = function () { return d.recipes[0] === d.chorusRecipe ? d.recipes[1] : d.recipes[0]; };
      var tune = function (sec, line, chords) {
        return M.sketchMelody([Math.min(8, L.countLineSyllables(line)), 0, 0, 0], chords, { seed: d.seed + (sec === 'chorus' ? 7 : 0), center: sec === 'chorus' ? 6 : 3, defaultNotes: 4 });
      };
      var apply = function (x) {
        x.topic = d.topic.id;
        x.lyrics.verse1[0] = d.verse.trim(); x.lyrics.chorus[0] = d.chorus.trim();
        x.chords.chorus = d.chorusRecipe.chords.slice(); x.chords.verse = other().chords.slice();
        x.melody.verse = tune('verse', d.verse, x.chords.verse); x.melody.chorus = tune('chorus', d.chorus, x.chords.chorus);
        if (!builtShape(x)) x.arrangement = SHAPES[d.shape].slice();
        x.flags.structureOK = x.flags.structureOK || (x.arrangement.indexOf('chorus') !== -1 && x.arrangement.some(function (t) { return /^verse/.test(t); }));
        if (d.title.trim()) x.title = d.title.trim().slice(0, 80);
      };
      var draft = function () { var x = S.cloneSong(base); apply(x); return x; };
      var hear = function (plan, song) { return function () { var x = song || draft(); A.play(M.render(x, plan), { tempo: x.tempo }); }; };
      var body = h('div', { class: 'quick' }), api;
      var field = function (label, key, test) {
        var input = h('input', { type: 'text', class: 'text-input', maxlength: '80', value: d[key], 'data-test': test });
        input.addEventListener('input', function () { d[key] = input.value; remember(); });
        return h('label', { class: 'quick-field' }, h('span', { class: 'field-label' }, label), input);
      };
      var STEPS = [
        { who: 'maple', title: 'Pick an idea', ready: function () { return !!d.topic; }, render: function (el) {
          el.appendChild(h('p', null, 'Every song starts somewhere. Which of these pulls at you?'));
          el.appendChild(UI.choiceGroup('Song idea', topics.map(function (t) { return { value: t.id, label: t.icon + ' ' + t.name, sub: t.sparks[0], test: 'quick-topic-' + t.id }; }),
            d.topic && d.topic.id, function (v) { d.topic = topics.filter(function (t) { return t.id === v; })[0]; draw(); }, 'choices-3'));
        } },
        { who: 'quill', title: 'Give it words', ready: function () { return d.verse.trim() && d.chorus.trim(); }, need: 'Write one line for the verse and one for the chorus. Any words are fine.', render: function (el) {
          el.appendChild(h('p', null, d.topic.sparks[1] + ' One line each is plenty. Rhyme if you like, or don\u2019t.'));
          el.appendChild(h('p', { class: 'small muted' }, 'Words to borrow: ' + d.topic.words.slice(0, 6).join(', ')));
          el.appendChild(field('A line for your verse', 'verse', 'quick-verse'));
          el.appendChild(field('A line for your chorus', 'chorus', 'quick-chorus'));
        } },
        { who: 'bramble', title: 'Choose your colors', ready: function () { return !!d.chorusRecipe; }, render: function (el) {
          el.appendChild(h('p', null, 'Two chord recipes. Hear them, then pick one for your chorus. The other one flavors your verse.'));
          el.appendChild(h('div', { class: 'transport' }, d.recipes.map(function (r, i) {
            return h('button', { type: 'button', class: 'btn btn-small btn-play', 'data-test': 'quick-hear-recipe-' + i, onclick: hear([{ type: 'chorus', chords: r.chords, melody: [[], [], [], []] }], base) }, UI.icon('play'), ' Hear ' + r.name);
          })));
          el.appendChild(UI.choiceGroup('Chorus chords', d.recipes.map(function (r, i) { return { value: r.id, label: r.name, sub: r.note, test: 'quick-recipe-' + i }; }),
            d.chorusRecipe && d.chorusRecipe.id, function (v) { d.chorusRecipe = d.recipes.filter(function (r) { return r.id === v; })[0]; draw(); }, 'choices-3'));
        } },
        { who: 'pip', title: 'Find your tune', ready: function () { return true; }, render: function (el) {
          el.appendChild(h('p', null, 'I gave each syllable of your lines a note and leaned on Bramble\u2019s chords. Listen, or ask me for another tune.'));
          el.appendChild(h('div', { class: 'transport' },
            h('button', { type: 'button', class: 'btn btn-small btn-play', 'data-test': 'quick-hear-tune', onclick: hear([{ type: 'verse1' }, { type: 'chorus' }]) }, UI.icon('play'), ' Hear verse and chorus'),
            h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'quick-new-tune', onclick: function () { d.seed += 101; hear([{ type: 'verse1' }, { type: 'chorus' }])(); } }, 'Another tune')));
        } },
        { who: 'timber', title: 'Build the song', ready: function () { return true; }, render: function (el) {
          if (builtShape(base)) {
            el.appendChild(h('p', { 'data-test': 'quick-shape-kept' }, 'You already built a shape in my room: ' +
              base.arrangement.map(function (t) { return M.SECTION_TYPES[t].label; }).join(', ') + '. I’ll keep it just as it is.'));
            return;
          }
          el.appendChild(h('p', null, 'Which shape should it take? Both are real song shapes, and you can move blocks later.'));
          el.appendChild(UI.choiceGroup('Song shape', [
            { value: 'vcvc', label: 'Verse, Chorus, Verse, Chorus', sub: 'The story unfolds, the chorus answers', test: 'quick-shape-vcvc' },
            { value: 'cvc', label: 'Chorus, Verse, Chorus', sub: 'Lead with your big line', test: 'quick-shape-cvc' }
          ], d.shape, function (v) { d.shape = v; draw(); }, 'choices-3'));
        } },
        { who: 'echo', title: 'Your first concert', ready: function () { return true; }, render: function (el) {
          // a suggested title follows the topic until the player types their own
          if (!d.title || d.title === d.autoTitle) d.title = d.autoTitle = self.song.title !== 'Untitled Song' ? self.song.title : d.topic.name + ' Song';
          el.appendChild(h('p', null, 'Name it (or keep this one), then step onto the stage. Every part can still change in its room.'));
          el.appendChild(field('Song title', 'title', 'quick-title'));
        } }
      ];
      var draw = function () {
        var st = STEPS[d.step], info = SWH.Characters.list[st.who];
        UI.clear(body);
        body.appendChild(h('p', { class: 'eyebrow' }, 'Step ' + (d.step + 1) + ' of ' + STEPS.length + ' \u00b7 ' + info.name));
        body.appendChild(h('h3', { class: 'quick-title', tabindex: '-1' }, st.title));
        var el = h('div', { class: 'quick-step' });
        st.render(el);
        if (d.verse || d.chorus || d.title || resume) remember();
        body.appendChild(el);
        var msg = h('p', { class: 'small quick-need', role: 'status' });
        var last = d.step === STEPS.length - 1;
        body.appendChild(msg);
        body.appendChild(h('div', { class: 'quick-nav' },
          d.step ? h('button', { type: 'button', class: 'btn', 'data-test': 'quick-back', onclick: function () { A.stop(); d.step--; draw(); } }, 'Back') : null,
          h('button', { type: 'button', class: 'btn btn-primary', 'data-test': last ? 'quick-finish' : 'quick-next', onclick: function (e) {
            if (e && e.detail > 1) return; // the second click of a double-click lands on the next step's button
            if (!st.ready()) { msg.textContent = st.need || 'Pick one to go on.'; return; }
            A.stop();
            if (!last) { d.step++; draw(); return; }
            if (!self.songIsBlank(self.song) || self.song.id !== base.id) { api.close(); UI.toast('This song already has words or notes, so the quick start left it as it was.', 'warn'); return; }
            self.commit(apply);
            if (self.flushSave() && !self.lib.temporary()) self.journal.clear(slot);
            self.quickUnsafe = false;
            self.pendingStage = true;
            api.close();
            UI.toast('"' + self.song.title + '" is ready. Press Play, then change anything in its room.', 'good');
            self.go('room/studio');
          } }, last ? 'Play my song' : 'Next')));
        // move focus only when the step changes; a choice within a step keeps the player's place
        if (d.shown !== d.step) { d.shown = d.step; body.querySelector('.quick-title').focus(); }
        else { var on = body.querySelector('.choice.on'); if (on) on.focus(); }
      };
      api = UI.modal({ title: 'A quick first song', character: 'maple', className: 'modal--wide', body: body,
        beforeClose: function () {
          if (!self.quickUnsafe) return true;
          UI.toast('These words could not be kept on this device. Go on to the end, or press "Discard draft" to leave without them.', 'warn');
          return false;
        },
        actions: [{ label: 'Not now', test: 'quick-close' }, { label: 'Discard draft', onClick: function () {
          self.journal.clear(slot); self.quickUnsafe = false;
        } }], onClose: function () { A.stop(); } });
      draw();
    },
    /* The Adventure Board: playful constraints recognised from the current song, never graded. */
    showAdventures: function () {
      var self = this, done = SWH.Adventures.explored(this.song), api;
      var list = h('ul', { class: 'adventure-list' });
      SWH.Adventures.LIST.forEach(function (a) {
        var got = done.indexOf(a.id) !== -1, room = self.roomInfo(a.room);
        list.appendChild(h('li', { class: 'adventure' + (got ? ' got' : ''), 'data-adventure': a.id },
          h('span', { class: 'ch-mark', 'aria-hidden': 'true' }, got ? '★' : '☆'),
          h('div', { class: 'adventure-text' },
            h('strong', null, SWH.Characters.list[a.guide].name + ' · ' + a.title),
            h('p', null, a.prompt),
            got ? h('p', { class: 'small adventure-done' }, 'Explored in this song. Keep playing with it if you like.') : null),
          S.roomUnlocked(self.song, a.room) ?
            h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'adv-go-' + a.id, 'aria-label': 'Go to the ' + room.name + ' for ' + a.title, onclick: function () { api.close(); self.go('room/' + a.room); } }, 'Go') :
            h('span', { class: 'small muted', 'data-test': 'adv-later-' + a.id }, room.name + ' opens later on the tour')));
      });
      api = UI.modal({ title: 'Adventure Board', character: 'maple', className: 'modal--wide',
        body: [h('p', { class: 'muted' }, done.length + ' of ' + SWH.Adventures.LIST.length + ' explored in "' + this.song.title + '". Adventures are small creative dares. There is no right answer, and they are checked from the song as it is now.'), list] });
    },
    showStampBook: function () {
      var self = this;
      var grid = h('ul', { class: 'stamp-grid' });
      SWH.Stamps.LIST.forEach(function (st) {
        var got = self.profile.stamps[st.id];
        grid.appendChild(h('li', { class: 'stamp' + (got ? ' got' : '') },
          h('span', { class: 'stamp-icon', 'aria-hidden': 'true' }, got ? '★' : '☆'),
          h('strong', null, st.name), h('span', null, st.hint), got ? h('span', { class: 'sr-only' }, 'Earned') : null));
      });
      UI.modal({ title: 'Stamp book', className: 'modal--wide', body: [h('p', { class: 'muted' }, 'Stamps celebrate trying things. They never grade your song.'), grid] });
    },

    /* ---------------- Song Shelf ---------------- */
    renderShelf: function (main) {
      var self = this;
      this.flushSave();
      var songs = this.lib.list(), futureSongs = this.lib.futureList(), damaged = this.lib.damaged(), damagedCount = Object.keys(damaged).length;
      var fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', id: 'import-file', 'data-test': 'import-file' });
      fileInput.addEventListener('change', function () {
        var f = fileInput.files && fileInput.files[0];
        if (!f) return;
        // A real backup is small; a big wrong file could freeze a phone tab while it is read.
        if (f.size > 2 * 1024 * 1024) { UI.toast('That file is too big to be a Songwriting House backup.', 'warn'); fileInput.value = ''; return; }
        var reader = new FileReader();
        reader.onload = function () { self.importBackup(String(reader.result)); fileInput.value = ''; };
        reader.onerror = function () { UI.toast('That file could not be read. Nothing was imported.', 'warn'); fileInput.value = ''; };
        reader.readAsText(f);
      });
      var list = h('ul', { class: 'shelf-list' });
      var search = songs.length + futureSongs.length >= 4 ? h('input', { type: 'search', id: 'shelf-search', class: 'text-input shelf-search', placeholder: 'Find a song by title', 'aria-label': 'Find a song by title', 'data-test': 'shelf-search' }) : null;
      if (search) search.addEventListener('input', function () {
        var q = search.value.trim().toLowerCase();
        list.querySelectorAll('.record').forEach(function (li) { li.hidden = q && li.getAttribute('data-title').indexOf(q) === -1; });
      });
      if (!songs.length && !futureSongs.length) list.appendChild(h('li', { class: 'muted' }, 'No songs yet.'));
      songs.forEach(function (s) {
        var isCurrent = self.song && s.id === self.song.id;
        var hue = 0;
        for (var i = 0; i < s.id.length; i++) hue = (hue * 31 + s.id.charCodeAt(i)) % 360;
        var problem = self.lib.problem(s.id), refused = problem === 'deleted' || problem === 'future';
        list.appendChild(h('li', { class: 'record' + (isCurrent ? ' current' : ''), 'data-song-id': s.id, 'data-title': s.title.toLowerCase() },
          h('span', { class: 'record-disc', style: { '--hue': hue }, 'aria-hidden': 'true' }),
          h('div', { class: 'record-info' },
            h('h2', { class: 'record-title' }, s.title),
            h('p', { class: 'record-meta' }, (s.mode === 'free' ? 'Free Write' : 'Guided tour') + ' · ' + S.progress(s) + ' of 5 rooms · edited ' + UI.formatDate(s.updatedAt)),
            isCurrent ? h('p', { class: 'record-now' }, 'Open now') : null,
            problem ? h('p', { class: 'record-meta', 'data-test': 'record-unsaved' }, h('strong', null, 'Not saved. '),
              (problem === 'deleted' ? 'This song was deleted in another tab. ' : problem === 'future' ? 'A newer version of Songwriting House saved this song. ' : 'This browser would not store the latest changes. ') +
              'Your changes are only in this tab.') : null),
          refused ? h('div', { class: 'record-actions' },
            h('button', { type: 'button', class: 'btn btn-primary btn-small', 'data-test': 'refused-copy', onclick: function () {
              var copy = self.lib.keepAsNew(s.id);
              if (!copy) { UI.toast('The new song could not be saved on this device. Download a backup instead.', 'warn'); return; }
              if (isCurrent) { self.dirty = false; self.openSong(copy.id); }
              UI.toast('Saved your changes as "' + copy.title + '".', 'good');
              self.mount('shelf');
            } }, 'Save as a new song'),
            h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'refused-backup', onclick: function () {
              UI.downloadText(S.safeFileStem(s.title) + ' backup.json', S.exportSongs([s]));
            } }, 'Download'),
            h('button', { type: 'button', class: 'btn btn-small btn-danger-ghost', 'data-test': 'refused-discard', onclick: function () {
              UI.confirmBox('Discard these changes?', 'The changes to "' + s.title + '" that are only in this tab will be lost. Download a backup first if you might want them later.', 'Discard', function () {
                self.lib.discardUnsaved(s.id);
                if (isCurrent) self.openAnother();
                if (self.song) self.mount('shelf'); else self.go('title');
              });
            } }, 'Discard')) :
          h('div', { class: 'record-actions' },
            h('button', { type: 'button', class: 'btn btn-primary btn-small', 'data-test': 'open-song', onclick: function () {
              self.leaveSong(function () { if (self.openSong(s.id)) { UI.toast('Opened "' + s.title + '".'); self.go(S.progress(s) === 5 ? 'room/studio' : 'house'); } });
            } }, isCurrent ? 'Continue' : 'Open'),
            S.roomUnlocked(s, 'studio') ? h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'concert-song', 'aria-label': 'Concert: open "' + s.title + '" on the sing-along stage', onclick: function () {
              self.leaveSong(function () { if (self.openSong(s.id)) { self.pendingStage = true; self.go('room/studio'); } });
            } }, 'Concert') : null,
            S.roomUnlocked(s, 'studio') ? h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'remix-song', 'aria-label': 'Remix: make a copy of "' + s.title + '" to change, and compare it with the original', onclick: function () { self.leaveSong(function () {
              var copy = S.duplicateSong(s);
              copy.title = (s.title + ' (remix)').slice(0, 80);
              if (!self.lib.save(copy)) UI.toast('The remix is not saved on this device yet. Download a backup to keep a copy.', 'warn');
              // shortcut: the remix-to-original link lives only for this visit, so the save format stays the same
              (self.remixOf = self.remixOf || {})[copy.id] = s.id;
              if (self.openSong(copy.id)) { UI.toast('Made "' + copy.title + '". The original stays exactly as it was.', 'good'); self.go('room/studio'); }
            }); } }, 'Remix') : null,
            h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'rename-song', onclick: function () {
              if (isCurrent) { self.renameSong(); return; }
              var input = h('input', { type: 'text', class: 'text-input', maxlength: '80', value: s.title, 'aria-label': 'Song title' });
              UI.modal({ title: 'Rename song', body: input, actions: [{ label: 'Cancel' }, { label: 'Save title', primary: true, onClick: function () {
                var copy = self.lib.get(s.id);
                if (!copy) { UI.toast('This song is no longer on the shelf.', 'warn'); return; }
                copy.title = input.value.trim().slice(0, 80) || 'Untitled Song';
                copy.updatedAt = Date.now();
                var waiting = self.lib.isUnsaved(s.id);
                if (!self.lib.save(copy, true)) {
                  if (self.lib.lastSaveError && !waiting) self.lib.discardUnsaved(s.id);
                  UI.toast(self.lib.lastSaveError === 'deleted' ? 'This song is no longer on the shelf.' : 'The title could not be saved.', 'warn');
                }
                self.mount('shelf');
              } }] });
            } }, 'Rename'),
            h('button', { type: 'button', class: 'btn btn-small', onclick: function () {
              var copy = S.duplicateSong(s);
              if (self.lib.save(copy)) UI.toast('Made a copy: "' + copy.title + '".');
              else UI.toast('"' + copy.title + '" is not saved on this device yet. Download a backup to keep a copy.', 'warn');
              self.mount('shelf');
            } }, 'Duplicate'),
            h('button', { type: 'button', class: 'btn btn-small', onclick: function () {
              UI.downloadText(S.safeFileStem(s.title) + ' backup.json', S.exportSongs([s]));
            } }, 'Download'),
            h('button', { type: 'button', class: 'btn btn-small btn-danger-ghost', onclick: function () {
              UI.confirmBox('Delete this song?', '"' + s.title + '" will be removed from this device. Download a backup first if you might want it later.', 'Delete', function () {
                if (!self.lib.remove(s.id, s)) {
                  if (self.lib.lastRemoveError !== 'changed') { UI.toast('The song could not be deleted.', 'warn'); return; }
                  UI.toast('"' + s.title + '" was changed in another tab, so it was not deleted. Look at the newer version first, then delete it if you still want to.', 'warn');
                  self.onOtherTab();
                  self.mount('shelf');
                  return;
                }
                self.retryUnsaved(); // deleting may have made room
                if (self.song && self.song.id === s.id) self.openAnother();
                UI.toast('Deleted "' + s.title + '".');
                if (self.song) self.mount('shelf'); else self.go('title');
              });
            } }, 'Delete'))));
      });
      futureSongs.forEach(function (entry) {
        list.appendChild(h('li', { class: 'record', 'data-future-song': entry.id, 'data-title': entry.title.toLowerCase() },
          h('div', { class: 'record-info' }, h('h2', { class: 'record-title' }, entry.title),
            h('p', { class: 'record-meta' }, 'Saved by a newer version. Update Songwriting House to edit it.')),
          h('div', { class: 'record-actions' },
            h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'future-download', onclick: function () {
              UI.downloadText(S.safeFileStem(entry.title) + ' backup.json', S.exportSongs([entry.raw]));
            } }, 'Download backup'))));
      });
      if (damagedCount) list.appendChild(h('li', { class: 'record', 'data-test': 'damaged-note', 'data-title': '' },
        h('div', { class: 'record-info' }, h('h2', { class: 'record-title' }, damagedCount === 1 ? 'One damaged record' : damagedCount + ' damaged records'),
          h('p', { class: 'record-meta' }, 'This could not be read as a song. It is kept exactly as it was, and "Download all songs" includes it.'))));
      main.appendChild(h('section', { class: 'shelf-view' },
        h('div', { class: 'shelf-head' },
          h('div', { class: 'shelf-char', html: SWH.Characters.svg('maple') }),
          h('div', null, h('p', { class: 'eyebrow' }, "Maple's Hall"), h('h1', { class: 'room-title' }, 'Song Shelf'),
            h('p', { class: 'muted' }, 'Download backups to keep copies of your songs somewhere else.'))),
        h('div', { class: 'shelf-tools' },
          h('button', { type: 'button', class: 'btn btn-primary', 'data-test': 'shelf-new', onclick: function () { self.promptNewSong(); } }, 'New song'),
          h('label', { class: 'btn', for: 'import-file', tabindex: '0', role: 'button', onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } } }, 'Import backup'),
          fileInput,
          h('button', { type: 'button', class: 'btn', disabled: !songs.length && !futureSongs.length && !damagedCount, onclick: function () {
            SWH.downloadCollection(self.lib.allForExport(), self.lib.damaged());
            var ex = self.lib.exportExcluded || 0;
            if (ex) UI.toast(ex + ' saved version(s) still on this device could not be read and are NOT in this backup file.', 'warn');
            // Nothing more is said when all is in the file: a message here would hold back the answer to the next press (1.0.9).
          } }, 'Download all songs'),
          h('button', { type: 'button', class: 'btn btn-ghost', onclick: function () { self.go('house'); } }, 'Back to the house')),
        search, list));
    },
    importBackup: function (text) {
      var res = S.importText(text);
      if (!res.songs.length) { UI.toast(res.errors[0] || 'Nothing to import.', 'warn'); return 0; }
      var self = this;
      var written = 0, same = 0;
      res.songs.forEach(function (s) {
        var r = self.lib.importSong(s);
        if (r === 'same') same++; else if (r) written++;
      });
      var failed = res.songs.length - written - same;
      UI.toast((written || !same ? 'Imported ' + written + (written === 1 ? ' song' : ' songs') +
        (this.lib.temporary() ? ' into this tab only.' : '.') : '') +
        (same ? (written ? ' ' : '') + (same === 1 ? '1 song was' : same + ' songs were') + ' already on your shelf, so ' + (same === 1 ? 'it was' : 'they were') + ' skipped.' : '') +
        (failed ? ' ' + failed + ' could not be saved.' : '') +
        (res.errors.length ? ' ' + res.errors.length + ' could not be read.' : '') +
        (res.shortened.length ? ' Some words in "' + res.shortened[0] + '"' + (res.shortened.length > 1 ? ' and ' + (res.shortened.length - 1) + ' more' : '') + ' did not fit and were left out. Keep the backup file.' : ''),
        failed || res.shortened.length || this.lib.temporary() ? 'warn' : 'good');
      if (this.song) this.checkStamps();
      if (this.view === 'shelf') this.mount('shelf');
      return written;
    }
  };

  SWH.Rooms = SWH.Rooms || {};
  document.addEventListener('DOMContentLoaded', function () { App.init(); });

  /* The top bar stays on screen, so whatever the keyboard reaches must stop below it, not under it (1.0.4). Its height changes with
     the window, the text size and the page, so it is measured. */
  document.addEventListener('DOMContentLoaded', function () {
    var bar = document.getElementById('topbar'), set = function () { document.documentElement.style.scrollPaddingTop = (bar.offsetHeight ? bar.offsetHeight + 10 : 0) + 'px'; };
    if (!bar) return;
    if (window.ResizeObserver) new ResizeObserver(set).observe(bar);
    window.addEventListener('resize', set);
    set();
  });

  /* Offline play: after one visit the game opens without a connection (sw.js; songs are not touched). Only on a website; on this
     computer's own address only when a test asks, so files being worked on are never answered from a kept copy. */
  try {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' ||
      (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]offline-test/.test(location.search)))) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  } catch (e) { /* offline play is an extra */ }
})();
