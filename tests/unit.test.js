/* Unit tests for the pure game logic. Run: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/music.js');
const L = require('../js/lyrics.js');
const S = require('../js/store.js');
const ST = require('../js/stamps.js');

test('scale degrees map to C major pitches', () => {
  assert.equal(M.degreeToMidi(0), 60);
  assert.equal(M.degreeToMidi(2), 64);
  assert.equal(M.degreeToMidi(7), 72);
  assert.equal(M.degreeToMidi(11), 79);
  assert.equal(M.degreeName(11), 'G5');
  assert.ok(Math.abs(M.midiToFreq(69) - 440) < 1e-9);
});

test('chord voicings and chord tones', () => {
  assert.deepEqual(M.voiceChord('C'), [52, 55, 60]);
  assert.deepEqual(M.voiceChord('G'), [55, 59, 62]);
  assert.equal(M.bassNote('C'), 48);
  assert.deepEqual(M.chordToneDegrees('C'), [0, 2, 4, 7, 9, 11]);
  M.CHORD_ORDER.forEach((c) => assert.equal(M.voiceChord(c).length, 3, c));
});

test('placing notes keeps a bar monophonic and inside the bar', () => {
  let r = M.placeNote([], 0, 4, 2);
  assert.deepEqual(r.bar, [{ s: 0, l: 4, p: 2 }]);
  r = M.placeNote(r.bar, 2, 2, 5); // lands inside the first note: first note shortens
  assert.deepEqual(r.bar, [{ s: 0, l: 2, p: 2 }, { s: 2, l: 2, p: 5 }]);
  r = M.placeNote(r.bar, 6, 8, 1); // clipped at bar end
  assert.deepEqual(r.bar[2], { s: 6, l: 2, p: 1 });
  r = M.placeNote(r.bar, 2, 8, 0); // replaces the note at step 2; clipped by next note
  assert.deepEqual(r.bar[1], { s: 2, l: 4, p: 0 });
});

test('resize, move, pitch and delete respect neighbours', () => {
  const bar = [{ s: 0, l: 2, p: 0 }, { s: 4, l: 2, p: 1 }];
  assert.equal(M.resizeNote(bar, 0, 2).ok, true);
  const blocked = M.resizeNote(bar, 0, 3);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'blocked');
  assert.equal(M.resizeNote(bar, 1, 3).reason, 'barline');
  assert.equal(M.resizeNote([{ s: 0, l: 1, p: 0 }], 0, -1).reason, 'shortest');
  assert.equal(M.moveNote(bar, 0, 2).ok, true);
  assert.equal(M.moveNote(bar, 0, 3).ok, false);
  assert.equal(M.setPitch(bar, 1, 11).bar[1].p, 11);
  assert.equal(M.deleteNote(bar, 0).bar.length, 1);
  assert.equal(bar.length, 2, 'inputs are not mutated');
});

test('normalizeBar repairs overlaps and junk', () => {
  const out = M.normalizeBar([{ s: 4, l: 9, p: 3 }, { s: 0, l: 6, p: 99 }, null, { s: 'x' }, { s: 4, l: 1, p: 1 }]);
  assert.deepEqual(out, [{ s: 0, l: 4, p: 11 }, { s: 4, l: 4, p: 3 }]);
});

function sampleSong() {
  const s = S.createSong({ title: 'Test' });
  s.lyrics.verse1[0] = 'I walk the road at night';
  s.lyrics.chorus[0] = 'Home is a light';
  s.melody.verse[0] = [{ s: 0, l: 2, p: 2 }, { s: 2, l: 2, p: 4 }];
  s.melody.chorus[0] = [{ s: 0, l: 8, p: 7 }];
  s.chords.verse = ['C', 'G', 'Am', 'F'];
  s.chords.chorus = ['F', 'G', 'C', 'C'];
  return s;
}

test('rendering a song produces timed events for every section', () => {
  const s = sampleSong();
  const r = M.renderSong(s);
  assert.equal(r.totalBeats, 4 * 16);
  assert.equal(r.segments.length, 4);
  const lead = r.events.filter((e) => e.kind === 'lead');
  assert.equal(lead.length, 2 + 1 + 2 + 1); // verse1, chorus, verse2 (same melody), chorus
  assert.equal(lead[0].beat, 0);
  assert.equal(lead[2].midi, 72); // chorus starts with C5
  assert.equal(lead[2].beat, 16);
  assert.ok(r.events.some((e) => e.kind === 'chord'));
  assert.ok(r.events.some((e) => e.kind === 'drum'));
  // Sorted by time
  for (let i = 1; i < r.events.length; i++) assert.ok(r.events[i].beat >= r.events[i - 1].beat);
  // Break blocks have chords but no melody
  s.arrangement = ['brk'];
  const b = M.renderSong(s);
  assert.equal(b.events.filter((e) => e.kind === 'lead').length, 0);
  assert.ok(b.events.filter((e) => e.kind === 'chord').length > 0);
});

test('sound choices change the rendered events', () => {
  const s = sampleSong();
  const piano = M.renderSong(s).events.filter((e) => e.kind === 'chord').length;
  s.sound.chords = 'strum';
  const strum = M.renderSong(s).events.filter((e) => e.kind === 'chord').length;
  s.sound.chords = 'arp';
  const arp = M.renderSong(s).events.filter((e) => e.kind === 'arp').length;
  assert.notEqual(piano, strum);
  assert.ok(arp > 0);
  s.sound.groove = 'none';
  assert.equal(M.renderSong(s).events.filter((e) => e.kind === 'drum').length, 0);
});

test('locate finds the section, bar and step for a beat', () => {
  const r = M.renderSong(sampleSong());
  assert.deepEqual(M.locate(r, 0), { segment: 0, block: 0, type: 'verse1', bar: 0, step: 0 });
  assert.deepEqual(M.locate(r, 21.5), { segment: 1, block: 1, type: 'chorus', bar: 1, step: 3 });
  assert.equal(M.locate(r, 999), null);
});

test('structure insights describe without judging', () => {
  const lines = M.structureInsights(['chorus', 'verse1', 'chorus', 'chorus']);
  assert.ok(lines.some((l) => /chorus first/i.test(l) || /hook/i.test(l)));
  assert.ok(lines.some((l) => /in a row/i.test(l)));
  const all = M.structureInsights(['verse1', 'brk']).join(' ') + M.structureInsights(['chorus']).join(' ');
  assert.ok(!/\b(good|bad|wrong|better|worse)\b/i.test(all), 'no judgemental words');
  assert.ok(!/\b(good|bad|wrong|better|worse)\b/i.test(M.CHORD_ORDER.map((c) => M.describeProgression([c, c, c, c])).join(' ')));
});

test('syllable counting is approximately right', () => {
  const cases = { night: 1, walking: 2, beautiful: 3, the: 1, tomorrow: 3, home: 1, morning: 2, fire: 1, little: 2 };
  for (const [w, n] of Object.entries(cases)) assert.equal(L.syllablesInWord(w), n, w);
  assert.equal(L.countLineSyllables('I walk the road at night'), 6);
  assert.equal(L.syllableChunks('walking home').length, 3);
});

test('rhyme detection and suggestions', () => {
  assert.equal(L.familyOf('night'), L.familyOf('bright'));
  assert.equal(L.familyOf('despite'), L.familyOf('kite'));
  assert.equal(L.familyOf('rain'), L.familyOf('lane'));
  assert.notEqual(L.familyOf('night'), L.familyOf('day'));
  const sch = L.rhymeScheme(['I walk at night', 'all through the day', 'under the light', 'I go away']);
  assert.deepEqual(sch.letters, ['A', 'B', 'A', 'B']);
  assert.equal(sch.anyRhyme, true);
  assert.equal(L.rhymeScheme(['one line', 'two words', 'three', '']).anyRhyme, false);
  const r = L.rhymesWith('home');
  assert.ok(r.perfect.includes('roam'));
  assert.ok(r.near.includes('alone'));
});

test('song model: create, normalize, readiness and unlocking', () => {
  const s = S.createSong();
  assert.equal(S.roomUnlocked(s, 'lyrics'), true);
  assert.equal(S.roomUnlocked(s, 'melody'), false);
  s.lyrics.verse1[0] = 'hello';
  s.lyrics.chorus[0] = 'world';
  S.advanceReached(s);
  assert.equal(S.roomUnlocked(s, 'melody'), true);
  assert.equal(S.roomUnlocked(s, 'chords'), false);
  const free = S.createSong({ mode: 'free' });
  assert.equal(S.roomUnlocked(free, 'studio'), true);
  const n = S.normalizeSong({ title: '  ', tempo: 999, arrangement: ['break', 'nope', 'chorus'], chords: { verse: ['C', 'X'] }, sound: { lead: 'kazoo' } });
  assert.equal(n.title, 'Untitled Song');
  assert.equal(n.tempo, 140);
  assert.deepEqual(n.arrangement, ['brk', 'chorus']);
  assert.deepEqual(n.chords.verse, ['C', null, null, null]);
  assert.equal(n.sound.lead, 'flute');
  assert.equal(S.normalizeSong(null), null);
});

test('library saves, lists and reopens songs; second song does not overwrite the first', () => {
  const storage = S.memoryStorage();
  const lib = S.makeLibrary(storage);
  const a = sampleSong();
  assert.equal(lib.save(a), true);
  const b = S.createSong({ title: 'Second' });
  b.updatedAt = a.updatedAt + 10;
  lib.save(b);
  const lib2 = S.makeLibrary(storage); // simulate reload
  assert.equal(lib2.count(), 2);
  const again = lib2.get(a.id);
  assert.deepEqual(again.lyrics, a.lyrics);
  assert.deepEqual(again.melody, a.melody);
  assert.deepEqual(again.chords, a.chords);
  assert.equal(lib2.list()[0].title, 'Second');
  lib2.remove(b.id);
  assert.equal(S.makeLibrary(storage).count(), 1);
});

test('export/import round-trips songs; text sheet includes lyrics and chords', () => {
  const a = sampleSong();
  const json = S.exportSongs([a]);
  const res = S.importText(json);
  assert.equal(res.songs.length, 1);
  assert.deepEqual(res.songs[0].melody, a.melody);
  assert.equal(S.importText('not json').songs.length, 0);
  assert.equal(S.importText('{"hello":1}').songs.length, 0);
  assert.equal(S.importText(JSON.stringify(a)).songs.length, 1, 'bare song object accepted');
  const txt = S.songToText(a);
  assert.match(txt, /I walk the road at night/);
  assert.match(txt, /\[Chorus\]/);
  assert.match(txt, /C {5}I walk/);
  assert.equal(S.safeFileStem('My/Song: "Wow"!'), 'MySong Wow');
});

test('stamps reward attempts and are only earned once', () => {
  const s = sampleSong();
  s.lyrics.verse1[1] = 'The blue door is open';
  const profile = { stamps: {} };
  const first = ST.check(s, profile, { songCount: 1 }).map((x) => x.id);
  assert.ok(first.includes('color'));
  assert.ok(first.includes('longnote'));
  assert.ok(first.includes('minor'));
  assert.ok(!first.includes('encore'));
  assert.equal(ST.check(s, profile, { songCount: 1 }).length, 0);
  assert.deepEqual(ST.check(s, profile, { songCount: 2 }).map((x) => x.id), ['encore']);
  ST.LIST.forEach((st) => assert.ok(!/\b(good|bad|wrong)\b/i.test(st.msg + st.hint), st.id));
});

/* ---------------- 1.0 features ---------------- */

