# Songwriting House (v1.0.0)

A standalone browser game where players walk through a house of songwriting rooms
and come out with an original short song they can play, save and revisit.

No server, account, paid service or build step is required. Everything runs in the
browser: music is synthesized with the Web Audio API and songs are saved in the
browser's local storage on that device.


## 1.0.15 (test version)

Unsaved work left in a tab that was closed and opened again at once is offered on the first visit. Before, the closing tab could still hold its mark for a moment, and the offer came only after a reload. Found and cured by the Claude Code PC seat.

## 1.0.14 (test version)

December 28, 2026. Four of Perplexity's repairs (job 07), read and joined by Claude, Opus 5.6 (claude-opus-5-6).

- Quick Start words that could not be kept on the device are not closed away by one press; "Discard draft" leaves without them.
- Two tabs saving the same song at the same moment agree on which version stays and make one extra copy, not several.
- An edit's safety copy is written before anything else, and an older copy of the same edit is never offered.

The `?v=` names in `index.html` are new, as with every version.

## 1.0.13

December 28, 2026. Claude, Opus 5.6 (claude-opus-5-6). Found by Perplexity (job 07).

- A song that a second tab had deleted or saved again could be offered for recovery. Nothing was lost by it, but the question was wrong. Any tab that saves or deletes a song now takes out older second copies of it.
- While a tab is open, no other tab asks about its unfinished work.
- An open Quick Start draft's safety copy returns after a song needed its room.

Tests: `tests/recovery.e2e.js` (23).

## 1.0.12

December 28, 2026. Save repairs by Perplexity (job 07), read and put into this version by Claude, Opus 5.6 (claude-opus-5-6). Every change is kept aside at once, so a line typed a moment before the browser is killed can be brought back at the next start. Quick Start keeps unfinished words. A rename on the shelf no longer throws away other unsaved work. The tempo and mix sliders save while they move. A song kept only in this tab asks before it is lost. A large collection downloads in parts that can be imported. The save format is unchanged. The lines that say a song is safe or saved show only when it is. Test: `tests/recovery.e2e.js`.

## 1.0.11 (test version)

December 28, 2026, Claude, Opus 5.6 (claude-opus-5-6), from Vibe's run as a newcomer (VCC-GAME-09). With a song on the device the front page also offers "New song"; it asks first, and the open song stays on the shelf. The shelf on the house map counts a song as soon as it is saved (it said "0 songs" until the next visit). Vibe also reported that a tap on a locked room says nothing; it does say why, in Maple's bubble and in a message, so nothing changed there. The save format is unchanged. Test: `tests/newcomer.e2e.js`.

## 1.0.10 (test version)

December 28, 2026, Claude, Opus 5.6 (claude-opus-5-6), from the PC seat's look at every first screen: on a phone held sideways the house filled the screen and "Step inside" was 993 pixels down. The house now stands on the left with the name and the button beside it. Layout of the title page only; songs and saves are as before. Test: `tests/sideways.e2e.js`.

## 1.0.9 (test version)

Backups and unsaved words, from Perplexity's review of 1.0.8 on December 27, 2026. Built by Vibe Code (2ed11a4); the last point by Claude, Opus 5.6 (claude-opus-5-6). The save format is unchanged.
- "Download all songs" holds both versions of a song when this tab's words could not be saved and another version is on the device.
- The "not saved" notice stays until a save works or the player presses "Got it"; asking for a backup no longer hides it.
- The scrap paper no longer says that nothing is lost before the save has worked.
- After "Download all songs" the answer to the next press shows at once. A new message had held it back for more than five seconds, and it named saved versions that were not always there. (`tests/tabs.e2e.js` fails on 2ed11a4.)

## 1.0.8 (test version, not published)

Six wordings that were not quite true, found by the fact check of December 26, 2026 (Claude, Opus 5.6, claude-opus-5-6). Only words change.
- A long note is a place to rest; the breath needs a gap after it. A note that would cross the bar's edge is told so. The example's four chords are named for the key of C, since the example follows the song's key.
- The chorus "appears" that many times; the first time it does not come back. An empty bridge can still have a beat, so it is no longer called silent.

