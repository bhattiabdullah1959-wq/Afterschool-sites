#!/usr/bin/env node
/* ──────────────────────────────────────────────────────────
   build.js — copies the public site into dist/

   Netlify publishes dist/ only, so package.json, node_modules,
   netlify.toml and the function source never end up as public
   files. Run by Netlify on every deploy; locally: npm run build
   ────────────────────────────────────────────────────────── */

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist');

const files = ['index.html', 'showcase.html', '_redirects'];
const dirs = ['assets', 'demos'];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

let count = 0;

for (const file of files) {
  const from = path.join(root, file);
  if (!fs.existsSync(from)) throw new Error('Missing required file: ' + file);
  fs.copyFileSync(from, path.join(out, file));
  count += 1;
}

for (const dir of dirs) {
  const from = path.join(root, dir);
  if (!fs.existsSync(from)) throw new Error('Missing required folder: ' + dir);
  fs.cpSync(from, path.join(out, dir), { recursive: true });
  count += fs.readdirSync(from).length;
}

console.log('Built dist/ — ' + count + ' files.');
