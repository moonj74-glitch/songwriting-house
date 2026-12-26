/* Songwriting House — Song Structure Room (Timber's Workshop). */
(function () {
  'use strict';
  var SWH = window.SWH, M = SWH.Music, A = SWH.Audio, UI = SWH.UI, h = UI.h;
  SWH.Rooms = SWH.Rooms || {};

  var PALETTE = [
    { type: 'intro', add: 'An intro: two bars of verse chords to set the mood before the words.' },
    { type: 'verse1', add: 'A verse adds story. Verse 1 sets the scene.' },
    { type: 'verse2', add: 'Verse 2 moves the story forward with new words on the verse melody.' },
    { type: 'verse3', add: 'Verse 3 adds one more chapter, on the same verse melody.' },
    { type: 'chorus', add: 'The chorus brings your big idea back again.' },
    { type: 'bridge', add: 'A bridge: new words, melody and chords, usually right before the last chorus.' },
    { type: 'brk', add: 'A break gives a breather: verse chords, no melody.' },
    { type: 'outro', add: 'An outro winds down on the chorus chords and rings out on the home chord.' }
  ];
  var TIPS = [
    'Structure is the order things happen in. Same pieces, different order, different ride.',
    'Repetition builds familiarity. Contrast keeps ears awake. Most songs balance the two.',
    'Listen to the energy line: verses usually sit lower, choruses lift.',
    'Use the grip on a block to drag it, or the arrow buttons to move it.',
    'There is no single right arrangement. Try a few and keep the one that feels like your song.'
  ];

  var state = { sel: null, playing: false, playIdx: -1, drag: null, suppressClick: false };
  var app, shell, guide, refs;
  function song() { return app.song; }

  function mount(container, a) {
    app = a;
    state.sel = null; state.playing = false; state.playIdx = -1;
    guide = UI.guide('timber', { tips: TIPS });
    var isDefault = song().arrangement.join(',') === 'verse1,chorus,verse2,chorus';
    guide.say(isDefault ? "Howdy, I'm Timber. These blocks are your song's sections. I set up a common order to start: verse, chorus, verse, chorus. Play it, then rebuild it however you like." :
      "Howdy, I'm Timber. Here are your song's sections in order. Play it, then change anything you like.");
    shell = app.roomShell('structure', guide);
    refs = {};
    var main = h('div', { class: 'room-main' });
    var aside = h('aside', { class: 'room-aside' });
    refs.palette = h('div', { class: 'panel palette-panel' });
    refs.timeline = h('div', { class: 'panel timeline-panel' });
    refs.insights = h('div', { class: 'panel insights-panel', 'aria-live': 'polite' });
    refs.challenges = h('div');
    main.appendChild(refs.timeline);
    main.appendChild(refs.palette);
    aside.appendChild(refs.insights);
    aside.appendChild(refs.challenges);
    shell.body.appendChild(main);
    shell.body.appendChild(aside);
    container.appendChild(shell.el);
    renderAll();
    app.renderRoomNav('structure', shell.nav);
  }
  function unmount() { A.stop(); state.playing = false; endDrag(); }

  function renderAll() { renderTimeline(); renderPalette(); renderInsights(); renderChallenges(); }

  function afterEdit() {
    renderAll();
    app.renderRoomNav('structure', shell.nav);
    app.refreshProps(shell, 'structure');
  }

  /* Building a valid order here counts as the room's work, the same as pressing Play or Next,
     so leaving through the House button does not keep the Studio locked. */
  function setArrangement(arr, label) {
    if (state.playing) A.stop(); // what plays is the old order, and the marks would point at the wrong section
    app.commit(function (s) {
      s.arrangement = arr.slice(0, M.MAX_BLOCKS);
      if (app.structureValid()) s.flags.structureOK = true;
    }, { undo: label });
  }

  /* ---------------- Timeline ---------------- */
  function renderTimeline() {
    var el = UI.clear(refs.timeline), s = song();
    var arr = s.arrangement;
    el.appendChild(h('h2', { class: 'panel-title' }, 'Your arrangement'));
    var secs = M.secondsFor(M.arrangementBeats(arr), s.tempo);
    el.appendChild(h('p', { class: 'muted small' }, arr.length + ' section' + (arr.length === 1 ? '' : 's') + ' · about ' + M.formatTime(secs) + ' at ' + s.tempo + ' BPM · up to ' + M.MAX_BLOCKS + ' sections'));
    el.appendChild(energyGraph(arr));
    var list = h('ol', { class: 'blocks', 'aria-label': 'Sections in playing order' });
    arr.forEach(function (t, i) { list.appendChild(blockItem(t, i, arr)); });
    refs.blocks = list;
    el.appendChild(list);
    el.appendChild(h('div', { class: 'row transport' },
      h('button', { type: 'button', class: 'btn btn-play', 'data-test': 'play-arrangement', disabled: !arr.length, onclick: function () { play(0); } }, UI.icon('play'), ' Play arrangement'),
      state.sel !== null ? h('button', { type: 'button', class: 'btn btn-play', onclick: function () { play(state.sel); } }, UI.icon('play'), ' Play from block ' + (state.sel + 1)) : null,
      h('button', { type: 'button', class: 'btn', disabled: !state.playing, onclick: function () { A.stop(); } }, UI.icon('stop'), ' Stop'),
      app.historyButtons()));
  }

  function preview(t) {
    var s = song(), info = M.SECTION_TYPES[t];
    if (!info.lyrics) return t === 'outro' ? 'chords, then a final home chord' : 'chords only';
    var line = s.lyrics[info.lyrics].filter(function (l) { return l.trim(); })[0];
    return line ? '“' + line + '”' : '(no words yet)';
  }

  function blockItem(t, i, arr) {
    var info = M.SECTION_TYPES[t];
    var sel = state.sel === i;
    var grip = h('span', { class: 'grip', title: 'Drag to reorder', 'aria-hidden': 'true' }, '⠇⠇');
    var main = h('button', {
      type: 'button', class: 'block-main', 'aria-pressed': sel ? 'true' : 'false', 'data-test': 'block-' + i,
      'aria-label': (i + 1) + '. ' + info.label + ', ' + preview(t) + (sel ? ', selected' : ''),
      onclick: function () {
        if (state.suppressClick) { state.suppressClick = false; return; }
        state.sel = sel ? null : i;
        renderTimeline(); renderPalette(); // the panel says where the next section goes
      }
    }, h('span', { class: 'block-num' }, String(i + 1)), h('span', { class: 'block-label' }, info.label), h('span', { class: 'block-preview' }, preview(t)));
    var li = h('li', { class: 'block block--' + t + (sel ? ' selected' : '') + (state.playIdx === i ? ' playing' : ''), style: { '--bc': info.color }, 'data-idx': i },
      grip, main,
      h('div', { class: 'block-tools' },
        h('button', { type: 'button', class: 'btn-mini', 'aria-label': 'Move ' + info.label + ' earlier', 'data-test': 'move-left-' + i, disabled: i === 0, onclick: function () { moveBlock(i, i - 1); } }, '◀'),
        h('button', { type: 'button', class: 'btn-mini', 'aria-label': 'Move ' + info.label + ' later', 'data-test': 'move-right-' + i, disabled: i === arr.length - 1, onclick: function () { moveBlock(i, i + 1); } }, '▶'),
        h('button', { type: 'button', class: 'btn-mini', 'aria-label': 'Remove ' + info.label, disabled: arr.length <= 1, onclick: function () { removeBlock(i); } }, '✕')));
    grip.addEventListener('pointerdown', function (e) { startDrag(e, i, li); });
    return li;
  }

  function energyGraph(arr) {
    var w = Math.max(1, arr.length) * 100, hgt = 100;
    var levels = M.energyCurve(arr);
    var pts = levels.map(function (v, i) { return [i * 100 + 50, Math.round(hgt - 12 - v * 76)]; });
    var path = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0] + ' ' + p[1]; }).join(' ');
    var area = pts.length ? path + ' L' + pts[pts.length - 1][0] + ' ' + hgt + ' L' + pts[0][0] + ' ' + hgt + ' Z' : '';
    var svg = '<svg viewBox="0 0 ' + w + ' ' + hgt + '" preserveAspectRatio="none" class="energy-svg" aria-hidden="true">' +
      '<path d="' + area + '" fill="rgba(255,143,107,.18)"/><path d="' + path + '" fill="none" stroke="#ff8f6b" stroke-width="4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>' +
      pts.map(function (p, i) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="7" fill="' + M.SECTION_TYPES[arr[i]].color + '" stroke="#2b2140" stroke-width="2" vector-effect="non-scaling-stroke"' + (state.playIdx === i ? ' class="pulse"' : '') + '/>'; }).join('') +
      '</svg>';
    var desc = levels.length ? 'Energy line: ' + arr.map(function (t, i) { return M.SECTION_TYPES[t].label + ' ' + (levels[i] >= 0.8 ? 'high' : levels[i] >= 0.4 ? 'medium' : 'low'); }).join(', ') : '';
    return h('figure', { class: 'energy' }, h('div', { class: 'energy-plot', html: svg }), h('figcaption', { class: 'small muted' }, h('span', { class: 'sr-only' }, desc + '. '), 'Energy line: verses sit lower, choruses lift, breaks rest.'));
  }

  /* ---------------- Editing ---------------- */
  function moveBlock(from, to) {
    var arr = song().arrangement.slice();
    if (to < 0 || to >= arr.length || from === to) return;
    var item = arr.splice(from, 1)[0];
    arr.splice(to, 0, item);
    setArrangement(arr, 'Move section');
    state.sel = to;
    guide.say(M.SECTION_TYPES[item].label + ' moved to spot ' + (to + 1) + '. Play it to hear the new order.');
    afterEdit();
    var target = refs.blocks && refs.blocks.querySelector('[data-test="move-' + (to > from ? 'right' : 'left') + '-' + to + '"]');
    if (target && !target.disabled) target.focus();
  }
  function removeBlock(i) {
    var arr = song().arrangement.slice();
    if (arr.length <= 1) return;
    var gone = arr.splice(i, 1)[0];
    setArrangement(arr, 'Remove section');
    state.sel = null;
    guide.say('Removed ' + M.SECTION_TYPES[gone].label + '. Undo brings it back.');
    afterEdit();
  }
  function addBlock(t) {
    var arr = song().arrangement.slice();
    if (arr.length >= M.MAX_BLOCKS) { UI.toast('That is the most sections this version supports (' + M.MAX_BLOCKS + ').'); return; }
    var at = state.sel !== null ? state.sel + 1 : arr.length;
    arr.splice(at, 0, t);
    setArrangement(arr, 'Add section');
    state.sel = at;
    guide.say(PALETTE.filter(function (p) { return p.type === t; })[0].add);
    afterEdit();
  }

  /* Drag to reorder (pointer events; works with mouse and touch on the grip). */
  function startDrag(e, idx, li) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    state.drag = { from: idx, over: idx, li: li, id: e.pointerId, moved: false, x: e.clientX, y: e.clientY };
    li.classList.add('dragging');
    document.addEventListener('pointermove', onDragMove);
    document.addEventListener('pointerup', onDragEnd);
    document.addEventListener('pointercancel', endDrag);
  }
  function onDragMove(e) {
    var d = state.drag;
    if (!d) return;
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 6) d.moved = true;
    var under = document.elementFromPoint(e.clientX, e.clientY);
    var blk = under && under.closest ? under.closest('.block') : null;
    refs.blocks.querySelectorAll('.block').forEach(function (b) { b.classList.remove('drop-target'); });
    if (blk && refs.blocks.contains(blk)) {
      d.over = Number(blk.getAttribute('data-idx'));
      if (d.over !== d.from) blk.classList.add('drop-target');
    } else d.over = d.from; // let go outside the list: nothing moves
  }
  function onDragEnd() {
    var d = state.drag;
    endDrag();
    if (d && d.moved && d.over !== d.from) { state.suppressClick = true; moveBlock(d.from, d.over); setTimeout(function () { state.suppressClick = false; }, 50); }
  }
  function endDrag() {
    document.removeEventListener('pointermove', onDragMove);
    document.removeEventListener('pointerup', onDragEnd);
    document.removeEventListener('pointercancel', endDrag);
    if (state.drag && state.drag.li) state.drag.li.classList.remove('dragging');
    if (refs && refs.blocks) refs.blocks.querySelectorAll('.block').forEach(function (b) { b.classList.remove('drop-target'); });
    state.drag = null;
  }

  /* ---------------- Palette & presets ---------------- */
  function renderPalette() {
    var el = UI.clear(refs.palette), arr = song().arrangement;
    el.appendChild(h('h2', { class: 'panel-title' }, 'Add a section'));
    el.appendChild(h('p', { class: 'muted small' }, state.sel !== null ? 'New sections go after block ' + (state.sel + 1) + '.' : 'New sections go at the end. Select a block to add after it instead.'));
    var row = h('div', { class: 'palette' });
    PALETTE.forEach(function (p) {
      var info = M.SECTION_TYPES[p.type];
      row.appendChild(h('button', { type: 'button', class: 'palette-btn', style: { '--bc': info.color }, 'data-test': 'add-' + p.type, disabled: arr.length >= M.MAX_BLOCKS, onclick: function () { addBlock(p.type); } }, '+ ' + info.label));
    });
    el.appendChild(row);
    el.appendChild(h('h3', { class: 'sub-title' }, 'Try a blueprint'));
    var presets = h('div', { class: 'presets' });
    M.STRUCTURE_PRESETS.forEach(function (p) {
      presets.appendChild(h('button', { type: 'button', class: 'preset', 'data-test': 'preset-' + p.id, onclick: function () {
        setArrangement(p.blocks, 'Use blueprint');
        state.sel = null;
        guide.say(p.name + ': ' + p.blocks.map(function (b) { return M.SECTION_TYPES[b].label; }).join(', ') + '. Press play to hear how it flows.');
        afterEdit();
      } }, h('strong', null, p.name), h('span', { class: 'preset-blocks', 'aria-hidden': 'true' }, p.blocks.map(function (b) { return h('span', { class: 'mini-block', style: { '--bc': M.SECTION_TYPES[b].color } }); })),
        h('span', { class: 'sr-only' }, p.blocks.map(function (b) { return M.SECTION_TYPES[b].label; }).join(', '))));
    });
    el.appendChild(presets);
  }

  function renderInsights() {
    var el = UI.clear(refs.insights);
    el.appendChild(h('h2', { class: 'panel-title' }, "Timber's notes"));
    el.appendChild(h('p', { class: 'muted small' }, 'What this order does. Not a grade, just what tends to happen.'));
    var ul = h('ul', { class: 'insights' });
    M.structureInsights(song().arrangement).forEach(function (t) { ul.appendChild(h('li', null, t)); });
    el.appendChild(ul);
    var sg = song(), empties = [];
    if (sg.arrangement.indexOf('bridge') !== -1 && !sg.lyrics.bridge.some(function (l) { return l.trim(); }) && !M.countNotes(sg.melody.bridge) && !sg.chords.bridge.some(Boolean))
      empties.push('The bridge is in your arrangement but has no words, melody or chords yet, so no tune and no chords will play there. Visit the other rooms to fill it in.');
    if (sg.arrangement.indexOf('verse3') !== -1 && !sg.lyrics.verse3.some(function (l) { return l.trim(); }))
      empties.push('Verse 3 has no words yet. It will play the verse melody on its own.');
    empties.forEach(function (t) { el.appendChild(h('p', { class: 'warn-note' }, t)); });
    if (!app.structureValid()) el.appendChild(h('p', { class: 'warn-note' }, 'For the guided tour, keep at least one verse and one chorus in the arrangement.'));
  }

  /* ---------------- Playback ---------------- */
  function play(fromIdx) {
    var s = song();
    var rendered = M.renderSong(s);
    var sig = s.arrangement.join('-');
    app.commit(function (x) {
      x.flags.structureOK = true;
      if (x.stats.arrangements.indexOf(sig) === -1) x.stats.arrangements.push(sig);
      x.stats.plays++;
    });
    A.stop();
    state.playing = true;
    A.play(rendered, {
      tempo: s.tempo, fromBeat: M.arrangementBeats(s.arrangement.slice(0, fromIdx)),
      onProgress: function (beat) {
        var loc = M.locate(rendered, beat);
        var idx = loc ? loc.segment : -1;
        if (idx !== state.playIdx) {
          state.playIdx = idx;
          refs.blocks.querySelectorAll('.block').forEach(function (b) { b.classList.toggle('playing', Number(b.getAttribute('data-idx')) === idx); });
          refs.timeline.querySelectorAll('.energy-svg circle').forEach(function (c, i) { c.classList.toggle('pulse', i === idx); });
        }
      },
      onEnd: function () {
        state.playing = false; state.playIdx = -1;
        if (refs && document.body.contains(refs.timeline)) renderTimeline();
      }
    });
    renderTimeline();
    app.renderRoomNav('structure', shell.nav);
  }

  function renderChallenges() { UI.clear(refs.challenges); refs.challenges.appendChild(app.challengeList('structure')); }
  function onStamps() { if (refs) renderChallenges(); }

  SWH.Rooms.structure = { mount: mount, unmount: unmount, onStamps: onStamps };
})();