test('keys transpose playback and rename chords and notes', () => {
  const s = sampleSong();
  const inC = M.renderSong(s).events.filter((e) => e.kind === 'lead')[0].midi;
  s.key = 'D';
  const inD = M.renderSong(s);
  assert.equal(inD.events.filter((e) => e.kind === 'lead')[0].midi, inC + 2);
  assert.equal(inD.key, 'D');
  assert.equal(M.chordDisplay('C', 'D'), 'D');
  assert.equal(M.chordDisplay('Am', 'D'), 'Bm');
  assert.equal(M.chordDisplay('Bb', 'D'), 'C');
  assert.equal(M.chordDisplay('Bb', 'C'), 'B♭');
  assert.equal(M.chordDisplay('Dm', 'Eb'), 'Fm');
  assert.equal(M.chordDisplay('G', 'A'), 'E');
  assert.equal(M.degreeName(2, 'D', 'letters'), 'F♯4');
  assert.equal(M.degreeName(0, 'Bb', 'letters'), 'B♭3');
  assert.equal(M.degreeName(0, 'G', 'letters'), 'G3');
  assert.equal(M.degreeName(7, 'C', 'solfege'), 'do′');
  assert.equal(M.degreeName(4, 'C', 'numbers'), '5');
  for (const k of M.KEYS) {
    // every key keeps the melody inside a singable range
    assert.ok(M.degreeToMidi(0, k.id) >= 55 && M.degreeToMidi(11, k.id) <= 84, k.id);
  }
});

test('every chord in every key has a name, Roman numeral and voicing', () => {
  for (const k of M.KEYS) for (const c of M.CHORD_ORDER) {
    assert.match(M.chordDisplay(c, k.id), /^[A-G][♯♭]?m?$/, k.id + ' ' + c);
  }
  for (const c of M.CHORD_ORDER) { assert.ok(M.CHORDS[c].roman); assert.equal(M.voiceChord(c).length, 3); assert.ok(M.NEXT[c].length); }
});

test("Pip's sketch fits syllables, stays in range and lands on chord tones", () => {
  const syl = [6, 8, 3, 0];
  const chords = ['C', 'G', 'Am', 'F'];
  const bars = M.sketchMelody(syl, chords, { seed: 42, center: 4, defaultNotes: 4 });
  assert.deepEqual(bars.map((b) => b.length), [6, 8, 3, 4]);
  bars.forEach((bar, i) => {
    assert.deepEqual(M.normalizeBar(bar), bar, 'valid, sorted, non-overlapping');
    const end = bar[bar.length - 1];
    assert.ok(end.s + end.l <= 8);
    assert.ok(M.chordToneDegrees(chords[i]).includes(end.p), 'bar ' + i + ' ends on a chord tone');
    assert.ok(M.chordToneDegrees(chords[i]).includes(bar[0].p), 'bar ' + i + ' starts on a chord tone');
  });
  assert.deepEqual(M.sketchMelody(syl, chords, { seed: 42 }), M.sketchMelody(syl, chords, { seed: 42 }), 'same seed, same sketch');
  assert.notDeepEqual(M.sketchMelody(syl, chords, { seed: 42 }), M.sketchMelody(syl, chords, { seed: 7 }));
  for (let n = 1; n <= 8; n++) {
    const r = M.sketchRhythm(n, M.makeRng(n));
    assert.equal(r.length, n);
    assert.ok(r[r.length - 1].s + r[r.length - 1].l <= 8);
  }
});

test('bridge, verse 3, intro and outro render with the right material and length', () => {
  const s = sampleSong();
  s.melody.bridge[0] = [{ s: 0, l: 4, p: 9 }];
  s.chords.bridge = ['Dm', 'G', 'Em', 'Am'];
  s.arrangement = ['intro', 'verse1', 'bridge', 'verse3', 'outro'];
  const r = M.renderSong(s);
  assert.equal(r.totalBeats, 8 + 16 + 16 + 16 + 12);
  assert.equal(M.arrangementBeats(s.arrangement), r.totalBeats);
  const leads = r.events.filter((e) => e.kind === 'lead');
  assert.equal(leads.filter((e) => e.beat < 8).length, 0, 'intro has no melody');
  assert.ok(leads.some((e) => e.midi === M.degreeToMidi(9) && e.beat === 24), 'bridge melody plays');
  const lastChord = r.events.filter((e) => e.kind === 'chord').pop();
  assert.equal(lastChord.chord, 'C');
  assert.equal(lastChord.beat, r.totalBeats - 4, 'outro ends on a held home chord');
  assert.ok(M.structureInsights(s.arrangement).some((t) => /intro/i.test(t)));
  assert.ok(M.structureInsights(['verse1', 'bridge', 'chorus']).some((t) => /homecoming/i.test(t)));
});

