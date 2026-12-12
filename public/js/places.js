// Karnataka's districts and taluks, and matching a heard place name to them.
//
// Speech services often get place names slightly wrong ("ತನ್ನರಾಯ ಪಟ್ಟಣ" for
// ಚನ್ನರಾಯಪಟ್ಟಣ, "Hollenarasipura" for ಹೊಳೆನರಸೀಪುರ). Comparing how the names
// sound, in any script, against the official list fixes most of these. A name
// that is not close to exactly one place is left as it was heard, so villages
// and places outside Karnataka pass through unchanged.
//
// List: districts and taluks as of 2025 (Revenue Department / Local Government
// Directory, cross-checked with Wikipedia). One line per place:
//   English|ಕನ್ನಡ|other names people say...    districts start with "#"

import { detectScript, kannadaToDevanagari, toLatinBlock } from './script.js';

const LIST = `
# Bagalkote|ಬಾಗಲಕೋಟೆ|Bagalkot
Badami|ಬಾದಾಮಿ
Bilagi|ಬೀಳಗಿ
Guledagudda|ಗುಳೇದಗುಡ್ಡ
Hunagunda|ಹುನಗುಂದ|Hungund
Ilkal|ಇಳಕಲ್
Jamakhandi|ಜಮಖಂಡಿ
Mudhol|ಮುಧೋಳ
Rabakavi Banahatti|ರಬಕವಿ ಬನಹಟ್ಟಿ
Terdal|ತೇರದಾಳ
# Ballari|ಬಳ್ಳಾರಿ|Bellary
Kampli|ಕಂಪ್ಲಿ
Kurugodu|ಕುರುಗೋಡು
Sanduru|ಸಂಡೂರು|Sandur
Siruguppa|ಸಿರುಗುಪ್ಪ
# Belagavi|ಬೆಳಗಾವಿ|Belgaum|ಬೆಳಗಾಂ
Athani|ಅಥಣಿ
Bailahongala|ಬೈಲಹೊಂಗಲ|Bailhongal
Chikkodi|ಚಿಕ್ಕೋಡಿ
Gokak|ಗೋಕಾಕ್
Hukkeri|ಹುಕ್ಕೇರಿ
Kagawad|ಕಾಗವಾಡ
Khanapur|ಖಾನಾಪುರ
Kittur|ಕಿತ್ತೂರು
Mudalagi|ಮೂಡಲಗಿ
Nippani|ನಿಪ್ಪಾಣಿ
Ramadurga|ರಾಮದುರ್ಗ
Raybag|ರಾಯಬಾಗ
Savadatti|ಸವದತ್ತಿ
Yaragatti|ಯರಗಟ್ಟಿ
# Bengaluru Urban|ಬೆಂಗಳೂರು ನಗರ|Bangalore|Bengaluru|ಬೆಂಗಳೂರು
Anekal|ಆನೇಕಲ್
Bengaluru East|ಬೆಂಗಳೂರು ಪೂರ್ವ
Bengaluru North|ಬೆಂಗಳೂರು ಉತ್ತರ
Bengaluru South|ಬೆಂಗಳೂರು ದಕ್ಷಿಣ
Yelahanka|ಯಲಹಂಕ
# Bengaluru Rural|ಬೆಂಗಳೂರು ಗ್ರಾಮಾಂತರ
Devanahalli|ದೇವನಹಳ್ಳಿ
Doddaballapura|ದೊಡ್ಡಬಳ್ಳಾಪುರ
Hosakote|ಹೊಸಕೋಟೆ
Nelamangala|ನೆಲಮಂಗಲ
# Bidar|ಬೀದರ್
Aurad|ಔರಾದ್
Basavakalyana|ಬಸವಕಲ್ಯಾಣ
Bhalki|ಭಾಲ್ಕಿ
Chitaguppa|ಚಿಟಗುಪ್ಪ
Hulsoor|ಹುಲಸೂರು
Humnabad|ಹುಮನಾಬಾದ್
Kamalanagar|ಕಮಲನಗರ
# Chamarajanagar|ಚಾಮರಾಜನಗರ
Gundlupet|ಗುಂಡ್ಲುಪೇಟೆ
Hanur|ಹನೂರು
Kollegal|ಕೊಳ್ಳೇಗಾಲ
Yelandur|ಯಳಂದೂರು
# Chikkaballapura|ಚಿಕ್ಕಬಳ್ಳಾಪುರ|Chikballapur
Bagepalli|ಬಾಗೇಪಲ್ಲಿ
Cheluru|ಚೇಳೂರು
Chintamani|ಚಿಂತಾಮಣಿ
Gauribidanur|ಗೌರಿಬಿದನೂರು
Gudibande|ಗುಡಿಬಂಡೆ
Manchenahalli|ಮಂಚೇನಹಳ್ಳಿ
Sidlaghatta|ಶಿಡ್ಲಘಟ್ಟ
# Chikkamagaluru|ಚಿಕ್ಕಮಗಳೂರು|Chikmagalur
Ajjampura|ಅಜ್ಜಂಪುರ
Kadur|ಕಡೂರು
Kalasa|ಕಳಸ
Koppa|ಕೊಪ್ಪ
Mudigere|ಮೂಡಿಗೆರೆ
Narasimharajapura|ನರಸಿಂಹರಾಜಪುರ|N R Pura
Sringeri|ಶೃಂಗೇರಿ
Tarikere|ತರೀಕೆರೆ
# Chitradurga|ಚಿತ್ರದುರ್ಗ
Challakere|ಚಳ್ಳಕೆರೆ
Hiriyur|ಹಿರಿಯೂರು
Holalkere|ಹೊಳಲ್ಕೆರೆ
Hosadurga|ಹೊಸದುರ್ಗ
Molakalmuru|ಮೊಳಕಾಲ್ಮೂರು
# Dakshina Kannada|ದಕ್ಷಿಣ ಕನ್ನಡ
Bantwal|ಬಂಟ್ವಾಳ
Belthangady|ಬೆಳ್ತಂಗಡಿ
Kadaba|ಕಡಬ
Mangaluru|ಮಂಗಳೂರು|Mangalore
Moodbidri|ಮೂಡುಬಿದಿರೆ
Mulki|ಮೂಲ್ಕಿ
Puttur|ಪುತ್ತೂರು
Sullia|ಸುಳ್ಯ
Ullal|ಉಳ್ಳಾಲ
# Davanagere|ದಾವಣಗೆರೆ
Channagiri|ಚನ್ನಗಿರಿ
Harihara|ಹರಿಹರ
Honnali|ಹೊನ್ನಾಳಿ
Jagaluru|ಜಗಳೂರು
Nyamathi|ನ್ಯಾಮತಿ
# Dharwad|ಧಾರವಾಡ
Alnavar|ಅಳ್ನಾವರ
Annigeri|ಅಣ್ಣಿಗೇರಿ
Hubballi|ಹುಬ್ಬಳ್ಳಿ|Hubli
Hubballi City|ಹುಬ್ಬಳ್ಳಿ ನಗರ
Kalghatgi|ಕಲಘಟಗಿ
Kundgol|ಕುಂದಗೋಳ
Navalgund|ನವಲಗುಂದ
# Gadag|ಗದಗ
Gajendragad|ಗಜೇಂದ್ರಗಡ
Lakshmeshwar|ಲಕ್ಷ್ಮೇಶ್ವರ
Mundargi|ಮುಂಡರಗಿ
Naragund|ನರಗುಂದ
Ron|ರೋಣ
Shirahatti|ಶಿರಹಟ್ಟಿ
# Hassan|ಹಾಸನ
Alur|ಆಲೂರು
Arkalgud|ಅರಕಲಗೂಡು
Arsikere|ಅರಸೀಕೆರೆ
Belur|ಬೇಲೂರು
Channarayapatna|ಚನ್ನರಾಯಪಟ್ಟಣ|ಚೆನ್ನರಾಯಪಟ್ಟಣ
Holenarasipura|ಹೊಳೆನರಸೀಪುರ|ಹೊಳೇನರಸೀಪುರ
Sakleshpur|ಸಕಲೇಶಪುರ
# Haveri|ಹಾವೇರಿ
Byadgi|ಬ್ಯಾಡಗಿ
Hangal|ಹಾನಗಲ್
Hirekerur|ಹಿರೇಕೆರೂರು
Ranebennur|ರಾಣೇಬೆನ್ನೂರು|ರಾಣಿಬೆನ್ನೂರು
Rattihalli|ರಟ್ಟೀಹಳ್ಳಿ
Savanur|ಸವಣೂರು
Shiggaon|ಶಿಗ್ಗಾಂವಿ
# Kalaburagi|ಕಲಬುರಗಿ|Gulbarga|ಗುಲಬರ್ಗಾ
Afzalpur|ಅಫಜಲಪುರ
Aland|ಆಳಂದ
Chincholi|ಚಿಂಚೋಳಿ
Chittapur|ಚಿತ್ತಾಪುರ
Jevargi|ಜೇವರ್ಗಿ
Kalagi|ಕಾಳಗಿ
Kamalapur|ಕಮಲಾಪುರ
Sedam|ಸೇಡಂ
Shahabad|ಶಹಾಬಾದ್
Yadrami|ಯಡ್ರಾಮಿ
# Kodagu|ಕೊಡಗು|Coorg
Kushalnagar|ಕುಶಾಲನಗರ
Madikeri|ಮಡಿಕೇರಿ|Mercara
Ponnampet|ಪೊನ್ನಂಪೇಟೆ
Somwarpet|ಸೋಮವಾರಪೇಟೆ
Virajpet|ವಿರಾಜಪೇಟೆ
# Kolar|ಕೋಲಾರ
Bangarapet|ಬಂಗಾರಪೇಟೆ
KGF|ಕೆಜಿಎಫ್|Kolar Gold Fields|ಕೋಲಾರ ಚಿನ್ನದ ಗಣಿ
Malur|ಮಾಲೂರು
Mulbagal|ಮುಳಬಾಗಿಲು
Srinivasapura|ಶ್ರೀನಿವಾಸಪುರ
# Koppal|ಕೊಪ್ಪಳ
Gangavati|ಗಂಗಾವತಿ
Kanakagiri|ಕನಕಗಿರಿ
Karatagi|ಕಾರಟಗಿ
Kukanur|ಕುಕನೂರು
Kushtagi|ಕುಷ್ಟಗಿ
Yelburga|ಯಲಬುರ್ಗಾ
# Mandya|ಮಂಡ್ಯ
Krishnarajpet|ಕೃಷ್ಣರಾಜಪೇಟೆ|K R Pete
Maddur|ಮದ್ದೂರು
Malavalli|ಮಳವಳ್ಳಿ
Nagamangala|ನಾಗಮಂಗಲ
Pandavapura|ಪಾಂಡವಪುರ
Srirangapatna|ಶ್ರೀರಂಗಪಟ್ಟಣ
# Mysuru|ಮೈಸೂರು|Mysore
Heggadadevanakote|ಹೆಗ್ಗಡದೇವನಕೋಟೆ|H D Kote
Hunsur|ಹುಣಸೂರು
Krishnarajanagara|ಕೃಷ್ಣರಾಜನಗರ|K R Nagar
Nanjangud|ನಂಜನಗೂಡು
Periyapatna|ಪಿರಿಯಾಪಟ್ಟಣ
Saligrama|ಸಾಲಿಗ್ರಾಮ
Saragur|ಸರಗೂರು
T Narasipura|ತಿ. ನರಸೀಪುರ|Tirumakudalu Narasipura
# Raichur|ರಾಯಚೂರು
Devadurga|ದೇವದುರ್ಗ
Lingasugur|ಲಿಂಗಸುಗೂರು
Manvi|ಮಾನ್ವಿ
Maski|ಮಸ್ಕಿ
Sindhanur|ಸಿಂಧನೂರು
Sirwar|ಸಿರವಾರ
# Ramanagara|ರಾಮನಗರ
Channapatna|ಚನ್ನಪಟ್ಟಣ
Harohalli|ಹಾರೋಹಳ್ಳಿ
Kanakapura|ಕನಕಪುರ
Magadi|ಮಾಗಡಿ
# Shivamogga|ಶಿವಮೊಗ್ಗ|Shimoga
Bhadravati|ಭದ್ರಾವತಿ
Hosanagara|ಹೊಸನಗರ
Sagar|ಸಾಗರ
Shikaripura|ಶಿಕಾರಿಪುರ
Soraba|ಸೊರಬ
Thirthahalli|ತೀರ್ಥಹಳ್ಳಿ
# Tumakuru|ತುಮಕೂರು|Tumkur
Chiknayakanhalli|ಚಿಕ್ಕನಾಯಕನಹಳ್ಳಿ
Gubbi|ಗುಬ್ಬಿ
Koratagere|ಕೊರಟಗೆರೆ
Kunigal|ಕುಣಿಗಲ್
Madhugiri|ಮಧುಗಿರಿ
Pavagada|ಪಾವಗಡ
Sira|ಶಿರಾ
Tiptur|ತಿಪಟೂರು
Turuvekere|ತುರುವೇಕೆರೆ
# Udupi|ಉಡುಪಿ
Brahmavar|ಬ್ರಹ್ಮಾವರ
Byndoor|ಬೈಂದೂರು
Hebri|ಹೆಬ್ರಿ
Kapu|ಕಾಪು
Karkala|ಕಾರ್ಕಳ
Kundapura|ಕುಂದಾಪುರ
# Uttara Kannada|ಉತ್ತರ ಕನ್ನಡ|North Canara|Karwar district
Ankola|ಅಂಕೋಲಾ
Bhatkal|ಭಟ್ಕಳ
Dandeli|ದಾಂಡೇಲಿ
Haliyal|ಹಳಿಯಾಳ
Honnavar|ಹೊನ್ನಾವರ
Joida|ಜೊಯಿಡಾ
Karwar|ಕಾರವಾರ
Kumta|ಕುಮಟಾ
Mundgod|ಮುಂಡಗೋಡ
Siddapur|ಸಿದ್ದಾಪುರ
Sirsi|ಶಿರಸಿ
Yellapur|ಯಲ್ಲಾಪುರ
# Vijayanagara|ವಿಜಯನಗರ
Hagaribommanahalli|ಹಗರಿಬೊಮ್ಮನಹಳ್ಳಿ
Harapanahalli|ಹರಪನಹಳ್ಳಿ
Hoovina Hadagali|ಹೂವಿನಹಡಗಲಿ
Hosapete|ಹೊಸಪೇಟೆ|Hospet
Kotturu|ಕೊಟ್ಟೂರು
Kudligi|ಕೂಡ್ಲಿಗಿ
# Vijayapura|ವಿಜಯಪುರ|Bijapur|ಬಿಜಾಪುರ
Alamel|ಆಲಮೇಲ
Babaleshwar|ಬಬಲೇಶ್ವರ
Basavana Bagewadi|ಬಸವನ ಬಾಗೇವಾಡಿ
Chadchan|ಚಡಚಣ
Devara Hipparagi|ದೇವರ ಹಿಪ್ಪರಗಿ
Indi|ಇಂಡಿ
Kolhar|ಕೊಲ್ಹಾರ
Muddebihal|ಮುದ್ದೇಬಿಹಾಳ
Nidagundi|ನಿಡಗುಂದಿ
Sindagi|ಸಿಂದಗಿ
Talikote|ತಾಳಿಕೋಟೆ
Tikota|ತಿಕೋಟಾ
# Yadgir|ಯಾದಗಿರಿ|Yadagiri
Gurmitkal|ಗುರುಮಠಕಲ್
Hunasagi|ಹುಣಸಗಿ
Shahapur|ಶಹಾಪುರ
Surapura|ಸುರಪುರ|Shorapur
Wadagera|ವಡಗೇರಾ
`;

