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
  listen({ onInterim } = {}) {
    if (!canListen) return Promise.resolve({ error: 'unsupported' });
    return this.track((done) => {
      const rec = new Recognition();
      this.recognition = rec;
      rec.lang = RECOGNITION_LANG[this.lang];
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.continuous = false;
      let finalResult = null;
      rec.onresult = (event) => {
        const result = event.results[event.results.length - 1];
        if (result.isFinal) {
          finalResult = [...result].map((a) => ({ transcript: a.transcript.trim(), confidence: a.confidence }));
        } else {
          onInterim?.(result[0].transcript);
        }
      };
      rec.onerror = (event) => {
        if (this.recognition === rec) this.recognition = null;
        done({ error: event.error });
      };
      rec.onend = () => {
        if (this.recognition === rec) this.recognition = null;
        done(finalResult?.length ? { alternatives: finalResult } : { error: 'no-speech' });
      };
      try {
        rec.start();
      } catch {
        done({ error: 'busy' });
      }
    });
  }
}
