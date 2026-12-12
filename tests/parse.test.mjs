// Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseChoice, parseCommand, parseDigits, parseMonth, parseNumber, parseYesNo, saysNone, saysUnknown, verhoeffValid,
} from '../public/js/parse.js';
import { devanagariToKannada, kannadaToDevanagari, splitAksharas, toLatinBlock } from '../public/js/script.js';

test('digits in any script and as words', () => {
  assert.equal(parseDigits('98450 12345'), '9845012345');
  assert.equal(parseDigits('೯೮೪೫೦ ೧೨೩೪೫'), '9845012345');
  assert.equal(parseDigits('९८४५० १२३४५'), '9845012345');
  assert.equal(parseDigits('ಒಂಬತ್ತು ಎಂಟು ನಾಲ್ಕು ಐದು ಸೊನ್ನೆ'), '98450');
  assert.equal(parseDigits('nine eight double four five'), '98445');
  assert.equal(parseDigits('ಡಬಲ್ ಎಂಟು ಮೂರು'), '883');
  assert.equal(parseDigits('नौ आठ चार पांच शून्य'), '98450');
  assert.equal(parseDigits('ninety eight forty five'), '9845');
});

test('numbers and years', () => {
  assert.equal(parseNumber('15'), 15);
  assert.equal(parseNumber('ಹದಿನೈದು'), 15);
  assert.equal(parseNumber('ಇಪ್ಪತ್ತೈದು'), 25);
  assert.equal(parseNumber('ತೊಂಬತ್ತೊಂಬತ್ತು'), 99);
  assert.equal(parseNumber('ಸಾವಿರದ ಒಂಬೈನೂರ ಎಪ್ಪತ್ತೈದು', { year: true }), 1975);
  assert.equal(parseNumber('ಎರಡು ಸಾವಿರದ ಐದು', { year: true }), 2005);
  assert.equal(parseNumber('ಹತ್ತೊಂಬತ್ತು ಎಪ್ಪತ್ತೈದು', { year: true }), 1975);
  assert.equal(parseNumber('उन्नीस सौ पचहत्तर', { year: true }), 1975);
  assert.equal(parseNumber('दो हज़ार पांच', { year: true }), 2005);
  assert.equal(parseNumber('nineteen seventy five', { year: true }), 1975);
  assert.equal(parseNumber('19 75', { year: true }), 1975);
  assert.equal(parseNumber('1975'), 1975);
});

test('months', () => {
  assert.equal(parseMonth('ಆಗಸ್ಟ್'), 8);
  assert.equal(parseMonth('ಮೇ'), 5);
  assert.equal(parseMonth('सितम्बर'), 9);
  assert.equal(parseMonth('march'), 3);
  assert.equal(parseMonth('ಹನ್ನೆರಡು'), 12);
  assert.equal(parseMonth('7'), 7);
});

test('yes / no / none / unknown', () => {
  assert.equal(parseYesNo('ಹೌದು'), 'yes');
  assert.equal(parseYesNo('ಸರಿಯಾಗಿದೆ'), 'yes');
  assert.equal(parseYesNo('ಸರಿ ಇಲ್ಲ'), 'no');
  assert.equal(parseYesNo('हाँ जी'), 'yes');
  assert.equal(parseYesNo('नहीं है'), 'no');
  assert.equal(parseYesNo('yes correct'), 'yes');
  assert.equal(parseYesNo('ರಾಮಪ್ಪ'), null);
  assert.ok(saysNone('ಇಲ್ಲ'));
  assert.ok(!saysNone('ಇಲ್ಲ ರಾಮಪ್ಪ'));
  assert.ok(saysUnknown('ನನಗೆ ಗೊತ್ತಿಲ್ಲ'));
  assert.ok(saysUnknown("I don't know"));
  assert.ok(saysUnknown('पता नहीं'));
});

