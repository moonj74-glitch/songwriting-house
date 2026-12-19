/*
 * Builds dist/songwriting-house-artifact.html for publishing as a claude.ai page.
 * Same game as dist/songwriting-house.html, minus the document skeleton (the host
 * adds it), with downloads swapped for a copyable text box (the host blocks them).
 * Run: node tools/build-artifact.js   (after node tools/build-single.js)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const single = fs.readFileSync(path.join(ROOT, 'dist', 'songwriting-house.html'), 'utf8');
const style = single.match(/<style>[\s\S]*?<\/style>/)[0];
const body = single.match(/<body[^>]*>([\s\S]*)<\/body>/)[1];
const out = '<title>Songwriting House</title>\n' +
  '<meta name="claude:viewport-fit-sides" content="cover">\n' +
  '<meta name="description" content="An interactive songwriting adventure.">\n' +
  style + '\n<script>window.SWH = { NO_DOWNLOADS: true };</script>\n' + body;
if (/<!doctype|<html[\s>]|<head[\s>]|<body[\s>]/i.test(out)) throw new Error('Skeleton tags left in artifact build.');
fs.writeFileSync(path.join(ROOT, 'dist', 'songwriting-house-artifact.html'), out);
console.log('Wrote dist/songwriting-house-artifact.html (' + Math.round(out.length / 1024) + ' KB)');
