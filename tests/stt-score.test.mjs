// The speech accuracy test's scoring (tools/stt-test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { cer, grade, readLines } from '../tools/stt-test/score.mjs';

test('test lines all parse, and spoken numbers give the expected value', () => {
  const lines = readLines(fileURLToPath(new URL('../tools/stt-test/lines.txt', import.meta.url)));
  assert.ok(lines.length >= 30);
  // If a perfect recogniser returned exactly the words, every line must score right.
  for (const l of lines) assert.equal(grade(l, l.say).result, 'right', l.id);
});

test('grading', () => {
  const name = { type: 'name', expect: 'Priya Venkatesh Rao' };
  assert.equal(grade(name, 'priya venkatesh rao.').result, 'right');
  assert.equal(grade(name, 'Priya Venkatesh Raw').result, 'close');
  assert.equal(grade(name, 'Maria').result, 'wrong');
  assert.equal(grade(name, '').result, 'wrong');
  const mobile = { type: 'digits', expect: '9876543210' };
  assert.equal(grade(mobile, '98765 43210').result, 'right');
  assert.equal(grade(mobile, '98765 4321').result, 'wrong');
  assert.equal(grade({ type: 'year', expect: '2005' }, 'ಎರಡು ಸಾವಿರದ ಐದು').result, 'right');
  assert.equal(cer('abcd', 'abed'), 0.25);
});
