/* The song shelf when two tabs, full storage, damaged data or newer versions are involved. Invented songs only. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/store.js');
const { browser, random } = require('./tabs.js');
const K = S.KEY_SONGS;
const say = (song, text) => { song.lyrics.verse1[0] = text; return song; };
const stored = (st) => JSON.parse(st.getItem(K) || '{}');
const words = (st) => Object.values(stored(st)).map((s) => s && s.lyrics && s.lyrics.verse1[0]).sort();
const notes = (st) => { const n = []; for (let i = 0; i < st.length; i++) if (st.key(i).startsWith(S.NOTE_PREFIX)) n.push(st.key(i)); return n; };
/* Storage whose writes can be refused or silently ignored, over a shared one. */
function wrap(mem, over) {
  return Object.assign({ getItem: (k) => mem.getItem(k), setItem: (k, v) => mem.setItem(k, v), removeItem: (k) => mem.removeItem(k), key: (i) => mem.key(i), get length() { return mem.length; } }, over);
}
function refusing(mem, test0) { const st = wrap(mem, { full: true, setItem(k, v) { if (st.full && (!test0 || test0(k))) throw new Error('QuotaExceededError'); mem.setItem(k, v); } }); return st; }
function pair() {
  const mem = S.memoryStorage(), x = say(S.createSong({ title: 'X' }), 'first');
  S.makeLibrary(mem).save(x);
  return { mem, id: x.id, a: S.makeLibrary(mem), b: S.makeLibrary(mem) };
}

/* ---------- An old copy never replaces or deletes a newer one ---------- */
for (const [name, other] of [
  ['imports a song', (lib) => lib.importSong(S.createSong())], ['saves another song', (lib) => lib.save(S.createSong())],
  ['deletes another song', (lib, id) => lib.remove(lib.list().find((s) => s.id !== id).id)], ['reloads the shelf', (lib) => lib.reload()],
]) test('an open song keeps its own starting point when this tab ' + name, () => {
  const { mem, id, a, b } = pair();
  a.save(S.createSong({ title: 'Y' }));
  const open = a.get(id);
  b.reload(); b.save(say(b.get(id), 'newer, other tab'), true);
  other(a, id);
  assert.equal(a.save(say(open, 'mine'), true), true);
  assert.match(a.lastKept.title, /\(other tab\)$/);
  assert.ok(words(mem).includes('mine') && words(mem).includes('newer, other tab'));
  a.save(say(open, 'mine again'), true);
  assert.equal(a.lastKept, null, 'one copy, not one per save');
});
test('a delete is refused when the song changed after the player looked', () => {
  const { mem, id, a, b } = pair();
  const looked = a.list()[0];
  b.save(say(b.get(id), 'newest'), true);
  a.reload(); // the shelf data refreshed behind the question on screen
  assert.equal(a.remove(id, looked), false);
  assert.equal(a.lastRemoveError, 'changed');
  assert.deepEqual(words(mem), ['newest']);
  assert.equal(a.remove(id, a.list()[0]), true);
  assert.deepEqual(stored(mem), {});
  assert.equal(b.remove(id), true, 'already gone is fine');
});
test('deleting right after this tab\'s own save works', () => {
  const { id, a } = pair();
  const looked = a.list()[0], open = a.get(id);
  a.save(say(open, 'renamed'), true);
  assert.equal(a.remove(id, looked), true);
});
test('two songs that happen to share an id are both kept', () => {
  const mem = S.memoryStorage(), a = S.makeLibrary(mem), b = S.makeLibrary(mem);
  const one = say(S.createSong(), 'a words'), two = say(S.cloneSong(one), 'b words');
  assert.equal(b.save(two), true); assert.equal(a.save(one), true);
  assert.deepEqual(words(mem), ['a words', 'b words']);
});

