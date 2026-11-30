// POST /api/transcribe?lang=kn|hi|en   body: 16 kHz mono 16-bit WAV
// Turns one spoken answer into text. Sarvam AI is tried first; Microsoft Azure
// is used only when Sarvam fails or is too slow. The audio is passed straight
// through and never stored.
//
// Replies { alternatives: [{ transcript, confidence }], provider } or
// { error: 'no-speech' | 'bad-request' | 'unavailable' }.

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

  let audio;
  try {
    audio = await readBody(req);
  } catch {
    return send(res, 413, { error: 'bad-request' });
  }
  if (audio.length > MAX_BYTES) return send(res, 413, { error: 'bad-request' });
  if (audio.length < 1000 || audio.toString('ascii', 0, 4) !== 'RIFF') return send(res, 400, { error: 'bad-request' });

  const providers = [
    ['sarvam', sarvam],
    ['azure', azure],
  ];
  for (const [name, recognise] of providers) {
    try {
      const alternatives = await recognise(audio, lang);
      if (!alternatives) continue; // provider not configured
      if (!alternatives.length) return send(res, 200, { error: 'no-speech', provider: name });
      return send(res, 200, { alternatives, provider: name });
    } catch (err) {
      console.error(`${name} failed:`, err.message);
    }
  }
  return send(res, 502, { error: 'unavailable' });
};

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
