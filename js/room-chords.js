/* Songwriting House — Chord Builder (Bramble's Kitchen). */
(function () {
  'use strict';
  var SWH = window.SWH, M = SWH.Music, A = SWH.Audio, UI = SWH.UI, h = UI.h;
  SWH.Rooms = SWH.Rooms || {};

  var POTS = [{ key: 'verse', label: 'Verse chords', type: 'verse1' }, { key: 'chorus', label: 'Chorus chords', type: 'chorus' },
    { key: 'bridge', label: 'Bridge chords', type: 'bridge', optional: true }];
  var POT_NAMES = { verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge' };
  /* Tips that name chords are built for the song's key each time the room opens. */
  function tips(key) {
    return [
      'Every chord in the pantry fits your song\'s key (' + M.keyLabel(key) + '), except the spice jars. Those are borrowed from outside it, so use them for a surprise.',
      'Try ending a progression on ' + M.chordDisplay('G', key) + ' and then on ' + M.chordDisplay('C', key) + '. One feels like a question, the other like an answer.'
    ].concat(TIPS);
  }
  var TIPS = [
    'Minor chords are not sad by rule. They just add shade. How it feels is up to your ears.',
    'Giving the chorus different chords from the verse makes it stand out when it arrives.',
    'The spice jars step outside the key. Use them for a surprise.',
    'After any change, the taste test lets you hear before and after.'
  ];

  var state = { sel: { key: 'verse', i: 0 }, withMelody: true, compare: null, playing: null, playKey: null, playBar: -1 };
  var app, shell, guide, refs;
  function song() { return app.song; }

  function mount(container, a) {
    app = a;
    state.compare = null;
    state.playing = null;
    var s = song();
    var firstEmpty = findEmpty();
    state.sel = firstEmpty || { key: 'verse', i: 0 };
    guide = UI.guide('bramble', { tips: tips(s.key) });
    guide.say(firstEmpty && !s.chords.verse.some(Boolean) ? "Welcome to the kitchen! I'm Bramble. Chords are the flavor under your melody. Tap a jar to taste it. If a slot is selected, the chord goes in." :
      'Back for seconds? Pick a slot, then tap a jar to swap the flavor.');
    shell = app.roomShell('chords', guide);
    refs = {};
    var main = h('div', { class: 'room-main' });
    var aside = h('aside', { class: 'room-aside' });
    refs.pots = h('div', { class: 'panel pots-panel' });
    refs.compare = h('div', { class: 'compare-wrap', 'aria-live': 'polite' });
    refs.pantry = h('div', { class: 'panel pantry-panel' });
    refs.recipes = h('div', { class: 'panel recipes-panel' });
    refs.challenges = h('div');
    main.appendChild(refs.pots);
    main.appendChild(refs.compare);
    main.appendChild(refs.pantry);
    aside.appendChild(refs.recipes);
    aside.appendChild(refs.challenges);
    shell.body.appendChild(main);
    shell.body.appendChild(aside);
    container.appendChild(shell.el);
    renderAll();
    app.renderRoomNav('chords', shell.nav);
  }
  function unmount() { A.stop(); state.playing = null; }

  function findEmpty() {
    var s = song();
    for (var p = 0; p < POTS.length; p++) for (var i = 0; i < 4; i++) if (!s.chords[POTS[p].key][i]) return { key: POTS[p].key, i: i };
    return null;
  }

  function renderAll() { renderPots(); renderCompare(); renderPantry(); renderRecipes(); renderChallenges(); updateMood(); }

  function updateMood() {
    var s = song();
    var b = M.brightness(s.chords.verse.concat(s.chords.chorus));
    var color = b >= 0.75 ? '#fff1a8' : b >= 0.5 ? '#ffd7a8' : b >= 0.25 ? '#e3c4ff' : '#b9b1ff';
    shell.el.style.setProperty('--mood-light', color);
  }

  /* ---------------- Pots (the progressions) ---------------- */
  function renderPots() {
    var el = UI.clear(refs.pots), s = song();
    el.appendChild(h('h2', { class: 'panel-title' }, 'Your chord pots'));
    el.appendChild(h('p', { class: 'muted small' }, 'Each slot is one bar, under one lyric line. Select a slot, then tap a jar below.'));
    var pots = h('div', { class: 'pots' });
    POTS.forEach(function (pot) {
      var slots = h('div', { class: 'slots', role: 'group', 'aria-label': pot.label });
      for (var i = 0; i < 4; i++) slots.appendChild(slotBtn(pot, i));
      pots.appendChild(h('div', { class: 'pot pot--' + pot.key },
        h('div', { class: 'pot-head' }, h('h3', null, pot.label, pot.optional ? h('span', { class: 'muted small' }, ' (optional)') : null),
          h('button', { type: 'button', class: 'btn btn-small btn-play', 'data-test': 'play-' + pot.key, disabled: !s.chords[pot.key].some(Boolean), onclick: function () { playPot([pot]); } }, UI.icon('play'), ' Play')),
        slots,
        h('p', { class: 'pot-mood' }, M.describeProgression(s.chords[pot.key]))));
    });
    el.appendChild(pots);
    var hasMel = M.countNotes(s.melody.verse) + M.countNotes(s.melody.chorus) > 0;
    var cb = h('input', { type: 'checkbox', id: 'with-melody', checked: state.withMelody && hasMel, disabled: !hasMel });
    cb.addEventListener('change', function () { state.withMelody = cb.checked; });
    el.appendChild(h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn btn-play', 'data-test': 'play-both', disabled: !(s.chords.verse.some(Boolean) || s.chords.chorus.some(Boolean)), onclick: function () { playPot(POTS.filter(function (p) { return song().chords[p.key].some(Boolean); })); } }, UI.icon('play'), ' Play all pots in order'),
      h('button', { type: 'button', class: 'btn', disabled: !state.playing, onclick: function () { A.stop(); } }, UI.icon('stop'), ' Stop'),
      h('label', { class: 'check', for: 'with-melody' }, cb, ' With my melody'),
      app.historyButtons()));
  }

  function slotBtn(pot, i) {
    var ch = song().chords[pot.key][i];
    var sel = state.sel && state.sel.key === pot.key && state.sel.i === i;
    var info = ch ? M.CHORDS[ch] : null;
    return h('button', {
      type: 'button', class: 'slot' + (sel ? ' selected' : '') + (ch ? ' filled' : '') + (state.playKey === pot.key && state.playBar === i ? ' playing' : ''),
      style: { '--cc': info ? info.color : '#ffffff' }, 'data-pot': pot.key, 'data-slot': i, 'aria-pressed': sel ? 'true' : 'false',
      'aria-label': pot.label + ', bar ' + (i + 1) + ': ' + (info ? M.chordLabel(ch) + ' (' + info.roman + '), ' + info.mood : 'empty') + (sel ? ', selected' : ''),
      onclick: function () {
        state.sel = { key: pot.key, i: i };
        if (ch) { A.previewChord(ch, song().sound.chords, song().key); guide.say(M.chordLabel(ch) + ': ' + info.feel); }
        renderPots();
      }
    }, h('span', { class: 'slot-bar' }, 'Bar ' + (i + 1)), h('span', { class: 'slot-chord' }, ch ? M.chordDisplay(ch) : '+'), h('span', { class: 'slot-mood' }, info ? info.mood : 'empty'));
  }

  /* ---------------- Pantry (the chord jars) ---------------- */
  function renderPantry() {
    var el = UI.clear(refs.pantry);
    el.appendChild(h('h2', { class: 'panel-title' }, 'The pantry'));
    var target = state.sel ? POT_NAMES[state.sel.key] + ' bar ' + (state.sel.i + 1) : 'no slot selected';
    el.appendChild(h('p', { class: 'muted small' }, 'Tap a jar to taste it. It goes into: ', h('strong', null, target), '. Key of ' + M.keyLabel(song().key) + '.'));
    var prev = state.sel && state.sel.i > 0 ? song().chords[state.sel.key][state.sel.i - 1] : null;
    var hints = prev ? M.NEXT[prev] || [] : [];
    if (hints.length) el.appendChild(h('p', { class: 'next-hint' }, h('strong', null, 'Often comes next: '), 'after ' + M.chordDisplay(prev) + ', writers often go to ' +
      hints.map(function (x) { return M.chordDisplay(x); }).join(', ').replace(/, ([^,]*)$/, ' or $1') + '. Marked with a dot below. Anything goes, though.'));
    var shelf = h('div', { class: 'jars' });
    M.CHORD_ORDER.forEach(function (name) {
      var c = M.CHORDS[name];
      shelf.appendChild(h('button', {
        type: 'button', class: 'jar' + (c.spice ? ' spice' : '') + (hints.indexOf(name) !== -1 ? ' suggested' : ''), style: { '--cc': c.color }, 'data-chord': name,
        'aria-label': M.chordLabel(name) + ', ' + c.mood + (c.spice ? ', spice jar' : '') + (state.sel ? '. Puts it in ' + target : ''),
        onclick: function () { useChord(name); }
      }, h('span', { class: 'jar-lid', 'aria-hidden': 'true' }), h('span', { class: 'jar-name' }, M.chordDisplay(name)), h('span', { class: 'jar-roman' }, c.roman), h('span', { class: 'jar-mood' }, c.mood), c.spice ? h('span', { class: 'jar-tag' }, 'spice') : null));
    });
    el.appendChild(shelf);
  }

  function useChord(name) {
    var c = M.CHORDS[name];
    A.previewChord(name, song().sound.chords, song().key);
    if (!state.sel) { guide.say(M.chordLabel(name) + ': ' + c.feel + ' Select a slot to use it.'); return; }
    var key = state.sel.key, i = state.sel.i;
    var before = song().chords[key].slice();
    if (before[i] === name) { guide.say(M.chordLabel(name) + ': ' + c.feel); return; }
    app.commit(function (s) { s.chords[key][i] = name; }, { undo: 'Set chord' });
    var after = song().chords[key].slice();
    state.compare = { key: key, before: before, after: after, label: (before[i] ? 'Bar ' + (i + 1) + ': ' + M.chordDisplay(before[i]) + ' → ' + M.chordDisplay(name) : 'Bar ' + (i + 1) + ': added ' + M.chordDisplay(name)) };
    guide.say(M.chordLabel(name) + ': ' + c.feel + (c.spice ? ' A bold choice from the spice rack.' : ''));
    var next = null;
    for (var k = i + 1; k < 4; k++) if (!song().chords[key][k]) { next = { key: key, i: k }; break; }
    if (!next) next = findEmpty();
    state.sel = next || state.sel;
    afterEdit();
  }

  function afterEdit() {
    renderPots(); renderCompare(); renderPantry(); updateMood();
    app.renderRoomNav('chords', shell.nav);
    app.refreshProps(shell, 'chords');
  }

  /* ---------------- Taste test (compare before/after) ---------------- */
  function renderCompare() {
    var el = UI.clear(refs.compare);
    var cmp = state.compare;
    if (!cmp) return;
    var chips = function (list) {
      return h('span', { class: 'chips' }, list.map(function (x) { return h('span', { class: 'chip-chord', style: { '--cc': x ? M.CHORDS[x].color : '#eee' } }, x ? M.chordDisplay(x) : '–'); }));
    };
    var potLabel = POT_NAMES[cmp.key];
    el.appendChild(h('div', { class: 'panel compare-panel' },
      h('h2', { class: 'panel-title' }, 'Taste test: ' + potLabel + ' chords'),
      h('p', { class: 'small' }, cmp.label, '. Hear both and keep the one you like.'),
      h('div', { class: 'compare-rows' },
        h('div', { class: 'compare-row' }, h('span', { class: 'compare-tag' }, 'Before'), chips(cmp.before),
          h('button', { type: 'button', class: 'btn btn-small btn-play', 'data-test': 'cmp-before', onclick: function () { playVersion(cmp.key, cmp.before); } }, UI.icon('play'), ' Before')),
        h('div', { class: 'compare-row' }, h('span', { class: 'compare-tag' }, 'After'), chips(cmp.after),
          h('button', { type: 'button', class: 'btn btn-small btn-play', 'data-test': 'cmp-after', onclick: function () { playVersion(cmp.key, cmp.after); } }, UI.icon('play'), ' After'))),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'cmp-keep-before', onclick: function () {
          var key = cmp.key, before = cmp.before.slice();
          app.commit(function (s) { s.chords[key] = before; }, { undo: 'Keep before' });
          state.compare = null;
          guide.say('Back to the earlier version.');
          afterEdit();
        } }, 'Keep before'),
        h('button', { type: 'button', class: 'btn btn-small btn-primary', 'data-test': 'cmp-keep-after', onclick: function () { state.compare = null; renderCompare(); } }, 'Keep after'))));
  }

  function playVersion(key, chords) {
    app.commit(function (s) { s.stats.compareUsed = true; });
    var hasMel = state.withMelody && M.countNotes(song().melody[key]) > 0;
    var type = key === 'verse' ? 'verse1' : key;
    var rendered = M.render(song(), [{ type: type, chords: chords, melodyOn: hasMel, drumsOn: false }]);
    startPlayback(rendered);
  }

  function playPot(pots) {
    var s = song();
    var plan = pots.map(function (p) {
      return { type: p.type, melodyOn: state.withMelody && M.countNotes(s.melody[p.key]) > 0, drumsOn: false };
    });
    startPlayback(M.render(s, plan));
  }

  function startPlayback(rendered) {
    A.stop();
    state.playing = true;
    A.play(rendered, {
      tempo: song().tempo,
      onProgress: function (beat) {
        var loc = M.locate(rendered, beat);
        if (!loc) return;
        var key = M.SECTION_TYPES[loc.type].chords;
        if (key !== state.playKey || loc.bar !== state.playBar) {
          state.playKey = key; state.playBar = loc.bar;
          refs.pots.querySelectorAll('.slot').forEach(function (el) {
            el.classList.toggle('playing', el.getAttribute('data-pot') === key && Number(el.getAttribute('data-slot')) === loc.bar);
          });
        }
      },
      onEnd: function () {
        state.playing = null; state.playKey = null; state.playBar = -1;
        if (refs && document.body.contains(refs.pots)) renderPots();
      }
    });
    renderPots();
  }

  /* ---------------- Recipe cards ---------------- */
  function renderRecipes() {
    var el = UI.clear(refs.recipes);
    el.appendChild(h('h2', { class: 'panel-title' }, 'Recipe cards'));
    el.appendChild(h('p', { class: 'muted small' }, 'Common progressions to try. Load one, then season it your way.'));
    M.RECIPES.forEach(function (r) {
      el.appendChild(h('div', { class: 'recipe' },
        h('div', { class: 'recipe-head' }, h('strong', null, r.name),
          h('span', { class: 'chips' }, r.chords.map(function (x) { return h('span', { class: 'chip-chord', style: { '--cc': M.CHORDS[x].color } }, M.chordDisplay(x)); }))),
        h('p', { class: 'small' }, r.note),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'recipe-' + r.id + '-verse', onclick: function () { loadRecipe(r, 'verse'); } }, 'Use for verse'),
          h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'recipe-' + r.id + '-chorus', onclick: function () { loadRecipe(r, 'chorus'); } }, 'Use for chorus'),
          h('button', { type: 'button', class: 'btn btn-small', 'data-test': 'recipe-' + r.id + '-bridge', onclick: function () { loadRecipe(r, 'bridge'); } }, 'Use for bridge'))));
    });
  }

  function loadRecipe(r, key) {
    var before = song().chords[key].slice();
    app.commit(function (s) { s.chords[key] = r.chords.slice(); }, { undo: 'Use recipe' });
    state.compare = { key: key, before: before, after: r.chords.slice(), label: 'Loaded the ' + r.name + ' recipe' };
    state.sel = findEmpty() || { key: key, i: 0 };
    guide.say(r.name + ': ' + r.note + ' Play it with the taste test, or swap any slot.');
    afterEdit();
  }

  function renderChallenges() { UI.clear(refs.challenges); refs.challenges.appendChild(app.challengeList('chords')); }
  function onStamps() { if (refs) renderChallenges(); }

  SWH.Rooms.chords = { mount: mount, unmount: unmount, onStamps: onStamps };
})();
