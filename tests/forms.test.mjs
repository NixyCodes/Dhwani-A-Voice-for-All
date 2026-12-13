// Every form schema: questions in all three languages, a recorded clip for
// everything the app says, and print positions that point at real answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { parseChoice, verhoeffValid } from '../public/js/parse.js';

const PUBLIC = new URL('../public/', import.meta.url);
const LANGS = ['kn', 'hi', 'en'];
const ids = readdirSync(new URL('forms/', PUBLIC)).filter((d) => existsSync(new URL(`forms/${d}/schema.json`, PUBLIC)));
const schemas = ids.map((id) => JSON.parse(readFileSync(new URL(`forms/${id}/schema.json`, PUBLIC), 'utf8')));
const byId = Object.fromEntries(schemas.map((s) => [s.id, s]));

test('the app lists every form folder', () => {
  const app = readFileSync(new URL('js/app.js', PUBLIC), 'utf8');
  const listed = JSON.parse(app.match(/const FORMS = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  assert.deepEqual([...listed].sort(), [...ids].sort());
});

for (const s of schemas) {
  test(`${s.id}: folder name matches id, and the metadata the app shows is there`, () => {
    assert.ok(ids.includes(s.id));
    for (const key of ['short', 'fileName', 'applicantName', 'checklist']) assert.ok(s[key], key);
    for (const l of LANGS) assert.ok(s.title[l], `title.${l}`);
    if (s.welcome) for (const l of LANGS) assert.ok(s.welcome[l], `welcome.${l}`);
  });

  test(`${s.id}: every question, label and option is in Kannada, Hindi and English`, () => {
    for (const f of s.fields) {
      for (const l of LANGS) {
        assert.ok(f.q[l], `${f.id} q.${l}`);
        assert.ok(f.label[l], `${f.id} label.${l}`);
        for (const o of f.options || []) assert.ok(o.label[l], `${f.id}.${o.value} label.${l}`);
      }
      if (f.type === 'digits') assert.ok(f.length || (f.minLength && f.maxLength), `${f.id} needs a length`);
      if (f.when) assert.ok(s.fields.some((g) => g.id === f.when.field), `${f.id} when`);
      if (f.differentFrom) assert.ok(s.fields.some((g) => g.id === f.differentFrom), `${f.id} differentFrom`);
    }
    assert.equal(s.fields[0].consent, true, 'consent comes first');
  });

  test(`${s.id}: every spoken clip has been recorded (run tools/generate_audio.py)`, () => {
    const prefix = s.audioPrefix || '';
    const clips = [];
    if (s.welcome) clips.push(`${prefix}welcome`);
    for (const f of s.fields) {
      clips.push(f.clip || `${prefix}q_${f.id}`);
      for (const o of f.options || []) clips.push(`${prefix}opt_${f.id}_${o.value}`);
    }
    for (const l of LANGS) {
      const missing = clips.filter((c) => !existsSync(new URL(`audio/${l}/${c}.mp3`, PUBLIC)));
      assert.deepEqual(missing, [], `missing in audio/${l}`);
    }
  });

  test(`${s.id}: a reused clip asks exactly the same question`, () => {
    for (const f of s.fields.filter((x) => x.clip)) {
      const owner = schemas.find((o) => !o.audioPrefix && o.fields.some((g) => `q_${g.id}` === f.clip));
      assert.ok(owner, `${f.id}: no form records ${f.clip}`);
      const original = owner.fields.find((g) => `q_${g.id}` === f.clip);
      assert.deepEqual(f.q, original.q, `${f.id} differs from ${owner.id}.${original.id}`);
    }
  });

  test(`${s.id}: the demo sample answers every question with a valid value`, () => {
    assert.ok(s.sample, 'add a "sample" for the helper desk demo');
    const a = s.sample.answers;
    for (const f of s.fields) {
      const applies = !f.when || (f.when.filled ? Boolean(a[f.when.field]) : a[f.when.field] === f.when.equals);
      if (!applies) continue;
      const v = a[f.id];
      assert.ok(v !== undefined && v !== null, `${f.id} missing`);
      if (f.type === 'choice') assert.ok(f.options.some((o) => o.value === v), `${f.id}: ${v}`);
      if (f.type === 'yesno') assert.ok(['yes', 'no'].includes(v), f.id);
      if (f.type === 'digits') {
        assert.ok(f.length ? v.length === f.length : v.length >= f.minLength && v.length <= f.maxLength, `${f.id} length`);
        if (f.validate === 'aadhaar') assert.ok(verhoeffValid(v), `${f.id} checksum`);
        if (f.validate === 'mobile') assert.match(v, /^[6-9]\d{9}$/);
      }
    }
    for (const id of Object.keys(a)) assert.ok(s.fields.some((f) => f.id === id), `unknown answer ${id}`);
  });

  test(`${s.id}: print positions point at real answers and stay on the page`, () => {
    const answers = new Set([...s.fields.map((f) => f.id), ...s.helperFields.map((h) => h.id)]);
    for (const [name, ed] of Object.entries(s.editions)) {
      const { width, height, images } = ed.page;
      for (const img of images) assert.ok(existsSync(new URL(`forms/${s.id}/${img}`, PUBLIC)), `${name}: ${img}`);
      for (const e of ed.layout) {
        const where = `${name} p${e.page} ${e.from}`;
        assert.ok(e.from.startsWith('@') || answers.has(e.from), `${where}: unknown answer`);
        assert.ok(e.page >= 1 && e.page <= images.length, `${where}: page`);
        const boxes = e.rows ? e.rows.flatMap((r) => [[r.x[0], r.y[0], r.x.at(-1), r.y[1]]]) : [e.box];
        for (const [x0, y0, x1, y1] of boxes) {
          assert.ok(x0 >= 0 && y0 >= 0 && x1 <= width && y1 <= height && x0 < x1 && y0 < y1, `${where}: box off the page`);
        }
        if (e.kind === 'tick' || e.kind === 'circle') {
          const f = s.fields.find((g) => g.id === e.from);
          const allowed = f.type === 'yesno' ? ['yes', 'no'] : f.options.map((o) => o.value);
          assert.ok(allowed.includes(e.equals), `${where}: ${e.equals} is not an answer`);
        }
      }
    }
  });
}

test('Gruha Lakshmi: category is understood in all three languages', () => {
  const { options } = byId.gruhalakshmi.fields.find((f) => f.id === 'category');
  const heard = {
    'ಪರಿಶಿಷ್ಟ ಜಾತಿ': 'sc', 'ಎಸ್ ಟಿ': 'st', 'ಹಿಂದುಳಿದ ವರ್ಗ': 'obc', 'ಇತರೆ': 'others',
    'अनुसूचित जाति': 'sc', 'अनुसूचित जनजाति': 'st', 'पिछड़ा वर्ग': 'obc', 'सामान्य': 'others',
    'Scheduled Caste': 'sc', 'ST': 'st', 'other backward class': 'obc', 'general': 'others', 'O B C': 'obc',
  };
  for (const [text, value] of Object.entries(heard)) assert.equal(parseChoice(text, options), value, text);
});
