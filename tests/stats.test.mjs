import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { formCounts, localTotals, answerKind } from '../public/js/stats.js';

const require = createRequire(import.meta.url);
const { toCommands, unpack } = require('../api/stats.js');

const fields = [
  { id: 'consent', type: 'yesno', consent: true },
  { id: 'name', type: 'text' },
  { id: 'pin', type: 'digits' },
  { id: 'town_village', type: 'text' },
];

test('a finished form is counted per question, without its answers', () => {
  const app = {
    formId: 'form6', lang: 'kn', status: 'done',
    answers: { consent: 'yes', name: 'Ramesh', pin: '573211' },
    meta: {
      consent: { source: 'voice', flags: [], tries: 1 },
      name: { source: 'voice', flags: ['low_confidence'], tries: 1 },
      pin: { source: 'voice', flags: [], tries: 2 },
      town_village: { source: 'typed', flags: [], tries: 0 },
    },
  };
  const c = formCounts(app, fields);
  assert.deepEqual(c, {
    name: { n: 1, t: 1, x: 1, h: 1 },
    pin: { n: 1, t: 2, x: 0, h: 1 },
    town_village: { n: 1, t: 0, x: 0, h: 0 },
  });
  assert.ok(!JSON.stringify(c).includes('Ramesh'));
  const tot = localTotals([app, { ...app, sample: true }], { form6: { fields } });
  assert.equal(tot.forms.form6.forms, 1);
});

test('the server accepts only form ids, question ids and small numbers', () => {
  const ok = toCommands({ form: 'form6', lang: 'kn', fields: { name: { n: 1, t: 99, x: 1, h: 1 } } });
  assert.deepEqual(ok, [
    ['HINCRBY', 'st:form6', '_forms', 1], ['HINCRBY', 'st:form6', '_lang:kn', 1],
    ['HINCRBY', 'st:form6', 'name:n', 1], ['HINCRBY', 'st:form6', 'name:t', 10],
    ['HINCRBY', 'st:form6', 'name:x', 1], ['HINCRBY', 'st:form6', 'name:h', 1],
  ]);
  assert.deepEqual(toCommands({ form: 'form8', corrected: 'correct_name' }), [['HINCRBY', 'st:form8', 'correct_name:c', 1]]);
  assert.equal(toCommands({ form: 'other', lang: 'kn', fields: { name: {} } }), null);
  assert.equal(toCommands({ form: 'form6', lang: 'xx', fields: { name: {} } }), null);
  assert.equal(toCommands({ form: 'form6', lang: 'kn', fields: { 'Ramesh Kumar': { n: 1 } } }), null);
  assert.equal(toCommands({ form: 'form6', corrected: 'a b' }), null);
});

test('stored counts are read back per question', () => {
  const out = unpack(['_forms', '3', '_lang:kn', '2', 'name:n', '3', 'name:h', '2', 'name:c', '1', 'junk', '9']);
  assert.deepEqual(out, { forms: 3, langs: { kn: 2 }, fields: { name: { n: 3, t: 0, x: 0, h: 2, c: 1 } } });
});

test('questions are grouped by kind of answer', () => {
  assert.equal(answerKind({ id: 'relative_name', type: 'text' }), 'name');
  assert.equal(answerKind({ id: 'bank_name', type: 'text' }), 'other');
  assert.equal(answerKind({ id: 'taluk', type: 'text' }), 'place');
  assert.equal(answerKind({ id: 'pin', type: 'digits' }), 'number');
  assert.equal(answerKind({ id: 'has_aadhaar', type: 'yesno' }), 'yesno');
});
