import { Voice, canListen, checkServer } from './speech.js';
import {
  cleanText, parseChoice, parseCommand, parseDigits, parseMonth, parseNumber, parseYesNo, saysNone, saysUnknown, verhoeffValid,
} from './parse.js';
import { icon } from './icons.js';
import { renderForm } from './render.js';
import { makeFormPdf, shareOrDownload } from './share.js';
import { splitAksharas, toLatinBlock } from './script.js';
import { matchPlace } from './places.js';
import { fieldApplies, matches } from './when.js';
import * as store from './store.js';
import { KIND_LABEL, answerKind, fetchTotals, localTotals, reportCorrection, reportForm } from './stats.js';

// Forms the app can fill. Each has public/forms/<id>/schema.json.
const FORMS = ['form6', 'gruhalakshmi', 'form8'];
const DEFAULT_FORM = 'form6';
const LANGS = [
  { code: 'kn', name: 'ಕನ್ನಡ', sub: 'Kannada' },
  { code: 'hi', name: 'हिन्दी', sub: 'Hindi' },
  { code: 'en', name: 'English', sub: 'English' },
];

// Short on-screen words. The voter does not need to read them: every step is
// also spoken, and every button has a picture.
const UI = {
  kn: { yes: 'ಹೌದು', no: 'ಇಲ್ಲ', repeat: 'ಮತ್ತೆ ಕೇಳಿ', type: 'ಟೈಪ್', skip: 'ಬಿಡಿ', stop: 'ನಿಲ್ಲಿಸಿ', ok: 'ಸರಿ', speak: 'ಮಾತನಾಡಿ', listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ… ಮುಗಿದ ನಂತರ ಮೈಕ್ ಒತ್ತಿ', done: 'ಅರ್ಜಿ ಸಿದ್ಧವಾಗಿದೆ', show: 'ಇದನ್ನು ಸಹಾಯಕರಿಗೆ ತೋರಿಸಿ', next: 'ಮುಂದೆ', back: 'ಹಿಂದೆ' },
  hi: { yes: 'हाँ', no: 'नहीं', repeat: 'फिर सुनें', type: 'टाइप', skip: 'छोड़ें', stop: 'रोकें', ok: 'ठीक', speak: 'बोलिए', listening: 'सुन रही हूँ… बोलने के बाद माइक दबाएँ', done: 'फ़ॉर्म तैयार है', show: 'इसे सहायक को दिखाइए', next: 'आगे', back: 'वापस' },
  en: { yes: 'Yes', no: 'No', repeat: 'Repeat', type: 'Type', skip: 'Skip', stop: 'Stop', ok: 'OK', speak: 'Speak', listening: 'Listening… tap the mic when done', done: 'Form is ready', show: 'Show this to the helper', next: 'Next', back: 'Go back' },
};

// Notes for the helper about answers that need a second look.
const FLAG_TEXT = {
  skipped: 'Skipped — please fill in',
  unknown: 'Voter did not know — fill from documents',
  not_understood: 'Not understood after 3 tries',
  rejected: 'Voter rejected every reading — please check',
  not_read_back: 'Could not be read aloud on this device — confirm with voter',
  low_confidence: 'Low recognition confidence — check spelling',
  missing: 'Required — please fill in',
  invalid_date: 'Date of birth is not a real date',
  age_under_17: 'Under 17 — not yet eligible',
  age_17: 'Age 17 — advance application (turns 18 soon)',
  age_check: 'Age over 110 — please check',
  pin_other_state: 'PIN code is outside Karnataka — please check',
  since_check: 'Year is before birth or in the future — please check',
  overflow: 'Too long for the boxes — shorten it',
  tax_payer: 'Income tax or GST payers are not eligible for Gruha Lakshmi — please check',
  same_aadhaar: 'Same number as the head of the family — please check',
  fir_needed: 'Lost card: attach a copy of the police report (FIR)',
  proof_other: 'Write the name of the address proof on the "Any other" line',
};

const $ = (sel, root = document) => root.querySelector(sel);
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v !== undefined && v !== null) node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) node.append(c);
  return node;
}

const voice = new Voice();
const S = { schemas: {}, schema: null, prompts: null, flowRunning: false, flowId: 0 };

// Make `id` the form every view and check works on.
function useForm(id) {
  S.schema = S.schemas[id] || S.schemas[DEFAULT_FORM];
  return S.schema;
}

// The form picked on the home screen, kept for the next person in this tab.
function chosenForm() {
  const id = sessionStorage.getItem('dhwani.form');
  return FORMS.includes(id) ? id : DEFAULT_FORM;
}
function chooseForm(id) {
  try { sessionStorage.setItem('dhwani.form', id); } catch { /* storage blocked */ }
}
const view = () => $('#view');

// ---------------------------------------------------------------- voice flow

// A step waits for the voice (a clip, a reading, listening) or for a tap,
// whichever comes first. Any tap stops what the app is saying or hearing.
const ABORT = Symbol('abort');
let uiWaiter = null;
let queuedUi = null;
const never = new Promise(() => {});

function emit(ev) {
  if (uiWaiter) {
    const w = uiWaiter;
    uiWaiter = null;
    w(ev);
  } else {
    queuedUi = ev;
  }
  voice.stop();
}

async function step(promise) {
  if (queuedUi) {
    const ev = queuedUi;
    queuedUi = null;
    voice.stop(); // cancel whatever `promise` just started
    if (ev.type === 'abort') throw ABORT;
    return ev;
  }
  const ui = new Promise((resolve) => { uiWaiter = resolve; });
  const res = await Promise.race([promise.then((v) => ({ type: 'voice', v })), ui]);
  uiWaiter = null;
  if (res.type === 'abort') throw ABORT;
  return res;
}

const say = (id) => voice.playClip(id, S.prompts[voice.lang][id]);

// Recorded clips of the current form. Form 6's clips have no prefix; other
// forms add theirs, so two forms can ask differently worded questions with the
// same field id. A field may reuse another form's clip of the same question.
const prefix = () => S.schema.audioPrefix || '';
const questionClip = (field) => field.clip || `${prefix()}q_${field.id}`;
const optionClip = (field, value) => `${prefix()}opt_${field.id}_${value}`;
const sayWelcome = () => (S.schema.welcome
  ? voice.playClip(`${prefix()}welcome`, S.schema.welcome[voice.lang])
  : say('welcome'));
const lang = () => voice.lang;
const t = (key) => UI[lang()][key];

// Does this question apply, given the answers so far? (see when.js)
function applies(field, app) {
  return fieldApplies(field, S.schema.fields, app.answers);
}

function fieldsFor(app) {
  return S.schema.fields.filter((f) => applies(f, app));
}

function applicantName(app) {
  return (S.schema.applicantName || ['name', 'surname']).map((f) => app.answers[f]).filter(Boolean).join(' ');
}

function displayValue(field, value) {
  if (value === null || value === undefined) return '—';
  if (value === '') return S.prompts[lang()].nothing;
  if (field.type === 'choice') {
    const opt = field.options.find((o) => o.value === value);
    return opt ? opt.label[lang()] : value;
  }
  if (field.type === 'yesno') return value === 'yes' ? t('yes') : t('no');
  if (field.type === 'month') return S.prompts[lang()][`month_${value}`];
  if (field.type === 'digits') return String(value).replace(/(\d{4})(?=\d)/g, '$1 ');
  return String(value);
}

function validDigits(field, d) {
  if (field.length ? d.length !== field.length : d.length < field.minLength || d.length > field.maxLength) return false;
  if (field.validate === 'mobile') return /^[6-9]\d{9}$/.test(d);
  if (field.validate === 'aadhaar') return /^[2-9]\d{11}$/.test(d) && verhoeffValid(d);
  if (field.validate === 'pin') return /^[1-9]\d{5}$/.test(d);
  return true;
}

