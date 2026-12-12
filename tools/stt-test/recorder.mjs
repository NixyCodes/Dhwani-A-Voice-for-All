// A page for recording the test lines, in two versions.
//
//   node tools/stt-test/recorder.mjs          local: open http://localhost:5179
//   node tools/stt-test/recorder.mjs --build  writes public/record/index.html
//
// Local: each recording is saved as tools/stt-test/clips/<id>[_<who>].wav,
// 16 kHz mono, the same format the app sends. Phone recordings can be uploaded
// per line; the browser converts them. Nothing leaves this computer.
//
// Online (/record/ on the live site, for friends to record on their phones):
// the clips stay on the phone until the friend taps "Send recordings", which
// packs them into one zip and opens the share sheet (WhatsApp, email). Nothing
// is uploaded to the site. Unzip the file into tools/stt-test/clips/.
// Rebuild the page after changing lines.txt.

import http from 'node:http';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLines } from './score.mjs';

const DIR = fileURLToPath(new URL('.', import.meta.url));
const CLIPS = join(DIR, 'clips');
const PORT = Number(process.env.PORT) || 5179;
const lines = readLines(join(DIR, 'lines.txt'));
const ids = new Set(lines.map((l) => l.id));

const CLIP_NAME = /^([a-z]{2}_\d{2})(?:_([a-z0-9]{1,8}))?\.wav$/;

const page = (hosted) => PAGE
  .replace('__LINES__', JSON.stringify(lines).replace(/</g, '\\u003c'))
  .replace('__HOSTED__', String(hosted));

