/*
 * Songwriting House — Adventures (SWH PLANv2 #7): playful constraints hosted by the guides.
 * Each one is recognised from the song as it is now (nothing is saved), and is
 * "explored", never passed or failed. They spot a musical pattern, not intent.
 */
(function (root, factory) {
  var mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  if (root) { root.SWH = root.SWH || {}; root.SWH.Adventures = mod; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SECS = ['verse', 'chorus', 'bridge'];
  var COMMON = ['that', 'this', 'with', 'from', 'have', 'your', 'what', 'when', 'they', 'will', 'just', 'there', 'then', 'into', 'were', 'been', 'only', 'like'];
  function filled(lines) { return (lines || []).filter(function (l) { return String(l || '').trim(); }); }
  function norm(l) { return String(l || '').trim().toLowerCase(); }
  function bigWords(lines) {
    var out = {};
    filled(lines).join(' ').toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/).forEach(function (w) {
      w = w.replace(/^'+|'+$/g, '');
      if (w.length >= 4 && COMMON.indexOf(w) === -1) out[w] = true;
    });
    return out;
  }
  function secs(s) { return SECS.filter(function (k) { return k !== 'bridge' || (s.arrangement || []).indexOf('bridge') !== -1; }); }
  function bars(s) { var all = []; secs(s).forEach(function (k) { (s.melody[k] || []).forEach(function (b) { all.push(b || []); }); }); return all; }
  function runIn(bar, dir) { // three successive notes moving one way
    var n = bar.slice().sort(function (a, b) { return a.s - b.s; });
    for (var i = 2; i < n.length; i++) if ((n[i].p - n[i - 1].p) * dir > 0 && (n[i - 1].p - n[i - 2].p) * dir > 0) return true;
    return false;
  }
  function full(ch) { return (ch || []).length === 4 && ch.every(Boolean); }

  var LIST = [
    { id: 'twice', guide: 'quill', room: 'lyrics', title: 'Tell It Twice',
      prompt: 'Tell one idea two ways: let a word from your verse come back in your chorus.',
      test: function (s) { var v = bigWords(s.lyrics.verse1), c = bigWords(s.lyrics.chorus); return Object.keys(v).some(function (w) { return c[w]; }); } },
    { id: 'windows', guide: 'quill', room: 'lyrics', title: 'Four Little Windows',
      prompt: 'Paint four small moments: fill all four lines of verse 1.',
      test: function (s) { return filled(s.lyrics.verse1).length === 4; } },
    { id: 'story', guide: 'quill', room: 'lyrics', title: 'Change the Story',
      prompt: 'Give verse 2 a new scene: four lines, none of them copied from verse 1.',
      test: function (s) { var one = s.lyrics.verse1.map(norm); return filled(s.lyrics.verse2).length === 4 && s.lyrics.verse2.every(function (l) { return one.indexOf(norm(l)) === -1; }); } },
    { id: 'echobird', guide: 'pip', room: 'melody', title: 'Echo Bird',
      prompt: 'Make a little idea come back: repeat a bar later in the same melody, with another bar between.',
      test: function (s) {
        return secs(s).some(function (k) {
          var b = (s.melody[k] || []).map(function (x) { return JSON.stringify(x || []); });
          for (var i = 0; i < b.length; i++) for (var j = i + 2; j < b.length; j++) if (b[i] !== '[]' && b[i] === b[j]) return true;
          return false;
        });
      } },
    { id: 'mirror', guide: 'pip', room: 'melody', title: 'Mirror Pond',
      prompt: 'Let one bar climb three notes in a row, and another bar fall three in a row.',
      test: function (s) { var all = bars(s); return all.some(function (b, i) { return runIn(b, 1) && all.some(function (c, j) { return j !== i && runIn(c, -1); }); }); } },
    { id: 'breath', guide: 'pip', room: 'melody', title: 'Breathing Space',
      prompt: 'Leave a breath: a gap of at least half a beat between two notes in one bar.',
      test: function (s) {
        return bars(s).some(function (b) {
          var n = b.slice().sort(function (x, y) { return x.s - y.s; });
          for (var i = 1; i < n.length; i++) if (n[i].s > n[i - 1].s + n[i - 1].l) return true;
          return false;
        });
      } },
    { id: 'home', guide: 'bramble', room: 'chords', title: 'Home and Away',
      prompt: 'Wander and come home: start and end one chord pot on the same chord, with something different between.',
      test: function (s) { return secs(s).some(function (k) { var c = s.chords[k]; return full(c) && c[0] === c[3] && (c[1] !== c[0] || c[2] !== c[0]); }); } },
    { id: 'paths', guide: 'bramble', room: 'chords', title: 'Two Different Paths',
      prompt: 'Give your verse and your chorus different chord journeys, four chords each.',
      test: function (s) { return full(s.chords.verse) && full(s.chords.chorus) && s.chords.verse.join() !== s.chords.chorus.join(); } },
    { id: 'longway', guide: 'timber', room: 'structure', title: 'The Long Way Round',
      prompt: 'Stretch your song out to seven sections or more.',
      test: function (s) { return s.arrangement.length >= 7; } },
    { id: 'visitor', guide: 'timber', room: 'structure', title: 'Unexpected Visitor',
      prompt: 'Let the bridge turn up between two visits to the chorus.',
      test: function (s) { var a = s.arrangement; return a.some(function (t, i) { return t === 'bridge' && a.slice(0, i).indexOf('chorus') !== -1 && a.slice(i + 1).indexOf('chorus') !== -1; }); } },
    { id: 'nightowl', guide: 'echo', room: 'studio', title: 'Night Owl Tempo',
      prompt: 'Try your song at 72 beats per minute or slower and hear what it becomes.',
      test: function (s) { return s.tempo <= 72; } },
    { id: 'clothes', guide: 'echo', room: 'studio', title: 'Change of Clothes',
      prompt: 'Give your melody a new voice: choose an instrument other than the flute.',
      test: function (s) { return !!s.sound && s.sound.lead !== 'flute'; } }
  ];

  /* Which adventures the song shows right now (ids). */
  function explored(song) {
    if (!song) return [];
    return LIST.filter(function (a) { try { return !!a.test(song); } catch (e) { return false; } }).map(function (a) { return a.id; });
  }
  return { LIST: LIST, explored: explored };
});
