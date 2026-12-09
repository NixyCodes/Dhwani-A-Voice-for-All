// The service worker's file list must match public/, or installed phones
// would keep stale files or miss new ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from '../tools/build-sw.mjs';

test('public/sw.js file list is up to date (run: node tools/build-sw.mjs)', () => {
  const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.equal(render(source), source);
});