// Turn the recogniser's alternatives into candidate values, best first.
// Typed answers keep the voter's own spelling; spoken place names are matched
// to the official list of districts and taluks (the heard words stay as the
// next choice, so a village with a similar name is never forced to change).
function interpret(field, alternatives, { typed = false } = {}) {
  const result = { candidates: [], unknown: false, invalid: false };
  const year = new Date().getFullYear();
  alternatives.forEach((alt, i) => {
    const text = alt.transcript;
    if (i === 0 && field.allowUnknown && saysUnknown(text)) result.unknown = true;
    let value = null;
    if (field.optional && saysNone(text)) value = '';
    else if (field.type === 'text') {
      value = cleanText(text) || null;
      const official = value && field.places && !typed ? matchPlace(value, field.places, lang()) : null;
      if (official && official !== value && !result.candidates.some((c) => c.value === official)) {
        result.candidates.push({ value: official, heard: text, confidence: alt.confidence, matched: true });
      }
    } else if (field.type === 'yesno') value = parseYesNo(text);
    else if (field.type === 'choice') value = parseChoice(text, field.options);
    else if (field.type === 'month') value = parseMonth(text);
    else if (field.type === 'day') {
      const n = parseNumber(text);
      value = n >= 1 && n <= 31 ? n : null;
    } else if (field.type === 'year') {
      const n = parseNumber(text, { year: true });
      value = n >= 1900 && n <= year ? n : null;
    } else if (field.type === 'digits') {
      const d = parseDigits(text);
      if (d && !validDigits(field, d)) result.invalid = true;
      value = validDigits(field, d) ? d : null;
    }
    if (value !== null && !result.candidates.some((c) => c.value === value)) {
      result.candidates.push({ value, heard: text, confidence: alt.confidence });
    }
  });
  return result;
}

function readBack(field, value) {
  if (value === '') return voice.playClip('nothing');
  if (field.type === 'digits' || field.type === 'day' || field.type === 'year') {
    return voice.playClips([...String(value)].map((d) => `digit_${d}`));
  }
  if (field.type === 'month') return voice.playClip(`month_${value}`);
  if (field.type === 'choice') return voice.playClip(optionClip(field, value), displayValue(field, value));
  if (field.type === 'yesno') return voice.playClip(value);
  return voice.speakText(value);
}

// A tap or typed answer, used directly without a spoken read-back.
function uiAnswer(ev, field) {
  if (ev.type === 'pick') return { value: ev.value, source: 'tap', flags: [] };
  if (ev.type === 'skip') return { value: null, source: 'skip', flags: ['skipped'] };
  if (ev.type === 'typed') {
    const parsed = interpret(field, [{ transcript: ev.text, confidence: 1 }], { typed: true });
    if (parsed.candidates.length) return { value: parsed.candidates[0].value, source: 'typed', flags: [] };
    shake($('.typer input'));
  }
  return null;
}

// "Repeat", "type", "skip" said aloud work like the three buttons.
function spokenCommand(heard) {
  const alts = heard.alternatives || [];
  return alts.slice(0, 2).map((a) => parseCommand(a.transcript)).find(Boolean) || null;
}

// The voter said "type": open the keyboard and wait for a typed answer or a tap.
async function waitForTyping() {
  setMic('idle');
  showTyper(true);
  return step(never);
}

// Seconds of silence that end an answer: longer for numbers, said digit by digit.
const pauseFor = (field) => (field?.type === 'digits' ? 2200 : 1400);

async function confirm(field, cand, isAlternative) {
  showConfirm(field, cand.value);
  const flags = [];
  const fromUi = (r) => {
    if (r.type === 'yes' || r.type === 'no') return { answer: r.type, flags };
    if (r.type === 'repeat' || r.type === 'listen') return { answer: 'repeat' };
    const outcome = uiAnswer(r, field);
    return outcome ? { answer: 'direct', outcome } : { answer: 'repeat' };
  };

  setMic('speaking');
  let r = await step(say(isAlternative ? 'did_you_say' : 'you_said'));
  if (r.type !== 'voice') return fromUi(r);
  r = await step(readBack(field, cand.value));
  if (r.type !== 'voice') return fromUi(r);
  if (r.v.spoken === false) flags.push('not_read_back');
  r = await step(say('is_correct'));
  if (r.type !== 'voice') return fromUi(r);

  for (let tries = 0; tries < 2; tries++) {
    setMic('listening');
    r = await step(voice.listen({ onInterim: showHeard, field: 'yesno' }));
    setMic('idle');
    if (r.type !== 'voice') return fromUi(r);
    const cmd = spokenCommand(r.v);
    if (cmd === 'repeat') return { answer: 'repeat' };
    if (cmd === 'skip') return { answer: 'direct', outcome: { value: null, source: 'skip', flags: ['skipped'] } };
    if (cmd === 'type') return fromUi(await waitForTyping());
    const yn = (r.v.alternatives || []).map((a) => parseYesNo(a.transcript)).find(Boolean);
    if (yn) return { answer: yn, flags };
    if (r.v.error === 'not-allowed' || r.v.error === 'unsupported') break;
    if (tries === 0) {
      setMic('speaking');
      r = await step(say('use_buttons'));
      if (r.type !== 'voice') return fromUi(r);
    }
  }
  setMic('idle');
  return fromUi(await step(never));
}

// How many times the voter has said the current answer (for stats.js).
let tries = 0;

async function askField(field) {
  renderQuestion(field);
  tries = 0;
  for (let attempt = 1; ; attempt++) {
    clearHeard();
    setMic('speaking');
    let r = await step(voice.playClip(questionClip(field), field.q[lang()]));
    if (r.type !== 'voice' && r.type !== 'listen') {
      if (r.type === 'repeat') continue;
      const o = uiAnswer(r, field);
      if (o) return o;
      continue;
    }

    if (!canListen || micBlocked) {
      setMic('idle');
      r = await step(never);
    } else {
      setMic('listening');
      tries++;
      r = await step(voice.listen({ onInterim: showHeard, pause: pauseFor(field), field: field.type }));
      setMic('idle');
    }
    if (r.type !== 'voice') {
      const o = uiAnswer(r, field);
      if (o) return o;
      continue;
    }
    const heard = r.v;
    if (heard.cancelled) continue;
    if (heard.error === 'not-allowed' || heard.error === 'service-not-allowed') {
      micBlocked = true;
      showNotice('Microphone is blocked. Allow it in the address bar, or type / tap the answers.');
      showTyper(true);
      attempt--;
      continue;
    }
    if (heard.error === 'network') {
      showNotice('Speech recognition needs an internet connection. Type or tap the answers until it is back.');
      showTyper(true);
    }
    if (heard.error) {
      if (attempt >= 3) {
        await step(say('skipped'));
        return { value: null, source: 'skip', flags: ['not_understood'] };
      }
      r = await step(say(heard.error === 'no-speech' ? 'no_speech' : 'sorry'));
      continue;
    }

    showHeard(heard.alternatives[0].transcript);
    const cmd = spokenCommand(heard);
    if (cmd === 'repeat') { attempt--; continue; }
    if (cmd === 'skip') return { value: null, source: 'skip', flags: ['skipped'] };
    if (cmd === 'type') {
      const o = uiAnswer(await waitForTyping(), field);
      if (o) return o;
      attempt--;
      continue;
    }
    const parsed = interpret(field, heard.alternatives);
    if (parsed.unknown) {
      await step(say('skipped'));
      return { value: null, source: 'voice', flags: ['unknown'], heard: heard.alternatives[0].transcript };
    }
    if (!parsed.candidates.length) {
      if (attempt >= 3) {
        await step(say('skipped'));
        return { value: null, source: 'skip', flags: ['not_understood'], heard: heard.alternatives[0].transcript };
      }
      await step(say(parsed.invalid ? 'not_valid' : 'sorry'));
      if (field.type === 'digits') await step(say('digits_hint'));
      continue;
    }
    if (field.type === 'yesno') {
      const c = parsed.candidates[0];
      return { value: c.value, source: 'voice', flags: [], heard: c.heard, confidence: c.confidence };
    }

    let again = false;
    for (const [i, cand] of parsed.candidates.entries()) {
      const c = await confirm(field, cand, i > 0);
      if (c.answer === 'yes') {
        const flags = [...c.flags];
        if (cand.confidence > 0 && cand.confidence < 0.6) flags.push('low_confidence');
        return { value: cand.value, source: 'voice', flags, heard: cand.heard, confidence: cand.confidence };
      }
      if (c.answer === 'direct') return c.outcome;
      if (c.answer === 'repeat') { again = true; break; }
    }
    if (again) continue;
    if (attempt >= 3) {
      await step(say('skipped'));
      return { value: null, source: 'skip', flags: ['rejected'] };
    }
    await step(say('say_again'));
  }
}