test('count-in, new grooves, chord sounds and mixer levels', () => {
  const s = sampleSong();
  const r = M.renderSong(s, null, { countIn: true });
  assert.equal(r.segments[0].type, 'countin');
  assert.equal(r.events.filter((e) => e.kind === 'click').length, 4);
  assert.equal(r.events.filter((e) => e.kind === 'lead')[0].beat, 4);
  assert.equal(M.locate(r, 5).block, 0);
  for (const g of Object.keys(M.GROOVES)) { s.sound.groove = g; M.renderSong(s); }
  s.sound.groove = 'fourfloor';
  assert.equal(M.renderSong(s).events.filter((e) => e.kind === 'drum' && e.sound === 'kick' && e.beat < 4).length, 4);
  s.sound.chords = 'organ';
  assert.ok(M.renderSong(s).events.some((e) => e.kind === 'chord' && e.style === 'organ'));
  s.mix.drums = 0;
  assert.equal(M.renderSong(s).mix.drums, 0);
});

test('WAV encoding produces a valid 16-bit PCM file', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1, 2]);
  const bytes = M.encodeWav(samples, 22050);
  const dv = new DataView(bytes.buffer);
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...bytes.slice(8, 12)), 'WAVE');
  assert.equal(dv.getUint32(24, true), 22050);
  assert.equal(dv.getUint16(34, true), 16);
  assert.equal(dv.getUint32(40, true), samples.length * 2);
  assert.equal(bytes.length, 44 + samples.length * 2);
  assert.equal(dv.getInt16(44 + 3 * 2, true), 32767);
  assert.equal(dv.getInt16(44 + 5 * 2, true), 32767, 'clipped');
});

test('v0.1 songs load into the 1.0 model without losing anything', () => {
  const old = {
    schema: 1, id: 'sold123', title: 'Old Song', tempo: 100,
    sound: { lead: 'flute', chords: 'piano', groove: 'backbeat', bass: true },
    lyrics: { verse1: ['a', '', '', ''], chorus: ['b', '', '', ''], verse2: ['', '', '', ''] },
    melody: { verse: [[{ s: 0, l: 2, p: 3 }], [], [], []], chorus: [[{ s: 0, l: 8, p: 7 }], [], [], []] },
    chords: { verse: ['C', 'G', 'Am', 'F'], chorus: ['F', 'G', 'C', 'C'] },
    arrangement: ['verse1', 'chorus', 'brk'], flags: { reached: 4, structureOK: true, studioPlayed: true, saved: true }
  };
  const n = S.normalizeSong(old);
  assert.equal(n.schema, 2);
  assert.equal(n.key, 'C');
  assert.deepEqual(n.lyrics.bridge, ['', '', '', '']);
  assert.deepEqual(n.melody.bridge, [[], [], [], []]);
  assert.deepEqual(n.chords.bridge, [null, null, null, null]);
  assert.deepEqual(n.melody.verse, old.melody.verse);
  assert.deepEqual(n.arrangement, old.arrangement);
  assert.deepEqual(n.mix, M.DEFAULT_MIX);
  assert.equal(S.roomReady(n, 'studio'), true);
  const weird = S.normalizeSong({ key: 'H', mix: { lead: 7, drums: -1, bass: 'x' }, arrangement: ['intro', 'bridge', 'outro', 'verse3', 'x'] });
  assert.equal(weird.key, 'C');
  assert.deepEqual(weird.mix, { lead: 1, chords: M.DEFAULT_MIX.chords, bass: M.DEFAULT_MIX.bass, drums: 0 });
  assert.deepEqual(weird.arrangement, ['intro', 'bridge', 'outro', 'verse3']);
});

test('settings, sparks, glossary and text sheet for new sections', () => {
  const st = S.normalizeSettings({ textSize: 'large', names: 'solfege', motion: 'x', volume: 3, countIn: true });
  assert.deepEqual(st, { textSize: 'large', names: 'solfege', motion: 'full', volume: 1, countIn: true });
  assert.deepEqual(S.normalizeSettings(null).names, 'letters');
  assert.ok(L.GLOSSARY.length >= 15 && L.SPARK_RULES.length >= 10);
  const s = sampleSong();
  s.key = 'G';
  s.lyrics.bridge[0] = 'Something new';
  s.chords.bridge = ['Dm', 'G', 'Em', 'Am'];
  s.arrangement = ['intro', 'verse1', 'bridge', 'outro'];
  const txt = S.songToText(s);
  assert.match(txt, /Key of G major/);
  assert.match(txt, /\[Bridge\]/);
  assert.match(txt, /Am {4}Something new/);
  assert.match(txt, /\(final chord\)/);
  assert.match(txt, /G {5}I walk the road/, 'verse chord C shows as G in the key of G');
  const created = S.createSong({ mode: 'free', topic: 'road', key: 'E', tempo: 120, sound: { groove: 'shuffle' }, spark: 'Use a color' });
  assert.equal(created.key, 'E');
  assert.equal(created.sound.groove, 'shuffle');
  assert.equal(created.sound.lead, 'flute');
  assert.equal(created.spark, 'Use a color');
});

test('new stamps: bridge, bookends, key, mixer, sketch', () => {
  const s = sampleSong();
  s.arrangement = ['intro', 'verse1', 'bridge', 'chorus', 'outro'];
  s.chords.bridge[0] = 'Dm';
  s.stats.keys = ['C', 'D'];
  s.stats.mixed = true;
  s.stats.sketched = true;
  const got = ST.check(s, { stamps: {} }, { songCount: 1 }).map((x) => x.id);
  for (const id of ['bridge', 'bookends', 'newkey', 'mixer', 'sketch']) assert.ok(got.includes(id), id);
  assert.equal(ST.LIST.length, 27);
});

test('melody shape descriptions', () => {
  const arch = M.melodyShape([[{ s: 0, l: 2, p: 1 }, { s: 2, l: 2, p: 2 }], [{ s: 0, l: 2, p: 6 }, { s: 2, l: 2, p: 7 }], [{ s: 0, l: 2, p: 6 }], [{ s: 0, l: 2, p: 2 }, { s: 2, l: 2, p: 1 }]]);
  assert.equal(arch.contour, 'arch');
  assert.equal(arch.range, 7);
  assert.equal(arch.high.bar, 1);
  const rising = M.melodyShape([[{ s: 0, l: 2, p: 0 }, { s: 2, l: 2, p: 1 }, { s: 4, l: 2, p: 2 }], [], [], [{ s: 0, l: 2, p: 6 }, { s: 2, l: 2, p: 7 }, { s: 4, l: 2, p: 8 }]]);
  assert.equal(rising.contour, 'rising');
  assert.equal(M.melodyShape([[{ s: 0, l: 2, p: 4 }, { s: 2, l: 2, p: 5 }, { s: 4, l: 2, p: 4 }, { s: 6, l: 2, p: 5 }], [{ s: 0, l: 2, p: 4 }, { s: 2, l: 2, p: 5 }]]).contour, 'level');
  assert.equal(M.melodyShape([[], [], [], []]).count, 0);
});

/* ---------------- Save safety (old tabs, unreadable data, failed writes) ---------------- */

