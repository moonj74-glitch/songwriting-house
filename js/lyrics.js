/*
 * Songwriting House — lyric helpers: syllables, rhyme sounds, topics, sparks.
 * Pure functions (no DOM) so they can be tested in Node.
 * Syllable and rhyme detection are approximate on purpose; the game says so.
 */
(function (root, factory) {
  var mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  if (root) { root.SWH = root.SWH || {}; root.SWH.Lyrics = mod; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function cleanWord(w) { return String(w || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z]/g, ''); }

  /* Look-ups by a word the player typed ask only for the table's own words: "constructor" is a word, not a table entry. */
  function own(table, k) { return Object.prototype.hasOwnProperty.call(table, k) ? table[k] : undefined; }

  var SYLLABLE_OVERRIDES = {
    the: 1, fire: 1, hour: 1, our: 1, every: 3, everything: 4, evening: 2, family: 3, heaven: 2, poem: 2,
    quiet: 2, idea: 3, real: 1, being: 2, going: 2, doing: 2, people: 2, little: 2, maybe: 2, someone: 2,
    something: 2, somewhere: 2, sometimes: 2, forever: 3, beautiful: 3, lonely: 2, lovely: 2, only: 2,
    alive: 2, believe: 2, tonight: 2, today: 2, tomorrow: 3, area: 3, radio: 3, piano: 3, eyes: 1,
    smile: 1, while: 1, mile: 1, time: 1, lives: 1, loved: 1, moved: 1, named: 1, tired: 1, flower: 2, power: 2,
    hello: 2, sunrise: 2, sunset: 2, cities: 2, city: 2, coffee: 2,
    create: 2, lion: 2, science: 2, cruel: 2, fuel: 2, rhythm: 2, poetry: 3, queue: 1, beautifully: 4, tire: 1,
    riot: 2, giant: 2, diamond: 2, violin: 3, video: 3, period: 3, ruin: 2, trial: 2, dial: 2, denial: 3, quietly: 3,
    society: 4, anxiety: 4, variety: 4, diary: 3, client: 2, chaos: 2, oasis: 3, museum: 3,
    business: 2, anyone: 3, someday: 2, somebody: 3, everybody: 4, lifetime: 2, homesick: 2, loneliness: 3,
    diet: 2, poet: 2, neon: 2, ideas: 3, realize: 3, theater: 3, violet: 3, liar: 2, via: 2,
    stereo: 3, rodeo: 3, cameo: 3, created: 3, creation: 3, usual: 3, unusual: 4, actual: 3, anxious: 2
  };

  function syllablesInWord(word) {
    var w = cleanWord(word);
    if (!w) return 0;
    if (own(SYLLABLE_OVERRIDES, w)) return own(SYLLABLE_OVERRIDES, w);
    if (w.length <= 3) return 1;
    // Plurals that add a syllable: wish-es, box-es, ros-es, plac-es, chang-es.
    if (/(?:ch|sh|[sxz])es$/.test(w)) return syllablesInWord(w.slice(0, -2)) + 1;
    if (/[cg]es$/.test(w)) return syllablesInWord(w.slice(0, -1)) + 1;
    // cry-ing, fly-ing, stud-y-ing: the y and the -ing are two sounds.
    if (/ying$/.test(w)) return syllablesInWord(w.slice(0, -3)) + 1;
    // A silent e before a suffix is not sounded: care-ful, safe-ly, home-less, move-ment.
    w = w.replace(/([aeiouy][^aeiouy]{1,2})e(ful|fully|ly|less|lessly|ness|ment|ments)$/, '$1$2')
      // A silent e after a vowel and l: whole, smiles, smiled, rules.
      .replace(/([aeiouy])l(?:e|es|ed)$/, '$1l')
      // -cious and -tious are one sound: pre-cious, de-li-cious.
      .replace(/([ct])ious$/, '$1us');
    // A final -ted or -ded is its own syllable (want-ed, need-ed), so only drop other silent -ed endings.
    var base = w.replace(/(?:[^laeiouy]es|[^laeiouytd]ed|[^laeiouy]e)$/, '').replace(/^y/, '');
    var m = base.match(/[aeiouy]{1,2}/g);
    return Math.max(1, m ? m.length : 1);
  }

  function words(line) {
    return String(line || '').split(/[\s\-—]+/).map(function (w) { return w.trim(); }).filter(function (w) { return cleanWord(w); });
  }

  function countLineSyllables(line) {
    return words(line).reduce(function (s, w) { return s + syllablesInWord(w); }, 0);
  }

  function lastWord(line) {
    var ws = words(line);
    return ws.length ? cleanWord(ws[ws.length - 1]) : '';
  }

  /* Split a word into n display chunks at vowel-group boundaries. */
  function splitWord(word, n) {
    var w = String(word);
    if (n <= 1) return [w];
    var lower = w.toLowerCase();
    var groups = [];
    var re = /[aeiouy]+/g, m;
    while ((m = re.exec(lower))) groups.push(m.index);
    if (groups.length < n) {
      var out = [w];
      for (var k = 1; k < n; k++) out.push('–');
      return out;
    }
    var cuts = [];
    for (var i = 1; i < n; i++) {
      var g = groups[i];
      var cut = g;
      if (g - 1 > 0 && !/[aeiouy]/.test(lower[g - 1])) cut = g - 1;
      if (cuts.length && cut <= cuts[cuts.length - 1]) cut = cuts[cuts.length - 1] + 1;
      cuts.push(cut);
    }
    var parts = [], prev = 0;
    cuts.forEach(function (c) { parts.push(w.slice(prev, c)); prev = c; });
    parts.push(w.slice(prev));
    if (parts.some(function (p) { return !p; })) {
      var alt = [w];
      for (var j = 1; j < n; j++) alt.push('–');
      return alt;
    }
    return parts;
  }

  /* Line -> list of syllable chunks for the rhythm strip. */
  function syllableChunks(line) {
    var out = [];
    words(line).forEach(function (w) {
      var n = syllablesInWord(w);
      splitWord(w.replace(/[^A-Za-z’']/g, ''), n).forEach(function (part, i) {
        out.push({ text: part, wordStart: i === 0 });
      });
    });
    return out;
  }

  /* ---------------- Rhymes ---------------- */
  var FAMILY_TEXT = [
    'ay: day way stay play say away today okay gray grey stray sway delay pray may hey they weigh lay ray pay',
    'ite: night light bright right sight flight tonight fight white write kite bite quite polite ignite invite delight might tight',
    'ove: love above of glove dove shove',
    'art: heart apart start part art chart smart',
    'ane: rain again pain train plain chain lane main brain remain explain insane vein',
    'ame: name same game flame came frame blame shame aim claim',
    'ire: fire higher desire wire choir entire inspire tire',
    'ee: free me see be tree sea key three agree we he she glee guarantee',
    'ong: song long along strong wrong belong',
    'ind: mind find kind behind blind signed unwind remind',
    'ime: time rhyme climb dime chime prime',
    'ine: line shine mine fine sign divine wine nine design',
    'ome: home roam foam comb dome',
    'one: alone phone stone bone known grown own shown thrown zone',
    'oo: you true blue through do new too knew view few two who',
    'ore: more door floor before shore core store for four pour roar ignore explore',
    'ow: now how wow allow somehow vow',
    'o: go know slow glow show below though snow grow low flow ago',
    'ed: said head bed red instead ahead bread thread spread led fled',
    'ace: face place space race grace embrace chase case base erase trace',
    'ate: late wait great straight fate weight gate create state date celebrate',
    'ade: made shade fade afraid stayed played parade blade trade',
    'ear: here near clear fear year dear appear disappear cheer steer',
    'air: there air where care share hair stare bare wear rare chair fair aware anywhere',
    'un: sun run fun one done someone begun won none',
    'own: down town crown frown brown drown',
    'ound: around sound found ground round bound underground',
    'ell: well tell bell fell spell shell hotel farewell smell',
    'ill: will still hill fill until chill thrill skill spill',
    'ing: sing ring thing spring bring king wing string swing',
    'ive: alive drive arrive five survive thrive dive',
    'eel: feel real heal steal deal wheel reveal meal',
    'eem: dream stream seem team scream gleam beam theme',
    'een: green seen between clean mean screen queen',
    'et: yet forget regret met set get let wet sunset upset',
    'eye: eye sky why fly high cry try goodbye lie by my sigh reply',
    'ast: last fast past cast vast blast passed',
    'old: old cold hold told gold bold rolled',
    'ost: lost cost crossed frost tossed',
    'ack: back track black lack crack pack stack',
    'ide: side ride hide wide pride inside tide guide slide decide tried cried',
    'ance: dance chance glance romance advance',
    'oon: moon soon tune june noon balloon afternoon',
    'oom: room bloom gloom zoom',
    'eep: deep sleep keep weep sweep leap',
    'ole: soul whole goal control hole roll bowl',
    'ard: hard card guard yard',
    'est: best rest test chest west nest',
    'end: friend end send bend mend pretend'
  ];
  var NEAR = [['ome', 'one'], ['ime', 'ine'], ['ime', 'ind'], ['ine', 'ind'], ['ove', 'un'], ['ite', 'ide'], ['ate', 'ade'],
    ['ane', 'ame'], ['oon', 'oom'], ['eem', 'een'], ['art', 'ard'], ['ear', 'air'], ['old', 'ole'], ['eel', 'ee'], ['eye', 'ide'],
    ['ow', 'ound'], ['own', 'ound'], ['est', 'et'], ['end', 'et'], ['ay', 'ane'], ['ay', 'ade']];

  var FAMILIES = {};
  var WORD_TO_FAMILY = {};
  FAMILY_TEXT.forEach(function (line) {
    var parts = line.split(':');
    var id = parts[0].trim();
    var list = (parts[1] || '').split(/\s+/).map(cleanWord).filter(Boolean);
    if (!list.length) return;
    FAMILIES[id] = list;
    list.forEach(function (w) { if (!own(WORD_TO_FAMILY, w)) WORD_TO_FAMILY[w] = id; });
  });

  /* Common words whose spelling misleads the sound rules below. Each one maps to the rhyme key it
     really sounds like, so it only meets words that share that sound (come rhymes with drum, not home). */
  var KEY_EXCEPTIONS = {
    come: 'um', some: 'um', become: 'um', welcome: 'um', overcome: 'um',
    gone: 'on', were: 'er', your: 'ore', to: 'oo', into: 'oo', onto: 'oo',
    move: 'oove', prove: 'oove', improve: 'oove', remove: 'oove', approve: 'oove', groove: 'oove',
    drove: 'ohve', stove: 'ohve', grove: 'ohve', cove: 'ohve', wove: 'ohve', strove: 'ohve', clove: 'ohve',
    give: 'iv', live: 'iv', forgive: 'iv',
    good: 'uud', wood: 'uud', hood: 'uud', stood: 'uud', could: 'uud', would: 'uud', should: 'uud', understood: 'uud',
    childhood: 'uud', neighborhood: 'uud', blood: 'ud', flood: 'ud',
    bear: 'are', pear: 'are', swear: 'are',
    mere: 'ear', sphere: 'ear', sincere: 'ear', severe: 'ear', atmosphere: 'ear', interfere: 'ear',
    anyone: 'un', everyone: 'un',
    blown: 'one', flown: 'one', mown: 'one', sown: 'one', unknown: 'one', overgrown: 'one', outgrown: 'one',
    cow: 'aow', brow: 'aow', plow: 'aow', chow: 'aow', eyebrow: 'aow', anyhow: 'aow',
    obey: 'ay', convey: 'ay', prey: 'ay', survey: 'ay', disobey: 'ay',
    deny: 'eye', apply: 'eye', supply: 'eye', rely: 'eye', defy: 'eye', july: 'eye', imply: 'eye',
    butterfly: 'eye', lullaby: 'eye', satisfy: 'eye', bye: 'eye',
    wind: 'inned', although: 'o', dough: 'o', sweat: 'et', threat: 'et', break: 'ake', steak: 'ake'
  };

  function rhymeKey(word) {
    var w = cleanWord(word);
    if (!w) return '';
    if (own(KEY_EXCEPTIONS, w)) return own(KEY_EXCEPTIONS, w);
    if (/[^aeiou]y$/.test(w)) return syllablesInWord(w) === 1 ? 'eye' : 'ee';
    if (/(igh|ie)$/.test(w) && w.length <= 5) return 'eye';
    var key;
    if (w.length > 4 && /[^aeiouy]ed$/.test(w) && /[aeiouy]/.test(w.slice(0, -2))) {
      // Past tenses like walked or wanted: the sound lives in the stem (walk-ed, want-ed), not in "ed".
      key = w.slice(0, -2).match(/[aeiouy]+[^aeiouy]*$/)[0] + 'ed';
    } else if (/[^aeiou]le$/.test(w) && /[aeiouy]/.test(w.slice(0, -2))) {
      // little, table, candle: compare the whole ending (ittle, able, andle).
      key = w.slice(0, -2).match(/[aeiouy]+[^aeiouy]*$/)[0] + 'le';
    } else {
      var silentE = false;
      if (w.length > 3 && /[^aeiou]e$/.test(w)) { w = w.slice(0, -1); silentE = true; }
      var m = w.match(/[aeiouy]+[^aeiouy]*$/);
      key = m ? m[0] : w;
      if (silentE) key += 'e';
    }
    key = key.replace(/^ight/, 'ite').replace(/^igh/, 'i').replace(/^y/, 'i');
    if (/^ai[nl]$/.test(key)) key = 'a' + key.slice(2) + 'e';
    if (key === 'ait') key = 'ate';
    if (key === 'aid') key = 'ade';
    if (/^ea[mtlnpks]$/.test(key)) key = 'ee' + key.slice(2);
    if (/^oa[tdlnm]$/.test(key)) key = 'o' + key.slice(2) + 'e';
    if (/^(ue|ew|oo)$/.test(key)) key = 'oo';
    if (key === 'ead') key = 'ed';
    if (key === 'eart') key = 'art';
    return key;
  }

  /* Which family an unlisted word joins, by its rhyme key. Each family claims only the key that
     matches its own name; a few extra spellings are listed by hand below. Keys are never taken from
     a family's odd spellings (great, said, through, four), which used to pull in words that do not
     rhyme (sweet with late, paid with said, enough with you). */
  var KEY_TO_FAMILY = {};
  Object.keys(FAMILIES).forEach(function (id) { if (!KEY_TO_FAMILY[id]) KEY_TO_FAMILY[id] = id; });
  var EXTRA_KEYS = {
    are: 'air', air: 'air', ere: 'air', eer: 'ear', oor: 'ore', oar: 'ore', ow: 'o', aow: 'ow', ied: 'ide', ayed: 'ade',
    une: 'oon', aim: 'ame', iend: 'end', iew: 'oo', ign: 'ine', igned: 'ind', ey: 'ee', ossed: 'ost', assed: 'ast', olled: 'old'
  };
  Object.keys(EXTRA_KEYS).forEach(function (k) { if (FAMILIES[EXTRA_KEYS[k]]) KEY_TO_FAMILY[k] = EXTRA_KEYS[k]; });

  function familyOf(word) {
    var w = cleanWord(word);
    if (!w) return null;
    if (own(WORD_TO_FAMILY, w)) return own(WORD_TO_FAMILY, w);
    var k = rhymeKey(w);
    return own(KEY_TO_FAMILY, k) || null;
  }

  /* Group id used to compare line endings. */
  function rhymeGroup(word) {
    var w = cleanWord(word);
    if (!w) return null;
    return familyOf(w) || ('k:' + rhymeKey(w));
  }

  function rhymesWith(word) {
    var w = cleanWord(word);
    var fam = familyOf(w);
    var perfect = [], near = [];
    if (fam) {
      perfect = FAMILIES[fam].filter(function (x) { return x !== w; });
      NEAR.forEach(function (pair) {
        var other = pair[0] === fam ? pair[1] : pair[1] === fam ? pair[0] : null;
        if (other && FAMILIES[other]) near = near.concat(FAMILIES[other]);
      });
    }
    var seen = Object.create(null);
    near = near.filter(function (x) { if (x === w || seen[x] || perfect.indexOf(x) !== -1) return false; seen[x] = true; return true; });
    return { word: w, family: fam, perfect: perfect.slice(0, 16), near: near.slice(0, 10) };
  }

  /* Rhyme pattern letters for a set of lines, e.g. ['A','B','A','B']; '' for empty lines. */
  function rhymeScheme(lines) {
    var groups = (lines || []).map(function (l) { return rhymeGroup(lastWord(l)); });
    var letters = [];
    var map = Object.create(null);
    var next = 0;
    var counts = Object.create(null);
    groups.forEach(function (g) { if (g) counts[g] = (counts[g] || 0) + 1; });
    groups.forEach(function (g) {
      if (!g) { letters.push(''); return; }
      if (!(g in map)) map[g] = String.fromCharCode(65 + next++);
      letters.push(map[g]);
    });
    var rhymed = letters.map(function (L, i) { return !!(groups[i] && counts[groups[i]] > 1); });
    return { letters: letters, rhymed: rhymed, anyRhyme: rhymed.some(Boolean) };
  }

  /* ---------------- Topics, sparks, word lists ---------------- */
  var TOPICS = [
    { id: 'home', name: 'Home', icon: '🏡',
      sparks: ['What does home smell like?', 'Which room do you remember best, and why?', 'Who is waiting there, or who used to be?', 'What sound tells you that you are home?'],
      words: ['porch light', 'kitchen', 'front door', 'keys', 'window', 'supper', 'floorboards', 'photographs', 'garden', 'quiet'] },
    { id: 'road', name: 'Road Trip', icon: '🚗',
      sparks: ['Where are you driving, and who is in the passenger seat?', 'What song is on the radio?', 'What are you leaving behind?', 'What does the sky look like right now?'],
      words: ['highway', 'radio', 'map', 'gas station', 'sunrise', 'mile marker', 'windows down', 'back seat', 'horizon', 'neon'] },
    { id: 'miss', name: 'Someone I Miss', icon: '💌',
      sparks: ['What is one small habit of theirs you remember?', 'What would you tell them today?', 'Where did you last see them?', 'What do you still have that reminds you of them?'],
      words: ['letter', 'old jacket', 'laugh', 'phone call', 'photograph', 'doorway', 'empty chair', 'their song', 'promise', 'goodbye'] },
    { id: 'start', name: 'Starting Over', icon: '🌱',
      sparks: ['What did you finally let go of?', 'What is the first morning of the new start like?', 'What are you scared of, and what are you excited about?', 'What would your old self say to you?'],
      words: ['new key', 'boxes', 'first light', 'clean slate', 'seed', 'bridge', 'open road', 'deep breath', 'second chance', 'spring'] },
    { id: 'night', name: 'City at Night', icon: '🌃',
      sparks: ['What do you hear from your window at midnight?', 'Who else is still awake out there?', 'Where are you walking to?', 'What is glowing?'],
      words: ['streetlight', 'sirens', 'rooftop', 'taxi', 'rain', 'neon sign', 'subway', 'diner', 'skyline', 'echo'] },
    { id: 'perfect', name: 'A Perfect Day', icon: '☀️',
      sparks: ['How does the perfect day begin?', 'What are you eating?', 'Who is there with you?', 'What would you never want to forget about it?'],
      words: ['sunshine', 'lemonade', 'barefoot', 'picnic', 'laughter', 'ocean', 'golden hour', 'bicycle', 'breeze', 'sleepy'] },
    { id: 'friends', name: 'Friendship', icon: '🤝',
      sparks: ['How did you meet your friend?', 'What inside joke only the two of you get?', 'When did they show up for you?', 'What would you do together on a free afternoon?'],
      words: ['inside joke', 'late nights', 'road', 'shoulder', 'promise', 'backyard', 'old photos', 'hometown', 'loyal', 'together'] },
    { id: 'bugs', name: 'Something That Bugs Me', icon: '⚡',
      sparks: ['What keeps happening that you wish would stop?', 'What would you say if nobody could interrupt you?', 'Who needs to hear this?', 'What would make it better?'],
      words: ['traffic', 'alarm clock', 'waiting room', 'noise', 'rules', 'excuses', 'broken', 'enough', 'loud', 'again'] },
    { id: 'weather', name: 'Weather', icon: '\u26C8\uFE0F',
      sparks: ['What is the sky doing right now, and how does it match your mood?', 'Who are you stuck inside with?', 'What does the air smell like before the storm?', 'What changes when the sun comes out?'],
      words: ['thunder', 'umbrella', 'puddle', 'fog', 'heat wave', 'first snow', 'window fog', 'rainbow', 'wind', 'storm'] },
    { id: 'nostalgia', name: 'Growing Up', icon: '\uD83D\uDEB2',
      sparks: ['What did your street look like when you were ten?', 'What did you think grown-ups knew?', 'What object from childhood do you wish you still had?', 'What would you tell your younger self?'],
      words: ['bicycle', 'school bus', 'tree house', 'cassette', 'summer', 'backyard', 'curfew', 'sneakers', 'skinned knee', 'streetlights'] },
    { id: 'work', name: 'Working Day', icon: '\uD83D\uDD27',
      sparks: ['What do your hands do all day?', 'What is the first thing you do when you clock out?', 'Who do you work beside?', 'What are you working toward?'],
      words: ['coffee', 'time clock', 'tool belt', 'overtime', 'paycheck', 'lunch break', 'boss', 'commute', 'sore back', 'weekend'] },
    { id: 'own', name: 'My Own Idea', icon: '✏️',
      sparks: ['Describe one picture from your idea in detail.', 'What is the feeling underneath it?', 'If this song were a place, what would it look like?', 'What is one thing you would never say out loud, but could sing?'],
      words: ['morning', 'shadow', 'river', 'heartbeat', 'window', 'storm', 'stars', 'road', 'fire', 'home'] }
  ];

  var COLOR_WORDS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'violet', 'pink', 'gold', 'golden', 'silver',
    'gray', 'grey', 'black', 'white', 'brown', 'crimson', 'scarlet', 'amber', 'indigo', 'turquoise', 'navy', 'rose'];

  function hasColorWord(text) {
    return words(text).some(function (w) { return COLOR_WORDS.indexOf(cleanWord(w)) !== -1; });
  }

  var PLACEHOLDERS = {
    verse1: ['Set the scene: where are you?', 'What do you see or hear?', 'What is happening?', 'What is on your mind?'],
    chorus: ['Your big idea, in a few words', 'Say it another way', 'Repeat it, or add a twist', 'Land the feeling'],
    verse2: ['What has changed since verse 1?', 'A new detail', 'Where is the story going?', 'Lead back into the chorus'],
    verse3: ['Where does the story end up?', 'One last detail', 'What do you know now?', 'Hand it to the final chorus'],
    bridge: ['A new angle: what have we not said?', 'Zoom out, or zoom way in', 'A question, a confession, a turn', 'Lead us home to the chorus']
  };

  var GLOSSARY = [
    ['Verse', 'The storytelling part. Verses usually share a melody but have different words.'],
    ['Chorus', 'The part that comes back with the same words. It usually holds the big idea, or hook.'],
    ['Bridge', 'A one-time section with new words, melody and chords. It gives contrast before a final chorus.'],
    ['Intro and outro', 'Instrumental openings and endings that set the mood or wind the song down.'],
    ['Hook', 'The catchy bit people remember: often a line or melody in the chorus.'],
    ['Bar (or measure)', 'A small unit of time. Here, every bar has 4 beats, and each lyric line gets one bar.'],
    ['Beat', 'The steady pulse you tap your foot to.'],
    ['Tempo (BPM)', 'How fast the beat goes, in beats per minute.'],
    ['Melody', 'The tune: a series of notes with pitches and lengths. It is what a singer sings.'],
    ['Pitch', 'How high or low a note sounds.'],
    ['Chord', 'Several notes played together. Chords give the music its color and mood.'],
    ['Progression', 'A series of chords, like the four slots in a chord pot.'],
    ['Key', 'The home base for a song\'s notes and chords. Changing the key moves everything higher or lower together.'],
    ['Major and minor', 'Two chord colors. Major often sounds brighter; minor often sounds shadier. How they feel is up to you.'],
    ['Roman numerals', 'Musicians name chords by their place in the key: I is home, IV and V are close neighbors, vi is the tender minor chord.'],
    ['Rhyme scheme', 'The pattern of which line endings rhyme, shown with letters like A A B B or A B A B.'],
    ['Slant rhyme', 'Words that almost rhyme, like home and alone. They often sound more natural than perfect rhymes.'],
    ['Syllable', 'A beat of a word. "Morning" has two: morn-ing. Melodies often give each syllable its own note.'],
    ['Arrangement', 'The order of a song\'s sections, and the instruments that play them.']
  ];

  var SPARK_RULES = [
    'Write the chorus with five words or fewer per line.',
    'Use a color in every verse.',
    'Start the song with the chorus.',
    'Make verse 2 answer a question asked in verse 1.',
    'Use only three different chords.',
    'Put a long note at the end of every chorus line.',
    'Write one line you would never say out loud.',
    'Name a real place in the first line.',
    'Use a minor chord on the very first bar.',
    'Let the bridge be a question.',
    'Repeat your first chorus line twice.',
    'Use a sound word, like hum, crash or tick.'
  ];

  return {
    syllablesInWord: syllablesInWord, countLineSyllables: countLineSyllables, words: words, lastWord: lastWord,
    splitWord: splitWord, syllableChunks: syllableChunks, rhymeKey: rhymeKey, familyOf: familyOf,
    rhymeGroup: rhymeGroup, rhymesWith: rhymesWith, rhymeScheme: rhymeScheme,
    TOPICS: TOPICS, GLOSSARY: GLOSSARY, SPARK_RULES: SPARK_RULES, COLOR_WORDS: COLOR_WORDS, hasColorWord: hasColorWord, PLACEHOLDERS: PLACEHOLDERS,
    FAMILIES: FAMILIES, cleanWord: cleanWord
  };
});
