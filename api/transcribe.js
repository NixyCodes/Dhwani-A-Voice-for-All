// POST /api/transcribe?lang=kn|hi|en&field=<field type>   body: 16 kHz mono 16-bit WAV
// Turns one spoken answer into text. Each answer goes first to the service that
// did best on that kind of answer in our accuracy test (tools/stt-test): Azure
// for names, places and addresses, Sarvam AI for numbers, dates, yes/no and
// choices. The other service is the backup when the first fails, is too slow or
// writes in the wrong script. The audio is passed straight through and never stored.
//
// Replies { alternatives: [{ transcript, confidence }], provider } or
// { error: 'no-speech' | 'bad-request' | 'unavailable' }.

const { createHash } = require('node:crypto');

const LANGS = { kn: 'kn-IN', hi: 'hi-IN', en: 'en-IN' };
const MAX_BYTES = 2 * 1024 * 1024; // ~60 s of 16 kHz audio; answers are far shorter
const TIMEOUT_MS = 8000;

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'bad-request' });

  // Only this app's own pages may spend the credits.
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'bad-request' });

  const lang = LANGS[new URL(req.url, 'http://x').searchParams.get('lang')];
  if (!lang) return send(res, 400, { error: 'bad-request' });

  // Kill switch: the app then uses the browser's own recognition.
  if (process.env.STT_DISABLED === '1') return send(res, 503, { error: 'unavailable' });
  if (!(await withinLimits(req))) return send(res, 429, { error: 'rate-limited' });

  let audio;
  try {
    audio = await readBody(req);
  } catch {
    return send(res, 413, { error: 'bad-request' });
  }
  if (audio.length > MAX_BYTES) return send(res, 413, { error: 'bad-request' });
  if (audio.length < 1000 || audio.toString('ascii', 0, 4) !== 'RIFF') return send(res, 400, { error: 'bad-request' });

  const providers = providerOrder(new URL(req.url, 'http://x').searchParams.get('field'));
  // An answer in the wrong script is kept only in case nothing better comes.
  let wrongScriptAnswer = null;
  for (const [name, recognise] of providers) {
    try {
      const alternatives = await recognise(audio, lang);
      if (!alternatives) continue; // provider not configured
      if (!alternatives.length) {
        if (wrongScriptAnswer) break;
        return send(res, 200, { error: 'no-speech', provider: name });
      }
      if (inWrongScript(alternatives[0].transcript, lang)) {
        wrongScriptAnswer = wrongScriptAnswer || { alternatives, provider: name };
        continue;
      }
      return send(res, 200, { alternatives, provider: name });
    } catch (err) {
      console.error(`${name} failed:`, err.message);
    }
  }
  if (wrongScriptAnswer) return send(res, 200, wrongScriptAnswer);
  return send(res, 502, { error: 'unavailable' });
};

// Test of 2026-12-12 (tools/stt-test/results): Azure got 88% of names and 92%
// of places right against Sarvam's 50% and 83%; Sarvam got every number and
// yes/no right (Azure 93% and 83%) and answers faster. Free text on the form is
// names, places and addresses, so `text` goes to Azure first; everything else,
// and an unknown or missing field type, to Sarvam first.
function providerOrder(field) {
  return field === 'text'
    ? [['azure', azure], ['sarvam', sarvam]]
    : [['sarvam', sarvam], ['azure', azure]];
}

// Sarvam sometimes writes a Kannada or Hindi name in English letters
// ("Ramanna" for ರಾಮಣ್ಣ), which would then be printed in English on a form
// that needs the state's script. Digits are fine in any script.
function inWrongScript(transcript, lang) {
  if (lang === 'en-IN') return false;
  return /[A-Za-z]/.test(transcript) && !/[ऀ-ॿಀ-೿]/.test(transcript);
}

// Also used by tools/stt-test/run.mjs, so the accuracy test calls the same code.
module.exports.providers = { sarvam, azure };

async function sarvam(audio, lang) {
  const key = process.env.SARVAM_API_KEY;
  if (!key) return null;
  const form = new FormData();
  form.append('file', new Blob([audio], { type: 'audio/wav' }), 'answer.wav');
  form.append('model', process.env.SARVAM_STT_MODEL || 'saarika:v2.5');
  form.append('language_code', lang);
  const r = await fetchWithTimeout('https://api.sarvam.ai/speech-to-text', {
    method: 'POST',
    headers: { 'api-subscription-key': key },
    body: form,
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  const data = await r.json();
  const transcript = (data.transcript || '').trim();
  // Sarvam gives no confidence score; 0 means "unknown" to the app.
  return transcript ? [{ transcript, confidence: 0 }] : [];
}

async function azure(audio, lang) {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) return null;
  const url = `https://${region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${lang}&format=detailed&profanity=raw`;
  const r = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
      Accept: 'application/json',
    },
    body: audio,
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  const data = await r.json();
  if (data.RecognitionStatus === 'NoMatch' || data.RecognitionStatus === 'InitialSilenceTimeout') return [];
  if (data.RecognitionStatus !== 'Success') throw new Error(`status ${data.RecognitionStatus}`);
  const out = [];
  for (const n of data.NBest || []) {
    const transcript = (n.Display || n.Lexical || '').trim();
    if (transcript && !out.some((o) => o.transcript === transcript)) out.push({ transcript, confidence: n.Confidence || 0 });
  }
  if (!out.length && data.DisplayText) out.push({ transcript: data.DisplayText.trim(), confidence: 0 });
  return out;
}

// ---- rate limit
// Counts requests per visitor (per minute and per day) and for the whole site
// (per day) in Upstash Redis, so a script cannot drain the speech credits.
// Without Redis configured, or if Redis is down, requests are let through:
// the spending caps in the Sarvam and Azure dashboards are the last backstop.
const LIMITS = {
  minute: Number(process.env.RATE_PER_MINUTE) || 20,
  day: Number(process.env.RATE_PER_DAY) || 300,
  global: Number(process.env.RATE_GLOBAL_PER_DAY) || 5000,
};

async function withinLimits(req) {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return true;

  // Vercel sets these headers itself, so a client cannot fake its address.
  const ip = req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  // Only a hash of the address is stored, and every key expires.
  const who = createHash('sha256').update(`dhwani:${ip}`).digest('hex').slice(0, 24);
  const now = Date.now();
  const minute = Math.floor(now / 60000);
  const day = Math.floor(now / 86400000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2000);
  // Adds one to each counter; true if all are still within their limits.
  const count = async (keys) => {
    const commands = keys.flatMap(([key, ttl]) => [['INCR', key], ['EXPIRE', key, ttl, 'NX']]);
    const r = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const results = await r.json();
    return keys.every(([, , limit], i) => Number(results[i * 2]?.result) <= limit);
  };
  try {
    const visitorOk = await count([
      [`rl:m:${who}:${minute}`, 60, LIMITS.minute],
      [`rl:d:${who}:${day}`, 86400, LIMITS.day],
    ]);
    // A visitor already over their limit does not use up the site-wide budget.
    return visitorOk && (await count([[`rl:g:${day}`, 86400, LIMITS.global]]));
  } catch (err) {
    console.error('rate limit check failed, allowing request:', err.message);
    return true;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithTimeout(url, options) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