/* ---------- Refused edits stay visible, and nothing deleted comes back by itself ---------- */
test('an edit of a song deleted elsewhere stays on the shelf and in the backup until the player decides', () => {
  const { mem, id, a, b } = pair();
  const open = a.get(id);
  b.remove(id);
  assert.equal(a.save(say(open, 'only here'), true), false);
  assert.equal(a.lastSaveError, 'deleted'); assert.equal(a.problem(id), 'deleted');
  assert.equal(a.hasUnsaved(), true);
  a.save(S.createSong({ title: 'Other work' })); a.reload();
  assert.equal(a.get(id).lyrics.verse1[0], 'only here');
  assert.ok(a.allForExport().some((s) => s.lyrics.verse1[0] === 'only here'));
  assert.equal(a.retryUnsaved(), 1); assert.equal(id in stored(mem), false, 'a retry never brings it back');
  const copy = a.keepAsNew(id);
  assert.match(copy.title, /\(recovered\)$/); assert.notEqual(copy.id, id);
  assert.equal(a.hasUnsaved(), false); assert.equal(a.has(id), false);
  assert.ok(words(mem).includes('only here'));
});
test('full storage, then deleted elsewhere, then room again: still not brought back', () => {
  const mem = S.memoryStorage(), st = refusing(mem); st.full = false;
  const a = S.makeLibrary(st), x = S.createSong({ title: 'X' }); a.save(x);
  st.full = true; assert.equal(a.save(say(a.get(x.id), 'waiting'), true), false); assert.equal(a.problem(x.id), 'full');
  S.makeLibrary(mem).remove(x.id); a.reload(); a.reload();
  st.full = false;
  assert.equal(a.retryUnsaved(), 1);
  assert.equal(a.problem(x.id), 'deleted'); assert.deepEqual(stored(mem), {});
  a.discardUnsaved(x.id); assert.equal(a.count(), 0); assert.equal(a.hasUnsaved(), false);
});
test('an edit refused because a newer version owns the song sits beside it; both reach the backup', () => {
  const { mem, id, a } = pair();
  const open = a.get(id), map = stored(mem);
  map[id].schema = 9; map[id].more = { deep: [1] }; mem.setItem(K, JSON.stringify(map));
  assert.equal(a.save(say(open, 'older app words'), true), false);
  assert.equal(a.problem(id), 'future'); assert.equal(a.isFuture(id), true);
  const out = JSON.parse(S.exportSongs(a.allForExport())).songs;
  assert.equal(new Set(out.map((s) => s.id)).size, 2);
  assert.deepEqual(out.find((s) => s.id === id), map[id]);
  assert.equal(a.remove(id), false); assert.equal(a.problem(id), 'future', 'a refused delete keeps the edit');
  assert.ok(a.keepAsNew(id)); assert.deepEqual(stored(mem)[id], map[id]);
});
test('keeping a refused edit fails honestly when storage is full', () => {
  const { mem, id } = pair(); const st = refusing(mem); st.full = false;
  const a = S.makeLibrary(st), open = a.get(id);
  S.makeLibrary(mem).remove(id); a.save(say(open, 'draft'), true);
  st.full = true; assert.equal(a.keepAsNew(id), null);
  assert.equal(a.list().length, 1, 'no half-made copy'); assert.equal(a.problem(id), 'deleted');
});
test('importing the backup of a refused edit adds it as a separate song', () => {
  const { mem, id, a, b } = pair(); const open = a.get(id); b.remove(id); a.save(say(open, 'draft'), true);
  const back = S.importText(S.exportSongs(a.allForExport()));
  assert.equal(a.importSong(back.songs[0]), true);
  assert.equal(a.count(), 2); assert.deepEqual(words(mem), ['draft']);
});

