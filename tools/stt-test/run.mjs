// Sends every recorded clip to Sarvam and Azure, the same way the app does,
// and scores whether the form would get the right value.
//
//   node tools/stt-test/run.mjs                    all clips, both services
//   node tools/stt-test/run.mjs --only sarvam      one service
//   node tools/stt-test/run.mjs --lang kn          one language
//   node tools/stt-test/run.mjs --rescore tools/stt-test/results/report-....json
//        scores an earlier run again (after changing lines.txt or the parsers)
//        without calling the services or spending credits
//
// Keys come from .env (SARVAM_API_KEY, AZURE_SPEECH_KEY, AZURE_SPEECH_REGION).
// Each clip costs a few seconds of speech credits. The report is written to
// tools/stt-test/results/ (git-ignored, like the clips).

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORY, TEXT_TYPES, grade, readLines } from './score.mjs';

const DIR = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(DIR, '..', '..');
const CLIPS = join(DIR, 'clips');
const RESULTS = join(DIR, 'results');
const LANG_NAME = { kn: 'Kannada', hi: 'Hindi', en: 'English' };
const LANG_CODE = { kn: 'kn-IN', hi: 'hi-IN', en: 'en-IN' };

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };

const allLines = readLines(join(DIR, 'lines.txt'));
const lines = allLines.filter((l) => !opt('lang') || l.lang === opt('lang'));
const byId = new Map(lines.map((l) => [l.id, l]));

const results = opt('rescore') ? rescore(resolve(opt('rescore'))) : await recognise();

// ---------- what the results show ----------

// Every service heard the same wrong value: the recording probably does not
// say the line (cut off, or something else was said). Left out of the scores.
const suspect = new Set();
const clipKey = (r) => `${r.id}_${r.who}`;
for (const key of new Set(results.map(clipKey))) {
  const rows = results.filter((r) => clipKey(r) === key);
  if (rows.length < 2 || rows.some((r) => r.result !== 'wrong' || r.value === null)) continue;
  if (new Set(rows.map((r) => String(r.value))).size === 1) suspect.add(key);
}
const scored = results.filter((r) => !suspect.has(clipKey(r)));

// A Kannada or Hindi answer written in English letters ends up in English on
// a form that needs the state's script.
const wrongScript = (r) => r.lang !== 'en' && TEXT_TYPES.has(r.type) && /[a-z]/i.test(r.transcript) &&
  !/[ऀ-ॿಀ-೿]/.test(r.transcript);

const recorded = new Set(results.map((r) => r.id));
const missing = lines.filter((l) => !recorded.has(l.id)).map((l) => l.id);

// ---------- report ----------

const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : '—');
const services = [...new Set(results.map((r) => r.provider))];
const cell = (rows) => {
  if (!rows.length) return '—';
  const right = rows.filter((r) => r.result === 'right').length;
  const close = rows.filter((r) => r.result === 'close').length;
  return `${pct(right, rows.length)} (${right}/${rows.length}${close ? `, ${close} close` : ''})`;
};
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|');
const clipCount = new Set(results.map(clipKey)).size;
const speakers = new Set(results.map((r) => r.who)).size;
const seconds = [...new Map(results.map((r) => [clipKey(r), r.seconds || 0])).values()].reduce((a, b) => a + b, 0);