test('choices pick the most specific option', () => {
  const gender = [
    { value: 'male', keywords: ['ಪುರುಷ', 'ಗಂಡಸು', 'male', 'man'] },
    { value: 'female', keywords: ['ಮಹಿಳೆ', 'ಹೆಂಗಸು', 'female', 'woman'] },
  ];
  assert.equal(parseChoice('female', gender), 'female');
  assert.equal(parseChoice('I am a woman', gender), 'female');
  assert.equal(parseChoice('ನಾನು ಗಂಡಸು', gender), 'male');
  const disability = [
    { value: 'none', weak: true, keywords: ['नहीं'] },
    { value: 'visual', keywords: ['दिख'] },
  ];
  assert.equal(parseChoice('ठीक से दिखता नहीं', disability), 'visual');
  assert.equal(parseChoice('नहीं', disability), 'none');
});

test('aadhaar checksum', () => {
  assert.ok(verhoeffValid('234123412346'));
  assert.ok(!verhoeffValid('234123412345'));
});

test('akshara split for character boxes', () => {
  assert.deepEqual(splitAksharas('ರಾಮಪ್ಪ'), ['ರಾ', 'ಮ', 'ಪ್ಪ']);
  assert.deepEqual(splitAksharas('ಲಕ್ಷ್ಮಿ'), ['ಲ', 'ಕ್ಷ್ಮಿ']);
  assert.deepEqual(splitAksharas('ಶಂಕರ್'), ['ಶಂ', 'ಕ', 'ರ್']);
});

test('transliteration to English block letters', () => {
  assert.equal(toLatinBlock('ರಾಮಪ್ಪ'), 'RAMAPPA');
  assert.equal(toLatinBlock('ಲಕ್ಷ್ಮಿ'), 'LAKSHMI');
  assert.equal(toLatinBlock('ಶಂಕರ'), 'SHANKARA');
  assert.equal(toLatinBlock('ಗೌರಮ್ಮ'), 'GOWRAMMA');
  assert.equal(toLatinBlock('ಗೌಡ'), 'GOWDA');
  // two-part Kannada vowel signs (ೊ ೋ ೈ ೀ) stay one vowel
  assert.equal(toLatinBlock('ಹೊನ್ನಪ್ಪ'), 'HONNAPPA');
  assert.equal(toLatinBlock('ಸೋಮಶೇಖರ'), 'SOMASHEKHARA');
  assert.equal(toLatinBlock('ಕೈಲಾಸ'), 'KAILASA');
  assert.equal(toLatinBlock('गौरव'), 'GAURAV');
  assert.equal(toLatinBlock('राम कुमार'), 'RAM KUMAR');
  assert.equal(toLatinBlock('संजय'), 'SANJAY');
  assert.equal(toLatinBlock('Ravi Kumar'), 'RAVI KUMAR');
  assert.equal(devanagariToKannada('राम'), 'ರಾಮ');
  assert.equal(kannadaToDevanagari('ಹೊನ್ನಪ್ಪ ಸೋಮಶೇಖರ'), 'होन्नप्प सोमशेखर');
});

test('spoken repeat / type / skip commands', () => {
  for (const t of ['repeat', 'please repeat', 'फिर से बोलो', 'फिर से बोले', 'fir se bole', 'दोबारा बोलिए', 'ಮತ್ತೆ ಹೇಳಿ', 'ಇನ್ನೊಮ್ಮೆ']) {
    assert.equal(parseCommand(t), 'repeat', t);
  }
  for (const t of ['type', 'टाइप करें', 'टाइप करे', 'type kare', 'मैं टाइप करूंगा', 'लिख दो', 'ಟೈಪ್ ಮಾಡಿ']) {
    assert.equal(parseCommand(t), 'type', t);
  }
  for (const t of ['skip', 'next question', 'छोड़ दो', 'छोड़ दे', 'chod de', 'आगे बढ़ो', 'ಬಿಡಿ', 'ಮುಂದಿನ ಪ್ರಶ್ನೆ']) {
    assert.equal(parseCommand(t), 'skip', t);
  }
  // real answers are never taken for commands
  for (const t of ['ರಾಮಪ್ಪ ಗೌಡ', 'दो', 'नहीं', 'ಹೌದು', 'Gandhi Road next to temple', 'ಮುಂದೆ ಇರುವ ಮನೆ ಹತ್ತಿರ', '9845012345', '']) {
    assert.equal(parseCommand(t), null, t);
  }
});