/* ---------- Saving starts again when it can ---------- */
test('storage that is full at the start recovers without a reload', () => {
  const mem = S.memoryStorage(), st = refusing(mem), lib = S.makeLibrary(st);
  assert.equal(lib.available(), false);
  assert.equal(lib.save(say(S.createSong(), 'kept')), false);
  st.full = false;
  assert.equal(lib.retryUnsaved(), 0); assert.equal(lib.available(), true);
  assert.deepEqual(words(mem), ['kept']);
});
test('saving resumes once damaged data can be set aside', () => {
  const mem = S.memoryStorage(); mem.setItem(K, '{half a sh');
  const st = refusing(mem, (k) => /unreadable/.test(k)), lib = S.makeLibrary(st);
  assert.equal(lib.health().blocked, true); assert.equal(lib.save(S.createSong()), false); assert.equal(mem.getItem(K), '{half a sh');
  st.full = false; lib.reload();
  assert.equal(lib.health().blocked, false); assert.equal(lib.retryUnsaved(), 0);
  assert.equal(lib.readQuarantined(lib.health().quarantined[0]), '{half a sh');
});
test('damaged progress does not stop songs from saving', () => {
  const mem = S.memoryStorage(); mem.setItem(S.KEY_PROFILE, 'oops');
  const lib = S.makeLibrary(refusing(mem, (k) => /unreadable/.test(k)));
  lib.loadProfile(); assert.equal(lib.save(S.createSong()), true);
  assert.equal(lib.saveProfile({ stamps: {} }), false); assert.equal(mem.getItem(S.KEY_PROFILE), 'oops');
});
test('a write that silently does nothing is not called saved, and never costs the original', () => {
  const mem = S.memoryStorage(); mem.setItem(K, 'not json');
  let lib = S.makeLibrary(wrap(mem, { setItem(k, v) { if (!/unreadable/.test(k)) mem.setItem(k, v); } }));
  assert.equal(mem.getItem(K), 'not json'); assert.equal(lib.health().blocked, true);
  lib = S.makeLibrary(wrap(S.memoryStorage(), { setItem() {} }));
  assert.equal(lib.save(S.createSong()), false); assert.equal(lib.hasUnsaved(), true);
});
test('when only the shelf itself fits, the song is still saved', () => {
  const mem = S.memoryStorage(), lib = S.makeLibrary(refusing(mem, (k) => k.startsWith(S.NOTE_PREFIX)));
  assert.equal(lib.save(say(S.createSong(), 'fits')), true); assert.deepEqual(words(mem), ['fits']); assert.equal(notes(mem).length, 0);
  // The note took the last room: it gives way to the song.
  const m2 = S.memoryStorage(); const tight = wrap(m2, { setItem(k, v) { if (k === K && notes(m2).length) throw new Error('QuotaExceededError'); m2.setItem(k, v); } });
  assert.equal(S.makeLibrary(tight).save(say(S.createSong(), 'fits too')), true); assert.deepEqual(words(m2), ['fits too']); assert.equal(notes(m2).length, 0);
});

/* ---------- Records this version does not understand ---------- */
test('a damaged record is reported, backed up and never overwritten', () => {
  const mem = S.memoryStorage(), good = S.createSong({ title: 'Good' });
  mem.setItem(K, JSON.stringify({ [good.id]: good, badRecord: 'raw words', badList: [1, 2], badNull: null }));
  const lib = S.makeLibrary(mem);
  assert.equal(lib.count(), 1); assert.deepEqual({ ...lib.damaged() }, { badRecord: 'raw words', badList: [1, 2], badNull: null });
  const same = say(S.createSong(), 'new'); same.id = 'badRecord';
  assert.equal(lib.save(same), true);
  assert.ok(Object.values(stored(mem)).includes('raw words'));
  const file = S.exportSongs(lib.allForExport(), lib.damaged());
  assert.match(file, /raw words/);
  const back = S.importText(file); assert.equal(back.songs.length, 2); assert.equal(back.errors.length, 3);
  assert.equal('unreadable' in JSON.parse(S.exportSongs([good], {})), false, 'ordinary backups look the same as before');
});
test('fields this version does not know survive an edit and a kept copy', () => {
  const { mem, id } = pair(); const map = stored(mem); map[id].laterField = { keep: ['me'] }; mem.setItem(K, JSON.stringify(map));
  const a = S.makeLibrary(mem), b = S.makeLibrary(mem), old = b.get(id);
  a.save(say(a.get(id), 'edit'), true); assert.deepEqual(stored(mem)[id].laterField, { keep: ['me'] });
  b.save(say(old, 'other'), true);
  assert.deepEqual(Object.values(stored(mem)).map((s) => s.laterField), [{ keep: ['me'] }, { keep: ['me'] }]);
});
test('an import says when words did not fit', () => {
  const s = S.createSong({ title: 'Long one' }); s.lyrics.verse1 = ['x'.repeat(200), '', '', '', 'a fifth line'];
  assert.deepEqual(S.importText(S.exportSongs([s])).shortened, ['Long one']);
  assert.deepEqual(S.importText(S.exportSongs([say(S.createSong(), 'fits')])).shortened, []);
});
test('small things: copies of long titles stay apart, empty tempo means the usual one', () => {
  const long = S.createSong({ title: 't'.repeat(80) });
  assert.match(S.cloneSong(S.duplicateSong(long)).title, /\(copy\)$/);
  assert.equal(S.duplicateSong({ schema: 9, id: 'snewer' }), null);
  assert.equal(S.normalizeSong({ tempo: null }).tempo, 92);
});