test('two open tabs never erase each other\'s songs', () => {
  const storage = S.memoryStorage();
  const tabA = S.makeLibrary(storage);
  const tabB = S.makeLibrary(storage); // opened before tab A saved anything
  const one = sampleSong(); one.title = 'From tab A';
  const two = sampleSong(); two.id = 'stwo1234'; two.title = 'From tab B';
  assert.equal(tabA.save(one), true);
  assert.equal(tabB.save(two), true);
  one.lyrics.verse1[0] = 'edited again in tab A';
  assert.equal(tabA.save(one), true);
  const stored = JSON.parse(storage.getItem(S.KEY_SONGS));
  assert.deepEqual(Object.keys(stored).sort(), [one.id, two.id].sort());
  assert.equal(stored[two.id].title, 'From tab B');
  assert.equal(stored[one.id].lyrics.verse1[0], 'edited again in tab A');
  assert.equal(tabA.count(), 2, 'tab A now also lists the song made in tab B');
  // deleting in one tab does not resurrect or erase the other song
  assert.equal(tabB.remove(one.id), false, 'tab B has not seen the newest edit yet');
  assert.equal(tabB.lastRemoveError, 'changed');
  assert.equal(tabB.get(one.id).lyrics.verse1[0], 'edited again in tab A', 'and now it has');
  assert.equal(tabB.remove(one.id), true);
  assert.deepEqual(Object.keys(JSON.parse(storage.getItem(S.KEY_SONGS))), [two.id]);
});

test('unreadable saved data is set aside, never overwritten', () => {
  const storage = S.memoryStorage();
  storage.setItem(S.KEY_SONGS, '{"broken": tru');
  const lib = S.makeLibrary(storage);
  const health = lib.health();
  assert.equal(health.quarantined.length, 1);
  assert.equal(lib.readQuarantined(health.quarantined[0]), '{"broken": tru', 'original text kept byte for byte');
  assert.equal(lib.count(), 0);
  assert.equal(lib.save(sampleSong()), true, 'new work can still be saved');
  assert.equal(storage.getItem(health.quarantined[0]), '{"broken": tru');
});

test('if unreadable data cannot be set aside, saving pauses instead of overwriting it', () => {
  const inner = S.memoryStorage();
  inner.setItem(S.KEY_SONGS, 'not json at all');
  const storage = {
    getItem: inner.getItem, removeItem: inner.removeItem,
    setItem: (k, v) => { if (/unreadable/.test(k)) throw new Error('QuotaExceededError'); inner.setItem(k, v); }
  };
  const lib = S.makeLibrary(storage);
  assert.equal(lib.health().blocked, true);
  assert.equal(lib.save(sampleSong()), false);
  assert.equal(inner.getItem(S.KEY_SONGS), 'not json at all', 'unreadable data untouched');
});

test('songs saved by a newer version are kept exactly as stored when other songs save', () => {
  const storage = S.memoryStorage();
  const future = Object.assign(JSON.parse(JSON.stringify(sampleSong())), { id: 'sfuture1', schema: 9, newField: { keep: 'me' } });
  storage.setItem(S.KEY_SONGS, JSON.stringify({ sfuture1: future }));
  const lib = S.makeLibrary(storage);
  const mine = sampleSong(); mine.id = 'smine123';
  lib.save(mine);
  const stored = JSON.parse(storage.getItem(S.KEY_SONGS));
  assert.deepEqual(stored.sfuture1, future);
});

test('a failed write reports failure and leaves the stored songs intact', () => {
  const inner = S.memoryStorage();
  const lib0 = S.makeLibrary(inner);
  const a = sampleSong();
  lib0.save(a);
  const before = inner.getItem(S.KEY_SONGS);
  let full = false;
  const storage = { getItem: inner.getItem, removeItem: inner.removeItem, setItem: (k, v) => { if (full && k === S.KEY_SONGS) throw new Error('QuotaExceededError'); inner.setItem(k, v); } };
  const lib = S.makeLibrary(storage);
  full = true;
  a.title = 'Changed while storage is full';
  assert.equal(lib.save(a), false);
  assert.equal(inner.getItem(S.KEY_SONGS), before);  // once there is room again, the next save is not mistaken for another tab's change
  full = false;
  a.updatedAt += 5;
  assert.equal(lib.save(a), true);
  assert.equal(lib.lastKept, null);
  assert.equal(Object.keys(JSON.parse(inner.getItem(S.KEY_SONGS))).length, 1);
});

test('progress from two tabs is merged: stamps and tutorial completion are never lost', () => {
  const storage = S.memoryStorage();
  const tabA = S.makeLibrary(storage), tabB = S.makeLibrary(storage);
  const pA = tabA.loadProfile(), pB = tabB.loadProfile();
  pA.stamps.color = { at: 1 }; pA.tutorialDone = true;
  tabA.saveProfile(pA);
  pB.stamps.leap = { at: 2 };
  tabB.saveProfile(pB);
  const p = S.makeLibrary(storage).loadProfile();
  assert.deepEqual(Object.keys(p.stamps).sort(), ['color', 'leap']);
  assert.equal(p.tutorialDone, true);
  const bad = S.memoryStorage();
  bad.setItem(S.KEY_PROFILE, '{oops');
  const lib = S.makeLibrary(bad);
  assert.equal(lib.loadProfile().tutorialDone, false);
  assert.equal(lib.health().quarantined.length, 1, 'unreadable progress set aside too');
});

test('backup restores into a fresh profile and rejects invalid input without changes', () => {
  const a = sampleSong();
  const backup = S.exportSongs([a]);
  const fresh = S.makeLibrary(S.memoryStorage());
  const res = S.importText(backup);
  res.songs.forEach((s) => fresh.save(s));
  assert.deepEqual(fresh.get(a.id).melody, a.melody);
  assert.deepEqual(fresh.get(a.id).lyrics, a.lyrics);
  for (const bad of ['', 'null', '[]', '{"songs": "nope"}', '{"app":"Other"}']) {
    const r = S.importText(bad);
    assert.equal(r.songs.length, 0, JSON.stringify(bad));
    assert.ok(r.errors.length, 'error explained for ' + JSON.stringify(bad));
  }
  assert.equal(fresh.count(), 1);
});

test('Song Spark hooks fill one bar cleanly and never earn a melody stamp by themselves', () => {
  assert.ok(M.STARTER_HOOKS.length >= 3);
  M.STARTER_HOOKS.forEach((hk) => {
    assert.deepEqual(M.normalizeBar(hk.bar), hk.bar, hk.id + ' is a valid bar');
    const last = hk.bar[hk.bar.length - 1];
    assert.equal(last.s + last.l, M.STEPS_PER_BAR, hk.id + ' fills the bar');
    const song = S.createSong();
    song.melody.verse[0] = M.cloneBar(hk.bar);
    const earned = ST.check(song, { stamps: {} }, {}).filter((st) => st.room === 'melody');
    assert.deepEqual(earned.map((st) => st.id), [], hk.id + ' earns no melody stamp');
  });
});

test('Song Spark chords earn no chord stamps until the player changes one', () => {
  const song = S.createSong();
  song.chords.verse = ['Am', 'F', 'C', 'G'];
  song.chords.chorus = ['C', 'Bb', 'F', 'C'];
  song.stats.sparkChords = ST.sparkKey(song);
  const seeded = S.normalizeSong(JSON.parse(JSON.stringify(song)));
  assert.equal(seeded.stats.sparkChords, song.stats.sparkChords, 'the seed survives a save and reload');
  const chordStamps = (s) => ST.check(s, { stamps: {} }, {}).filter((st) => st.room === 'chords').map((st) => st.id).sort();
  assert.deepEqual(chordStamps(seeded), [], 'untouched spark chords earn nothing');
  seeded.chords.chorus[3] = 'G';
  assert.deepEqual(chordStamps(seeded), ['minor', 'spice', 'twoflavors'], 'after one change they count');
  const plain = S.createSong();
  plain.chords.verse = ['Am', 'F', 'C', 'G'];
  plain.chords.chorus = ['C', 'Bb', 'F', 'C'];
  assert.deepEqual(chordStamps(plain), ['minor', 'spice', 'twoflavors'], 'chords the player chose count as before');
});

