// Which questions are hardest to answer by voice.
//
// When a form is finished, the app sends one anonymous count per question:
// was it asked, how many times did the voter have to say it, and did it end
// with a recognition problem (low confidence, not understood, every reading
// rejected). When the helper later corrects an answer that came by voice, that
// is counted too. No answers, names, numbers or audio are sent: only question
// ids and counts. The Insights page shows the totals, to choose which kinds of
// answer (names, places, numbers…) the speech models need more training on.

// Flags that mean the speech recognition struggled. "Skipped" and "don't know"
// are the voter's choice, not a recognition problem.
const TROUBLE = new Set(['low_confidence', 'not_understood', 'rejected', 'not_read_back']);

// Per question: n = 1 if asked, t = times the voter said the answer, x = 1 if
// it ended with a recognition problem, h = 1 if it needed help (said more than
// once, or a recognition problem).
export function formCounts(app, fields) {
  const counts = {};
  for (const f of fields) {
    const m = app.meta[f.id];
    if (!m || f.consent) continue;
    const x = (m.flags || []).some((c) => TROUBLE.has(c)) ? 1 : 0;
    counts[f.id] = { n: 1, t: m.tries || 0, x, h: x || (m.tries || 0) > 1 ? 1 : 0 };
  }
  return counts;
}

const post = (body) => fetch('api/stats', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  keepalive: true,
}).catch(() => {}); // counting must never get in the voter's way

export const reportForm = (app, fields) => post({ form: app.formId, lang: app.lang, fields: formCounts(app, fields) });
export const reportCorrection = (formId, fieldId) => post({ form: formId, corrected: fieldId });

// Totals from the server: { forms: { <formId>: { forms, fields: { <id>: { n, t, x, h, c } } } } },
// or null when there is no server (the app run from a plain file server).
export async function fetchTotals() {
  try {
    const r = await fetch('api/stats', { cache: 'no-store' });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

// The same totals, from the forms filled in this browser tab.
export function localTotals(apps, schemas) {
  const forms = {};
  for (const app of apps) {
    if (app.sample || app.status !== 'done' || !schemas[app.formId]) continue;
    const tot = (forms[app.formId] ||= { forms: 0, fields: {} });
    tot.forms++;
    for (const [id, c] of Object.entries(formCounts(app, schemas[app.formId].fields))) {
      const f = (tot.fields[id] ||= { n: 0, t: 0, x: 0, h: 0, c: 0 });
      f.n += c.n; f.t += c.t; f.x += c.x; f.h += c.h;
      if (app.meta[id]?.corrected) f.c++;
    }
  }
  return { forms };
}

// Kind of answer a question asks for, to group the totals.
export function answerKind(field) {
  if (field.type === 'yesno') return 'yesno';
  if (field.type === 'choice') return 'choice';
  if (['digits', 'day', 'month', 'year', 'number'].includes(field.type)) return 'number';
  if (/(^|_)(name|surname)$/.test(field.id) && field.id !== 'bank_name') return 'name';
  if (field.places || /village|town|taluk|district|post_office|street|house_no/.test(field.id)) return 'place';
  return 'other';
}

export const KIND_LABEL = {
  name: 'Names', place: 'Places and addresses', number: 'Numbers and dates', yesno: 'Yes / no', choice: 'Choices', other: 'Other text',
};