/* ---------- Settings ---------- */
test('a tab that changed nothing does not put old settings back', () => {
  const mem = S.memoryStorage(), a = S.makeLibrary(mem), b = S.makeLibrary(mem);
  a.saveProfile(a.loadProfile());
  const pa = a.loadProfile(), pb = b.loadProfile();
  pb.settings.textSize = 'large'; pb.settings.motion = 'reduced'; pb.currentSongId = 'sB'; b.saveProfile(pb);
  pa.stamps.first = { at: 1 }; pa.settings.volume = 0.2; a.saveProfile(pa); a.saveProfile(pa);
  const now = S.makeLibrary(mem).loadProfile();
  assert.equal(now.settings.textSize, 'large'); assert.equal(now.settings.motion, 'reduced'); assert.equal(now.currentSongId, 'sB');
  assert.equal(now.settings.volume, 0.2); assert.ok(now.stamps.first);
  pa.settings.textSize = 'large'; a.saveProfile(pa); pa.settings.textSize = 'standard'; a.saveProfile(pa);
  assert.equal(S.makeLibrary(mem).loadProfile().settings.textSize, 'standard', 'a real change here still counts');
});

/* ---------- Two tabs at once ---------- */
test('a write that lands inside another tab\'s write is put back', () => {
  const mem = S.memoryStorage(); let inside = null;
  const a = S.makeLibrary(wrap(mem, { setItem(k, v) { if (k === K && inside) { const f = inside; inside = null; f(); } mem.setItem(k, v); } })), b = S.makeLibrary(mem);
  inside = () => assert.equal(b.save(say(S.createSong(), 'theirs')), true);
  assert.equal(a.save(say(S.createSong(), 'mine')), true);
  assert.deepEqual(words(mem), ['mine'], 'the crossing really happened');
  a.sync(); assert.deepEqual(words(mem), ['mine', 'theirs']);
});
test('a song lost as both tabs close is back at the next visit', () => {
  const mem = S.memoryStorage(); let inside = null;
  const a = S.makeLibrary(wrap(mem, { setItem(k, v) { if (k === K && inside) { const f = inside; inside = null; f(); } mem.setItem(k, v); } })), b = S.makeLibrary(mem);
  inside = () => b.save(say(S.createSong(), 'theirs')); a.save(say(S.createSong(), 'mine'));
  assert.equal(S.makeLibrary(mem).count(), 2); assert.deepEqual(words(mem), ['mine', 'theirs']);
});
test('one song edited in both tabs at the same moment: both kept, once', () => {
  const br = browser(), t1 = br.open(), t2 = br.open(), x = S.createSong({ title: 'X' });
  S.makeLibrary(t1.storage).save(x); br.settle();
  const a = S.makeLibrary(t1.storage), b = S.makeLibrary(t2.storage); let kept = [];
  t1.onEvent = (e) => { if (e.key === K) kept = kept.concat(a.sync().kept); }; t2.onEvent = (e) => { if (e.key === K) kept = kept.concat(b.sync().kept); };
  a.save(say(a.get(x.id), 'from a'), true); b.save(say(b.get(x.id), 'from b'), true); br.settle();
  assert.deepEqual(Object.values(JSON.parse(br.disk[K])).map((s) => s.lyrics.verse1[0]).sort(), ['from a', 'from b']);
  assert.ok(kept.length >= 1 && kept.every((k) => /\(other tab\)$/.test(k.title)));
});
test('deleted here while being edited there: the edit wins and the deleter is told once', () => {
  const br = browser(), t1 = br.open(), t2 = br.open(), x = S.createSong({ title: 'X' });
  S.makeLibrary(t1.storage).save(x); br.settle();
  const a = S.makeLibrary(t1.storage), b = S.makeLibrary(t2.storage), told = [];
  t1.onEvent = (e) => { if (e.key === K) told.push(...a.sync().revived); }; t2.onEvent = (e) => { if (e.key === K) assert.deepEqual(b.sync().revived, []); };
  b.save(say(b.get(x.id), 'still writing'), true); assert.equal(a.remove(x.id), true); br.settle(); a.sync();
  assert.equal(JSON.parse(br.disk[K])[x.id].lyrics.verse1[0], 'still writing'); assert.deepEqual(told, ['X']);
});
test('a plain delete stays deleted, also from a tab opened just before', () => {
  const { mem, id, a, b } = pair(); a.save(say(a.get(id), 'edit'), true); b.reload(); b.remove(id); a.sync(); S.makeLibrary(mem);
  assert.deepEqual(stored(mem), {});
});
test('notes are cleared after a few seconds, and damaged or strange notes are ignored', (t) => {
  const mem = S.memoryStorage(), lib = S.makeLibrary(mem); let clock = Date.now(); t.mock.method(Date, 'now', () => clock);
  lib.save(say(S.createSong(), 'w')); assert.equal(notes(mem).length, 1);
  assert.equal(lib.tidy(), 1); clock += S.NOTE_MS + 1; assert.equal(lib.tidy(), 0); assert.equal(notes(mem).length, 0);
  mem.setItem(S.NOTE_PREFIX + 'x.y', '{broken'); mem.setItem(S.NOTE_PREFIX + 'x.z', '{"id":5}');
  const again = S.makeLibrary(mem); assert.equal(again.count(), 1); assert.equal(again.save(S.createSong()), true); assert.equal(again.count(), 2);
});

