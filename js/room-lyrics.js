/* Songwriting House — Lyric Workshop (Quill's Library). */
(function () {
  'use strict';
  var SWH = window.SWH, L = SWH.Lyrics, A = SWH.Audio, UI = SWH.UI, h = UI.h;
  SWH.Rooms = SWH.Rooms || {};

  var SECTIONS = [
    { key: 'verse1', label: 'Verse 1', intro: 'Verses tell the story: places, details, what happened. Verse 1 sets the scene.' },
    { key: 'chorus', label: 'Chorus', intro: 'The chorus holds your big idea. It comes back more than once, so write something you would want to sing again.' },
    { key: 'verse2', label: 'Verse 2', intro: 'Optional. Verse 2 moves the story forward on the same melody and chords as verse 1. The count after each line (like 7 / 8 syl) compares it with the matching verse 1 line, since lines of similar length fit the same tune.' },
    { key: 'bridge', label: 'Bridge', intro: 'Optional. The bridge happens once, usually before the last chorus. New angle, new words, and later its own melody and chords.' },
    { key: 'verse3', label: 'Verse 3', intro: 'Optional. A third verse for a longer story. Same melody and chords as the other verses.' }
  ];
  var TIPS = [
    'Rhyme is optional. Plenty of songs barely rhyme at all. Trust your ear.',
    'Specific details paint pictures. "Her blue bicycle" shows more than "her stuff."',
    'Try saying a line out loud. If it feels natural to say, it often feels natural to sing.',
    'Stuck? Tap a spark word and it drops into the line you were writing.',
    'Short lines and long lines both work. Mixing them changes the rhythm.',
    'Each line becomes one bar of music later, about two or three seconds long.'
  ];

  var SCRAPS_MAX = 30; // as many as a saved song keeps (store.js)
  var state = { section: 'verse1', focus: { key: 'verse1', i: 0 }, rhythmOpen: null, spark: 0, choosingTopic: false };
  var app, shell, guide, refs, lastSel = null, playing = null, rhymeNoteTimer = null, lastRhymeNote = '';
  // Typing makes one undo step per burst: a new step starts on another line or after a short pause.
  var typing = null;
  function typingUndo(key, i, label) {
    var now = Date.now(), same = typing && typing.key === key && typing.i === i && now - typing.at < 1500;
    typing = { key: key, i: i, at: now };
    return same ? null : 'Edit ' + label + ' line ' + (i + 1);
  }
  function renderHist() {
    if (!refs || !refs.hist) return;
    UI.clear(refs.hist);
    app.historyButtons().forEach(function (b) { refs.hist.appendChild(b); });
  }
  function announceRhymes(text) {
    clearTimeout(rhymeNoteTimer);
    rhymeNoteTimer = setTimeout(function () {
      if (!refs || !refs.rhymeLive || text === lastRhymeNote) return;
      lastRhymeNote = text;
      refs.rhymeLive.textContent = text;
    }, 800);
  }

  function song() { return app.song; }
  function topic() { return L.TOPICS.filter(function (t) { return t.id === song().topic; })[0] || null; }

  function mount(container, a) {
    app = a;
    typing = null;
    var s = song();
    state.choosingTopic = !s.topic;
    guide = UI.guide('quill', { tips: TIPS });
    guide.say(s.topic ? 'Welcome back to the library. Your pages are right where you left them.' :
      "Hi, I'm Quill. Every song starts with something to say. Pick a topic below, or bring your own idea.");
    shell = app.roomShell('lyrics', guide);
    refs = {};
    var main = h('div', { class: 'room-main' });
    var aside = h('aside', { class: 'room-aside' });
    refs.topic = h('div', { class: 'panel topic-panel' });
    refs.write = h('div', { class: 'panel write-panel' });
    refs.rhyme = h('div', { class: 'panel rhyme-panel' });
    // The panel redraws on every keystroke, so screen readers hear only a short summary, once typing pauses.
    refs.rhymeLive = h('div', { class: 'sr-only', 'aria-live': 'polite' });
    lastRhymeNote = '';
    refs.scraps = h('div', { class: 'panel scraps-panel' });
    refs.challenges = h('div');
    main.appendChild(refs.topic);
    main.appendChild(refs.write);
    aside.appendChild(refs.rhyme);
    aside.appendChild(refs.rhymeLive);
    aside.appendChild(refs.scraps);
    aside.appendChild(refs.challenges);
    shell.body.appendChild(main);
    shell.body.appendChild(aside);
    container.appendChild(shell.el);
    renderTopic();
    renderWrite();
    renderRhyme();
    renderScraps();
    renderChallenges();
    app.renderRoomNav('lyrics', shell.nav);
  }

  function unmount() { A.stop(); UI.stopSpeaking(); playing = null; clearTimeout(rhymeNoteTimer); }

  /* ---------------- Topic & sparks ---------------- */
  function renderTopic() {
    var el = UI.clear(refs.topic), s = song(), t = topic();
    if (state.choosingTopic || !t) {
      el.appendChild(h('h2', { class: 'panel-title' }, 'What is your song about?'));
      el.appendChild(h('p', { class: 'muted' }, 'Pick a starting topic. You can change it anytime.'));
      var grid = h('div', { class: 'topic-grid' });
      L.TOPICS.forEach(function (tp) {
        grid.appendChild(h('button', {
          type: 'button', class: 'topic-card' + (tp.id === s.topic ? ' on' : ''), 'data-topic': tp.id, 'aria-pressed': tp.id === s.topic ? 'true' : 'false',
          onclick: function () {
            app.commit(function (x) { x.topic = tp.id; });
            state.choosingTopic = false;
            state.spark = 0;
            guide.say(tp.id === 'own' ? 'Your own idea. Tell me about it in a few words, then start writing.' :
              tp.name + '. Here is a spark question to get you going. Tap a spark word to drop it into a line.');
            renderTopic();
          }
        }, h('span', { class: 'topic-icon', 'aria-hidden': 'true' }, tp.icon), h('span', null, tp.name)));
      });
      el.appendChild(grid);
      return;
    }
    el.appendChild(h('div', { class: 'topic-chosen' },
      h('span', { class: 'topic-icon', 'aria-hidden': 'true' }, t.icon),
      h('div', null, h('p', { class: 'eyebrow' }, 'Topic'), h('h2', { class: 'panel-title' }, t.id === 'own' && s.topicText ? s.topicText : t.name)),
      h('button', { type: 'button', class: 'btn btn-small', onclick: function () { state.choosingTopic = true; renderTopic(); } }, 'Change')));
    if (t.id === 'own') {
      var inp = h('input', { type: 'text', class: 'text-input', maxlength: '120', value: s.topicText, placeholder: 'In a few words, what is it about?', 'aria-label': 'What your song is about' });
      inp.addEventListener('input', function () { app.commit(function (x) { x.topicText = inp.value; }); });
      el.appendChild(inp);
    }
    if (s.spark) el.appendChild(h('p', { class: 'spark-rule' }, h('strong', null, 'Song Spark challenge: '), s.spark));
    var spark = t.sparks[state.spark % t.sparks.length];
    el.appendChild(h('div', { class: 'spark' },
      h('p', { class: 'spark-q' }, h('span', { class: 'spark-label' }, 'Spark: '), spark),
      h('button', { type: 'button', class: 'btn btn-small', onclick: function () { state.spark++; renderTopic(); } }, 'Another spark')));
    var words = h('div', { class: 'chip-row', role: 'group', 'aria-label': 'Spark words' });
    t.words.forEach(function (w) {
      words.appendChild(h('button', { type: 'button', class: 'chip', onmousedown: keepSel, onclick: function () { insertWord(w); } }, w));
    });
    el.appendChild(h('p', { class: 'small muted' }, 'Spark words: tap one to add it to the line you are writing.'));
    el.appendChild(words);
  }

  function keepSel(e) { e.preventDefault(); }

  /* ---------------- Writing lines ---------------- */
  function renderWrite() {
    var el = UI.clear(refs.write), s = song();
    var tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Song sections' });
    SECTIONS.forEach(function (sec) {
      var filled = s.lyrics[sec.key].filter(function (l) { return l.trim(); }).length;
      var on = sec.key === state.section;
      tabs.appendChild(h('button', {
        type: 'button', role: 'tab', 'aria-selected': on ? 'true' : 'false', class: 'tab' + (on ? ' on' : ''), 'data-section': sec.key,
        'aria-controls': on ? 'lyric-lines' : null,
        onclick: function () { state.section = sec.key; state.rhythmOpen = null; state.focus = { key: sec.key, i: 0 }; renderWrite(); renderRhyme(); }
      }, sec.label, h('span', { class: 'tab-count' + (filled ? ' some' : '') }, filled + '/4')));
    });
    el.appendChild(UI.rovingKeys(tabs, 'data-section'));
    var sec = SECTIONS.filter(function (x) { return x.key === state.section; })[0];
    refs.hist = h('span', { class: 'row lyric-hist' });
    el.appendChild(h('div', { class: 'section-head' }, h('p', { class: 'section-intro' }, sec.intro), refs.hist,
      UI.canSpeak() ? h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'speak', onclick: function () {
        var said = UI.speak(song().lyrics[sec.key], function () { /* finished */ });
        if (!said) { UI.toast('Write a line first, then I can read it to you.'); return; }
        app.commit(function (x) { x.stats.spoken = true; });
        guide.say('Listen for words that trip you up when spoken. Those often trip up singers too.');
      } }, UI.icon('speak'), ' Read it aloud') : null));
    refs.scheme = h('div', { class: 'scheme' });
    el.appendChild(refs.scheme);
    refs.lines = [];
    var list = h('div', { class: 'lines', id: 'lyric-lines', role: 'tabpanel', 'aria-label': sec.label + ' lyrics' });
    for (var i = 0; i < 4; i++) list.appendChild(lineRow(sec, i));
    el.appendChild(list);
    updateScheme();
    renderHist();
  }

  function lineRow(sec, i) {
    var s = song();
    var id = 'line-' + sec.key + '-' + i;
    var input = h('input', {
      type: 'text', id: id, class: 'line-input', maxlength: '90', autocomplete: 'off', autocapitalize: 'sentences', spellcheck: 'true',
      value: s.lyrics[sec.key][i], placeholder: L.PLACEHOLDERS[sec.key][i], 'data-line': i
    });
    var syl = h('span', { class: 'syl' });
    var tag = h('span', { class: 'rhyme-tag' });
    var rhythmBtn = h('button', { type: 'button', class: 'btn-mini', 'aria-expanded': state.rhythmOpen === i ? 'true' : 'false', onclick: function () {
      state.rhythmOpen = state.rhythmOpen === i ? null : i;
      A.stop();
      renderWrite();
    } }, 'Rhythm');
    var scrapBtn = h('button', { type: 'button', class: 'btn-mini', 'aria-label': 'Move line ' + (i + 1) + ' to scrap paper', onclick: function () {
      var text = song().lyrics[sec.key][i];
      if (!text.trim()) { UI.toast('That line is empty.'); return; }
      if (song().scraps.length >= SCRAPS_MAX) { UI.toast('The scrap paper is full (' + SCRAPS_MAX + '). Use or throw away a scrap first.', 'warn'); return; }
      typing = null;
      app.commit(function (x) { x.scraps.unshift(text); x.lyrics[sec.key][i] = ''; }, { undo: 'Move line to scrap paper' });
      guide.say('Moved to scrap paper. It is unsaved until the next save goes through — if saving is not working, download a backup from the Studio to keep it.');
      renderWrite(); renderScraps(); afterChange();
    } }, 'Scrap');
    var row = h('div', { class: 'line-row' + (state.rhythmOpen === i ? ' open' : '') },
      h('label', { class: 'line-label', for: id }, 'Line ' + (i + 1)),
      h('div', { class: 'line-field' }, input, h('div', { class: 'line-meta' }, syl, tag, rhythmBtn, scrapBtn)));
    var rhythm = h('div', { class: 'rhythm-strip' });
    if (state.rhythmOpen === i) row.appendChild(rhythm);
    refs.lines[i] = { input: input, syl: syl, tag: tag, rhythm: rhythm };
    var track = function () { lastSel = { input: input, key: sec.key, i: i, start: input.selectionStart, end: input.selectionEnd }; };
    input.addEventListener('focus', function () { state.focus = { key: sec.key, i: i }; track(); renderRhyme(); });
    ['keyup', 'click', 'select'].forEach(function (ev) { input.addEventListener(ev, track); });
    input.addEventListener('blur', track);
    input.addEventListener('input', function () {
      track();
      var v = input.value.slice(0, 90);
      app.commit(function (x) { x.lyrics[sec.key][i] = v; }, { undo: typingUndo(sec.key, i, sec.label) });
      updateLine(i);
      updateScheme();
      updateTabCounts();
      renderRhyme();
      if (state.rhythmOpen === i) renderRhythm(i);
      afterChange();
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var next = refs.lines[i + 1];
        if (next) next.input.focus();
      }
    });
    setTimeout(function () { updateLine(i); if (state.rhythmOpen === i) renderRhythm(i); }, 0);
    return row;
  }

  /* Screen readers ignore aria-label on a plain span, so give labelled spans role="img". */
  function spanLabel(el, label) {
    if (label) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', label); }
    else { el.removeAttribute('role'); el.removeAttribute('aria-label'); }
  }
  function updateLine(i) {
    var r = refs.lines[i];
    if (!r) return;
    var text = song().lyrics[state.section][i];
    var n = L.countLineSyllables(text);
    var shared = state.section === 'verse2' || state.section === 'verse3';
    var ref = shared ? L.countLineSyllables(song().lyrics.verse1[i]) : 0;
    if (shared && ref) {
      // Every verse sings the same melody, so a line that matches verse 1 fits the tune as written.
      r.syl.textContent = (n ? '\u2248' + n : '\u2013') + ' / ' + ref + ' syl';
      r.syl.className = 'syl syl-ref' + (n && Math.abs(n - ref) <= 1 ? ' syl-match' : '');
      spanLabel(r.syl, (n ? 'about ' + n : 'no') + ' syllables; verse 1 line ' + (i + 1) + ' has about ' + ref);
      r.syl.title = 'Verse 1, line ' + (i + 1) + ' has about ' + ref + ' syllables. Lines close to that fit the same tune.';
      return;
    }
    r.syl.className = 'syl';
    r.syl.textContent = n ? '\u2248' + n + ' syl' : '';
    spanLabel(r.syl, n ? 'about ' + n + ' syllables' : '');
  }

  function updateTabCounts() {
    var s = song();
    refs.write.querySelectorAll('.tab').forEach(function (t) {
      var k = t.getAttribute('data-section');
      var filled = s.lyrics[k].filter(function (l) { return l.trim(); }).length;
      var c = t.querySelector('.tab-count');
      c.textContent = filled + '/4';
      c.className = 'tab-count' + (filled ? ' some' : '');
    });
  }

  var TAG_COLORS = { A: '#ff8f6b', B: '#7fb7ff', C: '#3ddc97', D: '#b57bff' };
  function updateScheme() {
    var lines = song().lyrics[state.section];
    var sch = L.rhymeScheme(lines);
    sch.letters.forEach(function (L1, i) {
      var r = refs.lines[i];
      if (!r) return;
      r.tag.textContent = L1 && sch.rhymed[i] ? L1 : '';
      r.tag.style.background = L1 && sch.rhymed[i] ? TAG_COLORS[L1] || '#ddd' : 'transparent';
      spanLabel(r.tag, L1 && sch.rhymed[i] ? 'rhyme group ' + L1 : '');
    });
    var el = UI.clear(refs.scheme);
    var filled = lines.filter(function (l) { return l.trim(); }).length;
    if (filled < 2) { el.appendChild(h('span', { class: 'muted small' }, 'Rhyme map: write two or more lines to see which endings rhyme.')); return; }
    var pattern = sch.letters.map(function (x, i) { return x ? (sch.rhymed[i] ? x : '–') : '·'; }).join(' ');
    el.appendChild(h('span', { class: 'small' }, h('strong', null, 'Rhyme map: '), pattern, ' '));
    el.appendChild(h('span', { class: 'muted small' }, sch.anyRhyme ? 'Matching letters end with similar sounds.' : 'No rhymes here, and that is completely fine.'));
  }

  /* ---------------- Rhythm strip ---------------- */
  function renderRhythm(i) {
    var r = refs.lines[i];
    if (!r) return;
    var el = UI.clear(r.rhythm);
    var text = song().lyrics[state.section][i];
    var chunks = L.syllableChunks(text);
    if (!chunks.length) { el.appendChild(h('p', { class: 'muted small' }, 'Type a line to see how its syllables fit into a bar of music.')); return; }
    var bars = Math.min(2, Math.max(1, Math.ceil(chunks.length / 8)));
    var boxes = h('div', { class: 'rbox-row', style: { '--cols': bars * 8 } });
    for (var k = 0; k < bars * 8; k++) {
      var c = chunks[k];
      boxes.appendChild(h('span', { class: 'rbox' + (k % 2 === 0 ? ' beat' : '') + (k === 8 ? ' bar2' : '') + (c ? ' filled' : ''), 'data-k': k }, c ? c.text : ''));
    }
    el.appendChild(h('p', { class: 'small' }, 'Each box is half a beat. ' + (chunks.length <= 8 ?
      'This line fits in one bar with ' + (8 - chunks.length) + ' box' + (8 - chunks.length === 1 ? '' : 'es') + ' to spare.' :
      'This line is roomy: it can be sung quickly or stretched across two bars. Both are fine.') + (chunks.length > 16 ? ' (Showing the first 16 syllables.)' : '')));
    el.appendChild(boxes);
    el.appendChild(h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'rhythm-play', onclick: function () { playRhythm(i, chunks.length, bars); } }, UI.icon('play'), ' Hear the rhythm'),
      h('span', { class: 'muted small' }, 'Singers stretch and squeeze syllables. This just shows how much fits.')));
  }

  function playRhythm(i, n, bars) {
    var events = [];
    for (var k = 0; k < Math.min(n, bars * 8); k++) events.push({ kind: 'tick', beat: k * 0.5 });
    for (var b = 0; b < bars * 4; b++) events.push({ kind: 'click', beat: b, accent: b % 4 === 0 });
    var r = refs.lines[i];
    playing = A.play({ events: events, segments: [], totalBeats: bars * 4, sound: {} }, {
      tempo: song().tempo,
      onProgress: function (beat) {
        var k = Math.floor(beat / 0.5);
        r.rhythm.querySelectorAll('.rbox').forEach(function (el) { el.classList.toggle('now', Number(el.getAttribute('data-k')) === k); });
      },
      onEnd: function () { r.rhythm.querySelectorAll('.rbox').forEach(function (el) { el.classList.remove('now'); }); }
    });
  }

  /* ---------------- Inserting words ---------------- */
  function insertWord(word) {
    var sel = lastSel && document.body.contains(lastSel.input) ? lastSel : null;
    var input = sel ? sel.input : null;
    if (!input) {
      var lines = refs.lines.map(function (r) { return r.input; });
      input = lines.filter(function (x) { return !x.value.trim(); })[0] || lines[0];
    }
    var v = input.value;
    var start = sel && sel.start != null ? sel.start : v.length, end = sel && sel.end != null ? sel.end : start;
    var before = v.slice(0, start), after = v.slice(end);
    var pre = before && !/\s$/.test(before) ? ' ' : '';
    var post = after && !/^[\s.,!?]/.test(after) ? ' ' : '';
    var nv = before + pre + word + post + after;
    if (nv.length > 90) { UI.toast('No room for that word on this line.', 'warn'); return; }
    typing = null; // an added word is its own undo step
    input.value = nv;
    var pos = (before + pre + word).length;
    input.focus();
    try { input.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ---------------- Rhyme helper ---------------- */
  function renderRhyme() {
    var el = UI.clear(refs.rhyme);
    el.appendChild(h('h2', { class: 'panel-title' }, 'Rhyme helper'));
    var f = state.focus && state.focus.key === state.section ? state.focus : { key: state.section, i: 0 };
    var lines = song().lyrics[f.key];
    var word = L.lastWord(lines[f.i]);
    var basis = 'the end of line ' + (f.i + 1);
    if (!word && f.i > 0) { word = L.lastWord(lines[f.i - 1]); basis = 'line ' + f.i + ', so line ' + (f.i + 1) + ' could answer it'; }
    if (!word) {
      el.appendChild(h('p', { class: 'muted' }, 'Type a line, and I will look for words that rhyme with its last word.'));
      el.appendChild(h('p', { class: 'small muted' }, 'Rhyming is a tool, not a rule.'));
      announceRhymes('');
      return;
    }
    var res = L.rhymesWith(word);
    el.appendChild(h('p', null, 'Rhymes for ', h('strong', null, '“' + word + '”'), h('span', { class: 'muted small' }, ' (from ' + basis + ')')));
    if (!res.perfect.length && !res.near.length) {
      el.appendChild(h('p', { class: 'muted' }, 'I do not know rhymes for that one yet. Try saying it out loud and listing words with the same ending sound.'));
      announceRhymes('No rhymes found for ' + word + '.');
      return;
    }
    var nR = res.perfect.length + res.near.length;
    announceRhymes(nR + ' rhyme' + (nR === 1 ? '' : 's') + ' for ' + word + '.');
    var chips = function (list) {
      var row = h('div', { class: 'chip-row' });
      list.forEach(function (w) { row.appendChild(h('button', { type: 'button', class: 'chip', onmousedown: keepSel, onclick: function () { insertWord(w); } }, w)); });
      return row;
    };
    if (res.perfect.length) { el.appendChild(h('p', { class: 'small' }, 'Same sound:')); el.appendChild(chips(res.perfect)); }
    if (res.near.length) { el.appendChild(h('p', { class: 'small' }, 'Close enough (slant rhymes):')); el.appendChild(chips(res.near)); }
    el.appendChild(h('p', { class: 'small muted' }, "Quill's ear is approximate. Trust your own."));
  }

  /* ---------------- Scrap paper ---------------- */
  function renderScraps() {
    var el = UI.clear(refs.scraps), s = song();
    el.appendChild(h('h2', { class: 'panel-title' }, 'Scrap paper'));
    if (!s.scraps.length) {
      el.appendChild(h('p', { class: 'muted small' }, 'Use "Scrap" on a line to save it here before you rewrite it. Old ideas stay safe.'));
      return;
    }
    var list = h('ul', { class: 'scrap-list' });
    s.scraps.forEach(function (text, idx) {
      list.appendChild(h('li', null, h('span', { class: 'scrap-text' }, text),
        h('button', { type: 'button', class: 'btn-mini', 'aria-label': 'Use this scrap in a line', onclick: function () { useScrap(idx); } }, 'Use'),
        h('button', { type: 'button', class: 'btn-mini', 'aria-label': 'Throw this scrap away', onclick: function () {
          typing = null;
          app.commit(function (x) { x.scraps.splice(idx, 1); }, { undo: 'Throw away a scrap' });
          renderScraps();
          renderHist();
        } }, '✕')));
    });
    el.appendChild(list);
  }

  function useScrap(idx) {
    var s = song();
    var text = s.scraps[idx];
    var f = state.focus && state.focus.key === state.section ? state.focus : null;
    var key = state.section;
    var i = f ? f.i : s.lyrics[key].findIndex(function (l) { return !l.trim(); });
    if (i < 0) i = 0;
    typing = null;
    app.commit(function (x) {
      var old = x.lyrics[key][i];
      x.scraps.splice(idx, 1);
      if (old.trim()) x.scraps.unshift(old);
      x.lyrics[key][i] = text;
    }, { undo: 'Use a scrap' });
    guide.say('Back on the page in line ' + (i + 1) + '.');
    renderWrite(); renderScraps(); renderRhyme(); afterChange();
  }

  /* ---------------- Misc ---------------- */
  function renderChallenges() {
    UI.clear(refs.challenges);
    refs.challenges.appendChild(app.challengeList('lyrics'));
  }
  function afterChange() {
    renderHist();
    app.renderRoomNav('lyrics', shell.nav);
    app.refreshProps(shell, 'lyrics');
  }
  function onStamps() { renderChallenges(); }

  SWH.Rooms.lyrics = { mount: mount, unmount: unmount, onStamps: onStamps };
})();
