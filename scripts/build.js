#!/usr/bin/env node
/* ──────────────────────────────────────────────────────────
   build.js — copies the public site into dist/

   Cloudflare Pages publishes dist/ only, so package.json, node_modules,
   the functions source and the config files never end up as public
   files. Set the build command to `node scripts/build.js` and the output
   folder to `dist`. Locally: npm run build
   ────────────────────────────────────────────────────────── */

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist');

const files = ['index.html', 'showcase.html', '_redirects', '_routes.json'];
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

/* The prompt exists twice on purpose: Cloudflare Functions are ESM
   (functions/_lib/prompt.js) and Netlify Functions are CommonJS
   (netlify/functions/_lib/prompt.js). Warn if the facts drifted apart. */
function promptText(file) {
  if (!fs.existsSync(file)) return null;
  const src = fs.readFileSync(file, 'utf8');
  const start = src.indexOf('`');
  const end = src.lastIndexOf('`');
  return start === -1 || end <= start ? null : src.slice(start + 1, end);
}

const esm = promptText(path.join(root, 'functions/_lib/prompt.js'));
const cjs = promptText(path.join(root, 'netlify/functions/_lib/prompt.js'));

if (esm && cjs && esm !== cjs) {
  console.warn('WARNING: the two prompt copies differ. Fix both, or the sites quote different prices.');
}

console.log('Built dist/ — ' + count + ' files.');