test('adventures are recognised from the song itself, each with a positive and a negative case', () => {
  const AD = require('../js/adventures.js');
  assert.equal(AD.LIST.length, 12);
  const blank = S.createSong();
  assert.deepEqual(AD.explored(blank), [], 'a new song has explored nothing');
  const yes = {
    twice: (s) => { s.lyrics.verse1[0] = 'Porch light burning'; s.lyrics.chorus[0] = 'Leave the porch light on'; },
    windows: (s) => { s.lyrics.verse1 = ['a', 'b', 'c', 'd']; },
    story: (s) => { s.lyrics.verse1 = ['a', 'b', 'c', 'd']; s.lyrics.verse2 = ['e', 'f', 'g', 'h']; },
    echobird: (s) => { s.melody.verse[0] = [{ s: 0, l: 2, p: 4 }]; s.melody.verse[2] = [{ s: 0, l: 2, p: 4 }]; },
    mirror: (s) => { s.melody.verse[0] = [{ s: 0, l: 2, p: 1 }, { s: 2, l: 2, p: 2 }, { s: 4, l: 2, p: 3 }]; s.melody.chorus[1] = [{ s: 0, l: 2, p: 6 }, { s: 2, l: 2, p: 5 }, { s: 4, l: 2, p: 4 }]; },
    breath: (s) => { s.melody.verse[0] = [{ s: 0, l: 2, p: 4 }, { s: 3, l: 1, p: 4 }]; },
    home: (s) => { s.chords.verse = ['C', 'F', 'G', 'C']; },
    paths: (s) => { s.chords.verse = ['C', 'F', 'G', 'C']; s.chords.chorus = ['Am', 'F', 'C', 'G']; },
    longway: (s) => { s.arrangement = ['intro', 'verse1', 'chorus', 'verse2', 'chorus', 'bridge', 'outro']; },
    visitor: (s) => { s.arrangement = ['bridge', 'chorus', 'bridge', 'chorus']; },
    nightowl: (s) => { s.tempo = 72; },
    clothes: (s) => { s.sound.lead = 'reed'; }
  };
  const no = {
    twice: (s) => { s.lyrics.verse1[0] = 'That was then'; s.lyrics.chorus[0] = 'that is now'; },
    windows: (s) => { s.lyrics.verse1 = ['a', 'b', 'c', '']; },
    story: (s) => { s.lyrics.verse1 = ['a', 'b', 'c', 'd']; s.lyrics.verse2 = ['e', 'f', 'g', 'A']; },
    echobird: (s) => { s.melody.verse[0] = [{ s: 0, l: 2, p: 4 }]; s.melody.verse[1] = [{ s: 0, l: 2, p: 4 }]; },
    mirror: (s) => { s.melody.verse[0] = [{ s: 0, l: 2, p: 1 }, { s: 2, l: 2, p: 2 }, { s: 4, l: 2, p: 3 }]; },
    breath: (s) => { s.melody.verse[0] = [{ s: 0, l: 2, p: 4 }, { s: 2, l: 2, p: 4 }]; },
    home: (s) => { s.chords.verse = ['C', 'C', 'C', 'C']; },
    paths: (s) => { s.chords.verse = ['C', 'F', 'G', 'C']; s.chords.chorus = ['C', 'F', 'G', 'C']; },
    longway: (s) => { s.arrangement = ['verse1', 'chorus', 'verse2', 'chorus', 'bridge', 'chorus']; },
    visitor: (s) => { s.arrangement = ['verse1', 'chorus', 'verse2', 'bridge']; },
    nightowl: (s) => { s.tempo = 73; },
    clothes: (s) => { s.sound.lead = 'flute'; }
  };
  AD.LIST.forEach((a) => {
    const p = S.createSong(); yes[a.id](p);
    assert.ok(AD.explored(p).includes(a.id), a.id + ' recognised');
    const n = S.createSong(); no[a.id](n);
    assert.ok(!AD.explored(n).includes(a.id), a.id + ' not recognised in the near miss');
    assert.ok(['lyrics', 'melody', 'chords', 'structure', 'studio'].includes(a.room), a.id + ' opens a real room');
  });
});

test('a tab that missed the other tab\'s save keeps both versions instead of overwriting', () => {
  const storage = S.memoryStorage();
  const tabA = S.makeLibrary(storage), tabB = S.makeLibrary(storage);
  const song = sampleSong();
  song.updatedAt = 1000;
  tabA.save(song);
  tabB.reload();
  const a = S.cloneSong(song); a.lyrics.verse1[0] = 'tab A words'; a.updatedAt = 2000;
  tabA.save(a);
  // tab B never heard about tab A's save
  const b = S.cloneSong(song); b.lyrics.verse1[0] = 'tab B words'; b.updatedAt = 1500;
  tabB.save(b);
  const stored = Object.values(JSON.parse(storage.getItem(S.KEY_SONGS)));
  assert.deepEqual(stored.map((s) => s.lyrics.verse1[0]).sort(), ['tab A words', 'tab B words']);
  assert.match(tabB.lastKept.title, /\(other tab\)$/);
  // saving again with nothing new from tab A makes no further copies
  b.updatedAt = 1600; tabB.save(b);
  assert.equal(Object.keys(JSON.parse(storage.getItem(S.KEY_SONGS))).length, 2);
  assert.equal(tabB.lastKept, null);
});

test('the play server only ever reads inside dist/', () => {
  const path = require('path');
  const { resolve } = require('../tools/serve.js');
  assert.equal(path.basename(resolve('/')), 'songwriting-house.html');
  assert.equal(path.basename(resolve('/songwriting-house.html?x=1')), 'songwriting-house.html');
  for (const bad of ['/../package.json', '/%2e%2e/package.json', '/..%5cpackage.json', '/%E0%A4%A', '/..']) {
    assert.equal(resolve(bad), null, bad);
  }
});

test('bridge melody and chords count for adventures only when the bridge is in the song', () => {
  const AD = require('../js/adventures.js');
  const s = S.createSong();
  s.chords.bridge = ['F', 'G', 'Am', 'F'];
  s.melody.bridge[0] = [{ s: 0, l: 1, p: 1 }, { s: 3, l: 1, p: 2 }];
  assert.deepEqual(AD.explored(s).filter((id) => id === 'home' || id === 'breath'), [], 'bridge left out of the song');
  s.arrangement = ['verse1', 'chorus', 'bridge', 'chorus'];
  assert.deepEqual(AD.explored(s).filter((id) => id === 'home' || id === 'breath').sort(), ['breath', 'home']);
});

test('a newer-schema song is read-only and remains exact in the downloadable library', () => {
  const mem = S.memoryStorage();
  const future = {...S.createSong({title:'Synthetic future'}), id:'sfuture_test', schema:9, futureField:{nested:['preserve']}};
  mem.setItem(S.KEY_SONGS, JSON.stringify({[future.id]:future}));
  const lib = S.makeLibrary(mem);
  assert.equal(lib.get(future.id),null);
  assert.equal(lib.peek(future.id),null);
  assert.equal(lib.isFuture(future.id),true);
  assert.equal(lib.count(),0);
  assert.deepEqual(lib.futureList()[0].raw,future);
  assert.equal(lib.save({...S.createSong({title:'Old client'}),id:future.id},true),false);
  assert.equal(lib.lastSaveError,'future');
  assert.equal(lib.remove(future.id),false);
  assert.equal(lib.importSong(future),false);
  const all = JSON.parse(S.exportSongs(lib.allForExport()));
  assert.deepEqual(all.songs.filter(s=>s.schema===9),[future]);
  // The refused edit is in the backup too, under an id of its own, so neither replaces the other.
  const refused = all.songs.filter(s=>s.schema!==9);
  assert.deepEqual(refused.map(s=>s.title),['Old client']);
  assert.notEqual(refused[0].id,future.id);
  assert.deepEqual(JSON.parse(mem.getItem(S.KEY_SONGS))[future.id],future);
  const newerBackup = S.importText(JSON.stringify({format:'swh-songs',formatVersion:9,songs:[future]}));
  assert.equal(newerBackup.songs.length,0);
  assert.match(newerBackup.errors[0],/newer version/);
  const mixed = S.importText(JSON.stringify({songs:[S.createSong(),future]}));
  assert.equal(mixed.songs.length,1);
  assert.equal(mixed.errors.length,1);
});