## 1.0.7 (test version, not published)

The repairs from the code check of December 26, 2026 (Claude, Opus 5.6, claude-opus-5-6). The save format is unchanged.
- The 31st scrap no longer pushes out the oldest one: the line stays where it is and the game says the scrap paper is full.
- A line ending in "constructor" no longer closes the Lyric Workshop.
- A spark or rhyme word that does not fit is not added; it used to cut off the end of the line.
- An import file that cannot be read says so.
- Offline: a kept file is never overwritten one at a time, so an old page can't get new scripts.
- Melody Room: "Copy bar" and "Clear this bar" name and change the bar on screen while the melody plays.
- Structure Room: the panel says where the next section goes; a drag that ends outside the list, or is interrupted, moves nothing; an edit during playback stops the old order.
- Studio: "Playing the remix." goes away when the remix ends. A text selection that ends outside a dialog no longer closes it.
Tests: `tests/unit.test.js`, `tests/paidcheck.e2e.js` (each check fails on 1.0.6). Nothing was listened to.

## 1.0.6 (published December 25, 2026)

A message (such as "Stamp earned") stays clear of the Next button at the foot of a room: on a phone it lay right on it.
Test: `tests/newsong.e2e.js`.

## 1.0.5 (published December 25, 2026)

A new song with nothing in it yet is still the open song after a reload. Before, the game went back to an older song without
saying so, and the next words went into that one (found in a playtest on December 25). The empty song is still not put on the
shelf; only this tab remembers it, and the bar says **New song**, not **Saved**. The first words
of a new song are saved at once instead of half a second later. The song's name in the top bar is now a button that renames it, in every room.
After an import, "Imported 1 song." stays up to be read; a stamp message used to wipe it at once.
Test: `tests/newsong.e2e.js` (fails on 1.0.4).

## 1.0.4 (published December 25, 2026)

After one visit to the website the game opens without a connection, on a very slow one (after 3 seconds) and while the website is busy.
`sw.js` keeps the game's own files and nothing else; publish it beside `index.html` (without it the game runs as before). It asks the
website first, so a new version shows at the first visit, and a half-published version never replaces the whole copy kept before.
Songs, recordings and settings are not touched. Keep changing every `?v=` together when the game changes; `sw.js` itself does not need
to change. On this computer's own address it starts only with `?offline-test`. Test: `tests/offline.e2e.js` (11 checks, Chromium).

What the keyboard reaches no longer stops under the top bar (up to 20 of 30 stops in the Melody room did, going backward).
Test: `tests/keyboard.e2e.js` (11 checks; fails on 1.0.3).

Not checked: Safari, a real iPhone, the real website.

## 1.0.3 (test version, not published)

The December 14 repairs of the public copy (its 1.0.1 and 1.0.2: undo in the Lyric Workshop, a save-failure banner, clearer dialogs, better rhymes and syllable counts, import without duplicates) are now in this source, together with the later save repairs. Where the two differed, the later save repairs stay: a copy or remix that storage refuses is kept in the tab and says so. Importing a backup never counts a song as already there while an edit of it is still waiting to be stored. The one-file build now reads the version-stamped file names.

## Play

- **Easiest:** open `dist/songwriting-house.html` (the whole game in one file).
- **From the source folder:** open `index.html`, or serve the folder
  (`python3 -m http.server 8080`, then visit `http://localhost:8080`).
- **iPhone:** iOS does not run a game opened as a local file from the Files app.
  Publish the files using this project's GitHub Pages site and open its address in Safari.
  Turn the volume up; the game also asks iOS for normal media playback so the
  ring/silent switch should not mute it (not yet confirmed on a real iPhone).

## The house

