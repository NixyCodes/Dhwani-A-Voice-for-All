// Scoring for the speech accuracy test. A clip counts as right when the app,
// using its own parsers, would put the expected value in the form.

import { readFileSync } from 'node:fs';
import { cleanText, parseDigits, parseMonth, parseNumber, parseYesNo } from '../../public/js/parse.js';
import { matchPlace } from '../../public/js/places.js';

export const TEXT_TYPES = new Set(['name', 'place', 'address']);
const TYPES = new Set([...TEXT_TYPES, 'digits', 'day', 'month', 'year', 'yesno']);

export const CATEGORY = {
  name: 'Names', place: 'Places', address: 'Places',
  digits: 'Numbers', day: 'Numbers', month: 'Numbers', year: 'Numbers', yesno: 'Yes / no',
};

export function readLines(file) {
  const lines = [];
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const [id, type, say, expect] = raw.split('|').map((s) => s.trim());
    if (!TYPES.has(type) || !say) throw new Error(`bad line: ${raw}`);
    lines.push({ id, type, say, expect: expect || say, lang: id.slice(0, 2) });
  }
  return lines;
}

// Lower case, no punctuation, single spaces: spelling is what counts.
export function norm(s) {
  return String(s ?? '')
    .normalize('NFC')
    .replace(/[.,!?।|"'“”‘’()\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// lang is needed for place names: the app matches them to the official list
// of Karnataka districts and taluks and writes them in the voter's language.
export function valueFrom(type, transcript, lang = 'kn') {
  if (type === 'place') {
    const heard = cleanText(transcript) || null;
    return (heard && matchPlace(heard, 'any', lang)) || heard;
  }
  if (TEXT_TYPES.has(type)) return cleanText(transcript) || null;
  if (type === 'digits') return parseDigits(transcript) || null;
  if (type === 'day') return parseNumber(transcript);
  if (type === 'month') return parseMonth(transcript);
  if (type === 'year') return parseNumber(transcript, { year: true });
  return parseYesNo(transcript);
}

// Character error rate: edits needed / length of the right answer.
export function cer(ref, hyp) {
  const a = [...norm(ref)];
  const b = [...norm(hyp)];
  if (!a.length) return b.length ? 1 : 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length] / a.length;
}

// 'right' | 'close' (free text with a small spelling slip) | 'wrong'
export function grade(line, transcript) {
  const value = transcript ? valueFrom(line.type, transcript, line.lang) : null;
  if (TEXT_TYPES.has(line.type)) {
    // "Gandhinagar" for "Gandhi Nagar" is fine on a form: spaces do not count.
    const err = value ? cer(norm(line.expect).replace(/ /g, ''), norm(value).replace(/ /g, '')) : 1;
    const result = err === 0 ? 'right' : err <= 0.15 ? 'close' : 'wrong';
    return { value, result, cer: err };
  }
  return { value, result: value !== null && String(value) === line.expect ? 'right' : 'wrong' };
}
