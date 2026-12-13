// Everything the app says and hears.
// - Fixed prompts are pre-recorded MP3 files (public/audio/<lang>/<id>.mp3).
// - Answers are recorded in the page and turned into text by /api/transcribe
//   (Sarvam AI and Microsoft Azure; the server picks which goes first from
//   the field type). This works in every modern
//   browser. If that service cannot be reached, the browser's built-in speech
//   recognition is used instead where the browser has one (Chrome, Edge).
// - Answers are read back with the browser's speech voices. If the device has no
//   voice for the chosen language, a Hindi or English voice reads a transliteration.

import { forVoice } from './script.js';

const RECOGNITION_LANG = { kn: 'kn-IN', hi: 'hi-IN', en: 'en-IN' };
// Longest an answer may run once the voter starts speaking, by kind of answer.
// In a noisy hall other voices can keep the level up; these stop the wait.
const MAX_TALK_MS = { yesno: 5000, choice: 5000, day: 5000, month: 5000, year: 6000, text: 9000, digits: 15000 };
const VOICE_PREFERENCE = { kn: ['kn', 'hi', 'en-IN', 'en'], hi: ['hi', 'en-IN', 'en'], en: ['en-IN', 'en'] };

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const AudioCtx = window.AudioContext || window.webkitAudioContext;
const canRecord = Boolean(navigator.mediaDevices?.getUserMedia && AudioCtx);

export const canListen = canRecord || Boolean(Recognition);
export const canSpeak = 'speechSynthesis' in window;

// false once /api/transcribe turns out not to exist (e.g. the static Docker build)
let serverAvailable = canRecord;
let serverChecked = false;
// After a failure (network blip, rate limit, service down) the server is tried
// again after this time; 0 means it does not exist here, so never retry.
let serverRetryAt = 0;