/* Random orderings of saves, deletes, late news and closing tabs, checked against what each player was told. */
for (const [tabs, runs] of [[2, +process.env.RUNS || 250], [3, (+process.env.RUNS || 240) / 3]]) test(tabs + ' tabs, ' + runs + ' random orderings: nothing told "saved" is lost', (t) => {
  let clock = 1e12; const real = Date.now; Date.now = () => clock; t.after(() => { Date.now = real; });
  for (let seed = 1; seed <= runs; seed++) {
    const r = random(seed), br = browser(), first = br.open(), shared = S.createSong({ title: 'Shared' });
    S.makeLibrary(first.storage).save(shared); br.settle(); first.closed = true;
    const live = new Map(), gone = new Set(), marks = []; let n = 0;
    const open = () => { const x = br.open(); x.lib = S.makeLibrary(x.storage); x.mine = []; x.onEvent = (e) => { if (e.key === K) x.lib.sync(); }; return x; };
    const team = Array.from({ length: tabs }, open), pick = (l) => l[Math.floor(r() * l.length)];
    for (let step = 0; step < 40; step++) {
      clock += Math.floor(r() * 30);
      const at = Math.floor(r() * tabs), x = team[at], what = r();
      if (what < 0.2) { const s = say(S.createSong(), 'w' + n++); assert.equal(x.lib.save(s), true); x.mine.push(s); live.set(s.id, s.lyrics.verse1[0]); }
      else if (what < 0.33 && x.mine.length) { const s = say(pick(x.mine), 'w' + n++); assert.equal(x.lib.save(s, true), true); live.set(s.id, s.lyrics.verse1[0]); }
      else if (what < 0.42) { const s = x.lib.get(shared.id); if (s) { const m = 'm' + n++; s.scraps.push(m); if (x.lib.save(s, true)) marks.push(m); } }
      else if (what < 0.46 && x.mine.length) { const s = x.mine.splice(Math.floor(r() * x.mine.length), 1)[0]; if (x.lib.remove(s.id)) { live.delete(s.id); gone.add(s.id); } }
      else if (what < 0.48) { x.closed = true; team[at] = open(); }
      else if (what < 0.72) br.commit(); else x.hear();
    }
    br.settle(); S.makeLibrary(open().storage); br.settle();
    clock += 9000; const last = open(); last.lib.tidy(); br.settle();
    const end = JSON.parse(br.disk[K]), all = Object.values(end), scraps = new Set(all.flatMap((s) => s.scraps));
    for (const [id, w] of live) assert.equal(end[id] && end[id].lyrics.verse1[0], w, 'seed ' + seed);
    for (const id of gone) assert.equal(id in end, false, 'deleted song back, seed ' + seed);
    for (const m of marks) assert.ok(scraps.has(m), 'edit ' + m + ' lost, seed ' + seed);
    assert.deepEqual(Object.keys(br.disk).filter((k) => k.startsWith(S.NOTE_PREFIX)), [], 'notes left, seed ' + seed);
  }
});

