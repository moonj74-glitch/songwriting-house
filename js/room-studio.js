/* Songwriting House — Song Studio (Echo's Attic Studio). */
(function () {
  'use strict';
  var SWH = window.SWH, M = SWH.Music, L = SWH.Lyrics, S = SWH.Store, A = SWH.Audio, UI = SWH.UI, h = UI.h;
  SWH.Rooms = SWH.Rooms || {};

  var LEADS = [
    { value: 'flute', label: 'Flute', sub: 'soft and airy' },
    { value: 'voice', label: 'Ooh voice', sub: 'a sung "ooh"' },
    { value: 'piano', label: 'Piano', sub: 'clear and bright' },
    { value: 'guitar', label: 'Guitar', sub: 'plucked electric' },
    { value: 'musicbox', label: 'Music box', sub: 'twinkly bells' },
    { value: 'reed', label: 'Reed', sub: 'buzzy and woody' },
    { value: 'synth', label: 'Synth', sub: 'bright and electric' }
  ];
  var CHORD_SOUNDS = [
    { value: 'piano', label: 'Soft keys', sub: 'two hits per bar' },
    { value: 'strum', label: 'Strummed', sub: 'guitar-style rhythm' },
    { value: 'pad', label: 'Warm pad', sub: 'long and smooth' },
    { value: 'organ', label: 'Organ', sub: 'full and churchy' },
    { value: 'arp', label: 'Sparkle', sub: 'one note at a time' }
  ];
  var GROOVE_OPTS = [
    { value: 'none', label: 'No beat', sub: 'just instruments' },
    { value: 'heartbeat', label: 'Heartbeat', sub: 'gentle kick' },
    { value: 'backbeat', label: 'Backbeat', sub: 'classic pop/rock' },
    { value: 'halftime', label: 'Half-time', sub: 'slow and heavy' },
    { value: 'shuffle', label: 'Shuffle', sub: 'bouncy swing' },
    { value: 'fourfloor', label: 'Dance', sub: 'kick on every beat' }
  ];
  var PARTS = [
    { key: 'lead', label: 'Melody' }, { key: 'chords', label: 'Chords' }, { key: 'bass', label: 'Bass' }, { key: 'drums', label: 'Drums' }
  ];
  /* The house band on the sing-along stage: each guide bounces on the notes of one part. */
  var BAND = [
    { part: 'lead', id: 'pip', label: 'Melody' }, { part: 'chords', id: 'bramble', label: 'Chords' },
    { part: 'bass', id: 'timber', label: 'Bass' }, { part: 'drums', id: 'echo', label: 'Drums' }
  ];
  var HIT_PART = { lead: 'lead', chord: 'chords', arp: 'chords', bass: 'bass', drum: 'drums' };
  var TIPS = [
    'Same song, new sound: try swapping the melody instrument and listen to the mood change.',
    'A slower tempo can make a song feel tender. A faster one can make it feel restless or joyful.',
    'If the melody sits too high or too low for your voice, change the key. Everything moves together.',
    'Watch the sing-along line: each syllable lights up on its note. Sing along with it.',
    'Tap a section on the timeline to jump straight to it.',
    'Your song saves on this device as you work. "Download backup" makes a copy you can keep anywhere.'
  ];

  var state = { playing: false, beat: 0, rendered: null, from: 0, lastLoc: null, loop: false, noteMap: null, karaokeKey: '' };
  var app, shell, guide, refs;
  /* The audio file being made, if any. Kept outside the room so leaving and coming back
     shows its progress instead of starting a second one (two at once is heavy on phones). */
  var wavJob = null;
  function song() { return app.song; }
  function settings() { return app.profile.settings; }

  function mount(container, a) {
    app = a;
    state.playing = false; state.beat = 0; state.lastLoc = null; state.karaokeKey = '';
    state.rendered = build();
    guide = UI.guide('echo', { tips: TIPS });
    guide.say(song().flags.studioPlayed ? 'Welcome back to the attic. Ready for another listen?' :
      "Hey, I'm Echo. This is where all your pieces become one song. Press Play to hear it from the top.");
    shell = app.roomShell('studio', guide);
    refs = {};
    var main = h('div', { class: 'room-main' });
    var aside = h('aside', { class: 'room-aside' });
    ['titleCard', 'stage', 'sheet', 'save', 'mixer'].forEach(function (k) { refs[k] = h('div', { class: 'panel ' + k + '-panel' }); });
    refs.check = h('div');
    refs.challenges = h('div');
    main.appendChild(refs.titleCard);
    main.appendChild(refs.stage);
    main.appendChild(refs.sheet);
    aside.appendChild(refs.save);
    aside.appendChild(refs.mixer);
    aside.appendChild(refs.check);
    aside.appendChild(refs.challenges);
    shell.body.appendChild(main);
    shell.body.appendChild(aside);
    container.appendChild(shell.el);
    renderTitle(); renderStage(); renderSheet(); renderMixer(); renderSave(); renderChecklist(); renderChallenges();
    app.renderRoomNav('studio', shell.nav);
    // a Concert from the Song Shelf opens straight onto the stage; the player presses Play (phones need the tap)
    if (app.pendingStage) { app.pendingStage = false; openStage(); }
  }
  function unmount() { A.stop(); state.playing = false; closeStage(); }

  function build() {
    var r = M.renderSong(song(), null, { countIn: settings().countIn });
    // note timing per (segment, bar) for the sing-along highlight
    var map = {}, hits = { lead: [], chords: [], bass: [], drums: [] };
    r.events.forEach(function (ev) {
      var part = HIT_PART[ev.kind];
      if (part) hits[part].push(ev.beat);
      if (ev.kind !== 'lead') return;
      var k = ev.seg + ':' + ev.bar;
      (map[k] = map[k] || []).push({ start: ev.beat, end: ev.beat + ev.dur, note: ev.note });
    });
    Object.keys(hits).forEach(function (p) { hits[p].sort(function (a, b) { return a - b; }); });
    state.noteMap = map;
    state.hits = hits;
    return r;
  }

  /* ---------------- Title ---------------- */
  function renderTitle() {
    var el = UI.clear(refs.titleCard), s = song();
    var t = h('input', { type: 'text', id: 'song-title', class: 'text-input title-input', maxlength: '80', value: s.title, 'data-test': 'studio-title' });
    t.addEventListener('input', function () {
      var v = t.value;
      app.commit(function (x) { x.title = v.trim() ? v.slice(0, 80) : 'Untitled Song'; });
    });
    var w = h('input', { type: 'text', id: 'song-writer', class: 'text-input', maxlength: '80', value: s.writer, placeholder: 'Optional' });
    w.addEventListener('input', function () { var v = w.value; app.commit(function (x) { x.writer = v.slice(0, 80); }); });
    el.appendChild(h('div', { class: 'title-fields' },
      h('div', null, h('label', { class: 'field-label', for: 'song-title' }, 'Song title'), t),
      h('div', null, h('label', { class: 'field-label', for: 'song-writer' }, 'Written by'), w)));
  }

  /* ---------------- Stage: transport, timeline, sing-along ---------------- */
  function renderStage() {
    var el = UI.clear(refs.stage), s = song();
    state.rendered = build();
    var total = M.secondsFor(state.rendered.totalBeats, s.tempo);
    refs.time = h('span', { class: 'time' }, M.formatTime(M.secondsFor(state.beat, s.tempo)) + ' / ' + M.formatTime(total));
    refs.now = h('span', { class: 'now-playing' }, state.playing ? '' : 'Ready');
    var countIn = h('input', { type: 'checkbox', id: 'count-in', checked: settings().countIn, 'data-test': 'countin' });
    countIn.addEventListener('change', function () { app.profile.settings.countIn = countIn.checked; app.saveProfile(); if (!state.playing) renderStage(); });
    var loop = h('input', { type: 'checkbox', id: 'studio-loop', checked: state.loop, 'data-test': 'studio-loop' });
    loop.addEventListener('change', function () { state.loop = loop.checked; });
    el.appendChild(h('div', { class: 'stage-head' },
      h('div', { class: 'transport big' },
        h('button', { type: 'button', class: 'btn btn-primary btn-big btn-play', 'data-test': 'studio-play', disabled: state.playing, onclick: function () { play(0); } }, UI.icon('play'), ' Play song'),
        h('button', { type: 'button', class: 'btn btn-big', 'data-test': 'studio-stop', disabled: !state.playing, onclick: function () { A.stop(); } }, UI.icon('stop'), ' Stop'),
        h('button', { type: 'button', class: 'btn btn-big', 'data-test': 'studio-replay', onclick: function () { play(0); } }, UI.icon('replay'), ' Replay')),
      h('div', { class: 'stage-info' }, refs.now, refs.time)));
    el.appendChild(h('div', { class: 'stage-options' },
      h('label', { class: 'check', for: 'count-in' }, countIn, ' Count-in click'),
      h('label', { class: 'check', for: 'studio-loop' }, loop, ' Loop the song')));

    var line = h('div', { class: 'song-timeline', role: 'group', 'aria-label': 'Song timeline. Tap a section to play from there.' });
    refs.segs = [];
    var segStart = 0;
    state.rendered.segments.forEach(function (seg, i) {
      var info = M.SECTION_TYPES[seg.type];
      var fill = h('span', { class: 'tl-fill' });
      var bars = (seg.endBeat - seg.startBeat) / M.BEATS_PER_BAR;
      var startBeat = seg.startBeat;
      var node = h(info ? 'button' : 'span', {
        type: info ? 'button' : null, class: 'tl-seg' + (info ? '' : ' tl-count'), style: { '--bc': info ? info.color : '#888', flexGrow: bars },
        'data-test': info ? 'tl-seg-' + seg.block : null,
        'aria-label': info ? 'Play from ' + info.label + ' (section ' + (seg.block + 1) + ')' : null,
        onclick: info ? function () { play(startBeat); } : null
      }, fill, h('span', { class: 'tl-label' }, info ? info.label : '\u2022'));
      refs.segs.push(fill);
      line.appendChild(node);
      segStart += bars;
    });
    el.appendChild(line);
    refs.karaoke = h('div', { class: 'karaoke', 'aria-live': 'off' }, h('span', { class: 'karaoke-idle' }, 'Press play. The words light up here as each note sounds.'));
    el.appendChild(refs.karaoke);
    el.appendChild(h('button', { type: 'button', class: 'btn btn-small stage-open', 'data-test': 'sing-open', onclick: openStage }, 'Open the sing-along stage (big lyrics)'));
    var orig = app.remixOf && app.remixOf[s.id] && app.lib.get(app.remixOf[s.id]);
    // one status node per visit, re-attached on each redraw, so Play/Stop redraws don't wipe it
    var said = refs.remixSaid || (refs.remixSaid = h('p', { class: 'small muted', 'aria-live': 'polite', 'data-test': 'remix-status' }));
    var say = function (t) { said.textContent = t; };
    if (orig) el.appendChild(h('div', { class: 'remix-compare', role: 'group', 'aria-label': 'Compare the remix with the original' },
      h('p', { class: 'small' }, h('strong', null, 'Remix of “' + orig.title + '”. '), 'The original stays as it was. Change anything here, then listen to both.'),
      h('div', { class: 'transport' },
        h('button', { type: 'button', class: 'btn btn-small btn-play', 'data-test': 'remix-play-original', onclick: function () { A.stop(); A.play(M.renderSong(orig), { tempo: orig.tempo, onEnd: function () { say(''); } }); say('Playing the original.'); } }, UI.icon('play'), ' The original'),
        h('button', { type: 'button', class: 'btn btn-small btn-play', 'data-test': 'remix-play-remix', onclick: function () { play(0); say('Playing the remix.'); } }, UI.icon('play'), ' The remix'),
        h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'remix-stop', onclick: function () { A.stop(); say('Stopped.'); } }, UI.icon('stop'), ' Stop')), said));
    el.appendChild(h('p', { class: 'small muted' }, 'Key of ' + M.keyLabel(s.key) + ' · ' + s.tempo + ' BPM · ' + s.arrangement.length + ' sections · about ' + M.formatTime(total)));
    updateProgress(state.beat);
  }

  function updateProgress(beat) {
    var s = song(), r = state.rendered;
    if (!r || !refs.segs) return;
    r.segments.forEach(function (seg, i) {
      var f = refs.segs[i];
      if (!f) return;
      var p = beat <= seg.startBeat ? 0 : beat >= seg.endBeat ? 1 : (beat - seg.startBeat) / (seg.endBeat - seg.startBeat);
      f.style.width = (p * 100) + '%';
    });
    if (refs.time) refs.time.textContent = M.formatTime(M.secondsFor(beat, s.tempo)) + ' / ' + M.formatTime(M.secondsFor(r.totalBeats, s.tempo));
  }

  /* Lyric line as syllable spans, so a syllable can light up on its note. */
  function syllableLine(text) {
    var wrap = h('span', { class: 'syl-line' });
    L.syllableChunks(text).forEach(function (c, k) {
      if (c.wordStart && k > 0) wrap.appendChild(document.createTextNode(' '));
      wrap.appendChild(h('span', { class: 'syl-chunk' + (c.text === '–' ? ' syl-cont' : ''), 'data-k': k }, c.text === '–' ? '' : c.text));
    });
    return wrap;
  }
  function lineText(type, bar) {
    var info = M.SECTION_TYPES[type];
    if (!info || !info.lyrics) return '';
    return song().lyrics[info.lyrics][bar] || '';
  }
  function lightSyllable(container, k) {
    container.querySelectorAll('.syl-chunk.on').forEach(function (e) { e.classList.remove('on'); });
    if (k == null || k < 0) return;
    var chunks = container.querySelectorAll('.syl-chunk');
    var i = Math.min(k, chunks.length - 1);
    while (i > 0 && chunks[i] && chunks[i].classList.contains('syl-cont')) i--;
    if (chunks[i]) chunks[i].classList.add('on');
  }

  /* ---------------- Lyric sheet ---------------- */
  function renderSheet() {
    var el = UI.clear(refs.sheet), s = song();
    el.appendChild(h('h2', { class: 'panel-title' }, 'Lyric sheet'));
    el.appendChild(h('p', { class: 'muted small' }, 'Each line is one bar, with its chord on the left. The melody plays on an instrument; the words are yours to sing.'));
    var sheet = h('div', { class: 'sheet' });
    s.arrangement.forEach(function (b, si) {
      var info = M.SECTION_TYPES[b];
      var chords = s.chords[info.chords];
      var range = info.bars || [0, 4];
      var block = h('div', { class: 'sheet-section', style: { '--bc': info.color }, 'data-seg': si }, h('h3', null, info.label));
      for (var i = range[0]; i < range[1]; i++) {
        var c = chords[i];
        var text = lineText(b, i);
        block.appendChild(h('p', { class: 'sheet-line', 'data-seg': si, 'data-line': i },
          h('span', { class: 'sheet-chord', style: { '--cc': c ? M.CHORDS[c].color : '#eee' } }, c ? M.chordDisplay(c) : '–'),
          h('span', { class: 'sheet-words' }, info.lyrics ? (text.trim() ? syllableLine(text) : '…') : '(instrumental)')));
      }
      if (info.ending) block.appendChild(h('p', { class: 'sheet-line', 'data-seg': si, 'data-line': range[1] },
        h('span', { class: 'sheet-chord', style: { '--cc': M.CHORDS.C.color } }, M.chordDisplay('C')), h('span', { class: 'sheet-words' }, '(final chord rings out)')));
      sheet.appendChild(block);
    });
    el.appendChild(sheet);
    refs.sheetBody = sheet;
  }

  function highlight(loc, beat) {
    if (!refs.sheetBody) return;
    var key = loc && loc.block >= 0 ? loc.block + ':' + loc.bar : '';
    var line = key ? refs.sheetBody.querySelector('.sheet-line[data-seg="' + loc.block + '"][data-line="' + loc.bar + '"]') : null;
    if (state.lastLoc !== key) {
      state.lastLoc = key;
      refs.sheetBody.querySelectorAll('.sheet-line.now').forEach(function (e) { e.classList.remove('now'); lightSyllable(e, null); });
      if (line) line.classList.add('now');
      UI.clear(refs.karaoke);
      if (!loc) { refs.now.textContent = state.playing ? '' : 'Ready'; refs.karaoke.appendChild(h('span', { class: 'karaoke-idle' }, 'Press play. The words light up here as each note sounds.')); return -1; }
      if (loc.type === 'countin') { refs.now.textContent = 'Count-in'; refs.karaoke.appendChild(h('span', { class: 'karaoke-idle' }, '1 · 2 · 3 · 4')); return -1; }
      refs.now.textContent = 'Now playing: ' + M.SECTION_TYPES[loc.type].label + ', bar ' + (loc.bar + 1);
      var text = lineText(loc.type, loc.bar);
      refs.karaoke.appendChild(text.trim() ? syllableLine(text) : h('span', { class: 'karaoke-idle' }, M.SECTION_TYPES[loc.type].lyrics ? '…' : '(instrumental)'));
    }
    if (!loc || loc.type === 'countin') return -1;
    var notes = state.noteMap[loc.segment + ':' + loc.bar] || [];
    var k = -1;
    notes.forEach(function (n) { if (beat >= n.start && beat < n.end) k = n.note; });
    if (line) lightSyllable(line, k);
    lightSyllable(refs.karaoke, k);
    return k;
  }

  /* ---------------- Sing-along stage: big lyrics for actually singing ---------------- */
  var stageEl = null;
  function openStage() {
    closeStage();
    var prev = document.activeElement;
    var cur = h('div', { class: 'sing-current' }), next = h('div', { class: 'sing-next' });
    var chord = h('div', { class: 'sing-chord', 'aria-label': 'Chord' }), sect = h('div', { class: 'sing-section' });
    var fill = h('span'), bar = h('div', { class: 'sing-progress', 'aria-hidden': 'true' }, fill);
    var playBtn = h('button', { type: 'button', class: 'btn btn-primary btn-big btn-play', 'data-test': 'sing-play', onclick: function () { if (state.playing) A.stop(); else play(0); } });
    var closeBtn = h('button', { type: 'button', class: 'btn btn-big', 'data-test': 'sing-close', onclick: closeStage }, 'Close');
    var mix = Object.assign({}, M.DEFAULT_MIX, song().mix || {}); // live mix: state.rendered is stale after a slider change while stopped
    var band = h('div', { class: 'sing-band', 'aria-hidden': 'true' });
    var members = BAND.map(function (b) {
      var resting = !(mix[b.part] > 0) || !state.hits || !state.hits[b.part].length;
      var el = h('div', { class: 'band-member band-member--' + b.id + (resting ? ' resting' : ''), 'data-test': 'band-' + b.part });
      el.innerHTML = SWH.Characters.svg(b.id);
      el.appendChild(h('span', { class: 'band-label' }, resting ? b.label + ' (resting)' : b.label));
      band.appendChild(el);
      return { part: b.part, el: el, idx: 0, last: -9, resting: resting };
    });
    var ov = h('div', { class: 'sing-stage', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Sing-along stage' },
      h('div', { class: 'sing-top' }, h('p', { class: 'sing-title' }, song().title), sect),
      h('div', { class: 'sing-middle' }, chord, cur, next),
      band, bar, h('div', { class: 'sing-controls' }, playBtn, closeBtn));
    document.body.appendChild(ov);
    // Keep Tab inside the stage and let Escape close it (shared with the other dialogs).
    var trap = UI.trapFocus(ov, { onEscape: closeStage });
    stageEl = { trap: trap, ov: ov, cur: cur, next: next, chord: chord, sect: sect, fill: fill, play: playBtn, close: closeBtn, key: null, prev: prev, band: members, beat: -1 };
    updateStage(null, state.beat || 0, -1);
    playBtn.focus();
  }
  function closeStage() {
    if (!stageEl) return;
    var prev = stageEl.prev;
    stageEl.ov.remove();
    stageEl.trap.release();
    stageEl = null;
    UI.restoreFocus(prev);
  }
  function chordAt(loc) {
    var info = M.SECTION_TYPES[loc.type];
    if (!info) return null;
    if (info.ending && info.bars && loc.bar >= info.bars[1]) return 'C';
    return song().chords[info.chords][loc.bar] || null;
  }
  function nextLineAfter(loc) {
    var segs = state.rendered.segments, seg = segs[loc.segment];
    if (loc.bar + 1 < seg.barTo) return lineText(seg.type, loc.bar + 1);
    var nx = segs[loc.segment + 1];
    return nx ? lineText(nx.type, nx.barFrom) : '';
  }
  function updateStage(loc, beat, k) {
    if (!stageEl) return;
    UI.clear(stageEl.play);
    stageEl.play.appendChild(UI.icon(state.playing ? 'stop' : 'play'));
    stageEl.play.appendChild(document.createTextNode(state.playing ? ' Stop' : ' Play from the top'));
    var total = state.rendered ? state.rendered.totalBeats : 1;
    stageEl.fill.style.width = Math.min(100, (beat / total) * 100) + '%';
    var key = loc ? loc.segment + ':' + loc.bar : (state.playing ? 'wait' : 'idle');
    if (key !== stageEl.key) {
      stageEl.key = key;
      UI.clear(stageEl.cur); UI.clear(stageEl.next); UI.clear(stageEl.sect);
      stageEl.chord.textContent = '';
      if (!loc) {
        stageEl.cur.appendChild(h('span', { class: 'sing-idle' }, state.playing ? '' : 'Press play and sing along.'));
        var first = song().arrangement.map(function (t) { var i = M.SECTION_TYPES[t]; return i.lyrics ? lineText(t, (i.bars || [0])[0]) : ''; }).filter(function (x) { return x.trim(); })[0];
        if (first && !state.playing) stageEl.next.textContent = 'First line: ' + first;
      } else if (loc.type === 'countin') {
        stageEl.sect.textContent = 'Get ready';
        stageEl.cur.appendChild(h('span', { class: 'sing-idle' }, '1 \u00b7 2 \u00b7 3 \u00b7 4'));
        stageEl.next.textContent = nextLineAfter(loc);
      } else {
        var info = M.SECTION_TYPES[loc.type];
        stageEl.sect.textContent = info.label;
        var ch = chordAt(loc);
        if (ch) { stageEl.chord.textContent = M.chordDisplay(ch); stageEl.chord.style.setProperty('--cc', M.CHORDS[ch].color); }
        var text = lineText(loc.type, loc.bar);
        stageEl.cur.appendChild(text.trim() ? syllableLine(text) : h('span', { class: 'sing-idle' }, info.lyrics ? '\u2026' : '(instrumental)'));
        var nt = nextLineAfter(loc);
        if (nt.trim()) stageEl.next.textContent = 'Next: ' + nt;
      }
    }
    lightSyllable(stageEl.cur, k);
    updateBand(beat, loc);
  }
  /* Each band member pops on the notes of its own part; a jump backwards (replay, timeline tap) re-syncs quietly. */
  function updateBand(beat, loc) {
    if (!stageEl || !state.hits) return;
    var jumped = beat < stageEl.beat;
    stageEl.beat = beat;
    stageEl.band.forEach(function (m) {
      var list = state.hits[m.part];
      if (jumped || !state.playing) { m.idx = 0; m.last = -9; }
      while (m.idx < list.length && list[m.idx] <= beat) m.last = list[m.idx++];
      m.el.classList.toggle('hit', !m.resting && state.playing && beat - m.last < 0.22);
    });
    var info = state.playing && loc && M.SECTION_TYPES[loc.type];
    stageEl.ov.style.setProperty('--sect', info ? info.color : 'transparent');
  }

  /* ---------------- Playback ---------------- */
  function play(fromBeat) {
    A.stop();
    var s = song();
    state.rendered = build();
    var tempo = s.tempo, key = s.key;
    app.commit(function (x) {
      x.flags.studioPlayed = true;
      x.stats.plays++;
      if (x.stats.tempos.indexOf(tempo) === -1) x.stats.tempos.push(tempo);
      if (x.stats.keys.indexOf(key) === -1) x.stats.keys.push(key);
    });
    state.playing = true;
    state.from = fromBeat || 0;
    var rendered = state.rendered;
    A.play(rendered, {
      tempo: tempo, fromBeat: state.from,
      onProgress: function (beat) {
        state.beat = beat;
        updateProgress(beat);
        var loc = M.locate(rendered, beat);
        updateStage(loc, beat, highlight(loc, beat));
      },
      onEnd: function (info) {
        var wasFull = !info.stopped && state.from === 0;
        state.playing = false;
        if (!refs || !document.body.contains(refs.stage)) return;
        if ((info.stopped || !state.loop) && refs.remixSaid && refs.remixSaid.textContent === 'Playing the remix.') refs.remixSaid.textContent = '';
        if (wasFull) app.commit(function (x) { x.stats.fullPlays++; });
        if (!info.stopped && state.loop) { play(0); return; }
        if (wasFull) {
          state.beat = rendered.totalBeats;
          guide.say(S.roomReady(song(), 'studio') ? 'That is your song, start to finish. Change anything and play it again.' :
            'That is your song, start to finish! Save it to your Song Shelf so it is here next time.');
        } else if (!info.stopped) { state.beat = rendered.totalBeats; }
        state.lastLoc = null;
        highlight(null, 0);
        updateStage(null, state.beat, -1);
        renderStage();
        renderSave();
      }
    });
    renderStage();
    renderSave();
    app.renderRoomNav('studio', shell.nav);
  }

  function restartIfPlaying() {
    if (!state.playing) { renderStage(); renderSheet(); return; }
    var beat = A.currentBeat() || 0;
    renderSheet();
    play(Math.floor(beat / M.BEATS_PER_BAR) * M.BEATS_PER_BAR);
  }

  /* ---------------- Sound desk ---------------- */
  function renderMixer() {
    var el = UI.clear(refs.mixer), s = song();
    el.appendChild(h('h2', { class: 'panel-title' }, 'Sound desk'));
    el.appendChild(h('p', { class: 'muted small' }, 'Changes play right away if your song is playing.'));
    var setSound = function (key, v) {
      if (song().sound[key] === v) return;
      app.commit(function (x) { x.sound[key] = v; x.stats.soundsChanged = true; });
      renderMixer();
      restartIfPlaying();
    };
    el.appendChild(h('h3', { class: 'sub-title' }, 'Key'));
    el.appendChild(h('p', { class: 'small muted' }, 'Moves the whole song higher or lower. Pick the one that suits your voice.'));
    el.appendChild(UI.choiceGroup('Key', M.KEYS.map(function (k) { return { value: k.id, label: M.pretty(k.id), test: 'key-' + k.id }; }), s.key, function (v) {
      if (song().key === v) return;
      app.commit(function (x) { x.key = v; });
      A.previewChord('C', song().sound.chords, song().key);
      guide.say('Key of ' + M.keyLabel(v) + '. Same song, same shapes, every note moved together. Chord names changed to match.');
      renderMixer();
      restartIfPlaying();
    }, 'choices-4 compact'));
    el.appendChild(h('h3', { class: 'sub-title' }, 'Melody instrument'));
    el.appendChild(UI.choiceGroup('Melody instrument', LEADS.map(function (o) { return Object.assign({ test: 'lead-' + o.value }, o); }), s.sound.lead, function (v) { setSound('lead', v); A.previewNote(67 + M.keyInfo(song().key).offset, v, 0.5); }, 'choices-2'));
    el.appendChild(h('h3', { class: 'sub-title' }, 'Chord sound'));
    el.appendChild(UI.choiceGroup('Chord sound', CHORD_SOUNDS.map(function (o) { return Object.assign({ test: 'chords-' + o.value }, o); }), s.sound.chords, function (v) { setSound('chords', v); A.previewChord('C', v, song().key); }, 'choices-2'));
    el.appendChild(h('h3', { class: 'sub-title' }, 'Beat'));
    el.appendChild(UI.choiceGroup('Beat', GROOVE_OPTS.map(function (o) { return Object.assign({ test: 'groove-' + o.value }, o); }), s.sound.groove, function (v) { setSound('groove', v); }, 'choices-3'));
    var bass = h('input', { type: 'checkbox', id: 'bass-on', checked: s.sound.bass });
    bass.addEventListener('change', function () { setSound('bass', bass.checked); });
    el.appendChild(h('label', { class: 'check', for: 'bass-on' }, bass, ' Bass line'));
    el.appendChild(h('h3', { class: 'sub-title' }, 'Tempo'));
    var out = h('output', { class: 'tempo-out', for: 'tempo' }, tempoLabel(s.tempo));
    var range = h('input', { type: 'range', id: 'tempo', min: '60', max: '140', step: '2', value: String(s.tempo), 'aria-label': 'Tempo in beats per minute', 'data-test': 'tempo' });
    function tempoInput() {
      var v = Number(range.value);
      if (song().tempo !== v) app.commit(function (x) { x.tempo = v; });
      out.textContent = tempoLabel(v);
    }
    range.addEventListener('input', tempoInput);
    range.addEventListener('change', function () { tempoInput(); restartIfPlaying(); });
    el.appendChild(h('div', { class: 'tempo' }, range, out));
    el.appendChild(h('h3', { class: 'sub-title' }, 'Mixer'));
    el.appendChild(h('p', { class: 'small muted' }, 'Turn parts up or down. All the way left mutes a part.'));
    var mix = h('div', { class: 'mixer' });
    PARTS.forEach(function (p) {
      var id = 'mix-' + p.key;
      var slider = h('input', { type: 'range', id: id, min: '0', max: '1', step: '0.05', value: String(s.mix[p.key]), 'data-test': id });
      var pct = h('output', { for: id, class: 'mix-val' }, Math.round(s.mix[p.key] * 100) + '%');
      function mixInput() {
        var v = Number(slider.value);
        pct.textContent = Math.round(v * 100) + '%';
        if (song().mix[p.key] !== v) app.commit(function (x) { x.mix[p.key] = v; x.stats.mixed = true; });
      }
      slider.addEventListener('input', mixInput);
      slider.addEventListener('change', function () { mixInput(); restartIfPlaying(); });
      mix.appendChild(h('div', { class: 'mix-row' }, h('label', { for: id }, p.label), slider, pct));
    });
    el.appendChild(mix);
    el.appendChild(h('button', { type: 'button', class: 'link-btn', onclick: function () {
      app.commit(function (x) { x.mix = Object.assign({}, M.DEFAULT_MIX); });
      renderMixer(); restartIfPlaying();
    } }, 'Reset the mixer'));
  }
  function tempoLabel(t) { return t + ' BPM · ' + (t < 76 ? 'slow and spacious' : t < 96 ? 'relaxed' : t < 116 ? 'moving along' : 'quick and bouncy'); }

  /* ---------------- Save & share ---------------- */
  function renderSave() {
    var el = UI.clear(refs.save), s = song();
    el.appendChild(h('h2', { class: 'panel-title' }, 'Save & share'));
    var saved = s.flags.saved;
    el.appendChild(h('p', { class: 'small' }, app.lib.temporary() ? 'In this tab only. Keep a backup before leaving.' : !app.kept() ? 'This song is not saved yet. Download a backup.' : saved ? 'This song is on your Song Shelf and keeps saving as you work.' : 'Your work autosaves on this device. Press Save to put it on your Song Shelf.'));
    var wavBtn = SWH.NO_DOWNLOADS ? h('p', { class: 'small muted' }, 'Saving an audio file works in the downloadable version of the game, not on this page.') :
      wavJob ? h('div', { class: 'wav-job' },
        h('button', { type: 'button', class: 'btn', 'data-test': 'export-wav', disabled: true }, wavLabel(wavJob)),
        h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'export-wav-cancel', onclick: function () {
          if (wavJob) wavJob.cancelled = true;
          wavJob = null;
          UI.toast('Audio file cancelled.');
          renderSave();
          var again = refs.save.querySelector('[data-test="export-wav"]');
          if (again) again.focus();
        } }, 'Cancel')) :
      h('button', { type: 'button', class: 'btn', 'data-test': 'export-wav', onclick: startWav }, 'Save audio file (.wav)');
    el.appendChild(h('div', { class: 'stack' },
      h('button', { type: 'button', class: 'btn btn-primary', 'data-test': 'studio-save', onclick: function () { app.saveToShelf(); renderSave(); renderChecklist(); app.renderRoomNav('studio', shell.nav); } }, saved ? 'Save again' : 'Save to my Song Shelf'),
      wavBtn,
      h('button', { type: 'button', class: 'btn', 'data-test': 'export-json', onclick: function () {
        app.flushSave(true);
        UI.downloadText(S.safeFileStem(song().title) + ' backup.json', S.exportSongs([song()]));
        if (SWH.NO_DOWNLOADS) UI.toast('Backup text is shown above — copy it into a file to keep it.');
        else UI.toast('Backup download requested. Once your browser has saved the file, you can import it from the Song Shelf.');
      } }, SWH.NO_DOWNLOADS ? 'Copy backup (.json)' : 'Download backup (.json)'),
      h('button', { type: 'button', class: 'btn', 'data-test': 'export-txt', onclick: function () {
        UI.downloadText(S.safeFileStem(song().title) + ' lyric sheet.txt', S.songToText(song()), 'text/plain');
      } }, SWH.NO_DOWNLOADS ? 'Show lyric sheet (.txt)' : 'Download lyric sheet (.txt)'),
      h('button', { type: 'button', class: 'btn', 'data-test': 'copy-txt', onclick: function () {
        UI.copyText(S.songToText(song())).then(function (ok) { UI.toast(ok ? 'Lyric sheet copied.' : 'Copy did not work here. Try the lyric sheet button.'); });
      } }, 'Copy lyric sheet'),
      h('button', { type: 'button', class: 'btn btn-ghost', 'data-test': 'studio-new', onclick: function () { app.promptNewSong(); } }, 'Start a new song')));
  }

  function wavLabel(job) { return 'Making your audio file…' + (job.pct ? ' ' + job.pct + '%' : ''); }
  function startWav() {
    var s0 = song(), job = wavJob = { cancelled: false, pct: 0, id: s0.id, title: s0.title };
    renderSave();
    var cancelBtn = refs.save.querySelector('[data-test="export-wav-cancel"]');
    if (cancelBtn) cancelBtn.focus();
    A.renderWav(M.renderSong(s0), { tempo: s0.tempo, isCancelled: function () { return job.cancelled; }, onProgress: function (f) {
      job.pct = Math.round(f * 100);
      var btn = wavJob === job && refs && refs.save.querySelector('[data-test="export-wav"]');
      if (btn && document.body.contains(btn)) btn.textContent = wavLabel(job);
    } }).then(function (blob) {
      if (job.cancelled) return;
      var cur = app.song, name = cur && cur.id === job.id ? cur.title : job.title;
      UI.downloadBlob(S.safeFileStem(name) + '.wav', blob);
      UI.toast('Audio file ready: ' + Math.round(blob.size / 1024) + ' KB.', 'good');
    }, function (err) {
      if (job.cancelled || (err && err.cancelled)) return; // the Cancel button already said so
      UI.toast('This browser could not make an audio file.', 'warn');
    }).then(function () {
      if (wavJob !== job) return;
      wavJob = null;
      if (refs && document.body.contains(refs.save)) renderSave();
    });
  }

  function renderChecklist() {
    var el = UI.clear(refs.check), s = song();
    var gaps = [];
    var used = function (t) { return s.arrangement.indexOf(t) !== -1; };
    if (!S.hasText(s.lyrics.verse1) || !S.hasText(s.lyrics.chorus)) gaps.push(['lyrics', 'Some sections have no words yet.']);
    if (!M.countNotes(s.melody.verse) || !M.countNotes(s.melody.chorus)) gaps.push(['melody', 'The verse or chorus melody is empty.']);
    var missing = s.chords.verse.concat(s.chords.chorus).filter(function (c) { return !c; }).length;
    if (missing) gaps.push(['chords', missing + ' verse or chorus chord slot' + (missing === 1 ? ' is' : 's are') + ' empty (those bars play without chords).']);
    if (used('bridge')) {
      if (!M.countNotes(s.melody.bridge)) gaps.push(['melody', 'The bridge is in your arrangement but has no melody.']);
      if (!s.chords.bridge.some(Boolean)) gaps.push(['chords', 'The bridge is in your arrangement but has no chords.']);
      if (!S.hasText(s.lyrics.bridge)) gaps.push(['lyrics', 'The bridge has no words yet.']);
    }
    if (used('verse3') && !S.hasText(s.lyrics.verse3)) gaps.push(['lyrics', 'Verse 3 has no words yet.']);
    if (!gaps.length) return;
    var ul = h('ul', { class: 'gap-list' });
    gaps.forEach(function (g) {
      ul.appendChild(h('li', null, g[1], ' ', S.roomUnlocked(s, g[0]) ? h('button', { type: 'button', class: 'link-btn', onclick: function () { app.go('room/' + g[0]); } }, 'Go to the ' + app.roomInfo(g[0]).name) : null));
    });
    el.appendChild(h('div', { class: 'panel gaps-panel' }, h('h2', { class: 'panel-title' }, 'Still open'), h('p', { class: 'muted small' }, 'Your song plays either way. These are just spots you might want to visit.'), ul));
  }

  function renderChallenges() { UI.clear(refs.challenges); refs.challenges.appendChild(app.challengeList('studio')); }
  function onStamps() { if (refs) renderChallenges(); }

  SWH.Rooms.studio = { mount: mount, unmount: unmount, onStamps: onStamps };
})();