// Find out before the first answer whether /api/transcribe exists, so the
// first answer is not lost (and asked again) on a plain file server. The live
// function answers a GET with 405 without spending any speech credits.
export function checkServer() {
  if (serverChecked || !serverAvailable || !Recognition) return;
  serverChecked = true;
  fetch('api/transcribe', { method: 'GET', cache: 'no-store' })
    .then((r) => { if ([404, 501].includes(r.status)) serverAvailable = false; })
    .catch(() => {});
}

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
    if (!this.ctx && AudioCtx) this.ctx = new AudioCtx();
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
    this.cancelRecording?.();
    this.cancelRecording = null;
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
  async listen({ onInterim, beep = true, pause = 1400, field } = {}) {
    if (!canListen) return { error: 'unsupported' };
    const generation = this.generation;
    if (!serverAvailable && serverRetryAt && Date.now() >= serverRetryAt) { serverAvailable = true; serverRetryAt = 0; }
    const once = serverAvailable ? this.recordOnce.bind(this) : this.listenOnce.bind(this);
    let r = await once({ onInterim, beep, pause, field });
    if (r.error === 'no-speech' && generation === this.generation) r = await once({ onInterim, beep: false, pause, field });
    return r;
  }

  // ---- server recognition: record here, send to /api/transcribe

  // The mic was tapped while listening: stop now and use what was heard.
  finishNow() {
    if (this.finishRecording) return this.finishRecording();
    try { this.recognition?.stop(); } catch { /* already stopped */ }
  }

  async openMic() {
    if (this.stream?.getAudioTracks().some((t) => t.readyState === 'live')) return this.stream;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    return this.stream;
  }

  // Turn the microphone off (when leaving the form), so the browser's
  // "recording" indicator does not stay on.
  releaseMic() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  // Same behaviour as listenOnce: beep once the microphone is open, keep
  // listening through short pauses, stop after `pause` ms of silence, give up
  // after 8 s of nothing, never record more than 20 s.
  recordOnce({ onInterim, beep, pause, field }) {
    const generation = this.generation;
    return this.track(async (done) => {
      let stream;
      try {
        this.unlock();
        stream = await this.openMic();
        await this.ctx.resume?.();
      } catch (err) {
        const blocked = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
        return done({ error: blocked ? 'not-allowed' : 'audio-capture' });
      }
      if (generation !== this.generation) return;
      if (beep) await this.beep();
      if (generation !== this.generation) return;

      const ctx = this.ctx;
      const rate = ctx.sampleRate;
      const SIZE = 4096;
      const chunkMs = (SIZE / rate) * 1000;
      const source = ctx.createMediaStreamSource(stream);
      const node = ctx.createScriptProcessor(SIZE, 1, 1);
      const mute = ctx.createGain();
      mute.gain.value = 0; // the node must reach the speakers to run; keep it silent

      const chunks = [];
      let elapsed = 0;
      let noise = -1; // running estimate of background level
      const recent = []; // levels of the last ~3 s, for a background estimate that babble cannot fool
      let peak = 0; // how loud this voter speaks
      let wasLoud = false; // previous chunk was above the threshold
      const maxTalk = MAX_TALK_MS[field] || 9000;
      let voicedMs = 0;
      let firstVoice = -1;
      let lastVoice = -1;
      let lastVoiceAt = 0;
      let finished = false;
      const ctrl = new AbortController();

      const disconnect = () => {
        node.onaudioprocess = null;
        try { source.disconnect(); node.disconnect(); mute.disconnect(); } catch { /* already */ }
      };
      this.cancelRecording = () => { finished = true; this.finishRecording = null; disconnect(); ctrl.abort(); };
      this.finishRecording = () => finish();

      const finish = async () => {
        if (finished) return;
        finished = true;
        this.finishRecording = null;
        disconnect();
        if (voicedMs < 200) return done({ error: 'no-speech' });
        // keep a little audio around the speech so first and last sounds are not clipped
        const from = Math.max(0, firstVoice - Math.ceil(400 / chunkMs));
        const to = Math.min(chunks.length, lastVoice + 1 + Math.ceil(700 / chunkMs));
        const wav = encodeWav(downsample(chunks.slice(from, to), rate, 16000), 16000);
        onInterim?.('…');
        done(await this.transcribe(wav, ctrl.signal, field));
      };

      node.onaudioprocess = (event) => {
        if (finished) return;
        const data = new Float32Array(event.inputBuffer.getChannelData(0));
        chunks.push(data);
        elapsed += chunkMs;
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        const level = Math.sqrt(sum / data.length);
        if (noise < 0) noise = level;
        recent.push(level);
        if (recent.length * chunkMs > 3000) recent.shift();
        // background = a quiet moment of the last 3 s (20th percentile)
        const floor = [...recent].sort((a, b) => a - b)[Math.floor(recent.length * 0.2)];
        noise = Math.min(Math.max(noise, floor), floor * 1.5 + 0.001);
        // Before the voter speaks: louder than the room. Once they have spoken:
        // also close to their own loudness, so people talking nearby count as silence.
        const threshold = firstVoice < 0
          ? Math.max(0.012, noise * 2.5)
          : Math.max(0.012, Math.min(noise * 2, peak * 0.5), peak * 0.5);
        const loud = level > threshold;
        // Once speech has begun, a single loud chunk (a laugh or a shout nearby)
        // does not count: the voter's own speech stays loud for a while.
        if (loud && (firstVoice < 0 || wasLoud)) {
          voicedMs += chunkMs;
          if (firstVoice < 0) firstVoice = chunks.length - 1;
          lastVoice = chunks.length - 1;
          lastVoiceAt = elapsed;
          peak = Math.max(peak * 0.995, level);
        }
        wasLoud = loud;
        if (loud) {
          // counted above, or the first chunk of a possible word
        } else if (firstVoice < 0 || elapsed - lastVoiceAt > 500) {
          noise = noise * 0.9 + level * 0.1;
        }
        const heard = voicedMs >= 200;
        const talking = firstVoice >= 0 ? elapsed - (firstVoice + 1) * chunkMs : 0;
        if ((!heard && elapsed > 8000) || (heard && elapsed - lastVoiceAt > pause) || (heard && talking > maxTalk) || elapsed > 18000) finish();
      };
      source.connect(node);
      node.connect(mute).connect(ctx.destination);
    });
  }

  // `field` is the form field's type (text, digits, yesno…), so the server can
  // send the answer to the service that hears that kind of answer best.
  async transcribe(wav, signal, field) {
    let reply = null;
    let missing = false;
    try {
      const query = `lang=${this.lang}${field ? `&field=${encodeURIComponent(field)}` : ''}`;
      const r = await fetch(`api/transcribe?${query}`, {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: wav,
        signal: anySignal(signal, 25000),
      });
      missing = [404, 405, 501].includes(r.status);
      reply = missing ? null : await r.json().catch(() => null);
    } catch (err) {
      if (signal.aborted) return { cancelled: true };
    }
    if (reply?.alternatives?.length) return { alternatives: reply.alternatives };
    if (reply?.error === 'no-speech') return { error: 'no-speech' };
    // The service is missing or down. Use the browser's own recognition from now
    // on if it has one; the person is asked to say this answer once more.
    if (Recognition) {
      serverAvailable = false;
      serverRetryAt = missing ? 0 : Date.now() + 30000;
      return { error: 'retry' };
    }
    return { error: 'network' };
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

// Aborts when `signal` does or after `ms`, whichever comes first.
function anySignal(signal, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); ctrl.abort(); }, { once: true });
  return ctrl.signal;
}

// Join recorded chunks and resample them (simple averaging) to `to` Hz.
function downsample(chunks, from, to) {
  const length = chunks.reduce((n, c) => n + c.length, 0);
  const input = new Float32Array(length);
  let offset = 0;
  for (const c of chunks) { input.set(c, offset); offset += c.length; }
  if (from === to) return input;
  const ratio = from / to;
  const out = new Float32Array(Math.floor(length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

// 16-bit mono PCM WAV, the format both speech services accept.
function encodeWav(samples, rate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buffer);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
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