test('same-timestamp divergent versions are saved together', () => {
  const mem = S.memoryStorage();
  const original = {...S.createSong(),id:'sconflict_test',updatedAt:1000};
  mem.setItem(S.KEY_SONGS,JSON.stringify({[original.id]:original}));
  const a=S.makeLibrary(mem),b=S.makeLibrary(mem);
  const x=a.get(original.id),y=b.get(original.id);
  x.lyrics.verse1[0]='A first draft'; y.lyrics.verse1[0]='B second draft';
  x.updatedAt=y.updatedAt=1000;
  assert.equal(a.save(x,true),true);
  assert.equal(b.save(y,true),true);
  const stored=Object.values(JSON.parse(mem.getItem(S.KEY_SONGS)));
  assert.equal(stored.length,2);
  assert.deepEqual(stored.map(s=>s.lyrics.verse1[0]).sort(),['A first draft','B second draft']);
});

test('a dirty refresh and a failed conflict write retain the editor baseline for retry', () => {
  const mem=S.memoryStorage();
  const original={...S.createSong(),id:'sretry_test',updatedAt:1000};
  mem.setItem(S.KEY_SONGS,JSON.stringify({[original.id]:original}));
  let reject=false;
  const wrapped={getItem:k=>mem.getItem(k),removeItem:k=>mem.removeItem(k),setItem(k,v){if(reject&&k===S.KEY_SONGS)throw Error('simulated quota');mem.setItem(k,v)}};
  const a=S.makeLibrary(mem),b=S.makeLibrary(wrapped);
  const x=a.get(original.id),y=b.get(original.id);
  x.lyrics.verse1[0]='other tab';y.lyrics.verse1[0]='local dirty edit';
  assert.equal(a.save(x,true),true);
  const revision=b.revision(original.id);
  b.reload(original.id);
  assert.equal(b.revision(original.id),revision);
  assert.notEqual(b.peekRevision(original.id),revision);
  reject=true;
  assert.equal(b.save(y,true),false);
  assert.equal(b.revision(original.id),revision);
  assert.equal(JSON.parse(mem.getItem(S.KEY_SONGS))[original.id].lyrics.verse1[0],'other tab');
  reject=false;
  assert.equal(b.save(y,true),true);
  assert.deepEqual(Object.values(JSON.parse(mem.getItem(S.KEY_SONGS))).map(s=>s.lyrics.verse1[0]).sort(),['local dirty edit','other tab']);
});

test('residuals: numeric-string newer schema is preserved; mixed v2 wrapper round-trip', () => {
  const mem = S.memoryStorage();
  const strFuture = {...S.createSong({title:'Synthetic string future'}), id:'sstrfuture', schema:'3', futureField:{keep:true}};
  const legacy = {...S.createSong({title:'Synthetic legacy'}), id:'slegacy_str', schema:'1'};
  const noSchema = {...S.createSong({title:'Synthetic no schema'}), id:'snoschema'}; delete noSchema.schema;
  mem.setItem(S.KEY_SONGS, JSON.stringify({[strFuture.id]:strFuture,[legacy.id]:legacy,[noSchema.id]:noSchema}));
  const lib = S.makeLibrary(mem);
  assert.equal(lib.isFuture(strFuture.id), true);
  assert.equal(lib.count(), 2); // older saves still open
  assert.equal(lib.save({...S.createSong(), id:strFuture.id}, true), false);
  assert.equal(lib.lastSaveError, 'future');
  assert.deepEqual(JSON.parse(mem.getItem(S.KEY_SONGS))[strFuture.id], strFuture);
  assert.match(S.importText(JSON.stringify({formatVersion:'9', songs:[]})).errors[0], /newer version/);
  // "Download all songs" writes a formatVersion 2 wrapper that may hold newer records: current songs still import.
  const back = S.importText(S.exportSongs(lib.allForExport()));
  assert.equal(back.songs.length, 3, 'two older songs and the refused edit');
  assert.equal(back.errors.length, 1);
});

/* ---------- Song identity: the storage key is the song, whatever its id field says ---------- */
test('a stored song whose id does not match its storage key can be edited and saved in place', () => {
  for (const [key, id] of [['sOldKey01', 'sRealId02'], ['sKey0003', 'ab'], ['odd key!', 'sRealId04'], ['sNoId0005', undefined]]) {
    const mem = S.memoryStorage();
    mem.setItem(S.KEY_SONGS, JSON.stringify({ [key]: { ...S.createSong({ title: 'Kept' }), id } }));
    const lib = S.makeLibrary(mem);
    assert.equal(lib.count(), 1);
    const song = lib.get(lib.list()[0].id);
    song.title = 'Kept (edited)';
    assert.equal(lib.save(song, true), true, `save refused (${lib.lastSaveError}) for key ${key}, id ${id}`);
    const stored = JSON.parse(mem.getItem(S.KEY_SONGS));
    assert.deepEqual(Object.keys(stored), [key], 'no second copy under a new key');
    assert.equal(stored[key].title, 'Kept (edited)');
    lib.reload();
    assert.equal(lib.get(key).title, 'Kept (edited)');
    assert.equal(lib.remove(key), true);
    assert.equal(lib.count(), 0);
  }
});

test('two records that claim the same id both stay on the shelf and save separately', () => {
  const mem = S.memoryStorage();
  const base = S.createSong({ title: 'One' });
  mem.setItem(S.KEY_SONGS, JSON.stringify({ sFirst001: { ...base, id: 'sFirst001' }, sSecond02: { ...base, id: 'sFirst001', title: 'Two' } }));
  const lib = S.makeLibrary(mem);
  assert.deepEqual(lib.list().map((s) => s.title).sort(), ['One', 'Two']);
  const two = lib.get('sSecond02'); two.title = 'Two edited';
  assert.equal(lib.save(two, true), true);
  const stored = JSON.parse(mem.getItem(S.KEY_SONGS));
  assert.equal(stored.sFirst001.title, 'One');
  assert.equal(stored.sSecond02.title, 'Two edited');
});

test('imports still give an invalid id a fresh one', () => {
  const res = S.importText(JSON.stringify({ songs: [{ ...S.createSong({ title: 'In' }), id: 'a b' }] }));
  assert.match(res.songs[0].id, /^s[a-z0-9]+$/);
});

/* ---------- Full storage: edits that exist only in this tab ---------- */
function fullStorage() {
  const mem = S.memoryStorage(); let full = false;
  return { getItem: mem.getItem, removeItem: mem.removeItem, setItem(k, v) { if (full) throw new Error('QuotaExceededError'); mem.setItem(k, v); }, full(v) { full = v; }, raw: mem };
}
test('edits refused by full storage survive another tab\'s change and are saved when there is room', () => {
  const st = fullStorage(); const lib = S.makeLibrary(st);
  const a = S.createSong({ title: 'A' }); const b = S.createSong({ title: 'B' });
  lib.save(a); lib.save(b);
  st.full(true);
  const edit = lib.get(a.id); edit.lyrics.verse1[0] = 'only in this tab';
  assert.equal(lib.save(edit, true), false);
  const fresh = S.createSong({ title: 'Never stored' });
  assert.equal(lib.save(fresh), false);
  assert.equal(lib.isUnsaved(a.id), true);
  // Another tab renames B; this tab reloads the shelf.
  const map = JSON.parse(st.raw.getItem(S.KEY_SONGS)); map[b.id].title = 'B elsewhere'; st.raw.setItem(S.KEY_SONGS, JSON.stringify(map));
  lib.reload();
  assert.equal(lib.get(b.id).title, 'B elsewhere');
  assert.equal(lib.get(a.id).lyrics.verse1[0], 'only in this tab');
  assert.equal(lib.get(fresh.id).title, 'Never stored');
  assert.equal(lib.retryUnsaved(), 2, 'still full');
  st.full(false);
  assert.equal(lib.retryUnsaved(), 0);
  assert.equal(lib.hasUnsaved(), false);
  const stored = JSON.parse(st.raw.getItem(S.KEY_SONGS));
  assert.equal(stored[a.id].lyrics.verse1[0], 'only in this tab');
  assert.equal(stored[fresh.id].title, 'Never stored');
  assert.equal(Object.keys(stored).length, 3, 'no false conflict copies');
});
test('a waiting edit and another tab\'s edit of the same song are both kept', () => {
  const st = fullStorage(); const lib = S.makeLibrary(st);
  const a = S.createSong({ title: 'A' }); lib.save(a);
  st.full(true);
  const edit = lib.get(a.id); edit.lyrics.verse1[0] = 'mine'; lib.save(edit, true);
  const map = JSON.parse(st.raw.getItem(S.KEY_SONGS)); map[a.id].lyrics.verse1[0] = 'theirs'; st.raw.setItem(S.KEY_SONGS, JSON.stringify(map));
  lib.reload(); st.full(false); lib.retryUnsaved();
  assert.deepEqual(Object.values(JSON.parse(st.raw.getItem(S.KEY_SONGS))).map((s) => s.lyrics.verse1[0]).sort(), ['mine', 'theirs']);
});
test('deleting a waiting song forgets it', () => {
  const st = fullStorage(); const lib = S.makeLibrary(st);
  const a = S.createSong({ title: 'A' }); lib.save(a); st.full(true); lib.save(lib.get(a.id), true); st.full(false);
  assert.equal(lib.remove(a.id), true);
  assert.equal(lib.hasUnsaved(), false); lib.reload(); assert.equal(lib.count(), 0);
});

