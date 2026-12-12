// Script helpers: split text into aksharas for character boxes, convert between
// Kannada and Devanagari, and transliterate Indic names into English BLOCK LETTERS.

const KN = 0x0c80;
const DEVA = 0x0900;

const isKannada = (ch) => ch >= 'ಀ' && ch <= '೿';
const isDevanagari = (ch) => ch >= 'ऀ' && ch <= 'ॿ';

export function detectScript(text) {
  for (const ch of text) {
    if (isKannada(ch)) return 'kn';
    if (isDevanagari(ch)) return 'deva';
  }
  return 'latin';
}

// Kannada and Devanagari share the same layout inside their Unicode blocks,
// so most letters convert with a fixed offset.
function shiftBlock(text, from, to, fromStart) {
  let out = '';
  for (const ch of decompose(text)) {
    const code = ch.codePointAt(0);
    if (code === fromStart + 0x3c) continue; // nukta has no use in names here
    if (code === 0x0964 || code === 0x0965) continue; // danda
    if (code >= fromStart && code <= fromStart + 0x7f) {
      let offset = code - fromStart;
      // Kannada short e / o signs: Hindi writes these sounds with े / ो
      if (to === DEVA && (offset === 0x46 || offset === 0x4a)) offset += 1;
      out += String.fromCodePoint(offset + to);
    } else out += ch;
  }
  return out.normalize('NFC');
}

// NFD, but Kannada vowel signs stay whole. NFD splits ಕೊ into ಕ + ೆ + ೂ
// (and ೋ, ೈ, ೀ, ೇ likewise), which would read as two vowels.
const KN_SIGNS = [['ೋ', 'ೋ'], ['ೊ', 'ೊ'], ['ೇ', 'ೇ'],
  ['ೈ', 'ೈ'], ['ೀ', 'ೀ']];
function decompose(text) {
  let out = text.normalize('NFD');
  for (const [parts, whole] of KN_SIGNS) out = out.split(parts).join(whole);
  return out;
}

export const devanagariToKannada = (text) => shiftBlock(text, DEVA, KN, DEVA);
export const kannadaToDevanagari = (text) => shiftBlock(text, KN, DEVA, KN);

// Write a value in the official script of the state (Kannada for Karnataka).
export function toStateScript(text, stateScript = 'kn') {
  if (!text) return '';
  const script = detectScript(text);
  if (stateScript === 'kn' && script === 'deva') return devanagariToKannada(text);
  if (stateScript === 'deva' && script === 'kn') return kannadaToDevanagari(text);
  return text;
}

// One akshara = (consonant + virama)* consonant + signs, or a vowel + signs.
// Works for both Kannada and Devanagari; anything else is split per character.
const AKSHARA =
  /(?:[ಕ-ಹೞक-हक़-य़][಼़]?[್्](?=[ಕ-ಹೞक-ह]))*[ಕ-ಹೞक-हक़-य़][಼़]?(?:[್्]|[ಾ-ೌಁ-ಃೕೖा-ौँ-ः])*|[ಅ-ಔೠೡअ-औ][ಁ-ಃँ-ः]*|./gsu;

export function splitAksharas(text) {
  return (text || '').match(AKSHARA) || [];
}

// ---- Transliteration to English block letters (Kannada block offsets) ----

const VOWELS = {
  0x05: 'A', 0x06: 'A', 0x07: 'I', 0x08: 'EE', 0x09: 'U', 0x0a: 'OO', 0x0b: 'RU',
  0x0e: 'E', 0x0f: 'E', 0x10: 'AI', 0x12: 'O', 0x13: 'O', 0x14: 'AU',
  // Devanagari-only short e/o positions map to the same sounds
  0x0d: 'E', 0x11: 'O',
};
const SIGNS = {
  0x3e: 'A', 0x3f: 'I', 0x40: 'EE', 0x41: 'U', 0x42: 'OO', 0x43: 'RU',
  0x46: 'E', 0x47: 'E', 0x48: 'AI', 0x4a: 'O', 0x4b: 'O', 0x4c: 'AU',
  0x45: 'E', 0x49: 'O',
};
const CONSONANTS = {
  0x15: 'K', 0x16: 'KH', 0x17: 'G', 0x18: 'GH', 0x19: 'N',
  0x1a: 'CH', 0x1b: 'CHH', 0x1c: 'J', 0x1d: 'JH', 0x1e: 'N',
  0x1f: 'T', 0x20: 'TH', 0x21: 'D', 0x22: 'DH', 0x23: 'N',
  0x24: 'T', 0x25: 'TH', 0x26: 'D', 0x27: 'DH', 0x28: 'N',
  0x2a: 'P', 0x2b: 'PH', 0x2c: 'B', 0x2d: 'BH', 0x2e: 'M',
  0x2f: 'Y', 0x30: 'R', 0x31: 'R', 0x32: 'L', 0x33: 'L', 0x35: 'V',
  0x36: 'SH', 0x37: 'SH', 0x38: 'S', 0x39: 'H', 0x5e: 'L',
};
const VIRAMA = 0x4d;
const ANUSVARA = 0x02;
const LABIALS = new Set([0x2a, 0x2b, 0x2c, 0x2d, 0x2e]);

// Karnataka spellings write the "au" sound as OW (ಗೌಡ -> GOWDA, ಗೌರಮ್ಮ -> GOWRAMMA).
function translitWord(word, dropFinalA, kannada) {
  const offsets = [...decompose(word)].map((ch) => {
    const c = ch.codePointAt(0);
    if (c >= KN && c <= KN + 0x7f) return c - KN;
    if (c >= DEVA && c <= DEVA + 0x7f) return c - DEVA;
    return ch; // keep non-Indic characters as they are
  });
  let out = '';
  for (let i = 0; i < offsets.length; i++) {
    const o = offsets[i];
    const next = offsets[i + 1];
    if (typeof o === 'string') { out += o.toUpperCase(); continue; }
    if (CONSONANTS[o]) {
      out += CONSONANTS[o];
      const hasSign = typeof next === 'number' && (SIGNS[next] || next === VIRAMA);
      if (!hasSign) {
        const isLast = i === offsets.length - 1 || (offsets.length - 1 === i + 1 && (next === ANUSVARA || next === 0x03));
        if (!(dropFinalA && isLast)) out += 'A';
      }
    } else if (SIGNS[o]) out += kannada && o === 0x4c ? 'OW' : SIGNS[o];
    else if (VOWELS[o]) out += kannada && o === 0x14 ? 'OW' : VOWELS[o];
    else if (o === ANUSVARA || o === 0x01) out += LABIALS.has(next) ? 'M' : 'N';
    else if (o === 0x03) out += 'H';
  }
  return out;
}

// Kannada names keep their final vowel (RAMAPPA); Hindi names drop it (RAM).
export function toLatinBlock(text) {
  if (!text) return '';
  const script = detectScript(text);
  if (script === 'latin') return text.toUpperCase().replace(/[^A-Z0-9 .'-]/g, '').trim();
  return text
    .trim()
    .split(/\s+/)
    .map((w) => translitWord(w, script === 'deva', script === 'kn'))
    .join(' ');
}

// Best-effort pronounceable text for a speech voice of another language.
export function forVoice(text, voiceLang) {
  const script = detectScript(text);
  if (voiceLang.startsWith('hi') && script === 'kn') return kannadaToDevanagari(text);
  if (voiceLang.startsWith('kn') && script === 'deva') return devanagariToKannada(text);
  if (voiceLang.startsWith('en') && script !== 'latin') return toLatinBlock(text).toLowerCase();
  return text;
}
