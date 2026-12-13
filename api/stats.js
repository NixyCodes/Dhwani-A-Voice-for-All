// Anonymous counts of which questions are hardest to answer by voice
// (see public/js/stats.js). Stored in the same Upstash Redis as the rate limit.
//
// POST /api/stats  { form, lang, fields: { <questionId>: { n, t, x, h } } }   a finished form
// POST /api/stats  { form, corrected: <questionId> }                      the helper fixed a voice answer
// GET  /api/stats  -> { forms: { <formId>: { forms, langs, fields: { <id>: { n, t, x, h, c } } } } }
//
// Only question ids and small numbers are accepted: no answers, names or audio.

const { createHash } = require('node:crypto');

const FORMS = ['form6', 'gruhalakshmi', 'form8'];
const LANGS = ['kn', 'hi', 'en'];
const ID = /^[a-z0-9_]{1,40}$/;
const PER_DAY = 300; // posts per visitor per day

module.exports = async function handler(req, res) {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return send(res, 503, { error: 'unavailable' });
  const redis = async (commands) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    try {
      const r = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(commands),
        signal: ctrl.signal,
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    if (req.method === 'GET') {
      const results = await redis(FORMS.map((f) => ['HGETALL', `st:${f}`]));
      const forms = {};
      FORMS.forEach((f, i) => { forms[f] = unpack(results[i]?.result || []); });
      return send(res, 200, { forms });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'bad-request' });

    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'bad-request' });
    const body = typeof req.body === 'object' && req.body ? req.body : JSON.parse(req.body || '{}');
    const commands = toCommands(body);
    if (!commands) return send(res, 400, { error: 'bad-request' });

    const ip = req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
    const who = createHash('sha256').update(`dhwani:${ip}`).digest('hex').slice(0, 24);
    const limitKey = `st:lim:${who}:${Math.floor(Date.now() / 86400000)}`;
    const [count] = await redis([['INCR', limitKey], ['EXPIRE', limitKey, 86400, 'NX']]);
    if (Number(count?.result) > PER_DAY) return send(res, 429, { error: 'rate-limited' });

    await redis(commands);
    return send(res, 200, { ok: true });
  } catch (err) {
    console.error('stats failed:', err.message);
    return send(res, 500, { error: 'unavailable' });
  }
};

// The Redis commands for one post, or null if the post is not valid.
function toCommands(body) {
  if (!body || !FORMS.includes(body.form)) return null;
  const key = `st:${body.form}`;
  if (body.corrected !== undefined) {
    return ID.test(String(body.corrected)) ? [['HINCRBY', key, `${body.corrected}:c`, 1]] : null;
  }
  if (!LANGS.includes(body.lang) || !body.fields || typeof body.fields !== 'object') return null;
  const entries = Object.entries(body.fields);
  if (!entries.length || entries.length > 60) return null;
  const commands = [['HINCRBY', key, '_forms', 1], ['HINCRBY', key, `_lang:${body.lang}`, 1]];
  for (const [id, c] of entries) {
    if (!ID.test(id) || !c || typeof c !== 'object') return null;
    const tries = Math.min(Math.max(Math.trunc(Number(c.t) || 0), 0), 10);
    commands.push(['HINCRBY', key, `${id}:n`, 1], ['HINCRBY', key, `${id}:t`, tries]);
    if (c.x) commands.push(['HINCRBY', key, `${id}:x`, 1]);
    if (c.h) commands.push(['HINCRBY', key, `${id}:h`, 1]);
  }
  return commands;
}

// HGETALL's flat [field, value, …] list into { forms, langs, fields: { id: { n, t, x, h, c } } }.
function unpack(flat) {
  const out = { forms: 0, langs: {}, fields: {} };
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const [name, value] = [flat[i], Number(flat[i + 1]) || 0];
    if (name === '_forms') out.forms = value;
    else if (name.startsWith('_lang:')) out.langs[name.slice(6)] = value;
    else {
      const [id, k] = name.split(':');
      if (!ID.test(id) || !['n', 't', 'x', 'h', 'c'].includes(k)) continue;
      (out.fields[id] ||= { n: 0, t: 0, x: 0, h: 0, c: 0 })[k] = value;
    }
  }
  return out;
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

module.exports.toCommands = toCommands;
module.exports.unpack = unpack;