// kind: 'district' | 'taluk'. Every district's headquarters is also a taluk.
export const PLACES = [];
for (const raw of LIST.trim().split('\n')) {
  const isDistrict = raw.startsWith('#');
  const [en, kn, ...also] = raw.replace(/^#\s*/, '').split('|').map((s) => s.trim());
  const place = { en, kn, also, kind: isDistrict ? 'district' : 'taluk' };
  PLACES.push(place);
  if (isDistrict) {
    // the headquarters town ("Hassan" taluk), also known by the old names
    PLACES.push({ en: en.replace(/ (Urban|Rural)$/, ''), kn: kn.replace(/ (ನಗರ|ಗ್ರಾಮಾಂತರ)$/, ''), also, kind: 'taluk' });
  }
}

// How a name sounds, the same whatever the script or spelling:
// ಚನ್ನರಾಯಪಟ್ಟಣ, "Channarayapatna" and "chennarayapattana" come out alike.
export function soundKey(text) {
  let s = detectScript(text) === 'latin' ? text : toLatinBlock(text);
  s = s.toLowerCase().replace(/[^a-z]/g, '');
  return s
    .replace(/sh/g, 's')
    .replace(/([kgcjtdpb])h/g, '$1') // aspirated letters: ಧ = ದ, ಭ = ಬ
    .replace(/ph|f/g, 'p')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ow|au/g, 'o')
    .replace(/(.)\1+/g, '$1') // doubled letters: ಳ್ಳ = ಳ, aa = a
    .replace(/^h(?=[aeiou])/, ''); // a dropped first h: "ಒಳ್ಳೆ" for "ಹೊಳೆ"
}