function serve() {
  mkdirSync(CLIPS, { recursive: true });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(page(false));
    }
    if (req.method === 'GET' && url.pathname === '/list') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(readdirSync(CLIPS).filter((f) => CLIP_NAME.test(f))));
    }
    const clip = url.pathname.match(/^\/clips\/(.+)$/);
    if (req.method === 'GET' && clip && CLIP_NAME.test(clip[1])) {
      try {
        const data = readFileSync(join(CLIPS, clip[1]));
        res.writeHead(200, { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' });
        return res.end(data);
      } catch {
        res.writeHead(404);
        return res.end();
      }
    }
    if (req.method === 'POST' && url.pathname === '/save') {
      const id = url.searchParams.get('id');
      const who = (url.searchParams.get('who') || '').toLowerCase();
      if (!ids.has(id) || !/^[a-z0-9]{0,8}$/.test(who)) {
        res.writeHead(400);
        return res.end('bad id or name');
      }
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      if (body.toString('ascii', 0, 4) !== 'RIFF') {
        res.writeHead(400);
        return res.end('not a wav');
      }
      const name = `${id}${who ? `_${who}` : ''}.wav`;
      writeFileSync(join(CLIPS, name), body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ saved: name }));
    }
    res.writeHead(404);
    res.end();
  });

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Recorder: http://localhost:${PORT}   (Ctrl+C to stop)`);
    console.log(`Clips are saved in ${CLIPS}`);
  });
}

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Dhwani speech test recorder</title>
<style>
  body { font: 16px/1.4 system-ui, sans-serif; margin: 0 auto; max-width: 860px; padding: 16px; color: #1d1d1f; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .help { color: #555; margin: 0 0 16px; }
  .help ol { padding-left: 1.2em; margin: 6px 0; }
  .bar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; position: sticky; top: 0; background: #fff; padding: 8px 0; border-bottom: 1px solid #ddd; z-index: 1; }
  .bar input { width: 7em; font: inherit; padding: 4px 6px; }
  .row { display: grid; grid-template-columns: 4.5em 1fr auto; gap: 12px; align-items: center; padding: 10px 8px; border-bottom: 1px solid #eee; }
  .row.current { background: #fff7e0; }
  .id { font-family: ui-monospace, monospace; color: #666; font-size: 14px; }
  .say { font-size: 22px; }
  .type { font-size: 12px; color: #888; }
  .actions { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  button, label.up { font: inherit; padding: 6px 12px; border: 1px solid #aaa; border-radius: 6px; background: #f6f6f6; cursor: pointer; }
  button.rec { background: #c62828; color: #fff; border-color: #c62828; }
  button.send { background: #1b5e20; color: #fff; border-color: #1b5e20; padding: 10px 18px; }
  label.up input { display: none; }
  .ok { color: #2e7d32; font-size: 14px; min-width: 4em; }
  .err { color: #c62828; }
  .hosted-only { display: none; }
  body.hosted .hosted-only { display: revert; }
  body.hosted .local-only { display: none; }
  @media (max-width: 600px) {
    .row { grid-template-columns: 1fr; gap: 6px; }
    .id { font-size: 12px; }
    button, label.up { padding: 10px 14px; }
  }
</style>
</head>
<body>
<h1>Dhwani speech test recorder</h1>
<div class="help local-only">Say only the answer, at a normal pace, the way a voter would answer the app.
<b>Space</b> starts and stops recording the highlighted line, then moves to the next one.
Start speaking a moment <i>after</i> pressing Space, and press it again a moment after you finish.
Use <b>Upload</b> for a recording made on a phone.</div>
<div class="help hosted-only">Thank you for helping test Dhwani, an app that fills government forms by voice.
<ol>
  <li>Type your first name and allow the microphone.</li>
  <li>Tap <b>Record</b>, wait a moment, then read the line aloud the way you would normally say it. Tap <b>Stop</b> a moment after you finish.</li>
  <li>When all the lines are done, tap <b>Send recordings</b> and send the file back on WhatsApp.</li>
</ol>
Your recordings stay on this phone until you send them, and are used only to test speech recognition.</div>
<div class="bar">
  <span><span class="hosted-only">Your name</span><span class="local-only">Your initial</span> <input id="who" maxlength="8" placeholder="e.g. ravi"></span>
  <span>Language
    <select id="lang"><option value="">all</option><option value="kn">ಕನ್ನಡ</option><option value="hi">हिन्दी</option><option value="en">English</option></select>
  </span>
  <span id="count"></span>
  <button class="send hosted-only" id="send">Send recordings</button>
  <span id="msg" class="err"></span>
</div>
<div id="rows"></div>
<script>
const LINES = __LINES__;
const HOSTED = __HOSTED__;
const $ = (s) => document.querySelector(s);
if (HOSTED) document.body.classList.add('hosted');
const who = $('#who');
who.value = localStorage.getItem('who') || '';
who.oninput = () => { who.value = who.value.toLowerCase().replace(/[^a-z0-9]/g, ''); localStorage.setItem('who', who.value); refresh(); };
const langParam = new URLSearchParams(location.search).get('lang');
if (['kn', 'hi', 'en'].includes(langParam)) $('#lang').value = langParam;
$('#lang').onchange = () => { current = 0; draw(); };

let saved = new Set();
let current = 0;
let recorder = null;
let stream = null;

const visible = () => LINES.filter((l) => !$('#lang').value || l.lang === $('#lang').value);
const clipName = (id) => id + (who.value ? '_' + who.value : '') + '.wav';

// ---- where clips are kept: this computer's folder, or the phone (IndexedDB) ----
function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('dhwani-recorder', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('clips');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idb(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction('clips', mode).objectStore('clips'));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const store = HOSTED ? {
  list: () => idb('readonly', (s) => s.getAllKeys()),
  put: (name, wav) => idb('readwrite', (s) => s.put(wav, name)),
  get: (name) => idb('readonly', (s) => s.get(name)),
} : {
  list: async () => (await fetch('/list')).json(),
  put: async (name, wav, id) => {
    const r = await fetch('/save?id=' + id + '&who=' + encodeURIComponent(who.value), { method: 'POST', body: wav });
    if (!r.ok) throw new Error(await r.text());
  },
  get: async (name) => (await fetch('/clips/' + name + '?t=' + Date.now())).blob(),
};

async function refresh() {
  saved = new Set(await store.list());
  draw();
}

function draw() {
  const rows = $('#rows');
  rows.innerHTML = '';
  const list = visible();
  list.forEach((l, i) => {
    const row = document.createElement('div');
    row.className = 'row' + (i === current ? ' current' : '');
    const has = saved.has(clipName(l.id));
    row.innerHTML = '<div class="id"></div><div><div class="say"></div><div class="type"></div></div><div class="actions"></div>';
    row.querySelector('.id').textContent = l.id;
    row.querySelector('.say').textContent = l.say;
    row.querySelector('.type').textContent = l.type;
    const actions = row.querySelector('.actions');
    const rec = document.createElement('button');
    const recording = recorder && current === i;
    rec.textContent = recording ? 'Stop' : has ? 'Re-record' : 'Record';
    if (recording) rec.className = 'rec';
    rec.onclick = () => { if (!recorder) current = i; toggle(); };
    actions.append(rec);
    const up = document.createElement('label');
    up.className = 'up';
    up.innerHTML = 'Upload<input type="file" accept="audio/*">';
    up.querySelector('input').onchange = (e) => e.target.files[0] && save(l.id, e.target.files[0]);
    actions.append(up);
    const play = document.createElement('button');
    play.textContent = 'Play';
    play.disabled = !has;
    play.onclick = async () => new Audio(URL.createObjectURL(await store.get(clipName(l.id)))).play();
    actions.append(play);
    const ok = document.createElement('span');
    ok.className = 'ok';
    ok.textContent = has ? 'saved' : '';
    actions.append(ok);
    rows.append(row);
  });
  const done = list.filter((l) => saved.has(clipName(l.id))).length;
  $('#count').textContent = done + ' of ' + list.length + ' recorded';
  rows.children[current]?.scrollIntoView({ block: 'nearest' });
}

async function toggle() {
  $('#msg').textContent = '';
  if (recorder) { recorder.stop(); return; }
  if (HOSTED && !who.value) { $('#msg').textContent = 'Type your name first.'; who.focus(); return; }
  const line = visible()[current];
  if (!line) return;
  // The microphone stays open between lines: opening it each time takes long
  // enough to cut off the first word.
  try {
    stream = stream || (await navigator.mediaDevices.getUserMedia({ audio: true }));
  } catch (e) {
    $('#msg').textContent = 'Microphone blocked: ' + e.message;
    return;
  }
  const chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.onstop = async () => {
    recorder = null;
    await save(line.id, new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' }));
    current = Math.min(current + 1, visible().length - 1);
    draw();
  };
  recorder.start();
  draw();
}

// Any audio the browser can play becomes a 16 kHz mono 16-bit WAV.
async function toWav(blob) {
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close();
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const samples = (await off.startRendering()).getChannelData(0);
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

async function save(id, blob) {
  if (HOSTED && !who.value) { $('#msg').textContent = 'Type your name first.'; return; }
  try {
    await store.put(clipName(id), await toWav(blob), id);
  } catch (e) {
    $('#msg').textContent = id + ': could not save (' + e.message + ')';
  }
  await refresh();
}

// ---- Send: one zip (stored, not compressed: WAV barely shrinks) ----
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBytes = new TextEncoder().encode(name);
    const crc = crc32(data);
    const head = (sig, extra) => {
      const b = new DataView(new ArrayBuffer(extra));
      b.setUint32(0, sig, true);
      return b;
    };
    const local = head(0x04034b50, 30);
    local.setUint16(4, 20, true); local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    parts.push(local, nameBytes, data);
    const cen = head(0x02014b50, 46);
    cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameBytes.length, true); cen.setUint32(42, offset, true);
    central.push(cen, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

$('#send').onclick = async () => {
  $('#msg').textContent = '';
  const mine = [...saved].filter((n) => n.endsWith('_' + who.value + '.wav'));
  if (!who.value || !mine.length) { $('#msg').textContent = 'Nothing recorded yet.'; return; }
  const files = [];
  for (const name of mine) files.push({ name, data: new Uint8Array(await (await store.get(name)).arrayBuffer()) });
  const fileName = 'dhwani-recordings-' + who.value + '.zip';
  const file = new File([zip(files)], fileName, { type: 'application/zip' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Dhwani recordings' });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = fileName;
  a.click();
  $('#msg').textContent = 'Saved to Downloads as ' + fileName + '. Please send it on WhatsApp.';
};

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); toggle(); }
  if (e.code === 'ArrowDown' && !recorder) { current = Math.min(current + 1, visible().length - 1); draw(); }
  if (e.code === 'ArrowUp' && !recorder) { current = Math.max(current - 1, 0); draw(); }
});

refresh();
</script>
</body>
</html>`;

if (process.argv.includes('--build')) {
  const out = join(DIR, '..', '..', 'public', 'record');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'index.html'), page(true));
  console.log(`Wrote ${join(out, 'index.html')}`);
} else {
  serve();
}
