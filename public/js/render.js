// Draw an application onto the official blank form.
// Each page is the form's own page image; answers are placed on top at the
// positions listed in the edition's layout (PDF points), so the printout is
// the official form filled in. Each edition is the same form printed in a
// different language (schema.editions), with its own page images and boxes.

import { splitAksharas, toLatinBlock, toStateScript } from './script.js';
import { fieldApplies, matches } from './when.js';

const pad2 = (n) => String(n).padStart(2, '0');

export function todayString() {
  const d = new Date();
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

// Age in whole years and months on 1 January of this year (the 2018 form asks for it).
function ageOnJan1(a) {
  if (!a.dob_day || !a.dob_month || !a.dob_year) return null;
  const year = new Date().getFullYear();
  let months = (year - a.dob_year) * 12 - (a.dob_month - 1);
  if (a.dob_day > 1) months -= 1;
  if (months < 0) return null;
  return { years: Math.floor(months / 12), months: months % 12 };
}

// Write free text in the lettering chosen for the form fields:
// 'kn' Kannada, 'deva' Devanagari, 'latin' English block letters.
export function inScript(text, script, latinOverride) {
  if (!text) return '';
  if (script === 'latin') return latinOverride ?? toLatinBlock(text);
  return toStateScript(text, script);
}

// Option labels are written in the language of the form's lettering.
const SCRIPT_LANG = { kn: 'kn', deva: 'hi', latin: 'en' };

// Form 8's "correct particulars": the new value of whatever is being corrected,
// built from the answers to the follow-up questions.
function correctionText(app, schema, script) {
  const a = app.answers;
  const text = (id) => (a[id] ? inScript(String(a[id]), script, app.overrides?.[`${id}@latin`]) : '');
  const label = (id) => {
    const option = schema.fields.find((f) => f.id === id)?.options?.find((o) => o.value === a[id]);
    if (!option) return '';
    const name = option.label[SCRIPT_LANG[script]] || option.label.en;
    return script === 'latin' ? name.toUpperCase() : name;
  };
  const item = schema.fields.find((f) => f.id === 'correct_item');
  if (!item || !fieldApplies(item, schema.fields, a)) return '';
  switch (a.correct_item) {
    case 'name': return text('correct_name');
    case 'gender': return label('gender');
    case 'dob': return a.dob_day && a.dob_month && a.dob_year ? `${pad2(a.dob_day)}/${pad2(a.dob_month)}/${a.dob_year}` : '';
    case 'relation_type':
    case 'relation_name': return [label('relation_type'), text('relative_name')].filter(Boolean).join(': ');
    case 'address': {
      const parts = ['house_no', 'street', 'town_village', 'post_office', 'taluk', 'district'].map(text).filter(Boolean);
      return [parts.join(', '), a.pin].filter(Boolean).join(' ');
    }
    case 'mobile': return a.mobile || '';
    default: return '';
  }
}

// The value one layout entry should show, as a string.
export function layoutValue(entry, app, schema, script = schema.state.script) {
  const a = app.answers;
  const age = ageOnJan1(a);
  if (entry.from === '@state') return inScript(schema.state.name, script);
  if (entry.from === '@today') return todayString();
  if (entry.from === '@jan_year') return String(new Date().getFullYear());
  if (entry.from === '@age_years') return age ? pad2(age.years) : '';
  if (entry.from === '@age_months') return age ? pad2(age.months) : '';
  if (entry.from === '@dob_dd') return a.dob_day ? pad2(a.dob_day) : '';
  if (entry.from === '@dob_mm') return a.dob_month ? pad2(a.dob_month) : '';
  if (entry.from === '@dob_yyyy') return a.dob_year ? String(a.dob_year) : '';
  if (entry.from === '@fullname') {
    const parts = ['name', 'surname'].filter((f) => a[f]);
    if (script === 'latin') return parts.map((f) => app.overrides?.[`${f}@latin`] ?? toLatinBlock(String(a[f]))).join(' ');
    return inScript(parts.map((f) => a[f]).join(' '), script);
  }
  if (entry.from === '@correction') return correctionText(app, schema, script);
  if (entry.from === '@dob') {
    const day = a.dob_day ? pad2(a.dob_day) : '  ';
    const month = a.dob_month ? pad2(a.dob_month) : '  ';
    const year = a.dob_year ? String(a.dob_year) : '    ';
    return [...day, '/', ...month, '/', ...year];
  }
  const raw = a[entry.from];
  if (raw === undefined || raw === null || raw === '') return '';
  // A label written before the value, such as "A/c No: ".
  if (entry.prefix) return entry.prefix + layoutValue({ ...entry, prefix: undefined }, app, schema, script);
  // Long numbers in groups of four, as printed on Aadhaar cards.
  if (entry.format === 'group4') return String(raw).replace(/(\d{4})(?=\d)/g, '$1 ');
  if (entry.transform === 'latin') return app.overrides?.[`${entry.from}@latin`] ?? toLatinBlock(String(raw));
  if (entry.transform === 'native') return inScript(String(raw), script, app.overrides?.[`${entry.from}@latin`]);
  return String(raw);
}

// Split a value into one piece per box. Spaces leave one empty box.
function boxPieces(value) {
  if (Array.isArray(value)) return value.map((c) => (c === ' ' ? '' : c));
  return splitAksharas(value.replace(/\s+/g, ' ').trim()).map((c) => (c === ' ' ? '' : c));
}

function place(el, [x0, y0, x1, y1], { width, height }) {
  el.style.left = `${(x0 / width) * 100}%`;
  el.style.top = `${(y0 / height) * 100}%`;
  el.style.width = `${((x1 - x0) / width) * 100}%`;
  el.style.height = `${((y1 - y0) / height) * 100}%`;
  // font size in container-width units so it scales on screen and in print
  el.style.fontSize = `${(((y1 - y0) * 0.78) / width) * 100}cqw`;
}

function drawEntry(layer, entry, app, schema, flagged, size, script) {
  const make = (box, text, cls) => {
    const el = document.createElement('div');
    el.className = `ov ${cls}`;
    el.dataset.field = entry.from;
    const flag = flagged.has(entry.from) || (entry.from.startsWith('@dob') && flagged.has('@dob'))
      || (entry.flagWith || []).some((f) => flagged.has(f));
    if (flag) el.classList.add('flagged');
    place(el, box, size);
    el.textContent = text;
    layer.append(el);
    return el;
  };

  // drawn only for some answers, such as the new address only when shifting
  if (!matches(entry.when, app.answers)) return { overflow: false };
  // an answer left over from a question that no longer applies is not printed
  const field = schema.fields.find((f) => f.id === entry.from);
  if (field && !fieldApplies(field, schema.fields, app.answers)) return { overflow: false };
  if (entry.kind === 'tick') {
    if (app.answers[entry.from] === entry.equals) make(entry.box, '✓', 'ov-tick');
    return { overflow: false };
  }
  // A ring around the printed answer, for forms that say "YES / NO".
  if (entry.kind === 'circle') {
    if (app.answers[entry.from] === entry.equals) make(entry.box, '', 'ov-circle');
    return { overflow: false };
  }
  const value = layoutValue(entry, app, schema, script);
  if (entry.kind === 'text') {
    if (value) make(entry.box, value, `ov-text fit${entry.align === 'center' ? ' center' : ''}`);
    return { overflow: false };
  }
  // boxes: fill row after row, one akshara or letter per box
  const pieces = boxPieces(value);
  if (!pieces.some((p) => p && p !== '/')) return { overflow: false };
  let i = 0;
  for (const row of entry.rows) {
    for (let b = 0; b + 1 < row.x.length; b++, i++) {
      const piece = pieces[i] ?? '';
      if (!piece && !entry.cover) continue;
      make([row.x[b] + 0.8, row.y[0] + 0.8, row.x[b + 1] - 0.8, row.y[1] - 0.8], piece, `ov-box${entry.cover ? ' cover' : ''}`);
    }
  }
  return { overflow: i < pieces.length };
}

// Shrink long text so it stays inside its box.
function fitText(root) {
  for (const el of root.querySelectorAll('.fit')) {
    let size = parseFloat(el.style.fontSize);
    while (el.scrollWidth > el.clientWidth + 1 && size > 0.6) {
      size *= 0.92;
      el.style.fontSize = `${size}cqw`;
    }
  }
}

// Renders all pages into `container`. Returns the ids of fields that did not fit.
export function renderForm(container, schema, app, { flagged = new Set(), edition = 'en', script } = {}) {
  container.innerHTML = '';
  const overflow = new Set();
  const ed = schema.editions[edition] || schema.editions.en || Object.values(schema.editions)[0];
  const { page: size, layout } = ed;
  script ||= ed.script || schema.state.script;
  size.images.forEach((image, index) => {
    const page = document.createElement('div');
    page.className = 'form-page';
    page.style.aspectRatio = `${size.width} / ${size.height}`;
    const img = document.createElement('img');
    img.src = `forms/${schema.id}/${image}`;
    img.alt = `${schema.id} page ${index + 1}`;
    page.append(img);
    const layer = document.createElement('div');
    layer.className = 'form-layer';
    page.append(layer);
    for (const entry of layout.filter((e) => e.page === index + 1)) {
      if (drawEntry(layer, entry, app, schema, flagged, size, script).overflow) overflow.add(entry.from);
    }
    container.append(page);
  });
  requestAnimationFrame(() => fitText(container));
  return overflow;
}
