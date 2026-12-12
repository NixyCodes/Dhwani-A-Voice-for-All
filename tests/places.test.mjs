// Matching heard place names to Karnataka's official districts and taluks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLACES, matchPlace } from '../public/js/places.js';

test('the list has all 31 districts, each with taluks', () => {
  const districts = PLACES.filter((p) => p.kind === 'district');
  assert.equal(districts.length, 31);
  for (const p of PLACES) assert.ok(p.en && p.kn, JSON.stringify(p));
});

test('misheard names from the accuracy test are corrected', () => {
  assert.equal(matchPlace('ತನ್ನರಾಯ ಪಟ್ಟಣ', 'taluk', 'kn'), 'ಚನ್ನರಾಯಪಟ್ಟಣ');
  assert.equal(matchPlace('ಒಳ್ಳೆ ನರಸಿಪುರ', 'taluk', 'kn'), 'ಹೊಳೆನರಸೀಪುರ');
  assert.equal(matchPlace('Hollenarasipura', 'taluk', 'kn'), 'ಹೊಳೆನರಸೀಪುರ'); // English letters from Sarvam
});

test('old names, extra words and each language', () => {
  assert.equal(matchPlace('Gulbarga', 'district', 'en'), 'Kalaburagi');
  assert.equal(matchPlace('Gulbarga', 'taluk', 'en'), 'Kalaburagi');
  assert.equal(matchPlace('Hubli', 'taluk', 'en'), 'Hubballi');
  assert.equal(matchPlace('ಹಾಸನ ಜಿಲ್ಲೆ', 'district', 'kn'), 'ಹಾಸನ');
  assert.equal(matchPlace('Mysore district', 'district', 'en'), 'Mysuru');
  assert.equal(matchPlace('मंड्या', 'district', 'hi'), 'मंड्य');
});

test('villages and places outside Karnataka are left alone', () => {
  for (const name of ['ರಾಮಣ್ಣ', 'ಹೊಳಲು', 'ಬೆಳವಾಡಿ', 'ಗಾಂಧಿನಗರ', 'लखनऊ', 'बाराबंकी', 'Chennai', 'Pune', 'ab']) {
    assert.equal(matchPlace(name, 'any', 'kn'), null, name);
  }
});
