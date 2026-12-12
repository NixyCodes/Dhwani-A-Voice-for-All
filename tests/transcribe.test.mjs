// The /api/transcribe route: which service's answer the app gets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const handler = createRequire(import.meta.url)('../api/transcribe.js');

for (const k of ['UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL', 'STT_DISABLED']) delete process.env[k];
process.env.SARVAM_API_KEY = 'test';
process.env.AZURE_SPEECH_KEY = 'test';
process.env.AZURE_SPEECH_REGION = 'centralindia';

const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(2000)]);

// Fake replies: Sarvam says `sarvam`, Azure says `azure` (null = request fails).
async function ask(lang, { sarvam, azure }, field) {
  globalThis.fetch = async (url) => {
    const said = String(url).includes('sarvam') ? sarvam : azure;
    if (said === null) return new Response('down', { status: 500 });
    if (String(url).includes('sarvam')) return Response.json({ transcript: said });
    return Response.json(said ? { RecognitionStatus: 'Success', NBest: [{ Display: said, Confidence: 0.9 }] }
      : { RecognitionStatus: 'NoMatch' });
  };
  const req = {
    method: 'POST', url: `/api/transcribe?lang=${lang}${field ? `&field=${field}` : ''}`, headers: { host: 'x' }, body: wav,
  };
  let body;
  const res = { setHeader() {}, end(s) { body = JSON.parse(s); } };
  await handler(req, res);
  return body;
}

test('Sarvam answers in the right script: used as is', async () => {
  const r = await ask('kn', { sarvam: 'ರಾಮಣ್ಣ', azure: 'ರಮಣ್ಣ' });
  assert.equal(r.provider, 'sarvam');
  assert.equal(r.alternatives[0].transcript, 'ರಾಮಣ್ಣ');
});

test('Sarvam writes a Kannada name in English letters: Azure is asked', async () => {
  const r = await ask('kn', { sarvam: 'Ramanna', azure: 'ರಾಮಣ್ಣ' });
  assert.equal(r.provider, 'azure');
  assert.equal(r.alternatives[0].transcript, 'ರಾಮಣ್ಣ');
});

test('Hindi too', async () => {
  const r = await ask('hi', { sarvam: 'Bara Bunki', azure: 'बाराबंकी' });
  assert.equal(r.alternatives[0].transcript, 'बाराबंकी');
});

test('Azure down or silent: Sarvam\'s English letters are still better than nothing', async () => {
  assert.equal((await ask('kn', { sarvam: 'Ramanna', azure: null })).alternatives[0].transcript, 'Ramanna');
  assert.equal((await ask('kn', { sarvam: 'Ramanna', azure: '' })).alternatives[0].transcript, 'Ramanna');
});

test('English answers and digits are never "wrong script"', async () => {
  assert.equal((await ask('en', { sarvam: 'Ramanna', azure: 'x' })).provider, 'sarvam');
  assert.equal((await ask('kn', { sarvam: '9876543210', azure: 'x' })).provider, 'sarvam');
});

// Field routing: each kind of answer goes first to the service that heard it best.
test('Names, places and addresses (text fields): Azure first', async () => {
  const r = await ask('kn', { sarvam: 'ರಮಣ್ಣ', azure: 'ರಾಮಣ್ಣ' }, 'text');
  assert.equal(r.provider, 'azure');
  assert.equal(r.alternatives[0].transcript, 'ರಾಮಣ್ಣ');
});

test('Numbers, dates, yes/no and choices: Sarvam first', async () => {
  for (const field of ['digits', 'day', 'month', 'year', 'yesno', 'choice']) {
    assert.equal((await ask('kn', { sarvam: '571401', azure: '57140' }, field)).provider, 'sarvam', field);
  }
});

test('Unknown or missing field type: Sarvam first, as before', async () => {
  assert.equal((await ask('hi', { sarvam: 'हाँ', azure: 'हा' }, 'bogus')).provider, 'sarvam');
  assert.equal((await ask('hi', { sarvam: 'हाँ', azure: 'हा' })).provider, 'sarvam');
});

test('Text field with Azure down or silent: Sarvam is the backup', async () => {
  assert.equal((await ask('kn', { sarvam: 'ರಾಮಣ್ಣ', azure: null }, 'text')).provider, 'sarvam');
  assert.equal((await ask('kn', { sarvam: 'ರಾಮಣ್ಣ', azure: '' }, 'text')).error, 'no-speech');
});
