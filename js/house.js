/*
 * Songwriting House — the house map and the in-room "props" that grow
 * as the song takes shape.
 */
(function () {
  'use strict';
  var SWH = window.SWH, M = SWH.Music, S = SWH.Store, C = SWH.Characters;

  /* Room hit areas in the 640x880 house drawing. */
  var AREAS = {
    studio:    { x: 140, y: 176, w: 360, h: 120 },
    lyrics:    { x: 58,  y: 316, w: 254, h: 200 },
    melody:    { x: 328, y: 316, w: 254, h: 200 },
    chords:    { x: 58,  y: 548, w: 180, h: 206 },
    hall:      { x: 252, y: 548, w: 136, h: 206 },
    structure: { x: 402, y: 548, w: 180, h: 206 }
  };
  var VB_W = 640, VB_H = 880;

  function count(song) {
    var lines = 0;
    ['verse1', 'chorus', 'verse2', 'verse3', 'bridge'].forEach(function (k) { song.lyrics[k].forEach(function (l) { if (l.trim()) lines++; }); });
    return {
      lines: lines,
      notes: M.countNotes(song.melody.verse) + M.countNotes(song.melody.chorus),
      chords: song.chords.verse.concat(song.chords.chorus, song.chords.bridge || []),
      blocks: song.arrangement
    };
  }

  function noteGlyph(x, y, color, scale) {
    var s = scale || 1;
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')"><ellipse cx="0" cy="10" rx="6" ry="4.6" fill="' + color + '" transform="rotate(-20 0 10)"/>' +
      '<rect x="4.2" y="-10" width="2.4" height="20" fill="' + color + '"/><path d="M6.6 -10 q8 4 6 12" stroke="' + color + '" stroke-width="2.4" fill="none"/></g>';
  }

  function houseSVG(song, profile, songCount, opts) {
    opts = opts || {};
    var c = song ? count(song) : { lines: 0, notes: 0, chords: [], blocks: [] };
    var ready = function (id) { return song ? S.roomReady(song, id) : false; };
    var stampCount = profile ? Object.keys(profile.stamps || {}).length : 0;
    var parts = [];
    parts.push('<svg class="house-svg" viewBox="0 0 640 880" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">');
    parts.push('<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#78c4ff"/><stop offset=".45" stop-color="#b9e2ff"/><stop offset=".8" stop-color="#ffe9c7"/></linearGradient>' +
      '<radialGradient id="lamp" cx=".5" cy=".2" r=".8"><stop offset="0" stop-color="#fff6c8" stop-opacity=".9"/><stop offset="1" stop-color="#fff6c8" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="lampGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff3b0" stop-opacity=".85"/><stop offset="1" stop-color="#fff3b0" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="sunGlow" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#ffd166" stop-opacity=".55"/><stop offset="1" stop-color="#ffd166" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="roofG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ef7458"/><stop offset="1" stop-color="#c24636"/></linearGradient>' +
      '<linearGradient id="wallG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fcebd6"/><stop offset="1" stop-color="#efd2ae"/></linearGradient>' +
      '<linearGradient id="hillG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9adb84"/><stop offset="1" stop-color="#6fbf6a"/></linearGradient>' +
      '<linearGradient id="roomShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2140" stop-opacity="0"/><stop offset="1" stop-color="#2b2140" stop-opacity=".10"/></linearGradient></defs>');
    parts.push('<rect width="640" height="880" fill="url(#sky)"/>');
    parts.push('<circle cx="560" cy="86" r="80" fill="url(#sunGlow)"/><circle cx="560" cy="86" r="40" fill="#ffd166"/><circle cx="548" cy="74" r="14" fill="#fff4c4" opacity=".55"/>');
    parts.push('<g class="cloud cloud-a" fill="#fff" opacity=".9"><ellipse cx="110" cy="96" rx="46" ry="18"/><ellipse cx="140" cy="84" rx="30" ry="20"/><ellipse cx="86" cy="86" rx="22" ry="14"/></g>');
    parts.push('<g class="cloud cloud-b" fill="#fff" opacity=".8"><ellipse cx="520" cy="200" rx="38" ry="14"/><ellipse cx="545" cy="190" rx="24" ry="15"/></g>');
    parts.push('<path d="M0 792 Q160 742 320 782 T640 772 V880 H0Z" fill="url(#hillG)"/><path d="M0 826 Q220 800 640 832 V880 H0Z" fill="#6dbd6a"/>');
    parts.push('<ellipse cx="320" cy="778" rx="300" ry="18" fill="#2b2140" opacity=".14"/>');
    // chimney + smoke
    parts.push('<rect x="452" y="74" width="40" height="110" rx="4" fill="#b5523f"/><rect x="452" y="74" width="12" height="110" rx="4" fill="#fff" opacity=".12"/><rect x="446" y="66" width="52" height="12" rx="5" fill="#8e3a2d"/>');
    parts.push('<g class="smoke" fill="#fff" opacity=".7"><circle cx="472" cy="50" r="10"/><circle cx="482" cy="30" r="13"/><circle cx="470" cy="8" r="9"/></g>');
    // roof
    parts.push('<polygon points="20,306 320,36 620,306" fill="url(#roofG)"/><polygon points="320,52 120,232 160,232 320,90" fill="#fff" opacity=".10"/>');
    parts.push('<g stroke="#b9473a" stroke-width="3" opacity=".6"><line x1="98" y1="236" x2="542" y2="236"/><line x1="176" y1="166" x2="464" y2="166"/><line x1="254" y1="96" x2="386" y2="96"/></g>');
    parts.push('<polyline points="14,312 320,30 626,312" fill="none" stroke="#8e3226" stroke-width="12" stroke-linejoin="round" stroke-linecap="round"/>');
    // attic studio
    var studioLit = song && song.flags.studioPlayed;
    parts.push('<polygon points="140,296 246,180 394,180 500,296" fill="' + (ready('studio') ? '#3a2b72' : '#2c2550') + '" stroke="#8e3226" stroke-width="4"/>');
    parts.push('<rect x="176" y="236" width="26" height="54" rx="4" fill="#1f1838"/><circle cx="189" cy="252" r="7" fill="#3d335e"/><circle cx="189" cy="274" r="9" fill="#3d335e"/>');
    parts.push('<rect x="438" y="236" width="26" height="54" rx="4" fill="#1f1838"/><circle cx="451" cy="252" r="7" fill="#3d335e"/><circle cx="451" cy="274" r="9" fill="#3d335e"/>');
    parts.push('<polygon points="222,294 248,258 392,258 418,294" fill="#4b3f86"/>');
    var sliderColors = ['#ff6b6b', '#ffd23f', '#3ddc97', '#4cc9f0', '#b57bff'];
    for (var i = 0; i < 5; i++) {
      parts.push('<rect x="' + (262 + i * 24) + '" y="266" width="6" height="22" rx="2" fill="#2c2550"/>');
      parts.push('<rect class="' + (studioLit ? 'blink' : '') + '" style="animation-delay:' + (i * 0.2) + 's" x="' + (258 + i * 24) + '" y="' + (270 + (i * 7) % 12) + '" width="14" height="6" rx="2" fill="' + (studioLit ? sliderColors[i] : '#6a6290') + '"/>');
    }
    parts.push('<rect x="356" y="224" width="70" height="22" rx="5" fill="' + (studioLit ? '#ff4d6d' : '#5a4a6e') + '"' + (studioLit ? ' class="onair-lit"' : '') + '/>');
    parts.push('<text x="391" y="240" text-anchor="middle" font-size="13" font-weight="800" font-family="system-ui, sans-serif" fill="' + (studioLit ? '#fff' : '#9a8fb0') + '">ON AIR</text>');
    parts.push(C.nested('echo', 214, 214, 44));
    // house body
    parts.push('<rect x="40" y="300" width="560" height="472" rx="10" fill="url(#wallG)" stroke="#8a5a3c" stroke-width="8"/>');
    parts.push('<rect x="40" y="520" width="560" height="22" fill="#c98f5e"/><rect x="40" y="760" width="560" height="14" fill="#8a5a3c"/>');
    parts.push('<rect x="312" y="300" width="16" height="220" fill="#e8c9a3"/><rect x="238" y="542" width="14" height="220" fill="#e8c9a3"/><rect x="388" y="542" width="14" height="220" fill="#e8c9a3"/>');

    // Lyric Workshop (library)
    parts.push('<rect x="58" y="316" width="254" height="200" rx="6" fill="#d9ceff"/>');
    parts.push('<rect x="68" y="372" width="62" height="138" fill="#8a5a3c"/>');
    var bookColors = ['#ff6b6b', '#ffd23f', '#3ddc97', '#4cc9f0', '#b57bff', '#ff9f43'];
    [384, 428, 472].forEach(function (y, row) {
      parts.push('<rect x="68" y="' + (y + 34) + '" width="62" height="5" fill="#6b4329"/>');
      for (var b = 0; b < 5; b++) parts.push('<rect x="' + (72 + b * 11) + '" y="' + (y + 6 + (b % 2) * 4) + '" width="9" height="' + (28 - (b % 2) * 4) + '" rx="1.5" fill="' + bookColors[(b + row) % 6] + '"/>');
    });
    parts.push('<rect x="204" y="482" width="98" height="8" rx="2" fill="#7a4a2a"/><rect x="212" y="490" width="6" height="22" fill="#7a4a2a"/><rect x="288" y="490" width="6" height="22" fill="#7a4a2a"/>');
    parts.push('<rect x="222" y="458" width="62" height="24" rx="5" fill="#4b3f86"/><rect x="232" y="440" width="42" height="20" fill="#fffdf5" stroke="#d9c9a8"/>');
    for (var p = 0; p < Math.min(12, c.lines); p++) {
      var px = 150 + (p % 6) * 26, py = 368 + Math.floor(p / 6) * 32;
      parts.push('<g transform="rotate(' + ((p * 37) % 11 - 5) + ' ' + (px + 10) + ' ' + (py + 10) + ')"><rect x="' + px + '" y="' + py + '" width="20" height="22" fill="#fffdf5" stroke="#d9c9a8"/>' +
        '<line x1="' + (px + 4) + '" y1="' + (py + 8) + '" x2="' + (px + 16) + '" y2="' + (py + 8) + '" stroke="#b7a5e0" stroke-width="1.5"/>' +
        '<line x1="' + (px + 4) + '" y1="' + (py + 13) + '" x2="' + (px + 14) + '" y2="' + (py + 13) + '" stroke="#b7a5e0" stroke-width="1.5"/>' +
        '<circle cx="' + (px + 10) + '" cy="' + (py + 2) + '" r="2.4" fill="' + bookColors[p % 6] + '"/></g>');
    }
    parts.push(C.nested('quill', 136, 448, 64));

    // Melody Maker (music room)
    parts.push('<rect x="328" y="316" width="254" height="200" rx="6" fill="#c6f1e6"/>');
    parts.push('<rect x="432" y="442" width="140" height="66" rx="6" fill="#2b2140"/><rect x="438" y="474" width="128" height="26" fill="#fff"/>');
    for (var k = 0; k < 9; k++) parts.push('<line x1="' + (438 + k * 14.2) + '" y1="474" x2="' + (438 + k * 14.2) + '" y2="500" stroke="#cfc6dd" stroke-width="1.2"/>');
    [0, 1, 3, 4, 5, 7].forEach(function (kk) { parts.push('<rect x="' + (447 + kk * 14.2) + '" y="474" width="8" height="15" fill="#2b2140"/>'); });
    var noteN = Math.min(12, c.notes);
    for (var n = 0; n < noteN; n++) {
      var nx = 350 + (n % 6) * 36, ny = 380 + Math.round(Math.sin(n * 1.3) * 16) + Math.floor(n / 6) * 30;
      parts.push('<g class="float" style="animation-delay:' + (n * 0.3) + 's">' + noteGlyph(nx, ny, M.degreeColor(n), 0.9) + '</g>');
    }
    parts.push(C.nested('pip', 346, 448, 62));

    // Chord Builder (kitchen)
    parts.push('<rect x="58" y="548" width="180" height="206" rx="6" fill="#ffe2a6"/>');
    [594, 636, 678].forEach(function (y) { parts.push('<rect x="64" y="' + y + '" width="168" height="5" fill="#8a5a3c"/>'); });
    for (var j = 0; j < 12; j++) {
      var name = c.chords[j], col = name && M.CHORDS[name] ? M.CHORDS[name].color : 'rgba(255,255,255,.55)';
      var jx = 72 + (j % 4) * 40, jy = 566 + Math.floor(j / 4) * 42;
      parts.push('<rect x="' + jx + '" y="' + (jy - 3) + '" width="28" height="5" rx="2" fill="#8a5a3c"/>');
      parts.push('<rect x="' + (jx + 1) + '" y="' + jy + '" width="26" height="28" rx="7" fill="' + col + '" stroke="#9b8a6e" stroke-width="1.5"/>');
      if (name) parts.push('<text x="' + (jx + 14) + '" y="' + (jy + 18) + '" text-anchor="middle" font-size="10" font-weight="800" font-family="system-ui, sans-serif" fill="#2b2140">' + M.chordDisplay(name) + '</text>');
    }
    parts.push('<rect x="150" y="706" width="80" height="48" rx="4" fill="#6b6b80"/><circle cx="170" cy="718" r="5" fill="#ff7a59"/><circle cx="210" cy="718" r="5" fill="#ff7a59"/>');
    parts.push('<rect x="164" y="690" width="52" height="18" rx="6" fill="#5b5170"/>');
    parts.push(C.nested('bramble', 70, 692, 62));

    // Hall
    parts.push('<rect x="252" y="548" width="136" height="206" rx="6" fill="#ffd9cc"/>');
    parts.push('<rect x="262" y="604" width="116" height="5" fill="#8a5a3c"/>');
    for (var r = 0; r < Math.min(6, songCount || 0); r++) {
      parts.push('<circle cx="' + (274 + r * 18) + '" cy="592" r="9" fill="#2b2140"/><circle cx="' + (274 + r * 18) + '" cy="592" r="3" fill="' + bookColors[r % 6] + '"/>');
    }
    parts.push('<path d="M286 754 V666 Q320 630 354 666 V754Z" fill="#7b5cd6" stroke="#4b3a8c" stroke-width="4"/><circle cx="344" cy="712" r="4.5" fill="#ffd166"/>');
    parts.push('<rect x="280" y="750" width="80" height="6" rx="2" fill="#ff8f6b"/>');

    // Song Structure Room (workshop)
    parts.push('<rect x="402" y="548" width="180" height="206" rx="6" fill="#d3ebbd"/>');
    parts.push('<rect x="482" y="598" width="90" height="62" rx="4" fill="#c9a26b"/>');
    parts.push('<g fill="#5b5170"><rect x="494" y="606" width="6" height="40" rx="2"/><rect x="514" y="610" width="20" height="8" rx="2"/><circle cx="552" cy="620" r="8"/></g>');
    parts.push('<rect x="412" y="716" width="164" height="10" rx="2" fill="#8a5a3c"/><rect x="420" y="726" width="8" height="28" fill="#8a5a3c"/><rect x="560" y="726" width="8" height="28" fill="#8a5a3c"/>');
    var bw = c.blocks.length > 8 ? 160 / c.blocks.length : 20;
    c.blocks.forEach(function (b, bi) {
      var info = M.SECTION_TYPES[b];
      parts.push('<rect x="' + (416 + bi * bw).toFixed(1) + '" y="' + (694 - (b === 'chorus' ? 4 : 0)) + '" width="' + (bw - 2).toFixed(1) + '" height="' + (22 + (b === 'chorus' ? 4 : 0)) + '" rx="3" fill="' + info.color + '" stroke="#2b2140" stroke-width="1.5"/>');
    });
    parts.push(C.nested('timber', 410, 604, 60));

    // Soft floor shading and hanging lamps that switch on when a room is finished.
    ['lyrics', 'melody', 'chords', 'hall', 'structure'].forEach(function (id) {
      var ar = AREAS[id];
      parts.push('<rect x="' + ar.x + '" y="' + (ar.y + ar.h * 0.55) + '" width="' + ar.w + '" height="' + (ar.h * 0.45) + '" rx="6" fill="url(#roomShade)" pointer-events="none"/>');
    });
    var LAMPS = { lyrics: [290, 316], melody: [360, 316], hall: [320, 548] };
    Object.keys(LAMPS).forEach(function (id) {
      var lx = LAMPS[id][0], ly = LAMPS[id][1], on = id === 'hall' ? !!song : ready(id);
      if (on) parts.push('<circle cx="' + lx + '" cy="' + (ly + 34) + '" r="44" fill="url(#lampGlow)" pointer-events="none"/>');
      parts.push('<line x1="' + lx + '" y1="' + ly + '" x2="' + lx + '" y2="' + (ly + 18) + '" stroke="#5b4636" stroke-width="2"/>' +
        '<path d="M' + (lx - 12) + ' ' + (ly + 32) + ' L' + (lx - 6) + ' ' + (ly + 18) + ' L' + (lx + 6) + ' ' + (ly + 18) + ' L' + (lx + 12) + ' ' + (ly + 32) + 'Z" fill="' + (on ? '#ffcf5c' : '#d9c9a8') + '" stroke="#8a5a3c" stroke-width="1.5"/>' +
        (on ? '<ellipse cx="' + lx + '" cy="' + (ly + 33) + '" rx="7" ry="3" fill="#fff8d6"/>' : ''));
    });

    // Dim rooms that are not finished yet; the next room glows.
    if (song) {
      S.ROOM_ORDER.forEach(function (id) {
        var a = AREAS[id];
        if (ready(id)) {
          parts.push('<rect x="' + a.x + '" y="' + a.y + '" width="' + a.w + '" height="' + a.h + '" fill="url(#lamp)" pointer-events="none"/>');
        } else if (id !== 'studio') {
          parts.push('<rect x="' + a.x + '" y="' + a.y + '" width="' + a.w + '" height="' + a.h + '" rx="6" fill="#1d1630" opacity=".16" pointer-events="none"/>');
        }
      });
    }

    // Garden: path, flowers for stamps, Maple, Free Write sign
    parts.push('<polygon points="296,774 344,774 392,880 248,880" fill="#ecd7ac"/><rect x="284" y="770" width="72" height="10" rx="4" fill="#c9b08a"/>');
    [[78, 772, 26], [112, 778, 20], [562, 772, 26], [528, 778, 20]].forEach(function (bsh) {
      parts.push('<ellipse cx="' + bsh[0] + '" cy="' + bsh[1] + '" rx="' + bsh[2] + '" ry="' + (bsh[2] * 0.72) + '" fill="#4fae55"/>' +
        '<ellipse cx="' + (bsh[0] - bsh[2] * 0.3) + '" cy="' + (bsh[1] - bsh[2] * 0.3) + '" rx="' + (bsh[2] * 0.4) + '" ry="' + (bsh[2] * 0.25) + '" fill="#fff" opacity=".18"/>');
    });
    var flowerColors = ['#ff6f9a', '#ffd23f', '#ff7a59', '#b57bff', '#4cc9f0', '#ffffff'];
    // One flower per stamp. The first 24 fill the two beds; any more line up in front, near the path.
    var flowerMax = SWH.Stamps && SWH.Stamps.LIST ? SWH.Stamps.LIST.length : 24;
    for (var f = 0; f < Math.min(flowerMax, stampCount); f++) {
      var left = f % 2 === 0, slot = Math.floor(f / 2);
      var fx = left ? 230 - slot * 18 : 410 + slot * 18;
      var fy = 812 + (slot % 3) * 18;
      if (f >= 24) { var k = f - 24, col = Math.floor(k / 2); left = k % 2 === 0; fx = left ? 221 - col * 18 : 419 + col * 18; fy = 860; }
      parts.push('<g><line x1="' + fx + '" y1="' + fy + '" x2="' + fx + '" y2="' + (fy + 18) + '" stroke="#3f8f3a" stroke-width="3"/>' +
        '<circle cx="' + fx + '" cy="' + fy + '" r="7" fill="' + flowerColors[f % 6] + '"/><circle cx="' + fx + '" cy="' + fy + '" r="2.6" fill="#ffd166"/></g>');
    }
    parts.push(C.nested('maple', 150, 772, 72));
    if (profile && profile.tutorialDone) {
      parts.push('<g class="freewrite-sign"><rect x="486" y="800" width="8" height="60" fill="#8a5a3c"/><rect x="440" y="780" width="104" height="34" rx="6" fill="#ffcf5c" stroke="#8a5a3c" stroke-width="3"/>' +
        '<text x="492" y="803" text-anchor="middle" font-size="15" font-weight="800" font-family="system-ui, sans-serif" fill="#2b2140">FREE WRITE</text></g>');
    }
    parts.push('</svg>');
    return parts.join('');
  }

  function pct(v, total) { return (v / total * 100).toFixed(3) + '%'; }

  /* Decorative props shown inside each room's scene, reflecting the song. */
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  /* Small objects in each room's scene that reflect the song. They are
     buttons: tapping one plays or shows the part of the song it stands for. */
  function roomProps(roomId, song) {
    var c = count(song), out = '';
    var btn = function (cls, attrs, label, inner, style) {
      return '<button type="button" class="prop ' + cls + '"' + attrs + ' aria-label="' + esc(label) + '"' + (style ? ' style="' + style + '"' : '') + '>' + (inner || '') + '</button>';
    };
    if (roomId === 'lyrics') {
      var n = 0;
      ['verse1', 'chorus', 'verse2', 'verse3', 'bridge'].forEach(function (k) {
        song.lyrics[k].forEach(function (l, i) {
          if (!l.trim() || n >= 12) return;
          out += btn('prop-paper', ' data-prop="line" data-key="' + k + '" data-i="' + i + '"', 'Pinned lyric: ' + l + '. Tap to hear its rhythm', '', '--r:' + ((n * 37) % 11 - 5) + 'deg');
          n++;
        });
      });
    } else if (roomId === 'melody') {
      var notes = [];
      ['verse', 'chorus', 'bridge'].forEach(function (k) { song.melody[k].forEach(function (b) { b.forEach(function (nt) { notes.push(nt); }); }); });
      notes.slice(0, 16).forEach(function (nt, i) {
        out += btn('prop-note', ' data-prop="note" data-p="' + nt.p + '"', 'Play the note ' + M.degreeName(nt.p), '', '--pc:' + M.degreeColor(nt.p) + ';--d:' + (i * 0.25) + 's');
      });
    } else if (roomId === 'chords') {
      c.chords.forEach(function (ch) {
        out += ch ? btn('prop-jar', ' data-prop="chord" data-chord="' + ch + '"', 'Play the ' + M.chordLabel(ch) + ' chord', M.chordDisplay(ch), '--cc:' + M.CHORDS[ch].color) :
          '<span class="prop prop-jar" style="--cc:rgba(255,255,255,.35)" aria-hidden="true"></span>';
      });
    } else if (roomId === 'structure') {
      c.blocks.forEach(function (b, i) {
        out += btn('prop-block', ' data-prop="block" data-idx="' + i + '"', 'Hear the way into ' + M.SECTION_TYPES[b].label + ' (section ' + (i + 1) + ')', '', '--bc:' + M.SECTION_TYPES[b].color);
      });
    } else if (roomId === 'studio') {
      out += btn('prop-onair' + (song.flags.studioPlayed ? ' lit' : ''), ' data-prop="onair"', 'On air sign: hear one bar of each section', 'ON AIR');
    }
    return out;
  }

  function shelfStatus(app) { return app.lib.count() + (app.lib.count() === 1 ? ' song' : ' songs'); }

  function render(container, app) {
    var h = SWH.UI.h, UI = SWH.UI;
    var song = app.song, profile = app.profile;
    var view = h('section', { class: 'house-view', 'aria-labelledby': 'house-title' });
    var wrap = h('div', { class: 'house-wrap' });
    wrap.innerHTML = houseSVG(song, profile, app.lib.count());
    var nextId = app.nextRoom();
    Object.keys(AREAS).forEach(function (id) {
      var a = AREAS[id];
      var info = id === 'hall' ? { name: 'Song Shelf', place: "Maple's Hall" } : app.roomInfo(id);
      var unlocked = id === 'hall' || S.roomUnlocked(song, id);
      var done = id !== 'hall' && S.roomReady(song, id);
      var status = id === 'hall' ? shelfStatus(app) : done ? 'Done' : !unlocked ? 'Later' : id === nextId ? 'Next' : 'Open';
      var btn = h('button', {
        type: 'button', class: 'room-door room-door--' + id + (id === nextId ? ' is-next' : '') + (done ? ' is-done' : '') + (!unlocked ? ' is-locked' : ''),
        style: { left: pct(a.x, VB_W), top: pct(a.y, VB_H), width: pct(a.w, VB_W), height: pct(a.h, VB_H) },
        'aria-label': info.name + ': ' + status + (unlocked ? '' : ', opens after the earlier rooms'),
        'data-room': id,
        onclick: function () {
          if (id === 'hall') { app.go('shelf'); return; }
          if (!unlocked) { app.lockedMessage(id); return; }
          app.go('room/' + id);
        }
      }, h('span', { class: 'door-plaque' }, h('span', { class: 'door-name' }, info.name), h('span', { class: 'door-status door-status--' + status.toLowerCase().replace(/\s.*/, '') }, status)));
      wrap.appendChild(btn);
    });

    var side = h('div', { class: 'house-side' });
    var g = UI.guide('maple', { tips: app.mapleTips() });
    g.say(app.mapleMessage());
    app.currentGuide = g;
    side.appendChild(g.el);

    var progressList = h('ol', { class: 'progress-list' });
    app.ROOMS.forEach(function (r) {
      var done = S.roomReady(song, r.id), unlocked = S.roomUnlocked(song, r.id);
      progressList.appendChild(h('li', { class: done ? 'done' : unlocked ? 'open' : 'locked' },
        h('span', { class: 'pl-mark', 'aria-hidden': 'true' }, done ? '✓' : unlocked ? '•' : '…'),
        h('span', { class: 'pl-name' }, r.name, h('small', null, r.place)),
        unlocked ? h('button', { type: 'button', class: 'btn btn-small', onclick: function () { app.go('room/' + r.id); }, 'aria-label': 'Go to the ' + r.name }, done ? 'Revisit' : 'Go') :
          h('span', { class: 'pl-later' }, 'Later')));
    });

    var stampTotal = SWH.Stamps.LIST.length, stampHave = Object.keys(profile.stamps).length;
    side.appendChild(h('div', { class: 'panel song-card' },
      h('p', { class: 'eyebrow' }, song.mode === 'free' ? 'Free Write' : 'Guided tour'),
      h('h2', { id: 'house-title', class: 'song-card-title', tabindex: '-1' }, song.title),
      h('button', { type: 'button', class: 'link-btn', onclick: function () { app.renameSong(); } }, 'Rename song'),
      h('p', { class: 'song-card-progress' }, S.progress(song) + ' of 5 rooms complete'),
      progressList));
    side.appendChild(h('div', { class: 'panel stamp-card' },
      h('div', { class: 'stamp-card-row' },
        h('div', null, h('h2', { class: 'panel-title' }, 'Stamp book'), h('p', { class: 'muted' }, stampHave + ' of ' + stampTotal + ' creative challenges. Each one plants a flower in the garden.')),
        h('button', { type: 'button', class: 'btn', onclick: function () { app.showStampBook(); } }, 'Open'))));
    if (app.songIsBlank(song)) {
      side.appendChild(h('div', { class: 'panel quick-card' },
        h('div', { class: 'stamp-card-row' },
          h('div', null, h('h2', { class: 'panel-title' }, 'In a hurry?'), h('p', { class: 'muted' }, 'Make a quick song in about five minutes: six small choices with the guides. You can change every part later.')),
          h('button', { type: 'button', class: 'btn btn-primary', 'data-test': 'quick-open', onclick: function () { app.showQuickStart(); } }, 'Quick song'))));
    }
    if (profile.tutorialDone) {
      var advHave = SWH.Adventures.explored(song).length;
      side.appendChild(h('div', { class: 'panel adventure-card' },
        h('div', { class: 'stamp-card-row' },
          h('div', null, h('h2', { class: 'panel-title' }, 'Adventure Board'), h('p', { class: 'muted' }, advHave + ' of ' + SWH.Adventures.LIST.length + ' small creative dares explored in this song.')),
          h('button', { type: 'button', class: 'btn', 'data-test': 'adventures-open', onclick: function () { app.showAdventures(); } }, 'Open'))));
    }
    side.appendChild(h('div', { class: 'panel spark-panel' },
      h('div', { class: 'stamp-card-row' },
        h('div', null, h('h2', { class: 'panel-title' }, 'Song Spark'), h('p', { class: 'muted' }, 'Stuck for an idea? Spin for a topic, key, tempo, beat and a small challenge.')),
        h('button', { type: 'button', class: 'btn', 'data-test': 'spark-open', onclick: function () { app.showSpark(); } }, 'Spin'))));
    side.appendChild(h('div', { class: 'house-actions' },
      h('button', { type: 'button', class: 'btn', onclick: function () { app.go('shelf'); }, 'data-test': 'open-shelf' }, 'Song Shelf'),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { app.promptNewSong(); }, 'data-test': 'new-song' }, 'New song')));

    view.appendChild(h('div', { class: 'house-stage' }, wrap));
    view.appendChild(side);
    container.appendChild(view);
  }

  SWH.House = { svg: houseSVG, render: render, shelfStatus: shelfStatus, roomProps: roomProps, AREAS: AREAS };
})();
