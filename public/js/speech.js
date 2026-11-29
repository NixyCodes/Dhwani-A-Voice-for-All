// Everything the app says and hears.
// - Fixed prompts are pre-recorded MP3 files (public/audio/<lang>/<id>.mp3).
// - Answers are heard with the browser's built-in speech recognition (no key).
// - Answers are read back with the browser's speech voices. If the device has no
//   voice for the chosen language, a Hindi or English voice reads a transliteration.

import { forVoice } from './script.js';

const RECOGNITION_LANG = { kn: 'kn-IN', hi: 'hi-IN', en: 'en-IN' };
const VOICE_PREFERENCE = { kn: ['kn', 'hi', 'en-IN', 'en'], hi: ['hi', 'en-IN', 'en'], en: ['en-IN', 'en'] };

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

export const canListen = Boolean(Recognition);
export const canSpeak = 'speechSynthesis' in window;

export class Voice {
  constructor() {
    this.lang = 'kn';
    this.audio = null;
    this.recognition = null;
    this.pending = new Set(); // resolvers to release when stop() is called
    this.ctx = null;
    this.generation = 0; // bumped by stop(), so a stopped listen never restarts
    if (canSpeak) {
      speechSynthesis.getVoices();
      speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices());
    }
  }

  setLang(lang) {
    this.lang = lang;
  }

  // Call from a click handler once, so browsers allow audio afterwards.
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    this.ctx?.resume?.();
  }

  track(executor) {
    return new Promise((resolve) => {
      const done = (value) => {
        this.pending.delete(done);
        resolve(value);
      };
      this.pending.add(done);
      executor(done);
    });
  }

  stop() {
    this.generation++;
    if (this.audio) {
      this.audio.pause();
      this.audio = null;
    }
    if (canSpeak) speechSynthesis.cancel();
    if (this.recognition) {
      try { this.recognition.abort(); } catch { /* already stopped */ }
      this.recognition = null;
    }
    for (const done of [...this.pending]) done({ cancelled: true });
  }

  // Play a pre-recorded clip; if it is missing, speak the text instead.
  playClip(id, fallbackText) {
    return this.track((done) => {
      const audio = new Audio(`audio/${this.lang}/${id}.mp3`);
      this.audio = audio;
      audio.onended = () => done({ ok: true });
      audio.onerror = async () => {
        if (this.audio !== audio) return;
        this.audio = null;
        done(fallbackText ? await this.speakText(fallbackText) : { ok: false });
      };
      audio.play().catch(() => audio.onerror());
    });
  }

  async playClips(ids) {
    for (const id of ids) {
      const r = await this.playClip(id);
      if (r.cancelled) return r;
    }
    return { ok: true };
  }

  pickVoice() {
    if (!canSpeak) return null;
    const voices = speechSynthesis.getVoices();
    for (const prefix of VOICE_PREFERENCE[this.lang]) {
      const match =
        voices.find((v) => v.lang.toLowerCase().startsWith(prefix.toLowerCase()) && /google|neural|online/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(prefix.toLowerCase()));
      if (match) return match;
    }
    return null;
  }

  // Speak free text such as a name. Resolves { ok, spoken } — spoken is false when
  // the device has no usable voice, so the caller can flag the answer for the helper.
  speakText(text) {
    const voice = this.pickVoice();
    if (!voice || !text) return Promise.resolve({ ok: true, spoken: false });
    return this.track((done) => {
      const u = new SpeechSynthesisUtterance(forVoice(text, voice.lang));
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = 0.85;
      const timer = setTimeout(() => done({ ok: true, spoken: true }), 1500 + text.length * 180);
      u.onend = () => { clearTimeout(timer); done({ ok: true, spoken: true }); };
      u.onerror = () => { clearTimeout(timer); done({ ok: true, spoken: false }); };
      speechSynthesis.speak(u);
    });
  }

  beep() {
    if (!this.ctx) return Promise.resolve();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, this.ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.18);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.2);
    return new Promise((r) => setTimeout(r, 220));
  }

  // Listen for one answer. Resolves { alternatives: [{ transcript, confidence }] },
  // { error }, or { cancelled }.
  //
  // Made to miss as little speech as possible:
  // - the beep plays only once the microphone is really open, so the first
  //   words after the beep are never cut off;
  // - on desktop it keeps listening through short pauses (people pause between
  //   digits) and stops after a silence, instead of on the first pause;
  // - if the recogniser stops before it has a final result, the last words it
  //   did hear are used (marked low confidence) instead of being thrown away;
  // - if nothing at all was heard, it quietly listens once more before giving up.
  async listen({ onInterim, beep = true, pause = 1400 } = {}) {
    if (!canListen) return { error: 'unsupported' };
    const generation = this.generation;
    let r = await this.listenOnce({ onInterim, beep, pause });
    if (r.error === 'no-speech' && generation === this.generation) r = await this.listenOnce({ onInterim, beep: false, pause });
    return r;
  }

  listenOnce({ onInterim, beep, pause }) {
    return this.track((done) => {
      const rec = new Recognition();
      this.recognition = rec;
      rec.lang = RECOGNITION_LANG[this.lang];
      rec.interimResults = true;
      rec.maxAlternatives = 5;
      rec.continuous = CONTINUOUS;

      const finals = []; // one entry per finished phrase: its alternatives
      let interim = '';
      let heardAnything = false;
      let silence = null;
      let finished = false;
      const finish = (value) => {
        if (finished) return;
        finished = true;
        clearTimeout(silence);
        clearTimeout(waitForSpeech);
        clearTimeout(cap);
        clearTimeout(beepFallback);
        if (this.recognition === rec) this.recognition = null;
        done(value);
      };
      const stopSoon = (ms) => {
        clearTimeout(silence);
        silence = setTimeout(() => { try { rec.stop(); } catch { /* ended */ } }, ms);
      };
      // nobody spoke at all: give up after 8 s; any answer: at most 20 s
      const waitForSpeech = setTimeout(() => { if (!heardAnything) try { rec.stop(); } catch { /* ended */ } }, 8000);
      const cap = setTimeout(() => { try { rec.stop(); } catch { /* ended */ } }, 20000);

      // beep when the microphone is open (or after 700 ms if the browser never says)
      let beeped = !beep;
      const beepOnce = () => { if (!beeped) { beeped = true; this.beep(); } };
      const beepFallback = setTimeout(beepOnce, 700);
      rec.onaudiostart = () => { clearTimeout(beepFallback); beepOnce(); };
      rec.onresult = (event) => {
        heardAnything = true;
        interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            finals[i] = [...result].map((a) => ({ transcript: a.transcript.trim(), confidence: a.confidence }));
          } else {
            interim += result[0].transcript;
          }
        }
        const sofar = [...finals.filter(Boolean).map((f) => f[0].transcript), interim].join(' ').trim();
        if (sofar) onInterim?.(sofar);
        if (CONTINUOUS) stopSoon(pause);
      };
      rec.onerror = (event) => {
        if (event.error === 'no-speech' || event.error === 'aborted') return; // onend decides
        finish({ error: event.error });
      };
      rec.onend = () => {
        const parts = finals.filter(Boolean);
        if (parts.length) return finish({ alternatives: joinAlternatives(parts, interim) });
        if (interim.trim()) return finish({ alternatives: [{ transcript: interim.trim(), confidence: 0.5 }] });
        finish({ error: 'no-speech' });
      };
      try {
        rec.start();
      } catch {
        finish({ error: 'busy' });
      }
    });
  }
}

// Android Chrome repeats results in continuous mode, so it listens per phrase there.
const CONTINUOUS = !/Android/i.test(navigator.userAgent);

// Several phrases in one answer ("98450" ... "12345"): join them, keeping the
// recogniser's other guesses for each phrase as further alternatives.
function joinAlternatives(parts, trailing) {
  const most = Math.max(...parts.map((p) => p.length));
  const out = [];
  for (let k = 0; k < most; k++) {
    const pieces = parts.map((p) => (p[k] || p[0]));
    const transcript = [...pieces.map((a) => a.transcript), trailing].join(' ').replace(/\s+/g, ' ').trim();
    const confidence = Math.min(...pieces.map((a) => a.confidence || 0));
    if (!out.some((o) => o.transcript === transcript)) out.push({ transcript, confidence });
  }
  return out;
}
