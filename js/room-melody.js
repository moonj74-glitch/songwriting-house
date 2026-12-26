/* Songwriting House — Melody Maker (Pip's Music Room). */
(function () {
  'use strict';
  var SWH = window.SWH, M = SWH.Music, L = SWH.Lyrics, A = SWH.Audio, UI = SWH.UI, h = UI.h;
  SWH.Rooms = SWH.Rooms || {};

  var LENGTHS = [
    { l: 1, name: 'half a beat', short: '½' },
    { l: 2, name: '1 beat', short: '1' },
    { l: 3, name: '1½ beats', short: '1½' },
    { l: 4, name: '2 beats', short: '2' },
    { l: 8, name: '4 beats', short: '4' }
  ];
  var TIPS = [
    'Neighboring rows move smoothly. Big jumps grab attention. Mix both.',
    'A long note at the end of a bar gives the line a place to rest.',
    'Try giving each syllable its own note, then experiment with stretching one word over two notes.',
    'Many writers make the chorus melody a little higher than the verse, so it lifts. Many do not. Try both.',
    'Tap a note name on the left edge to hear that pitch without adding anything.',
    'Repeating a bar and changing one note is a quick way to build a phrase.'
  ];
  var BLOCKED = {
    barline: 'That would go past the edge of the bar. In this version, notes stay inside their bar.',
    blocked: 'Another note is in the way. Move or delete it to make room.',
    shortest: 'That is already the shortest note, half a beat.'
  };

  var state = { cursor: { step: 0, deg: 4 }, section: 'verse', bar: 0, brush: 2, sel: null, demo: false, withChords: true, playing: null, playBar: -1, playStep: -1, chatter: 0, loop: false, showWords: true, seed: 1, writeKeys: false };
  var SECTION_LABEL = { verse: 'verse', chorus: 'chorus', bridge: 'bridge' };
  var CENTER = { verse: 3, chorus: 6, bridge: 5 };
  var app, shell, guide, refs;

  function song() { return app.song; }
  function bars() { return state.demo ? M.EXAMPLE.melody : song().melody[state.section]; }
  function chordsFor() { return state.demo ? M.EXAMPLE.chords : song().chords[state.section]; }
  function curBar() { return bars()[state.bar] || []; }
  function sectionType() { return state.section === 'verse' ? 'verse1' : state.section; }
  /* The lyric line sung over a bar (verse melodies use verse 1's words). */
  function lyricFor(sec, b) {
    var s = song();
    var key = sec === 'verse' ? 'verse1' : sec;
    return (s.lyrics[key] && s.lyrics[key][b]) || '';
  }
  function syllablesFor(sec) { return [0, 1, 2, 3].map(function (b) { return Math.min(8, L.countLineSyllables(lyricFor(sec, b))); }); }
  function lengthName(l) { var x = LENGTHS.filter(function (o) { return o.l === l; })[0]; return x ? x.name : (l / 2) + ' beats'; }
  function stepName(s) { return 'beat ' + (Math.floor(s / 2) + 1) + (s % 2 ? ' and' : ''); }
  function hasChords() { return chordsFor().some(Boolean); }

  function mount(container, a) {
    app = a;
    state.demo = false;
    state.sel = null;
    state.playing = null;
    guide = UI.guide('pip', { tips: TIPS });
    var none = M.countNotes(song().melody.verse) + M.countNotes(song().melody.chorus) === 0;
    guide.say(none ? "Tweet! I'm Pip. Each square is a note: higher rows are higher pitches, and the grid runs left to right through one bar. Tap a square to add a note, or hear my example first." :
      'Welcome back! Tap a note to change it, or tap an empty square to add one.');
    shell = app.roomShell('melody', guide);
    refs = {};
    var main = h('div', { class: 'room-main' });
    var aside = h('aside', { class: 'room-aside' });
    refs.sectionBar = h('div', { class: 'panel melody-top' });
    refs.editor = h('div', { class: 'panel melody-editor' });
    refs.example = h('div', { class: 'panel example-panel' });
    refs.shape = h('div', { class: 'panel shape-panel', 'aria-live': 'polite' });
    refs.challenges = h('div');
    main.appendChild(refs.sectionBar);
    main.appendChild(refs.editor);
    aside.appendChild(refs.shape);
    aside.appendChild(refs.example);
    aside.appendChild(refs.challenges);
    shell.body.appendChild(main);
    shell.body.appendChild(aside);
    container.appendChild(shell.el);
    buildEditor();
    renderAll();
    app.renderRoomNav('melody', shell.nav);
  }
  function unmount() { A.stop(); endRollDrag(); state.playing = null; state.demo = false; }

  function renderAll() {
    renderShape();
    renderSectionBar();
    renderContext();
    renderGrid();
    renderSelTools();
    renderTransport();
    renderExample();
    renderChallenges();
  }

  /* ---------------- Section & bar selection ---------------- */
  function renderSectionBar() {
    var el = UI.clear(refs.sectionBar);
    if (state.demo) {
      el.appendChild(h('div', { class: 'demo-banner', role: 'status' }, h('strong', null, "Pip's example"),
        ' · Watch the notes light up as it plays. Editing is paused while you look.'));
    }
    el.appendChild(UI.choiceGroup('Which melody', [
      { value: 'verse', label: 'Verse melody', sub: noteCountLabel('verse'), test: 'sec-verse' },
      { value: 'chorus', label: 'Chorus melody', sub: noteCountLabel('chorus'), test: 'sec-chorus' },
      { value: 'bridge', label: 'Bridge melody', sub: noteCountLabel('bridge') + ' \u00b7 optional', test: 'sec-bridge' }
    ], state.section, function (v) {
      if (state.demo) return;
      A.stop();
      state.section = v; state.bar = 0; state.sel = null;
      renderAll();
    }, 'choices-3'));
    var tabs = h('div', { class: 'bar-tabs', role: 'tablist', 'aria-label': 'Bars' });
    for (var b = 0; b < 4; b++) tabs.appendChild(barTab(b));
    el.appendChild(UI.rovingKeys(tabs, 'data-bar'));
  }
  function noteCountLabel(k) { var n = M.countNotes(song().melody[k]); return n ? n + ' note' + (n === 1 ? '' : 's') : 'empty'; }
  function barTab(b) {
    var bar = bars()[b] || [];
    var mini = h('span', { class: 'mini-roll', 'aria-hidden': 'true' });
    bar.forEach(function (n) {
      mini.appendChild(h('span', { class: 'mini-note', style: { left: (n.s / 8 * 100) + '%', width: (n.l / 8 * 100) + '%', bottom: (n.p / 12 * 100) + '%', '--pc': M.degreeColor(n.p) } }));
    });
    var on = b === state.bar;
    return h('button', {
      type: 'button', role: 'tab', 'aria-selected': on ? 'true' : 'false', class: 'bar-tab' + (on ? ' on' : '') + (state.playBar === b ? ' playing' : ''), 'data-bar': b,
      'aria-label': 'Bar ' + (b + 1) + ', ' + bar.length + ' notes', 'aria-controls': on ? 'melody-roll' : null,
      onclick: function () { state.bar = b; state.sel = null; renderAll(); }
    }, h('span', { class: 'bar-tab-label' }, 'Bar ' + (b + 1)), mini);
  }

  /* ---------------- Editor scaffold ---------------- */
  function buildEditor() {
    var el = refs.editor;
    refs.context = h('div', { class: 'melody-context' });
    refs.brushes = h('div', { class: 'brush-row' });
    refs.roll = h('div', { class: 'roll', id: 'melody-roll', role: 'group', 'aria-label': 'Note grid' });
    refs.selTools = h('div', { class: 'sel-tools', 'aria-live': 'polite' });
    refs.transport = h('div', { class: 'transport' });
    refs.tools = h('div', { class: 'tool-row' });
    el.appendChild(refs.context);
    el.appendChild(refs.brushes);
    el.appendChild(h('div', { class: 'roll-scroll' }, refs.roll));
    buildKeys(el);
    el.appendChild(refs.selTools);
    el.appendChild(refs.transport);
    el.appendChild(refs.tools);
    refs.roll.addEventListener('click', onRollClick);
    refs.roll.addEventListener('pointerdown', onRollDown);
    refs.roll.addEventListener('keydown', onRollKey);
  }

  function renderContext() {
    var el = UI.clear(refs.context), s = song();
    var lines = [];
    if (state.demo) lines.push({ label: 'Example', text: 'An instrumental phrase over four chords (C, F, A minor and G when the song is in C).' });
    else if (state.section === 'verse') {
      lines.push({ label: 'Verse 1, line ' + (state.bar + 1), text: s.lyrics.verse1[state.bar] });
      if (s.lyrics.verse2[state.bar].trim()) lines.push({ label: 'Verse 2, line ' + (state.bar + 1), text: s.lyrics.verse2[state.bar] });
      if (s.lyrics.verse3[state.bar].trim()) lines.push({ label: 'Verse 3, line ' + (state.bar + 1), text: s.lyrics.verse3[state.bar] });
    } else lines.push({ label: (state.section === 'bridge' ? 'Bridge' : 'Chorus') + ', line ' + (state.bar + 1), text: s.lyrics[state.section][state.bar] });
    var words = h('div', { class: 'ctx-lyrics' });
    lines.forEach(function (ln) {
      words.appendChild(h('p', { class: 'ctx-line' }, h('span', { class: 'ctx-label' }, ln.label), ln.text && ln.text.trim() ? '“' + ln.text + '”' : h('span', { class: 'muted' }, '(no words yet: this bar can be instrumental)')));
    });
    el.appendChild(words);
    var info = h('div', { class: 'ctx-info' });
    var first = lines[0] && lines[0].text;
    var syl = first && !state.demo ? L.countLineSyllables(first) : 0;
    var noteCount = curBar().length;
    info.appendChild(h('span', { class: 'pill' }, noteCount + ' note' + (noteCount === 1 ? '' : 's') + ' in this bar' + (syl ? ' · ≈' + syl + ' syllables' : '')));
    var ch = chordsFor()[state.bar];
    info.appendChild(ch ? h('span', { class: 'pill pill-chord', style: { '--cc': M.CHORDS[ch].color } }, 'Chord: ' + M.chordDisplay(ch) + ' (' + M.CHORDS[ch].mood + ')') :
      h('span', { class: 'pill pill-empty' }, 'No chord yet. You will pick chords in the kitchen.'));
    if (ch) info.appendChild(h('span', { class: 'small muted' }, 'Glowing rows belong to this chord and sound settled. Others add color.'));
    el.appendChild(info);

    UI.clear(refs.brushes);
    refs.brushes.appendChild(h('span', { class: 'brush-label', id: 'brush-label' }, state.sel !== null && !state.demo ? 'Change length:' : 'New note length:'));
    var row = h('div', { class: 'brushes', role: 'radiogroup', 'aria-labelledby': 'brush-label' });
    LENGTHS.forEach(function (o) {
      var sel = state.sel !== null && !state.demo ? curBar()[state.sel] : null;
      var on = sel ? sel.l === o.l : state.brush === o.l;
      row.appendChild(h('button', {
        type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', class: 'brush' + (on ? ' on' : ''), 'data-len': o.l, disabled: state.demo,
        'aria-label': o.name, onclick: function () { pickLength(o.l); }
      }, h('span', { class: 'brush-bar', style: { width: (o.l / 8 * 100) + '%' } }), h('span', { class: 'brush-text' }, o.short)));
    });
    refs.brushes.appendChild(row);
  }

  /* ---------------- Grid ---------------- */
  function renderGrid() {
    var roll = refs.roll;
    var focusInfo = captureFocus();
    UI.clear(roll);
    var bar = curBar(), ch = chordsFor()[state.bar], glow = ch ? M.chordToneDegrees(ch) : [];
    roll.classList.toggle('is-demo', state.demo);
    roll.appendChild(h('div', { class: 'roll-corner', style: { gridRow: 1, gridColumn: 1 }, 'aria-hidden': 'true' }));
    for (var s = 0; s < 8; s++) {
      roll.appendChild(h('div', { class: 'roll-head' + (s % 2 === 0 ? ' on-beat' : ''), 'data-col': s, style: { gridRow: 1, gridColumn: s + 2 }, 'aria-hidden': 'true' }, s % 2 === 0 ? String(s / 2 + 1) : '&'));
    }
    for (var r = 0; r < M.ROWS; r++) {
      var d = M.ROWS - 1 - r, isGlow = glow.indexOf(d) !== -1;
      roll.appendChild(h('button', {
        type: 'button', class: 'roll-label' + (isGlow ? ' glow' : ''), style: { gridRow: r + 2, gridColumn: 1, '--pc': M.degreeColor(d) },
        'data-act': 'audition', 'data-deg': d, 'aria-label': 'Hear ' + M.degreeName(d), tabindex: '-1'
      }, M.degreeName(d)));
      for (var st = 0; st < 8; st++) {
        roll.appendChild(h('button', {
          type: 'button', class: 'cell' + (st % 2 === 0 ? ' on-beat' : '') + (isGlow ? ' glow' : '') + (st === 0 ? ' bar-start' : ''),
          style: { gridRow: r + 2, gridColumn: st + 2 }, 'data-act': 'place', 'data-step': st, 'data-deg': d, 'data-col': st,
          tabindex: !state.demo && state.sel === null && st === state.cursor.step && d === state.cursor.deg ? '0' : '-1',
          'aria-label': 'Add ' + M.degreeName(d) + ' on ' + stepName(st), 'aria-disabled': state.demo ? 'true' : null
        }));
      }
    }
    var words = state.demo ? [] : L.syllableChunks(lyricFor(state.section, state.bar));
    bar.forEach(function (n, i) {
      var sel = state.sel === i && !state.demo;
      roll.appendChild(h('button', {
        type: 'button', class: 'note' + (sel ? ' selected' : ''), 'data-act': 'select', 'data-idx': i, 'data-s': n.s, 'data-l': n.l, tabindex: sel ? '0' : '-1',
        style: { gridRow: (M.ROWS - 1 - n.p) + 2, gridColumn: (n.s + 2) + ' / span ' + n.l, '--pc': M.degreeColor(n.p) },
        'aria-pressed': sel ? 'true' : 'false',
        'aria-label': M.degreeName(n.p) + ', ' + lengthName(n.l) + ', on ' + stepName(n.s) + (sel ? '. Selected: arrow keys move it, plus and minus change length, Delete removes it.' : '')
      }, h('span', { class: 'note-name' }, words[i] && state.showWords ? words[i].text : M.degreeLetter(n.p))));
    });
    updatePlayhead();
    restoreFocus(focusInfo);
    updateKeys(glow);
  }

  /* ---------------- Melody keys: find a tune by ear, optionally writing it down ---------------- */
  function buildKeys(el) {
    refs.keys = [];
    var row = h('div', { class: 'melody-keys', role: 'group', 'aria-label': 'Melody keys, low to high' });
    for (var d = 0; d < M.ROWS; d++) {
      var k = h('button', { type: 'button', class: 'mkey', 'data-test': 'mkey-' + d, 'data-deg': d, onclick: function (e) { keyTap(Number(e.currentTarget.getAttribute('data-deg')), e.currentTarget); } });
      refs.keys.push(k);
      row.appendChild(k);
    }
    refs.writeKeys = h('input', { type: 'checkbox', id: 'write-keys', 'data-test': 'write-keys' });
    refs.writeKeys.addEventListener('change', function () {
      state.writeKeys = refs.writeKeys.checked;
      updateKeys();
      if (state.writeKeys) say('Each key you tap now goes into the bar, right after the last note, at the note length you picked. Undo takes one back.');
    });
    refs.writeLabel = h('label', { class: 'check', for: 'write-keys' }, refs.writeKeys, ' Write as I play');
    el.appendChild(h('div', { class: 'keys-panel' }, h('div', { class: 'keys-head' }, h('span', { class: 'brush-label' }, 'Melody keys'), refs.writeLabel), row));
  }
  function updateKeys(glow) {
    if (!refs.keys) return;
    if (!glow) { var ch = chordsFor()[state.bar]; glow = ch ? M.chordToneDegrees(ch) : []; }
    var writing = state.writeKeys && !state.demo;
    refs.writeKeys.checked = state.writeKeys;
    refs.writeKeys.disabled = state.demo;
    refs.writeLabel.classList.toggle('disabled', state.demo);
    refs.keys.forEach(function (k, d) {
      k.textContent = M.degreeName(d);
      k.style.setProperty('--pc', M.degreeColor(d));
      var tone = glow.indexOf(d) !== -1;
      k.classList.toggle('glow', tone);
      k.setAttribute('aria-label', (writing ? 'Write ' : 'Play ') + M.degreeName(d) + (tone ? ', in this bar’s chord' : ''));
    });
  }
  function barEnd(bar) { return (bar || []).reduce(function (m, n) { return Math.max(m, n.s + n.l); }, 0); }
  function keyTap(d, key) {
    key.classList.add('pressed');
    setTimeout(function () { key.classList.remove('pressed'); }, 180);
    var midi = M.degreeToMidi(d, song().key);
    if (!state.writeKeys || state.demo) { A.previewNote(midi, song().sound.lead, 0.5); return; }
    // the next free spot: after the last note of this bar, or the next bar with room
    var from = state.bar, b = from;
    while (b < 4 && barEnd(bars()[b]) >= M.STEPS_PER_BAR) b++;
    if (b > 3) { A.previewNote(midi, song().sound.lead, 0.5); say('Every bar from here on is full. Pick an earlier bar or clear one to write more.'); return; }
    if (b !== from) {
      state.bar = b;
      say((b - from > 1 ? 'Bars ' + (from + 1) + '–' + b + ' are full' : 'Bar ' + b + ' is full') + ', so I moved on to bar ' + (b + 1) + '.');
    }
    var at = barEnd(curBar()), prev = curBar(), res = M.placeNote(prev, at, state.brush, d);
    commitBar(res.bar, 'Add note');
    state.sel = null;
    state.cursor = { step: at, deg: d };
    A.previewNote(midi, song().sound.lead, Math.min(0.8, res.bar[res.index].l * 0.25));
    reactToPlacement(prev, res.bar, res.index);
    renderAfterEdit();
  }

  function captureFocus() {
    var a = document.activeElement;
    if (!a || !refs.roll.contains(a)) return null;
    return { act: a.getAttribute('data-act'), step: a.getAttribute('data-step'), deg: a.getAttribute('data-deg'), idx: a.getAttribute('data-idx') };
  }
  function restoreFocus(info) {
    if (!info) return;
    var target = null;
    if (state.sel !== null) target = refs.roll.querySelector('.note.selected');
    if (!target) target = refs.roll.querySelector('[data-act="place"][tabindex="0"]');
    if (!target && info.act === 'audition') target = refs.roll.querySelector('[data-act="audition"][data-deg="' + info.deg + '"]');
    if (target) { try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); } }
  }

  function updatePlayhead() {
    var showing = state.playBar === state.bar && state.playing;
    refs.roll.querySelectorAll('[data-col]').forEach(function (el) {
      el.classList.toggle('playing', !!showing && Number(el.getAttribute('data-col')) === state.playStep);
    });
    refs.roll.querySelectorAll('.note').forEach(function (el) {
      var s = Number(el.getAttribute('data-s')), l = Number(el.getAttribute('data-l'));
      el.classList.toggle('sounding', !!showing && state.playStep >= s && state.playStep < s + l);
    });
  }

  function onRollClick(e) {
    var btn = e.target.closest ? e.target.closest('button') : null;
    if (!btn || !refs.roll.contains(btn)) return;
    var act = btn.getAttribute('data-act');
    if (act === 'audition') { A.previewNote(M.degreeToMidi(Number(btn.getAttribute('data-deg')), song().key), song().sound.lead); return; }
    if (state.demo) return;
    if (act === 'place') {
      if (drag.suppressClick) { drag.suppressClick = false; return; }
      placeAt(Number(btn.getAttribute('data-step')), Number(btn.getAttribute('data-deg')));
      return;
    }
    if (act === 'select') {
      var i = Number(btn.getAttribute('data-idx'));
      state.sel = state.sel === i ? null : i;
      if (state.sel !== null) A.previewNote(M.degreeToMidi(curBar()[i].p, song().key), song().sound.lead);
      renderContext();
      renderGrid();
      renderSelTools();
    }
  }

  function placeAt(step, deg) {
    state.cursor = { step: step, deg: deg };
    var prevBar = curBar();
    var res = M.placeNote(prevBar, step, state.brush, deg);
    var placed = res.bar[res.index];
    commitBar(res.bar, 'Add note');
    state.sel = res.index;
    A.previewNote(M.degreeToMidi(deg, song().key), song().sound.lead, Math.min(0.8, placed.l * 0.25));
    reactToPlacement(prevBar, res.bar, res.index);
    renderAfterEdit();
    return res;
  }

  /* Drag sideways from an empty square to draw a note as long as you like.
     Vertical swipes still scroll the page (cells use touch-action: pan-y). */
  var drag = { active: false, suppressClick: false };
  function onRollDown(e) {
    if (state.demo || (e.button !== undefined && e.button > 0)) return;
    var btn = e.target.closest ? e.target.closest('button[data-act="place"]') : null;
    if (!btn || !refs.roll.contains(btn)) return;
    var step = Number(btn.getAttribute('data-step')), deg = Number(btn.getAttribute('data-deg'));
    drag = { active: true, suppressClick: false, s: step, p: deg, base: curBar(), sec: state.section, bar: state.bar, x: e.clientX, len: null, placed: false };
    document.addEventListener('pointermove', onRollMove);
    document.addEventListener('pointerup', onRollUp);
    document.addEventListener('pointercancel', onRollCancel);
  }
  function onRollMove(e) {
    if (!drag.active) return;
    if (!drag.placed && Math.abs(e.clientX - drag.x) < 8) return;
    var under = document.elementFromPoint(e.clientX, e.clientY);
    var cell = under && under.closest ? under.closest('[data-step]') : null;
    if (!cell || !refs.roll.contains(cell)) return;
    var step = Number(cell.getAttribute('data-step'));
    // A tap that drifts inside its own square is still a tap (keeps the chosen length).
    if (!drag.placed && step <= drag.s) return;
    var want = step > drag.s ? step - drag.s + 1 : state.brush;
    if (want === drag.len) return;
    var res = M.placeNote(drag.base, drag.s, want, drag.p);
    // Always write to the bar where the drag began, even if playback moved the view.
    var sec = drag.sec, b = drag.bar;
    if (!drag.placed) { app.pushUndo('Draw note', 'melody'); A.previewNote(M.degreeToMidi(drag.p, song().key), song().sound.lead, 0.3); }
    drag.placed = true;
    drag.len = res.bar[res.index].l;
    app.commit(function (s) { s.melody[sec][b] = res.bar; });
    if (state.section !== sec || state.bar !== b) return;
    state.sel = res.index;
    renderGrid();
    renderContext();
  }
  function onRollUp() {
    var was = drag.placed;
    endRollDrag();
    if (was) {
      drag.suppressClick = true;
      setTimeout(function () { drag.suppressClick = false; }, 60);
      var n = curBar()[state.sel];
      if (n) A.previewNote(M.degreeToMidi(n.p, song().key), song().sound.lead, Math.min(1.2, n.l * 0.25));
      renderAfterEdit();
    }
  }
  function onRollCancel() { var was = drag.placed; endRollDrag(); if (was) renderAfterEdit(); }
  function endRollDrag() {
    drag.active = false;
    document.removeEventListener('pointermove', onRollMove);
    document.removeEventListener('pointerup', onRollUp);
    document.removeEventListener('pointercancel', onRollCancel);
  }

  /* One tab stop for the whole grid: arrow keys move the cursor square,
     Enter or Space adds a note there (the button's normal click). */
  function moveCursor(dStep, dDeg) {
    var c = state.cursor;
    var ns = Math.max(0, Math.min(M.STEPS_PER_BAR - 1, c.step + dStep));
    var nd = Math.max(0, Math.min(M.ROWS - 1, c.deg + dDeg));
    state.cursor = { step: ns, deg: nd };
    refs.roll.querySelectorAll('[data-act="place"][tabindex="0"]').forEach(function (el) { el.setAttribute('tabindex', '-1'); });
    var cell = refs.roll.querySelector('[data-act="place"][data-step="' + ns + '"][data-deg="' + nd + '"]');
    if (cell) { cell.setAttribute('tabindex', '0'); cell.focus(); }
  }
  function onRollKey(e) {
    if (state.demo) return;
    var t = e.target;
    var k = e.key;
    if (t.getAttribute && t.getAttribute('data-act') === 'place') {
      if (k === 'ArrowUp') moveCursor(0, 1);
      else if (k === 'ArrowDown') moveCursor(0, -1);
      else if (k === 'ArrowRight') moveCursor(1, 0);
      else if (k === 'ArrowLeft') moveCursor(-1, 0);
      else if (k === 'Home') moveCursor(-8, 0);
      else if (k === 'End') moveCursor(8, 0);
      else return;
      e.preventDefault();
      return;
    }
    if (state.sel === null) return;
    if (!t.classList || !t.classList.contains('selected')) return;
    if (k === 'ArrowUp') pitch(1);
    else if (k === 'ArrowDown') pitch(-1);
    else if (k === 'ArrowRight') move(1);
    else if (k === 'ArrowLeft') move(-1);
    else if (k === '+' || k === '=' || k === ']') resize(1);
    else if (k === '-' || k === '_' || k === '[') resize(-1);
    else if (k === 'Delete' || k === 'Backspace') del();
    else if (k === 'Escape') {
      var cur = curBar()[state.sel];
      if (cur) state.cursor = { step: cur.s, deg: cur.p };
      state.sel = null;
      renderAfterEdit();
      var back = refs.roll.querySelector('[data-act="place"][tabindex="0"]');
      if (back) back.focus();
    }
    else return;
    e.preventDefault();
  }

  /* ---------------- Edits ---------------- */
  function commitBar(newBar, label) {
    var sec = state.section, b = state.bar;
    app.commit(function (s) { s.melody[sec][b] = newBar; }, { undo: label });
  }
  function selected() { return state.sel !== null ? curBar()[state.sel] : null; }
  function pitch(delta) {
    var n = selected();
    if (!n) return;
    var p = n.p + delta;
    if (p < 0 || p >= M.ROWS) { UI.toast(delta > 0 ? 'That is the highest note on the grid.' : 'That is the lowest note on the grid.'); return; }
    commitBar(M.setPitch(curBar(), state.sel, p).bar, 'Change pitch');
    A.previewNote(M.degreeToMidi(p, song().key), song().sound.lead);
    renderAfterEdit();
  }
  function move(delta) {
    if (!selected()) return;
    var res = M.moveNote(curBar(), state.sel, delta);
    if (!res.ok) { UI.toast(BLOCKED[res.reason] || 'Cannot move that way.'); return; }
    commitBar(res.bar, 'Move note');
    state.sel = res.index;
    renderAfterEdit();
  }
  function resize(delta) {
    if (!selected()) return;
    var res = M.resizeNote(curBar(), state.sel, delta);
    if (!res.ok) { UI.toast(BLOCKED[res.reason] || 'Cannot change that length.'); return; }
    commitBar(res.bar, 'Change length');
    var n = res.bar[state.sel];
    A.previewNote(M.degreeToMidi(n.p, song().key), song().sound.lead, Math.min(1.2, n.l * 0.25));
    if (n.l >= 4 && delta > 0) say('A long note gives the line a place to rest. Leave a gap after it for a breath.');
    renderAfterEdit();
  }
  function del() {
    var gone = selected();
    if (!gone) return;
    state.cursor = { step: gone.s, deg: gone.p };
    commitBar(M.deleteNote(curBar(), state.sel).bar, 'Delete note');
    state.sel = null;
    renderAfterEdit();
  }
  function pickLength(l) {
    state.brush = l;
    var n = selected();
    if (n && !state.demo) { resize(l - n.l); return; }
    renderContext();
  }

  function reactToPlacement(before, after, idx) {
    var total = M.countNotes(song().melody.verse) + M.countNotes(song().melody.chorus);
    var n = after[idx], prev = after[idx - 1];
    if (total === 1) { say('There is your first note! Tap more squares to build a phrase. Tap a note to change its pitch or length.'); return; }
    state.chatter++;
    if (prev && Math.abs(prev.p - n.p) >= 4) say('Big leap! Jumps like that grab attention.');
    else if (n.l >= 4) say('A long note. Nice place for a word to ring out.');
    else if (state.chatter % 5 === 0 && prev && Math.abs(prev.p - n.p) === 1) say('Stepping to a neighboring row sounds smooth and easy to sing.');
  }
  function say(t) { guide.say(t); }

  function renderAfterEdit() {
    renderShape();
    renderSectionBar();
    renderContext();
    renderGrid();
    renderSelTools();
    renderTransport();
    app.renderRoomNav('melody', shell.nav);
    app.refreshProps(shell, 'melody');
  }

  function renderSelTools() {
    var el = UI.clear(refs.selTools);
    var n = selected();
    if (state.demo) { el.appendChild(h('p', { class: 'muted small' }, 'This is a demonstration. Use it as a starting point, or go back to your own melody.')); return; }
    if (!n) {
      el.appendChild(h('p', { class: 'hint' }, 'Tap an empty square to add a note, or drag sideways from it to draw a longer one. Tap a note to select it and change it.'));
      // Shown until this section has a note; hidden on touch-only screens (see style.css).
      if (!M.countNotes(song().melody[state.section])) el.appendChild(h('p', { class: 'hint kbd-hint small' }, 'With a keyboard: arrow keys move around the grid and Enter adds a note. On a selected note, arrow keys move it, + and − change its length, and Delete removes it.'));
      return;
    }
    el.appendChild(h('p', { class: 'sel-label' }, h('strong', null, 'Selected: ' + M.degreeName(n.p)), ' · ' + lengthName(n.l) + ' · on ' + stepName(n.s)));
    var b = function (label, aria, fn, test) { return h('button', { type: 'button', class: 'btn btn-small', 'aria-label': aria, 'data-test': test, onclick: fn }, label); };
    el.appendChild(h('div', { class: 'sel-buttons' },
      b('▲ Higher', 'Make the note higher', function () { pitch(1); }, 'note-up'),
      b('▼ Lower', 'Make the note lower', function () { pitch(-1); }, 'note-down'),
      b('◀ Earlier', 'Move the note earlier', function () { move(-1); }, 'note-left'),
      b('Later ▶', 'Move the note later', function () { move(1); }, 'note-right'),
      b('Shorter', 'Make the note shorter', function () { resize(-1); }, 'note-shorter'),
      b('Longer', 'Make the note longer', function () { resize(1); }, 'note-longer'),
      h('button', { type: 'button', class: 'btn btn-small btn-danger-ghost', 'data-test': 'note-delete', onclick: del }, 'Delete'),
      b('Done', 'Deselect the note', function () { state.sel = null; renderAfterEdit(); }, 'note-done')));
  }

  /* ---------------- Playback ---------------- */
  /* A redraw while the song plays must not take the keyboard away from the button in use. */
  function keepFocus(draw) {
    var on = document.activeElement, box = on && [refs.transport, refs.tools].filter(function (b) { return b.contains(on); })[0];
    var at = box ? Array.prototype.indexOf.call(box.querySelectorAll('button, input'), on) : -1, size = box ? box.querySelectorAll('button, input').length : 0;
    draw();
    if (!box) return;
    // "Copy bar" is not there on bar 1, so count from the end when the number of buttons changed
    var all = box.querySelectorAll('button, input'), next = all[at + (all.length - size)] || all[at];
    if (next && !next.disabled) next.focus({ preventScroll: true });
  }
  function renderTransport() {
    var el = UI.clear(refs.transport);
    var chordsReady = hasChords();
    var isPlaying = !!state.playing;
    el.appendChild(h('button', { type: 'button', class: 'btn btn-play', 'data-test': 'play-bar', onclick: function () { play('bar'); } }, UI.icon('play'), ' Play bar ' + (state.bar + 1)));
    el.appendChild(h('button', { type: 'button', class: 'btn btn-play', 'data-test': 'play-melody', onclick: function () { play('section'); } }, UI.icon('play'), state.demo ? ' Play example' : ' Play ' + state.section + ' melody'));
    el.appendChild(h('button', { type: 'button', class: 'btn', 'data-test': 'stop', disabled: !isPlaying, onclick: function () { A.stop(); } }, UI.icon('stop'), ' Stop'));
    var cb = h('input', { type: 'checkbox', id: 'with-chords', checked: state.withChords && chordsReady, disabled: !chordsReady });
    cb.addEventListener('change', function () { state.withChords = cb.checked; });
    el.appendChild(h('label', { class: 'check' + (chordsReady ? '' : ' disabled'), for: 'with-chords' }, cb, chordsReady ? ' With chords' : ' With chords (none yet; a soft beat click plays instead)'));
    var loop = h('input', { type: 'checkbox', id: 'loop-on', checked: state.loop });
    loop.addEventListener('change', function () { state.loop = loop.checked; });
    el.appendChild(h('label', { class: 'check', for: 'loop-on' }, loop, ' Loop'));
    var wordsCb = h('input', { type: 'checkbox', id: 'words-on', checked: state.showWords });
    wordsCb.addEventListener('change', function () { state.showWords = wordsCb.checked; renderGrid(); });
    el.appendChild(h('label', { class: 'check', for: 'words-on' }, wordsCb, ' Words on notes'));
    var tools = UI.clear(refs.tools);
    if (state.demo) return;
    app.historyButtons().forEach(function (b) { tools.appendChild(b); });
    if (state.bar > 0) tools.appendChild(h('button', { type: 'button', class: 'btn btn-small', onclick: function () {
      var src = M.cloneBar(bars()[state.bar - 1]);
      if (!src.length) { UI.toast('Bar ' + state.bar + ' is empty.'); return; }
      commitBar(src, 'Copy bar');
      state.sel = null;
      say('Copied bar ' + state.bar + '. Change a note or two and it becomes a variation.');
      renderAfterEdit();
    } }, 'Copy bar ' + state.bar + ' here'));
    tools.appendChild(h('button', { type: 'button', class: 'btn btn-small', disabled: !curBar().length, onclick: function () { commitBar([], 'Clear bar'); state.sel = null; renderAfterEdit(); } }, 'Clear this bar'));
    ['verse', 'chorus', 'bridge'].filter(function (o) { return o !== state.section; }).forEach(function (other) {
      tools.appendChild(h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'copy-' + other, disabled: !M.countNotes(song().melody[other]), onclick: function () {
        var go = function () {
          var sec = state.section;
          app.commit(function (s) { s.melody[sec] = s.melody[other].map(M.cloneBar); }, { undo: 'Copy ' + other + ' melody' });
          state.sel = null;
          say('Copied. Now change something so the ' + sec + ' has its own character, or keep it the same. Your call.');
          renderAfterEdit();
        };
        if (M.countNotes(song().melody[state.section])) UI.confirmBox('Replace this melody?', 'Your ' + state.section + ' melody will be replaced with the ' + other + ' melody. You can undo this.', 'Replace', go);
        else go();
      } }, 'Copy ' + other + ' melody here'));
    });
    var shift = function (d) {
      var moved = M.shiftMelody(bars(), d);
      if (!moved) { UI.toast(d > 0 ? 'A note is already on the top row.' : 'A note is already on the bottom row.'); return; }
      var sec = state.section;
      app.commit(function (s) { s.melody[sec] = moved; }, { undo: d > 0 ? 'Move melody higher' : 'Move melody lower' });
      renderAfterEdit();
    };
    var any = M.countNotes(bars()) > 0;
    tools.appendChild(h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'shift-up', disabled: !any, onclick: function () { shift(1); } }, 'Whole melody higher'));
    tools.appendChild(h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'shift-down', disabled: !any, onclick: function () { shift(-1); } }, 'Whole melody lower'));
  }

  /* Pip's sketch: one note per syllable, built on the chords, as a starting point. */
  function sketch() {
    var sec = state.section, s = song();
    var syl = syllablesFor(sec);
    var go = function () {
      state.seed = (state.seed * 7 + 13) % 100003 || 1;
      var bars2 = M.sketchMelody(syl, s.chords[sec], { seed: state.seed + Date.now() % 997, center: CENTER[sec], defaultNotes: 4 });
      app.commit(function (x) { x.melody[sec] = bars2; x.stats.sketched = true; }, { undo: "Pip's sketch" });
      state.sel = null; state.bar = 0;
      var hasWords = syl.some(Boolean);
      say((hasWords ? 'I gave each syllable a note' : 'No words yet, so I made a four-note phrase per bar') +
        (s.chords[sec].some(Boolean) ? ' and leaned on your chord notes.' : '.') + ' Press play, then change anything that does not feel like you.');
      renderAfterEdit();
      play('section');
    };
    if (M.countNotes(s.melody[sec])) UI.confirmBox('Replace with a sketch?', "Pip's sketch replaces your current " + sec + ' melody. You can undo it.', 'Sketch it', go);
    else go();
  }

  function play(scope) {
    var demo = state.demo;
    var useChords = state.withChords && hasChords();
    var seg = {
      type: demo ? 'verse1' : sectionType(),
      bars: scope === 'bar' ? [state.bar, state.bar + 1] : [0, 4],
      melody: demo ? M.EXAMPLE.melody : undefined,
      chords: demo ? M.EXAMPLE.chords : undefined,
      chordsOn: demo ? true : useChords, bassOn: demo ? true : useChords, drumsOn: false,
      clicks: !(demo || useChords)
    };
    var rendered = M.render(song(), [seg], demo ? { chords: 'piano', lead: song().sound.lead } : null);
    A.stop();
    state.playing = scope;
    A.play(rendered, {
      tempo: song().tempo,
      onProgress: function (beat) {
        var loc = M.locate(rendered, beat);
        if (!loc) return;
        if (loc.bar !== state.bar && scope === 'section' && !drag.active) {
          state.bar = loc.bar;
          state.sel = null;
          state.playBar = loc.bar; state.playStep = loc.step;
          renderSectionBar(); renderContext(); renderGrid(); renderSelTools();
          keepFocus(renderTransport); // its buttons name the bar on screen and act on it
          return;
        }
        if (loc.step !== state.playStep || loc.bar !== state.playBar) {
          state.playStep = loc.step; state.playBar = loc.bar;
          updatePlayhead();
        }
      },
      onEnd: function (info) {
        state.playing = null; state.playStep = -1; state.playBar = -1;
        if (!(refs && refs.roll && document.body.contains(refs.roll))) return;
        if (state.loop && !info.stopped) { play(scope); return; }
        updatePlayhead(); renderTransport(); renderSectionBar();
      }
    });
    renderTransport();
  }

  /* ---------------- Pip's example ---------------- */
  function renderExample() {
    var el = UI.clear(refs.example);
    if (!state.demo) {
      el.appendChild(h('h2', { class: 'panel-title' }, "Pip's sketch"));
      el.appendChild(h('p', null, 'Let me sketch a ' + state.section + ' melody that fits your words: one note per syllable, built on your chords if you have chosen them. Then you shape it.'));
      el.appendChild(h('button', { type: 'button', class: 'btn btn-primary', 'data-test': 'sketch', onclick: sketch }, 'Sketch from my words'));
      el.appendChild(h('hr', { class: 'soft-rule' }));
    }
    el.appendChild(h('h2', { class: 'panel-title' }, "Pip's example"));
    if (!state.demo) {
      el.appendChild(h('p', null, 'New to melodies? Hear a short example and watch how the grid works: rows are pitches, columns are half-beats, and wider blocks last longer.'));
      el.appendChild(h('button', { type: 'button', class: 'btn btn-primary', 'data-test': 'demo-open', onclick: function () {
        A.stop();
        state.demo = true; state.sel = null; state.bar = 0;
        say('Here is my little tune. Watch each note light up as it plays. Wider blocks hold longer.');
        renderAll();
        play('section');
      } }, UI.icon('play'), " Hear Pip's example"));
      return;
    }
    el.appendChild(h('p', null, 'This example plays over four chords (C, F, A minor and G when the song is in C). You can use it as a starting point and change it, or go back to your own melody.'));
    el.appendChild(h('div', { class: 'stack' },
      h('button', { type: 'button', class: 'btn btn-play', onclick: function () { play('section'); } }, UI.icon('play'), ' Play it again'),
      h('button', { type: 'button', class: 'btn', 'data-test': 'demo-use', onclick: function () {
        var go = function () {
          var sec = state.section;
          A.stop();
          app.commit(function (s) { s.melody[sec] = M.EXAMPLE.melody.map(M.cloneBar); }, { undo: "Use Pip's example" });
          state.demo = false;
          say('It is yours now. Change a few notes, lengths or bars to make it your own.');
          renderAll();
          app.renderRoomNav('melody', shell.nav);
          app.refreshProps(shell, 'melody');
        };
        if (M.countNotes(song().melody[state.section])) UI.confirmBox('Use the example?', 'This replaces your current ' + state.section + ' melody. You can undo it.', 'Use example', go);
        else go();
      } }, 'Use it as my ' + state.section + ' starting point'),
      h('button', { type: 'button', class: 'btn btn-ghost', 'data-test': 'demo-close', onclick: function () { A.stop(); state.demo = false; state.bar = 0; renderAll(); } }, 'Back to my melody')));
  }

  /* What the melody's shape is doing, described (never graded). */
  var CONTOUR_TEXT = {
    rising: 'It climbs overall, ending higher than it starts. Rising lines can feel hopeful or building.',
    falling: 'It drifts downward overall. Falling lines can feel settled, tired or conclusive.',
    arch: 'It rises to a peak in the middle and comes back down, like a rainbow. Arches are one of the most common melody shapes.',
    valley: 'It dips in the middle and climbs back up.',
    level: 'It stays around the same height, more like speech or a chant.'
  };
  function renderShape() {
    var el = UI.clear(refs.shape);
    var b = bars(), sh = M.melodyShape(b);
    el.appendChild(h('h2', { class: 'panel-title' }, 'Melody shape' + (state.demo ? ' (example)' : '')));
    if (!sh.count) { el.appendChild(h('p', { class: 'muted small' }, 'Add a few notes and I will describe the shape your melody makes.')); return; }
    var W = 320, H = 90, total = M.STEPS_PER_BAR * 4;
    var y = function (p) { return H - 10 - p / (M.ROWS - 1) * (H - 20); };
    var segs = sh.points.map(function (pt) {
      var x1 = pt.t / total * W, x2 = (pt.t + pt.l) / total * W;
      return '<line x1="' + x1.toFixed(1) + '" y1="' + y(pt.p).toFixed(1) + '" x2="' + (x2 - 1).toFixed(1) + '" y2="' + y(pt.p).toFixed(1) + '" stroke="' + M.degreeColor(pt.p) + '" stroke-width="7" stroke-linecap="round"/>';
    }).join('');
    var path = sh.points.map(function (pt, i) { return (i ? 'L' : 'M') + ((pt.t + pt.l / 2) / total * W).toFixed(1) + ' ' + y(pt.p).toFixed(1); }).join(' ');
    var bars3 = [1, 2, 3].map(function (k) { return '<line x1="' + (k * W / 4) + '" y1="0" x2="' + (k * W / 4) + '" y2="' + H + '" stroke="#2b2140" stroke-opacity=".15" stroke-dasharray="3 3"/>'; }).join('');
    el.appendChild(h('div', { class: 'shape-plot', html: '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' + bars3 +
      '<path d="' + path + '" fill="none" stroke="#2b2140" stroke-opacity=".35" stroke-width="2" vector-effect="non-scaling-stroke"/>' + segs + '</svg>' }));
    var steps = Math.round(sh.stepShare * 100), skips = Math.round(sh.skipShare * 100);
    el.appendChild(h('ul', { class: 'shape-facts' },
      h('li', null, CONTOUR_TEXT[sh.contour]),
      h('li', null, 'It spans ' + sh.range + ' row' + (sh.range === 1 ? '' : 's') + ', from ' + M.degreeName(sh.low.p) + ' up to ' + M.degreeName(sh.high.p) + (sh.range > 8 ? ', a wide range to sing.' : sh.range <= 4 ? ', a narrow, easy-to-sing range.' : '.')),
      h('li', null, sh.count > 1 ? (steps + '% of the moves go to a neighboring row' + (skips ? ', ' + skips + '% skip one row' : '') + (sh.leaps ? ', with ' + sh.leaps + ' bigger leap' + (sh.leaps === 1 ? '' : 's') : '') + (sh.repeats ? ' and ' + sh.repeats + ' repeated note' + (sh.repeats === 1 ? '' : 's') : '') + '.') : 'One note so far.'),
      h('li', null, 'The highest point lands in bar ' + (sh.high.bar + 1) + '.')));
  }

  function renderChallenges() { UI.clear(refs.challenges); refs.challenges.appendChild(app.challengeList('melody')); }
  function onStamps() { if (refs) renderChallenges(); }

  SWH.Rooms.melody = { mount: mount, unmount: unmount, onStamps: onStamps };
})();
