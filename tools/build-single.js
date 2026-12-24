/*
 * Builds dist/songwriting-house.html: the whole game in one self-contained file
 * (CSS and scripts inlined) so it can be opened, shared or hosted as a single page.
 * Run: node tools/build-single.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => {
  const css = fs.readFileSync(path.join(ROOT, href.split('?')[0]), 'utf8'); // without the ?v= stamp
  return '<style>\n' + css + '\n</style>';
});
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  const js = fs.readFileSync(path.join(ROOT, src.split('?')[0]), 'utf8').replace(/<\/script/gi, '<\\/script');
  return '<script>\n/* ' + src.split('?')[0] + ' */\n' + js + '\n</script>';
});

if (/<script src=|<link rel="stylesheet"/.test(html)) throw new Error('Some assets were not inlined.');
fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
const out = path.join(ROOT, 'dist', 'songwriting-house.html');
fs.writeFileSync(out, html);
console.log('Wrote ' + path.relative(ROOT, out) + ' (' + Math.round(html.length / 1024) + ' KB)');
