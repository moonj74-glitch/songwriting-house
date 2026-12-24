/*
 * Songwriting House — music theory and song rendering.
 * Pure functions only (no DOM, no audio) so they can be tested in Node.
 *
 * Songs are stored relative to the key: melody notes are scale degrees and
 * chords are named as they would be in C major (C = I, G = V ...). The song's
 * key only changes how names are shown and the pitches that are played.
 */
(function (root, factory) {
  var mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  if (root) { root.SWH = root.SWH || {}; root.SWH.Music = mod; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STEPS_PER_BAR = 8;          // eighth-note steps
  var BEATS_PER_BAR = 4;
  var BARS_PER_SECTION = 4;
  var STEP_BEATS = BEATS_PER_BAR / STEPS_PER_BAR;
  var SECTION_BEATS = BEATS_PER_BAR * BARS_PER_SECTION;
  var ROWS = 12;                  // scale degrees 0..11 (do .. sol, an octave plus a fifth)
  var SCALE_STEPS = [0, 2, 4, 5, 7, 9, 11];
  var SOLFEGE = ['do', 're', 'mi', 'fa', 'sol', 'la', 'ti'];
  var PITCH_COLORS = ['#ff6b6b', '#ff9f43', '#ffd23f', '#3ddc97', '#4cc9f0', '#6b8cff', '#b57bff'];

  /* ---------------- Keys & names ---------------- */
  var KEYS = [
    { id: 'C',  offset: 0,  scale: ['C', 'D', 'E', 'F', 'G', 'A', 'B'] },
    { id: 'D',  offset: 2,  scale: ['D', 'E', 'F#', 'G', 'A', 'B', 'C#'] },
    { id: 'Eb', offset: 3,  scale: ['Eb', 'F', 'G', 'Ab', 'Bb', 'C', 'D'] },
    { id: 'E',  offset: 4,  scale: ['E', 'F#', 'G#', 'A', 'B', 'C#', 'D#'] },
    { id: 'F',  offset: 5,  scale: ['F', 'G', 'A', 'Bb', 'C', 'D', 'E'] },
    { id: 'G',  offset: -5, scale: ['G', 'A', 'B', 'C', 'D', 'E', 'F#'] },
    { id: 'A',  offset: -3, scale: ['A', 'B', 'C#', 'D', 'E', 'F#', 'G#'] },
    { id: 'Bb', offset: -2, scale: ['Bb', 'C', 'D', 'Eb', 'F', 'G', 'A'] }
  ];
  var KEY_MAP = {};
  KEYS.forEach(function (k) { KEY_MAP[k.id] = k; });
  var NAME_STYLES = ['letters', 'solfege', 'numbers'];
  var display = { key: 'C', names: 'letters' };

  function setDisplay(o) {
    if (o && o.key && KEY_MAP[o.key]) display.key = o.key;
    if (o && NAME_STYLES.indexOf(o.names) !== -1) display.names = o.names;
  }
  function keyInfo(k) { return KEY_MAP[k || display.key] || KEY_MAP.C; }
  function pretty(n) { return String(n).replace('#', '♯').replace(/^([A-G])b/, '$1♭'); }
  function flatten(n) { return /#$/.test(n) ? n.slice(0, -1) : n + 'b'; }
  function keyLabel(k) { return pretty(keyInfo(k).id) + ' major'; }

  function mod7(d) { return ((d % 7) + 7) % 7; }
  function degreeToMidi(d, key) { return 60 + 12 * Math.floor(d / 7) + SCALE_STEPS[mod7(d)] + (key ? keyInfo(key).offset : 0); }
  function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function degreeLetter(d, key, style) {
    style = style || display.names;
    if (style === 'solfege') return SOLFEGE[mod7(d)];
    if (style === 'numbers') return String(mod7(d) + 1);
    return pretty(keyInfo(key).scale[mod7(d)]);
  }
  function degreeName(d, key, style) {
    style = style || display.names;
    var base = degreeLetter(d, key, style);
    if (style !== 'letters') return d >= 7 ? base + '′' : base;
    var midi = degreeToMidi(d, keyInfo(key).id);
    var letter = keyInfo(key).scale[mod7(d)];
    // The octave number follows the written letter, so undo the sharp or flat first.
    var acc = /#$/.test(letter) ? 1 : /^[A-G]b$/.test(letter) ? -1 : 0;
    return base + (Math.floor((midi - acc) / 12) - 1);
  }
  function degreeColor(d) { return PITCH_COLORS[mod7(d)]; }

  /* ---------------- Chords ---------------- */
  var CHORDS = {
    C:  { name: 'C',  deg: 0, acc: 0,  roman: 'I',     pcs: [0, 4, 7],  root: 0,  quality: 'major', spice: false, mood: 'Home',
          feel: 'Settled and open, like walking through your own front door.', color: '#ffcf5c' },
    Dm: { name: 'Dm', deg: 1, acc: 0,  roman: 'ii',    pcs: [2, 5, 9],  root: 2,  quality: 'minor', spice: false, mood: 'Yearning',
          feel: 'Soft and searching, like a question you have not finished asking.', color: '#8fc1e8' },
    Em: { name: 'Em', deg: 2, acc: 0,  roman: 'iii',   pcs: [4, 7, 11], root: 4,  quality: 'minor', spice: false, mood: 'Dreamy',
          feel: 'Cool and floating, a little faraway.', color: '#9fe0c5' },
    F:  { name: 'F',  deg: 3, acc: 0,  roman: 'IV',    pcs: [5, 9, 0],  root: 5,  quality: 'major', spice: false, mood: 'Warm',
          feel: 'Warm and hopeful, like leaning back in a comfy chair.', color: '#ff9f68' },
    G:  { name: 'G',  deg: 4, acc: 0,  roman: 'V',     pcs: [7, 11, 2], root: 7,  quality: 'major', spice: false, mood: 'Lift',
          feel: 'Bright and moving. It often wants to lead back home.', color: '#ff7a6e' },
    Am: { name: 'Am', deg: 5, acc: 0,  roman: 'vi',    pcs: [9, 0, 4],  root: 9,  quality: 'minor', spice: false, mood: 'Tender',
          feel: 'Reflective and tender, the bittersweet cousin of the home chord.', color: '#b39ddb' },
    E:  { name: 'E',  deg: 2, acc: 0,  roman: 'III',   pcs: [4, 8, 11], root: 4,  quality: 'major', spice: true,  mood: 'Tension',
          feel: 'Dramatic and tense. It pulls hard toward the tender chord (vi).', color: '#ef6f9a' },
    Bb: { name: 'Bb', deg: 6, acc: -1, roman: '♭VII', pcs: [10, 2, 5], root: 10, quality: 'major', spice: true, mood: 'Bold',
          feel: 'A bold step outside the key. Big and surprising.', color: '#45c4a0' },
    D:  { name: 'D',  deg: 1, acc: 0,  roman: 'II',    pcs: [2, 6, 9],  root: 2,  quality: 'major', spice: true,  mood: 'Sunny',
          feel: 'A bright, hopeful push that often leads to the lift chord (V).', color: '#a8d86a' },
    Fm: { name: 'Fm', deg: 3, acc: 0,  roman: 'iv',    pcs: [5, 8, 0],  root: 5,  quality: 'minor', spice: true,  mood: 'Bittersweet',
          feel: 'A shadow falls across the warm chord. Wistful and nostalgic.', color: '#8c9be0' }
  };
  var CHORD_ORDER = ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'E', 'Bb', 'D', 'Fm'];

  /* Own-key-safe chord lookup: inherited names (constructor, toString, __proto__)
     are never chords. Every validation of stored or user chord names goes through here. */
  function hasChord(name) {
    return typeof name === 'string' && Object.prototype.hasOwnProperty.call(CHORDS, name);
  }
  function chordInfo(name) { return hasChord(name) ? CHORDS[name] : null; }

  /* What writers often play next (descriptive, never a rule). */
  var NEXT = {
    C: ['F', 'G', 'Am'], Dm: ['G', 'F', 'Am'], Em: ['Am', 'F'], F: ['G', 'C', 'Dm'], G: ['C', 'Am', 'Em'],
    Am: ['F', 'Dm', 'G'], E: ['Am'], Bb: ['F', 'C'], D: ['G'], Fm: ['C']
  };

  function chordDisplay(name, key) {
    var c = chordInfo(name);
    if (!c) return '';
    var root = keyInfo(key).scale[c.deg];
    if (c.acc === -1) root = flatten(root);
    return pretty(root) + (c.quality === 'minor' ? 'm' : '');
  }
  function chordLabel(name, key) {
    var c = chordInfo(name);
    if (!c) return '';
    var root = keyInfo(key).scale[c.deg];
    if (c.acc === -1) root = flatten(root);
    return pretty(root) + (c.quality === 'minor' ? ' minor' : ' major');
  }

  /* Close voicing between E3 (52) and D#4 (63) in C, so changes move smoothly. */
  function voiceChord(name) {
    var c = chordInfo(name);
    if (!c) return [];
    return c.pcs.map(function (pc) { return 52 + (((pc - 52) % 12) + 12) % 12; })
      .sort(function (a, b) { return a - b; });
  }
  /* Bass root between G2 (43) and F#3 (54) in C. */
  function bassNote(name) {
    var c = chordInfo(name);
    if (!c) return null;
    return 43 + (((c.root - 43) % 12) + 12) % 12;
  }
  function chordToneDegrees(name) {
    var c = chordInfo(name);
    if (!c) return [];
    var out = [];
    for (var d = 0; d < ROWS; d++) if (c.pcs.indexOf(degreeToMidi(d) % 12) !== -1) out.push(d);
    return out;
  }

  var RECIPES = [
    { id: 'porch',     name: 'Front Porch',    chords: ['C', 'G', 'Am', 'F'], note: 'A bright start, a tender turn, then a warm lean back.' },
    { id: 'campfire',  name: 'Campfire',       chords: ['C', 'F', 'G', 'C'],  note: 'Simple and sing-along. It lands right back home.' },
    { id: 'midnight',  name: 'Midnight Drive', chords: ['Am', 'F', 'C', 'G'], note: 'Starts in the shadows and climbs toward the light.' },
    { id: 'daydream',  name: 'Daydream',       chords: ['C', 'Em', 'F', 'G'], note: 'Floaty in the middle, lifting at the end.' },
    { id: 'rainy',     name: 'Rainy Window',   chords: ['Am', 'Dm', 'E', 'Am'], note: 'Moody, with a dramatic pull back to the tender chord.' },
    { id: 'lullaby',   name: 'Lullaby',        chords: ['F', 'C', 'Dm', 'G'], note: 'Gentle and rocking, leaning forward at the end.' },
    { id: 'rooftop',   name: 'Rooftop',        chords: ['F', 'G', 'Bb', 'C'], note: 'A spice jar adds a big-sky surprise.' },
    { id: 'homecome',  name: 'Homecoming',     chords: ['F', 'Fm', 'C', 'C'], note: 'Warm, then wistful, then home. Lovely in a bridge or ending.' },
    { id: 'sunrise',   name: 'Sunrise Road',   chords: ['C', 'D', 'G', 'G'], note: 'A sunny push that leaves things hanging, ready for more.' }
  ];

  /* One-bar melody hooks a Song Spark can open the verse with. Kept short and plain on purpose
     (no 2-beat notes, two note lengths at most, no leaps of four rows) so they never earn a melody stamp. */
  var STARTER_HOOKS = [
    { id: 'climb',    name: 'Climb',    bar: [{ s: 0, l: 2, p: 0 }, { s: 2, l: 2, p: 2 }, { s: 4, l: 2, p: 4 }, { s: 6, l: 2, p: 4 }] },
    { id: 'bounce',   name: 'Bounce',   bar: [{ s: 0, l: 1, p: 4 }, { s: 1, l: 1, p: 4 }, { s: 2, l: 2, p: 5 }, { s: 4, l: 2, p: 4 }, { s: 6, l: 2, p: 2 }] },
    { id: 'call',     name: 'Call',     bar: [{ s: 0, l: 2, p: 7 }, { s: 2, l: 1, p: 6 }, { s: 3, l: 1, p: 5 }, { s: 4, l: 2, p: 4 }, { s: 6, l: 2, p: 4 }] },
    { id: 'question', name: 'Question', bar: [{ s: 0, l: 1, p: 2 }, { s: 1, l: 1, p: 3 }, { s: 2, l: 2, p: 4 }, { s: 4, l: 1, p: 4 }, { s: 5, l: 1, p: 5 }, { s: 6, l: 2, p: 6 }] },
    { id: 'swing',    name: 'Swing',    bar: [{ s: 0, l: 3, p: 4 }, { s: 3, l: 1, p: 2 }, { s: 4, l: 3, p: 4 }, { s: 7, l: 1, p: 5 }] }
  ];

  function brightness(chords) {
    var filled = (chords || []).filter(hasChord);
    if (!filled.length) return 0.5;
    var major = filled.filter(function (c) { return CHORDS[c].quality === 'major'; }).length;
    return major / filled.length;
  }

  function describeProgression(chords, key) {
    var filled = (chords || []).filter(hasChord);
    if (!filled.length) return 'Empty pot. Pick some chords to taste.';
    var minor = filled.filter(function (c) { return CHORDS[c].quality === 'minor'; }).length;
    var r = minor / filled.length;
    var text;
    if (r === 0) text = 'All major chords. It leans bright and open.';
    else if (r < 0.5) text = 'Mostly major with a touch of minor: bright, with a little shade.';
    else if (r === 0.5) text = 'Half bright, half shaded. A bittersweet balance.';
    else if (r < 1) text = 'Mostly minor. It leans thoughtful and moody.';
    else text = 'All minor. Deep, shadowy colors.';
    if (filled.some(function (c) { return CHORDS[c].spice; })) text += ' The spice jar adds a surprise.';
    if (chords.length === 4 && chords[3]) {
      var last = chords[3], nm = chordDisplay(last, key);
      if (last === 'C') text += ' Ending on ' + nm + ' sounds like arriving home.';
      else if (last === 'G' || last === 'D') text += ' Ending on ' + nm + ' leaves it hanging, like it wants to keep going.';
      else if (last === 'E') text += ' Ending on ' + nm + ' leaves a strong pull toward the next section.';
      else if (last === 'Am') text += ' Ending on ' + nm + ' closes the door softly.';
    }
    return text;
  }

  /* ---------------- Melody editing (pure) ---------------- */
  function cloneBar(bar) { return (bar || []).map(function (n) { return { s: n.s, l: n.l, p: n.p }; }); }
  function sortBar(bar) { return bar.sort(function (a, b) { return a.s - b.s; }); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function nextStart(bar, s, ignoreIdx) {
    var next = STEPS_PER_BAR;
    bar.forEach(function (n, i) { if (i !== ignoreIdx && n.s > s && n.s < next) next = n.s; });
    return next;
  }

  /* Place a note at step s; keeps the bar monophonic. Returns {bar, index}. */
  function placeNote(bar, s, l, p) {
    s = clamp(Math.round(s), 0, STEPS_PER_BAR - 1);
    p = clamp(Math.round(p), 0, ROWS - 1);
    var notes = cloneBar(bar).filter(function (n) { return n.s !== s; });
    notes.forEach(function (n) { if (n.s < s && n.s + n.l > s) n.l = s - n.s; });
    var len = Math.max(1, Math.min(Math.round(l) || 1, nextStart(notes, s, -1) - s, STEPS_PER_BAR - s));
    var note = { s: s, l: len, p: p };
    notes.push(note);
    sortBar(notes);
    return { bar: notes, index: notes.indexOf(note) };
  }

  function setPitch(bar, idx, p) {
    var notes = cloneBar(bar);
    if (!notes[idx]) return { bar: notes, ok: false };
    notes[idx].p = clamp(p, 0, ROWS - 1);
    return { bar: notes, ok: true };
  }

  function resizeNote(bar, idx, delta) {
    var notes = cloneBar(bar);
    var n = notes[idx];
    if (!n) return { bar: notes, ok: false };
    var max = nextStart(notes, n.s, idx) - n.s;
    var want = n.l + delta;
    if (want < 1) return { bar: notes, ok: false, reason: 'shortest' };
    if (want > max) return { bar: notes, ok: false, reason: max === STEPS_PER_BAR - n.s ? 'barline' : 'blocked' };
    n.l = want;
    return { bar: notes, ok: true };
  }

  function moveNote(bar, idx, delta) {
    var notes = cloneBar(bar);
    var n = notes[idx];
    if (!n) return { bar: notes, ok: false, index: idx };
    var ns = n.s + delta;
    if (ns < 0 || ns + n.l > STEPS_PER_BAR) return { bar: notes, ok: false, index: idx, reason: 'barline' };
    var clash = notes.some(function (m, i) { return i !== idx && m.s < ns + n.l && ns < m.s + m.l; });
    if (clash) return { bar: notes, ok: false, index: idx, reason: 'blocked' };
    n.s = ns;
    sortBar(notes);
    return { bar: notes, ok: true, index: notes.indexOf(n) };
  }

  function deleteNote(bar, idx) {
    var notes = cloneBar(bar);
    notes.splice(idx, 1);
    return { bar: notes, ok: true };
  }

  /* Shift every note of a melody by delta rows. Returns null if any note would leave the grid. */
  function shiftMelody(bars, delta) {
    var ok = true;
    var out = (bars || []).map(function (b) {
      return cloneBar(b).map(function (n) { n.p += delta; if (n.p < 0 || n.p >= ROWS) ok = false; return n; });
    });
    return ok ? out : null;
  }

  function normalizeBar(bar) {
    if (!Array.isArray(bar)) return [];
    var notes = [];
    bar.forEach(function (n) {
      if (!n || typeof n !== 'object') return;
      var s = Math.round(Number(n.s)), l = Math.round(Number(n.l)), p = Math.round(Number(n.p));
      if (!isFinite(s) || !isFinite(l) || !isFinite(p)) return;
      if (s < 0 || s >= STEPS_PER_BAR) return;
      notes.push({ s: s, l: clamp(l, 1, STEPS_PER_BAR - s), p: clamp(p, 0, ROWS - 1) });
    });
    sortBar(notes);
    var out = [];
    notes.forEach(function (n) {
      var prev = out[out.length - 1];
      if (prev && prev.s === n.s) return;
      if (prev && prev.s + prev.l > n.s) prev.l = n.s - prev.s;
      out.push(n);
    });
    return out;
  }

  function countNotes(bars) {
    return (bars || []).reduce(function (sum, b) { return sum + (b ? b.length : 0); }, 0);
  }

  function melodyStats(bars) {
    var all = [];
    (bars || []).forEach(function (b) { (b || []).forEach(function (n) { all.push(n); }); });
    var lengths = {};
    all.forEach(function (n) { lengths[n.l] = true; });
    var maxLeap = 0;
    for (var i = 1; i < all.length; i++) maxLeap = Math.max(maxLeap, Math.abs(all[i].p - all[i - 1].p));
    var hi = all.length ? Math.max.apply(null, all.map(function (n) { return n.p; })) : null;
    var lo = all.length ? Math.min.apply(null, all.map(function (n) { return n.p; })) : null;
    var avg = all.length ? all.reduce(function (s, n) { return s + n.p; }, 0) / all.length : null;
    return {
      count: all.length,
      distinctLengths: Object.keys(lengths).length,
      longest: all.reduce(function (m, n) { return Math.max(m, n.l); }, 0),
      maxLeap: maxLeap, high: hi, low: lo, average: avg
    };
  }

  /* Describe a melody's shape (descriptive only; never a judgement). */
  function melodyShape(bars) {
    var pts = [];
    (bars || []).forEach(function (b, bi) { (b || []).forEach(function (n) { pts.push({ t: bi * STEPS_PER_BAR + n.s, l: n.l, p: n.p, bar: bi }); }); });
    if (!pts.length) return { points: [], count: 0 };
    var steps = 0, skips = 0, leaps = 0, repeats = 0;
    for (var i = 1; i < pts.length; i++) {
      var d = Math.abs(pts[i].p - pts[i - 1].p);
      if (d === 0) repeats++; else if (d === 1) steps++; else if (d === 2) skips++; else leaps++;
    }
    var hi = pts.reduce(function (m, x) { return x.p > m.p ? x : m; }, pts[0]);
    var lo = pts.reduce(function (m, x) { return x.p < m.p ? x : m; }, pts[0]);
    var third = Math.max(1, Math.floor(pts.length / 3));
    var avg = function (arr) { return arr.reduce(function (a, x) { return a + x.p; }, 0) / arr.length; };
    var first = avg(pts.slice(0, third)), mid = avg(pts.slice(third, pts.length - third).length ? pts.slice(third, pts.length - third) : pts), last = avg(pts.slice(-third));
    var contour = 'level';
    if (pts.length >= 3) {
      if (mid > first + 0.75 && mid > last + 0.75) contour = 'arch';
      else if (mid < first - 0.75 && mid < last - 0.75) contour = 'valley';
      else if (last > first + 0.75) contour = 'rising';
      else if (last < first - 0.75) contour = 'falling';
    }
    var moves = Math.max(1, pts.length - 1);
    return {
      points: pts, count: pts.length, range: hi.p - lo.p + 1, high: hi, low: lo,
      stepShare: steps / moves, skipShare: skips / moves, skips: skips, leaps: leaps, repeats: repeats, contour: contour
    };
  }

  /* Does any bar end on a tone of its chord? */
  function landsOnChordTone(bars, chords) {
    return (bars || []).some(function (bar, i) {
      if (!bar || !bar.length || !chords || !chords[i]) return false;
      var last = bar[bar.length - 1];
      return chordToneDegrees(chords[i]).indexOf(last.p) !== -1;
    });
  }

  /* Pip's playable example (original). Plays over I | IV | vi | V. */
  var EXAMPLE = {
    chords: ['C', 'F', 'Am', 'G'],
    melody: [
      [{ s: 0, l: 1, p: 2 }, { s: 1, l: 1, p: 4 }, { s: 2, l: 2, p: 5 }, { s: 4, l: 2, p: 4 }, { s: 6, l: 2, p: 2 }],
      [{ s: 0, l: 2, p: 3 }, { s: 2, l: 1, p: 5 }, { s: 3, l: 1, p: 4 }, { s: 4, l: 4, p: 3 }],
      [{ s: 0, l: 1, p: 2 }, { s: 1, l: 1, p: 4 }, { s: 2, l: 2, p: 7 }, { s: 4, l: 2, p: 6 }, { s: 6, l: 2, p: 5 }],
      [{ s: 0, l: 3, p: 4 }, { s: 3, l: 1, p: 5 }, { s: 4, l: 4, p: 4 }]
    ]
  };

  /* ---------------- Pip's sketch: a starting melody fitted to the words ---------------- */
  function makeRng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function nearest(list, x) {
    var best = list[0];
    list.forEach(function (v) { if (Math.abs(v - x) < Math.abs(best - x)) best = v; });
    return best;
  }
  /* One note per syllable (up to 8), longest note last, a short breath when there is room. */
  function sketchRhythm(n, rnd) {
    n = clamp(Math.round(n) || 4, 1, STEPS_PER_BAR);
    var rest = n <= 3 ? 2 : n <= 6 ? 1 : 0;
    var avail = STEPS_PER_BAR - rest;
    var lens = [];
    for (var i = 0; i < n; i++) lens.push(1);
    var extra = avail - n;
    var lastAdd = n === 1 ? extra : Math.min(extra, 3);
    lens[n - 1] += lastAdd;
    extra -= lastAdd;
    var k = 0;
    while (extra > 0 && n > 1) { lens[k % (n - 1)] += 1; extra--; k += rnd() < 0.5 ? 1 : 2; }
    var s = 0;
    return lens.map(function (l) { var o = { s: s, l: l }; s += l; return o; });
  }
  /*
   * syllables: [n, n, n, n] (0 = no words: uses opts.defaultNotes)
   * chords: [name|null x4]; opts: { seed, center (row 0..11), defaultNotes }
   */
  function sketchMelody(syllables, chords, opts) {
    opts = opts || {};
    var rnd = makeRng(opts.seed || 1);
    var center = clamp(opts.center == null ? 4 : opts.center, 2, 9);
    var cur = center;
    var all = [];
    for (var d = 0; d < ROWS; d++) all.push(d);
    return [0, 1, 2, 3].map(function (b) {
      var rhythm = sketchRhythm((syllables && syllables[b]) || opts.defaultNotes || 4, rnd);
      var tones = chords && hasChord(chords[b]) ? chordToneDegrees(chords[b]) : all;
      if (!tones.length) tones = all;
      return rhythm.map(function (r, i) {
        var p;
        if (i === 0) p = nearest(tones, b === 0 ? center : cur + (rnd() < 0.5 ? 1 : -1));
        else if (i === rhythm.length - 1) p = nearest(tones, cur + (rnd() < 0.5 ? 1 : -1));
        else {
          var dir = cur < center - 2 ? 1 : cur > center + 2 ? -1 : (rnd() < 0.5 ? 1 : -1);
          p = cur + dir * (rnd() < 0.72 ? 1 : 2);
        }
        p = clamp(p, 0, ROWS - 1);
        cur = p;
        return { s: r.s, l: r.l, p: p };
      });
    });
  }

  /* ---------------- Sections & structure ---------------- */
  var SECTION_TYPES = {
    intro:  { label: 'Intro',   melody: null,     chords: 'verse',  lyrics: null,     energy: 0.30, color: '#ffd88a', bars: [0, 2], about: 'Two bars of verse chords to set the mood.' },
    verse1: { label: 'Verse 1', melody: 'verse',  chords: 'verse',  lyrics: 'verse1', energy: 0.45, color: '#7fb7ff', about: 'Sets the scene.' },
    verse2: { label: 'Verse 2', melody: 'verse',  chords: 'verse',  lyrics: 'verse2', energy: 0.55, color: '#5fd0bf', about: 'New words on the verse melody.' },
    verse3: { label: 'Verse 3', melody: 'verse',  chords: 'verse',  lyrics: 'verse3', energy: 0.60, color: '#93c9ee', about: 'One more chapter of the story.' },
    chorus: { label: 'Chorus',  melody: 'chorus', chords: 'chorus', lyrics: 'chorus', energy: 0.85, color: '#ff8f6b', about: 'Your big idea.' },
    bridge: { label: 'Bridge',  melody: 'bridge', chords: 'bridge', lyrics: 'bridge', energy: 0.70, color: '#f3a6d6', about: 'Something new before the last chorus.' },
    brk:    { label: 'Break',   melody: null,     chords: 'verse',  lyrics: null,     energy: 0.25, color: '#c9b8ff', about: 'Verse chords with no melody: a breather.' },
    outro:  { label: 'Outro',   melody: null,     chords: 'chorus', lyrics: null,     energy: 0.30, color: '#d9b98c', bars: [2, 4], ending: true, about: 'Winds down and rings out on the home chord.' }
  };
  var BLOCK_TYPES = ['intro', 'verse1', 'verse2', 'verse3', 'chorus', 'bridge', 'brk', 'outro'];
  var MAX_BLOCKS = 12;

  var STRUCTURE_PRESETS = [
    { id: 'classic', name: 'Back and forth',  blocks: ['verse1', 'chorus', 'verse2', 'chorus'] },
    { id: 'hook',    name: 'Hook first',      blocks: ['chorus', 'verse1', 'chorus', 'verse2', 'chorus'] },
    { id: 'story',   name: 'Story first',     blocks: ['verse1', 'verse2', 'chorus', 'chorus'] },
    { id: 'breathe', name: 'With a breather', blocks: ['verse1', 'chorus', 'brk', 'verse2', 'chorus'] },
    { id: 'full',    name: 'Full song',       blocks: ['intro', 'verse1', 'chorus', 'verse2', 'chorus', 'bridge', 'chorus', 'outro'] }
  ];

  function blockBars(t) { var info = SECTION_TYPES[t]; return info && info.bars ? info.bars[1] - info.bars[0] + (info.ending ? 1 : 0) : BARS_PER_SECTION; }
  function arrangementBeats(blocks) { return (blocks || []).reduce(function (s, t) { return s + blockBars(t) * BEATS_PER_BAR; }, 0); }

  function energyCurve(blocks) {
    var choruses = 0;
    return (blocks || []).map(function (t) {
      var info = SECTION_TYPES[t];
      if (!info) return 0;
      if (t === 'chorus') { choruses++; return Math.min(1, info.energy + 0.04 * (choruses - 1)); }
      return info.energy;
    });
  }

  function structureInsights(blocks) {
    blocks = blocks || [];
    var out = [];
    if (!blocks.length) return ['Add a section to begin.'];
    var count = function (t) { return blocks.filter(function (b) { return b === t; }).length; };
    var isVerse = function (t) { return t === 'verse1' || t === 'verse2' || t === 'verse3'; };
    var choruses = count('chorus'), verses = count('verse1') + count('verse2') + count('verse3');
    var first = blocks[0];
    if (first === 'chorus') out.push('Starting with the chorus puts your big idea first. Listeners hear the hook right away.');
    else if (first === 'intro') out.push('The intro sets the mood with chords before anyone sings.');
    else if (first === 'brk') out.push('Opening with a break lets the chords set the mood before any words arrive.');
    else if (first === 'bridge') out.push('Opening with the bridge is unusual. It starts somewhere unexpected.');
    else if (first === 'outro') out.push('Opening with the outro starts the song on its ending, which can feel like a flashback.');
    else out.push('Opening with a verse lets the story set the scene before the chorus arrives.');
    if (choruses === 0) out.push('No chorus here, so the song keeps moving forward like a story, without a home base to return to.');
    else if (choruses === 1) out.push('The chorus appears once, so it works like a single arrival point.');
    else out.push('The chorus comes back ' + choruses + ' times. Each return makes it more familiar, which is how a chorus starts to feel like home.');
    for (var i = 1; i < blocks.length; i++) {
      if (blocks[i] === 'chorus' && blocks[i - 1] === 'chorus') { out.push('Two choruses in a row make a bigger, repeated moment, like a crowd singing along.'); break; }
      if (isVerse(blocks[i]) && isVerse(blocks[i - 1])) { out.push('Back-to-back verses give the story more room before the chorus lands.'); break; }
    }
    if (count('bridge')) {
      var bi = blocks.indexOf('bridge');
      out.push(blocks[bi + 1] === 'chorus' ? 'The bridge brings something new right before a chorus, so that chorus feels like a homecoming.' :
        'The bridge brings new words, melody and chords. It is a change of view.');
    }
    if (count('brk')) out.push('The break gives listeners a breather. The words pause while the chords carry on.');
    if (verses && choruses) out.push('Moving between verse and chorus creates contrast: the verse sets things up, the chorus pays them off.');
    var last = blocks[blocks.length - 1];
    if (last === 'chorus') out.push('Ending on the chorus leaves the main idea ringing.');
    else if (last === 'outro') out.push('The outro winds things down and settles on the home chord.');
    else if (last === 'brk' || last === 'intro') out.push('Ending on chords alone lets the song fade out without words.');
    else if (last === 'bridge') out.push('Ending on the bridge leaves the song somewhere new and unresolved.');
    else out.push('Ending on a verse can feel open, as if the story is not finished.');
    return out;
  }

  /* ---------------- Rendering a song into timed events ---------------- */
  var CHORD_PATTERNS = {
    piano: [{ b: 0, d: 2 }, { b: 2, d: 2 }],
    strum: [{ b: 0, d: 1, dir: 'down' }, { b: 1, d: 0.5, dir: 'down' }, { b: 1.5, d: 1, dir: 'up' }, { b: 2.5, d: 0.5, dir: 'up' }, { b: 3, d: 1, dir: 'down' }],
    pad:   [{ b: 0, d: 4 }],
    organ: [{ b: 0, d: 1.5 }, { b: 1.5, d: 2.5 }],
    arp:   null
  };
  var ARP_ORDER = [0, 1, 2, 3, 2, 1, 0, 1];
  function hats(step) { var o = []; for (var b = 0; b < 4; b += step) o.push({ b: b, s: 'hat' }); return o; }
  var GROOVES = {
    none: [],
    heartbeat: [{ b: 0, s: 'kick' }, { b: 1, s: 'hat' }, { b: 2, s: 'kick' }, { b: 3, s: 'hat' }],
    backbeat: [{ b: 0, s: 'kick' }, { b: 1, s: 'snare' }, { b: 2, s: 'kick' }, { b: 2.5, s: 'kick' }, { b: 3, s: 'snare' }].concat(hats(0.5)),
    halftime: [{ b: 0, s: 'kick' }, { b: 2, s: 'snare' }, { b: 3.5, s: 'kick' }].concat(hats(1)),
    shuffle: [{ b: 0, s: 'kick' }, { b: 1, s: 'snare' }, { b: 2, s: 'kick' }, { b: 3, s: 'snare' },
      { b: 0, s: 'hat' }, { b: 0.67, s: 'hat' }, { b: 1, s: 'hat' }, { b: 1.67, s: 'hat' }, { b: 2, s: 'hat' }, { b: 2.67, s: 'hat' }, { b: 3, s: 'hat' }, { b: 3.67, s: 'hat' }],
    fourfloor: [{ b: 0, s: 'kick' }, { b: 1, s: 'kick' }, { b: 2, s: 'kick' }, { b: 3, s: 'kick' }, { b: 1, s: 'snare' }, { b: 3, s: 'snare' },
      { b: 0.5, s: 'hat' }, { b: 1.5, s: 'hat' }, { b: 2.5, s: 'hat' }, { b: 3.5, s: 'hat' }]
  };
  var DEFAULT_MIX = { lead: 0.8, chords: 0.7, bass: 0.7, drums: 0.7 };

  function sectionChords(song, type, override) {
    if (override) return override;
    var info = SECTION_TYPES[type];
    if (!info || !song || !song.chords) return [null, null, null, null];
    return song.chords[info.chords] || [null, null, null, null];
  }
  function sectionMelody(song, type, override) {
    if (override) return override;
    var info = SECTION_TYPES[type];
    if (!info || !info.melody || !song || !song.melody) return [[], [], [], []];
    return song.melody[info.melody] || [[], [], [], []];
  }

  function chordEvents(name, barBeat, style, events, off, dur) {
    var midis = voiceChord(name).map(function (m) { return m + off; });
    if (!midis.length) return;
    if (style === 'arp' && !dur) {
      var tones = midis.concat([midis[0] + 12]);
      ARP_ORDER.forEach(function (ix, k) {
        events.push({ kind: 'arp', beat: barBeat + k * 0.5, dur: 0.5, midi: tones[ix], chord: name });
      });
      return;
    }
    if (dur) {
      events.push({ kind: 'chord', style: style === 'arp' ? 'piano' : style, beat: barBeat, dur: dur, midis: midis, dir: 'down', chord: name });
      return;
    }
    (CHORD_PATTERNS[style] || CHORD_PATTERNS.piano).forEach(function (h) {
      events.push({ kind: 'chord', style: style, beat: barBeat + h.b, dur: h.d, midis: midis, dir: h.dir || 'down', chord: name });
    });
  }

  /*
   * plan: array of segments. Each segment:
   *  { type: section type or 'countin', bars?: [from, to), melody?, chords?, block?: arrangement index,
   *    melodyOn?, chordsOn?, drumsOn?, bassOn?, clicks? }
   * Returns { events, segments, totalBeats, sound, mix, key }.
   */
  function render(song, plan, soundOverride) {
    var sound = Object.assign({ lead: 'flute', chords: 'piano', groove: 'heartbeat', bass: true }, (song && song.sound) || {}, soundOverride || {});
    var key = song && KEY_MAP[song.key] ? song.key : 'C';
    var off = KEY_MAP[key].offset;
    var events = [];
    var segments = [];
    var cursor = 0;
    (plan || []).forEach(function (seg, si) {
      var start = cursor;
      if (seg.type === 'countin') {
        for (var c = 0; c < BEATS_PER_BAR; c++) events.push({ kind: 'click', beat: cursor + c, accent: c === 0 });
        cursor += BEATS_PER_BAR;
        segments.push({ index: si, block: -1, type: 'countin', label: 'Count-in', startBeat: start, endBeat: cursor, barFrom: 0, barTo: 1 });
        return;
      }
      var info = SECTION_TYPES[seg.type] || {};
      var range = seg.bars || info.bars || [0, BARS_PER_SECTION];
      var from = range[0], to = range[1];
      var melody = sectionMelody(song, seg.type, seg.melody);
      var chords = sectionChords(song, seg.type, seg.chords);
      for (var bar = from; bar < to; bar++) {
        var barBeat = cursor;
        if (seg.melodyOn !== false) {
          (melody[bar] || []).forEach(function (n, ni) {
            events.push({ kind: 'lead', beat: barBeat + n.s * STEP_BEATS, dur: n.l * STEP_BEATS, midi: degreeToMidi(n.p) + off, degree: n.p, seg: si, bar: bar, note: ni });
          });
        }
        var ch = chords[bar];
        if (hasChord(ch)) {
          if (seg.chordsOn !== false) chordEvents(ch, barBeat, sound.chords, events, off);
          if (seg.bassOn !== false && sound.bass) {
            var bn = bassNote(ch) + off;
            events.push({ kind: 'bass', beat: barBeat, dur: 1.75, midi: bn });
            events.push({ kind: 'bass', beat: barBeat + 2, dur: 1.75, midi: sound.chords === 'pad' ? bn : bn + (bn - off + 7 > 54 ? -5 : 7) });
          }
        }
        if (seg.drumsOn !== false) {
          (GROOVES[sound.groove] || []).forEach(function (d) { events.push({ kind: 'drum', beat: barBeat + d.b, sound: d.s }); });
        }
        if (seg.clicks) {
          for (var k = 0; k < BEATS_PER_BAR; k++) events.push({ kind: 'click', beat: barBeat + k, accent: k === 0 });
        }
        cursor += BEATS_PER_BAR;
      }
      if (info.ending) {
        // Final bar: the home chord rings out, with one last kick.
        if (seg.chordsOn !== false) chordEvents('C', cursor, sound.chords, events, off, 4);
        if (seg.bassOn !== false && sound.bass) events.push({ kind: 'bass', beat: cursor, dur: 3.5, midi: bassNote('C') + off });
        if (seg.drumsOn !== false && sound.groove !== 'none') events.push({ kind: 'drum', beat: cursor, sound: 'kick' });
        cursor += BEATS_PER_BAR;
        to += 1;
      }
      segments.push({ index: si, block: seg.block == null ? si : seg.block, type: seg.type, label: info.label || seg.type, startBeat: start, endBeat: cursor, barFrom: from, barTo: to });
    });
    events.sort(function (a, b) { return a.beat - b.beat; });
    var mix = Object.assign({}, DEFAULT_MIX, (song && song.mix) || {});
    return { events: events, segments: segments, totalBeats: cursor, sound: sound, mix: mix, key: key };
  }

  function arrangementPlan(song, opts) {
    opts = opts || {};
    return (song.arrangement || []).map(function (t, i) { return Object.assign({ type: t, block: i }, opts); });
  }
  function renderSong(song, soundOverride, opts) {
    var plan = arrangementPlan(song);
    if (opts && opts.countIn) plan.unshift({ type: 'countin' });
    return render(song, plan, soundOverride);
  }

  /* Where is beat b in a render? */
  function locate(rendered, beat) {
    var segs = rendered.segments;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (beat >= s.startBeat && beat < s.endBeat) {
        var rel = beat - s.startBeat;
        return { segment: i, block: s.block, type: s.type, bar: s.barFrom + Math.floor(rel / BEATS_PER_BAR), step: Math.floor((rel % BEATS_PER_BAR) / STEP_BEATS) };
      }
    }
    return null;
  }

  function secondsFor(beats, tempo) { return beats * 60 / (tempo || 92); }
  function formatTime(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }

  /* 16-bit PCM WAV from mono samples. */
  function encodeWav(samples, sampleRate) {
    var n = samples.length, buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
    function w(o, s) { for (var i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); }
    w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    w(36, 'data'); dv.setUint32(40, n * 2, true);
    for (var i = 0; i < n; i++) {
      var v = Math.max(-1, Math.min(1, samples[i]));
      dv.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
    }
    return new Uint8Array(buf);
  }

  return {
    STEPS_PER_BAR: STEPS_PER_BAR, BEATS_PER_BAR: BEATS_PER_BAR, BARS_PER_SECTION: BARS_PER_SECTION,
    STEP_BEATS: STEP_BEATS, SECTION_BEATS: SECTION_BEATS, ROWS: ROWS, MAX_BLOCKS: MAX_BLOCKS,
    KEYS: KEYS, NAME_STYLES: NAME_STYLES, CHORDS: CHORDS, CHORD_ORDER: CHORD_ORDER, NEXT: NEXT, RECIPES: RECIPES, STARTER_HOOKS: STARTER_HOOKS, EXAMPLE: EXAMPLE,
    SECTION_TYPES: SECTION_TYPES, BLOCK_TYPES: BLOCK_TYPES, STRUCTURE_PRESETS: STRUCTURE_PRESETS, GROOVES: GROOVES, DEFAULT_MIX: DEFAULT_MIX,
    setDisplay: setDisplay, getDisplay: function () { return { key: display.key, names: display.names }; },
    keyInfo: keyInfo, keyLabel: keyLabel, pretty: pretty,
    degreeToMidi: degreeToMidi, midiToFreq: midiToFreq, degreeName: degreeName, degreeLetter: degreeLetter,
    degreeColor: degreeColor, chordDisplay: chordDisplay, chordLabel: chordLabel, voiceChord: voiceChord, bassNote: bassNote,
    chordToneDegrees: chordToneDegrees, hasChord: hasChord, chordInfo: chordInfo, brightness: brightness, describeProgression: describeProgression,
    placeNote: placeNote, setPitch: setPitch, resizeNote: resizeNote, moveNote: moveNote, deleteNote: deleteNote, shiftMelody: shiftMelody,
    normalizeBar: normalizeBar, cloneBar: cloneBar, countNotes: countNotes, melodyStats: melodyStats,
    landsOnChordTone: landsOnChordTone, melodyShape: melodyShape, sketchMelody: sketchMelody, sketchRhythm: sketchRhythm, makeRng: makeRng,
    energyCurve: energyCurve, structureInsights: structureInsights, blockBars: blockBars, arrangementBeats: arrangementBeats,
    render: render, renderSong: renderSong, arrangementPlan: arrangementPlan, locate: locate,
    secondsFor: secondsFor, formatTime: formatTime, encodeWav: encodeWav
  };
});
