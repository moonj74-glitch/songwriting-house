# Songwriting House (v1.0.0)

A standalone browser game where players walk through a house of songwriting rooms
and come out with an original short song they can play, save and revisit.

No server, account, paid service or build step is required. Everything runs in the
browser: music is synthesized with the Web Audio API and songs are saved in the
browser's local storage on that device.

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
node --test tests/unit.test.js     # pure logic: music, lyrics, storage, stamps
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