let micBlocked = false;

// Ask the service worker to keep this language's audio and form pages on the
// phone, so the next form opens even without a signal. Skipped in data-saver mode.
function keepOffline(lang) {
  if (!('serviceWorker' in navigator) || navigator.connection?.saveData) return;
  navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type: 'warm', lang })).catch(() => {});
}

async function runFlow(formId, langCode) {
  useForm(formId);
  voice.setLang(langCode);
  checkServer();
  keepOffline(langCode);
  const app = store.newApplication(S.schema.id, langCode);
  const flowId = ++S.flowId;
  S.flowRunning = true;
  queuedUi = null;
  renderFillView();
  try {
    showIntro();
    setMic('speaking');
    // The welcome goes on to the first question by itself; Next skips it.
    const w = await step(sayWelcome());
    if (w.type === 'voice' && canListen) await step(say('commands_hint'));
    for (let i = 0; i < fieldsFor(app).length; i++) {
      const field = fieldsFor(app)[i];
      setProgress(i, fieldsFor(app).length);
      const outcome = await askField(field);
      app.answers[field.id] = outcome.value;
      app.meta[field.id] = { source: outcome.source, flags: outcome.flags || [], heard: outcome.heard, confidence: outcome.confidence, tries };
      if (outcome.source === 'skip' && outcome.flags.includes('skipped')) await step(say('skipped'));
      if (field.consent && outcome.value !== 'yes') {
        await step(say('no_consent'));
        S.flowRunning = false;
        location.hash = '#/start';
        return;
      }
      // remove answers of questions that no longer apply
      for (const f of S.schema.fields) {
        if (!applies(f, app)) {
          delete app.answers[f.id];
          delete app.meta[f.id];
        }
      }
    }
    app.status = 'done';
    store.saveApplication(app);
    reportForm(app, fieldsFor(app));
    S.flowRunning = false;
    location.hash = `#/done/${app.id}`;
  } catch (err) {
    if (err !== ABORT) throw err;
    if (flowId === S.flowId) S.flowRunning = false;
  }
}

// ---------------------------------------------------------------- checks

function warnings(app) {
  const a = app.answers;
  const w = {};
  const add = (field, code) => (w[field] ||= []).push(code);
  for (const f of fieldsFor(app)) {
    if (!f.optional && !f.allowUnknown && (a[f.id] === null || a[f.id] === undefined || a[f.id] === '')) add(f.id, 'missing');
  }
  if (a.dob_day && a.dob_month && a.dob_year) {
    const d = new Date(a.dob_year, a.dob_month - 1, a.dob_day);
    if (d.getDate() !== Number(a.dob_day)) add('dob_day', 'invalid_date');
    else {
      const now = new Date();
      let age = now.getFullYear() - d.getFullYear();
      if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) age--;
      if (age < 17) add('dob_year', 'age_under_17');
      else if (age < 18) add('dob_year', 'age_17');
      else if (age > 110) add('dob_year', 'age_check');
    }
  }
  if (a.pin && S.schema.state.script === 'kn' && !/^5[6-9]/.test(a.pin)) add('pin', 'pin_other_state');
  if (a.resident_since && a.dob_year && Number(a.resident_since) < Number(a.dob_year)) add('resident_since', 'since_check');
  for (const f of fieldsFor(app)) {
    if (f.warnIf && a[f.id] === f.warnIf.equals) add(f.id, f.warnIf.code);
    if (f.differentFrom && a[f.id] && a[f.id] === a[f.differentFrom]) add(f.id, 'same_aadhaar');
  }
  return w;
}

function flagsOf(app) {
  const all = {};
  for (const [id, m] of Object.entries(app.meta)) if (m.flags?.length) all[id] = [...m.flags];
  for (const [id, codes] of Object.entries(warnings(app))) all[id] = [...(all[id] || []), ...codes];
  return all;
}

// ---------------------------------------------------------------- views

function header() {
  return el('header', { class: 'top' },
    el('a', { href: '#/', class: 'brand', 'aria-label': 'Dhwani: A Voice for All, home' }, el('span', { class: 'logo' }, icon('mic', 20)), el('span', {}, 'Dhwani'), el('span', { class: 'brand-sub' }, 'A Voice for All')),
    el('nav', {},
      el('a', { href: '#/insights', class: 'nav-link nav-insights' }, icon('chart', 18), 'Insights'),
      el('a', { href: '#/helper', class: 'nav-link nav-helper' }, icon('users', 18), 'Helper desk')));
}

// ---------------------------------------------------------------- landing

// The landing page plays a short scripted demo: Dhwani asks two questions,
// the voter answers, each answer is read back, and the paper form fills in.
// Nothing here records or calls a speech service.
const DEMO = {
  kn: {
    name: 'ಕನ್ನಡ',
    q1: 'ನಿಮ್ಮ ಹೆಸರು ಏನು?', a1: 'ಲಕ್ಷ್ಮಿ', r1: 'ನೀವು ಹೇಳಿದ್ದು: ಲಕ್ಷ್ಮಿ. ಇದು ಸರಿಯೇ?', yes: 'ಹೌದು',
    q2: 'ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಏನು?', a2: 'ಒಂಬತ್ತು ಎಂಟು ಏಳು ಆರು ಐದು…', r2: 'ನೀವು ಹೇಳಿದ್ದು: 98765 43210. ಇದು ಸರಿಯೇ?',
    done: 'ಧನ್ಯವಾದಗಳು! ನಿಮ್ಮ ಅರ್ಜಿ ಸಿದ್ಧವಾಗಿದೆ.', nameValue: 'ಲಕ್ಷ್ಮಿ', form: 'ನಮೂನೆ 6', label1: 'ಹೆಸರು', label2: 'ಮೊಬೈಲ್',
  },
  hi: {
    name: 'हिंदी',
    q1: 'आपका नाम क्या है?', a1: 'लक्ष्मी', r1: 'आपने कहा: लक्ष्मी। क्या यह सही है?', yes: 'हाँ',
    q2: 'आपका मोबाइल नंबर क्या है?', a2: 'नौ आठ सात छह पाँच…', r2: 'आपने कहा: 98765 43210। क्या यह सही है?',
    done: 'धन्यवाद! आपका फ़ॉर्म तैयार है।', nameValue: 'लक्ष्मी', form: 'फ़ॉर्म 6', label1: 'नाम', label2: 'मोबाइल',
  },
  en: {
    name: 'English',
    q1: 'What is your name?', a1: 'Lakshmi', r1: 'You said: Lakshmi. Is this correct?', yes: 'Yes',
    q2: 'What is your mobile number?', a2: 'nine eight seven six five…', r2: 'You said: 98765 43210. Is this correct?',
    done: 'Thank you! Your form is ready.', nameValue: 'LAKSHMI', form: 'Form 6', label1: 'Name', label2: 'Mobile',
  },
};
const DEMO_EN = {
  q1: 'What is your name?', a1: 'Lakshmi', r1: 'You said: Lakshmi. Is this correct?', yes: 'Yes',
  q2: 'What is your mobile number?', a2: 'nine eight seven six five…', r2: 'You said: 98765 43210. Is this correct?',
  done: 'Thank you! Your form is ready.',
};
const DEMO_STEPS = [
  ['speaker', 'Asks aloud', 'Each question is spoken in the voter\'s language.'],
  ['mic', 'Listens', 'The voter answers by voice. No reading, no typing.'],
  ['check', 'Reads it back', 'Every answer is repeated. Say yes, or say it again.'],
  ['file', 'Fills the form', 'Answers go into the official form, in the right script.'],
  ['printer', 'Print or save as PDF', 'Sign it and submit it at the office.'],
];