const out = [];
out.push(`# Dhwani speech accuracy test, ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, '');
out.push(`${clipCount} clips, ${speakers} speaker(s), ${Math.round(seconds)} s of audio. ` +
  'A clip is right when the app would fill the form field with exactly the expected value. ' +
  '"Close" means a name or place with a small spelling slip, which the voter would have to correct. ' +
  'Spaces do not count ("Gandhinagar" for "Gandhi Nagar" is right).', '');
if (missing.length) out.push(`**Not recorded yet (${missing.length}):** ${missing.join(', ')}`, '');
if (suspect.size) {
  out.push(`**Re-record these (${suspect.size}):** ${[...suspect].sort().join(', ')}. Every service heard the same ` +
    'wrong answer, so the recording most likely does not say the line (first words cut off, or something else said). ' +
    'They are left out of the scores below.', '');
}

out.push('## Fields filled correctly', '');
out.push(`| | ${services.join(' | ')} |`, `|---|${services.map(() => '---').join('|')}|`);
const groups = [
  ...['Names', 'Places', 'Numbers', 'Yes / no'].map((c) => [c, (r) => CATEGORY[r.type] === c]),
  ...Object.keys(LANG_NAME).map((l) => [LANG_NAME[l], (r) => r.lang === l]),
  ['**All**', () => true],
];
for (const [label, test] of groups) {
  if (!scored.some(test)) continue;
  out.push(`| ${label} | ${services.map((s) => cell(scored.filter((r) => r.provider === s && test(r)))).join(' | ')} |`);
}
out.push('');

const scriptSlips = results.filter(wrongScript);
if (scriptSlips.length) {
  out.push('## Answers in the wrong script', '');
  for (const s of services) {
    const rows = scriptSlips.filter((r) => r.provider === s);
    const of = results.filter((r) => r.provider === s && r.lang !== 'en' && TEXT_TYPES.has(r.type)).length;
    if (rows.length) out.push(`- ${s}: ${rows.length} of ${of} Kannada/Hindi names and places came back in English letters (${rows.map((r) => r.id).join(', ')})`);
  }
  out.push('');
}

out.push('## Speed', '');
for (const s of services) {
  const times = results.filter((r) => r.provider === s && !r.error && r.ms).map((r) => r.ms).sort((a, b) => a - b);
  if (times.length) out.push(`- ${s}: median ${(times[Math.floor(times.length / 2)] / 1000).toFixed(1)} s per answer`);
}
const errors = results.filter((r) => r.error);
if (errors.length) out.push(`- ${errors.length} request(s) failed; they count as wrong.`);
out.push('');

out.push('## Every clip', '');
out.push('| Clip | Speaker | Service | Expected | Heard | Form gets | Result |', '|---|---|---|---|---|---|---|');
for (const r of results) {
  const heard = r.error ? `error: ${r.error}` : r.transcript || '(nothing)';
  let res = r.result === 'close' ? `close (${Math.round(r.cer * 100)}% letters off)` : r.result;
  if (suspect.has(clipKey(r))) res = 're-record';
  else if (wrongScript(r)) res += ', English letters';
  out.push(`| ${r.id} | ${r.who} | ${r.provider} | ${esc(r.expect)} | ${esc(heard)} | ${esc(r.value ?? '—')} | ${res} |`);
}

mkdirSync(RESULTS, { recursive: true });
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const mdFile = join(RESULTS, `report-${stamp}.md`);
writeFileSync(mdFile, out.join('\n') + '\n');
writeFileSync(join(RESULTS, `report-${stamp}.json`), JSON.stringify(results, null, 2));

console.log('\n' + out.slice(0, out.indexOf('## Every clip')).join('\n'));
console.log(`Full report: ${mdFile}`);

// ---------- getting results ----------

async function recognise() {
  loadEnv(join(ROOT, '.env'));
  const { providers } = createRequire(import.meta.url)(join(ROOT, 'api', 'transcribe.js'));
  const KEYS = { sarvam: ['SARVAM_API_KEY'], azure: ['AZURE_SPEECH_KEY', 'AZURE_SPEECH_REGION'] };
  const wanted = (opt('only') ? [opt('only')] : Object.keys(providers)).filter((name) => {
    if (!providers[name]) throw new Error(`unknown service: ${name}`);
    const missingKeys = (KEYS[name] || []).filter((k) => !process.env[k]);
    if (missingKeys.length) console.log(`${name}: skipped, ${missingKeys.join(' and ')} not set in .env`);
    return !missingKeys.length;
  });
  if (!wanted.length) {
    console.log('No speech service has keys. Add them to .env (see .env.example).');
    process.exit(1);
  }

  const clips = existsSync(CLIPS)
    ? readdirSync(CLIPS)
      .map((f) => f.match(/^([a-z]{2}_\d{2})(?:_([a-z0-9]+))?\.wav$/))
      .filter((m) => m && byId.has(m[1]))
      .map((m) => ({ file: m[0], line: byId.get(m[1]), who: m[2] || '-' }))
    : [];
  if (!clips.length) {
    console.log('No clips found. Record them first: node tools/stt-test/recorder.mjs');
    process.exit(1);
  }

  const rows = [];
  for (const clip of clips) {
    const audio = readFileSync(join(CLIPS, clip.file));
    const seconds = (audio.length - 44) / 32000;
    for (const name of wanted) {
      const started = Date.now();
      let transcript = '';
      let error = null;
      try {
        const alts = await providers[name](audio, LANG_CODE[clip.line.lang]);
        transcript = alts?.[0]?.transcript || '';
      } catch (e) {
        error = e.message.slice(0, 80);
      }
      const r = { ...clip.line, who: clip.who, provider: name, transcript, error, ms: Date.now() - started, seconds };
      Object.assign(r, grade(clip.line, transcript));
      rows.push(r);
      const mark = { right: 'OK ', close: '~  ', wrong: 'X  ' }[r.result];
      console.log(`${mark} ${name.padEnd(6)} ${clip.file.padEnd(14)} heard: ${error ? `[error: ${error}]` : transcript || '[nothing]'}`);
    }
  }
  return rows;
}

// Grade an earlier run again with the current lines and parsers.
function rescore(file) {
  const old = JSON.parse(readFileSync(file, 'utf8'));
  return old
    .filter((r) => byId.has(r.id))
    .map((r) => {
      const line = byId.get(r.id);
      // runs made before clip lengths were saved: work it out from the clip
      let seconds = r.seconds;
      const wav = join(CLIPS, `${r.id}${r.who === '-' ? '' : `_${r.who}`}.wav`);
      if (seconds === undefined && existsSync(wav)) seconds = (readFileSync(wav).length - 44) / 32000;
      return { ...r, ...line, seconds, cer: undefined, ...grade(line, r.error ? '' : r.transcript) };
    });
}

function loadEnv(file) {
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = raw.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
