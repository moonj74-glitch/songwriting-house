/*
 * Songwriting House — creative challenges ("stamps").
 * Stamps reward trying things, never "good" or "bad" results.
 */
(function (root, factory) {
  var deps = root && root.SWH && root.SWH.Music ? [root.SWH.Music, root.SWH.Lyrics] :
    (typeof require === 'function' ? [require('./music.js'), require('./lyrics.js')] : [null, null]);
  var mod = factory(deps[0], deps[1]);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  if (root) { root.SWH = root.SWH || {}; root.SWH.Stamps = mod; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (M, L) {
  'use strict';

  function allLines(s) { return s.lyrics.verse1.concat(s.lyrics.chorus, s.lyrics.verse2, s.lyrics.verse3, s.lyrics.bridge); }
  /* Chords a Song Spark put in earn no chord stamps until the player changes any of them. */
  function sparkKey(s) { return s.chords.verse.join() + '|' + s.chords.chorus.join(); }
  function sparkUntouched(s) { return !!(s.stats && s.stats.sparkChords) && s.stats.sparkChords === sparkKey(s); }
  function allChords(s) { return (sparkUntouched(s) ? [] : s.chords.verse.concat(s.chords.chorus)).concat(s.chords.bridge).filter(Boolean); }
  var SECTIONS = ['verse1', 'chorus', 'verse2', 'verse3', 'bridge'];

  var LIST = [
    { id: 'color', room: 'lyrics', name: 'Color Painter', hint: 'Use a color word in your lyrics.',
      msg: 'A color word! Colors help listeners picture the scene.',
      test: function (s) { return allLines(s).some(L.hasColorWord); } },
    { id: 'short', room: 'lyrics', name: 'Few Words', hint: 'Write a line with five words or fewer.',
      msg: 'Five words or fewer. Short lines leave room to breathe.',
      test: function (s) { return allLines(s).some(function (l) { var n = L.words(l).length; return n > 0 && n <= 5; }); } },
    { id: 'rhyme', room: 'lyrics', name: 'Rhyme Finder', hint: 'Make two line endings in one section rhyme.',
      msg: 'Two line endings rhyme. Your ear caught it.',
      test: function (s) { return SECTIONS.some(function (k) { return L.rhymeScheme(s.lyrics[k]).anyRhyme; }); } },
    { id: 'freeverse', room: 'lyrics', name: 'Free Verse', hint: 'Fill a section with four lines that do not rhyme.',
      msg: 'Four lines, no rhymes. Rhyme was never required.',
      test: function (s) {
        return SECTIONS.some(function (k) {
          return s.lyrics[k].every(function (l) { return l.trim(); }) && !L.rhymeScheme(s.lyrics[k]).anyRhyme;
        });
      } },
    { id: 'verse2', room: 'lyrics', name: 'Second Chapter', hint: 'Write at least two lines of verse 2.',
      msg: 'Verse 2 is moving the story forward.',
      test: function (s) { return s.lyrics.verse2.filter(function (l) { return l.trim(); }).length >= 2; } },

    { id: 'longnote', room: 'melody', name: 'Hold That Note', hint: 'Use a note that lasts two beats or longer.',
      msg: 'A long note gives a singer room to stretch out.',
      test: function (s) { return Math.max(M.melodyStats(s.melody.verse).longest, M.melodyStats(s.melody.chorus).longest) >= 4; } },
    { id: 'rhythmmix', room: 'melody', name: 'Rhythm Mixer', hint: 'Use three different note lengths in one melody.',
      msg: 'Three different note lengths. That mix gives a melody its rhythm.',
      test: function (s) { return M.melodyStats(s.melody.verse).distinctLengths >= 3 || M.melodyStats(s.melody.chorus).distinctLengths >= 3; } },
    { id: 'leap', room: 'melody', name: 'Big Leap', hint: 'Jump four or more rows between two notes in a row.',
      msg: 'A big leap. Jumps like that grab the ear.',
      test: function (s) { return Math.max(M.melodyStats(s.melody.verse).maxLeap, M.melodyStats(s.melody.chorus).maxLeap) >= 4; } },
    { id: 'landing', room: 'melody', name: 'Landing Spot', hint: 'End a bar on a glowing chord note (after choosing chords).',
      msg: 'That bar ends on a chord note, so it sounds settled.',
      test: function (s) { return M.landsOnChordTone(s.melody.verse, s.chords.verse) || M.landsOnChordTone(s.melody.chorus, s.chords.chorus); } },
    { id: 'twomoods', room: 'melody', name: 'Two Moods', hint: 'Make the chorus melody sit higher, on average, than the verse.',
      msg: 'The chorus sits higher than the verse. Lots of writers use that lift.',
      test: function (s) {
        var v = M.melodyStats(s.melody.verse), c = M.melodyStats(s.melody.chorus);
        return v.count > 0 && c.count > 0 && c.average >= v.average + 1;
      } },
    { id: 'sketch', room: 'melody', name: 'Sketch Artist', hint: "Ask Pip to sketch a melody from your words, then shape it.",
      msg: 'A sketch is a starting point. Every note is yours to change.',
      test: function (s) { return s.stats.sketched; } },

    { id: 'minor', room: 'chords', name: 'Light and Shade', hint: 'Use a minor chord.',
      msg: 'A minor chord adds shade.',
      test: function (s) { return allChords(s).some(function (c) { return M.CHORDS[c].quality === 'minor'; }); } },
    { id: 'spice', room: 'chords', name: 'Spice Jar', hint: 'Use one of the spice-jar chords.',
      msg: 'A spice-jar chord steps outside the key.',
      test: function (s) { return allChords(s).some(function (c) { return M.CHORDS[c].spice; }); } },
    { id: 'taste', room: 'chords', name: 'Taste Tester', hint: 'Play the before and after of a chord change.',
      msg: 'Comparing versions side by side is how writers decide.',
      test: function (s) { return s.stats.compareUsed; } },
    { id: 'twoflavors', room: 'chords', name: 'Two Flavors', hint: 'Give the chorus a different progression from the verse.',
      msg: 'Different chords for verse and chorus create contrast.',
      test: function (s) {
        return !sparkUntouched(s) && s.chords.verse.every(Boolean) && s.chords.chorus.every(Boolean) && s.chords.verse.join() !== s.chords.chorus.join();
      } },

    { id: 'hookfirst', room: 'structure', name: 'Hook First', hint: 'Start an arrangement with the chorus.',
      msg: 'Chorus first. Your big idea arrives right away.',
      test: function (s) { return s.arrangement[0] === 'chorus'; } },
    { id: 'architect', room: 'structure', name: 'Architect', hint: 'Listen to three different arrangements.',
      msg: 'Three arrangements tried. Now you know how each one feels.',
      test: function (s) { return s.stats.arrangements.length >= 3; } },
    { id: 'breather', room: 'structure', name: 'Breather', hint: 'Add a break to an arrangement.',
      msg: 'A break lets the music breathe between the words.',
      test: function (s) { return s.arrangement.indexOf('brk') !== -1; } },
    { id: 'bridge', room: 'structure', name: 'Bridge Builder', hint: 'Put a bridge with its own words, melody or chords into your arrangement.',
      msg: 'A bridge! It takes the song somewhere new before coming home.',
      test: function (s) {
        return s.arrangement.indexOf('bridge') !== -1 &&
          (s.lyrics.bridge.some(function (l) { return l.trim(); }) || M.countNotes(s.melody.bridge) > 0 || s.chords.bridge.some(Boolean));
      } },
    { id: 'bookends', room: 'structure', name: 'Bookends', hint: 'Use both an intro and an outro.',
      msg: 'An intro and an outro frame the whole song.',
      test: function (s) { return s.arrangement.indexOf('intro') !== -1 && s.arrangement.indexOf('outro') !== -1; } },

    { id: 'soundswap', room: 'studio', name: 'Sound Explorer', hint: 'Change an instrument sound in the studio.',
      msg: 'New sound, same song. Instruments change the whole mood.',
      test: function (s) { return s.stats.soundsChanged; } },
    { id: 'tempo', room: 'studio', name: 'Tempo Traveler', hint: 'Play your song at two different tempos.',
      msg: 'Two tempos tried. Speed changes how a song feels.',
      test: function (s) { return s.stats.tempos.length >= 2; } },
    { id: 'newkey', room: 'studio', name: 'New Key', hint: 'Play your song in a different key.',
      msg: 'Same song, new key. Everything moved together.',
      test: function (s) {
        // Compare with the key the song started in; older songs without one fall back to the first key played, then C.
        var start = s.stats.startKey || s.stats.keys[0] || 'C';
        return s.stats.keys.some(function (k) { return k !== start; });
      } },
    { id: 'mixer', room: 'studio', name: 'Sound Engineer', hint: 'Change the volume of one part on the mixer.',
      msg: 'Balancing the parts changes what stands out.',
      test: function (s) { return s.stats.mixed; } },
    { id: 'frontrow', room: 'studio', name: 'Front Row', hint: 'Listen to your whole song from start to finish.',
      msg: 'You heard the whole thing, start to finish.',
      test: function (s) { return s.stats.fullPlays >= 1; } },
    { id: 'shelf', room: 'studio', name: 'On the Shelf', hint: 'Save a song to your Song Shelf.',
      msg: 'You used the Song Shelf. Check the save status and keep a backup.',
      test: function (s) { return s.flags.saved; } },
    { id: 'encore', room: 'house', name: 'Encore', hint: 'Start a second song.',
      msg: 'A second song! Your shelf is growing.',
      test: function (s, ctx) { return (ctx && ctx.songCount) >= 2; } }
  ];

  /* Returns newly earned stamps and records them in profile.stamps. */
  function check(song, profile, ctx) {
    var earned = [];
    if (!song || !profile) return earned;
    LIST.forEach(function (st) {
      if (profile.stamps[st.id]) return;
      var ok = false;
      try { ok = !!st.test(song, ctx || {}); } catch (e) { ok = false; }
      if (ok) {
        profile.stamps[st.id] = { at: Date.now(), song: song.title };
        earned.push(st);
      }
    });
    return earned;
  }

  function forRoom(room) { return LIST.filter(function (s) { return s.room === room; }); }
  function byId(id) { return LIST.filter(function (s) { return s.id === id; })[0] || null; }

  return { LIST: LIST, check: check, forRoom: forRoom, byId: byId, sparkKey: sparkKey };
});