let demoRun = 0;
const DEMO_VIDEO = 't2obywtjvAA'; // youtu.be/t2obywtjvAA

function renderLanding() {
  const run = ++demoRun;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let lang = 'kn';

  const chat = el('div', { class: 'demo-chat', 'aria-hidden': 'true' });
  const status = el('div', { class: 'demo-status' });
  const nameBoxes = el('div', { class: 'demo-boxes' });
  const mobileBoxes = el('div', { class: 'demo-boxes' });
  const formTitle = el('strong', {});
  const label1 = el('span', { class: 'demo-label' });
  const label2 = el('span', { class: 'demo-label' });
  const outputs = el('div', { class: 'demo-out' },
    el('span', { class: 'demo-chip' }, icon('printer', 16), 'Print'),
    el('span', { class: 'demo-chip' }, icon('share', 16), 'Save as PDF'));
  const paper = el('div', { class: 'demo-paper', 'aria-hidden': 'true' },
    el('div', { class: 'demo-paper-head' }, formTitle, el('span', {}, 'New voter registration')),
    el('div', { class: 'demo-field' }, label1, nameBoxes),
    el('div', { class: 'demo-field' }, label2, mobileBoxes),
    el('div', { class: 'demo-lines' }, el('i'), el('i'), el('i')),
    el('div', { class: 'demo-sign' }, el('span', {}, 'Signature or thumb impression')),
    outputs);
  const stepItems = DEMO_STEPS.map(([ic, title, text]) => el('li', { class: 'demo-step' },
    el('span', { class: 'demo-step-icon', 'aria-hidden': 'true' }, icon(ic, 20)),
    el('span', {}, el('strong', {}, title), el('span', {}, text))));
  const langButtons = Object.entries(DEMO).map(([code, d]) => el('button', {
    type: 'button', class: 'demo-lang', lang: code, 'aria-pressed': String(code === lang),
    onclick: () => { lang = code; langButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.lang === code))); play(); },
  }, d.name));

  const boxes = (wrap, n) => { wrap.replaceChildren(...Array.from({ length: n }, () => el('span', { class: 'demo-box' }))); };
  const fill = async (wrap, chars, alive) => {
    const cells = wrap.children;
    for (let i = 0; i < chars.length && i < cells.length; i++) {
      if (!alive()) return;
      cells[i].textContent = chars[i]; cells[i].classList.add('on');
      await wait(reduced ? 0 : 110);
    }
  };
  const bubble = (who, text, sub, extra) => {
    const b = el('div', { class: `demo-msg ${who}` },
      who === 'app' ? el('span', { class: 'demo-avatar' }, icon('speaker', 16)) : null,
      el('div', { class: 'demo-bubble' }, el('span', { lang }, text), sub && lang !== 'en' ? el('small', {}, sub) : null, extra || null));
    chat.append(b);
    chat.scrollTop = chat.scrollHeight;
    return b;
  };
  const setStep = (i) => stepItems.forEach((s, j) => s.classList.toggle('on', j === i));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  let token = 0;
  async function play() {
    const me = ++token;
    const alive = () => me === token && run === demoRun;
    const pause = async (ms) => { await wait(reduced ? 0 : ms); return alive(); };
    const d = DEMO[lang];
    chat.replaceChildren(); outputs.classList.remove('on'); paper.classList.remove('done');
    formTitle.textContent = d.form; label1.textContent = d.label1; label2.textContent = d.label2;
    const name = splitAksharas(d.nameValue);
    boxes(nameBoxes, Math.max(8, name.length)); boxes(mobileBoxes, 10);

    const listen = async (text, sub) => {
      setStep(1); status.textContent = 'Listening…'; status.className = 'demo-status listening';
      const wave = el('span', { class: 'demo-wave' }, el('i'), el('i'), el('i'), el('i'), el('i'));
      const b = bubble('you', '', sub, wave);
      if (!(await pause(1300))) return false;
      wave.remove(); b.querySelector('span').textContent = text;
      status.textContent = ''; status.className = 'demo-status';
      return pause(700);
    };
    const confirm = async (text, sub) => {
      setStep(2); bubble('app', text, sub);
      if (!(await pause(1500))) return false;
      bubble('you', d.yes, DEMO_EN.yes).classList.add('yes');
      return pause(600);
    };

    setStep(0); bubble('app', d.q1, DEMO_EN.q1);
    if (!(await pause(1400))) return;
    if (!(await listen(d.a1, DEMO_EN.a1))) return;
    if (!(await confirm(d.r1, DEMO_EN.r1))) return;
    setStep(3); await fill(nameBoxes, name, alive);
    if (!(await pause(900))) return;

    setStep(0); bubble('app', d.q2, DEMO_EN.q2);
    if (!(await pause(1300))) return;
    if (!(await listen(d.a2, DEMO_EN.a2))) return;
    if (!(await confirm(d.r2, DEMO_EN.r2))) return;
    setStep(3); await fill(mobileBoxes, '9876543210'.split(''), alive);
    if (!(await pause(800))) return;

    setStep(4); bubble('app', d.done, DEMO_EN.done);
    paper.classList.add('done'); outputs.classList.add('on');
    if (reduced) return;
    if (!(await pause(4500))) return;
    play();
  }

  // The demo video loads only when asked for, so YouTube is not contacted on every visit.
  const video = el('div', { class: 'land-video hidden' });
  const showVideo = () => {
    if (!video.firstChild) {
      video.append(
        el('div', { class: 'land-video-frame' },
          el('iframe', {
            src: `https://www.youtube-nocookie.com/embed/${DEMO_VIDEO}?autoplay=1&rel=0&modestbranding=1`,
            title: 'Dhwani demo video',
            allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
            allowfullscreen: '',
            loading: 'lazy',
          })),
        el('button', { class: 'btn ghost land-video-close', type: 'button', onclick: () => { video.replaceChildren(); video.classList.add('hidden'); } }, icon('x', 18), 'Close video'));
    }
    video.classList.remove('hidden');
    video.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  view().replaceChildren(
    el('section', { class: 'landing' },
      el('div', { class: 'land-hero' },
        el('p', { class: 'kicker' }, 'For anyone who can speak a language but cannot read or write its forms'),
        el('h1', {}, 'Fill government forms by speaking'),
        el('p', { class: 'lead' }, 'Dhwani asks each question aloud in Kannada, Hindi or English, listens to the answer, reads it back, and fills the official form, ready to print or save as PDF.'),
        el('div', { class: 'row' },
          el('a', { class: 'btn primary lg', href: '#/start' }, 'Get started', icon('chevron', 20)),
          el('button', { class: 'btn lg', type: 'button', onclick: showVideo }, icon('play', 18), 'Watch demo'))),
      video,
      el('div', { class: 'demo' },
        el('div', { class: 'demo-top' },
          el('h2', {}, 'See how it works'),
          el('div', { class: 'demo-langs', role: 'group', 'aria-label': 'Demo language' }, langButtons)),
        el('div', { class: 'demo-stage' },
          el('div', { class: 'demo-phone' },
            el('div', { class: 'demo-phone-bar' }, el('span', { class: 'logo' }, icon('mic', 16)), 'Dhwani', status),
            chat),
          el('div', { class: 'demo-arrow', 'aria-hidden': 'true' }, icon('chevron', 28)),
          paper),
        el('ol', { class: 'demo-steps', 'aria-label': 'How it works' }, stepItems)),
      el('ul', { class: 'land-facts' },
        el('li', {}, el('strong', {}, '3 official forms'), el('span', {}, 'New voter registration (Form 6), moving or correcting voter details (Form 8), and Karnataka\'s Gruha Lakshmi scheme')),
        el('li', {}, el('strong', {}, 'Speak naturally'), el('span', {}, 'Kannada, Hindi or English, even mixed. Say "repeat", "skip" or "type" at any time.')),
        el('li', {}, el('strong', {}, 'Private by design'), el('span', {}, 'Recordings are never kept. Answers stay in the browser tab and vanish when it closes.'))),
      el('div', { class: 'land-cta' },
        el('a', { class: 'btn primary lg', href: '#/start' }, 'Get started', icon('chevron', 20)))));
  play();
}