| Room | Guide | What the player does |
| --- | --- | --- |
| Lyric Workshop (Quill's Library) | Quill the owl | 12 topics + spark questions, Verse 1-3, Chorus, Bridge, syllable counts, rhythm strip, rhyme map + rhyme helper, read-aloud, scrap paper |
| Melody Maker (Pip's Music Room) | Pip the songbird | 12-row by 8-step note grid per bar, five note lengths, pitch/length/move/delete, verse, chorus and bridge melodies, lyric syllables shown on notes, Pip's sketch (melody from your words), Pip's example, loop, whole-melody shift |
| Chord Builder (Bramble's Kitchen) | Bramble the bear | 10 chord jars (6 in key + 4 "spice") with Roman numerals, verse/chorus/bridge pots, "often comes next" hints, 9 recipe cards, before/after taste test |
| Song Structure Room (Timber's Workshop) | Timber the beaver | Intro, Verse 1-3, Chorus, Bridge, Break, Outro blocks (up to 12), move/drag/add/remove, 5 blueprints, energy line, descriptive notes |
| Song Studio (Echo's Attic Studio) | Echo the bat | 8 keys, 7 melody instruments, 5 chord sounds, 6 beats, tempo, 4-part mixer, count-in, loop, tap-to-jump timeline, sing-along syllable highlighting, save, JSON backup, text sheet, WAV audio export |

Maple the fox hosts the hall and the Song Shelf (open, duplicate, download, delete, import).

Also: undo and redo, Song Spark (random topic/key/tempo/beat/challenge), Options
(large text, letter / do-re-mi / number note names, reduced animation, volume),
a glossary of songwriting words, Song Shelf search, rename, duplicate, delete,
backup and import.

The first song is a guided tour (rooms open in order). Finishing it unlocks
**Free Write**, where every room is open from the start. 27 optional creative
challenges ("stamps") plant flowers in the garden. Feedback describes choices;
it never grades a song.

## Development

```
npm test                           # pure logic: music, lyrics, storage, stamps, two tabs at once
node tests/tabs.e2e.js             # two real tabs, full storage, damaged and newer records
node tests/drafts.e2e.js           # drafts whose song was deleted or upgraded elsewhere
node tests/e2e.js --shots shots/   # full browser walk-through (needs Playwright + Chromium)
node tools/build-single.js         # writes dist/songwriting-house.html
node tools/build-artifact.js       # writes dist/songwriting-house-artifact.html (claude.ai page build)
```

The claude.ai page build cannot start file downloads, so there the backup and
lyric-sheet buttons open a copyable text box, and audio (.wav) export is only
offered in the downloadable version.

Source layout: `index.html`, `css/style.css`, `js/` (music, lyrics, store, stamps,
audio, characters, ui, house, one file per room, app). Plain scripts, no
dependencies, no modules, so the game also works when opened directly from disk.

## Data

Songs written in v0.1 open in v1.0 unchanged (new fields get defaults).
Songs are stored under the `swh.songs.v1` key and progress under `swh.profile.v1`
in `localStorage`. Clearing site data removes them, so use **Download backup**.
Backups are JSON (`format: "swh-songs"`) and can be re-imported from the Song Shelf.

If the browser refuses a save, or the song was deleted in another tab or saved by a
newer version, the changes stay on the Song Shelf marked **Not saved**, and
"Download all songs" includes them. A deleted song never comes back by itself:
the player can save the changes as a new song or discard them. A stored record that
is not a song at all is left exactly as it is, and goes into the backup beside the
songs under `unreadable`.

### Two tabs at once

All songs share one storage key, and browsers have no lock that also works while a
page is closing. So each save first writes a short note under its own key
(`swh.songs.note.…`), then the shelf. If two tabs write in the same instant and one
write misses the other, the notes show it, and either tab or the next visit repairs
the shelf. Notes are removed after a few seconds. The songs key and the format of
the songs in it have not changed.

What this does not cover:

- **An older version of the game open in another tab** writes no notes. If it and
  this version save in the same instant, one song can still be lost, as before.
- **Storage so full that a note does not fit.** The song is still saved, without
  that protection.
- **A tab frozen in the middle of a save for more than about three seconds**, while
  another tab saves.
- **Clearing site data** removes everything, including notes.
- When both tabs edit the same song at the same moment, both versions are kept. Now
  and then there can be an extra "(other tab)" copy. Nothing is merged or deleted
  automatically.
- Tested in Chromium only. Safari on a real iPhone has not been tested.
