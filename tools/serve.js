#!/usr/bin/env node
/*
 * Serve the one-file game for play on this computer or a phone on the same Wi-Fi.
 *   node tools/serve.js          -> http://localhost:8080 (this computer only)
 *   node tools/serve.js --lan    -> also reachable from devices on the same network (prints the addresses)
 * Serves only the dist/ folder, read-only. Stop it with Ctrl+C.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.join(__dirname, '..', 'dist');
const lan = process.argv.includes('--lan');
const port = Number((process.argv.find((a) => /^--port=\d+$/.test(a)) || '--port=8080').split('=')[1]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

/* The file a request may read, or null when it would leave dist/. */
function resolve(url) {
  let u;
  try { u = decodeURIComponent(String(url).split('?')[0]); } catch (e) { return null; }
  if (/[\\\0]/.test(u)) return null; // a backslash is a folder step on Windows and a letter elsewhere: refused everywhere
  const file = path.join(ROOT, u === '/' ? 'songwriting-house.html' : u);
  return file.startsWith(ROOT + path.sep) ? file : null;
}

if (require.main === module) {
  http.createServer((req, res) => {
    const file = resolve(req.url);
    if (!file) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  }).listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
    console.log('Songwriting House: http://localhost:' + port + '/');
    if (lan) {
      Object.values(os.networkInterfaces()).flat()
        .filter((i) => i && i.family === 'IPv4' && !i.internal)
        .forEach((i) => console.log('On the same Wi-Fi:  http://' + i.address + ':' + port + '/'));
    }
  });
}

module.exports = { resolve };