function renderHome() {
  const notices = [];
  if (!canListen) notices.push('This browser cannot use the microphone. Please update it, or tap and type the answers.');
  if (!window.isSecureContext) notices.push('The microphone only works on https:// or http://localhost.');
  let formId = chosenForm();
  const formDesc = el('p', { class: 'form-desc muted' });
  const describe = (id) => { const t = S.schemas[id].title; formDesc.textContent = [t.kn, t.hi, t.en].filter(Boolean).join(' · '); };
  describe(formId);
  const formPicker = segmented('Form',
    FORMS.map((id) => ({ code: id, name: S.schemas[id].short, title: `${S.schemas[id].title.en} · ${S.schemas[id].title.kn}` })),
    formId,
    (id) => { formId = id; chooseForm(id); describe(id); });
  view().replaceChildren(
    el('section', { class: 'home' },
      el('h1', { class: 'start-title' }, 'Start a form'),
      ...notices.map((n) => el('p', { class: 'notice', role: 'status' }, icon('alert', 18), el('span', {}, n))),
      el('h2', { class: 'pick' }, 'ಅರ್ಜಿ ಆರಿಸಿ · फ़ॉर्म चुनें · Choose the form'),
      el('div', { class: 'form-pick' }, formPicker),
      formDesc,
      el('h2', { class: 'pick', id: 'pick' }, 'ಭಾಷೆ ಆರಿಸಿ · भाषा चुनें · Choose language'),
      el('div', { class: 'langs', role: 'group', 'aria-labelledby': 'pick' },
        LANGS.map((l) => el('button', {
          class: 'lang',
          type: 'button',
          lang: l.code,
          onclick: () => { voice.unlock(); location.hash = `#/fill/${formId}/${l.code}`; },
        }, el('span', { class: 'lang-name' }, l.name), l.sub !== l.name ? el('span', { class: 'lang-sub' }, l.sub) : null, el('span', { class: 'lang-go' }, icon('chevron', 22))))),
      el('p', { class: 'privacy' }, icon('lock', 16), el('span', {}, 'Each spoken answer is sent to Sarvam AI (or Microsoft Azure if Sarvam is down) only to turn it into text; Dhwani does not keep the recording. The answers stay in this browser tab, and closing the tab erases them.'))));
}

function renderFillView() {
  const tool = (name, label, onclick) => el('button', { class: 'tool', type: 'button', onclick }, icon(name), el('span', {}, label));
  view().replaceChildren(
    el('section', { class: 'fill' },
      el('div', { class: 'fill-top' },
        el('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Progress', 'aria-valuemin': '0', 'aria-valuemax': '100' },
          el('div', { class: 'bar' }, el('i', {})), el('span', { class: 'count' })),
        el('button', { class: 'exit', type: 'button', 'aria-label': t('stop'), title: t('stop'), onclick: () => { location.hash = '#/start'; } }, icon('x', 22))),
      el('p', { class: 'notice hidden', id: 'notice', role: 'alert' }),
      el('div', { class: 'q-card' },
        el('p', { class: 'q-label' }),
        el('p', { class: 'q-text', 'aria-live': 'polite' }),
        el('p', { class: 'q-hint' })),
      el('div', { class: 'intro-actions hidden' },
        el('button', { class: 'btn lg', type: 'button', onclick: () => { location.hash = '#/start'; } }, icon('back', 20), el('span', {}, t('back'))),
        el('button', { class: 'btn primary lg', type: 'button', onclick: () => emit({ type: 'next' }) }, el('span', {}, t('next')), icon('chevron', 20))),
      el('div', { class: 'mic-wrap' },
        el('button', { class: 'mic', type: 'button', 'data-state': 'idle', 'aria-label': t('speak'), onclick: (e) => { if (e.currentTarget.dataset.state === 'listening') voice.finishNow(); else emit({ type: 'listen' }); } },
          el('span', { class: 'mic-icon' }, icon('mic', 56))),
        el('p', { class: 'mic-label', 'aria-live': 'polite' })),
      el('p', { class: 'heard', 'aria-live': 'polite' }),
      el('div', { class: 'answer hidden', 'aria-live': 'polite' }),
      el('div', { class: 'choices' }),
      el('div', { class: 'confirm hidden' },
        el('button', { class: 'yes', type: 'button', onclick: () => emit({ type: 'yes' }) }, icon('check', 40), el('span', {}, t('yes'))),
        el('button', { class: 'no', type: 'button', onclick: () => emit({ type: 'no' }) }, icon('x', 40), el('span', {}, t('no')))),
      el('form', {
        class: 'typer hidden',
        onsubmit: (e) => {
          e.preventDefault();
          const input = $('.typer input');
          if (input.value.trim()) emit({ type: 'typed', text: input.value.trim() });
        },
      }, el('input', { type: 'text', autocomplete: 'off', 'aria-label': 'Type the answer' }), el('button', { type: 'submit' }, t('ok'))),
      el('div', { class: 'tools' },
        tool('repeat', t('repeat'), () => emit({ type: 'repeat' })),
        tool('keyboard', t('type'), () => showTyper()),
        tool('skip', t('skip'), () => emit({ type: 'skip' })))));
  if (!canListen) showTyper(true);
}

// The first card: what this form is and how answering works.
function showIntro() {
  $('.q-label').textContent = S.schema.title[lang()] || S.schema.title.en;
  $('.q-text').textContent = S.schema.welcome?.[lang()] || S.prompts[lang()].welcome;
  $('.q-hint').textContent = canListen ? S.prompts[lang()].commands_hint : '';
  $('.intro-actions').classList.remove('hidden');
  $('.tools').classList.add('hidden');
}