test('changing key order alone is not a second edit', () => {
  const mem=S.memoryStorage(),lib=S.makeLibrary(mem),song=S.createSong();
  lib.save(song);
  const map=JSON.parse(mem.getItem(S.KEY_SONGS));
  map[song.id]=Object.fromEntries(Object.entries(map[song.id]).reverse());
  mem.setItem(S.KEY_SONGS,JSON.stringify(map));
  assert.ok(lib.save(song)); assert.equal(lib.count(),1);
});

test('a backup with one song from a newer version brings in the others and says to keep the file', () => {
  const now = S.normalizeSong({ title: 'Mine now' });
  const mixed = JSON.stringify({ formatVersion: 2, songs: [now, { schema: 9, id: 'later', title: 'Later' }] });
  const r = S.importText(mixed);
  assert.deepEqual(r.songs.map((s) => s.title), ['Mine now']);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /Song 2 needs a newer version.*Keep this backup file/);
});

test('own-key safety: direct save with reserved id "__proto__" really stores and reloads', () => {
  const storage = S.memoryStorage();
  const lib = S.makeLibrary(storage);
  const s = S.createSong({ title: 'Synthetic reserved id' });
  s.id = '__proto__';
  assert.equal(lib.save(s), true);            // no false saved message
  assert.equal(lib.count(), 1);
  assert.equal(lib.has('__proto__'), true);
  const stored = JSON.parse(storage.getItem(S.KEY_SONGS));
  assert.equal(Object.prototype.hasOwnProperty.call(stored, '__proto__'), true);
  assert.equal(stored['__proto__'].title, 'Synthetic reserved id');
  assert.equal({}.polluted, undefined);        // no prototype pollution anywhere
  const lib2 = S.makeLibrary(storage);         // reload
  assert.equal(lib2.count(), 1);
  assert.equal(lib2.get('__proto__').title, 'Synthetic reserved id');
  assert.equal(lib2.peek('__proto__').id, '__proto__');
  assert.equal(typeof lib2.peekRevision('__proto__'), 'string');
  // a normal song saved afterwards must not disturb the reserved-id record
  const other = S.createSong({ title: 'Ordinary' });
  assert.equal(lib2.save(other), true);
  const lib3 = S.makeLibrary(storage);
  assert.equal(lib3.count(), 2);
  assert.equal(lib3.get('__proto__').title, 'Synthetic reserved id');
  assert.equal(lib3.get(other.id).title, 'Ordinary');
});

test('own-key safety: import and stored foreign "__proto__" record are preserved', () => {
  const storage = S.memoryStorage();
  // simulate another writer whose JSON literally has an own "__proto__" key
  const foreign = S.createSong({ title: 'Foreign reserved' });
  foreign.id = '__proto__';
  // an object literal would set the prototype; write the JSON text so the key is a real own key
  storage.setItem(S.KEY_SONGS, '{"__proto__":' + JSON.stringify(foreign) + '}');
  const lib = S.makeLibrary(storage);
  assert.equal(lib.count(), 1);
  assert.equal(lib.get('__proto__').title, 'Foreign reserved');
  // import of a song whose id is reserved remaps to a fresh uid, not lost
  const incoming = S.createSong({ title: 'Imported reserved' });
  incoming.id = '__proto__';
  // force collision: import while "__proto__" already stored
  assert.equal(lib.importSong(incoming), true);
  assert.equal(lib.count(), 2);
  const ids = lib.list().map((s) => s.id);
  assert.equal(ids.filter((x) => x === '__proto__').length, 1);
  assert.ok(ids.some((x) => x !== '__proto__'));
  const reloaded = S.makeLibrary(storage);
  assert.equal(reloaded.count(), 2);
  assert.equal(reloaded.get('__proto__').title, 'Foreign reserved');
  assert.equal({}.polluted, undefined);
});

test('own-key safety: remove and peek never touch the prototype', () => {
  const storage = S.memoryStorage();
  const lib = S.makeLibrary(storage);
  assert.equal(lib.peek('__proto__'), null);   // was Object.prototype before
  assert.equal(lib.peekRevision('constructor'), undefined);
  const s = S.createSong({ title: 'Del reserved' });
  s.id = 'constructor';
  assert.equal(lib.save(s), true);
  assert.equal(lib.count(), 1);
  assert.equal(S.makeLibrary(storage).get('constructor').title, 'Del reserved');
  assert.equal(lib.remove('constructor'), true);
  assert.equal(S.makeLibrary(storage).count(), 0);
  assert.equal({}.polluted, undefined);
});

test('chord normalizer rejects inherited names, keeps genuine chords', () => {
  assert.equal(M.hasChord('C'), true);
  assert.equal(M.hasChord('constructor'), false);
  assert.equal(M.hasChord('toString'), false);
  assert.equal(M.hasChord('__proto__'), false);
  assert.equal(M.hasChord('hasOwnProperty'), false);
  assert.equal(M.hasChord('bogus'), false);
  assert.equal(M.chordDisplay('constructor'), '');
  assert.equal(M.chordLabel('toString'), '');
  assert.deepEqual(M.voiceChord('__proto__'), []);
  assert.equal(M.bassNote('constructor'), null);
  assert.deepEqual(M.chordToneDegrees('toString'), []);
  assert.equal(M.brightness(['constructor', 'C']), 1); // only the genuine chord counts
  const raw = S.createSong({ title: 'Chord check' });
  raw.chords = { verse: ['constructor', 'C', '__proto__', 'toString'], chorus: ['Dm', 'bogus', null, 'G'], bridge: ['E', 'Fm', 'Bb', 'Am'] };
  const n = S.normalizeSong(raw, 'chordtest1');
  assert.deepEqual(n.chords.verse, [null, 'C', null, null]);
  assert.deepEqual(n.chords.chorus, ['Dm', null, null, 'G']);
  assert.deepEqual(n.chords.bridge, ['E', 'Fm', 'Bb', 'Am']);
  // round-trip through storage keeps the same verdict
  const storage = S.memoryStorage();
  const lib = S.makeLibrary(storage);
  raw.id = 'chordtest1';
  assert.equal(lib.save(raw), true);
  const back = S.makeLibrary(storage).get('chordtest1');
  assert.deepEqual(back.chords.verse, [null, 'C', null, null]);
  // importText path applies the same normalizer
  const imp = S.importText(JSON.stringify({ format: 'swh-songs', formatVersion: 2, songs: [raw] }));
  assert.equal(imp.songs.length, 1);
  assert.deepEqual(imp.songs[0].chords.verse, [null, 'C', null, null]);
});

