// Writes the file list and cache versions into public/sw.js.
//
//   node tools/build-sw.mjs          update public/sw.js
//   node tools/build-sw.mjs --check  exit 1 if public/sw.js is out of date
//
// Run it after adding, removing or changing anything in public/. The versions
// are hashes of the files, so a changed file gets a new cache and every phone
// picks it up; unchanged audio is not downloaded again.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const SW = join(PUBLIC, 'sw.js');
const MEDIA = /\.(mp3|png)$/;
const SKIP = new Set(['sw.js']);

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]);
}

function hash(paths) {
  const h = createHash('sha256');
  for (const p of paths) {
    let data = readFileSync(join(PUBLIC, p));
    // text files: ignore line endings, so Windows and Linux checkouts agree
    if (!MEDIA.test(p)) data = data.toString('utf8').replace(/\r\n/g, '\n');
    h.update(p).update('\0').update(data).update('\0');
  }
  return h.digest('hex').slice(0, 12);
}

export function generated() {
  const files = walk(PUBLIC).map((f) => relative(PUBLIC, f).split(sep).join('/'))
    .filter((p) => !SKIP.has(p) && !p.startsWith('record/')).sort(); // record/: tester page, not the app
  const media = files.filter((p) => MEDIA.test(p));
  // App icons are small and needed to open the app offline: keep them in the shell.
  const shell = files.filter((p) => !MEDIA.test(p) || p.startsWith('icons/'));
  const mediaOnly = media.filter((p) => !p.startsWith('icons/'));
  return [
    '// BEGIN GENERATED',
    `const SHELL_VERSION = '${hash(shell)}';`,
    `const MEDIA_VERSION = '${hash(mediaOnly)}';`,
    `const SHELL = ${JSON.stringify(shell, null, 2)};`,
    `const MEDIA = ${JSON.stringify(mediaOnly, null, 2)};`,
    '// END GENERATED',
  ].join('\n');
}

export function render(source) {
  // keep the file's own line endings (Windows checkouts use CRLF)
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  return source.replace(/\/\/ BEGIN GENERATED[\s\S]*?\/\/ END GENERATED/, () => generated().replace(/\n/g, eol));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const source = readFileSync(SW, 'utf8');
  const next = render(source);
  if (process.argv.includes('--check')) {
    if (next !== source) {
      console.error('public/sw.js is out of date. Run: node tools/build-sw.mjs');
      process.exit(1);
    }
  } else if (next !== source) {
    writeFileSync(SW, next);
    console.log('public/sw.js updated');
  } else {
    console.log('public/sw.js already up to date');
  }
}