function renderQuestion(field) {
  $('.intro-actions').classList.add('hidden');
  $('.tools').classList.remove('hidden');
  $('.q-hint').textContent = '';
  $('.q-label').textContent = field.label[lang()];
  $('.q-text').textContent = field.q[lang()];
  $('.answer').classList.add('hidden');
  $('.confirm').classList.add('hidden');
  $('.typer input').value = '';
  const choices = $('.choices');
  choices.replaceChildren();
  const opts = field.type === 'yesno'
    ? [{ value: 'yes', svg: 'check', label: { [lang()]: t('yes') } }, { value: 'no', svg: 'x', label: { [lang()]: t('no') } }]
    : field.options || [];
  for (const o of opts) {
    choices.append(el('button', {
      class: `choice ${field.type === 'yesno' ? o.value : ''}`,
      type: 'button',
      onclick: () => emit({ type: 'pick', value: o.value }),
    }, el('span', { class: 'choice-icon', 'aria-hidden': 'true' }, o.svg ? icon(o.svg, 36) : o.icon), el('span', {}, o.label[lang()])));
  }
}

function showConfirm(field, value) {
  const box = $('.answer');
  box.textContent = displayValue(field, value);
  box.classList.remove('hidden');
  $('.confirm').classList.remove('hidden');
}

function setMic(state) {
  const mic = $('.mic');
  if (!mic) return;
  mic.dataset.state = state;
  $('.mic-icon').replaceChildren(icon(state === 'speaking' ? 'speaker' : 'mic', 56));
  $('.mic-label').textContent = state === 'listening' ? t('listening') : state === 'idle' ? t('speak') : '';
}

function showHeard(text) {
  const h = $('.heard');
  if (h) h.textContent = text;
}
function clearHeard() {
  showHeard('');
}
function setProgress(i, n) {
  $('.progress i').style.width = `${(i / n) * 100}%`;
  $('.progress .count').textContent = `${i + 1} / ${n}`;
  $('.progress').setAttribute('aria-valuenow', String(Math.round((i / n) * 100)));
}
function showTyper(force) {
  const f = $('.typer');
  if (!f) return;
  if (force === true) f.classList.remove('hidden');
  else f.classList.toggle('hidden');
  if (!f.classList.contains('hidden')) $('input', f).focus();
}
function showNotice(text) {
  const n = $('#notice');
  n.replaceChildren(icon('alert', 18), el('span', {}, text));
  n.classList.remove('hidden');
}
function shake(node) {
  node?.classList.remove('shake');
  void node?.offsetWidth;
  node?.classList.add('shake');
}

function renderDone(id) {
  const app = store.getApplication(id);
  if (!app) { location.hash = '#/helper'; return; }
  useForm(app.formId);
  voice.setLang(app.lang);
  const flagged = Object.keys(flagsOf(app)).length;
  view().replaceChildren(
    el('section', { class: 'done' },
      el('div', { class: 'big-tick' }, icon('check', 64)),
      el('h1', {}, t('done')),
      el('p', { class: 'lead' }, t('show')),
      flagged
        ? el('p', { class: 'status warn' }, icon('alert', 18), el('span', {}, `${flagged} ${flagged === 1 ? 'answer needs' : 'answers need'} a check by the helper`))
        : el('p', { class: 'status ok' }, icon('check', 18), el('span', {}, 'All answers were confirmed by the voter')),
      el('div', { class: 'row' },
        el('a', { class: 'btn primary lg', href: `#/review/${app.id}` }, icon('file', 20), 'Open the filled form'),
        el('a', { class: 'btn lg', href: '#/start' }, icon('plus', 20), 'Next person'))));
  say('done');
}

// A filled example of a form, for showing the helper's side without speaking
// (a noisy hall, no network). Its answers come from the schema's "sample".
function loadSample(formId) {
  const schema = S.schemas[formId];
  const app = store.newApplication(formId, schema.sample.lang);
  app.answers = structuredClone(schema.sample.answers);
  app.meta = structuredClone(schema.sample.meta || {});
  for (const id of Object.keys(app.answers)) app.meta[id] ||= { source: 'voice', flags: [] };
  app.status = 'done';
  app.sample = true;
  store.saveApplication(app);
  location.hash = `#/review/${app.id}`;
}

function renderHelperDesk() {
  const apps = store.listApplications();
  view().replaceChildren(
    el('section', { class: 'desk' },
      el('h1', {}, 'Helper desk'),
      el('p', { class: 'lead' }, 'Forms filled on this device in this session. Check the highlighted answers, then print.'),
      el('div', { class: 'samples row' },
        el('span', { class: 'muted' }, 'Show an example:'),
        FORMS.filter((id) => S.schemas[id].sample).map((id) => el('button', {
          class: 'btn', type: 'button', onclick: () => loadSample(id),
        }, icon('file', 18), `Sample ${S.schemas[id].short}`))),
      apps.length
        ? el('ul', { class: 'apps' }, apps.map((app) => {
          useForm(app.formId);
          const flags = Object.keys(flagsOf(app)).length;
          const name = `${applicantName(app) || '(no name)'}${app.sample ? ' (sample)' : ''}`;
          return el('li', {},
            el('div', { class: 'app-info' },
              el('strong', {}, name),
              el('span', { class: 'muted' }, `${S.schema.short} · ${LANGS.find((l) => l.code === app.lang).sub} · ${new Date(app.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`)),
            el('span', { class: flags ? 'badge warn' : 'badge ok' }, flags ? `${flags} to check` : 'All confirmed'),
            el('div', { class: 'app-actions' },
              el('a', { class: 'btn primary', href: `#/review/${app.id}` }, 'Review & print'),
              confirmButton('Delete', 'Confirm delete', () => { store.deleteApplication(app.id); renderHelperDesk(); })));
        }))
        : el('div', { class: 'empty' },
          el('p', {}, 'No forms yet.'),
          el('a', { class: 'btn primary', href: '#/start' }, 'Start a new form')),
      apps.length ? el('div', { class: 'desk-foot' }, confirmButton('Erase all forms on this device', 'Tap again to erase all', () => { store.clearApplications(); renderHelperDesk(); }, 'trash')) : null,
      el('p', { class: 'privacy' }, icon('lock', 16), el('span', {}, 'Stored only in this browser tab. Closing the tab erases everything.'))));
}