/* ---------- PRG-VIBE-20261227-03: dual-branch recovery export, truthful status wording ---------- */
test('a refused local edit and the distinct committed version both reach the backup, under stable distinct ids', () => {
  const { mem, id, a, b } = pair();
  const open = a.get(id);
  b.save(say(b.get(id), 'remote committed edit'), true); // committed on disk, distinct from local
  const st = refusing(mem); st.full = true;
  const c = S.makeLibrary(st); c.reload();
  assert.equal(c.save(say(c.get(id), 'local unsaved edit'), true), false, 'write refused (full)');
  assert.equal(c.problem(id), 'full');
  const out1 = JSON.parse(S.exportSongs(c.allForExport())).songs;
  const out2 = JSON.parse(S.exportSongs(c.allForExport())).songs; // stable identity across exports
  const ids = out1.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'no colliding ids');
  assert.deepEqual(out1.map((s) => [s.id, s.lyrics.verse1[0]]), out2.map((s) => [s.id, s.lyrics.verse1[0]]), 'stable');
  const texts = out1.map((s) => s.lyrics.verse1[0]).sort();
  assert.deepEqual(texts, ['local unsaved edit', 'remote committed edit'], 'both branches exported');
  assert.ok(out1.some((s) => s.id !== id && /saved on this device/.test(s.title)), 'remote branch has its own id and label');
  // Reimport onto a blank shelf restores both versions; neither overwrites the other.
  const blank = S.makeLibrary(S.memoryStorage());
  const back = S.importText(S.exportSongs(c.allForExport()));
  assert.equal(back.songs.length, 2);
  back.songs.forEach((s) => assert.notEqual(blank.importSong(s), false));
  assert.deepEqual(blank.list().map((s) => s.lyrics.verse1[0]).sort(), ['local unsaved edit', 'remote committed edit']);
});
test('when the stored record cannot be read, the export says what is excluded instead of claiming completeness', () => {
  const mem = S.memoryStorage();
  const first = S.makeLibrary(mem);
  first.save(say(S.createSong({ title: 'X' }), 'committed'));
  const id = first.list()[0].id;
  // storage now refuses reads of the songs key and refuses all writes
  const st = wrap(mem, {
    getItem: (k) => { if (k === K) throw new Error('unreadable'); return mem.getItem(k); },
    setItem(k, v) { throw new Error('QuotaExceededError'); },
  });
  const a = S.makeLibrary(st);
  const open = a.get(id) || first.get(id);
  assert.equal(a.save(say(S.cloneSong(open), 'local only'), true), false, 'write refused');
  assert.equal(a.hasUnsaved(), true);
  const out = JSON.parse(S.exportSongs(a.allForExport())).songs;
  assert.ok(out.some((s) => s.lyrics.verse1[0] === 'local only'), 'local branch still exported');
  assert.ok(a.exportExcluded >= 1, 'unreadable stored record is reported as excluded, not claimed complete');
});
test('persistence-status wording is truthful (scrap move, backup request)', () => {
  const fs = require('node:fs'), path = require('node:path');
  const lyrics = fs.readFileSync(path.join(__dirname, '..', 'js', 'room-lyrics.js'), 'utf8');
  assert.ok(!lyrics.includes('Saved to scrap paper'), 'scrap move must not claim Saved before the save');
  assert.ok(/unsaved until the next save/.test(lyrics), 'scrap move says unsaved');
  assert.ok(!/nothing is lost/.test(lyrics), 'no unconditional assurance while the scrap is unsaved');
  assert.ok(/download a backup/.test(lyrics), 'scrap move points at the backup when saving fails');
  const studio = fs.readFileSync(path.join(__dirname, '..', 'js', 'room-studio.js'), 'utf8');
  assert.ok(!studio.includes('Backup file created'), 'studio must not claim the file exists before delivery');
  assert.ok(/download requested/.test(studio) && /copy it into a file/.test(studio), 'truthful requested/copy-available wording');
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  assert.ok(!app.includes('bannerBackupAt'), 'banner must not hide on a mere download request');
  assert.ok(/banner-dismiss/.test(app), 'banner stays until user-verified or saved');
});

test('focused 30-scrap full song with a refused edit: dual-branch export and blank restore both keep all scraps', () => {
  const { mem, id, a, b } = pair();
  b.save(say(b.get(id), 'remote branch'), true);
  const st = refusing(mem); st.full = true;
  const c = S.makeLibrary(st); c.reload();
  const open = c.get(id);
  open.scraps = Array.from({ length: 30 }, (_, i) => 'scrap ' + i); // full scrap paper
  assert.equal(c.save(say(open, 'local branch'), true), false, 'write refused (full)');
  const out = JSON.parse(S.exportSongs(c.allForExport())).songs;
  assert.deepEqual(out.map((s) => s.lyrics.verse1[0]).sort(), ['local branch', 'remote branch']);
  const local = out.find((s) => s.lyrics.verse1[0] === 'local branch');
  assert.equal(local.scraps.length, 30, 'full scraps survive export');
  const blank = S.makeLibrary(S.memoryStorage());
  S.importText(S.exportSongs(c.allForExport())).songs.forEach((s) => blank.importSong(s));
  const restored = blank.list().find((s) => s.lyrics.verse1[0] === 'local branch');
  assert.equal(restored.scraps.length, 30, 'full scraps survive blank-shelf restore');
});
