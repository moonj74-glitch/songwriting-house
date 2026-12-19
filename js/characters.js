/* Songwriting House — original guide characters, drawn as inline SVG. */
(function () {
  'use strict';
  var SWH = window.SWH = window.SWH || {};

  var eyes = function (lx, rx, y, r) {
    return '<g class="eyes">' + '<circle cx="' + lx + '" cy="' + y + '" r="' + r + '" fill="#2b1d16"/><circle cx="' + rx + '" cy="' + y + '" r="' + r + '" fill="#2b1d16"/>' +
      '<circle cx="' + (lx + r * 0.35) + '" cy="' + (y - r * 0.35) + '" r="' + (r * 0.33) + '" fill="#fff"/><circle cx="' + (rx + r * 0.35) + '" cy="' + (y - r * 0.35) + '" r="' + (r * 0.33) + '" fill="#fff"/>' + '</g>';
  };
  /* A soft highlight so the round heads read as lit from the upper left. */
  var sheen = function (cx, cy, rx, ry) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="#fff" opacity=".24" transform="rotate(-18 ' + cx + ' ' + cy + ')"/>';
  };

  var CHARACTERS = {
    maple: {
      name: 'Maple', species: 'fox', role: 'Host of Songwriting House', color: '#f08a3c',
      svg: '<polygon points="16,12 40,36 12,46" fill="#e2702e"/><polygon points="84,12 60,36 88,46" fill="#e2702e"/>' +
        '<polygon points="20,20 34,35 18,41" fill="#5a2f1c"/><polygon points="80,20 66,35 82,41" fill="#5a2f1c"/>' +
        '<path d="M12 44 Q50 18 88 44 Q86 72 50 90 Q14 72 12 44Z" fill="#f28c3f"/>' + sheen(34, 36, 13, 6) +
        '<path d="M24 60 Q50 50 76 60 Q68 82 50 90 Q32 82 24 60Z" fill="#fff3e3"/>' + eyes(35, 65, 50, 5.5) +
        '<ellipse cx="50" cy="67" rx="5.5" ry="4" fill="#2b1d16"/>' +
        '<path d="M43 75 Q50 81 57 75" stroke="#2b1d16" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
        '<circle cx="25" cy="60" r="4.5" fill="#ff9e8a" opacity=".55"/><circle cx="75" cy="60" r="4.5" fill="#ff9e8a" opacity=".55"/>' +
        '<path d="M28 86 Q50 98 72 86 L74 95 Q50 106 26 95Z" fill="#2bb3a3"/>'
    },
    quill: {
      name: 'Quill', species: 'owl', role: 'Lyric Workshop', color: '#8a67c4',
      svg: '<path d="M22 28 L28 6 L42 24Z" fill="#6d4c9f"/><path d="M78 28 L72 6 L58 24Z" fill="#6d4c9f"/>' +
        '<ellipse cx="50" cy="57" rx="37" ry="40" fill="#8a67c4"/>' + sheen(30, 30, 12, 7) + '<ellipse cx="50" cy="72" rx="22" ry="21" fill="#e2d6f7"/>' +
        '<path d="M40 68 q5 4 10 0 q5 4 10 0 M40 78 q5 4 10 0 q5 4 10 0" stroke="#b39ddb" stroke-width="2" fill="none"/>' +
        '<g class="eyes"><circle cx="35" cy="43" r="13" fill="#fff"/><circle cx="65" cy="43" r="13" fill="#fff"/>' +
        '<circle cx="36" cy="44" r="6" fill="#2b2140"/><circle cx="64" cy="44" r="6" fill="#2b2140"/>' +
        '<circle cx="38" cy="42" r="2" fill="#fff"/><circle cx="66" cy="42" r="2" fill="#fff"/></g>' +
        '<circle cx="35" cy="43" r="14.5" fill="none" stroke="#3a2a55" stroke-width="2.6"/><circle cx="65" cy="43" r="14.5" fill="none" stroke="#3a2a55" stroke-width="2.6"/>' +
        '<path d="M49.5 43 h1" stroke="#3a2a55" stroke-width="2.6"/><path d="M45 55 L55 55 L50 64Z" fill="#ffb347"/>'
    },
    pip: {
      name: 'Pip', species: 'songbird', role: 'Melody Maker', color: '#4cb6f0',
      svg: '<path d="M48 18 Q52 6 60 10" stroke="#2b8fd6" stroke-width="5" fill="none" stroke-linecap="round"/>' +
        '<circle cx="50" cy="56" r="38" fill="#4cb6f0"/>' + sheen(33, 33, 13, 7) + '<ellipse cx="50" cy="72" rx="24" ry="19" fill="#ffe08a"/>' +
        '<path d="M14 58 Q4 72 22 80 Q30 67 22 54Z" fill="#2b8fd6"/><path d="M86 58 Q96 72 78 80 Q70 67 78 54Z" fill="#2b8fd6"/>' +
        '<g class="eyes"><circle cx="38" cy="47" r="6" fill="#1f2a44"/><circle cx="62" cy="47" r="6" fill="#1f2a44"/>' +
        '<circle cx="40" cy="45" r="2" fill="#fff"/><circle cx="64" cy="45" r="2" fill="#fff"/></g>' +
        '<path d="M43 56 L57 56 L50 65Z" fill="#ff8c42"/>' +
        '<circle cx="29" cy="58" r="4" fill="#ff9eb5" opacity=".65"/><circle cx="71" cy="58" r="4" fill="#ff9eb5" opacity=".65"/>' +
        '<g fill="#ff6b6b"><ellipse cx="84" cy="24" rx="5" ry="4"/><rect x="87.5" y="8" width="2.2" height="16"/></g>'
    },
    bramble: {
      name: 'Bramble', species: 'bear', role: 'Chord Builder', color: '#a0694a',
      svg: '<circle cx="22" cy="36" r="11" fill="#8b5a3c"/><circle cx="78" cy="36" r="11" fill="#8b5a3c"/>' +
        '<circle cx="22" cy="36" r="5.5" fill="#d9a77c"/><circle cx="78" cy="36" r="5.5" fill="#d9a77c"/>' +
        '<circle cx="50" cy="60" r="36" fill="#a0694a"/>' + sheen(34, 42, 12, 6) + '<ellipse cx="50" cy="72" rx="17" ry="13" fill="#e8c39e"/>' +
        '<ellipse cx="50" cy="66" rx="6" ry="4.5" fill="#2b1d16"/>' +
        '<path d="M44 75 Q50 80 56 75" stroke="#2b1d16" stroke-width="2.4" fill="none" stroke-linecap="round"/>' + eyes(37, 63, 54, 4.5) +
        '<rect x="30" y="22" width="40" height="12" rx="3" fill="#fff" stroke="#e5ddd3" stroke-width="1.5"/>' +
        '<circle cx="36" cy="16" r="9" fill="#fff"/><circle cx="50" cy="11" r="10" fill="#fff"/><circle cx="64" cy="16" r="9" fill="#fff"/>'
    },
    timber: {
      name: 'Timber', species: 'beaver', role: 'Song Structure Room', color: '#9a6235',
      svg: '<circle cx="24" cy="40" r="8" fill="#7a4a2a"/><circle cx="76" cy="40" r="8" fill="#7a4a2a"/>' +
        '<ellipse cx="50" cy="62" rx="36" ry="34" fill="#9a6235"/>' + sheen(32, 48, 11, 6) + '<ellipse cx="50" cy="72" rx="20" ry="15" fill="#d8aa7a"/>' +
        '<ellipse cx="50" cy="64" rx="7" ry="5" fill="#3b2416"/>' +
        '<rect x="44" y="72" width="5.5" height="9" rx="1.5" fill="#fff" stroke="#e6ddd0"/><rect x="50.5" y="72" width="5.5" height="9" rx="1.5" fill="#fff" stroke="#e6ddd0"/>' +
        eyes(37, 63, 52, 4.5) +
        '<path d="M30 68 h-12 M30 72 h-11 M70 68 h12 M70 72 h11" stroke="#5a3a22" stroke-width="1.6" stroke-linecap="round"/>' +
        '<path d="M20 38 Q22 14 50 14 Q78 14 80 38Z" fill="#ffc83d"/><rect x="14" y="35" width="72" height="6" rx="3" fill="#f0a91f"/><rect x="47" y="14" width="6" height="22" fill="#f0a91f"/>'
    },
    echo: {
      name: 'Echo', species: 'bat', role: 'Song Studio', color: '#7652c0',
      svg: '<path d="M18 48 L10 6 L40 34Z" fill="#5b3f99"/><path d="M82 48 L90 6 L60 34Z" fill="#5b3f99"/>' +
        '<path d="M19 40 L15 17 L33 35Z" fill="#c9a8ff"/><path d="M81 40 L85 17 L67 35Z" fill="#c9a8ff"/>' +
        '<circle cx="50" cy="60" r="34" fill="#7652c0"/>' + sheen(36, 40, 11, 6) + '<ellipse cx="50" cy="68" rx="20" ry="16" fill="#a98be6"/>' +
        '<g class="eyes"><circle cx="38" cy="54" r="7" fill="#fff"/><circle cx="62" cy="54" r="7" fill="#fff"/>' +
        '<circle cx="39" cy="55" r="3.6" fill="#1f1636"/><circle cx="63" cy="55" r="3.6" fill="#1f1636"/></g>' +
        '<path d="M42 72 Q50 78 58 72" stroke="#1f1636" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
        '<path d="M45 73 l2 4 l2 -3.5Z M51 73.5 l2 3.5 l2 -4Z" fill="#fff"/>' +
        '<path d="M15 60 Q15 20 50 20 Q85 20 85 60" stroke="#2b2140" stroke-width="5" fill="none"/>' +
        '<rect x="8" y="52" width="14" height="22" rx="6" fill="#ff5d8f"/><rect x="78" y="52" width="14" height="22" rx="6" fill="#ff5d8f"/>'
    }
  };

  function svg(id, cls) {
    var c = CHARACTERS[id];
    if (!c) return '';
    return '<svg class="char-svg ' + (cls || '') + '" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' + c.svg + '</svg>';
  }
  function nested(id, x, y, size) {
    var c = CHARACTERS[id];
    if (!c) return '';
    return '<g class="house-bob house-bob--' + id + '"><ellipse cx="' + (x + size / 2) + '" cy="' + (y + size * 0.97) + '" rx="' + (size * 0.34) + '" ry="' + (size * 0.07) + '" fill="#2b2140" opacity=".16"/>' +
      '<svg x="' + x + '" y="' + y + '" width="' + size + '" height="' + size + '" viewBox="0 0 100 100" class="house-char house-char--' + id + '">' + c.svg + '</svg></g>';
  }

  SWH.Characters = { list: CHARACTERS, svg: svg, nested: nested };
})();