test('nested unknown fields survive load, edit, save and reopen (queue 17)', () => {
  const mem = S.memoryStorage();
  const s = S.createSong({ title: 'Nested keep' });
  s.extraFutureField = 'top-keep';
  s.lyrics.extraFutureSection = ['keep nested'];
  s.flags.extraFutureFlag = 'keep flag';
  mem.setItem(S.KEY_SONGS, JSON.stringify({ [s.id]: s }));
  const lib = S.makeLibrary(mem);
  const loaded = lib.get(s.id);
  assert.equal(loaded.extraFutureField, 'top-keep');
  assert.deepEqual(loaded.lyrics.extraFutureSection, ['keep nested']);
  assert.equal(loaded.flags.extraFutureFlag, 'keep flag');
  loaded.title = 'Edited title';           // a known field is edited normally
  loaded.lyrics.verse1[0] = 'new line';     // known nested field edited normally
  assert.equal(lib.save(loaded), true);
  const raw = JSON.parse(mem.getItem(S.KEY_SONGS))[s.id];
  assert.equal(raw.title, 'Edited title');
  assert.equal(raw.lyrics.verse1[0], 'new line');
  assert.equal(raw.extraFutureField, 'top-keep');
  assert.deepEqual(raw.lyrics.extraFutureSection, ['keep nested']);
  assert.equal(raw.flags.extraFutureFlag, 'keep flag');
  const re = S.makeLibrary(mem).get(s.id);
  assert.deepEqual(re.lyrics.extraFutureSection, ['keep nested']);
  assert.equal(re.flags.extraFutureFlag, 'keep flag');
  assert.equal(re.title, 'Edited title');
  assert.equal({}.polluted, undefined);
});

test('carryUnknown never overwrites known fields, touches arrays, or writes __proto__', () => {
  const mem = S.memoryStorage();
  const s = S.createSong({ title: 'Original' });
  s.lyrics = { verse1: ['mine'], extra: 'keep' };        // arrays are not interpreted
  s.flags = { reached: 2, extraFlag: true };
  s['__proto__'] = undefined; // not an own key in the literal; use raw JSON instead
  mem.setItem(S.KEY_SONGS, '{"k1":' + JSON.stringify(s) + ',"k2":0}'.replace('{"k1"', '{"__proto__":' + JSON.stringify(s)));
  // build a stored record whose own keys include __proto__ via raw text
  const rawText = '{"__proto__":' + JSON.stringify({ ...s, id: 'p1', title: 'Proto test', lyrics: { verse1: ['x'], nested: 'n' }, flags: { reached: 1 } }) + '}';
  mem.setItem(S.KEY_SONGS, rawText);
  const lib = S.makeLibrary(mem);
  const got = lib.get('__proto__');
  assert.equal(got.title, 'Proto test');
  assert.equal(got.lyrics.nested, 'n');
  assert.deepEqual(got.lyrics.verse1, ['x', '', '', '']); // normalized to 4 lines, array content preserved
  assert.equal({}.polluted, undefined);
  got.title = 'Edited proto';
  assert.equal(lib.save(got), true);
  const stored = JSON.parse(mem.getItem(S.KEY_SONGS));
  assert.equal(Object.prototype.hasOwnProperty.call(stored, '__proto__'), true);
  assert.equal(stored['__proto__'].title, 'Edited proto');
  assert.equal(stored['__proto__'].lyrics.nested, 'n');
  assert.equal({}.polluted, undefined);
});

test('backup export/import and conflict copies preserve unknown nested values', () => {
  const mem = S.memoryStorage();
  const s = S.createSong({ title: 'Conflict keep' });
  s.stats.extraMetric = { nested: [1, 2] };
  s.flags.extraFutureFlag = 'keep flag';
  mem.setItem(S.KEY_SONGS, JSON.stringify({ [s.id]: s }));
  // export/import round-trip
  const lib = S.makeLibrary(mem);
  const text = S.exportSongs(lib.allForExport());
  const imp = S.importText(text);
  assert.equal(imp.songs.length, 1);
  assert.deepEqual(imp.songs[0].stats.extraMetric, { nested: [1, 2] });
  assert.equal(imp.songs[0].flags.extraFutureFlag, 'keep flag');
  // conflict: another tab changes the record, this tab's save keeps a copy beside it
  const tabA = S.makeLibrary(mem);
  const a = tabA.get(s.id);
  a.title = 'Tab A edit';
  const tabB = S.makeLibrary(mem);
  const b = tabB.get(s.id);
  b.title = 'Tab B edit';
  assert.equal(tabB.save(b), true);           // stored record now differs from A's basis
  assert.equal(tabA.save(a), true);           // A's save detects the conflict and keeps a copy
  const kept = tabA.lastKept;
  assert.ok(kept, 'conflict copy exists');
  const keptRaw = JSON.parse(mem.getItem(S.KEY_SONGS))[kept.id];
  assert.deepEqual(keptRaw.stats.extraMetric, { nested: [1, 2] });
  assert.equal(keptRaw.flags.extraFutureFlag, 'keep flag');
  assert.equal(keptRaw.title, 'Tab B edit (other tab)');
});

test('null, legacy and valid records are unaffected by nested carry', () => {
  assert.equal(S.normalizeSong(null), null);
  const legacy = S.normalizeSong({ schema: 2, id: 'abcd1234', title: 'Legacy', lyrics: { verse1: ['old'] }, flags: { saved: true } });
  assert.equal(legacy.title, 'Legacy');
  assert.deepEqual(legacy.lyrics.verse1, ['old', '', '', '']);
  assert.equal(legacy.flags.saved, true);
  const future = S.normalizeSong({ schema: 99, id: 'abcd1234' });
  assert.equal(future, null);
  const valid = S.normalizeSong(S.createSong({ title: 'Plain' }));
  assert.equal(valid.title, 'Plain');
  assert.deepEqual(Object.keys(valid.lyrics).sort(), ['bridge', 'chorus', 'verse1', 'verse2', 'verse3']);
});

/* The code check of December 26, 2026 (1.0.7). */
test('a word that is also a built-in name is an ordinary word', () => {
  ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'].forEach((w) => {
    const line = 'I am the ' + w, r = L.rhymesWith(L.lastWord(line));
    assert.ok(Array.isArray(r.perfect) && Array.isArray(r.near), w);
    assert.equal(typeof L.countLineSyllables(line), 'number', w);
    assert.equal(L.rhymeScheme([line, line, 'home', '']).letters.join(''), 'AAB', w);
  });
});

test('offline: a kept file is used as it is and never overwritten on its own', async () => {
  const code = require('node:fs').readFileSync(require('node:path').join(__dirname, '../sw.js'), 'utf8');
  const kept = new Map([['https://x/play/js/a.js?v=1', 'old a'], ['https://x/play/', 'old page']]), on = {}, waits = []; let asked = 0;
  const cache = { match: async (u) => (kept.has(u) ? { text: async () => kept.get(u) } : undefined), put: async (u, r) => { kept.set(u, await r.text()); }, keys: async () => [], delete: async () => {} };
  const answer = (t) => ({ ok: true, redirected: false, status: 200, text: async () => t, clone: () => answer(t) });
  require('node:vm').runInNewContext(code, { self: { location: new URL('https://x/play/sw.js'), addEventListener: (t, f) => { on[t] = f; } }, URL, caches: { open: async () => cache }, fetch: async () => { asked++; return answer('new a'); }, Response, setTimeout, clearTimeout });
  const ask = (url) => new Promise((ok, no) => on.fetch({ request: { url, method: 'GET', mode: 'no-cors' }, respondWith: (p) => Promise.resolve(p).then(ok, no), waitUntil: (p) => waits.push(p) }));
  assert.equal(await (await ask('https://x/play/js/a.js?v=1')).text(), 'old a'); await Promise.all(waits); await new Promise((r) => setTimeout(r, 10));
  assert.equal(kept.get('https://x/play/js/a.js?v=1'), 'old a'); assert.equal(asked, 0);
  assert.equal(await (await ask('https://x/play/js/b.js?v=2')).text(), 'new a', 'one that is not kept comes from the website');
});