// Which questions voters struggle with most, from anonymous counts (stats.js):
// the kinds of answer at the top are where the speech models need more training.
async function renderInsights() {
  const body = el('div', { class: 'insights-body' }, el('p', { class: 'muted' }, 'Loading…'));
  view().replaceChildren(
    el('section', { class: 'insights' },
      el('h1', {}, 'Which questions are hardest by voice'),
      el('p', { class: 'lead' }, 'Counts from every finished form. A question "needed help" when the voter had to say it again, the recognition was unsure, or the helper corrected it. No answers, names or recordings are kept: only question names and counts.'),
      body));
  const server = await fetchTotals();
  if (location.hash !== '#/insights') return;
  const totals = server || localTotals(store.listApplications(), S.schemas);

  // one row per question, across all forms
  const rows = [];
  let forms = 0;
  for (const id of FORMS) {
    const t = totals.forms?.[id];
    if (!t) continue;
    forms += t.forms || 0;
    for (const field of S.schemas[id].fields) {
      const c = t.fields?.[field.id];
      if (!c?.n) continue;
      rows.push({ field, form: S.schemas[id].short, n: c.n, help: Math.min(c.n, (c.h || 0) + (c.c || 0)), tries: c.t || 0, fixed: c.c || 0 });
    }
  }
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const bar = (label, sub, value, n) => el('li', { class: 'bar-row' },
    el('div', { class: 'bar-label' }, el('strong', {}, label), el('span', { class: 'muted' }, sub)),
    el('div', { class: 'bar-track', role: 'img', 'aria-label': `${value}%` }, el('i', { style: `width:${Math.max(value, 1)}%` })),
    el('span', { class: 'bar-value' }, `${value}%`));
  const source = el('p', { class: 'muted source' }, server ? 'All devices using the live app.' : 'Only forms filled in this browser tab (the counting server is not reachable here).');

  if (!rows.length) {
    body.replaceChildren(source, el('div', { class: 'empty' }, el('p', {}, 'No finished forms yet. Fill a form by voice and its counts appear here.'), el('a', { class: 'btn primary', href: '#/start' }, 'Start a new form')));
    return;
  }

  const answers = rows.reduce((a, r) => a + r.n, 0);
  const helped = rows.reduce((a, r) => a + r.help, 0);
  const kinds = {};
  for (const r of rows) {
    const k = (kinds[answerKind(r.field)] ||= { n: 0, help: 0 });
    k.n += r.n; k.help += r.help;
  }
  const byKind = Object.entries(kinds).map(([k, v]) => ({ k, ...v, p: pct(v.help, v.n) })).sort((a, b) => b.p - a.p);
  const hardest = rows.map((r) => ({ ...r, p: pct(r.help, r.n) })).filter((r) => r.p > 0).sort((a, b) => b.p - a.p || b.n - a.n).slice(0, 10);
  const top = byKind[0];

  body.replaceChildren(
    source,
    el('div', { class: 'tiles' },
      el('div', { class: 'tile' }, el('strong', {}, String(forms)), el('span', {}, forms === 1 ? 'form finished' : 'forms finished')),
      el('div', { class: 'tile' }, el('strong', {}, String(answers)), el('span', {}, 'answers given')),
      el('div', { class: 'tile' }, el('strong', {}, `${pct(helped, answers)}%`), el('span', {}, 'needed help'))),
    el('h2', {}, 'By kind of answer'),
    el('ul', { class: 'bars' }, byKind.map((k) => bar(KIND_LABEL[k.k], `${k.n} answers`, k.p, k.n))),
    el('h2', {}, 'Questions that needed help most'),
    hardest.length
      ? el('ul', { class: 'bars' }, hardest.map((r) => bar(r.field.label.en, `${r.form} · ${r.n} answers${r.fixed ? ` · ${r.fixed} fixed by helper` : ''}`, r.p, r.n)))
      : el('p', { class: 'muted' }, 'Every answer so far was understood the first time.'),
    el('div', { class: 'checklist next-step' },
      el('strong', {}, 'What we do with this'),
      el('ol', {},
        top?.p ? el('li', {}, `${KIND_LABEL[top.k]} need help most often (${top.p}%). They get more recorded examples first, in every language.`) : null,
        el('li', {}, 'Add the hardest words (common Kannada names, taluk and village names) to the speech services\u2019 custom vocabulary.'),
        el('li', {}, 'Answers the helper corrected show exactly what the recognition got wrong: with consent, these become training examples.'),
        el('li', {}, 'Send each kind of answer to the speech service that hears it best, and re-check after every change.'))));
}

// Editions that can print this application. An edition with `when` covers
// only some answers: the old Kannada Form 8 has only the corrections section.
function editionsFor(app) {
  return Object.keys(S.schema.editions).filter((code) => matches(S.schema.editions[code].when, app.answers));
}

// The printed form comes in the voter's language when that edition exists,
// otherwise English. The helper can switch it before printing.
function defaultEdition(app) {
  const eds = editionsFor(app);
  return eds.includes(app.lang) ? app.lang : eds.includes('en') ? 'en' : eds[0];
}

// Lettering used for the answers written into the form's fields.
const SCRIPTS = [
  { code: 'kn', name: 'ಕನ್ನಡ', sub: 'Kannada' },
  { code: 'deva', name: 'हिन्दी', sub: 'Devanagari' },
  { code: 'latin', name: 'English', sub: 'English letters' },
];

// A row of radio buttons; `options` are { code, name, note?, title }.
function segmented(label, options, current, onPick) {
  const group = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': label });
  const draw = (value) => group.replaceChildren(
    el('span', { class: 'seg-label' }, label),
    ...options.map((o) => el('button', {
      type: 'button',
      role: 'radio',
      'aria-checked': o.code === value ? 'true' : 'false',
      title: o.title,
      onclick: () => { draw(o.code); onPick(o.code); },
    }, el('span', { lang: o.lang }, o.name), o.note ? el('small', {}, ` (${o.note})`) : null)));
  draw(current);
  group.set = draw;
  return group;
}

function printOptions(app, onChange) {
  const oldNote = el('p', { class: 'notice hidden', role: 'status' });
  const scriptNote = el('p', { class: 'opt-note muted' });
  const explain = () => {
    const ed = S.schema.editions[app.formLang];
    oldNote.classList.toggle('hidden', !ed.old);
    oldNote.replaceChildren(icon('alert', 18), el('span', {}, ed.oldNote || ''));
    scriptNote.textContent = app.writeScript === 'kn' ? '' : S.schema.scriptNote || '';
  };
  const scriptSwitch = segmented('Answers written in',
    SCRIPTS.map((x) => ({ ...x, lang: x.code === 'deva' ? 'hi' : x.code === 'latin' ? 'en' : 'kn', title: `Write the answers in ${x.sub}` })),
    app.writeScript,
    (code) => { app.writeScript = code; explain(); onChange(); });
  const formSwitch = segmented('Form language',
    LANGS.filter((l) => editionsFor(app).includes(l.code)).map((l) => {
      const ed = S.schema.editions[l.code];
      return { code: l.code, name: l.name, lang: l.code, note: ed.note, title: `Print the ${l.sub} ${S.schema.short}${ed.note ? ` (${ed.note})` : ''}` };
    }),
    app.formLang,
    (code) => {
      app.formLang = code;
      app.writeScript = S.schema.editions[code].script;
      scriptSwitch.set(app.writeScript);
      explain();
      onChange();
    });
  explain();
  return el('div', { class: 'print-opts' }, el('div', { class: 'row' }, formSwitch, scriptSwitch), scriptNote, oldNote);
}

// Share the filled form as a PDF (WhatsApp, Drive, a print shop), or download
// it where the device cannot share files.
function shareButton(app, pages) {
  const label = el('span', {}, 'Share PDF');
  const status = el('span', { class: 'share-status muted', role: 'status' });
  let ready = null; // a PDF built on a slow phone, waiting for one more tap
  const btn = el('button', {
    class: 'btn primary lg',
    type: 'button',
    onclick: async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        let pdf = ready;
        if (!pdf) {
          label.textContent = 'Preparing…';
          const ed = S.schema.editions[app.formLang] || S.schema.editions[defaultEdition(app)];
          pdf = await makeFormPdf(pages, ed.page);
        }
        const slug = toLatinBlock(applicantName(app)).replace(/[^A-Z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'applicant';
        const result = await shareOrDownload(pdf, `${S.schema.fileName}-${slug}.pdf`, S.schema.short);
        ready = result === 'needs-tap' ? pdf : null;
        label.textContent = result === 'needs-tap' ? 'Ready: tap to share' : 'Share PDF';
        status.textContent = { shared: 'Shared', downloaded: 'PDF saved to downloads', 'needs-tap': 'PDF ready. Tap again to share.' }[result] || '';
      } catch (err) {
        console.error('share failed', err);
        label.textContent = 'Share PDF';
        status.textContent = 'Could not make the PDF. Use Print instead.';
      } finally {
        btn.disabled = false;
      }
    },
  }, icon('share', 20), label);
  return [btn, status];
}