function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// Words people add around the name: "ಹಾಸನ ಜಿಲ್ಲೆ", "Hassan district", "तालुका".
const EXTRA_WORDS = /(^|\s)(ಜಿಲ್ಲೆ|ಜಿಲ್ಲಾ|ತಾಲ್ಲೂಕು|ತಾಲೂಕು|ತಾಲ್ಲೂಕ|ಟೌನ್|ಗ್ರಾಮ|जिला|ज़िला|तालुका|तहसील|गांव|district|taluk|taluka|tehsil|town|village)(?=\s|$)/gi;

const MAX_ERROR = 0.25; // at most 1 sound in 4 may differ
const CLEAR_LEAD = 0.06; // and the next best place must be clearly worse

const keyCache = new Map();
const namesOf = (p) => [p.en, p.kn, ...p.also].filter(Boolean);
const keysOf = (p) => {
  if (!keyCache.has(p)) keyCache.set(p, namesOf(p).map(soundKey).filter(Boolean));
  return keyCache.get(p);
};

// The official name for a heard place, written for the voter's language, or
// null when no single place is close enough.
//   kind: 'district' | 'taluk' | 'any';  lang: 'kn' | 'hi' | 'en'
export function matchPlace(heard, kind = 'any', lang = 'kn') {
  const text = String(heard || '').replace(EXTRA_WORDS, ' ').replace(/[.,।]/g, ' ').trim();
  const key = soundKey(text);
  if (key.length < 3) return null;
  let best = null;
  let second = null;
  for (const p of PLACES) {
    if (kind !== 'any' && p.kind !== kind) continue;
    const err = Math.min(...keysOf(p).map((k) => distance(key, k) / Math.max(key.length, k.length)));
    const name = written(p, lang);
    if (!best || err < best.err) {
      if (best && best.name !== name) second = best;
      best = { err, name };
    } else if (name !== best.name && (!second || err < second.err)) {
      second = { err, name };
    }
  }
  if (!best || best.err > MAX_ERROR) return null;
  if (second && second.err - best.err < CLEAR_LEAD) return null;
  return best.name;
}

function written(p, lang) {
  if (lang === 'en') return p.en;
  if (lang === 'hi') return kannadaToDevanagari(p.kn);
  return p.kn;
}
