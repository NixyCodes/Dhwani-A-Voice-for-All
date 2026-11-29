// Turn what the speech recogniser heard into form values.
// Handles digits in any script, number words in Kannada / Hindi / English,
// "double 8", years said as "nineteen seventy-five", months, yes/no and choices.

const clean = (s) =>
  (s || '')
    .normalize('NFC')
    .replace(/़/g, '') // Hindi nukta (फ़ -> फ)
    .replace(/[.,!?।|"'“”‘’()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const tokens = (s) => clean(s).split(' ').filter(Boolean);

// ---------- number words ----------

const WORDS = new Map();
const add = (value, ...words) => words.forEach((w) => WORDS.set(clean(w), value));

// English
['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
  .forEach((w, i) => add(i, w));
['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
  .forEach((w, i) => add((i + 2) * 10, w));
add(0, 'oh', 'o', 'shunya', 'sunna');
add(2, 'to', 'too');
add(4, 'for');
add(8, 'ate');

// Kannada 0-19, tens, and English digit words as Kannada speakers say them
['ಸೊನ್ನೆ', 'ಒಂದು', 'ಎರಡು', 'ಮೂರು', 'ನಾಲ್ಕು', 'ಐದು', 'ಆರು', 'ಏಳು', 'ಎಂಟು', 'ಒಂಬತ್ತು', 'ಹತ್ತು',
  'ಹನ್ನೊಂದು', 'ಹನ್ನೆರಡು', 'ಹದಿಮೂರು', 'ಹದಿನಾಲ್ಕು', 'ಹದಿನೈದು', 'ಹದಿನಾರು', 'ಹದಿನೇಳು', 'ಹದಿನೆಂಟು', 'ಹತ್ತೊಂಬತ್ತು']
  .forEach((w, i) => add(i, w));
add(0, 'ಶೂನ್ಯ', 'ಸೊನ್ನೆ', 'ಝೀರೋ', 'ಜೀರೋ', 'ಜಿರೋ');
add(1, 'ಒಂದ', 'ಒನ್'); add(2, 'ಟೂ'); add(3, 'ತ್ರೀ'); add(4, 'ಫೋರ್'); add(5, 'ಫೈವ್');
add(6, 'ಸಿಕ್ಸ್'); add(7, 'ಸೆವೆನ್'); add(8, 'ಎಯ್ಟ್'); add(9, 'ನೈನ್');
add(9, 'ಒಂಭತ್ತು', 'ಒಂಬತ್'); add(19, 'ಹತ್ತೊಂಭತ್ತು');

const KN_TENS = [
  ['ಇಪ್ಪತ್', 20], ['ಮೂವತ್', 30], ['ನಲವತ್', 40], ['ನಲುವತ್', 40], ['ಐವತ್', 50],
  ['ಅರವತ್', 60], ['ಎಪ್ಪತ್', 70], ['ಎಂಬತ್', 80], ['ತೊಂಬತ್', 90], ['ತೊಂಭತ್', 90],
];
// unit endings after a tens stem, with and without vowel sandhi
const KN_UNITS = [
  ['ೊಂಬತ್ತು', 9], ['ಒಂಬತ್ತು', 9], ['ೊಂಭತ್ತು', 9], ['ೊಂದು', 1], ['ಒಂದು', 1], ['ೆರಡು', 2], ['ಎರಡು', 2],
  ['ಮೂರು', 3], ['ನಾಲ್ಕು', 4], ['ೈದು', 5], ['ಐದು', 5], ['ಾರು', 6], ['ಆರು', 6],
  ['ೇಳು', 7], ['ಏಳು', 7], ['ೆಂಟು', 8], ['ಎಂಟು', 8],
];
const KN_HUNDREDS = [
  ['ಒಂಬೈನೂರ', 900], ['ಒಂಬತ್ತುನೂರ', 900], ['ಎಂಟುನೂರ', 800], ['ಎಂಟನೂರ', 800], ['ಏಳುನೂರ', 700], ['ಏಳನೂರ', 700],
  ['ಆರುನೂರ', 600], ['ಆರನೂರ', 600], ['ಐನೂರ', 500], ['ನಾನೂರ', 400], ['ಮುನ್ನೂರ', 300], ['ಇನ್ನೂರ', 200], ['ನೂರ', 100],
];

function kannadaNumber(w) {
  for (const [stem, hundreds] of KN_HUNDREDS) if (w.startsWith(stem)) return { value: hundreds, kind: 'hundreds' };
  if (w.startsWith('ಸಾವಿರ')) return { value: 1000, kind: 'mult' };
  for (const [stem, tens] of KN_TENS) {
    if (!w.startsWith(stem)) continue;
    const rest = w.slice(stem.length).replace(/^ತ್?/, '');
    if (rest === 'ತು' || rest === 'ು' || rest === '') return { value: tens };
    for (const [end, unit] of KN_UNITS) if (rest.endsWith(end)) return { value: tens + unit };
    return { value: tens };
  }
  return null;
}

// Hindi 0-99 are irregular, so they are listed in full
const HI = 'शून्य एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे';
HI.split(' ').forEach((w, i) => add(i, w));
add(0, 'जीरो', 'ज़ीरो'); add(5, 'पाँच'); add(6, 'छः', 'छे'); add(9, 'नो');

const MULTIPLIERS = new Map([
  ['hundred', 100], ['सौ', 100], ['thousand', 1000], ['हजार', 1000],
]);
const REPEATERS = new Map([
  ['double', 2], ['ಡಬಲ್', 2], ['डबल', 2], ['triple', 3], ['ಟ್ರಿಪಲ್', 3], ['ट्रिपल', 3],
]);

const DIGIT_SETS = [['0', '9'], ['೦', '೯'], ['०', '९']];
function asciiDigits(s) {
  return [...s].map((ch) => {
    for (const [zero, nine] of DIGIT_SETS) {
      if (ch >= zero && ch <= nine) return String(ch.codePointAt(0) - zero.codePointAt(0));
    }
    return ch;
  }).join('');
}

// Read a transcript into a list of number parts, merging "seventy five" into 75.
function numberParts(text) {
  const parts = [];
  let repeat = 1;
  for (const raw of tokens(asciiDigits(text))) {
    if (REPEATERS.has(raw)) { repeat = REPEATERS.get(raw); continue; }
    let part = null;
    if (/^\d+$/.test(raw)) part = { value: Number(raw), text: raw };
    else if (MULTIPLIERS.has(raw)) part = { value: MULTIPLIERS.get(raw), kind: 'mult' };
    else if (WORDS.has(raw)) part = { value: WORDS.get(raw) };
    else {
      const kn = kannadaNumber(raw);
      if (kn) part = kn;
      else {
        // Kannada joins words: "ಸಾವಿರದಒಂಬೈನೂರ" etc. are rare; mixed "98ರ" keeps its digits
        const m = raw.match(/\d+/);
        if (m) part = { value: Number(m[0]), text: m[0] };
      }
    }
    if (!part) continue;
    const prev = parts[parts.length - 1];
    if (prev && !prev.kind && !part.kind && !prev.text && !part.text &&
        prev.value >= 20 && prev.value % 10 === 0 && prev.value < 100 && part.value < 10) {
      prev.value += part.value; // twenty + one
      continue;
    }
    for (let i = 0; i < repeat; i++) parts.push({ ...part });
    repeat = 1;
  }
  return parts;
}

// "9 8 4 5 double 6 ..." -> "9845 66..."
export function parseDigits(text) {
  return numberParts(text)
    .filter((p) => p.kind !== 'mult')
    .map((p) => (p.text !== undefined ? p.text : String(p.value)))
    .join('');
}

// A whole number: "ಸಾವಿರದ ಒಂಬೈನೂರ ಎಪ್ಪತ್ತೈದು", "उन्नीस सौ पचहत्तर", "nineteen seventy five", "1975".
export function parseNumber(text, { year = false } = {}) {
  const parts = numberParts(text);
  if (!parts.length) return null;
  const hasScale = parts.some((p) => p.kind === 'mult' || p.kind === 'hundreds');
  if (year && !hasScale && parts.length === 2 && parts.every((p) => p.value < 100) && parts[0].value >= 10) {
    return parts[0].value * 100 + parts[1].value; // nineteen | seventy-five
  }
  if (!hasScale && parts.length > 1 && parts.every((p) => p.text !== undefined)) {
    return Number(parts.map((p) => p.text).join('')); // "19 75"
  }
  let total = 0;
  let current = 0;
  for (const p of parts) {
    if (p.kind === 'mult') {
      if (p.value === 100) current = (current || 1) * 100;
      else { total += (current || 1) * p.value; current = 0; }
    } else {
      current += p.value;
    }
  }
  return total + current;
}

// ---------- months ----------

const MONTHS = [
  ['jan', 'ಜನ', 'जनवरी'], ['feb', 'ಫೆಬ್ರ', 'फरवरी'], ['mar', 'ಮಾರ್ಚ', 'मार्च'], ['apr', 'ಏಪ್ರಿ', 'अप्रैल'],
  ['may', 'ಮೇ', 'मई'], ['jun', 'ಜೂನ', 'जून'], ['jul', 'ಜುಲೈ', 'जुलाई'], ['aug', 'ಆಗಸ್ಟ', 'अगस्त'],
  ['sep', 'ಸೆಪ್ಟೆಂ', 'सितंबर'], ['oct', 'ಅಕ್ಟೋ', 'अक्टूबर'], ['nov', 'ನವೆಂ', 'नवंबर'], ['dec', 'ಡಿಸೆಂ', 'दिसंबर'],
];
const HI_MONTH_ALT = { 'सितम्बर': 9, 'अक्तूबर': 10, 'नवम्बर': 11, 'दिसम्बर': 12, 'अप्रेल': 4, 'फ़रवरी': 2 };

export function parseMonth(text) {
  for (const t of tokens(text)) {
    if (HI_MONTH_ALT[t]) return HI_MONTH_ALT[t];
    for (let i = 0; i < 12; i++) {
      const [en, kn, hi] = MONTHS[i];
      if (t.startsWith(en) || t === hi || (kn.length <= 2 ? t === kn || t === kn + 'ನ' : t.startsWith(kn))) return i + 1;
    }
  }
  const n = parseNumber(text);
  return n >= 1 && n <= 12 ? n : null;
}

// ---------- yes / no / none / unknown ----------

const YES = ['ಹೌದು', 'ಹೌದ', 'ಹೂಂ', 'ಹೂ', 'ಹಾಂ', 'ಹಾ', 'ಸರಿ', 'ಸರೀ', 'ಒಪ್ಪಿಗೆ', 'ಒಪ್ಪುತ್ತೇನೆ', 'ಇದೆ', 'ಇದೆರೀ', 'ಓಕೆ', 'ಎಸ್',
  'हाँ', 'हां', 'हा', 'जी', 'सही', 'ठीक', 'है', 'हैं', 'ओके', 'yes', 'yeah', 'yup', 'yep', 'correct', 'right', 'ok', 'okay', 'haan', 'han', 'sari'];
const NO = ['ಇಲ್ಲ', 'ಇಲ್ಲಾ', 'ಇಲ', 'ಬೇಡ', 'ಅಲ್ಲ', 'ತಪ್ಪು', 'ನೋ', 'नहीं', 'नही', 'ना', 'गलत', 'no', 'nope', 'wrong', 'not', 'nahi', 'illa'];

function hasWord(text, list) {
  const ts = tokens(text);
  return list.some((w) => ts.some((t) => t === w || (w.length >= 3 && t.startsWith(w))));
}

export function parseYesNo(text) {
  if (hasWord(text, NO)) return 'no';
  if (hasWord(text, YES)) return 'yes';
  return null;
}

const NONE = ['ಇಲ್ಲ', 'ಇಲ್ಲಾ', 'ಏನೂ ಇಲ್ಲ', 'ಯಾವುದೂ ಇಲ್ಲ', 'नहीं', 'नही', 'कोई नहीं', 'no', 'none', 'nothing', 'not applicable', 'illa', 'nahi'];
export const saysNone = (text) => NONE.includes(clean(text));

const UNKNOWN = ['ಗೊತ್ತಿಲ್ಲ', 'ಗೊತ್ತಿಲ', 'ಗೊತ್ತಿಲ್ಲಾ', 'ನೆನಪಿಲ್ಲ', 'पता नहीं', 'नहीं पता', 'मालूम नहीं', 'याद नहीं', "don't know", 'dont know', 'do not know', 'not sure', 'no idea'];
export const saysUnknown = (text) => {
  const c = clean(text).replace(/ ?' ?/g, "'");
  return UNKNOWN.some((u) => c.includes(clean(u)));
};

// ---------- spoken commands: repeat / type / skip ----------

// The same three actions as the buttons under the microphone. A command only
// counts when the whole answer is the command (plus polite words), so a name
// or an address that merely contains such a word is never mistaken for one.
const COMMANDS = {
  repeat: ['repeat', 'again', 'say again', 'once more', 'one more time', 'pardon', 'come again',
    'फिर से', 'फिर', 'दोबारा', 'दुबारा', 'एक बार और', 'एक बार फिर', 'रिपीट', 'phir se', 'fir se', 'phir', 'fir', 'dobara', 'dubara',
    'ಮತ್ತೆ', 'ಮತ್ತೊಮ್ಮೆ', 'ಇನ್ನೊಮ್ಮೆ', 'ಇನ್ನೊಂದ್ಸಲ', 'ಇನ್ನೊಂದು ಸಲ', 'ಮತ್ತೊಂದು ಸಲ', 'ರಿಪೀಟ್', 'matte', 'innomme'],
  type: ['type', 'typing', 'keyboard', 'write', 'type it', 'टाइप', 'टाइपिंग', 'लिख', 'लिखो', 'लिखना', 'लिखेंगे', 'लिख देंगे', 'type kare', 'likh',
    'ಟೈಪ್', 'ಟೈಪಿಂಗ್', 'ಬರೆಯಿರಿ', 'ಬರೀತೀನಿ', 'ಬರೆಯುತ್ತೇನೆ', 'ಬರೆದು'],
  skip: ['skip', 'next', 'pass', 'leave it', 'skip it', 'next question', 'स्किप', 'छोड', 'छोडो', 'छोडिए', 'छोडिये', 'छोडें', 'छोड़ें',
    'आगे', 'आगे बढो', 'अगला', 'अगला सवाल', 'chhod', 'chod', 'chhod do', 'chod de', 'chod do', 'aage', 'agla',
    'ಸ್ಕಿಪ್', 'ಬಿಡಿ', 'ಬಿಡು', 'ಬಿಟ್ಟುಬಿಡಿ', 'ಬಿಟ್ಟು ಬಿಡಿ', 'ಮುಂದೆ', 'ಮುಂದಿನದು', 'ಮುಂದಿನ ಪ್ರಶ್ನೆ', 'ಮುಂದೆ ಹೋಗಿ'],
};
// polite words and verb endings that may surround a command
const COMMAND_FILLERS = new Set(['please', 'pls', 'plz', 'can', 'you', 'i', 'will', 'it', 'me', 'let', 'say', 'ask', 'the', 'question', 'that', 'this',
  'कृपया', 'जी', 'ना', 'करो', 'करें', 'करे', 'करिए', 'करिये', 'कीजिए', 'कीजिये', 'कर', 'करूंगा', 'करूँगा', 'करूंगी', 'करूँगी', 'करना', 'दो', 'दे', 'दीजिए', 'दीजिये', 'दिजिए',
  'बोलो', 'बोलिए', 'बोलिये', 'बोले', 'बोल', 'सुनाओ', 'सुनाइए', 'पूछो', 'पूछिए', 'इसे', 'यह', 'ये', 'मैं', 'सवाल',
  'kijiye', 'karo', 'kare', 'karen', 'kar', 'do', 'de', 'bolo', 'bole', 'boliye', 'na', 'ji',
  'ದಯವಿಟ್ಟು', 'ಸ್ವಲ್ಪ', 'ಹೇಳಿ', 'ಹೇಳು', 'ಕೇಳಿ', 'ಮಾಡಿ', 'ಮಾಡು', 'ಮಾಡ್ತೀನಿ', 'ಮಾಡುತ್ತೇನೆ', 'ನಾನು', 'ಇದನ್ನು', 'ಅದನ್ನು', 'ಪ್ರಶ್ನೆ', 'ರೀ']);
const COMMAND_LOOKUP = new Map();
for (const [cmd, phrases] of Object.entries(COMMANDS)) for (const p of phrases) COMMAND_LOOKUP.set(clean(p), cmd);

export function parseCommand(text) {
  const ts = tokens(text);
  if (!ts.length || ts.length > 5) return null;
  const whole = ts.join(' ');
  if (COMMAND_LOOKUP.has(whole)) return COMMAND_LOOKUP.get(whole);
  const core = ts.filter((t) => !COMMAND_FILLERS.has(t)).join(' ');
  return core ? COMMAND_LOOKUP.get(core) ?? null : null;
}

// ---------- choices ----------

// options: [{ value, keywords: [...], weak?: true }]. Longest matching keyword wins;
// "weak" options (like "none") only win when nothing else matched.
export function parseChoice(text, options) {
  const c = clean(text);
  let best = null;
  for (const opt of options) {
    for (const kw of opt.keywords) {
      const k = clean(kw);
      const shortLatin = /^[a-z]{1,3}$/.test(k);
      const hit = shortLatin ? tokens(c).includes(k) : c.includes(k);
      if (!hit) continue;
      const score = (opt.weak ? 0 : 100) + k.length;
      if (!best || score > best.score) best = { value: opt.value, score };
    }
  }
  return best ? best.value : null;
}

// ---------- free text ----------

export function cleanText(text) {
  return (text || '').replace(/[.?!।]+$/g, '').replace(/\s+/g, ' ').trim();
}

// ---------- validators ----------

// Verhoeff checksum used by Aadhaar numbers
const D = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const P = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
export function verhoeffValid(num) {
  let c = 0;
  [...num].reverse().forEach((ch, i) => { c = D[c][P[i % 8][Number(ch)]]; });
  return c === 0;
}