// A destructive action asks for a second tap instead of a blocking dialog.
function confirmButton(label, confirmLabel, action, iconName) {
  let timer = null;
  const text = el('span', {}, label);
  const btn = el('button', {
    class: 'btn ghost danger',
    type: 'button',
    onclick: () => {
      if (btn.dataset.armed) { clearTimeout(timer); action(); return; }
      btn.dataset.armed = '1';
      text.textContent = confirmLabel;
      timer = setTimeout(() => { delete btn.dataset.armed; text.textContent = label; }, 3000);
    },
  }, iconName ? icon(iconName, 18) : null, text);
  return btn;
}

function renderReview(id) {
  const app = store.getApplication(id);
  if (!app) { location.hash = '#/helper'; return; }
  useForm(app.formId);
  voice.setLang(app.lang);
  const pages = el('div', { class: 'form-pages' });
  const list = el('div', { class: 'fields' });
  if (!editionsFor(app).includes(app.formLang)) app.formLang = defaultEdition(app);
  if (!SCRIPTS.some((x) => x.code === app.writeScript)) app.writeScript = S.schema.editions[app.formLang].script;

  const shape = () => `${editionsFor(app)}|${fieldsFor(app).map((f) => f.id)}`;
  const shown = shape();
  const redraw = () => {
    // an edited answer changed which questions apply or which printed forms
    // fit: rebuild the list and the form switch
    if (shape() !== shown) { store.saveApplication(app); renderReview(id); return; }
    const flags = flagsOf(app);
    const flagged = new Set(Object.keys(flags));
    if (['dob_day', 'dob_month', 'dob_year'].some((f) => flagged.has(f))) flagged.add('@dob');
    const overflow = renderForm(pages, S.schema, app, { flagged, edition: app.formLang, script: app.writeScript });
    for (const f of overflow) (flags[f] ||= []).push('overflow');
    for (const row of list.querySelectorAll('[data-flags]')) {
      const codes = flags[row.dataset.flags] || [];
      row.classList.toggle('flagged', codes.length > 0);
      $('.flag-text', row).textContent = codes.map((c) => FLAG_TEXT[c] || c).join(' · ');
    }
    store.saveApplication(app);
  };

  const edited = (fieldId) => {
    const before = app.meta[fieldId] || {};
    const corrected = before.corrected || before.source === 'voice';
    if (corrected && !before.corrected && !app.sample) reportCorrection(app.formId, fieldId);
    app.meta[fieldId] = { ...before, source: 'helper', flags: [], corrected };
    redraw();
  };

  const input = (field) => {
    const value = app.answers[field.id];
    if (field.type === 'choice' || field.type === 'yesno') {
      const opts = field.type === 'yesno'
        ? [['yes', 'Yes'], ['no', 'No']]
        : field.options.map((o) => [o.value, `${o.label.en} · ${o.label[app.lang]}`]);
      return el('select', {
        onchange: (e) => { app.answers[field.id] = e.target.value || null; edited(field.id); },
      }, el('option', { value: '' }, '—'), opts.map(([v, label]) => el('option', { value: v, selected: value === v }, label)));
    }
    return el('input', {
      type: 'text',
      value: value ?? '',
      inputmode: ['digits', 'day', 'month', 'year'].includes(field.type) ? 'numeric' : 'text',
      oninput: (e) => {
        const v = e.target.value.trim();
        app.answers[field.id] = ['day', 'month', 'year'].includes(field.type) ? (Number(v) || null) : v;
        edited(field.id);
      },
    });
  };

  const SOURCE = { voice: 'Confirmed by voice', tap: 'Tapped', typed: 'Typed', helper: 'Edited by helper', skip: 'Skipped' };
  for (const field of fieldsFor(app)) {
    if (field.consent) continue;
    const meta = app.meta[field.id] || {};
    list.append(el('div', { class: 'field', 'data-flags': field.id },
      el('label', {}, el('span', {}, field.label.en), el('span', { class: 'muted', lang: app.lang }, field.label[app.lang])),
      input(field),
      meta.source ? el('small', { class: 'muted' }, SOURCE[meta.source] || meta.source, meta.heard ? ` · heard “${meta.heard}”` : '') : null,
      el('small', { class: 'flag-text' })));
    if (field.latinOverride) {
      const key = `${field.id}@latin`;
      list.append(el('div', { class: 'field sub' },
        el('label', {}, el('span', {}, 'In English block letters'), el('span', { class: 'muted' }, 'Auto-filled, edit if needed')),
        el('input', {
          type: 'text',
          value: app.overrides[key] ?? '',
          placeholder: toLatinBlock(String(app.answers[field.id] || '')),
          oninput: (e) => {
            const v = e.target.value.toUpperCase();
            if (v) app.overrides[key] = v; else delete app.overrides[key];
            redraw();
          },
        })));
    }
  }
  for (const hf of S.schema.helperFields) {
    list.append(el('div', { class: 'field helper-only' },
      el('label', {}, el('span', {}, hf.label.en), el('span', { class: 'muted' }, 'Helper fills')),
      el('input', { type: 'text', value: app.answers[hf.id] ?? '', oninput: (e) => { app.answers[hf.id] = e.target.value; redraw(); } })));
  }

  view().replaceChildren(
    el('section', { class: 'review' },
      el('div', { class: 'review-head' },
        el('div', {},
          el('a', { class: 'back', href: '#/helper' }, icon('back', 18), 'Helper desk'),
          el('h1', {}, 'Check and print'),
          el('p', { class: 'muted' }, 'Highlighted answers need a look. Every edit updates the form preview.')),
        el('div', { class: 'review-actions' },
          shareButton(app, pages),
          el('button', { class: 'btn lg', type: 'button', onclick: () => window.print() }, icon('printer', 20), 'Print'))),
      printOptions(app, redraw),
      el('div', { class: 'checklist' },
        el('strong', {}, `Before submitting${S.schema.submitTo ? ` to ${S.schema.submitTo}` : ''}`),
        el('ol', {}, S.schema.checklist.map((item) => el('li', {}, item)))),
      el('div', { class: 'review-body' }, el('aside', {}, list), pages)));
  redraw();
}

// ---------------------------------------------------------------- routing

function route() {
  if (S.flowRunning) emit({ type: 'abort' });
  demoRun++; // stops the landing demo
  voice.stop();
  const [, page, arg] = location.hash.split('/');
  if (page !== 'fill') voice.releaseMic();
  document.body.dataset.page = page || 'landing';
  // #/fill/<form>/<lang>; the older #/fill/<lang> means Form 6.
  const [formId, langCode] = FORMS.includes(arg) ? [arg, location.hash.split('/')[3]] : [DEFAULT_FORM, arg];
  if (page === 'fill' && LANGS.some((l) => l.code === langCode)) runFlow(formId, langCode);
  else if (page === 'done') renderDone(arg);
  else if (page === 'review') renderReview(arg);
  else if (page === 'helper') renderHelperDesk();
  else if (page === 'insights') renderInsights();
  else if (page === 'sample' && S.schemas[arg]?.sample) loadSample(arg);
  else if (page === 'start') renderHome();
  else renderLanding();
}

async function start() {
  document.body.prepend(header());
  const [prompts, ...schemas] = await Promise.all([
    fetch('data/prompts.json').then((r) => r.json()),
    ...FORMS.map((id) => fetch(`forms/${id}/schema.json`).then((r) => r.json())),
  ]);
  for (const schema of schemas) S.schemas[schema.id] = schema;
  useForm(DEFAULT_FORM);
  S.prompts = prompts;
  window.addEventListener('hashchange', route);
  route();
  // Installable app and offline loading (https or localhost only).
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('service worker not registered', err));
  }
}

start();
